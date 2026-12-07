'use server';
import { sql } from '@/lib/db';
import { loadCourse } from '../data';
import { lessonState, type CheckpointPublic } from './state';
import { awardOnce, recomputeMastery } from '@/lib/progress';
import { logEvent } from '@/lib/activity';
import { noteAnswers } from '@/lib/review-targets';

export type CheckpointResult = { correct: boolean; message?: string; next?: CheckpointPublic | null; lessonDone?: boolean };

async function finishIfComplete(studentId: string, courseId: number, versionId: string, passedAll: boolean) {
  if (!passedAll) return false;
  const r = await sql`update course_progress set lesson_done_at = now(), updated_at = now()
    where student_id = ${studentId} and course_id = ${courseId} and lesson_done_at is null returning 1`;
  if (r.length) {
    await logEvent(studentId, 'lecon_terminee', { courseId, data: { version: versionId } });
    await awardOnce(studentId, courseId, 'lesson', 50, 'Leçon terminée');
    await recomputeMastery(studentId, courseId);
  }
  return true;
}

export async function answerCheckpoint(courseIdParam: string, partIndex: number, choice: number): Promise<CheckpointResult> {
  const { student, course, version, doc, progress } = await loadCourse(courseIdParam);
  const st = await lessonState(student.id, course.id, version.id, doc, !!progress.lesson_done_at);
  if (partIndex !== st.current) return { correct: false, message: 'Cette question n’est plus d’actualité, la page va se mettre à jour.' };
  const cp = doc.lesson.parts[partIndex].checkpoint!;
  const variant = st.variantIndex(partIndex);
  const v = cp.variants[variant];
  const correct = choice === v.answer;
  // premier essai à ce point de contrôle (cette version de la leçon) : nourrit les questions « à revoir »
  const [{ first }] = await sql<{ first: boolean }[]>`select not exists (select 1 from checkpoint_answers where student_id = ${student.id} and course_id = ${course.id}
    and version_id = ${version.id} and part_index = ${partIndex}) as first`;
  await sql`insert into checkpoint_answers (student_id, course_id, version_id, part_index, variant, choice, correct)
    values (${student.id}, ${course.id}, ${version.id}, ${partIndex}, ${variant}, ${choice}, ${correct})`;
  if (first) await noteAnswers(student.id, course.id, doc, [{ key: `cp:${partIndex}:${variant}`, correct }], 'point_controle', `${version.id}:${partIndex}`);
  await logEvent(student.id, correct ? 'point_controle_reussi' : 'point_controle_a_reessayer', { courseId: course.id, data: { partie: partIndex + 1, variante: variant + 1 } });
  if (correct) {
    await awardOnce(student.id, course.id, `cp-${partIndex}`, 10, `Point de contrôle réussi (partie ${partIndex + 1})`);
    const after = await lessonState(student.id, course.id, version.id, doc, false);
    const done = await finishIfComplete(student.id, course.id, version.id, after.current === -1);
    return { correct: true, message: v.explanation, lessonDone: done };
  }
  const after = await lessonState(student.id, course.id, version.id, doc, false);
  return { correct: false, message: v.hint ?? 'Relis la partie, puis réessaie avec une nouvelle question.', next: after.checkpoint };
}

export async function completeLessonWithoutCheckpoint(courseIdParam: string) {
  const { student, course, version, doc, progress } = await loadCourse(courseIdParam);
  const st = await lessonState(student.id, course.id, version.id, doc, !!progress.lesson_done_at);
  await finishIfComplete(student.id, course.id, version.id, st.current === -1);
}

/** « Tu as compris cette leçon ? » (RM-CRS-038) : une note par élève et par version en ligne ; jamais utilisée pour noter l'élève. */
export async function rateLesson(courseId: string, stars: number, reasons: string[]) {
  const { student, course, progress } = await loadCourse(courseId);
  if (!progress.lesson_done_at || !student.settings.course_rating) return { ok: false };
  const { recordRating } = await import('@/lib/ratings');
  return { ok: await recordRating(student.id, course.id, Number(stars), Array.isArray(reasons) ? reasons.map(String).slice(0, 4) : []) };
}

/** « Explique-moi autrement » (RM-CRS-041) : l'élève ouvre la seconde explication d'une partie (bouton, ou proposée après deux erreurs).
 *  Gardé pour compter, par partie, les élèves qui en ont eu besoin ; jamais compté contre l'élève. */
export async function openAlt(courseIdParam: string, partIndex: number, trigger: 'bouton' | 'erreurs') {
  const { student, course, version, doc, progress } = await loadCourse(courseIdParam);
  const part = Number.isInteger(partIndex) ? doc.lesson.parts[partIndex] : undefined;
  if (!part?.autrement?.length) return { ok: false };
  const st = await lessonState(student.id, course.id, version.id, doc, !!progress.lesson_done_at);
  if (st.current !== -1 && partIndex > st.current) return { ok: false };
  const t = trigger === 'erreurs' ? 'erreurs' : 'bouton';
  await sql`insert into lesson_alt_views (student_id, course_id, version_id, part_index, trigger) values (${student.id}, ${course.id}, ${version.id}, ${partIndex}, ${t})`;
  await logEvent(student.id, 'partie_autrement', { courseId: course.id, data: { partie: partIndex + 1, declencheur: t } });
  return { ok: true };
}
