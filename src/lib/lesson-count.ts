import { sql } from './db';

/** Leçons proposées par les bilans encore à créer (une même leçon proposée plusieurs fois compte une fois). */
export async function lessonsToCreate(): Promise<number> {
  const [{ c }] = await sql<{ c: number }[]>`select count(distinct (lower(trim(title)), lower(trim(level))))::int as c from lesson_suggestions where status in ('a_creer', 'en_redaction')`;
  return c;
}
