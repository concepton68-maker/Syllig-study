import 'server-only';
import { sql } from './db';
import { checkCalculations, checkCoherence, type CheckResult, type CheckItem } from './course-checks';
import { Review, SYSTEM_REVIEW } from './course-review';
import type { CourseDocument } from './course-format';
import { programmeCheck, type CourseRef, type ProgrammeCheck } from './attendus';
import { flagsFrom, FLAG_DAYS, type Flag, type FirstTry } from './usage-flags';
export { FLAG_RATE, FLAG_MIN_ANSWERS, FLAG_DAYS, type Flag } from './usage-flags';

// Qualité des cours (décision du propriétaire, 30/11/2026, maquette validée) :
// 0. feu vert du propriétaire avant tout travail (RM-CRS-021) ;
// 1–3. contrôles automatiques à chaque dépôt du circuit, enregistrés comme preuves (table course_checks) : calculs refaits par la
//      machine (RM-CRS-022), cohérence (RM-CRS-023), seconde relecture indépendante par un autre agent Claude (RM-CRS-024, 06/12/2026) ;
// 6. surveillance après publication : signalements (RM-CRS-026) et questions au taux d'échec anormal (RM-CRS-027).
// Programme officiel (RM-CRS-028) : attendus recopiés et rattachement des cours, contrôle pur `programmeCheck` (src/lib/attendus.ts).

export type Approval = 'retenu' | 'ecarte' | 'a_decider';
export const APPROVAL_LABEL: Record<Approval, string> = { retenu: 'retenu', ecarte: 'écarté', a_decider: 'à décider' };

// ───────── 0. Feu vert ─────────
/** null si le cours est retenu (son état, sinon celui de son chapitre, sinon celui de sa matière) ; sinon la raison du refus. */
export async function gate(courseId: number): Promise<string | null> {
  const [c] = await sql<{ title: string; approval: Approval; live: boolean }[]>`select c.title, a.approval, c.id in (select id from live_courses) as live
    from courses c join course_approval a on a.id = c.id where c.id = ${courseId}`;
  if (!c) return `Cours ${courseId} introuvable.`;
  if (c.approval === 'ecarte') return `« ${c.title} » est écarté par le propriétaire : on ne le rédige, ne le relit ni ne le corrige.`;
  if (c.approval === 'a_decider') return `« ${c.title} » n’a pas encore le feu vert du propriétaire (Contenu › Programmes › Retenir) : rien n’est rédigé, relu ni corrigé avant.`;
  if (!c.live) return `« ${c.title} » est désactivé ou retiré du programme.`;
  return null;
}
export const isRetained = async (courseId: number) => (await gate(courseId)) === null;

export type ApprovalKind = 'subject' | 'chapter' | 'course';
const coursesUnder = (k: ApprovalKind, ids: number[]) =>
  k === 'subject' ? sql`select c.id from courses c join chapters ch on ch.id = c.chapter_id where ch.subject_id in ${sql(ids)}`
  : k === 'chapter' ? sql`select id from courses where chapter_id in ${sql(ids)}` : sql`select id from courses where id in ${sql(ids)}`;

/** Retenir ou écarter. Retenir une matière (un chapitre) retient ce qui y est encore « à décider » (par héritage) ; un élément
 *  écarté à part le reste. Écarter une matière (un chapitre) écarte tout ce qu'elle contient, y compris ce qui était retenu. */
