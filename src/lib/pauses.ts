import 'server-only';
import { sql } from './db';

// Pauses demandées par l'élève (validé le 29/11/2026) : faits datés, raison choisie par l'élève, jamais interprétés.
export const PAUSE_REASONS = { repas: 'Repas', besoin: 'Besoin d’une pause', appel: 'On m’appelle', toilettes: 'Toilettes', autre: 'Autre' } as const;
export type PauseReason = keyof typeof PAUSE_REASONS;
export type PauseRow = { id: string; kind: string; course: string | null; reason: PauseReason; note: string | null; started_at: Date; ended_at: Date | null; attempt_id: string | null };

/** Pauses d'une journée (heure de Paris), ou d'une copie. Une pause restée ouverte s'arrête au dernier signal reçu. */
export async function pausesOf(studentId: string, opts: { day?: string; attemptId?: string }) {
  return sql<PauseRow[]>`
    select p.id, p.kind, c.title as course, p.reason, p.note, p.started_at, coalesce(p.ended_at, p.last_seen) as ended_at, p.attempt_id
    from student_pauses p left join courses c on c.id = p.course_id
    where p.student_id = ${studentId}
      and ${opts.attemptId ? sql`p.attempt_id = ${opts.attemptId}` : sql`(p.started_at at time zone 'Europe/Paris')::date = ${opts.day ?? null}::date`}
    order by p.started_at`;
}
