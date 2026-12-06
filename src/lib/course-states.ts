// États d’un cours pour la recherche « Mes cours » (élève) et « Cours de l’enfant » (parent), maquette validée le 06/12/2026.
import type { ParcoursItem } from './progress';

export const COURSE_STATES = [
  { id: 'a-faire', label: 'À faire' },
  { id: 'commences', label: 'Commencés' },
  { id: 'conseilles', label: '★ Conseillés' },
  { id: 'acquis', label: 'Acquis' },
  { id: 'bientot', label: 'Bientôt' },
];

export function courseStates(c: ParcoursItem) {
  if (!c.published) return ['bientot'];
  if (c.mastery >= 4) return ['acquis'];
  const s = ['a-faire'];
  if (c.lesson_started || c.lesson_done || c.exercises_done || c.graded_count > 0 || !!c.pending_attempt) s.push('commences');
  if (c.priority === 'prioritaire') s.push('conseilles');
  return s;
}

export function bySubject(list: ParcoursItem[]) {
  const m = new Map<string, ParcoursItem[]>();
  for (const c of [...list].sort((a, b) => a.position - b.position)) { if (!m.has(c.subject)) m.set(c.subject, []); m.get(c.subject)!.push(c); }
  return [...m];
}


// Parent (« Cours » de la fiche enfant) : commencé = au moins une trace de travail sur le cours
export const PARENT_STATES = [
  { id: 'commences', label: 'Commencés' },
  { id: 'pas-commences', label: 'Pas commencés' },
  { id: 'acquis', label: 'Acquis' },
  { id: 'en-premier', label: 'À faire en premier' },
  { id: 'plus-tard', label: 'Plus tard' },
  { id: 'bientot', label: 'Bientôt' },
];

export function parentStates(c: ParcoursItem, started: boolean) {
  const s: string[] = [];
  if (!c.published) s.push('bientot');
  else if (started || c.mastery > 0 || c.lesson_started) s.push('commences'); else s.push('pas-commences');
  if (c.mastery >= 4) s.push('acquis');
  if (c.forced === 'now') s.push('en-premier');
  if (c.forced === 'later') s.push('plus-tard');
  return s;
}