export async function setApproval(k: ApprovalKind, ids: number[], value: 'retenu' | 'ecarte', note: string | null = null) {
  if (!ids.length) return 0;
  const t = sql(k === 'subject' ? 'subjects' : k === 'chapter' ? 'chapters' : 'courses');
  const n = (await sql`update ${t} set approval = ${value} where id in ${sql(ids)} returning 1`).length;
  if (k === 'course') await sql`update courses set approval_at = now(), approval_note = ${value === 'ecarte' ? note : null} where id in ${sql(ids)}`;
  if (value === 'ecarte') {
    if (k === 'subject') {
      await sql`update chapters set approval = 'a_decider' where subject_id in ${sql(ids)} and approval = 'retenu'`;
      await sql`update courses set approval = 'a_decider' where approval = 'retenu' and id in (${coursesUnder(k, ids)})`;
    } else if (k === 'chapter') await sql`update courses set approval = 'a_decider' where approval = 'retenu' and chapter_id in ${sql(ids)}`;
    // plus rien ne se rédige ni ne se relit : circuits ouverts arrêtés
    const stopped = await sql<{ id: string; round: number }[]>`update course_pipelines set status = 'arrete', claimed_at = null, finished_at = now(), updated_at = now()
      where status in ('redaction', 'relecture', 'verification', 'correction') and course_id in (${coursesUnder(k, ids)})
        and course_id in (select id from course_approval where approval <> 'retenu') returning id::text, round`;
    for (const p of stopped) await sql`insert into pipeline_steps (pipeline_id, kind, round, detail) values (${p.id}, 'refus', ${p.round}, 'Écarté par le propriétaire')`;
  }
  return n;
}

/** « Remettre à décider » (RM-CRS-035) : enlève le feu vert sans rien désactiver ni supprimer. Un cours déjà écrit (une version)
 *  ou chez Claude (circuit en cours) reste retenu : rien n'est retiré aux élèves ni arrêté. Pour une matière ou un chapitre, seuls
 *  ses cours retenus reviennent « à décider » (les écartés restent écartés) ; pour un cours, il revient « à décider » quel que soit
 *  son état. Les autres cours de la matière gardent exactement leur état : il est d'abord fixé sur chaque cours, puis la chaîne visée
 *  (matière, chapitre) est remise « à décider ». */
export async function unretain(k: ApprovalKind, ids: number[]): Promise<{ n: number; kept: number }> {
  if (!ids.length) return { n: 0, kept: 0 };
  return sql.begin(async tx => {
    const targets = new Set((await tx<{ id: number }[]>`${coursesUnder(k, ids)}`).map(r => Number(r.id)));
    const subjectIds = (await tx<{ id: number }[]>`select distinct ch.subject_id as id from courses c join chapters ch on ch.id = c.chapter_id
      where c.id in ${tx([...targets, 0])}`).map(r => r.id);
    const sid = k === 'subject' ? [...new Set([...subjectIds, ...ids])] : subjectIds;
    if (!sid.length) return { n: 0, kept: 0 };
    const all = await tx<{ id: number; approval: Approval; protected: boolean }[]>`select c.id, a.approval,
        (exists (select 1 from course_versions v where v.course_id = c.id)
          or exists (select 1 from course_pipelines p where p.course_id = c.id and p.status in ('redaction', 'relecture', 'verification', 'correction'))) as protected
      from courses c join chapters ch on ch.id = c.chapter_id join course_approval a on a.id = c.id where ch.subject_id in ${tx(sid)}`;
    let kept = 0;
    const reset: number[] = [];
    for (const c of all) {
      const aimed = targets.has(c.id) && (k === 'course' ? c.approval !== 'a_decider' : c.approval === 'retenu');
      if (aimed && c.protected) kept++;
      if (aimed && !c.protected) reset.push(c.id);
      // chaque cours de la matière porte désormais son état (fixé), la chaîne au-dessus peut changer sans rien entraîner
      if (!(aimed && !c.protected)) await tx`update courses set approval = ${c.approval} where id = ${c.id}`;
    }
    if (reset.length) await tx`update courses set approval = 'a_decider', approval_at = now(), approval_note = null where id in ${tx(reset)}`;
    if (k === 'subject') {
      await tx`update subjects set approval = 'a_decider' where id in ${tx(ids)}`;
      await tx`update chapters set approval = 'a_decider' where subject_id in ${tx(ids)}`;
    } else if (reset.length || k === 'chapter') {
      // chapitre ou cours : leurs chapitres et leur matière reviennent « à décider » ; les chapitres frères gardent leur état (fixé)
      const chs = k === 'chapter' ? ids : (await tx<{ id: number }[]>`select distinct chapter_id as id from courses where id in ${tx(reset)}`).map(r => r.id);
      const subs = (await tx<{ id: number }[]>`select distinct subject_id as id from chapters where id in ${tx(chs)}`).map(r => r.id);
      await tx`update chapters ch set approval = s.approval from subjects s where s.id = ch.subject_id and ch.subject_id in ${tx(subs)}
        and ch.approval = 'a_decider' and ch.id not in ${tx(chs)}`;
      await tx`update chapters set approval = 'a_decider' where id in ${tx(chs)}`;
      await tx`update subjects set approval = 'a_decider' where id in ${tx(subs)}`;
    }
    return { n: reset.length, kept };
  });
}

