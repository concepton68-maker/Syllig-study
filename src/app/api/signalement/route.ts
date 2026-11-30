import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { assertParentOf } from '@/lib/access';
import { versionById } from '@/lib/progress';
import { evalQuestions } from '@/lib/course-format';

// « Signaler une erreur » sur une question (qualité des cours, RM-CRS-026) : élève (exercices, corrigé d'évaluation, révision)
// ou parent (« Revoir ensemble »). On garde le cours, la version, la question, la raison et un texte court ; ce texte et l'identité
// ne partent jamais vers une IA : les relecteurs ne reçoivent que la question et la raison (RM-DON-015).
const Body = z.object({
  ctx: z.enum(['exercices', 'copie', 'seance', 'soumission']),
  ref: z.string().min(1).max(60),
  q: z.string().min(1).max(40),
  reason: z.enum(['corrige_faux', 'enonce_ambigu', 'faute', 'autre']),
  note: z.string().max(300).optional(),
});
const PER_DAY = 30;

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'non autorisé' }, { status: 401 });
  let b: z.infer<typeof Body>;
  try { b = Body.parse(JSON.parse(await req.text())); } catch { return NextResponse.json({ error: 'requête invalide' }, { status: 400 }); }
  const isStudent = u.roles.includes('student') && b.ctx !== 'soumission';
  const [me] = isStudent ? await sql<{ id: string }[]>`select id from students where user_id = ${u.id}` : [];
  // l'élève concerné doit être soi-même (élève) ou un enfant du foyer (parent)
  const owns = async (studentId: string) => {
    if (me) return me.id === studentId;
    if (!u.roles.includes('parent')) return false;
    try { await assertParentOf(u.id, studentId); return true; } catch { return false; }
  };
  let target: { course_id: number; version_id: string | null; place: 'exercices' | 'evaluation' | 'revision'; question_id: string; student_id: string } | null = null;
  const uuid = z.string().uuid().safeParse(b.ref).success;
  if (b.ctx === 'exercices' && me && /^\d+$/.test(b.ref)) {
    const [s] = await sql<{ version_id: string }[]>`select version_id from exercise_submissions where student_id = ${me.id} and course_id = ${Number(b.ref)} order by created_at desc limit 1`;
    const [p] = s ? [s] : await sql<{ version_id: string }[]>`select id as version_id from course_versions where course_id = ${Number(b.ref)} and status = 'published'`;
    const d = p ? (await versionById(p.version_id))?.document : null;
    if (d?.exercises.items.some(q => q.id === b.q)) target = { course_id: Number(b.ref), version_id: p.version_id, place: 'exercices', question_id: b.q, student_id: me.id };
  } else if (b.ctx === 'copie' && uuid) {
    const [a] = await sql<{ course_id: number; version_id: string; variant: number; student_id: string }[]>`select course_id, version_id, variant, student_id from eval_attempts where id = ${b.ref}`;
    const d = a && await owns(a.student_id) ? (await versionById(a.version_id))?.document : null;
    if (d && evalQuestions(d, a.variant).some(q => q.id === b.q)) target = { course_id: a.course_id, version_id: a.version_id, place: 'evaluation', question_id: `${a.variant + 1}·${b.q}`, student_id: a.student_id };
  } else if (b.ctx === 'seance' && uuid && me && /^\d+$/.test(b.q)) {
    const [s] = await sql<{ q: { course_id: number; version_id: string; key: string } | null }[]>`select questions->${Number(b.q)} as q from review_sessions where id = ${b.ref} and student_id = ${me.id}`;
    if (s?.q) target = { course_id: s.q.course_id, version_id: s.q.version_id, place: 'revision', question_id: s.q.key, student_id: me.id };
  } else if (b.ctx === 'soumission' && uuid) {
    const [e] = await sql<{ course_id: number; version_id: string; student_id: string }[]>`select course_id, version_id, student_id from exercise_submissions where id = ${b.ref}`;
    const d = e && await owns(e.student_id) ? (await versionById(e.version_id))?.document : null;
    if (d?.exercises.items.some(q => q.id === b.q)) target = { course_id: e.course_id, version_id: e.version_id, place: 'exercices', question_id: b.q, student_id: e.student_id };
  }
  if (!target) return NextResponse.json({ error: 'question introuvable' }, { status: 404 });
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from course_reports where user_id = ${u.id} and created_at > now() - interval '1 day'`;
  if (n >= PER_DAY) return NextResponse.json({ error: 'trop de signalements aujourd’hui' }, { status: 429 });
  const note = (b.note ?? '').trim().replace(/\s+/g, ' ').slice(0, 300) || null;
  // même personne, même question, encore ouvert : on met à jour au lieu d'empiler
  const [dup] = await sql<{ id: number }[]>`select id from course_reports where user_id = ${u.id} and course_id = ${target.course_id} and place = ${target.place}
    and question_id = ${target.question_id} and status = 'ouvert' limit 1`;
  if (dup) await sql`update course_reports set reason = ${b.reason}, note = ${note}, created_at = now() where id = ${dup.id}`;
  else await sql`insert into course_reports (course_id, version_id, place, question_id, reason, note, user_id, student_id, role)
    values (${target.course_id}, ${target.version_id}, ${target.place}, ${target.question_id}, ${b.reason}, ${note}, ${u.id}, ${target.student_id}, ${me ? 'student' : 'parent'})`;
  return NextResponse.json({ ok: true });
}
