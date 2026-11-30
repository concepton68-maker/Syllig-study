// Calculs refaits par la machine (src/lib/verify-math.ts, RM-CRS-022). Usage : npx tsx tests/unit-verify-math.ts
import fs from 'node:fs';
import path from 'node:path';
import { evaluate, show, parseAnswer, isIrreducibleForm, extractComputation, verifyQuestion, fromNumber, eq, rat } from '../src/lib/verify-math';

let fail = 0, n = 0;
const check = (cond: boolean, msg: string) => { n++; if (!cond) { fail++; console.error('ÉCHEC', msg); } };

// 1. Évaluation exacte
const values: [string, string][] = [
  ['(−3) × (−4) × (−1)', '−12'],
  ['(-3)*(-4)*(-1)', '−12'],
  ['5 − 3 × (2 − 7)', '20'],
  ['(−12) + 7 − (−9) − 15', '−11'],
  ['(−4) × 5 × (−3) ÷ (−6)', '−10'],
  ['7/6 − 2/3 × 5/4', '1/3'],
  ['3/5 + 1/4', '0,85'],
  ['(−2/5) × (−15/4)', '1,5'],
  ['1/3 + 1/6', '0,5'],
  ['1/3', '1/3'],
  ['2/6', '1/3'],
  ['0,5 × (−14)', '−7'],
  ['(−0,4) × 25', '−10'],
  ['0.1 + 0.2', '0,3'],
  ['2^10', '1024'],
  ['2^-2', '0,25'],
  ['(−2)^3', '−8'],
  ['−2²', '−4'],
  ['(−2)²', '4'],
  ['3²+4²', '25'],
  ['10^3 × 2,5', '2500'],
  ['2(3+4)', '14'],
  ['(1+2)(3+4)', '21'],
  ['12 : 4', '3'],
  ['12 500 + 1', '12501'],
  ['\\frac{3}{4} + \\frac{1}{4}', '1'],
  ['$\\dfrac{7}{4} - \\left(\\dfrac{1}{3} + \\dfrac{5}{6}\\right)$', '7/12'],
  ['2 \\times 3 \\div 4', '1,5'],
  ['3 x 4', '12'],
  ['[2 + 3] × 2', '10'],
  ['−(−5)', '5'],
  ['+3 − −2', '5'],
];
for (const [e, want] of values) {
  let got: string;
  try { got = show(evaluate(e)); } catch (x) { got = `erreur ${(x as Error).message}`; }
  check(got === want, `${e} = ${got}, attendu ${want}`);
}
check(show(evaluate('2x² − 3x + 1', { x: rat(-2n) })) === '15', 'valeur pour x = −2');
check(show(evaluate('3x(x+1)', { x: rat(2n) })) === '18', 'multiplication sous-entendue avec la lettre');
for (const bad of ['3 + ', '(2 + 3', '2 ^ (1/2)', 'abc', '3 = 4', '', '2^1000']) {
  let threw = false; try { evaluate(bad); } catch { threw = true; }
  check(threw, `« ${bad} » doit être refusé`);
}
let dz = false; try { evaluate('3 / (2 − 2)'); } catch (e) { dz = /zéro/.test((e as Error).message); } check(dz, 'division par zéro détectée');

// 2. Réponses et formes
check(eq(parseAnswer('-7/12')!, rat(-7n, 12n)), 'réponse -7/12');
check(eq(parseAnswer('−7/12')!, rat(-7n, 12n)), 'réponse −7/12 (signe typographique)');
check(eq(parseAnswer('0,75')!, rat(3n, 4n)), 'réponse 0,75');
check(parseAnswer('douze') === null, 'réponse en mots : non lue');
check(parseAnswer('3 cm') === null, 'réponse avec unité : non lue');
check(isIrreducibleForm('7/12') && isIrreducibleForm('-7/12') && isIrreducibleForm('3'), 'formes irréductibles');
check(!isIrreducibleForm('6/8') && !isIrreducibleForm('4/2') && !isIrreducibleForm('0,5') && !isIrreducibleForm('3/1'), 'formes non irréductibles');
check(eq(fromNumber(0.85), rat(17n, 20n)) && eq(fromNumber(-4.5), rat(-9n, 2n)) && eq(fromNumber(1e-7), rat(1n, 10000000n)), 'valeur exacte d’un nombre JavaScript');