// ───────── 1–2. Contrôles de la machine ─────────
export type StoredCheck = { kind: 'calculs' | 'coherence' | 'relecture_croisee'; ok: boolean | null; detail: Record<string, unknown>; at: Date };
const fmtCalc = (r: CheckResult) => r.ok === null ? 'calculs : sans objet' : r.ok ? `calculs : ${r.counts.verifies} vérifiés` : `calculs : ${r.counts.faux} faux`;
const fmtCoh = (r: CheckResult) => r.ok ? 'cohérence : bonne' : `cohérence : ${r.failures.length} écart${r.failures.length > 1 ? 's' : ''}`;

/** Refait les calculs et la cohérence d'une version et enregistre les deux preuves. */
export async function runMachineChecks(versionId: string) {
  const [v] = await sql<{ course_id: number; document: CourseDocument }[]>`select course_id, document from course_versions where id = ${versionId}`;
  if (!v) return null;
  const calc = checkCalculations(v.document), coh = checkCoherence(v.document);
  for (const [kind, r] of [['calculs', calc], ['coherence', coh]] as const)
    await sql`insert into course_checks (course_id, version_id, kind, ok, detail) values (${v.course_id}, ${versionId}, ${kind}, ${r.ok}, ${sql.json(r as never)})`;
  return { calc, coh, summary: `${fmtCalc(calc)} · ${fmtCoh(coh)}` };
}

/** Référence d'un cours pour le contrôle « Programme officiel » (niveau, code, titre, matière d'origine, attendus déclarés). */
export async function courseRef(courseId: number, doc?: { attendus?: unknown } | null): Promise<CourseRef | null> {
  const [c] = await sql<{ level: string; code: string | null; title: string; subject: string }[]>`select s.level_code as level, c.code, coalesce(c.source_title, c.title) as title,
    coalesce(s.source_name, s.name) as subject from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id where c.id = ${courseId}`;
  return c ? { ...c, declared: doc?.attendus } : null;
}
export async function courseProgramme(courseId: number, doc?: { attendus?: unknown } | null): Promise<ProgrammeCheck | null> {
  const ref = await courseRef(courseId, doc);
  return ref ? programmeCheck(ref) : null;
}

// ───────── 3. Seconde relecture, sans voir la première (depuis le 06/12/2026 : un autre agent Claude, recordCrossReview ; l’ancienne file du serveur reste pour l’historique) ─────────
export async function enqueueCrossReview(versionId: string, pipelineId: string | number | null) {
  const { enqueue } = await import('./jobs');
  return enqueue('relecture_croisee', { versionId, pipelineId: pipelineId === null ? null : String(pipelineId) }, `croisee:${pipelineId ?? 'qualite'}:${versionId}`);
}

/** Contrôle « Programme officiel » d'une version (champ « attendus » du document, sinon rattachement du cours). */
export async function versionProgramme(versionId: string) {
  const [v] = await sql<{ course_id: number; document: CourseDocument }[]>`select course_id, document from course_versions where id = ${versionId}`;
  return v ? courseProgramme(v.course_id, v.document) : null;
}

