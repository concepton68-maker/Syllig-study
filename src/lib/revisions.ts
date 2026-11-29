import 'server-only';
import { sql } from './db';
import { autoCorrect, type CourseDocument, type Question } from './course-format';
import { versionById } from './progress';
import { logEvent } from './activity';
import { answerText, expectedText } from './review';
import { questionPool, skillLabel, type PoolItem } from './question-pool';
import { dueTargets, noteAnswers, TARGET_MAX } from './review-targets';
export { questionPool };

// Révisions espacées (maquette validée par le propriétaire le 26/11/2026).
// Fondements : effet de test (Roediger & Karpicke 2006 ; méta-analyse Adesope et al. 2017), espacement (méta-analyse
// Cepeda et al. 2006), les deux seules techniques notées « utilité élevée » par Dunlosky et al. 2013. Les intervalles qui
// s'allongent (boîtes de Leitner) et le retour à 1 jour après un échec sont des conventions : les études ne montrent pas
// qu'ils valent mieux que des intervalles égaux (Karpicke & Roediger 2007), et l'intervalle idéal n'est pas connu (Cepeda et al. 2008).
//  - leçon finie et exercices remis → première révision le lendemain de la remise ;
//  - réussite (au moins 80 % de questions justes, soit 4 sur 5) → intervalle suivant : 1, 3, 7, 14, 30, 60 jours (en jours civils) ;
//  - sinon → retour à 1 jour ;
//  - jusqu'à 5 questions par cours, corrigées par la plateforme, prises dans les exercices et les points de contrôle (jamais
//    dans l'évaluation, qui doit rester inconnue), celles revues le moins récemment ;
//  - au plus 2 cours par jour civil (les plus en retard d'abord).
export const INTERVALS = [1, 3, 7, 14, 30, 60];
export const PER_COURSE = 5;
export const MAX_COURSES = 2;
const passes = (ok: number, total: number) => ok >= Math.ceil(total * 0.8);   // 4 sur 5

const findQ = (doc: CourseDocument, key: string) => questionPool(doc).find(x => x.key === key)?.q ?? null;

/** Programme les premières révisions : cours dont les exercices sont remis (la révision en montre les corrigés), sans calendrier
 *  → le lendemain de la remise des exercices. */
async function ensureSchedule(studentId: string) {
  // leçons finies avant la mise en place (ou jamais programmées) : étalées à 2 par jour à partir d'aujourd'hui, jamais dans le passé
  await sql`insert into review_schedule (student_id, course_id, step, due_at)
    select student_id, course_id, 0, (greatest(done_day + 1, today + ((rk - 1) / ${MAX_COURSES})::int))::timestamp at time zone 'Europe/Paris' from (
      select p.student_id, p.course_id, (greatest(p.lesson_done_at, p.exercises_done_at) at time zone 'Europe/Paris')::date as done_day, (now() at time zone 'Europe/Paris')::date as today,
        row_number() over (order by p.exercises_done_at) as rk
      from course_progress p join course_versions v on v.course_id = p.course_id and v.status = 'published'
      where p.student_id = ${studentId} and p.lesson_done_at is not null and p.exercises_done_at is not null
        and not exists (select 1 from review_schedule r where r.student_id = p.student_id and r.course_id = p.course_id)) x
    on conflict do nothing`;
}
/** Minuit (heure de Paris) dans n jours civils. */
const dayIn = (n: number) => sql`(((now() at time zone 'Europe/Paris')::date + ${n}::int)::timestamp at time zone 'Europe/Paris')`;

