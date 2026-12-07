import 'server-only';
import { sql } from './db';
import { autoCorrect, evalQuestions } from './course-format';
import { versionById, gradeAttemptFinal } from './progress';
import { logEvent } from './activity';

export const GRACE_SECONDS = 30; // marge réseau après l'échéance
export const ABORT_SECONDS = 60; // « Mauvais clic ? Arrêter » : pendant la première minute, tant que rien n'est écrit (RM-EVA-016)

export type Attempt = {
  id: string; student_id: string; course_id: number; version_id: string; attempt_no: number; variant: number; status: string;
  started_at: Date | null; deadline_at: Date | null; submitted_at: Date | null; answers: Record<string, string>;
  focus_losses: number; focus_lost_seconds: number; paste_blocked: number; late: boolean;
  auto_scores: Record<string, number> | null; proposal: Record<string, { points: number; comment?: string }> | null;
  scores: Record<string, number> | null; feedback: Record<string, string> | null; final_score: string | null; graded_at: Date | null;
  paused_seconds: number;   // pauses demandées pendant l'évaluation (chrono arrêté)
  redo_at: Date | null; redo_note: string | null;   // « Faire refaire » (demande du parent)
};

export async function getAttempt(id: string) {
  const [a] = await sql<Attempt[]>`select * from eval_attempts where id = ${id}`;
  return a ?? null;
}

// Remise : corrige automatiquement ce qui peut l'être ; si tout est automatique, la note est définitive.
export async function submitAttempt(a: Attempt, opts: { auto?: boolean } = {}) {
  const v = await versionById(a.version_id);
  if (!v) throw new Error('version introuvable');
  const qs = evalQuestions(v.document, a.variant);
  const auto: Record<string, number> = {};
  for (const q of qs) {
    const r = autoCorrect(q, a.answers[q.id]);
    if (r !== null) auto[q.id] = r ? q.points ?? 0 : 0;
  }
  const late = a.deadline_at ? Date.now() > a.deadline_at.getTime() + GRACE_SECONDS * 1000 : false;
  const res = await sql`update eval_attempts set status = 'submitted', submitted_at = now(), auto_scores = ${sql.json(auto)}, late = ${late}
    where id = ${a.id} and status = 'in_progress' returning 1`;
  if (!res.length) return;
  const mins = a.started_at ? Math.round((Date.now() - a.started_at.getTime()) / 6000) / 10 : null;
  await logEvent(a.student_id, opts.auto ? 'evaluation_remise_automatiquement' : 'evaluation_remise', {
    courseId: a.course_id, data: { tentative: a.attempt_no, duree_min: mins, sorties_fenetre: a.focus_losses, sorties_s: a.focus_lost_seconds, coller_bloque: a.paste_blocked },
  });
  if (qs.every(q => q.id in auto)) await gradeAttemptFinal(a.id, auto, {}, a.student_id ? (await studentUser(a.student_id)) : '');
  // automatisme du parent : réponses rédigées corrigées par l'IA dès la remise (en arrière-plan)
  else await (await import('./automation')).maybeAutoCorrect(a).catch(() => null);
}

async function studentUser(studentId: string) {
  const [s] = await sql<{ user_id: string }[]>`select user_id from students where id = ${studentId}`;
  return s.user_id;
}

/** Évaluation en cours de l'élève (tous cours confondus), après remise des copies dont le temps est écoulé (RM-EVA-017). */
export async function runningEval(studentId: string): Promise<{ courseId: number; deadline: Date | null; paused: boolean } | null> {
  const [r] = await sql<{ id: string }[]>`select id from eval_attempts where student_id = ${studentId} and status = 'in_progress' order by started_at desc limit 1`;
  if (!r) return null;
  const a = await expireIfNeeded((await getAttempt(r.id))!);
  if (a.status !== 'in_progress') return null;
  const [p] = await sql`select 1 from student_pauses where attempt_id = ${a.id} and ended_at is null`;
  return { courseId: a.course_id, deadline: a.deadline_at, paused: !!p };
}

