import 'server-only';
import { sql } from './db';
import { logEvent } from './activity';
import { recomputeMastery } from './progress';
import { noteEvaluation } from './review-targets';

// « Faire refaire » une évaluation (validé par le propriétaire le 28/11/2026). La copie reste dans l'historique avec la mention
// « à refaire », mais ne compte plus ni dans la meilleure note ni pour « acquis ». L'élève refait une série d'exercices, puis
// l'évaluation (autre sujet), à partir de demain ou du délai habituel entre deux tentatives : repasser aussitôt mesurerait
// surtout la correction qu'il vient de lire (effets d'espacement et de test). « Immédiatement » (demande du propriétaire,
// 06/12/2026) reste possible au choix du parent : sans attente, mais toujours après la série d'exercices.

export type RedoState = { canRequest: boolean; why: string | null; requested: { at: Date; after: Date | null; note: string | null; canCancel: boolean } | null };

export async function redoState(attemptId: string): Promise<RedoState> {
  const [a] = await sql<{ student_id: string; course_id: number; status: string; redo_at: Date | null; redo_note: string | null; graded_at: Date | null;
    newer: boolean; pending: boolean; redo_after: Date | null; ex_since: boolean }[]>`
    select a.student_id, a.course_id, a.status, a.redo_at, a.redo_note, a.graded_at, p.redo_after,
      exists (select 1 from eval_attempts o where o.student_id = a.student_id and o.course_id = a.course_id and o.attempt_no > a.attempt_no and o.status <> 'cancelled') as newer,
      exists (select 1 from eval_attempts o where o.student_id = a.student_id and o.course_id = a.course_id and o.status in ('requested','approved','in_progress','submitted') and o.id <> a.id) as pending,
      (a.redo_at is not null and exists (select 1 from exercise_submissions e where e.student_id = a.student_id and e.course_id = a.course_id and e.submitted_at > a.redo_at)) as ex_since
    from eval_attempts a left join course_progress p on p.student_id = a.student_id and p.course_id = a.course_id where a.id = ${attemptId}`;
  if (!a) return { canRequest: false, why: null, requested: null };
  if (a.redo_at) return { canRequest: false, why: null, requested: { at: a.redo_at, after: a.redo_after, note: a.redo_note, canCancel: !a.newer && !a.ex_since } };
  if (a.status !== 'graded' && a.status !== 'submitted') return { canRequest: false, why: 'Cette copie ne peut pas être renvoyée.', requested: null };
  if (a.newer || a.pending) return { canRequest: false, why: 'Une tentative plus récente existe déjà pour ce cours.', requested: null };
  return { canRequest: true, why: null, requested: null };
}

export type RedoWhen = 'maintenant' | 'demain' | 'delai';
/** when : « maintenant » (dès les exercices refaits), « demain » (à partir de demain matin) ou « delai » (délai habituel entre deux
 *  tentatives, réglage du parent). */
export async function requestRedo(attemptId: string, actorId: string, when: RedoWhen, retryDelayDays: number, note: string) {
  const st = await redoState(attemptId);
  if (!st.canRequest) throw new Error(st.why ?? 'Cette copie est déjà à refaire.');
  const clean = note.trim().replace(/\s+/g, ' ').slice(0, 300) || null;
  const after = when === 'maintenant' ? sql`now()` : when === 'demain' ? sql`((now() at time zone 'Europe/Paris')::date + 1)::timestamp at time zone 'Europe/Paris'` : sql`now() + ${Math.max(0, retryDelayDays)} * interval '1 day'`;
  // copie pas encore notée : renvoyée sans note (« cancelled »), elle sort des copies à valider
  const [a] = await sql<{ student_id: string; course_id: number; attempt_no: number; final_score: string | null }[]>`
    update eval_attempts set redo_at = now(), redo_by = ${actorId}, redo_note = ${clean}, status = case when status = 'submitted' then 'cancelled' else status end
    where id = ${attemptId} and status in ('graded', 'submitted') and redo_at is null
    returning student_id, course_id, attempt_no, final_score`;
  if (!a) throw new Error('Cette copie est déjà à refaire.');
  await sql`insert into course_progress (student_id, course_id, redo_at, redo_after, redo_note, forced)
    values (${a.student_id}, ${a.course_id}, now(), ${after}, ${clean}, 'now')
    on conflict (student_id, course_id) do update set redo_at = now(), redo_after = excluded.redo_after, redo_note = excluded.redo_note, forced = 'now', updated_at = now()`;
  await logEvent(a.student_id, 'evaluation_a_refaire', { courseId: a.course_id, actorId, data: { tentative: a.attempt_no, ...(a.final_score !== null ? { note: Number(a.final_score) } : { non_notee: true }), quand: when } });
  await recomputeMastery(a.student_id, a.course_id, true);
  await noteEvaluation(attemptId);   // copie à refaire : ses questions « à revoir » sont retirées (elle ne compte plus)
  return a;
}

/** Annuler la demande, tant que l'élève n'a encore rien refait (ni exercices ni nouvelle tentative). */
export async function cancelRedo(attemptId: string, actorId: string) {
  const st = await redoState(attemptId);
  if (!st.requested?.canCancel) throw new Error('L’élève a déjà commencé à refaire : la demande ne peut plus être annulée.');
  const [a] = await sql<{ student_id: string; course_id: number; attempt_no: number }[]>`
    update eval_attempts set redo_at = null, redo_by = null, redo_note = null, status = case when status = 'cancelled' then 'submitted' else status end
    where id = ${attemptId} returning student_id, course_id, attempt_no`;
  await sql`update course_progress set redo_at = null, redo_after = null, redo_note = null, forced = null, updated_at = now()
    where student_id = ${a.student_id} and course_id = ${a.course_id}`;
  await noteEvaluation(attemptId);   // la copie compte de nouveau
  await logEvent(a.student_id, 'evaluation_a_refaire_annulee', { courseId: a.course_id, actorId, data: { tentative: a.attempt_no } });
  await recomputeMastery(a.student_id, a.course_id, true);
}