export type DueCourse = { course_id: number; title: string; subject: string; due_at: Date; step: number };
export async function dueCourses(studentId: string, levelCode: string): Promise<DueCourse[]> {
  await ensureSchedule(studentId);
  // au plus 2 cours par jour civil, séances du jour comprises
  const [t] = await sql<{ n: number }[]>`select count(distinct course_id)::int as n from review_results where student_id = ${studentId}
    and (at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date`;
  const room = Math.max(0, MAX_COURSES - t.n);
  if (!room) return [];
  return sql<DueCourse[]>`select r.course_id, c.title, sj.name as subject, r.due_at, r.step from review_schedule r
    join courses c on c.id = r.course_id join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id
    join course_versions v on v.course_id = c.id and v.status = 'published'
    left join course_progress p on p.student_id = r.student_id and p.course_id = r.course_id
    where r.student_id = ${studentId} and r.due_at <= now() and sj.level_code = ${levelCode} and c.id in (select id from live_courses)
    order by r.due_at, p.lesson_done_at, r.course_id limit ${room}`;   // à date égale : la leçon finie la plus ancienne d'abord
}
export async function nextReviews(studentId: string, levelCode: string, n = 3) {
  await ensureSchedule(studentId);
  return sql<{ course_id: number; title: string; due_at: Date; days: number }[]>`
    select r.course_id, c.title, r.due_at,
      greatest(0, ((r.due_at at time zone 'Europe/Paris')::date - (now() at time zone 'Europe/Paris')::date))::int as days
    from review_schedule r join courses c on c.id = r.course_id join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id
    where r.student_id = ${studentId} and r.due_at > now() and sj.level_code = ${levelCode} and c.id in (select id from live_courses) order by r.due_at limit ${n}`;
}

// bucket « cible » : question « à revoir » (src/lib/review-targets.ts) ; « entretien » : les moins récemment vues.
// sched false : cours présent seulement par ses questions « à revoir » (sa révision espacée n'était pas due) : calendrier inchangé.
type SessionQ = { course_id: number; version_id: string; key: string; bucket?: 'cible' | 'entretien'; skill?: string | null; sched?: boolean };
export type SessionKind = 'revision' | 'entrainement' | 'rattrapage';
export type Session = { id: string; kind: SessionKind; questions: SessionQ[]; created_at: Date; finished_at: Date | null; course_id?: number | null; skill_id?: string | null };

/** Composition de la révision du jour (maquette validée le 29/11/2026) : d'abord les questions « à revoir » dues, au plus 3 par
 *  jour civil (séances du jour comprises), puis les questions d'entretien des cours dus (les moins récemment vues), jusqu'à 5 par
 *  cours en comptant ses questions « à revoir ». Sans cours dû, des questions « à revoir » dues font quand même une révision
 *  (au plus 3 questions) : le calendrier de ces cours ne bouge pas. commit = false : simple aperçu (accueil), rien n'est écrit. */
export async function planRevision(studentId: string, levelCode: string, commit: boolean): Promise<SessionQ[]> {
  const [{ used }] = await sql<{ used: number }[]>`select count(*)::int as used from review_sessions s cross join jsonb_array_elements(s.questions) q
    where s.student_id = ${studentId} and s.kind = 'revision' and q->>'bucket' = 'cible'
      and (s.created_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date`;
  const due = await dueCourses(studentId, levelCode);
  const versions = new Map<number, { id: string; document: CourseDocument } | null>();
  const version = async (courseId: number) => {
    if (!versions.has(courseId)) versions.set(courseId, (await sql<{ id: string; document: CourseDocument }[]>`select id, document from course_versions where course_id = ${courseId} and status = 'published'`)[0] ?? null);
    return versions.get(courseId)!;
  };
  // questions « à revoir » encore présentes dans la version publiée du cours (une seule variante par point de contrôle)
  const targets: SessionQ[] = [];
  const parts = new Set<string>();
  for (const t of await dueTargets(studentId, levelCode, 50)) {
    if (targets.length >= TARGET_MAX - used) break;
    const v = await version(t.course_id);
    if (!v || !questionPool(v.document).some(p => p.key === t.item_key)) continue;
    const part = t.item_key.startsWith('cp:') ? `${t.course_id}:${t.item_key.split(':')[1]}` : null;
    if (part && parts.has(part)) continue;
    if (part) parts.add(part);
    targets.push({ course_id: t.course_id, version_id: v.id, key: t.item_key, bucket: 'cible', skill: t.skill_id ? skillLabel(v.document, t.skill_id) : null });
  }
  const dueIds = new Set(due.map(d => d.course_id));
  for (const t of targets) if (!dueIds.has(t.course_id)) t.sched = false;
  const upkeep: SessionQ[] = [];
  for (const d of due) {
    const v = await version(d.course_id);
    if (!v) continue;
    const pool = questionPool(v.document);
    if (!pool.length) {   // aucun question corrigeable : on ne bloque pas, on passe à l'intervalle suivant
      if (commit) await sql`update review_schedule set due_at = ${dayIn(INTERVALS[Math.min(d.step + 1, INTERVALS.length - 1)])} where student_id = ${studentId} and course_id = ${d.course_id}`;
      continue;
    }
    const taken = targets.filter(t => t.course_id === d.course_id).map(t => t.key);
    for (const key of await pickKeys(studentId, d.course_id, pool, taken)) upkeep.push({ course_id: d.course_id, version_id: v.id, key, bucket: 'entretien' });
  }
  return [...targets, ...upkeep];
}

