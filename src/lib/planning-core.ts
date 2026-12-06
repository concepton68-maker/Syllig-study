// Planning de travail (maquette validée le 06/12/2026, RM-TPS-015 à RM-TPS-021) — calcul pur, sans base de données.
// Une séance par jour choisi : heure de début et durée. Le temps compté est celui des séances de travail (work_sessions),
// rangées le jour et à l'heure où elles commencent (heure de Paris), comme partout ailleurs.
//  - Souple : tout le temps du jour compte pour la séance.
//  - Cadré / Strict : compte le temps des séances de travail commencées à partir de l'heure prévue moins MARGIN ; le reste est « hors séance ».
//  - Commencée = début de la première séance de travail comptée avec du temps ; « à l'heure » = au plus MARGIN minutes après l'heure prévue.
//  - Faite = temps compté ≥ durée due (durée prévue + report éventuel).
//  - Report : ce qui manque à une séance passée passe à la séance suivante de la même semaine, CARRY_MAX minutes au plus.

export type Slot = { dow: number; start: string; minutes: number };   // dow : 1 = lundi … 7 = dimanche ; start « HH:MM »
export type Frame = 'souple' | 'cadre' | 'strict';
export const MARGIN = 15;
export const CARRY_MAX = 30;
export const FRAMES: { id: Frame; label: string }[] = [{ id: 'souple', label: 'Souple' }, { id: 'cadre', label: 'Cadré' }, { id: 'strict', label: 'Strict' }];

export type Sess = { day: string; startMin: number; endMin: number; sec: number };   // jour et minutes depuis minuit, heure de Paris
export type SeanceState = 'a-venir' | 'ouverte' | 'en-cours' | 'faite' | 'pas-commencee' | 'arretee' | 'manquee' | 'off';
export type Seance = {
  day: string; dow: number; start: string; end: string; startMin: number; planned: number; carryIn: number; due: number;
  doneSec: number; startedMin: number | null; onTime: boolean | null; stoppedMin: number | null; state: SeanceState; carryOut: number;
};
export type PlanWeek = {
  seances: Seance[]; outsideSec: number; outside: { day: string; sec: number; firstMin: number }[];
  done: number; elapsed: number; onTime: number; plannedMin: number;
};

export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const clock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** « 17 h », « 17 h 30 » : pour l'élève. */
export const heure = (hhmm: string) => { const m = toMin(hhmm); return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
export const isClock = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Répartit un total de minutes sur n jours, par pas de 5 min, le reste sur les premiers jours. */
export function split(total: number, n: number): number[] {
  if (n <= 0) return [];
  const steps = Math.round(total / 5), base = Math.floor(steps / n), rest = steps - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < rest ? 1 : 0)) * 5);
}

export function planWeek(o: {
  days: { day: string; dow: number }[]; slots: Slot[]; frame: Frame; carry: boolean; off: Set<string>; since: string | null;
  sessions: Sess[]; today: string; nowMin: number;
}): PlanWeek {
  const seances: Seance[] = [];
  const outside = new Map<string, { sec: number; firstMin: number }>();
  const addOut = (s: Sess) => { if (s.sec <= 0) return; const x = outside.get(s.day) ?? { sec: 0, firstMin: s.startMin }; x.sec += s.sec; x.firstMin = Math.min(x.firstMin, s.startMin); outside.set(s.day, x); };
  let carry = 0;
  for (const d of o.days) {
    const slot = o.slots.find(s => s.dow === d.dow);
    const daySess = o.sessions.filter(s => s.day === d.day);
    if (!slot || (o.since && d.day < o.since)) { daySess.forEach(addOut); continue; }
    const S = toMin(slot.start), end = clock(S + slot.minutes);
    if (o.off.has(d.day)) {
      daySess.forEach(addOut);
      seances.push({ day: d.day, dow: d.dow, start: slot.start, end, startMin: S, planned: slot.minutes, carryIn: 0, due: 0, doneSec: 0, startedMin: null, onTime: null, stoppedMin: null, state: 'off', carryOut: 0 });
      continue;   // jour sans séance : le report attend la séance suivante
    }
    const open = o.frame === 'souple' ? 0 : S - MARGIN;
    const counted = daySess.filter(s => s.startMin >= open);
    daySess.filter(s => s.startMin < open).forEach(addOut);
    const worked = counted.filter(s => s.sec > 0);
    const doneSec = counted.reduce((n, s) => n + s.sec, 0);
    const carryIn = o.carry ? carry : 0;
    const due = slot.minutes + carryIn;
    const startedMin = worked.length ? Math.min(...worked.map(s => s.startMin)) : null;
    const stoppedMin = worked.length ? Math.max(...worked.map(s => s.endMin)) : null;
    const onTime = o.frame === 'souple' || startedMin === null ? null : startedMin <= S + MARGIN;
    const isToday = d.day === o.today, past = d.day < o.today;
    let state: SeanceState;
    if (doneSec >= due * 60) state = 'faite';
    else if (d.day > o.today || (isToday && o.nowMin < open)) state = 'a-venir';
    else if (isToday) state = startedMin !== null ? 'en-cours' : o.frame !== 'souple' && o.nowMin > S + MARGIN ? 'pas-commencee' : 'ouverte';
    else state = startedMin !== null ? 'arretee' : 'manquee';
    const carryOut = past && o.carry && (state === 'arretee' || state === 'manquee') ? Math.min(CARRY_MAX, due - Math.floor(doneSec / 60)) : 0;
    carry = past ? carryOut : 0;   // un report ne vient que d'une séance passée
    seances.push({ day: d.day, dow: d.dow, start: slot.start, end: clock(S + due), startMin: S, planned: slot.minutes, carryIn, due, doneSec, startedMin, onTime, stoppedMin, state, carryOut });
  }
  // la dernière séance de la semaine ne reporte rien (le report ne passe pas d'une semaine à l'autre)
  const lastReal = [...seances].reverse().find(x => x.state !== 'off');
  if (lastReal) lastReal.carryOut = 0;
  // séances écoulées : les jours passés, et aujourd'hui si elle est faite, commencée ou en retard (jamais « 0 sur 1 » le matin)
  const real = seances.filter(s => s.state !== 'off');
  const elapsed = real.filter(s => s.day < o.today || (s.day === o.today && ['faite', 'en-cours', 'pas-commencee'].includes(s.state)));
  return {
    seances, outside: [...outside.entries()].map(([day, x]) => ({ day, ...x })), outsideSec: [...outside.values()].reduce((n, x) => n + x.sec, 0),
    done: elapsed.filter(s => s.state === 'faite').length, elapsed: elapsed.length,
    onTime: elapsed.filter(s => s.onTime).length,
    plannedMin: real.reduce((n, s) => n + s.planned, 0),
  };
}
