// « Explique-moi autrement » côté contenu (maquette validée le 07/12/2026, RM-CRS-043) — calcul pur, testable.
// Définitions exactes, par partie de la leçon, pour la version en ligne seule, sur les ALT_DAYS (60) derniers jours :
// - lecteurs : élèves DIFFÉRENTS qui ont répondu au point de contrôle de la partie (seule trace sûre qu'elle a été lue) ;
// - ouvert : parmi ces lecteurs, ceux qui ont ouvert la seconde explication de la partie (bouton ou proposée après deux erreurs) ;
// - part : ouvert ÷ lecteurs, arrondie au pourcentage entier. Pas de part pour une partie sans seconde explication (rien à ouvrir)
//   ni sans point de contrôle (on ne sait pas qui l'a lue) : seul le nombre d'élèves qui l'ont ouverte est donné ;
// - limite connue : un élève qui lit sans répondre n'est compté nulle part.
// Rien n'est conclu sous MIN_STUDENTS (8) lecteurs ; sous FRAGILE (30), « estimation fragile » ;
// « souvent ouvert » = au moins ALT_HIGH (30 %) des lecteurs, sur la valeur affichée. Seuils : choix, sans base scientifique propre.
// C'est un fait (une explication a été ouverte), pas un jugement sur l'élève ni une cause supposée.
import { MIN_STUDENTS } from './ratings-core';
export { MIN_STUDENTS, FRAGILE } from './ratings-core';

export const ALT_DAYS = 60;
export const ALT_HIGH = 0.3;

export type AltEvent = { student: string; part: number; at: Date };
export type AltPart = { index: number; title: string; hasAlt: boolean; hasCheckpoint: boolean; opened: number; openedAll: number; readers: number; pct: number | null; often: boolean };

export function altStatsFrom(parts: { title: string; hasAlt: boolean; hasCheckpoint: boolean }[], views: AltEvent[], answers: AltEvent[], since?: Date): AltPart[] {
  const inWin = (e: AltEvent) => !since || e.at >= since;
  return parts.map((p, index) => {
    const openedAll = new Set(views.filter(v => v.part === index && inWin(v)).map(v => v.student));
    const readers = new Set(answers.filter(a => a.part === index && inWin(a)).map(a => a.student));
    const opened = [...openedAll].filter(x => readers.has(x)).length;
    const pct = p.hasAlt && p.hasCheckpoint && readers.size ? Math.round((opened / readers.size) * 100) : null;
    const often = pct !== null && readers.size >= MIN_STUDENTS && pct >= ALT_HIGH * 100;
    return { index, title: p.title, hasAlt: p.hasAlt, hasCheckpoint: p.hasCheckpoint, opened, openedAll: openedAll.size, readers: readers.size, pct, often };
  });
}

/** Précision préremplie pour « Faire relire par Claude » : des chiffres par partie seulement, aucune donnée d'élève. */
export function altNote(parts: AltPart[]): string {
  const often = parts.filter(p => p.often);
  if (!often.length) return '';
  const what = often.map(p => `partie ${p.index + 1} « ${p.title} » : ${p.pct} % des lecteurs (${p.opened} sur ${p.readers})`).join(' ; ');
  return `Explication « autrement » souvent ouverte (${ALT_DAYS} derniers jours) — ${what}. Revoir l’explication principale de ${often.length > 1 ? 'ces parties' : 'cette partie'} (elle peut gagner en clarté), en s’appuyant sur la seconde.`;
}