/** La révision du jour : celle qui est commencée, sinon une nouvelle s'il y a des cours ou des questions « à revoir » dus. */
export async function openSession(studentId: string, levelCode: string): Promise<Session | null> {
  const [cur] = await sql<Session[]>`select id, kind, questions, created_at, finished_at from review_sessions where student_id = ${studentId} and kind = 'revision' and finished_at is null order by created_at desc limit 1`;
  if (cur) return cur;
  const questions = await planRevision(studentId, levelCode, true);
  if (!questions.length) return null;
  const [s] = await sql<Session[]>`insert into review_sessions (student_id, questions) values (${studentId}, ${sql.json(questions)}) returning id, kind, questions, created_at, finished_at`;
  return s;
}

/** Ce que contient la révision du jour (accueil) : séance commencée, sinon aperçu ; cours, questions « à revoir » et d'entretien. */
export async function revisionToday(studentId: string, levelCode: string) {
  const [cur] = await sql<{ questions: SessionQ[] }[]>`select questions from review_sessions where student_id = ${studentId} and kind = 'revision' and finished_at is null order by created_at desc limit 1`;
  const qs = cur?.questions ?? await planRevision(studentId, levelCode, false);
  const ids = [...new Set(qs.map(q => q.course_id))];
  const titles = ids.length ? await sql<{ id: number; title: string }[]>`select id, title from courses where id = any(${ids}::int[])` : [];
  return { started: !!cur, courses: ids.map(id => ({ course_id: id, title: titles.find(t => t.id === id)?.title ?? '' })),
    targets: qs.filter(q => q.bucket === 'cible').length, upkeep: qs.filter(q => q.bucket !== 'cible').length };
}

/** 5 questions d'un cours : jamais vues d'abord (au hasard), puis les moins récemment vues ; pas celles de la dernière séance si le choix le permet.
 *  taken : questions déjà retenues pour ce cours (« à revoir ») : comptées dans les 5 et jamais reprises. */
async function pickKeys(studentId: string, courseId: number, pool: PoolItem[], taken: string[] = []) {
  const seen = await sql<{ key: string; last: Date }[]>`select key, max(answered_at) as last from review_items where student_id = ${studentId} and course_id = ${courseId} group by key`;
  const last = new Map(seen.map(s => [s.key, s.last.getTime()]));
  const [prev] = await sql<{ keys: string[] }[]>`select array_agg(i.key) as keys from review_items i where i.session_id = (
    select session_id from review_items where student_id = ${studentId} and course_id = ${courseId} order by answered_at desc limit 1) and i.course_id = ${courseId}`;
  const recent = new Set(prev?.keys ?? []);
  const ranked = pool.filter(p => !taken.includes(p.key)).map(p => ({ p, t: last.get(p.key) ?? -1, r: Math.random() })).sort((a, b) => a.t - b.t || a.r - b.r);
  const fresh = ranked.filter(x => !recent.has(x.p.key));
  const partOfKey = (k: string) => k.startsWith('cp:') ? k.split(':').slice(0, 2).join(':') : null;
  const parts = new Set<string>(taken.map(partOfKey).filter((x): x is string => !!x)), pick: string[] = [];
  for (const x of [...fresh, ...ranked.filter(x => recent.has(x.p.key))]) {
    if (pick.length + taken.length >= PER_COURSE) break;
    const part = partOfKey(x.p.key);   // une seule variante d'un même point de contrôle
    if (part && parts.has(part)) continue;
    if (part) parts.add(part);
    pick.push(x.p.key);
  }
  return pick;
}

