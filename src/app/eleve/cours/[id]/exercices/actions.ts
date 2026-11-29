'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { loadCourse } from '../data';
import { autoCorrect } from '@/lib/course-format';
import { awardOnce, recomputeMastery, versionById } from '@/lib/progress';
import { logEvent } from '@/lib/activity';
import { noteAnswers } from '@/lib/review-targets';

const Answers = z.record(z.string().max(40), z.string().max(8000));

async function current(studentId: string, courseId: number) {
  const [s] = await sql<{ id: string; version_id: string; answers: Record<string, string>; submitted_at: Date | null; checked_at: Date | null }[]>`
    select id, version_id, answers, submitted_at, checked_at from exercise_submissions
    where student_id = ${studentId} and course_id = ${courseId} order by created_at desc limit 1`;
  return s ?? null;
}

export async function saveExerciseDraft(courseIdParam: string, answers: Record<string, string>) {
  const { student, course } = await loadCourse(courseIdParam);
  const a = Answers.parse(answers);
  const s = await current(student.id, course.id);
  if (!s || s.submitted_at) return { ok: false };
  await sql`update exercise_submissions set answers = answers || ${sql.json(a)} where id = ${s.id}`;
  return { ok: true };
}

// Remise des réponses : les corrigés deviennent visibles, les questions automatiques sont corrigées.
export async function submitExercises(courseIdParam: string, answers: Record<string, string>) {
  const { student, course } = await loadCourse(courseIdParam);
  const a = Answers.parse(answers);
  const s = await current(student.id, course.id);
  if (!s || s.submitted_at) return;
  const doc = (await versionById(s.version_id))!.document;
  // réponses enregistrées + réponses de la page (une réponse vide de la page n'efface rien)
  Object.assign(a, { ...(s.answers ?? {}), ...Object.fromEntries(Object.entries(a).filter(([, v]) => v.trim() !== '')) });
  const auto: Record<string, boolean> = {};
  for (const q of doc.exercises.items) { const r = autoCorrect(q, a[q.id]); if (r !== null) auto[q.id] = r; }
  await sql`update exercise_submissions set answers = ${sql.json(a)}, auto_results = ${sql.json(auto)}, submitted_at = now() where id = ${s.id}`;
  // premier essai de chaque question répondue de cette série : une erreur rend la question « à revoir » (un champ vide n'est pas un essai)
  await noteAnswers(student.id, course.id, doc, Object.entries(auto).filter(([id]) => (a[id] ?? '').trim() !== '').map(([id, correct]) => ({ key: `ex:${id}`, correct })), 'exercices', s.id);
  await logEvent(student.id, 'exercices_remis', { courseId: course.id, data: { reponses: Object.values(a).filter(x => x.trim()).length, total: doc.exercises.items.length } });
  revalidatePath(`/eleve/cours/${course.id}/exercices`);
}

// Auto-correction guidée des réponses rédigées (l'élève compare avec le corrigé)
export async function validateExercises(courseIdParam: string, selfCheck: Record<string, boolean>) {
  const { student, course } = await loadCourse(courseIdParam);
  const s = await current(student.id, course.id);
  if (!s || !s.submitted_at || s.checked_at) return;
  const doc = (await versionById(s.version_id))!.document;
  const [{ auto_results }] = await sql<{ auto_results: Record<string, boolean> }[]>`select auto_results from exercise_submissions where id = ${s.id}`;
  // note retenue (maîtrise, parent) : seulement les questions corrigées par la plateforme ; l'auto-évaluation est gardée à part
  const autoIds = doc.exercises.items.filter(q => q.id in (auto_results ?? {})).map(q => q.id);
  const selfIds = doc.exercises.items.filter(q => !(q.id in (auto_results ?? {}))).map(q => q.id);
  const autoOk = autoIds.filter(id => auto_results[id]).length, selfOk = selfIds.filter(id => !!selfCheck[id]).length;
  const score = autoIds.length ? Math.round((10 * autoOk) / autoIds.length) : null;
  await sql`update exercise_submissions set self_check = ${sql.json(selfCheck)}, checked_at = now() where id = ${s.id}`;
  await sql`update course_progress set exercises_done_at = coalesce(exercises_done_at, now()),
    exercises_score = case when ${score}::int is null then exercises_score else greatest(coalesce(exercises_score, 0), ${score}::int) end, updated_at = now()
    where student_id = ${student.id} and course_id = ${course.id}`;
  // révision faite : des exercices refaits à partir de la veille de la date prévue la marquent comme faite
  const [rev] = await sql<{ id: number }[]>`update course_progress set next_review_at = null where student_id = ${student.id} and course_id = ${course.id}
    and next_review_at is not null and next_review_at <= now() + interval '1 day' returning course_id as id`;
  await logEvent(student.id, rev ? 'revision_faite' : 'exercices_termines', { courseId: course.id, data: { score_sur_10: score, auto_ok: autoOk, auto_total: autoIds.length, auto_eval_ok: selfOk, auto_eval_total: selfIds.length } });
  await awardOnce(student.id, course.id, 'exercises', 50, 'Exercices terminés');
  await recomputeMastery(student.id, course.id);
  revalidatePath(`/eleve/cours/${course.id}/exercices`);
}

export async function restartExercises(courseIdParam: string) {
  const { student, course, version, progress } = await loadCourse(courseIdParam);
  if (!progress.lesson_done_at) return;
  const s = await current(student.id, course.id);
  if (s && !s.checked_at) return;
  await sql`insert into exercise_submissions (student_id, course_id, version_id) values (${student.id}, ${course.id}, ${version.id})`;
  revalidatePath(`/eleve/cours/${course.id}/exercices`);
}
