import 'server-only';
import { sql } from './db';
import { WORK_DAY_S } from './stats';
import type { StudentSettings } from './settings';
import { planOn, planToday, planWeekFor } from './planning';

// Objectif de temps de travail (décision du propriétaire, 27/11/2026) : par semaine, ou par jour sur les jours choisis.
// Par jour, l'objectif de la semaine vaut « minutes par jour × nombre de jours » (calculé à l'enregistrement) : toutes les pages
// qui parlent de la semaine restent cohérentes. Mêmes temps que partout : séances comptées le jour où elles commencent (Paris).

export const weeklyFrom = (s: Pick<StudentSettings, 'goal_mode' | 'daily_goal_minutes' | 'goal_days' | 'weekly_goal_minutes'>) =>
  s.goal_mode === 'jour' && s.goal_days.length ? s.daily_goal_minutes * s.goal_days.length : s.weekly_goal_minutes;

export type GoalDay = { day: string; dow: number; minutes: number; goal: number | null; met: boolean; today: boolean; future: boolean };
export type GoalView = { worked_days: number; worked_elapsed: number; mode: 'semaine' | 'jour'; today: GoalDay; days: GoalDay[]; week_min: number; week_goal: number; goal_days_met: number; goal_days_elapsed: number };

/** Temps de travail du jour en secondes (heure de Paris). */
export async function todaySeconds(studentId: string) {
  const [r] = await sql<{ s: number }[]>`select coalesce(sum(active_seconds), 0)::int as s from work_sessions
    where student_id = ${studentId} and (started_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date`;
  return r.s;
}

export async function goalView(studentId: string, s: StudentSettings): Promise<GoalView> {
  const rows = await sql<{ day: string; dow: number; s: number; today: boolean; future: boolean }[]>`
    with w as (select date_trunc('week', now() at time zone 'Europe/Paris')::date as mon, (now() at time zone 'Europe/Paris')::date as today),
    d as (select (w.mon + i)::date as day, w.today from w, generate_series(0, 6) i)
    select to_char(d.day, 'YYYY-MM-DD') as day, extract(isodow from d.day)::int as dow, (d.day = d.today) as today, (d.day > d.today) as future,
      coalesce((select sum(active_seconds) from work_sessions ws where ws.student_id = ${studentId} and (ws.started_at at time zone 'Europe/Paris')::date = d.day), 0)::int as s
    from d order by d.day`;
  // planning (RM-TPS-015) : l'objectif d'un jour est sa séance (durée due, report compris) ; atteint = séance faite
  const plan = planOn(s) && rows.length ? await planWeekFor(studentId, s, rows[0].day) : null;
  const days: GoalDay[] = rows.map(r => {
    const minutes = Math.floor(r.s / 60);
    if (plan) {
      const sc = plan.seances.find(x => x.day === r.day && x.state !== 'off');
      return { day: r.day, dow: r.dow, minutes, goal: sc ? sc.due : null, met: sc?.state === 'faite', today: r.today, future: r.future };
    }
    const goal = s.goal_mode === 'jour' && s.goal_days.includes(r.dow) ? s.daily_goal_minutes : null;
    // « atteint » : l'objectif du jour s'il y en a un ; sinon (objectif par semaine) un jour travaillé (10 min ou plus)
    const met = goal !== null ? minutes >= goal : s.goal_mode === 'semaine' && r.s >= WORK_DAY_S;
    return { day: r.day, dow: r.dow, minutes, goal, met, today: r.today, future: r.future };
  });
  // jours comptés : les jours d'objectif déjà passés, plus aujourd'hui seulement s'il est déjà atteint (sinon « 0 sur 1 » le matin)
  const goalDays = days.filter(d => d.goal !== null && !d.future && (!d.today || d.met));
  return {
    mode: plan ? 'jour' : s.goal_mode, today: days.find(d => d.today)!, days,
    week_min: days.reduce((n, d) => n + d.minutes, 0), week_goal: weeklyFrom(s),
    goal_days_met: goalDays.filter(d => d.met).length, goal_days_elapsed: goalDays.length,
    // objectif par semaine : jours travaillés (10 min ou plus), même convention de jours écoulés
    worked_days: days.filter(d => d.met).length, worked_elapsed: days.filter(d => !d.future && (!d.today || d.met)).length,
  };
}

/** Pour la barre affichée pendant le travail : temps du jour et objectif du jour (null si pas d'objectif ce jour-là).
 *  Avec un planning (RM-TPS-015) : la séance du jour (temps compté = temps du jour − temps hors séance) et, en Cadré ou Strict,
 *  la phrase demandée avant de quitter une séance pas finie (RM-TPS-017). */
export async function todayInfo(studentId: string, s: StudentSettings) {
  const [r] = await sql<{ s: number; dow: number }[]>`select coalesce((select sum(active_seconds) from work_sessions where student_id = ${studentId}
    and (started_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date), 0)::int as s,
    extract(isodow from now() at time zone 'Europe/Paris')::int as dow`;
  if (planOn(s)) {
    const t = await planToday(studentId, s);
    const sc = t.seance;
    const seance = sc ? { due: sc.due, offsetSec: t.outsideSec, open: t.open, start: sc.start } : null;
    const left = sc ? sc.due - Math.floor(sc.doneSec / 60) : 0;
    const guard = s.plan_frame !== 'souple' && sc && t.open && sc.state !== 'faite' && left > 0 ? `Ta séance n’est pas finie : il reste ${left} min.` : null;
    return { todaySec: r.s, goalMin: null, seance, guard };
  }
  return { todaySec: r.s, goalMin: s.goal_mode === 'jour' && s.goal_days.includes(r.dow) ? s.daily_goal_minutes : null, seance: null, guard: null };
}
