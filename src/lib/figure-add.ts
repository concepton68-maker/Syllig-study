// « Ajouter des schémas » (maquette validée le 06/12/2026, RM-CRS-033) : contrôle pur de la machine.
// Une version déposée pour des schémas n'est acceptée que si elle ne fait QU'AJOUTER des schémas à la version de base :
// - leçon : mêmes parties, mêmes titres, mêmes points de contrôle ; les blocs de la base restent tous, dans le même ordre, à
//   l'identique ; les blocs ajoutés sont des blocs « figure », plus au plus UNE phrase courte de renvoi (bloc « text » de
//   RENVOI_MAX caractères au plus) collée à un schéma ajouté ;
// - questions (exercices et évaluation) : mêmes questions, à l'identique ; une question sans schéma peut en recevoir un ;
// - tout le reste (objectifs, mémo, textes supports, barème, durées, attendus…) strictement identique ;
// - au moins un schéma ajouté.
import type { CourseDocument, Question } from './course-format';

export const RENVOI_MAX = 240;

export type FigureAddResult = {
  ok: boolean;
  added: { lesson: number; exercises: number; evaluation: number };
  links: number;
  where: string[];
  failures: string[];
};

/** Sérialisation stable (clés triées) : deux valeurs égales donnent le même texte. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().filter(k => (v as Record<string, unknown>)[k] !== undefined)
    .map(k => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** Questions d'un document, dans l'ordre, avec leur place lisible. */
function questions(doc: CourseDocument): { where: string; part: 'exercises' | 'evaluation'; q: Question }[] {
  return [
    ...doc.exercises.items.map(q => ({ where: `Exercices · ${q.id}`, part: 'exercises' as const, q })),
    ...doc.evaluation.variants.flatMap((v, vi) => v.sections.flatMap(s => s.questions.map(q => ({ where: `Évaluation · sujet ${vi + 1} · ${q.id}`, part: 'evaluation' as const, q })))),
  ];
}

/** Nombre de schémas d'un cours : blocs « figure » de la leçon et schémas des questions (tous les sujets d'évaluation). */
export function countFigures(doc: CourseDocument | null | undefined): number {
  if (!doc?.lesson) return 0;
  return doc.lesson.parts.reduce((n, p) => n + p.blocks.filter(b => b.type === 'figure').length, 0) + questions(doc).filter(x => x.q.figure).length;
}

/** Le document sans ce que l'ajout de schémas peut toucher (blocs de leçon, schémas des questions) : doit rester identique. */
function frame(doc: CourseDocument) {
  const strip = (q: Question) => ({ ...q, figure: undefined });
  return {
    ...doc,
    lesson: { ...doc.lesson, parts: doc.lesson.parts.map(p => ({ ...p, blocks: undefined })) },
    exercises: { ...doc.exercises, items: doc.exercises.items.map(strip) },
    evaluation: { ...doc.evaluation, variants: doc.evaluation.variants.map(v => ({ ...v, sections: v.sections.map(s => ({ ...s, questions: s.questions.map(strip) })) })) },
  };
}

export function figuresOnly(base: CourseDocument, next: CourseDocument): FigureAddResult {
  const failures: string[] = [];
  const where: string[] = [];
  const added = { lesson: 0, exercises: 0, evaluation: 0 };
  let links = 0;

  if (base.lesson.parts.length !== next.lesson.parts.length) failures.push(`Leçon : ${next.lesson.parts.length} parties au lieu de ${base.lesson.parts.length}`);
  const bq = questions(base), nq = questions(next);
  if (bq.length !== nq.length || bq.some((x, i) => x.q.id !== nq[i].q.id)) failures.push('Questions : la liste des questions a changé');
  if (failures.length) return { ok: false, added, links, where, failures };

  if (stable(frame(base)) !== stable(frame(next))) failures.push('Le cours a changé ailleurs que dans les schémas (titres, objectifs, mémo, textes, questions, barème…)');

  base.lesson.parts.forEach((bp, pi) => {
    const np = next.lesson.parts[pi];
    const at = `Leçon · partie ${pi + 1}`;
    const keys = bp.blocks.map(stable);
    let i = 0;
    const extra: { j: number; type: string; len: number }[] = [];
    np.blocks.forEach((b, j) => {
      if (i < keys.length && stable(b) === keys[i]) { i++; return; }
      extra.push({ j, type: b.type, len: b.type === 'text' ? b.text.length : 0 });
    });
    if (i < keys.length) { failures.push(`${at} : un bloc d'origine a été modifié, déplacé ou retiré (bloc ${i + 1})`); return; }
    const figs = new Set(extra.filter(e => e.type === 'figure').map(e => e.j));
    const used = new Set<number>();
    for (const e of extra) {
      if (e.type === 'figure') { added.lesson++; where.push(`${at} « ${bp.title} » · bloc ${e.j + 1}`); continue; }
      if (e.type !== 'text') { failures.push(`${at} : bloc « ${e.type} » ajouté (seuls des schémas et une phrase de renvoi sont permis)`); continue; }
      if (e.len > RENVOI_MAX) { failures.push(`${at} : texte ajouté trop long pour une phrase de renvoi (${e.len} caractères, ${RENVOI_MAX} au plus)`); continue; }
      const fig = [e.j - 1, e.j + 1].find(k => figs.has(k) && !used.has(k));
      if (fig === undefined) { failures.push(`${at} : texte ajouté qui n'accompagne aucun schéma ajouté (une phrase de renvoi au plus par schéma)`); continue; }
      used.add(fig); links++;
    }
  });

  bq.forEach((b, i) => {
    const n = nq[i];
    if (b.q.figure) { if (stable(b.q.figure) !== stable(n.q.figure)) failures.push(`${b.where} : le schéma d'origine a été modifié ou retiré`); return; }
    if (n.q.figure) { added[n.part]++; where.push(b.where); }
  });

  if (!failures.length && added.lesson + added.exercises + added.evaluation === 0) failures.push('Aucun schéma ajouté');
  return { ok: !failures.length, added, links, where, failures };
}

export const addedTotal = (r: FigureAddResult) => r.added.lesson + r.added.exercises + r.added.evaluation;

export type AddedView = {
  parts: { n: number; title: string; blocks: { b: CourseDocument['lesson']['parts'][number]['blocks'][number]; added: boolean }[] }[];
  questions: { where: string; prompt: string; figure: NonNullable<Question['figure']> }[];
};
/** « Comparer » d'un ajout de schémas : les parties qui ont reçu des schémas, blocs d'origine et blocs ajoutés repérés, et les schémas
 *  ajoutés aux questions. À n'appeler que si figuresOnly(base, next).ok. */
export function addedView(base: CourseDocument, next: CourseDocument): AddedView {
  const parts: AddedView['parts'] = [];
  base.lesson.parts.forEach((bp, pi) => {
    const keys = bp.blocks.map(stable);
    let i = 0;
    const blocks = next.lesson.parts[pi].blocks.map(b => {
      if (i < keys.length && stable(b) === keys[i]) { i++; return { b, added: false }; }
      return { b, added: true };
    });
    if (blocks.some(x => x.added)) parts.push({ n: pi + 1, title: bp.title, blocks });
  });
  const bq = questions(base), nq = questions(next);
  const qs = bq.flatMap((b, i) => !b.q.figure && nq[i]?.q.figure ? [{ where: b.where, prompt: b.q.prompt, figure: nq[i].q.figure! }] : []);
  return { parts, questions: qs };
}
