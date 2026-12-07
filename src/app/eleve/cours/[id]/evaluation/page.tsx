import { ConfirmButton } from '@/components/ConfirmButton';
import Link from 'next/link';
import { evalMinutes } from '@/lib/settings';
import { redirect } from 'next/navigation';
import { strictClosed } from '@/lib/planning';
import { sql } from '@/lib/db';
import { loadCourse } from '../data';
import { publicQuestion } from '@/lib/course-format';
import { versionById } from '@/lib/progress';
import { getAttempt, expireIfNeeded, abortLeft } from '@/lib/evaluation';
import { ActivityTracker } from '@/components/ActivityTracker';
import { WorkHeader } from '@/components/WorkHeader';
import { Screen, PaneScreen } from '@/components/Layout';
import { EvalRunner } from './Runner';
import { startEvaluation } from './actions';
import { evalAvailability } from '@/lib/evaluation';
import { mathQuestionIds } from '@/lib/math-text';
import { scratchOf } from '@/lib/scratch';

export const dynamic = 'force-dynamic';

export default async function EvaluationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { student, course, doc } = await loadCourse(id);
  const [cur] = await sql<{ id: string }[]>`select id from eval_attempts where student_id = ${student.id} and course_id = ${course.id}
    and status in ('requested','approved','in_progress','submitted') order by attempt_no desc limit 1`;
  let attempt = cur ? await getAttempt(cur.id) : null;
  if (attempt) attempt = await expireIfNeeded(attempt);
  if (attempt?.status === 'submitted') redirect(`/eleve/cours/${course.id}/bilan/${attempt.id}`);
  if (attempt?.status !== 'in_progress' && await strictClosed(student.id, student.settings)) redirect('/eleve?hors=1');   // RM-TPS-018

  const header = (
    <WorkHeader back={attempt?.status !== 'in_progress' ? `/eleve/cours/${course.id}` : undefined} kicker={`${course.subject} · ${course.chapter}`} title={course.title} step="③ Évaluation"
      stepMore={attempt ? `tentative ${attempt.attempt_no}` : undefined}>
      {attempt?.status === 'in_progress' && <ActivityTracker kind="evaluation" courseId={course.id} idleSeconds={student.settings.idle_seconds} canPause={student.settings.eval_pause} where={`${course.title} · ③ Évaluation`} />}
    </WorkHeader>
  );

  if (attempt?.status === 'in_progress') {
    // pause demandée en cours : la copie reste cachée et le chrono arrêté jusqu'à « Reprendre »
    const [paused] = await sql`select 1 from student_pauses where attempt_id = ${attempt.id} and ended_at is null`;
    if (paused) return <PaneScreen top={header}><div className="card muted" data-eval-paused>Évaluation en pause.</div></PaneScreen>;
    const v = (await versionById(attempt.version_id))!.document.evaluation;
    const variant = v.variants[attempt.variant % v.variants.length];
    return (
      <PaneScreen top={header}>
          <EvalRunner mathIds={mathQuestionIds(course.subject, variant.sections.flatMap(x => x.questions))} scratch={await scratchOf('eval', attempt.id)} courseId={id} attemptId={attempt.id} abortLeft={await abortLeft(attempt)} canPause={student.settings.eval_pause} remaining={Math.max(0, Math.round((attempt.deadline_at!.getTime() - Date.now()) / 1000))}
            sections={variant.sections.map(s => ({ label: s.label, questions: s.questions.map(publicQuestion) }))} texts={variant.texts}
            initial={attempt.answers} total={v.total_points} />
      </PaneScreen>
    );
  }

  const av = await evalAvailability(student.id, course.id, student.settings.retry_delay_days);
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
          <form action={startEvaluation.bind(null, id)}>{student.settings.eval_requires_approval && !('pending' in av)
            ? <ConfirmButton className="btn btn-primary min-h-[52px] px-7">Demander à passer l’évaluation</ConfirmButton>
            // RM-EVA-015 : le chrono ne part qu'après confirmation (un mauvais clic ne lance rien)
            : <ConfirmButton className="btn btn-primary min-h-[52px] px-7" data-eval-start
                message={`On commence ? Le chrono part maintenant : ${evalMinutes(doc.evaluation.duration_min, student.settings)} min. La leçon et les exercices seront fermés jusqu’à la fin.`}
                confirmLabel="Commencer" cancelLabel="Pas maintenant">{`Commencer · ${evalMinutes(doc.evaluation.duration_min, student.settings)} min${student.settings.extra_time ? ' (tiers-temps)' : ''}`}</ConfirmButton>}</form>
        ) : 'pending' in av && av.pending?.status === 'requested' ? (
          <p className="m-0 rounded-xl bg-soft px-4 py-3">Ta demande est envoyée à ton parent. L’évaluation s’ouvrira dès son accord.</p>
        ) : 'readyAt' in av && av.readyAt ? (
          <p className="m-0 rounded-xl bg-soft px-4 py-3">Nouvelle tentative possible à partir du {av.readyAt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })} : laisser passer quelques jours permet de vérifier que c’est bien retenu.</p>
        ) : (
          <p className="m-0 rounded-xl bg-soft px-4 py-3">{'reason' in av ? av.reason : ''} <Link href={`/eleve/cours/${course.id}/exercices`}>Aller aux exercices</Link></p>
        )}
        {/* revenir en arrière quand on veut (demande du propriétaire, 06/12/2026) : jamais pendant une évaluation commencée */}
        <nav aria-label="Revoir avant" className="flex flex-wrap items-center gap-2 pt-3 border-t border-line" data-step-back-nav>
          <span className="text-sm muted">Pas encore prêt ?</span>
          <Link className="btn btn-sm" href={`/eleve/cours/${course.id}/lecon?debut=1`} data-step-back="lecon">① Relire la leçon</Link>
          <Link className="btn btn-sm" href={`/eleve/cours/${course.id}/exercices`} data-step-back="exercices">② Refaire des exercices</Link>
        </nav>
      </section>
    </Screen>
  );
}