/** Secondes restantes pour « Mauvais clic ? Arrêter » : 0 si la minute est passée, une réponse ou un brouillon écrits. */
export async function abortLeft(a: Attempt): Promise<number> {
  if (a.status !== 'in_progress' || !a.started_at) return 0;
  const left = ABORT_SECONDS - Math.floor((Date.now() - a.started_at.getTime()) / 1000);
  if (left <= 0) return 0;
  if (Object.values(a.answers ?? {}).some(v => String(v).trim() !== '')) return 0;
  const [s] = await sql`select 1 from scratch_notes where attempt_id = ${a.id} and (coalesce(trim(text), '') <> '' or coalesce(jsonb_array_length(strokes), 0) > 0) limit 1`;
  return s ? 0 : left;
}

// Remise automatique d'une copie dont le temps est écoulé (appelée à chaque consultation)
export async function expireIfNeeded(a: Attempt) {
  if (a.status === 'in_progress' && a.deadline_at && Date.now() > a.deadline_at.getTime() + GRACE_SECONDS * 1000) {
    await submitAttempt(a, { auto: true });
    return (await getAttempt(a.id))!;
  }
  return a;
}

// Peut-on commencer une évaluation ? (fonction serveur interne, pas une action)
// Leçon et exercices conseillés d'abord, jamais exigés (décision du propriétaire, 06/12/2026) ; restent : une copie en cours,
// « Faire refaire » (exercices d'abord, puis la date), le délai entre deux tentatives, l'accord du parent (startEvaluation).
export async function evalAvailability(studentId: string, courseId: number, retryDelayDays: number) {
  const [pending] = await sql<{ id: string; status: string }[]>`select id, status from eval_attempts where student_id = ${studentId} and course_id = ${courseId}
    and status in ('requested','approved','in_progress','submitted') order by attempt_no desc limit 1`;
  if (pending) return { ok: false as const, pending };
  // « Faire refaire » (demande du parent) : une série d'exercices d'abord, puis l'évaluation à partir de la date prévue
  const [redo] = await sql<{ redo_after: Date | null; ex_done: boolean }[]>`select p.redo_after,
      exists (select 1 from exercise_submissions e where e.student_id = p.student_id and e.course_id = p.course_id and e.submitted_at > p.redo_at) as ex_done
    from course_progress p where p.student_id = ${studentId} and p.course_id = ${courseId} and p.redo_at is not null`;
  if (redo && !redo.ex_done) return { ok: false as const, reason: 'Refais d’abord une série d’exercices.' };
  if (redo?.redo_after && redo.redo_after.getTime() > Date.now()) return { ok: false as const, readyAt: redo.redo_after };
  const [last] = await sql<{ graded_at: Date }[]>`select graded_at from eval_attempts where student_id = ${studentId} and course_id = ${courseId} and status = 'graded' and redo_at is null order by graded_at desc limit 1`;
  if (last) {
    const readyAt = new Date(last.graded_at.getTime() + retryDelayDays * 864e5);
    if (readyAt.getTime() > Date.now()) return { ok: false as const, readyAt };
  }
  return { ok: true as const };
}

/** Temps d'une copie, en minutes : accordé et utilisé (pauses déduites). Une copie remise après l'échéance (fermeture automatique,
 *  enregistrée à la visite suivante) compte pour le temps accordé : « rendue à la fin du temps ». */
export function evalTimes(a: Pick<Attempt, 'started_at' | 'submitted_at' | 'deadline_at' | 'paused_seconds'>, durationMin: number) {
  const p = (a.paused_seconds ?? 0) * 1000;
  if (!a.started_at || !a.submitted_at) return { used: null as number | null, allowed: durationMin, atEnd: false };
  const allowed = a.deadline_at ? Math.round((a.deadline_at.getTime() - a.started_at.getTime() - p) / 60000) : durationMin;
  const atEnd = !!a.deadline_at && a.submitted_at.getTime() >= a.deadline_at.getTime() - 5000;
  const end = a.deadline_at ? Math.min(a.submitted_at.getTime(), a.deadline_at.getTime()) : a.submitted_at.getTime();
  return { used: Math.max(1, Math.round((end - a.started_at.getTime() - p) / 60000)), allowed, atEnd };
}
