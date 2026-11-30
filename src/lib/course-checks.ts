// Contrôles automatiques d'un cours (qualité des cours, décision du propriétaire du 30/11/2026, RM-CRS-022 et RM-CRS-023).
// Calcul pur, sans base : le résultat est enregistré comme preuve (table course_checks) par src/lib/quality.ts.
// « Échec » = bloque la publication ; « remarque » = fait mesuré, montré sans bloquer.
import { validateCourse, evalQuestions, type CourseDocument, type Question } from './course-format';
import { verifyQuestion } from './verify-math';

export type CheckItem = { ou: string; constat: string };
export type CheckResult = {
  ok: boolean | null;              // null = sans objet (aucune question de calcul)
  failures: CheckItem[];           // bloquent la publication
  notes: CheckItem[];              // remarques, faits mesurés
  counts: Record<string, number>;
  proofs?: CheckItem[];            // calculs refaits : ce que la machine a calculé, question par question
};

type Located = { where: string; q: Question };
function questions(doc: CourseDocument): Located[] {
  const out: Located[] = doc.exercises.items.map(q => ({ where: `Exercices · ${q.id}`, q }));
  doc.evaluation.variants.forEach((v, vi) => v.sections.forEach(s => s.questions.forEach(q => out.push({ where: `Évaluation · sujet ${vi + 1} · ${q.id}`, q }))));
  return out;
}

/** 1. Calculs refaits par la machine : chaque question de calcul pur corrigée par la plateforme. */
export function checkCalculations(doc: CourseDocument): CheckResult {
  const failures: CheckItem[] = [], notes: CheckItem[] = [], proofs: CheckItem[] = [];
  let verified = 0, wrong = 0, nv = 0;
  const all = [...questions(doc).map(x => ({ where: x.where, q: x.q as { id: string; type: string; prompt: string; options?: string[]; answer?: unknown; tolerance?: number } }))];
  doc.lesson.parts.forEach((p, i) => p.checkpoint?.variants.forEach((v, j) =>
    all.push({ where: `Leçon · partie ${i + 1} · contrôle ${j + 1}`, q: { id: `cp${i + 1}-${j + 1}`, type: 'qcm', prompt: v.prompt, options: v.options, answer: v.answer } })));
  for (const { where, q } of all) {
    const r = verifyQuestion(q);
    if (r.status === 'ok') { verified++; proofs.push({ ou: where, constat: `${r.expr} = ${r.computed}` }); }
    else if (r.status === 'faux') { wrong++; for (const p of r.problems) failures.push({ ou: where, constat: `${q.prompt.slice(0, 90)} — ${p}` }); }
    else if (r.status === 'nv') { nv++; notes.push({ ou: where, constat: `non vérifiable par la machine : ${r.reason}` }); }
  }
  return { ok: wrong ? false : verified ? true : null, failures, notes, proofs, counts: { verifies: verified, faux: wrong, non_verifiables: nv } };
}

// comparaison exacte aux espaces près (la casse, les accents et les exposants comptent : « läuft » ≠ « lauft », « K⁺ » ≠ « K₁ »)
const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
// une question est « la même » si l'énoncé, les options et le texte support sont les mêmes
const qKey = (q: Question) => [norm(q.prompt), ...(q.options ?? []).map(norm), q.text_ref ?? ''].join('␟');
const sentences = (t: string) => t.split(/(?<=[.!?…])\s+/).map(s => s.trim()).filter(s => /[a-zà-ÿ]/i.test(s));
const words = (s: string) => s.split(/\s+/).filter(w => /[a-zà-ÿ0-9]/i.test(w)).length;