/** Ce cours est à réviser aujourd'hui (révision espacée due ou commencée) : l'entraînement attend, pour ne pas fausser la révision. */
// mêmes règles que la révision du jour (niveau de l'élève, au plus 2 cours par jour) : seulement si elle le proposerait vraiment
export async function revisionDueFor(studentId: string, courseId: number, levelCode: string) {
  const [r] = await sql<{ open: boolean }[]>`select exists (select 1 from review_sessions s, jsonb_array_elements(s.questions) q where s.student_id = ${studentId} and s.kind = 'revision'
      and s.finished_at is null and (q->>'course_id')::int = ${courseId} and coalesce(q->>'sched', 'true') <> 'false') as open`;
  if (r.open) return true;
  const [anyOpen] = await sql`select 1 from review_sessions where student_id = ${studentId} and kind = 'revision' and finished_at is null`;
  if (anyOpen) return false;   // une révision est ouverte sans ce cours : il n'en fait pas partie aujourd'hui
  return (await dueCourses(studentId, levelCode)).some(d => d.course_id === courseId);
}

/** « M'entraîner » sur un cours dont les exercices sont remis (sinon leurs corrigés s'afficheraient avant) : la séance commencée,
 *  sinon 5 nouvelles questions. Pas le jour où sa révision espacée est due. Sans effet sur la note ni le calendrier. */
export async function openTraining(studentId: string, courseId: number, levelCode: string): Promise<Session | null> {
  const [cur] = await sql<Session[]>`select id, kind, questions, created_at, finished_at from review_sessions
    where student_id = ${studentId} and kind = 'entrainement' and course_id = ${courseId} and finished_at is null order by created_at desc limit 1`;
  if (cur) return cur;
  if (await revisionDueFor(studentId, courseId, levelCode)) return null;
  const [v] = await sql<{ id: string; document: CourseDocument }[]>`select v.id, v.document from course_versions v
    join course_progress p on p.course_id = v.course_id and p.student_id = ${studentId} and p.exercises_done_at is not null
    where v.course_id = ${courseId} and v.status = 'published' and v.course_id in (select id from live_courses)`;
  if (!v) return null;
  const pool = questionPool(v.document);
  if (!pool.length) return null;
  const questions = (await pickKeys(studentId, courseId, pool)).map(key => ({ course_id: courseId, version_id: v.id, key }));
  const [s] = await sql<Session[]>`insert into review_sessions (student_id, kind, course_id, questions) values (${studentId}, 'entrainement', ${courseId}, ${sql.json(questions)})
    returning id, kind, questions, created_at, finished_at`;
  return s;
}

/** Partie de la leçon (1, 2…) à relire pour une question : celle du point de contrôle, ou celle indiquée par l'exercice. */
const partOf = (key: string, q: Question) => key.startsWith('cp:') ? Number(key.split(':')[1]) + 1 : (q as { lesson_part?: number }).lesson_part ?? null;

// cible : question « à revoir » (pastille « À revoir · <compétence> » ; skill null = sans compétence déclarée, point de contrôle)
export type PublicQ = { idx: number; course: string; prompt: string; figure?: Question['figure']; type: Question['type']; options: string[] | null; multi: boolean; cible: boolean; skill: string | null };
export type Answered = { idx: number; correct: boolean; given: string; expected: string; solution: string | null; part: number | null };
// cible : cours présent seulement par ses questions « à revoir » (calendrier inchangé, pas de date)
export type Summary = { course_id: number; title: string; ok: number; total: number; passed: boolean; next_days: number; cible?: boolean }[];

