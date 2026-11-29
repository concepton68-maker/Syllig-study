import 'server-only';
import { sql } from './db';
import { versionById } from './progress';
import type { CourseDocument } from './course-format';
import { evaluationAnswers, exerciseAnswers, reviewAnswer, skillTable, SKILL_WINDOW_DAYS, type SkillAnswer, type SkillSource } from './skills';

// Lecture des réponses mesurées pour les compétences (définition exacte : src/lib/skills.ts).
// Sert au Bilan du parent (60 jours) et au déclenchement du petit entraînement (14 jours, src/lib/practice.ts).

/** Premiers essais aux questions corrigées par la plateforme, avec leurs compétences, sur les `days` derniers jours. */
export async function skillAnswers(studentId: string, days: number): Promise<SkillAnswer[]> {
  const since = sql`now() - make_interval(days => ${days})`;
  const docs = new Map<string, CourseDocument | null>();
  const doc = async (id: string) => { if (!docs.has(id)) docs.set(id, (await versionById(id))?.document ?? null); return docs.get(id)!; };
  const subj = new Map((await sql<{ id: number; subject: string }[]>`select c.id, sj.name as subject from courses c join chapters ch on ch.id = c.chapter_id
    join subjects sj on sj.id = ch.subject_id`).map(r => [r.id, r.subject]));
  const out: SkillAnswer[] = [];
  const push = (course_id: number, at: Date, source: SkillSource, a: { skills: SkillAnswer['skills']; correct: boolean }) => {
    if (a.skills.length) out.push({ subject: subj.get(course_id) ?? '', course_id, skills: a.skills, correct: a.correct, at, source });
  };
  const exs = await sql<{ course_id: number; version_id: string; auto_results: Record<string, boolean> | null; answers: Record<string, string>; submitted_at: Date }[]>`
    select course_id, version_id, auto_results, answers, submitted_at from exercise_submissions
    where student_id = ${studentId} and submitted_at is not null and submitted_at >= ${since} and auto_results is not null`;
  for (const e of exs) { const d = await doc(e.version_id); if (d) for (const a of exerciseAnswers(d, e.auto_results, e.answers)) push(e.course_id, e.submitted_at, 'exercices', a); }
  const items = await sql<{ course_id: number; version_id: string | null; key: string; correct: boolean; answered_at: Date; kind: string }[]>`
    select i.course_id, s.questions->i.idx->>'version_id' as version_id, i.key, i.correct, i.answered_at, s.kind
    from review_items i join review_sessions s on s.id = i.session_id where i.student_id = ${studentId} and i.answered_at >= ${since}`;
  for (const i of items) {
    const d = i.version_id ? await doc(i.version_id) : null;
    const a = d ? reviewAnswer(d, i.key, i.correct) : null;
    if (a) push(i.course_id, i.answered_at, i.kind === 'entrainement' ? 'entrainements' : i.kind === 'rattrapage' ? 'petits' : 'revisions', a);
  }
  const evs = await sql<{ course_id: number; version_id: string; variant: number; scores: Record<string, number> | null; answers: Record<string, string>; submitted_at: Date }[]>`
    select course_id, version_id, variant, scores, answers, submitted_at from eval_attempts
    where student_id = ${studentId} and status = 'graded' and redo_at is null and submitted_at >= ${since}`;
  for (const e of evs) { const d = await doc(e.version_id); if (d) for (const a of evaluationAnswers(d, e.variant, e.scores, e.answers)) push(e.course_id, e.submitted_at, 'evaluations', a); }
  return out;
}

/** Onglet « Compétences » : le tableau des 60 derniers jours. */
export async function skillOverview(studentId: string) {
  return skillTable(await skillAnswers(studentId, SKILL_WINDOW_DAYS));
}
