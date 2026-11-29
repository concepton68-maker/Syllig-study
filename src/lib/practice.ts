import 'server-only';
import { sql } from './db';
import type { CourseDocument } from './course-format';
import { questionPool, poolSkills, skillLabel } from './question-pool';
import { skillAnswers } from './skills-data';
import type { Session } from './revisions';

// Petit entraînement immédiat (maquette validée par le propriétaire le 29/11/2026). Règles RM-PAR-101 à RM-PAR-108
// (referentiel/revisions-ciblees.json, competences-mesurees.json, petit-entrainement.json). Sans IA, sans note, sans toucher au calendrier des révisions espacées.
//  - proposé quand une même compétence d'un même cours (identifiant déclaré) a reçu 2 premiers essais faux en 14 jours (réponses
//    mesurées comme dans l'onglet « Compétences » : exercices, révisions, entraînements, évaluations à tous les points,
//    src/lib/skills.ts) ; après un petit entraînement terminé sur cette compétence, seules les erreurs suivantes comptent ;
//  - questions : celles de la banque du cours (exercices corrigés par la plateforme, jamais l'évaluation) qui ont cette compétence,
//    celles qui n'ont pas été réussies récemment d'abord ; 5 au plus ; pas proposé s'il y en a moins de 3 ;
//  - seulement si les exercices du cours sont remis (les corrigés y sont montrés) ;
//  - « Plus tard » : caché pour cette compétence jusqu'au lendemain (minuit, heure de Paris) ;
//  - les réponses nourrissent les questions « à revoir » (src/lib/review-targets.ts), comme toute séance.
export const PRACTICE_WRONG = 2;
export const PRACTICE_DAYS = 14;
export const PRACTICE_SIZE = 5;
export const PRACTICE_MIN = 3;

export type PracticeOffer = { course_id: number; title: string; skill_id: string; label: string; n: number; started: boolean };

async function versionFor(studentId: string, courseId: number) {
  const [v] = await sql<{ id: string; document: CourseDocument }[]>`select v.id, v.document from course_versions v
    join course_progress p on p.course_id = v.course_id and p.student_id = ${studentId} and p.exercises_done_at is not null
    where v.course_id = ${courseId} and v.status = 'published' and v.course_id in (select id from live_courses)`;
  return v ?? null;
}

/** La carte de l'accueil : une séance commencée, sinon la compétence la plus récemment ratée deux fois. */
export async function practiceOffer(studentId: string, levelCode: string): Promise<PracticeOffer | null> {
  const [cur] = await sql<{ course_id: number; skill_id: string; n: number; title: string; document: CourseDocument }[]>`
    select s.course_id, s.skill_id, jsonb_array_length(s.questions)::int as n, c.title, v.document from review_sessions s join courses c on c.id = s.course_id
    join course_versions v on v.id = (s.questions->0->>'version_id')::uuid
    where s.student_id = ${studentId} and s.kind = 'rattrapage' and s.finished_at is null order by s.created_at desc limit 1`;
  if (cur) return { course_id: cur.course_id, title: cur.title, skill_id: cur.skill_id, label: skillLabel(cur.document, cur.skill_id), n: cur.n, started: true };
  const answers = (await skillAnswers(studentId, PRACTICE_DAYS)).filter(a => !a.correct);
  if (!answers.length) return null;
  const done = await sql<{ course_id: number; skill_id: string; at: Date }[]>`select course_id, skill_id, max(finished_at) as at from review_sessions
    where student_id = ${studentId} and kind = 'rattrapage' and finished_at is not null group by course_id, skill_id`;
  const later = await sql<{ course_id: number; skill_id: string }[]>`select course_id, skill_id from practice_later where student_id = ${studentId} and until > now()`;
  const inLevel = new Set((await sql<{ id: number }[]>`select c.id from courses c join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id
    where sj.level_code = ${levelCode} and c.id in (select id from live_courses)`).map(r => r.id));
  // erreurs par cours et compétence, depuis le dernier petit entraînement terminé sur cette compétence
  const wrong = new Map<string, { course_id: number; skill_id: string; n: number; last: number }>();
  for (const a of answers) for (const s of a.skills) {
    const since = done.find(d => d.course_id === a.course_id && d.skill_id === s.id)?.at.getTime() ?? 0;
    if (a.at.getTime() <= since) continue;
    const k = `${a.course_id}|${s.id}`;
    const w = wrong.get(k) ?? { course_id: a.course_id, skill_id: s.id, n: 0, last: 0 };
    w.n++; w.last = Math.max(w.last, a.at.getTime()); wrong.set(k, w);
  }
  const cands = [...wrong.values()].filter(w => w.n >= PRACTICE_WRONG && inLevel.has(w.course_id) && !later.some(l => l.course_id === w.course_id && l.skill_id === w.skill_id))
    .sort((a, b) => b.last - a.last);
  for (const w of cands) {
    const v = await versionFor(studentId, w.course_id);
    if (!v) continue;
    const n = questionPool(v.document).filter(p => poolSkills(p).includes(w.skill_id)).length;
    if (n < PRACTICE_MIN) continue;
    const [c] = await sql<{ title: string }[]>`select title from courses where id = ${w.course_id}`;
    return { course_id: w.course_id, title: c.title, skill_id: w.skill_id, label: skillLabel(v.document, w.skill_id), n: Math.min(PRACTICE_SIZE, n), started: false };
  }
  return null;
}