// 3. Énoncés
const ex = (p: string) => extractComputation(p);
const v0 = (p: string) => { const r = extractComputation(p); return 'reason' in r ? r.reason : ''; };
const e1 = ex('Calcule (−3) × (−4) × (−1).'); check('expr' in e1 && e1.expr === '(−3) × (−4) × (−1)', 'énoncé simple');
const e2 = ex('Calcule D = 7/6 − 2/3 × 5/4. Donne le résultat sous forme de fraction irréductible (écris-la avec le signe /, par exemple 2/7).');
check('expr' in e2 && e2.expr === '7/6 − 2/3 × 5/4' && e2.irreducible, 'nom, forme irréductible');
const e3 = ex('Calcule la valeur de F = 3x² − 5x + 2 pour x = −1.'); check('expr' in e3 && show(e3.vars.x) === '−1', 'valeur pour x = …');
check('reason' in ex('Calcule l’aire occupée par les fleurs, en m².'), 'énoncé avec contexte : non vérifiable');
check('reason' in ex('Combien de propositions contient cette phrase ? « Le soleil se couchait »'), 'question de français : pas un calcul');
check('reason' in ex('Calcule 22/7 arrondi au centième.'), 'arrondi : non vérifiable');
check(v0('Réduis l’expression A = 8x + 3 − 5x + 6.') === 'calcul littéral', 'calcul littéral : non vérifiable');
check(v0('Calcule √144.') === '' && v0('Calcule 2⁶.') === '' && v0('Calcule 10⁻³ × 2.') === '', 'racines exactes et exposants écrits en petit');
check(show(evaluate('√(9 × 16)')) === '12' && show(evaluate('2⁶')) === '64' && show(evaluate('10⁻²')) === '0,01' && show(evaluate('√(1/4)')) === '0,5', 'racine, puissances en exposant');
check('reason' in ex('Un jardin mesure 12 m. Calcule son périmètre.'), 'pas de verbe de calcul en tête');
check('reason' in ex('Calcule 3 + 4. Puis explique ta méthode à un camarade.'), 'phrase suivante qui change la question');
const e4 = ex('Calcule 3/4 + 1/2 et donne le résultat sous forme irréductible.'); check('expr' in e4 && e4.expr === '3/4 + 1/2' && e4.irreducible, 'forme demandée dans la même phrase');
const e5 = ex('Effectue : 12 − 4 × 2'); check('expr' in e5 && e5.expr === '12 − 4 × 2', '« Effectue : »');

