// Écriture mathématique au clavier → LaTeX (src/lib/math-text.ts). Usage : npx tsx tests/unit-math.ts
import { mathSegments } from '../src/lib/math-text';
const show = (t: string) => mathSegments(t).map(s => s.t === 'math' ? `[${s.latex}]` : s.v).join('');
const cases: [string, string][] = [
  ['Calcule 4 - 5/9.', 'Calcule 4 - [\\dfrac{5}{9}].'],
  ['36/9 - 5/9 = 31/9', '[\\dfrac{36}{9}] - [\\dfrac{5}{9}] = [\\dfrac{31}{9}]'],
  ['(−3)/4 = 3/(−4)', '[\\dfrac{-3}{4}] = [\\dfrac{3}{-4}]'],
  ['3/5 = (3 × 4)/(5 × 4)', '[\\dfrac{3}{5}] = [\\dfrac{3 \\times  4}{5 \\times  4}]'],
  ['4−5/9', '4−[\\dfrac{5}{9}]'],
  ['a/b', '[\\dfrac{a}{b}]'],
  ['10^-3 et x^2', '[10^{-3}] et [x^{2}]'],
  ['le 24/11/2026 à 120 km/h, et/ou, 3 m/s', 'le 24/11/2026 à 120 km/h, et/ou, 3 m/s'],
  ['génotype A/O', 'génotype A/O'],
  ['√25 / √4', '√25 / √4'],
  ['formule $\\frac{1}{2}$', 'formule [\\frac{1}{2}]'],
];
let fail = 0;
for (const [i, o] of cases) { const r = show(i); if (r !== o) { fail++; console.error('ÉCHEC', JSON.stringify(i), '→', r, 'attendu', o); } }
console.log(fail ? `${fail} échec(s)` : `${cases.length} cas OK`);
process.exit(fail ? 1 : 0);
