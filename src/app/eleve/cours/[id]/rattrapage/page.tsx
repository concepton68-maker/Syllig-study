import { redirectIfEvalRunning } from '@/lib/eval-lock';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { todayInfo } from '@/lib/goal';
import { sessionView } from '@/lib/revisions';
import { openPractice } from '@/lib/practice';
import { ActivityTracker } from '@/components/ActivityTracker';
import { Screen } from '@/components/Layout';
import { ReviewRunner } from '../../../revision/ReviewRunner';
import { loadCourse } from '../data';

export const metadata = { title: 'Petit entraînement' };
export const dynamic = 'force-dynamic';

// Petit entraînement (maquette validée le 29/11/2026) : jusqu'à 5 questions d'une compétence ratée deux fois, sans note
export default async function PracticePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ competence?: string }> }) {
  const { id } = await params;
  const { competence } = await searchParams;
  const { student, course } = await loadCourse(id);
  await redirectIfEvalRunning(student.id);   // RM-EVA-017
  const s = competence ? await openPractice(student.id, course.id, competence, student.level_code) : null;
  if (!s) redirect('/eleve');
  const view = await sessionView(s);
  const label = s.questions[0]?.skill ?? '';
  return (
    <Screen top={<div className="flex items-center justify-between gap-3 flex-wrap"><Link className="btn" href="/eleve">‹ Quitter</Link>
      <div className="flex items-center gap-2.5"><ActivityTracker kind="review" courseId={course.id} where={`${course.title} · petit entraînement`} idleSeconds={student.settings.idle_seconds} {...(await todayInfo(student.id, student.settings))} /></div></div>}>
      <span className="lbl max-w-xl" data-practice-skill>Petit entraînement · {label}</span>
      <ReviewRunner sessionId={s.id} questions={view.questions} answered={view.answered} training={{ courseId: course.id, title: course.title, practice: label }} />
    </Screen>
  );
}