/** 2. Cohérence : validateur du format, QCM, barème, sujets équivalents, compétences, doublons ; longueur des phrases mesurée. */
export function checkCoherence(doc: CourseDocument): CheckResult {
  const failures: CheckItem[] = [], notes: CheckItem[] = [];
  // le validateur du format (src/lib/course-format.ts) : index de QCM, barème sur 20, compétences déclarées…
  const v = validateCourse(doc);
  if (!v.ok) for (const e of v.errors) failures.push({ ou: 'Validateur', constat: e });
  const all = questions(doc);
  // QCM : options distinctes ; une seule bonne option sauf si l'énoncé en annonce plusieurs
  for (const { where, q } of all) {
    if (q.type !== 'qcm' || !q.options) continue;
    const seen = new Map<string, number>();
    q.options.forEach((o, k) => { const n = norm(o); if (seen.has(n)) failures.push({ ou: where, constat: `options ${seen.get(n)! + 1} et ${k + 1} identiques (« ${o.slice(0, 40)} »)` }); else seen.set(n, k); });
    const ans = Array.isArray(q.answer) ? q.answer : [q.answer];
    if (ans.length > 1 && !/plusieurs|toutes? les|deux réponses|trois réponses|coche/i.test(q.prompt)) failures.push({ ou: where, constat: `${ans.length} bonnes options alors que l’énoncé n’en annonce pas plusieurs` });
  }
  doc.lesson.parts.forEach((p, i) => p.checkpoint?.variants.forEach((cv, j) => {
    const s = new Set(cv.options.map(norm));
    if (s.size < cv.options.length) failures.push({ ou: `Leçon · partie ${i + 1} · contrôle ${j + 1}`, constat: 'deux options identiques' });
  }));
  // toute question rattachée à une compétence déclarée
  const declared = new Set(doc.skills.map(s => s.id));
  for (const { where, q } of all) {
    if (!q.skills?.length) failures.push({ ou: where, constat: 'aucune compétence rattachée' });
    else for (const s of q.skills) if (!declared.has(s)) failures.push({ ou: where, constat: `compétence « ${s} » non déclarée` });
  }
  // sujets d'évaluation équivalents : même nombre de questions et même barème, section par section
  const shape = (vi: number) => doc.evaluation.variants[vi].sections.map(s => s.questions.map(q => q.points ?? 0).sort((a, b) => a - b).join('+')).join(' | ');
  const totals = doc.evaluation.variants.map((_, vi) => evalQuestions(doc, vi).reduce((t, q) => t + (q.points ?? 0), 0));
  doc.evaluation.variants.forEach((_, vi) => {
    if (vi === 0) return;
    const a = evalQuestions(doc, 0).length, b = evalQuestions(doc, vi).length;
    if (a !== b) failures.push({ ou: `Évaluation · sujet ${vi + 1}`, constat: `${b} questions, le sujet 1 en a ${a}` });
    else if (shape(vi) !== shape(0)) failures.push({ ou: `Évaluation · sujet ${vi + 1}`, constat: `barème différent du sujet 1 (${shape(vi)} au lieu de ${shape(0)})` });
  });
  totals.forEach((t, vi) => { if (Math.abs(t - doc.evaluation.total_points) > 0.001) failures.push({ ou: `Évaluation · sujet ${vi + 1}`, constat: `${t} points au lieu de ${doc.evaluation.total_points}` }); });
  // même énoncé dans les exercices et l'évaluation : l'élève aurait vu la question
  const exPrompts = new Map(doc.exercises.items.filter(q => !q.text_ref).map(q => [qKey(q), q.id]));
  for (const { where, q } of all) if (where.startsWith('Évaluation') && !q.text_ref && exPrompts.has(qKey(q))) failures.push({ ou: where, constat: `même question que l’exercice ${exPrompts.get(qKey(q))}` });
  // langue : longueur moyenne des phrases de chaque partie de la leçon (mots par phrase), mesurée, sans jugement
  const counts: Record<string, number> = { questions: all.length, sujets: doc.evaluation.variants.length };
  doc.lesson.parts.forEach((p, i) => {
    const text = p.blocks.flatMap(b => 'text' in b && typeof b.text === 'string' ? [b.text] : b.type === 'list' ? b.items : []).join(' ');
    const ss = sentences(text);
    if (!ss.length) return;
    const avg = Math.round(ss.reduce((t, s) => t + words(s), 0) / ss.length * 10) / 10;
    counts[`mots_par_phrase_partie_${i + 1}`] = avg;
    notes.push({ ou: `Leçon · partie ${i + 1}`, constat: `${avg} mots par phrase en moyenne (${ss.length} phrases)` });
  });
  counts.echecs = failures.length;
  return { ok: failures.length === 0, failures, notes, counts };
}