/** Problèmes signalés par les élèves et les parents (ouverts) et questions au taux d'échec anormal : jamais de nom ni de texte libre. */
export async function usageForMission(courseId: number): Promise<string> {
  const reps = await sql<{ place: string; question_id: string; reason: string; n: number }[]>`select place, question_id, reason, count(*)::int as n
    from course_reports where course_id = ${courseId} and status = 'ouvert' group by place, question_id, reason order by place, question_id`;
  const flags = (await questionFlags([courseId])).get(courseId) ?? [];
  if (!reps.length && !flags.length) return '';
  const lines = [
    ...reps.map(r => `- ${PLACE[r.place] ?? r.place} · ${r.question_id} : signalé ${r.n} fois (« ${REASON[r.reason] ?? r.reason} »)`),
    ...flags.map(f => `- ${PLACE[f.place]} · ${f.qid} : ${f.wrong} réponses fausses sur ${f.total} au premier essai (${FLAG_DAYS} derniers jours)`),
  ];
  return `\n\nSignalements depuis la publication (à vérifier en priorité ; aucune donnée d'élève) :\n${lines.join('\n')}`;
}
export const REASON: Record<string, string> = { corrige_faux: 'corrigé faux', enonce_ambigu: 'énoncé ambigu', faute: 'faute', autre: 'autre' };
const PLACE: Record<string, string> = { exercices: 'Exercices', evaluation: 'Évaluation', revision: 'Révision' };

