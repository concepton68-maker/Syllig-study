import 'server-only';
import { redirect } from 'next/navigation';
import { runningEval } from './evaluation';

/** RM-EVA-017 : tant qu'une évaluation tourne, les pages de travail (leçon, exercices, entraînements, révisions) renvoient vers elle. */
export async function redirectIfEvalRunning(studentId: string) {
  const r = await runningEval(studentId);
  if (r) redirect(`/eleve/cours/${r.courseId}/evaluation`);
}
