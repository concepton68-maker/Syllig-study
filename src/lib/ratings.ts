import 'server-only';
import { sql } from './db';
import { statsFrom, isReason, RATING_DAYS, shownPct, shownAvg, type Stats, type AnswerIn } from './ratings-core';
export * from './ratings-core';

// Avis des élèves (RM-CRS-038) : lecture et enregistrement. Définitions et seuils : src/lib/ratings-core.ts.

/** La question est-elle à poser ? Leçon finie, réglage du parent actif, pas encore d'avis sur la version en ligne. */
export async function ratingAsked(studentId: string, courseId: number, versionId: string, enabled: boolean) {
  if (!enabled) return false;
  const [r] = await sql`select 1 from course_ratings where student_id = ${studentId} and version_id = ${versionId}`;
  return !r;
}

export async function recordRating(studentId: string, courseId: number, stars: number, reasons: string[]) {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return false;
  const [v] = await sql<{ id: string }[]>`select id from course_versions where course_id = ${courseId} and status = 'published'`;
  if (!v) return false;
  const keep = stars <= 3 ? [...new Set(reasons.filter(isReason))] : [];   // raisons seulement à 3 étoiles ou moins
  const rows = await sql`insert into course_ratings (student_id, course_id, version_id, stars, reasons) values (${studentId}, ${courseId}, ${v.id}, ${stars}, ${keep})
    on conflict (student_id, version_id) do nothing returning 1`;
  if (rows.length) {
    const { logEvent } = await import('./activity');
    await logEvent(studentId, 'lecon_notee', { courseId, data: { etoiles: stars, raisons: keep } });
  }
  return rows.length > 0;
}

/** Avis et résultats par cours (version en ligne seule). */
export async function courseStats(courseIds: number[]): Promise<Map<number, Stats>> {
  const out = new Map<number, Stats>();
  if (!courseIds.length) return out;
  const since = new Date(Date.now() - RATING_DAYS * 86400_000);
  const ratings = await sql<{ course_id: number; student: string; stars: number; reasons: string[]; at: Date }[]>`select r.course_id, r.student_id as student, r.stars, r.reasons, r.at
    from course_ratings r join course_versions v on v.id = r.version_id and v.status = 'published' where r.course_id in ${sql(courseIds)}`;
  const { publishedAnswers } = await import('./quality');
  const answers = await publishedAnswers(courseIds, { days: null, emptyWrong: true });
  const byCourse = new Map<number, AnswerIn[]>();
  for (const a of answers) {
    const qid = a.place === 'exercices' ? `exercice ${a.qid}` : `évaluation, sujet ${a.qid}`;
    byCourse.set(a.course_id, [...(byCourse.get(a.course_id) ?? []), { student: a.student, qid, correct: a.correct, at: a.at }]);
  }
  for (const id of courseIds) out.set(id, statsFrom(ratings.filter(r => r.course_id === id), byCourse.get(id) ?? [], since));
  return out;
}

/** Cours modèles d'une matière, triés par réussite au 1er essai, puis avis, puis nombre d'élèves (aucune somme) : exemples donnés à Claude (RM-CRS-039). */
export async function modelCourses(subjectId: number, exceptId?: number, limit = 2) {
  const cs = await sql<{ id: number; code: string | null; title: string }[]>`select c.id, c.code, c.title from courses c join chapters ch on ch.id = c.chapter_id
    where ch.subject_id = ${subjectId} and c.id <> ${exceptId ?? 0} and c.id in (select id from live_courses)
      and exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published')
      and exists (select 1 from course_ratings r where r.course_id = c.id)`;
  if (!cs.length) return [];
  const st = await courseStats(cs.map(c => c.id));
  return cs.filter(c => st.get(c.id)!.verdict === 'modele')
    .sort((a, b) => { const x = st.get(a.id)!, y = st.get(b.id)!;
      return shownPct(y.success!) - shownPct(x.success!) || shownAvg(y.avg!) - shownAvg(x.avg!) || y.answerers - x.answerers || a.id - b.id; }).slice(0, limit);
}
