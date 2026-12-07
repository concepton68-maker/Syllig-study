import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { logEvent } from '@/lib/activity';

// Mesure d'activité : le navigateur envoie un signal toutes les 15 s ; le serveur seul compte le temps.
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), kind: z.enum(['lesson', 'exercises', 'evaluation', 'review', 'other']), courseId: z.number().int().nullable() }),
  z.object({ action: z.literal('beat'), session: z.string().uuid(), active: z.boolean(), gesture: z.boolean().optional(), paused: z.boolean().optional() }),
  // pause demandée par l'élève (validé le 29/11/2026) : raison obligatoire, précision libre
  z.object({ action: z.literal('pause_start'), session: z.string().uuid(), reason: z.enum(['repas', 'besoin', 'appel', 'toilettes', 'autre']), note: z.string().max(300).optional() }),
  z.object({ action: z.literal('pause_end'), pause: z.string().uuid() }),
  // abandoned : secondes depuis le dernier geste quand la séance se ferme faute de réponse à « Tu es là ? »
  z.object({ action: z.literal('end'), session: z.string().uuid(), active: z.boolean().optional(), gesture: z.boolean().optional(), abandoned: z.number().int().min(0).max(3600).optional() }),
]);
const MAX_GAP = 30; // secondes comptées au plus entre deux signaux (onglet fermé, veille…)