/** La séance : celle qui est commencée pour cette compétence, sinon une nouvelle (si la carte la proposerait). */
export async function openPractice(studentId: string, courseId: number, skillId: string, levelCode: string): Promise<Session | null> {
  const [cur] = await sql<Session[]>`select id, kind, questions, created_at, finished_at, course_id, skill_id from review_sessions
    where student_id = ${studentId} and kind = 'rattrapage' and course_id = ${courseId} and skill_id = ${skillId} and finished_at is null order by created_at desc limit 1`;
  if (cur) return cur;
  const offer = await practiceOffer(studentId, levelCode);
  if (!offer || offer.started || offer.course_id !== courseId || offer.skill_id !== skillId) return null;
  const v = await versionFor(studentId, courseId);
  if (!v) return null;
  const items = questionPool(v.document).filter(p => poolSkills(p).includes(skillId));
  // pas réussies récemment d'abord : jamais réussies, puis réussies il y a le plus longtemps (révisions, entraînements, exercices)
  const okAt = new Map<string, number>();
  for (const r of await sql<{ key: string; at: Date }[]>`select key, max(answered_at) as at from review_items where student_id = ${studentId} and course_id = ${courseId} and correct group by key`)
    okAt.set(r.key, r.at.getTime());
  for (const e of await sql<{ auto_results: Record<string, boolean>; at: Date }[]>`select auto_results, submitted_at as at from exercise_submissions
      where student_id = ${studentId} and course_id = ${courseId} and submitted_at is not null and auto_results is not null`)
    for (const [id, ok] of Object.entries(e.auto_results)) if (ok) okAt.set(`ex:${id}`, Math.max(okAt.get(`ex:${id}`) ?? 0, e.at.getTime()));
  const label = skillLabel(v.document, skillId);
  const questions = items.map(p => ({ p, t: okAt.get(p.key) ?? -1, r: Math.random() })).sort((a, b) => a.t - b.t || a.r - b.r).slice(0, PRACTICE_SIZE)
    .map(x => ({ course_id: courseId, version_id: v.id, key: x.p.key, skill: label }));
  const [s] = await sql<Session[]>`insert into review_sessions (student_id, kind, course_id, skill_id, questions) values (${studentId}, 'rattrapage', ${courseId}, ${skillId}, ${sql.json(questions)})
    returning id, kind, questions, created_at, finished_at, course_id, skill_id`;
  return s;
}

/** « Plus tard » : la carte de cette compétence revient demain. */
export async function practiceLater(studentId: string, courseId: number, skillId: string) {
  await sql`insert into practice_later (student_id, course_id, skill_id, until)
    values (${studentId}, ${courseId}, ${skillId}, (((now() at time zone 'Europe/Paris')::date + 1)::timestamp at time zone 'Europe/Paris'))
    on conflict (student_id, course_id, skill_id) do update set until = excluded.until`;
}
