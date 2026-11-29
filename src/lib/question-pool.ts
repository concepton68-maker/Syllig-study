// Banque de questions d'un cours pour les révisions, entraînements et « à revoir » (sans accès à la base : testable seule).
import { autoCorrect, type CourseDocument, type Question } from './course-format';

export type PoolItem = { key: string; q: Question };
/** Questions corrigeables par la plateforme : exercices (sans texte support) et points de contrôle de la leçon. Jamais l'évaluation. */
export function questionPool(doc: CourseDocument): PoolItem[] {
  const ok = (q: Question) => q.type !== 'open' && !q.text_ref && autoCorrect(q, '') !== null;
  const out: PoolItem[] = [];
  for (const q of doc.exercises.items) if (ok(q)) out.push({ key: `ex:${q.id}`, q });
  doc.lesson.parts.forEach((p, i) => p.checkpoint?.variants.forEach((c, j) => out.push({ key: `cp:${i}:${j}`, q: {
    id: `cp${i}_${j}`, type: 'qcm', prompt: c.quote ? `${c.prompt}\n\n« ${c.quote} »` : c.prompt, options: c.options, answer: c.answer,
    solution: c.explanation ?? c.options[c.answer] } as Question })));
  // une même question peut figurer dans deux variantes : on ne la garde qu'une fois (même énoncé)
  const seen = new Set<string>();
  return out.filter(x => { const k = x.q.prompt.trim(); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Compétences déclarées d'une question de la banque (les points de contrôle n'en déclarent pas dans le format). */
export function poolSkills(item: PoolItem): string[] {
  return item.key.startsWith('ex:') ? item.q.skills ?? [] : [];
}
/** Libellé d'une compétence du cours (son identifiant si elle n'est pas déclarée). */
export function skillLabel(doc: CourseDocument, id: string): string {
  return doc.skills?.find(s => s.id === id)?.label ?? id;
}