/** Tâche « relecture_croisee » (file cours, toujours par le serveur, jamais par le connecteur). */
export async function runCrossReviewJob(versionId: string, pipelineId: string | null) {
  const { aiConfigFor, askJson, logAiRequest } = await import('./ai');
  const [v] = await sql<{ course_id: number; version: number; document: CourseDocument }[]>`select course_id, version, document from course_versions where id = ${versionId}`;
  if (!v) throw new Error('version introuvable');
  const record = async (ok: boolean | null, detail: Record<string, unknown>, step: string) => {
    await sql`insert into course_checks (course_id, version_id, kind, ok, detail) values (${v.course_id}, ${versionId}, 'relecture_croisee', ${ok}, ${sql.json(detail as never)})`;
    if (pipelineId) {
      const [p] = await sql<{ round: number }[]>`select round from course_pipelines where id = ${Number(pipelineId)}`;
      if (p) await sql`insert into pipeline_steps (pipeline_id, kind, round, version_id, review_id, detail) values (${Number(pipelineId)}, 'relecture_croisee', ${p.round}, ${versionId}, ${(detail.review_id as string) ?? null}, ${step.slice(0, 1000)})`;
      await (await import('./pipeline')).advance(Number(pipelineId));
    }
  };
  const conf = await aiConfigFor('relecture_croisee');
  if ('error' in conf) {
    const reason = /connecteur/.test(conf.error) ? 'aucune IA du serveur choisie pour la seconde relecture (Contenu › IA)' : conf.error;
    await record(null, { status: 'non_faite', reason }, `non faite : ${reason}`);
    return { non_faite: reason };
  }
  const ref = await courseRef(v.course_id, v.document);
  const { attendusForReview } = await import('./attendus');
  const payload = `Cours à relire (JSON) :\n${JSON.stringify(v.document)}${await usageForMission(v.course_id)}${ref ? attendusForReview(ref) : ''}`;
  let data: Review;
  try { data = await askJson(conf.cfg, Review, SYSTEM_REVIEW, payload, 'high'); }
  catch (e) {
    await logAiRequest(null, 'relecture_croisee', conf.cfg, `Seconde relecture ${v.document.code} v${v.version}`, (e as Error).message.slice(0, 300));
    await record(null, { status: 'echec', reason: (e as Error).message.slice(0, 300) }, `échec : ${(e as Error).message.slice(0, 200)}`);
    return { echec: (e as Error).message };
  }
  await logAiRequest(null, 'relecture_croisee', conf.cfg, `Seconde relecture ${v.document.code} v${v.version}`);
  const ok = !data.problemes.some(x => x.gravite === 'bloquant' || x.gravite === 'important');
  const fixed: Review = { ...data, verdict: ok ? 'publiable' : data.verdict === 'publiable' ? 'a_corriger' : data.verdict };
  const [rv] = await sql<{ id: string }[]>`insert into course_reviews (course_id, version_id, provider, model, data, kind)
    values (${v.course_id}, ${versionId}, ${conf.cfg.provider}, ${conf.cfg.model}, ${sql.json(fixed)}, 'croisee') returning id`;
  await record(ok, { status: 'faite', review_id: rv.id, provider: conf.cfg.name, model: conf.cfg.model }, `${conf.cfg.name} : ${reviewSummary(fixed)}`);
  return { review: rv.id, ok };
}
/** Seconde relecture déposée par un autre agent Claude (connecteur), qui n'a pas vu la première (décision du propriétaire, 06/12/2026). */
export async function recordCrossReview(courseId: number, versionId: string, pipelineId: number, round: number, data: Review, agent: string) {
  const ok = !data.problemes.some(x => x.gravite === 'bloquant' || x.gravite === 'important');
  const fixed: Review = { ...data, verdict: ok ? 'publiable' : data.verdict === 'publiable' ? 'a_corriger' : data.verdict };
  const [rv] = await sql<{ id: string }[]>`insert into course_reviews (course_id, version_id, provider, model, data, kind)
    values (${courseId}, ${versionId}, 'claude-connecteur', ${agent}, ${sql.json(fixed)}, 'croisee') returning id`;
  await sql`insert into course_checks (course_id, version_id, kind, ok, detail) values (${courseId}, ${versionId}, 'relecture_croisee', ${ok},
    ${sql.json({ status: 'faite', review_id: rv.id, provider: 'Claude (second agent)', model: agent } as never)})`;
  await sql`insert into pipeline_steps (pipeline_id, kind, round, version_id, review_id, detail) values (${pipelineId}, 'relecture_croisee', ${round}, ${versionId}, ${rv.id}, ${`Claude (second agent) : ${reviewSummary(fixed)}`.slice(0, 1000)})`;
  return ok;
}
export function reviewSummary(r: Review) {
  const n = (g: string) => r.problemes.filter(x => x.gravite === g).length;
  const s = ['bloquant', 'important', 'mineur'].filter(g => n(g)).map(g => `${n(g)} ${g}${n(g) > 1 ? 's' : ''}`).join(', ');
  return !r.problemes.some(x => x.gravite !== 'mineur') ? `publiable${s ? ` (${s})` : ''}` : s;
}

/** Circuits en attente d'une seconde relecture non faite (aucune IA, échec) : relancée dès qu'une IA est prête. */
let lastRetry = 0;
export async function retryCrossReviews(force = false) {
  if (!force && Date.now() - lastRetry < 60_000) return 0;
  lastRetry = Date.now();
  const { aiConfigFor } = await import('./ai');
  if ('error' in (await aiConfigFor('relecture_croisee'))) return 0;
  const rows = await sql<{ id: string; version_id: string }[]>`select p.id::text, p.version_id from course_pipelines p
    where p.status = 'verification' and p.version_id is not null
      and (select k.ok is null from course_checks k where k.version_id = p.version_id and k.kind = 'relecture_croisee' and k.at >= coalesce(p.review_started_at, p.created_at) order by k.at desc limit 1)
      and not exists (select 1 from jobs j where j.kind = 'relecture_croisee' and j.status in ('en_attente', 'en_cours') and j.payload->>'pipelineId' = p.id::text)`;
  for (const r of rows) await enqueueCrossReview(r.version_id, r.id);
  return rows.length;
}

