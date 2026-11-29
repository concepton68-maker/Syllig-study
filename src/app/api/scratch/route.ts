import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { currentUser } from '@/lib/auth';

// Brouillon de l'élève : enregistré au fil de l'eau, tant que la copie ou la série n'est pas remise. Jamais envoyé à l'IA.
const Body = z.object({
  kind: z.enum(['eval', 'exercises']), owner: z.string().uuid(), q: z.string().min(1).max(40),
  text: z.string().max(5000), strokes: z.array(z.array(z.number().min(-10).max(1000)).max(4000)).max(300),
});
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u || !u.roles.includes('student')) return NextResponse.json({ error: 'non autorisé' }, { status: 401 });
  const [st] = await sql<{ id: string }[]>`select id from students where user_id = ${u.id}`;
  let b; try { b = Body.parse(JSON.parse(await req.text())); } catch { return NextResponse.json({ error: 'requête invalide' }, { status: 400 }); }
  const strokes = b.strokes.map(s => s.map(n => Math.round(n)));
  if (b.kind === 'eval') {
    const [a] = await sql`select 1 from eval_attempts where id = ${b.owner} and student_id = ${st.id} and status = 'in_progress'`;
    if (!a) return NextResponse.json({ error: 'copie fermée' }, { status: 409 });
    await sql`insert into scratch_notes (student_id, attempt_id, question_id, text, strokes) values (${st.id}, ${b.owner}, ${b.q}, ${b.text}, ${sql.json(strokes)})
      on conflict (attempt_id, question_id) where attempt_id is not null do update set text = excluded.text, strokes = excluded.strokes, updated_at = now()`;
  } else {
    const [s] = await sql`select 1 from exercise_submissions where id = ${b.owner} and student_id = ${st.id} and submitted_at is null`;
    if (!s) return NextResponse.json({ error: 'série remise' }, { status: 409 });
    await sql`insert into scratch_notes (student_id, submission_id, question_id, text, strokes) values (${st.id}, ${b.owner}, ${b.q}, ${b.text}, ${sql.json(strokes)})
      on conflict (submission_id, question_id) where submission_id is not null do update set text = excluded.text, strokes = excluded.strokes, updated_at = now()`;
  }
  return NextResponse.json({ ok: true });
}
