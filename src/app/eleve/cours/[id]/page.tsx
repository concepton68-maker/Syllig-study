import Link from 'next/link';
import { sql } from '@/lib/db';
import { loadCourse } from './data';
import { PageTitle } from '@/components/Shell';
import { MasteryPill } from '@/components/Mastery';
import { Screen } from '@/components/Layout';
import { RichText } from '@/components/RichText';
import { evalAvailability } from '@/lib/evaluation';
import { questionPool, revisionDueFor } from '@/lib/revisions';

export const dynamic = 'force-dynamic';

export default async function CourseOverview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { student, course, doc, progress } = await loadCourse(id);
  const attempts = await sql<{ id: string; attempt_no: number; status: string; final_score: string | null; submitted_at: Date | null; redo_at: Date | null }[]>`
    select id, attempt_no, status, final_score, submitted_at, redo_at from eval_attempts where student_id = ${student.id} and course_id = ${course.id} order by attempt_no desc`;
  const [{ started }] = await sql<{ started: boolean }[]>`select exists (select 1 from checkpoint_answers where student_id = ${student.id} and course_id = ${course.id}) as started`;
  const base = `/eleve/cours/${course.id}`;
  // « Faire refaire » (demande du parent) : une série d'exercices, puis l'évaluation
  const [{ redoEx }] = progress.redo_at ? await sql<{ redoEx: boolean }[]>`select exists (select 1 from exercise_submissions where student_id = ${student.id} and course_id = ${course.id} and submitted_at > ${progress.redo_at}) as "redoEx"` : [{ redoEx: false }];
  const redo = !!progress.redo_at;
  const lessonDone = !!progress.lesson_done_at;
  const exDone = !!progress.exercises_done_at && (!redo || redoEx);
  const graded = attempts.filter(a => a.status === 'graded' && !a.redo_at);
  // les trois étapes sont toujours ouvertes (décision du propriétaire, 06/12/2026) : la leçon reste conseillée d'abord
  const steps = [
    { key: 'lecon', n: '①', name: 'Leçon', href: lessonDone ? `${base}/lecon?debut=1` : `${base}/lecon`, done: lessonDone, minutes: doc.lesson.duration_min,
      meta: lessonDone ? 'relire' : 'conseillé d’abord' },
    { key: 'exercices', n: '②', name: 'Exercices', href: `${base}/exercices`, done: exDone, minutes: doc.exercises.duration_min,
      meta: redo && !redoEx ? 'à refaire' : exDone ? `${progress.exercises_score !== null ? `${progress.exercises_score}/10 · ` : ''}refaire` : `${doc.exercises.duration_min} min` },
    { key: 'evaluation', n: '③', name: 'Évaluation', href: `${base}/evaluation`, done: graded.length > 0, minutes: doc.evaluation.duration_min,
      meta: `${doc.evaluation.duration_min} min` },
  ];
  // action principale : la première étape non terminée (ordre conseillé)
  const nextOpen = steps.find(x => !x.done);
  const main = nextOpen ?? steps[0];
  // cours déjà fait (maquette validée le 27/11/2026) : s'entraîner d'abord (effet de test), relire, repasser le test (autre sujet)
  const canTrain = !!progress.exercises_done_at && questionPool(doc).length > 0;
  const revDue = canTrain && await revisionDueFor(student.id, course.id, student.level_code);
  const av = !nextOpen ? await evalAvailability(student.id, course.id, student.settings.retry_delay_days) : null;
  const twoSubjects = doc.evaluation.variants.length > 1;
  const best = graded.reduce((m, a) => Math.max(m, Number(a.final_score)), -1);
  return (
    <Screen top={<PageTitle kicker={`${course.subject} · ${course.chapter}${course.code ? ` · ${course.code}` : ''}`} title={course.title}
        sub={<span className="inline-flex items-center gap-2 mt-1"><MasteryPill level={progress.mastery} started={started} /></span>}>
        <Link className="btn" href="/eleve/parcours">‹ Mes cours</Link>
      </PageTitle>}>
      {redo && <section className="card flex flex-col gap-1.5 !bg-brand-soft" data-redo-banner>
        <strong className="text-lg">Ton parent te demande de refaire ce test.</strong>
        {progress.redo_note && <span>« {progress.redo_note} »</span>}
        <span className="text-sm">{redoEx ? 'Exercices refaits : bravo.' : 'D’abord une série d’exercices pour t’entraîner,'} {redoEx ? 'L’évaluation' : 'puis l’évaluation'} (un autre sujet){progress.redo_after && progress.redo_after.getTime() > Date.now() ? ` à partir du ${progress.redo_after.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })}` : ''}.</span>
      </section>}
      <nav aria-label="Étapes du cours" className="grid grid-cols-3 gap-1.5 sm:gap-3" data-steps>
        {steps.map(s => {
          const cur = nextOpen?.key === s.key;
          return (
            <Link key={s.key} href={s.href} aria-current={cur ? 'step' : undefined} data-step={s.key}
              className={`flex flex-col gap-0.5 min-w-0 px-2.5 py-2 sm:p-3 rounded-xl no-underline ${cur ? 'border-2 border-brand bg-white text-ink' : s.done ? 'border border-brand-mid bg-brand-soft text-brand-dark' : 'border border-line bg-white text-ink'} hover:border-brand`}>
              <strong className="text-[13px] sm:text-[15px] truncate">{s.n} {s.name}{s.done ? ' ✓' : ''}</strong>
              <span className={`text-xs sm:text-[13px] truncate ${s.done ? '' : 'muted'}`}>{s.meta}</span>
            </Link>
          );
        })}
      </nav>
      {nextOpen ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link className="btn btn-primary min-h-12 px-6" href={main.href} data-main-step={main.key}>
              {`${main.key === 'lecon' && !started ? 'Commencer' : main.key === 'evaluation' ? (attempts.some(a => a.status === 'in_progress') ? 'Continuer' : 'Commencer') : 'Continuer'} ${main.key === 'lecon' ? 'la leçon' : main.key === 'exercices' ? 'les exercices' : 'l’évaluation'} · ${main.minutes} min`}
            </Link>
            {canTrain && !revDue && <Link className="btn min-h-12" href={`${base}/entrainement`} data-train>M’entraîner</Link>}
          </div>
          <span className="text-xs muted">Touche une étape pour y aller, quand tu veux.</span>
        </div>
      ) : (
        <div className="flex flex-col gap-3" data-redo>
          {best >= 0 && <span className="pill bg-brand-soft text-brand-dark self-start">Ta meilleure note : {best.toLocaleString('fr-FR')}/20</span>}
          <div className="grid gap-3 sm:grid-cols-3">
            {canTrain && (revDue
              ? <Link href="/eleve/revision" className="flex flex-col gap-1 p-4 rounded-2xl bg-brand text-white no-underline" data-train-revision>
                <strong className="text-lg">Ta révision du jour</strong><span className="text-sm opacity-90">Ce cours est à réviser aujourd’hui : l’entraînement sera possible après.</span></Link>
              : <Link href={`${base}/entrainement`} className="flex flex-col gap-1 p-4 rounded-2xl bg-brand text-white no-underline" data-train>
                <strong className="text-lg">M’entraîner</strong><span className="text-sm opacity-90">5 questions du cours, d’abord celles que tu n’as jamais vues en révision ni à l’entraînement, puis les plus anciennes</span></Link>)}
            <Link href={`${base}/lecon?debut=1`} className="flex flex-col gap-1 p-4 rounded-2xl bg-white border border-line text-ink no-underline hover:border-brand" data-reread>
              <strong className="text-lg">Relire la leçon</strong><span className="text-sm muted">Depuis le début, puis la fiche mémo</span></Link>
            {av?.ok || (av && 'pending' in av && av.pending?.status === 'approved') ? <Link href={`${base}/evaluation`} className="flex flex-col gap-1 p-4 rounded-2xl bg-white border border-line text-ink no-underline hover:border-brand" data-retake>
              <strong className="text-lg">Repasser le test</strong><span className="text-sm muted">{twoSubjects ? 'Un autre sujet que la dernière fois. ' : ''}Ta meilleure note reste.</span></Link>
              : <div className="flex flex-col gap-1 p-4 rounded-2xl bg-white border border-line" data-retake="plus-tard">
                <strong className="text-lg">Repasser le test</strong><span className="text-sm muted">{twoSubjects ? 'Un autre sujet que la dernière fois. ' : ''}Ta meilleure note reste.</span>
                <span className="text-sm">{av && 'readyAt' in av && av.readyAt ? `Possible à partir du ${av.readyAt.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' })} à ${av.readyAt.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })}` : av && 'pending' in av && av.pending ? ({ requested: 'Demande envoyée à ton parent', approved: 'Autorisée : tu peux la commencer', in_progress: 'Une évaluation est en cours', submitted: 'Ta dernière copie est en correction' } as Record<string, string>)[av.pending.status] ?? '' : ''}</span></div>}
          </div>
          {canTrain && <span className="text-sm muted">Se tester fait mieux retenir que relire.</span>}
        </div>
      )}
      {doc.lesson.objectives.length > 0 && (
        <details className="card !py-3">
          <summary className="cursor-pointer font-semibold">Ce que je vais savoir</summary>
          <ul className="mt-2 mb-0 pl-5 list-disc text-sm">{doc.lesson.objectives.map((o, i) => <li key={i}><RichText text={o} /></li>)}</ul>
        </details>
      )}
      {attempts.length > 0 && (
        <section className="card flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Mes tentatives d’évaluation</h2>
          {attempts.map(a => (
            <div key={a.id} className="flex flex-wrap items-center gap-3 py-2 border-t border-soft text-sm">
              <span className="w-28 font-semibold">Tentative {a.attempt_no}</span>
              <span className="flex-1">{a.status === 'graded' ? `${Number(a.final_score).toLocaleString('fr-FR')}/20` : a.status === 'submitted' ? 'En correction' : a.status === 'cancelled' ? 'À refaire (non notée)' : a.status === 'in_progress' ? 'En cours' : 'En attente d’accord'}</span>
              {(a.status === 'graded' || a.status === 'submitted') && <Link href={`${base}/bilan/${a.id}`} className="font-semibold">Voir le bilan</Link>}
            </div>
          ))}
        </section>
      )}
    </Screen>
  );
}
