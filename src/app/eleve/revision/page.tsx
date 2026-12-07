import { redirectIfEvalRunning } from '@/lib/eval-lock';
import Link from 'next/link';
import { todayInfo } from '@/lib/goal';
import { requireStudent } from '@/lib/access';
import { openSession, sessionView, nextReviews } from '@/lib/revisions';
import { ActivityTracker } from '@/components/ActivityTracker';
import { Screen } from '@/components/Layout';
import { ReviewRunner } from './ReviewRunner';
import { TARGET_MAX } from '@/lib/review-targets';

export const metadata = { title: 'Révision' };
export const dynamic = 'force-dynamic';

export default async function RevisionPage() {
  const { student } = await requireStudent();
  await redirectIfEvalRunning(student.id);   // RM-EVA-017
  const s = await openSession(student.id, student.level_code);
  if (!s) {
    const next = await nextReviews(student.id, student.level_code);
    return (
      <Screen>
        <section className="card flex flex-col gap-3 max-w-xl" data-no-review>
          <h1 className="text-2xl font-bold m-0">Pas de révision aujourd’hui</h1>
          {next.length > 0 && <ul className="list-none m-0 p-0 flex flex-col gap-1 text-sm">{next.map(n => <li key={n.course_id} className="flex justify-between gap-3"><span>{n.title}</span><span className="muted">{n.days === 0 ? 'aujourd’hui' : n.days === 1 ? 'demain' : `dans ${n.days} jours`}</span></li>)}</ul>}
          <Link className="btn self-start" href="/eleve">Retour</Link>
        </section>
      </Screen>
    );
  }
  const view = await sessionView(s);
  // « Aujourd'hui » (maquette validée le 29/11/2026) : d'où viennent les questions de la séance
  const nT = s.questions.filter(q => q.bucket === 'cible').length, nU = s.questions.length - nT;
  const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  return (
    <Screen top={<div className="flex items-center justify-between gap-3"><Link className="btn" href="/eleve">‹ Quitter</Link><div className="flex items-center gap-2.5"><ActivityTracker kind="review" courseId={null} idleSeconds={student.settings.idle_seconds} {...(await todayInfo(student.id, student.settings))} /></div></div>}>
      <section className="card !py-3 flex flex-col gap-0.5 max-w-xl text-sm" data-review-plan>
        <span className="lbl">Aujourd’hui</span>
        {nT > 0 && <span data-plan-targets><strong>{plural(nT, 'question')} à revoir</strong> <span className="muted">· ratées récemment</span></span>}
        {nU > 0 && <span data-plan-upkeep><strong>{plural(nU, 'question')} d’entretien</strong> <span className="muted">· pour ne pas oublier</span></span>}
        <span className="text-xs muted" tabIndex={0} data-tip={`D’abord les questions ratées récemment (au plus ${TARGET_MAX} par jour), puis celles revues le moins récemment. Une question ratée revient le lendemain, puis à 3 et 7 jours ; deux bonnes réponses de suite et elle n’est plus à revoir.`}>D’abord ce que tu as raté, puis le reste ⓘ</span>
      </section>
      <ReviewRunner sessionId={s.id} questions={view.questions} answered={view.answered} />
    </Screen>
  );
}
