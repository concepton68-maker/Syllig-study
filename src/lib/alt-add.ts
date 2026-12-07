// « Ajouter “autrement” » (maquette validée le 07/12/2026, RM-CRS-042) : contrôle pur de la machine.
// Une version déposée pour ce circuit court n'est acceptée que si elle ne fait QU'AJOUTER des secondes explications à la version de base :
// - tout le cours (titres, blocs de la leçon, points de contrôle, mémo, exercices, évaluation, barème…) reste strictement identique ;
// - une partie qui avait déjà son explication « autrement » la garde à l'identique ;
// - une partie qui n'en avait pas peut en recevoir une ; au moins une explication ajoutée.
import type { CourseDocument } from './course-format';
import { stable } from './figure-add';

export type AltAddResult = { ok: boolean; added: number; where: string[]; failures: string[] };

const frame = (doc: CourseDocument) => ({ ...doc, lesson: { ...doc.lesson, parts: doc.lesson.parts.map(p => ({ ...p, autrement: undefined })) } });

/** Nombre de parties qui ont leur explication « autrement ». */
export const countAlt = (doc: CourseDocument | null | undefined) => doc?.lesson?.parts.filter(p => p.autrement?.length).length ?? 0;

export function altOnly(base: CourseDocument, next: CourseDocument): AltAddResult {
  const failures: string[] = [];
  const where: string[] = [];
  if (base.lesson.parts.length !== next.lesson.parts.length) return { ok: false, added: 0, where, failures: [`Leçon : ${next.lesson.parts.length} parties au lieu de ${base.lesson.parts.length}`] };
  if (stable(frame(base)) !== stable(frame(next))) failures.push('Le cours a changé ailleurs que dans les explications « autrement » (titres, blocs de la leçon, points de contrôle, mémo, exercices, évaluation…)');
  base.lesson.parts.forEach((bp, i) => {
    const np = next.lesson.parts[i];
    const at = `Leçon · partie ${i + 1} « ${bp.title} »`;
    if (bp.autrement?.length) { if (stable(bp.autrement) !== stable(np.autrement)) failures.push(`${at} : l'explication « autrement » d'origine a été modifiée ou retirée`); return; }
    if (np.autrement?.length) where.push(at);
  });
  if (!failures.length && !where.length) failures.push('Aucune explication « autrement » ajoutée');
  return { ok: !failures.length, added: where.length, where, failures };
}