/** Questions de la séance, sans les réponses (envoyées au navigateur), et ce qui est déjà répondu (reprise). */
export async function sessionView(s: Session): Promise<{ questions: PublicQ[]; answered: Answered[] }> {
  const titles = new Map((await sql<{ id: number; title: string }[]>`select id, title from courses where id = any(${[...new Set(s.questions.map(q => q.course_id))]}::int[])`).map(r => [r.id, r.title]));
  const items = await sql<{ idx: number; answer: string; correct: boolean }[]>`select idx, answer, correct from review_items where session_id = ${s.id}`;
  const questions: PublicQ[] = [], answered: Answered[] = [];
  for (const [idx, x] of s.questions.entries()) {
    const doc = (await versionById(x.version_id))?.document;
    const q = doc ? findQ(doc, x.key) : null;
    if (!q) continue;
    questions.push({ idx, course: titles.get(x.course_id) ?? '', prompt: q.prompt, figure: q.figure, type: q.type, options: q.options ?? null, multi: Array.isArray(q.answer) && q.type === 'qcm' && q.answer.length > 1, cible: x.bucket === 'cible', skill: x.skill ?? null });
    const it = items.find(i => i.idx === idx);
    if (it) answered.push(feedback(idx, q, it.answer, it.correct, partOf(x.key, q)));
  }
  return { questions, answered };
}
function feedback(idx: number, q: Question, given: string, correct: boolean, part: number | null): Answered {
  const exp = expectedText(q);
  const sol = q.solution?.trim() && q.solution.trim() !== exp ? q.solution.trim() : null;
  return { idx, correct, given: answerText(q, given).text, expected: exp, solution: sol, part };
}