// ───────── Problèmes à corriger, de toutes les sources (mission du correcteur, dossier) ─────────
export type SourcedProblem = { source: 'Relecture (Claude)' | 'Seconde relecture' | 'Calculs (machine)' | 'Cohérence (machine)' | 'Programme (machine)'; gravite: string; ou: string; constat: string; correction: string };
export async function latestChecks(versionId: string, since?: Date | null) {
  const rows = await sql<StoredCheck[]>`select distinct on (kind) kind, ok, detail, at from course_checks where version_id = ${versionId}
    ${since ? sql`and at >= ${since}` : sql``} order by kind, at desc`;
  return Object.fromEntries(rows.map(r => [r.kind, r])) as Partial<Record<StoredCheck['kind'], StoredCheck>>;
}
export async function blockingProblems(versionId: string, claudeReviewId: string | null, since?: Date | null): Promise<SourcedProblem[]> {
  const out: SourcedProblem[] = [];
  const serious = (r: Review | undefined) => (r?.problemes ?? []).filter(x => x.gravite !== 'mineur' || (r?.problemes.length ?? 0) <= 12);
  if (claudeReviewId) {
    const [r] = await sql<{ data: Review }[]>`select data from course_reviews where id = ${claudeReviewId}`;
    for (const x of serious(r?.data)) out.push({ source: 'Relecture (Claude)', ...x });
  }
  const k = await latestChecks(versionId, since);
  const cross = k.relecture_croisee?.detail.review_id as string | undefined;
  if (cross) {
    const [r] = await sql<{ data: Review }[]>`select data from course_reviews where id = ${cross}`;
    for (const x of serious(r?.data)) out.push({ source: 'Seconde relecture', ...x });
  }
  for (const f of ((k.calculs?.detail.failures ?? []) as CheckItem[])) out.push({ source: 'Calculs (machine)', gravite: 'bloquant', ou: f.ou, constat: f.constat, correction: 'Refaire le calcul et corriger la réponse attendue (et les réponses acceptées).' });
  for (const f of ((k.coherence?.detail.failures ?? []) as CheckItem[])) out.push({ source: 'Cohérence (machine)', gravite: 'bloquant', ou: f.ou, constat: f.constat, correction: 'Rendre le cours cohérent sur ce point.' });
  const prog = await versionProgramme(versionId);
  if (prog?.unknown.length) out.push({ source: 'Programme (machine)', gravite: 'bloquant', ou: 'attendus', constat: `Attendu(s) introuvable(s) dans le texte officiel du niveau : ${prog.unknown.join(', ')}`, correction: 'Ne garder dans « attendus » que des ids de la liste fournie dans la mission.' });
  return out;
}

// ───────── 6. Surveillance : questions au taux d'échec anormal (définition et seuils : src/lib/usage-flags.ts) ─────────
/** Mêmes sources que les compétences mesurées (src/lib/skills-data.ts), tous élèves confondus, version publiée seulement. */
export async function questionFlags(courseIds?: number[]): Promise<Map<number, Flag[]>> {
  return flagsFrom(await publishedAnswers(courseIds));
}
/** Réponses aux questions corrigées par la plateforme, version publiée seulement. Par défaut (RM-CRS-027) : 60 derniers jours, réponses
 *  vides d'évaluation ignorées. Les avis (RM-CRS-038) demandent toute la période (`days: null`, le 1er essai est cherché partout puis
 *  filtré) et comptent une réponse vide d'évaluation comme fausse (`emptyWrong`). */
