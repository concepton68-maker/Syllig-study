import 'server-only';
import { sql } from './db';

export type Scratch = { text: string; strokes: number[][] };
/** Brouillons d'une copie (kind 'eval') ou d'une série d'exercices, par question. */
export async function scratchOf(kind: 'eval' | 'exercises', owner: string): Promise<Record<string, Scratch>> {
  const rows = await sql<{ question_id: string; text: string; strokes: number[][] }[]>`
    select question_id, text, strokes from scratch_notes where ${kind === 'eval' ? sql`attempt_id = ${owner}` : sql`submission_id = ${owner}`}`;
  return Object.fromEntries(rows.filter(r => r.text.trim() || r.strokes.length).map(r => [r.question_id, { text: r.text, strokes: r.strokes }]));
}