async function closeSession(id: string, studentId: string) {
  const [s] = await sql<{ course_id: number | null; kind: string; active_seconds: number; open_seconds: number; idle_pauses: number }[]>`
    update work_sessions set ended_at = now() where id = ${id} and student_id = ${studentId} and ended_at is null
    returning course_id, kind, active_seconds, open_seconds, idle_pauses`;
  if (s && s.open_seconds > 0)
    await logEvent(studentId, 'seance_terminee', { courseId: s.course_id, data: { type: s.kind, actif_s: s.active_seconds, ouvert_s: s.open_seconds, pauses: s.idle_pauses } });
}

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u || !u.roles.includes('student')) return NextResponse.json({ error: 'non autorisé' }, { status: 401 });
  const [st] = await sql<{ id: string }[]>`select id from students where user_id = ${u.id}`;
  if (!st) return NextResponse.json({ error: 'élève introuvable' }, { status: 404 });
  let body;
  try { body = Body.parse(JSON.parse(await req.text())); } catch { return NextResponse.json({ error: 'requête invalide' }, { status: 400 }); }

  if (body.action === 'pause_start') {
    const [w] = await sql<{ id: string; kind: string; course_id: number | null }[]>`select id, kind, course_id from work_sessions where id = ${body.session} and student_id = ${st.id} and ended_at is null`;
    if (!w) return NextResponse.json({ error: 'séance terminée' }, { status: 409 });
    const [open] = await sql<{ id: string }[]>`select id from student_pauses where student_id = ${st.id} and ended_at is null`;
    if (open) return NextResponse.json({ pause: open.id });
    let attemptId: string | null = null, remaining: number | null = null;
    if (w.kind === 'evaluation') {
      const [stg] = await sql<{ allowed: boolean }[]>`select coalesce((settings->>'eval_pause')::boolean, true) as allowed from students where id = ${st.id}`;
      if (!stg.allowed) return NextResponse.json({ error: 'Pas de pause pendant une évaluation (réglage de ton parent).' }, { status: 403 });
      // le chrono s'arrête : l'échéance est repoussée, puis recalculée à la reprise avec le temps qui restait
      const [a] = await sql<{ id: string; remaining: number }[]>`update eval_attempts set deadline_at = now() + interval '12 hours'
        where student_id = ${st.id} and course_id = ${w.course_id} and status = 'in_progress' and deadline_at > now()
        returning id, (select greatest(0, extract(epoch from e.deadline_at - now()))::int from eval_attempts e where e.id = eval_attempts.id) as remaining`;
      if (!a) return NextResponse.json({ error: 'évaluation introuvable' }, { status: 409 });
      attemptId = a.id; remaining = a.remaining;
    }
    const note = body.note?.trim().replace(/\s+/g, ' ').slice(0, 300) || null;
    const [p] = await sql<{ id: string }[]>`insert into student_pauses (student_id, session_id, attempt_id, kind, course_id, reason, note, eval_remaining)
      values (${st.id}, ${w.id}, ${attemptId}, ${w.kind}, ${w.course_id}, ${body.reason}, ${note}, ${remaining}) returning id`;
    return NextResponse.json({ pause: p.id });
  }
  if (body.action === 'pause_end') {
    const [p] = await sql<{ id: string; attempt_id: string | null; eval_remaining: number | null; course_id: number | null; kind: string; reason: string; note: string | null; seconds: number }[]>`
      update student_pauses set ended_at = now() where id = ${body.pause} and student_id = ${st.id} and ended_at is null
      returning id, attempt_id, eval_remaining, course_id, kind, reason, note, extract(epoch from now() - started_at)::int as seconds`;
    if (!p) return NextResponse.json({ ok: true });
    if (p.attempt_id) await sql`update eval_attempts set deadline_at = now() + make_interval(secs => ${p.eval_remaining ?? 0}), paused_seconds = paused_seconds + ${p.seconds} where id = ${p.attempt_id} and status = 'in_progress'`;
    await logEvent(st.id, 'pause_eleve', { courseId: p.course_id, data: { type: p.kind, raison: p.reason, precision: p.note, duree_s: p.seconds } });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'start') {
    // une seule séance ouverte à la fois : on clôt les précédentes
    // RM-TPS-022 : la page quittée compte jusqu'à son dernier instant, même si sa fermeture arrive après l'ouverture de celle-ci
    // (secondes depuis son dernier signal, 30 s au plus, actives si elle l'était) ; sa fermeture tardive ne compte alors plus rien
    await sql`insert into activity_beats (session_id, student_id, active, seconds, gesture, paused)
      select id, student_id, was_active, least(greatest(extract(epoch from now() - last_beat_at), 0), ${MAX_GAP})::int, false, false
      from work_sessions where student_id = ${st.id} and ended_at is null and last_beat_at < now()`;
    const open = await sql<{ id: string }[]>`update work_sessions set
        open_seconds = open_seconds + least(greatest(extract(epoch from now() - last_beat_at), 0), ${MAX_GAP})::int,
        active_seconds = active_seconds + case when was_active then least(greatest(extract(epoch from now() - last_beat_at), 0), ${MAX_GAP})::int else 0 end,
        last_beat_at = now()
      where student_id = ${st.id} and ended_at is null returning id`;
    for (const o of open) await closeSession(o.id, st.id);
    const [s] = await sql<{ id: string }[]>`insert into work_sessions (student_id, course_id, kind) values (${st.id}, ${body.courseId}, ${body.kind}) returning id`;
    // pause demandée encore ouverte : sur la même page (rechargement), elle continue ; ailleurs, elle s'arrête au dernier signal reçu
    const [op] = await sql<{ id: string; reason: string; note: string | null; started_at: Date; same: boolean }[]>`
      select id, reason, note, started_at, (kind = ${body.kind} and course_id is not distinct from ${body.courseId}) as same from student_pauses where student_id = ${st.id} and ended_at is null`;
    let pause = null;
    if (op?.same) { await sql`update student_pauses set session_id = ${s.id}, last_seen = now() where id = ${op.id}`; pause = { id: op.id, reason: op.reason, note: op.note, since: op.started_at.toISOString() }; }
    else if (op) await sql`update student_pauses set ended_at = last_seen where id = ${op.id}`;
    // l'élève revient sur un cours qu'il avait passé : il reprend sa place normale dans le parcours
    if (body.courseId) await sql`update course_progress set skipped_at = null where student_id = ${st.id} and course_id = ${body.courseId} and skipped_at is not null`;
    return NextResponse.json({ session: s.id, pause });
  }

  const delta = sql`least(greatest(extract(epoch from now() - last_beat_at), 0), ${MAX_GAP})::int`;
  const paused = body.action === 'beat' && !!body.paused;
  const active = !paused && (body.active ?? false);
  const gesture = active && (body.gesture ?? false);   // un geste dans la dernière minute (rythme, sans effet sur le temps)
  // signal conservé (frise de la journée et suivi en direct du parent), avant la mise à jour des totaux
  await sql`insert into activity_beats (session_id, student_id, active, seconds, gesture, paused)
    select id, student_id, ${active}, ${delta}, ${gesture}, ${paused} from work_sessions where id = ${body.session} and student_id = ${st.id} and ended_at is null`;
  const [s] = await sql<{ id: string }[]>`
    update work_sessions set
      open_seconds = open_seconds + ${delta},
      active_seconds = active_seconds + case when ${active} then ${delta} else 0 end,
      gesture_seconds = coalesce(gesture_seconds, 0) + case when ${gesture} then ${delta} else 0 end,
      idle_pauses = idle_pauses + case when was_active and not ${active} and not ${paused} then 1 else 0 end,
      was_active = ${active},
      last_beat_at = now()
    where id = ${body.session} and student_id = ${st.id} and ended_at is null returning id`;
  if (!s) return NextResponse.json({ error: 'séance terminée' }, { status: 409 });
  if (paused) await sql`update student_pauses set last_seen = now() where session_id = ${body.session} and student_id = ${st.id} and ended_at is null`;
  const [kindRow] = body.action === 'end' && body.abandoned ? await sql<{ kind: string }[]>`select kind from work_sessions where id = ${body.session} and student_id = ${st.id}` : [];
  if (body.action === 'end' && body.abandoned && kindRow && kindRow.kind !== 'evaluation') {
    // personne n'a répondu à « Tu es là ? » : le temps s'arrête au dernier geste (la période sans geste n'est pas comptée)
    await sql`update activity_beats set active = false, gesture = false where session_id = ${body.session} and student_id = ${st.id}
      and at > now() - make_interval(secs => ${body.abandoned})`;
    const [r] = await sql<{ removed: number }[]>`update work_sessions w set active_seconds = x.a,
        gesture_seconds = case when w.gesture_seconds is null then null else x.g end from (
        select coalesce(sum(seconds) filter (where active), 0)::int as a, coalesce(sum(seconds) filter (where active and gesture), 0)::int as g
        from activity_beats where session_id = ${body.session}) x
      where w.id = ${body.session} and w.student_id = ${st.id} returning (select active_seconds from work_sessions where id = ${body.session}) - x.a as removed`;
    const [w] = await sql<{ course_id: number | null }[]>`select course_id from work_sessions where id = ${body.session}`;
    await logEvent(st.id, 'seance_fermee_sans_reponse', { courseId: w?.course_id ?? null, data: { retire_s: Math.max(0, r?.removed ?? 0) } });
  }
  if (body.action === 'end') await closeSession(body.session, st.id);
  // temps du jour compté par le serveur (heure de Paris, séances comptées le jour où elles commencent) : la barre affiche ce chiffre
  const [t] = await sql<{ s: number }[]>`select coalesce(sum(active_seconds), 0)::int as s from work_sessions
    where student_id = ${st.id} and (started_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date`;
  return NextResponse.json({ ok: true, today: t.s });
}
