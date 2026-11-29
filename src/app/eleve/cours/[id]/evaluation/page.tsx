import { ConfirmButton } from '@/components/ConfirmButton';
import Link from 'next/link';
import { evalMinutes } from '@/lib/settings';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { loadCourse } from '../data';
import { publicQuestion } from '@/lib/course-format';
import { versionById } from '@/lib/progress';
import { getAttempt, expireIfNeeded } from '@/lib/evaluation';
import { ActivityTracker } from '@/components/ActivityTracker';
import { Screen, PaneScreen } from '@/components/Layout';
import { EvalRunner } from './Runner';
import { startEvaluation } from './actions';
import { evalAvailability } from '@/lib/evaluation';
import { mathQuestionIds } from '@/lib/math-text';
import { scratchOf } from '@/lib/scratch';

export const dynamic = 'force-dynamic';

export default async function EvaluationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { student, course, doc, progress } = await loadCourse(id);
  if (!progress.lesson_done_at) redirect(`/eleve/cours/${course.id}/lecon`);
  const [cur] = await sql<{ id: string }[]>`select id from eval_attempts where student_id = ${student.id} and course_id = ${course.id}
    and status in ('requested','approved','in_progress','submitted') order by attempt_no desc limit 1`;
  let attempt = cur ? await getAttempt(cur.id) : null;
  if (attempt) attempt = await expireIfNeeded(attempt);
  if (attempt?.status === 'submitted') redirect(`/eleve/cours/${course.id}/bilan/${attempt.id}`);

  const header = (
    <div className="card p-4 flex flex-wrap items-center justify-between gap-3 qhead">
      <div className="flex items-center gap-3 flex-wrap">
        {attempt?.status !== 'in_progress' && <Link className="btn" href={`/eleve/cours/${course.id}`}>‹ Quitter</Link>}
        <div><div className="lbl">{course.subject} · {course.chapter}</div><h1 className="font-[family-name:var(--font-display)] !text-lg font-bold m-0 leading-snug">{course.title} · ③ Évaluation{attempt ? ` · tentative ${attempt.attempt_no}` : ''}</h1></div>
      </div>
      {attempt?.status === 'in_progress' && <ActivityTracker kind="evaluation" courseId={course.id} idleSeconds={student.settings.idle_seconds} canPause={student.settings.eval_pause} where={`${course.title} · ③ Évaluation`} />}
    </div>
  );

  if (attempt?.status === 'in_progress') {
    // pause demandée en cours : la copie reste cachée et le chrono arrêté jusqu'à « Reprendre »
    const [paused] = await sql`select 1 from student_pauses where attempt_id = ${attempt.id} and ended_at is null`;
    if (paused) return <PaneScreen top={header}><div className="card muted" data-eval-paused>Évaluation en pause.</div></PaneScreen>;
    const v = (await versionById(attempt.version_id))!.document.evaluation;
    const variant = v.variants[attempt.variant % v.variants.length];
    return (
      <PaneScreen top={header}>
          <EvalRunner mathIds={mathQuestionIds(course.subject, variant.sections.flatMap(x => x.questions))} scratch={await scratchOf('eval', attempt.id)} courseId={id} attemptId={attempt.id} remaining={Math.max(0, Math.round((attempt.deadline_at!.getTime() - Date.now()) / 1000))}
            sections={variant.sections.map(s => ({ label: s.label, questions: s.questions.map(publicQuestion) }))} texts={variant.texts}
            initial={attempt.answers} total={v.total_points} />
      </PaneScreen>
    );
  }

  const av = await evalAvailability(student.id, course.id, !!progress.exercises_done_at, student.settings.retry_delay_days);
  const [{ graded }] = await sql<{ graded: number }[]>`select count(*)::int as graded from eval_attempts where student_id = ${student.id} and course_id = ${course.id} and status = 'graded'`;
  return (
    <Screen top={header}>
      <section className="card p-7 max-w-[760px] w-full mx-auto flex flex-col gap-4">
        <h1 className="text-2xl font-bold">{graded ? 'Nouvelle tentative' : 'Avant de commencer l’évaluation'}</h1>
        {doc.evaluation.conditions && <p className="m-0">{doc.evaluation.conditions}</p>}
        <ul className="m-0 pl-5 list-disc flex flex-col gap-1.5 text-[15px]">
          <li><strong>{evalMinutes(doc.evaluation.duration_min, student.settings)} minutes</strong>{student.settings.extra_time ? ' (temps majoré d’un tiers)' : ''}, chrono tenu par le serveur. À la fin du temps, ta copie est remise automatiquement.</li>
          <li>Sans la leçon ni les corrigés. Le collage de texte est désactivé.</li>
          <li>Reste sur cette page jusqu’à la fin. Astuce : active « Ne pas déranger » avant de commencer.</li>
          <li>{graded ? 'C’est ta meilleure note qui compte.' : 'Tu pourras retenter plus tard : c’est ta meilleure note qui compte.'}</li>
        </ul>
        {av.ok || (('pending' in av) && av.pending?.status === 'approved') ? (
          <form action={startEvaluation.bind(null, id)}><ConfirmButton className="btn btn-primary min-h-[52px] px-7">{student.settings.eval_requires_approval && !('pending' in av) ? 'Demander à passer l’évaluation' : `Commencer · ${evalMinutes(doc.evaluation.duration_min, student.settings)} min${student.settings.extra_time ? ' (tiers-temps)' : ''}`}</ConfirmButton></form>
        ) : 'pending' in av && av.pending?.status === 'requested' ? (
          <p className="m-0 rounded-xl bg-soft px-4 py-3">Ta demande est envoyée à ton parent. L’évaluation s’ouvrira dès son accord.</p>
        ) : 'readyAt' in av && av.readyAt ? (
          <p className="m-0 rounded-xl bg-soft px-4 py-3">Nouvelle tentative possible à partir du {av.readyAt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })} : laisser passer quelques jours permet de vérifier que c’est bien retenu.</p>
        ) : (
          <p className="m-0 rounded-xl bg-soft px-4 py-3">{'reason' in av ? av.reason : ''} <Link href={`/eleve/cours/${course.id}/exercices`}>Aller aux exercices</Link></p>
        )}
      </section>
    </Screen>
  );
}