export async function publishedAnswers(courseIds?: number[], opts: { days?: number | null; emptyWrong?: boolean } = {}): Promise<FirstTry[]> {
  const days = opts.days === undefined ? FLAG_DAYS : opts.days;
  const only = courseIds ? sql`and v.course_id in ${sql(courseIds.length ? courseIds : [0])}` : sql``;
  const since = days === null ? sql`'-infinity'::timestamptz` : sql`now() - ${days} * interval '24 hours'`;
  const { autoCorrect } = await import('./course-format');
  const pub = await sql<{ id: string; course_id: number; document: CourseDocument }[]>`select v.id, v.course_id, v.document from course_versions v where v.status = 'published' ${only}`;
  if (!pub.length) return [];
  const byVersion = new Map(pub.map(p => [p.id, p]));
  const ids = pub.map(p => p.id);
  const answers: FirstTry[] = [];
  const exs = await sql<{ version_id: string; student_id: string; auto_results: Record<string, boolean>; submitted_at: Date }[]>`
    select version_id, student_id, auto_results, submitted_at from exercise_submissions where version_id in ${sql(ids)} and submitted_at >= ${since} and auto_results is not null`;
  for (const e of exs) for (const [qid, ok] of Object.entries(e.auto_results)) answers.push({ course_id: byVersion.get(e.version_id)!.course_id, place: 'exercices', qid, student: e.student_id, correct: ok === true, at: e.submitted_at });
  const items = await sql<{ version_id: string; student_id: string; key: string; correct: boolean; answered_at: Date }[]>`
    select s.questions->i.idx->>'version_id' as version_id, i.student_id, i.key, i.correct, i.answered_at from review_items i join review_sessions s on s.id = i.session_id
    where i.answered_at >= ${since} and s.questions->i.idx->>'version_id' in ${sql(ids)} and i.key like 'ex:%'`;
  for (const i of items) answers.push({ course_id: byVersion.get(i.version_id)!.course_id, place: 'exercices', qid: i.key.slice(3), student: i.student_id, correct: i.correct, at: i.answered_at });
  const evs = await sql<{ version_id: string; student_id: string; variant: number; answers: Record<string, string>; submitted_at: Date }[]>`
    select version_id, student_id, variant, answers, submitted_at from eval_attempts where version_id in ${sql(ids)} and status = 'graded' and submitted_at >= ${since}`;
  const { evalQuestions } = await import('./course-format');
  for (const e of evs) {
    const d = byVersion.get(e.version_id)!;
    for (const q of evalQuestions(d.document, e.variant)) {
      const r = autoCorrect(q, e.answers?.[q.id]);
      if (r === null || (!opts.emptyWrong && !(e.answers?.[q.id] ?? '').trim())) continue;
      answers.push({ course_id: d.course_id, place: 'evaluation', qid: `${e.variant + 1}·${q.id}`, student: e.student_id, correct: r, at: e.submitted_at });
    }
  }
  return answers;
}

