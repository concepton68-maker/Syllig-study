import { redirectIfEvalRunning } from '@/lib/eval-lock';
import { ConfirmButton } from '@/components/ConfirmButton';
import { todayInfo } from '@/lib/goal';
import { strictClosed } from '@/lib/planning';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { loadCourse } from '../data';
import { publicQuestion } from '@/lib/course-format';
import { versionById } from '@/lib/progress';
import { ActivityTracker } from '@/components/ActivityTracker';
import { WorkHeader } from '@/components/WorkHeader';
import { PaneScreen } from '@/components/Layout';
import { ExercisesPlayer, type Solved } from './Player';
import { restartExercises } from './actions';
import { mathQuestionIds } from '@/lib/math-text';
import { scratchOf } from '@/lib/scratch';

export const dynamic = 'force-dynamic';

export default async function ExercisesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { student, course, version, progress } = await loadCourse(id);
  await redirectIfEvalRunning(student.id);   // RM-EVA-017
  // planning en Strict : hors séance, seules les révisions sont ouvertes (RM-TPS-018)
  if (await strictClosed(student.id, student.settings)) redirect('/eleve?hors=1');
  const { guard, ...ti } = await todayInfo(student.id, student.settings);
  let [sub] = await sql<{ id: string; version_id: string; answers: Record<string, string>; auto_results: Record<string, boolean> | null; self_check: Record<string, boolean> | null; submitted_at: Date | null; checked_at: Date | null }[]>`
    select id, version_id, answers, auto_results, self_check, submitted_at, checked_at from exercise_submissions
    where student_id = ${student.id} and course_id = ${course.id} order by created_at desc limit 1`;
  // « Faire refaire » (demande du parent) : une nouvelle série d'exercices, vierge
  if (!sub || (progress.redo_at && sub.submitted_at && sub.submitted_at < progress.redo_at)) {
    [sub] = await sql`insert into exercise_submissions (student_id, course_id, version_id) values (${student.id}, ${course.id}, ${version.id})
      returning id, version_id, answers, auto_results, self_check, submitted_at, checked_at`;
  }
  // les réponses restent liées à la version sur laquelle elles ont été faites
  const doc = (sub.version_id === version.id ? version : await versionById(sub.version_id))!.document;
  const ex = doc.exercises;
  // corrigés envoyés au navigateur seulement après la remise
  const solved: Record<string, Solved> | null = sub.submitted_at
    ? Object.fromEntries(ex.items.map(q => [q.id, { solution: q.solution, auto: q.id in (sub.auto_results ?? {}) ? sub.auto_results![q.id] : null }]))
    : null;

  const [{ fresh }] = await sql<{ fresh: boolean }[]>`select exists (select 1 from points_ledger where student_id = ${student.id} and course_id = ${course.id}
    and reason = 'Exercices terminés' and at > now() - interval '15 minutes') as fresh`;
  return (
    <PaneScreen top={
      <WorkHeader back={`/eleve/cours/${course.id}`} guard={guard} kicker={`${course.subject} · ${course.chapter} · environ ${ex.duration_min} min · ${ex.pass_threshold}/10 conseillé avant l’évaluation`} title={course.title} step="② Exercices">
        {!sub.checked_at && <ActivityTracker kind="exercises" courseId={course.id} where={`${course.title} · ② Exercices`} idleSeconds={student.settings.idle_seconds} {...ti} />}
      </WorkHeader>
    }>
      <ExercisesPlayer pointsJustEarned={fresh} key={sub.id} courseId={id} mathIds={mathQuestionIds(course.subject, ex.items)} submissionId={sub.id} scratch={await scratchOf('exercises', sub.id)} items={ex.items.map(publicQuestion)} texts={ex.texts} initial={sub.answers} submitted={!!sub.submitted_at}
        solved={solved} checked={!!sub.checked_at} initialSelf={sub.self_check ?? {}} threshold={ex.pass_threshold}
        instructions={<>{ex.instructions ? `${ex.instructions} ` : ''}Ici, pas de note : tu t’entraînes. <Link href={`/eleve/cours/${course.id}/lecon${progress.lesson_done_at ? '?debut=1' : ''}`} className="font-semibold" data-step-back="lecon">{progress.lesson_done_at ? 'Relire la leçon' : 'Lire la leçon d’abord'}</Link></>}
        after={
          <div className="flex flex-wrap gap-3 pt-2">
            <Link className="btn btn-primary" href={`/eleve/cours/${course.id}/evaluation`}>③ Passer à l’évaluation</Link>
            <form action={restartExercises.bind(null, id)}><ConfirmButton className="btn" message="Recommencer les exercices ? Ton score actuel reste dans ton historique.">Refaire les exercices</ConfirmButton></form>
            <Link className="btn" href={`/eleve/cours/${course.id}/lecon?debut=1`} data-step-back="lecon">Relire la leçon</Link>
          </div>
        } />
    </PaneScreen>
  );
}
