// Planning de travail (RM-TPS-015 à RM-TPS-021) : calcul pur des séances, valeurs attendues calculées à la main.
// Usage : npx tsx tests/unit-planning.ts
import { planWeek, split, type Sess } from '../src/lib/planning-core';

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('ÉCHEC :', m); } else console.log('  ✓', m); };
const days = Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, dow: i + 1 }));   // lundi 1er déc. → dimanche 7
const slots = [{ dow: 1, start: '17:00', minutes: 60 }, { dow: 3, start: '14:00', minutes: 60 }, { dow: 5, start: '17:30', minutes: 60 }];
const m = (h: number, mm = 0) => h * 60 + mm;
const sess = (day: number, start: number, min: number): Sess => ({ day: days[day - 1].day, startMin: start, endMin: start + min, sec: min * 60 });

console.log('Répartition');
ok(JSON.stringify(split(180, 3)) === '[60,60,60]', '3 h sur 3 jours : 1 h par jour');
ok(JSON.stringify(split(100, 3)) === '[35,35,30]', '1 h 40 sur 3 jours : 35, 35, 30 (pas de 5 min, reste sur les premiers jours)');

console.log('Cadré, vendredi 18 h : lundi faite, mercredi arrêtée (report), vendredi à venir avec report');
const base = { days, slots, frame: 'cadre' as const, carry: true, off: new Set<string>(), since: null, today: '2026-12-05', nowMin: m(17) };
const w = planWeek({ ...base, sessions: [sess(1, m(17, 2), 61), sess(3, m(14, 38), 35), sess(6, m(10, 12), 20), sess(1, m(16, 0), 10)] });
const [lu, me, ve] = w.seances;
ok(lu.state === 'faite' && lu.startedMin === m(17, 2) && lu.onTime === true, 'lundi : commencée 17:02, à l’heure, faite');
ok(me.state === 'arretee' && me.onTime === false && me.carryOut === 25, 'mercredi : commencée 14:38 (en retard), arrêtée, 25 min reportées');
ok(ve.state === 'a-venir' && ve.carryIn === 25 && ve.due === 85 && ve.end === '18:55', 'vendredi : 1 h + 25 min reportées, fin prévue 18:55');
ok(w.outsideSec === 30 * 60, 'hors séances : 10 min lundi avant 16:45 et 20 min samedi');
ok(w.done === 1 && w.elapsed === 2 && w.onTime === 1, 'séances faites 1 / 2, commencées à l’heure 1 / 2');

console.log('Report plafonné, pas de report sans le réglage, jour sans séance');
const w2 = planWeek({ ...base, sessions: [] });
ok(w2.seances[0].state === 'manquee' && w2.seances[0].carryOut === 30 && w2.seances[1].carryIn === 30, 'séance pas faite : 30 min reportées au plus');
ok(w2.seances[1].carryOut === 30 && w2.seances[2].carryIn === 30, 'le report ne s’additionne pas au-delà de 30 min');
ok(w2.seances[2].carryOut === 0, 'la dernière séance de la semaine ne reporte rien (pas d’une semaine à l’autre)');
const w3 = planWeek({ ...base, carry: false, sessions: [] });
ok(w3.seances.every(s => s.carryIn === 0 && s.carryOut === 0), 'sans report : rien ne passe à la séance suivante');
const w4 = planWeek({ ...base, off: new Set(['2026-12-03']), sessions: [] });
ok(w4.seances[1].state === 'off' && w4.seances[2].carryIn === 30 && w4.elapsed === 1, 'mercredi sans séance : le report de lundi va à vendredi, mercredi ne compte pas');

console.log('Aujourd’hui : avant l’ouverture, ouverte, en retard ; Souple');
const t = (nowMin: number, frame: 'cadre' | 'souple' = 'cadre', s: Sess[] = []) => planWeek({ ...base, frame, today: '2026-12-01', nowMin, sessions: s }).seances[0].state;
ok(t(m(16, 30)) === 'a-venir' && t(m(16, 50)) === 'ouverte' && t(m(17, 16)) === 'pas-commencee', 'cadré : à venir avant 16:45, ouverte, pas commencée après 17:15');
ok(t(m(17, 16), 'souple') === 'ouverte' && t(m(9), 'souple') === 'ouverte', 'souple : ouverte toute la journée, jamais « en retard »');
ok(t(m(17, 30), 'cadre', [sess(1, m(17, 5), 20)]) === 'en-cours', 'commencée, pas finie : en cours');
const ws = planWeek({ ...base, frame: 'souple', today: '2026-12-01', nowMin: m(20), sessions: [sess(1, m(10), 60)] });
ok(ws.seances[0].state === 'faite' && ws.seances[0].onTime === null && ws.outsideSec === 0, 'souple : le travail du matin compte pour la séance, pas de « à l’heure »');

console.log('Mise en place en cours de semaine');
const w5 = planWeek({ ...base, since: '2026-12-03', sessions: [] });
ok(w5.seances.length === 2 && w5.seances[0].day === '2026-12-03', 'rien n’est compté avant le jour où le planning a été mis en place');

if (fails) { console.error(`${fails} échec(s)`); process.exit(1); }
console.log('Planning : OK');