// ───────── Écran Qualité ─────────
export type QualityStatus = 'examiner' | 'cautionne' | 'signale' | 'retire';
export type QualityRow = {
  id: number; title: string; code: string | null; level: string; subject: string; approval: Approval; approval_note: string | null;
  version_id: string | null; version: number | null; published: boolean;
  calc_ok: boolean | null; calc_ran: boolean; calc_detail: { counts?: Record<string, number> } | null;
  coh_ok: boolean | null; coh_ran: boolean; coh_detail: { failures?: CheckItem[] } | null;
  claude_ok: boolean | null; cross_ok: boolean | null; cross_ran: boolean; cross_detail: { status?: string; reason?: string } | null;
  reports: number; pipe_id: string | null; pipe_status: string | null; pipe_purpose: string | null;
  fig_lesson: number; fig_ex: number; fig_eval: number;   // schémas de la version (RM-CRS-033)
  level_code: string; subject_src: string; title_src: string; declared: unknown;
  prog: ProgrammeCheck; flags: Flag[]; status: QualityStatus;
};
export async function qualityRows(): Promise<QualityRow[]> {
  // cours qui ont du contenu (version publiée, sinon dernier brouillon) ; la ligne parle de cette version
  const rows = await sql<Omit<QualityRow, 'flags' | 'status' | 'prog'>[]>`
    select c.id, c.title, c.code, l.name as level, s.name as subject, s.level_code, coalesce(s.source_name, s.name) as subject_src, coalesce(c.source_title, c.title) as title_src,
      (select document->'attendus' from course_versions where id = v.id) as declared, a.approval, c.approval_note, v.id as version_id, v.version, v.status = 'published' as published,
      kc.ok as calc_ok, kc.kind is not null as calc_ran, kc.detail as calc_detail,
      kh.ok as coh_ok, kh.kind is not null as coh_ran, kh.detail as coh_detail,
      case when rv.data is null then null else not exists (select 1 from jsonb_array_elements(rv.data->'problemes') x where x->>'gravite' in ('bloquant', 'important')) end as claude_ok,
      kx.ok as cross_ok, kx.kind is not null as cross_ran, kx.detail as cross_detail,
      (select count(*)::int from course_reports r where r.course_id = c.id and r.status = 'ouvert') as reports,
      pp.id::text as pipe_id, pp.status as pipe_status, pp.purpose as pipe_purpose,
      (select count(*)::int from course_versions x, jsonb_path_query(x.document, '$.lesson.parts[*].blocks[*] ? (@.type == "figure")') where x.id = v.id) as fig_lesson,
      (select count(*)::int from course_versions x, jsonb_path_query(x.document, '$.exercises.items[*].figure') where x.id = v.id) as fig_ex,
      (select count(*)::int from course_versions x, jsonb_path_query(x.document, '$.evaluation.variants[*].sections[*].questions[*].figure') where x.id = v.id) as fig_eval
    from courses c join course_approval a on a.id = c.id join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join levels l on l.code = s.level_code
    join lateral (select id, version, status from course_versions where course_id = c.id and status in ('published', 'draft') order by status = 'published' desc, version desc limit 1) v on true
    left join lateral (select kind, ok, detail from course_checks where version_id = v.id and kind = 'calculs' order by at desc limit 1) kc on true
    left join lateral (select kind, ok, detail from course_checks where version_id = v.id and kind = 'coherence' order by at desc limit 1) kh on true
    left join lateral (select kind, ok, detail from course_checks where version_id = v.id and kind = 'relecture_croisee' order by at desc limit 1) kx on true
    left join lateral (select data from course_reviews where version_id = v.id and kind = 'relecture' order by created_at desc limit 1) rv on true
    left join lateral (select id, status, purpose from course_pipelines where course_id = c.id order by id desc limit 1) pp on true
    where l.removed_at is null and s.removed_at is null
    order by l.position, s.position, ch.position, c.position`;
  const flags = await questionFlags(rows.map(r => r.id));
  return rows.map(r => {
    const f = flags.get(r.id) ?? [];
    const prog = programmeCheck({ level: r.level_code, code: r.code, title: r.title_src, subject: r.subject_src, declared: r.declared });
    const proven = r.calc_ok !== false && r.calc_ran && r.coh_ok === true && r.claude_ok === true && r.cross_ok === true && !prog.unknown.length;
    const status: QualityStatus = r.approval === 'ecarte' ? 'retire' : r.reports || f.length ? 'signale' : proven && r.published ? 'cautionne' : 'examiner';
    return { ...r, prog, flags: f, status };
  });
}

/** Refaire les contrôles : calculs et cohérence aussitôt, seconde relecture en file (version actuelle de chaque cours). */
export async function recheck(courseIds: number[]) {
  let n = 0;
  for (const id of courseIds) {
    const [v] = await sql<{ id: string }[]>`select id from course_versions where course_id = ${id} and status in ('published', 'draft') order by status = 'published' desc, version desc limit 1`;
    if (!v || !(await isRetained(id))) continue;
    // calculs et cohérence aussitôt ; les deux relectures, par des agents Claude, dans le circuit (republié seulement si tout est vert)
    if (!(await (await import('./pipeline')).startPipeline(id, null))) await runMachineChecks(v.id);
    n++;
  }
  return n;
}
/** Retirer (avec une raison) : écarté, invisible pour les élèves aussitôt ; plus rien ne se rédige ni ne se relit. */
export async function retire(courseIds: number[], reason: string) {
  return setApproval('course', courseIds, 'ecarte', reason.slice(0, 300) || 'Retiré par le propriétaire');
}