/** Une réponse : corrigée aussitôt ; à la dernière, la séance est close et les prochaines dates calculées. */
export async function answerQuestion(studentId: string, sessionId: string, idx: number, answer: string): Promise<{ result: Answered; summary: Summary | null } | null> {
  const [s] = await sql<Session[]>`select id, kind, questions, created_at, finished_at from review_sessions where id = ${sessionId} and student_id = ${studentId}`;
  if (!s || s.finished_at || !s.questions[idx]) return null;
  const x = s.questions[idx];
  const doc = (await versionById(x.version_id))?.document;
  const q = doc ? findQ(doc, x.key) : null;
  if (!q) return null;
  const correct = autoCorrect(q, answer) === true;
  const ins = await sql`insert into review_items (session_id, idx, student_id, course_id, key, answer, correct) values (${s.id}, ${idx}, ${studentId}, ${x.course_id}, ${x.key}, ${answer.slice(0, 500)}, ${correct})
    on conflict do nothing returning 1`;
  if (!ins.length) {   // déjà répondu (double clic) : on renvoie la réponse enregistrée
    const [it] = await sql<{ answer: string; correct: boolean }[]>`select answer, correct from review_items where session_id = ${s.id} and idx = ${idx}`;
    return { result: feedback(idx, q, it.answer, it.correct, partOf(x.key, q)), summary: null };
  }
  // premier essai à une question de la banque : nourrit les questions « à revoir » (erreur → à revoir ; bonne réponse → avance)
  await noteAnswers(studentId, x.course_id, doc!, [{ key: x.key, correct }], s.kind, s.id);
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from review_items where session_id = ${s.id}`;
  const summary = n >= s.questions.length ? await finish(studentId, s) : null;
  return { result: feedback(idx, q, answer, correct, partOf(x.key, q)), summary };
}

async function finish(studentId: string, s: Session): Promise<Summary> {
  const done = await sql`update review_sessions set finished_at = now() where id = ${s.id} and finished_at is null returning 1`;
  if (!done.length) return [];
  if (s.kind !== 'revision') {   // entraînement, petit entraînement : le résultat est consigné, sans toucher au calendrier des révisions
    const [r] = await sql<{ course_id: number; title: string; ok: number; total: number }[]>`
      select i.course_id, c.title, count(*) filter (where i.correct)::int as ok, count(*)::int as total from review_items i join courses c on c.id = i.course_id
      where i.session_id = ${s.id} group by i.course_id, c.title`;
    if (!r) return [];
    await logEvent(studentId, s.kind === 'rattrapage' ? 'petit_entrainement' : 'entrainement', { courseId: r.course_id, data: { justes: r.ok, total: r.total, ...(s.kind === 'rattrapage' ? { competence: s.questions[0]?.skill ?? null } : {}) } });
    return [{ course_id: r.course_id, title: r.title, ok: r.ok, total: r.total, passed: passes(r.ok, r.total), next_days: 0 }];
  }
  const rows = await sql<{ course_id: number; title: string; ok: number; total: number }[]>`
    select i.course_id, c.title, count(*) filter (where i.correct)::int as ok, count(*)::int as total from review_items i join courses c on c.id = i.course_id
    where i.session_id = ${s.id} group by i.course_id, c.title`;
  const out: Summary = [];
  // cours venus seulement par leurs questions « à revoir » : résultat consigné, calendrier des révisions espacées inchangé
  const onlyTargets = new Set(rows.map(r => r.course_id).filter(id => s.questions.filter(q => q.course_id === id).every(q => q.sched === false)));
  for (const r of rows.filter(r => onlyTargets.has(r.course_id))) {
    await logEvent(studentId, 'revision_a_revoir', { courseId: r.course_id, data: { justes: r.ok, total: r.total } });
    out.push({ course_id: r.course_id, title: r.title, ok: r.ok, total: r.total, passed: r.ok === r.total, next_days: 0, cible: true });
  }
  for (const r of rows.filter(r => !onlyTargets.has(r.course_id))) {
    const [sch] = await sql<{ step: number }[]>`select step from review_schedule where student_id = ${studentId} and course_id = ${r.course_id}`;
    const step = sch?.step ?? 0;
    const passed = passes(r.ok, r.total);
    const nextStep = passed ? Math.min(step + 1, INTERVALS.length - 1) : 0;
    const nextDays = INTERVALS[nextStep];
    // écart depuis la révision précédente (ou depuis la fin de la leçon), en jours civils de Paris
    const [g] = await sql<{ gap: number }[]>`select greatest(0, ((now() at time zone 'Europe/Paris')::date - (coalesce(
        (select max(at) from review_results where student_id = ${studentId} and course_id = ${r.course_id}),
        (select lesson_done_at from course_progress where student_id = ${studentId} and course_id = ${r.course_id}), now()) at time zone 'Europe/Paris')::date))::int as gap`;
    await sql`insert into review_results (student_id, course_id, session_id, ok, total, gap_days, passed, next_days)
      values (${studentId}, ${r.course_id}, ${s.id}, ${r.ok}, ${r.total}, ${g.gap}, ${passed}, ${nextDays})`;
    await sql`insert into review_schedule (student_id, course_id, step, due_at) values (${studentId}, ${r.course_id}, ${nextStep}, ${dayIn(nextDays)})
      on conflict (student_id, course_id) do update set step = excluded.step, due_at = excluded.due_at`;
    await logEvent(studentId, 'revision_espacee', { courseId: r.course_id, data: { justes: r.ok, total: r.total, prochaine_dans_jours: nextDays } });
    out.push({ course_id: r.course_id, title: r.title, ok: r.ok, total: r.total, passed, next_days: nextDays });
  }
  return out;
}

/** Côté parent (Bilan) : chaque révision depuis le 1er septembre, par cours, et la prochaine date. */
export async function reviewOverview(studentId: string, levelCode: string, since: Date) {
  await ensureSchedule(studentId);
  const sched = await sql<{ course_id: number; title: string; subject: string; due_at: Date }[]>`
    select r.course_id, c.title, sj.name as subject, r.due_at from review_schedule r join courses c on c.id = r.course_id
    join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id where r.student_id = ${studentId} and sj.level_code = ${levelCode} order by r.due_at`;
  const res = await sql<{ course_id: number; at: Date; ok: number; total: number; gap_days: number; passed: boolean }[]>`
    select course_id, at, ok, total, gap_days, passed from review_results where student_id = ${studentId} and at >= ${since} order by at`;
  const courses = sched.map(c => ({ ...c, results: res.filter(r => r.course_id === c.course_id) }));
  const shown = res.filter(r => sched.some(c => c.course_id === r.course_id));   // même périmètre que les lignes (niveau de l'élève)
  return { courses, ok: shown.reduce((n, r) => n + r.ok, 0), total: shown.reduce((n, r) => n + r.total, 0), count: shown.length };
}