// 4. Questions entières : corrigés justes, faux, alternatives, QCM
const v = (q: object) => verifyQuestion({ id: 'q', ...q } as never);
check(v({ type: 'numeric', prompt: 'Calcule (−3) × (−4) × (−1).', answer: -12 }).status === 'ok', 'corrigé numérique juste');
const w1 = v({ type: 'numeric', prompt: 'Calcule (−3) × (−4) × (−1).', answer: 12 });
check(w1.status === 'faux' && /−12/.test((w1 as { problems: string[] }).problems[0]), 'corrigé numérique faux (signe)');
check(v({ type: 'numeric', prompt: 'Calcule 3/5 + 1/4. Donne le résultat sous forme décimale.', answer: 0.85 }).status === 'ok', 'décimal exact');
check(v({ type: 'numeric', prompt: 'Calcule 1/3 + 1/3. Donne le résultat sous forme décimale.', answer: 0.67 }).status === 'faux', 'décimal approché sans tolérance : faux');
check(v({ type: 'numeric', prompt: 'Calcule 1/3 + 1/3.', answer: 0.67, tolerance: 0.01 }).status === 'ok', 'avec tolérance');
check(v({ type: 'numeric', prompt: 'Calcule 1/3 + 1/3.', answer: 0.6, tolerance: 0.01 }).status === 'faux', 'hors tolérance');
check(v({ type: 'short', prompt: 'Calcule 5/12 + 1/12. Donne le résultat sous forme de fraction irréductible.', answer: ['1/2'] }).status === 'ok', 'fraction irréductible juste');
const w2 = v({ type: 'short', prompt: 'Calcule 5/12 + 1/12. Donne le résultat sous forme de fraction irréductible.', answer: ['6/12'] });
check(w2.status === 'faux' && /irréductible/.test((w2 as { problems: string[] }).problems[0]), 'égal en valeur mais pas irréductible : faux');
check(v({ type: 'short', prompt: 'Calcule 5/12 + 1/12.', answer: ['6/12', '1/2', '0,5'] }).status === 'ok', 'sans forme imposée : fractions égales en valeur acceptées');
const w3 = v({ type: 'short', prompt: 'Calcule 5/12 + 1/12.', answer: ['1/2', '7/12'] });
check(w3.status === 'faux' && /7\/12/.test((w3 as { problems: string[] }).problems[0]), 'une alternative fausse est relevée');
check(v({ type: 'short', prompt: 'Calcule 2 + 2.', answer: ['quatre'] }).status === 'nv', 'alternatives en mots : non vérifiable');
check(v({ type: 'short', prompt: 'Calcule 2 + 2.', answer: ['4', 'quatre'] }).status === 'ok', 'alternative en mots ignorée, chiffre vérifié');
check(v({ type: 'short', prompt: 'Calcule −5/6 + 3/8. Donne le résultat sous forme de fraction irréductible (avec le signe - devant si elle est négative).', answer: ['-11/24'] }).status === 'ok', 'fraction négative');
check(v({ type: 'short', prompt: 'Calcule 1/6 − 3/4. Donne le résultat sous forme de fraction irréductible.', answer: ['7/12'] }).status === 'faux', 'signe oublié dans le corrigé');
check(v({ type: 'numeric', prompt: 'Calcule la valeur de E = 2x² − 3x + 1 pour x = −2.', answer: 15 }).status === 'ok', 'valeur d’une expression');
check(v({ type: 'numeric', prompt: 'Calcule la valeur de E = 2x² − 3x + 1 pour x = −2.', answer: 3 }).status === 'faux', 'valeur d’une expression fausse');
check(v({ type: 'qcm', prompt: 'Calcule (−6) × 8.', options: ['48', '−48', '−14'], answer: 1 }).status === 'ok', 'QCM juste');
check(v({ type: 'qcm', prompt: 'Calcule (−6) × 8.', options: ['48', '−48', '−14'], answer: 0 }).status === 'faux', 'QCM : mauvaise option désignée');
check(v({ type: 'qcm', prompt: 'Calcule (−6) × 8.', options: ['−48', '−96/2', '2'], answer: 0 }).status === 'faux', 'QCM : deux options justes');
check(v({ type: 'qcm', prompt: 'Calcule (−6) × 8.', options: ['48', '14'], answer: 0 }).status === 'faux', 'QCM : aucune option juste');
check(v({ type: 'qcm', prompt: 'Calcule (−6) × 8.', options: ['moins quarante-huit', '48'], answer: 0 }).status === 'nv', 'QCM aux options en mots : non vérifiable');
check(v({ type: 'numeric', prompt: 'Calcule 5 ÷ (3 − 3).', answer: 0 }).status === 'faux', 'division par zéro dans l’énoncé : faux');
check(v({ type: 'open', prompt: 'Calcule 3 + 4 et explique.', answer: undefined }).status === 'so', 'question ouverte : sans objet');
check(v({ type: 'numeric', prompt: 'Combien de propositions contient la phrase ?', answer: 2 }).status === 'so', 'question non mathématique : sans objet');

// 5. Bibliothèque : aucune fausse alerte sur les cours prêts (relus à la main)
const root = path.join(__dirname, '..', 'content');
let lib = 0, okLib = 0;
for (const lvl of fs.readdirSync(root)) {
  const dir = path.join(root, lvl, 'cours');
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const qs = [...d.exercises.items, ...d.evaluation.variants.flatMap((x: { sections: { questions: unknown[] }[] }) => x.sections.flatMap(s => s.questions))];
    for (const q of qs) {
      const r = verifyQuestion(q);
      if (r.status === 'faux') { fail++; console.error('ÉCHEC bibliothèque', d.code, q.id, r.problems.join(' ; ')); }
      if (r.status === 'ok') okLib++;
      lib++;
    }
  }
}
check(okLib >= 80, `au moins 80 calculs de la bibliothèque vérifiés (${okLib})`);

console.log(fail ? `${fail} échec(s) sur ${n} cas` : `${n} cas OK ; bibliothèque : ${okLib} calculs vérifiés sur ${lib} questions, aucune fausse alerte`);
process.exit(fail ? 1 : 0);
