import 'server-only';
import { sql } from './db';
import type { StudentSettings } from './settings';
import { planWeek, heure, type PlanWeek, type Seance, type Sess } from './planning-core';

// Planning de travail (maquette validée le 06/12/2026, RM-TPS-015 à RM-TPS-021) : lecture des séances de travail et des jours sans séance.
const PARIS = 'Europe/Paris';
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export const planOn = (s: StudentSettings) => s.plan_mode === 'planning' && s.plan_slots.length > 0;

async function nowParis() {
  const [r] = await sql<{ today: string; min: number; monday: string }[]>`
    select to_char((now() at time zone ${PARIS})::date, 'YYYY-MM-DD') as today,
      (extract(hour from now() at time zone ${PARIS}) * 60 + extract(minute from now() at time zone ${PARIS}))::int as min,
      to_char(date_trunc('week', (now() at time zone ${PARIS})::date), 'YYYY-MM-DD') as monday`;
  return r;
}

const addDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** Jours sans séance (exceptions et vacances) entre deux dates incluses. */
async function offDays(studentId: string, from: string, to: string) {
  const rows = await sql<{ day_from: string; day_to: string }[]>`select to_char(day_from, 'YYYY-MM-DD') as day_from, to_char(day_to, 'YYYY-MM-DD') as day_to
    from plan_off where student_id = ${studentId} and day_to >= ${from}::date and day_from <= ${to}::date`;
  const out = new Set<string>();
  for (const r of rows) for (let d = r.day_from < from ? from : r.day_from; d <= r.day_to && d <= to; d = addDays(d, 1)) out.add(d);
  return out;
}

/** Les séances d'une semaine (lundi donné), avec le temps hors séances. */
export async function planWeekFor(studentId: string, s: StudentSettings, monday: string): Promise<PlanWeek> {
  const n = await nowParis();
  const sunday = addDays(monday, 6);
  const sessions = await sql<Sess[]>`
    select to_char((started_at at time zone ${PARIS})::date, 'YYYY-MM-DD') as day,
      (extract(hour from started_at at time zone ${PARIS}) * 60 + extract(minute from started_at at time zone ${PARIS}))::int as "startMin",
      (extract(hour from coalesce(ended_at, last_beat_at) at time zone ${PARIS}) * 60 + extract(minute from coalesce(ended_at, last_beat_at) at time zone ${PARIS}))::int as "endMin",
      active_seconds as sec
    from work_sessions where student_id = ${studentId}
      and (started_at at time zone ${PARIS})::date between ${monday}::date and ${sunday}::date order by started_at`;
  const days = Array.from({ length: 7 }, (_, i) => ({ day: addDays(monday, i), dow: i + 1 }));
  return planWeek({ days, slots: s.plan_slots, frame: s.plan_frame, carry: s.plan_carry, off: await offDays(studentId, monday, sunday), since: s.plan_since,
    sessions: sessions.map(x => ({ ...x, endMin: Math.max(x.startMin, x.endMin) })), today: n.today, nowMin: n.min });
}

export type Today = {
  seance: Seance | null;          // la séance d'aujourd'hui (null : pas de séance ce jour)
  next: { day: string; label: string; start: string } | null;   // la prochaine séance à venir (après aujourd'hui)
  outsideSec: number;             // temps d'aujourd'hui hors séance (barre de séance : temps du jour − ce temps)
  open: boolean;                  // la séance est ouverte (heure prévue − marge atteinte) ; toujours vrai en Souple
  nowMin: number;
};

/** Aujourd'hui pour l'élève : sa séance, la suivante, ce qui est ouvert. */
export async function planToday(studentId: string, s: StudentSettings): Promise<Today> {
  const n = await nowParis();
  const w = await planWeekFor(studentId, s, n.monday);
  const seance = w.seances.find(x => x.day === n.today && x.state !== 'off') ?? null;
  const outsideSec = w.outside.find(x => x.day === n.today)?.sec ?? 0;
  // prochaine séance : dans les 14 jours, en sautant les jours sans séance
  const off = await offDays(studentId, addDays(n.today, 1), addDays(n.today, 14));
  let next: Today['next'] = null;
  for (let i = 1; i <= 14 && !next; i++) {
    const d = addDays(n.today, i), dow = ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    const slot = s.plan_slots.find(x => x.dow === dow);
    if (slot && !off.has(d)) next = { day: d, start: slot.start, label: `${i === 1 ? 'demain' : JOURS[dow - 1]} ${heure(slot.start)}` };
  }
  const open = !!seance && seance.state !== 'a-venir';
  return { seance, next, outsideSec, open, nowMin: n.min };
}

/** Strict : en dehors d'une séance ouverte aujourd'hui, seules les révisions sont ouvertes. */
export async function strictClosed(studentId: string, s: StudentSettings) {
  if (!planOn(s) || s.plan_frame !== 'strict') return false;
  const t = await planToday(studentId, s);
  return !t.open;
}

/** Pour le parent : la séance d'aujourd'hui pas commencée MARGIN min après l'heure (alerte réglable). */
export async function lateToday(studentId: string, s: StudentSettings) {
  if (!planOn(s) || !s.plan_alert) return null;
  const t = await planToday(studentId, s);
  return t.seance?.state === 'pas-commencee' ? t.seance : null;
}

export type PlanOff = { id: string; day_from: string; day_to: string };
export async function planOffList(studentId: string) {
  return sql<PlanOff[]>`select id::text, to_char(day_from, 'YYYY-MM-DD') as day_from, to_char(day_to, 'YYYY-MM-DD') as day_to
    from plan_off where student_id = ${studentId} and day_to >= (now() at time zone ${PARIS})::date order by day_from`;
}
