import 'server-only';
import { sql } from './db';
import { altStatsFrom, ALT_DAYS, type AltPart } from './alt-core';
import type { CourseDocument } from './course-format';
export * from './alt-core';

/** « Autrement » ouvert, par partie, pour la version en ligne d'un cours (RM-CRS-043). null si aucune partie n'a d'explication « autrement ». */
export async function altStats(courseId: number): Promise<AltPart[] | null> {
  const [v] = await sql<{ id: string; document: CourseDocument }[]>`select id, document from course_versions where course_id = ${courseId} and status = 'published'`;
  const parts = v?.document?.lesson?.parts;
  if (!parts?.some(p => p.autrement?.length)) return null;
  const since = new Date(Date.now() - ALT_DAYS * 86400_000);
  const views = await sql<{ student: string; part: number; at: Date }[]>`select student_id as student, part_index as part, at from lesson_alt_views where version_id = ${v.id} and at >= ${since}`;
  const answers = await sql<{ student: string; part: number; at: Date }[]>`select student_id as student, part_index as part, answered_at as at from checkpoint_answers where version_id = ${v.id} and answered_at >= ${since}`;
  return altStatsFrom(parts.map(p => ({ title: p.title, hasAlt: !!p.autrement?.length, hasCheckpoint: !!p.checkpoint })), views, answers, since);
}
