import 'server-only';
import { sql } from './db';
import { evalQuestions, type CourseDocument } from './course-format';
import { questionPool, poolSkills } from './question-pool';

// Questions « à revoir » (maquette validée par le propriétaire le 29/11/2026). Règles RM-REV-101 à RM-REV-110
// (referentiel/revisions-ciblees.json, competences-mesurees.json, petit-entrainement.json). Fondements : retour sur les erreurs et nouvel essai (effet de test, Roediger & Karpicke
// 2006 ; retour correctif, Butler & Roediger 2008), espacement (Cepeda et al. 2006). Les intervalles 1, 3, 7 jours et les
// « deux bonnes réponses de suite » sont des choix : aucune étude ne fixe ces valeurs.
//  - devient « à revoir » une question de la banque (exercices et points de contrôle corrigés par la plateforme, src/lib/question-pool.ts)
//    dont le PREMIER essai est faux : point de contrôle (premier essai de la partie), série d'exercices remise, révision,
//    entraînement, petit entraînement ;
//  - une question d'évaluation n'est jamais reposée (l'évaluation doit rester inconnue) : une question d'une copie notée (non renvoyée
//    par « Faire refaire ») qui n'a pas tous ses points rend « à revoir » les AUTRES questions de la banque du même cours qui partagent
//    une de ses compétences ; sans compétence partagée, rien n'est ajouté ;
//  - calendrier propre : 1 jour après une erreur ; après une bonne réponse : 3 jours, puis 7 jours (bonnes réponses cumulées, `step`) ;
//    deux bonnes réponses de suite (`streak`) → la question n'est plus « à revoir » (le calendrier du cours n'a jamais changé) ;
//  - la révision du jour en prend au plus 3 par jour, les plus en retard d'abord (src/lib/revisions.ts).
export const TARGET_INTERVALS = [1, 3, 7];
export const TARGET_STREAK = 2;
export const TARGET_MAX = 3;

export type TargetSource = 'point_controle' | 'exercices' | 'revision' | 'entrainement' | 'rattrapage' | 'evaluation';
const dayIn = (n: number) => sql`(((now() at time zone 'Europe/Paris')::date + ${n}::int)::timestamp at time zone 'Europe/Paris')`;

async function markWrong(studentId: string, courseId: number, key: string, skillId: string | null, source: TargetSource, ref: string) {
  await sql`insert into review_targets (student_id, course_id, item_key, skill_id, source, source_ref, due_at)
    values (${studentId}, ${courseId}, ${key}, ${skillId}, ${source}, ${ref}, ${dayIn(TARGET_INTERVALS[0])})
    on conflict (student_id, course_id, item_key) where resolved_at is null do update set streak = 0, due_at = excluded.due_at,
      source = excluded.source, source_ref = excluded.source_ref, last_error_at = now(), skill_id = coalesce(review_targets.skill_id, excluded.skill_id)`;
}
async function markRight(studentId: string, courseId: number, key: string) {
  await sql`update review_targets set streak = streak + 1, step = least(step + 1, ${TARGET_INTERVALS.length - 1}),
      due_at = (((now() at time zone 'Europe/Paris')::date + (${TARGET_INTERVALS}::int[])[least(step + 1, ${TARGET_INTERVALS.length - 1}) + 1])::timestamp at time zone 'Europe/Paris'),
      resolved_at = case when streak + 1 >= ${TARGET_STREAK} then now() end
    where student_id = ${studentId} and course_id = ${courseId} and item_key = ${key} and resolved_at is null`;
}

/** Premiers essais à des questions de la banque : une erreur rend la question « à revoir », une bonne réponse la fait avancer.
 *  Les questions hors banque (ouvertes, avec texte support, évaluation) sont ignorées. */
export async function noteAnswers(studentId: string, courseId: number, doc: CourseDocument, answers: { key: string; correct: boolean }[], source: TargetSource, ref: string) {
  const pool = new Map(questionPool(doc).map(p => [p.key, p]));
  for (const a of answers) {
    const item = pool.get(a.key);
    if (!item) continue;
    if (a.correct) await markRight(studentId, courseId, a.key);
    else await markWrong(studentId, courseId, a.key, poolSkills(item)[0] ?? null, source, ref);
  }
}

/** Copie notée : les erreurs (moins que tous les points) rendent « à revoir » les questions de la banque qui partagent une compétence.
 *  Recalculé à chaque note (modification comprise) ; une copie renvoyée par « Faire refaire » ne compte plus. */
export async function noteEvaluation(attemptId: string) {
  const [a] = await sql<{ student_id: string; course_id: number; status: string; redo_at: Date | null; variant: number; scores: Record<string, number> | null; document: CourseDocument }[]>`
    select a.student_id, a.course_id, a.status, a.redo_at, a.variant, a.scores, v.document from eval_attempts a join course_versions v on v.id = a.version_id where a.id = ${attemptId}`;
  if (!a) return;
  await sql`delete from review_targets where source = 'evaluation' and source_ref = ${attemptId} and resolved_at is null`;
  if (a.status !== 'graded' || a.redo_at || !a.scores) return;
  // la banque du cours dans sa version publiée (celle que l'élève reverra), à défaut celle de la copie
  const [pub] = await sql<{ document: CourseDocument }[]>`select document from course_versions where course_id = ${a.course_id} and status = 'published'`;
  const pool = questionPool(pub?.document ?? a.document);
  for (const q of evalQuestions(a.document, a.variant)) {
    if (!(q.id in a.scores) || typeof q.points !== 'number' || Number(a.scores[q.id]) >= q.points - 1e-9) continue;
    const skills = new Set(q.skills ?? []);
    if (!skills.size) continue;   // sans compétence, aucune question liée : rien n'est ajouté
    for (const p of pool) {
      const shared = poolSkills(p).find(s => skills.has(s));
      if (shared) await markWrong(a.student_id, a.course_id, p.key, shared, 'evaluation', attemptId);
    }
  }
}

export type DueTarget = { id: number; course_id: number; item_key: string; skill_id: string | null; due_at: Date };
/** Questions « à revoir » dues (les plus en retard d'abord), sur les cours visibles du niveau ; une question d'exercice seulement
 *  si une série a été remise (les corrigés sont alors déjà connus). */
export async function dueTargets(studentId: string, levelCode: string, limit: number): Promise<DueTarget[]> {
  if (limit <= 0) return [];
  return sql<DueTarget[]>`select t.id, t.course_id, t.item_key, t.skill_id, t.due_at from review_targets t
    join courses c on c.id = t.course_id join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id
    where t.student_id = ${studentId} and t.resolved_at is null and t.due_at <= now() and sj.level_code = ${levelCode}
      and c.id in (select id from live_courses)
      and (t.item_key like 'cp:%' or exists (select 1 from exercise_submissions e where e.student_id = t.student_id and e.course_id = t.course_id and e.submitted_at is not null))
    order by t.due_at, t.created_at, t.id limit ${limit}`;
}
