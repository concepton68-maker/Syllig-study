import { redirectIfEvalRunning } from '@/lib/eval-lock';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { todayInfo } from '@/lib/goal';
import { strictClosed } from '@/lib/planning';
import { loadCourse } from '../data';
import { lessonState } from './state';
import { LessonBook, type BookPage } from './Book';
import { ActivityTracker } from '@/components/ActivityTracker';
import { WorkHeader } from '@/components/WorkHeader';
import { SkipForward } from 'lucide-react';
import { PaneScreen } from '@/components/Layout';
import { completeLessonWithoutCheckpoint } from './actions';
import { skipCourse } from '../../../skip-actions';

export const dynamic = 'force-dynamic';

export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ debut?: string }> }) {
  const { id } = await params;
  const { debut } = await searchParams;
  const { student, course, version, doc, progress } = await loadCourse(id);
  await redirectIfEvalRunning(student.id);   // RM-EVA-017
  // planning en Strict : hors séance, seules les révisions sont ouvertes (RM-TPS-018)
  if (await strictClosed(student.id, student.settings)) redirect('/eleve?hors=1');
  const { guard, ...ti } = await todayInfo(student.id, student.settings);
  const st = await lessonState(student.id, course.id, version.id, doc, !!progress.lesson_done_at);
  const done = st.current === -1;
  const parts = doc.lesson.parts;
  // seules les parties ouvertes sont envoyées au navigateur
  const pages: BookPage[] = [
    { kind: 'intro', title: course.title, objectives: doc.lesson.objectives, essential: doc.lesson.essential },
    ...parts.map((p, i): BookPage => ({
      kind: 'part', index: i, title: p.title, passed: st.passed[i], hasCheckpoint: !!p.checkpoint,
      blocks: done || i <= st.current ? p.blocks : null,
      alt: (done || i <= st.current) && p.autrement?.length ? p.autrement : null,   // « Explique-moi autrement » (RM-CRS-041)
    })),
    { kind: 'memo', title: 'Fiche mémo', memo: done ? (doc.lesson.memo ?? []) : null },
  ];
  // page d'ouverture : la partie en cours ; une leçon déjà finie se rouvre au début pour la ré-étudier (la fiche mémo reste à un clic)
  const firstVisit = st.current === 0 && !st.checkpoint?.attempt;
  // relire une leçon finie (lien « ?debut=1 ») : depuis le début ; sinon on reprend où on en était (fiche mémo juste après la fin)
  const startPage = done ? (debut ? 0 : pages.length - 1) : firstVisit ? 0 : st.current + 1;

  // « +50 points » annoncé seulement juste après les avoir gagnés (pas à chaque retour sur la page)
  const [{ fresh }] = await sql<{ fresh: boolean }[]>`select exists (select 1 from points_ledger where student_id = ${student.id} and course_id = ${course.id}
    and reason = 'Leçon terminée' and at > now() - interval '15 minutes') as fresh`;
  const askRating = !!progress.lesson_done_at && await (await import('@/lib/ratings')).ratingAsked(student.id, course.id, version.id, student.settings.course_rating);
  return (
    <PaneScreen top={
      <WorkHeader back={`/eleve/cours/${course.id}`} guard={guard} kicker={`${course.subject} · ${course.chapter}${course.code ? ` · ${course.code}` : ''}`} title={course.title} step="① Leçon"
        end={!done && <form action={skipCourse.bind(null, course.id)}><button className="btn work-skip" type="submit" data-skip data-tip="Passer cette leçon, sans sanction : elle t’attend dans Tous mes cours" data-tip-pos="bottom">
          <SkipForward size={16} aria-hidden="true" className="sm:hidden" /><span className="max-sm:sr-only">Passer cette leçon</span></button></form>}>
        <ActivityTracker kind="lesson" courseId={course.id} where={`${course.title} · ① Leçon`} idleSeconds={student.settings.idle_seconds} {...ti} />
        <span className="pill bg-soft text-ink-2 work-aside">{done ? 'Leçon terminée' : `Partie ${st.current + 1} sur ${parts.length}`}</span>
      </WorkHeader>
    }>
      <LessonBook pointsJustEarned={fresh} courseId={id} pages={pages} startPage={startPage} current={st.current} checkpoint={st.checkpoint}
        totalParts={parts.length} lessonDone={!!progress.lesson_done_at} exercisesHref={`/eleve/cours/${course.id}/exercices`}
        finishAction={completeLessonWithoutCheckpoint.bind(null, id)} askRating={askRating} />
    </PaneScreen>
  );
}
