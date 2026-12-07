// Écriture mathématique au clavier → LaTeX (src/lib/math-text.ts). Usage : npx tsx tests/unit-math.ts
import { mathSegments, asciiToPlain, plainToAscii } from '../src/lib/math-text';
import { autoCorrect } from '../src/lib/course-format';
import { MATH_RULE, STEPS_RULE } from '../src/lib/prompt-builder';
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
// Champ maths (MathLive 0.107) : ASCII-math réellement produit pour ce que l'élève tape (relevé dans le navigateur, 30/11/2026).
// Espace tapée = U+2009 (mathModeSpace) ; espaces ordinaires = séparateurs ajoutés par MathLive entre deux lettres.
const T = '\u2009';
const typed: [string, string, string][] = [
  ['3 cm', `3${T}c m`, '3 cm'],
  ['3cm', '3c m ', '3cm'],
  ['ab', 'a b', 'ab'],
  ['2 x + 1', `2${T}x${T}+${T}1`, '2 x + 1'],
  ['12 345', `12${T}345`, '12 345'],
  ['x^2 + 3', `x^2${T}+${T}3`, 'x^2 + 3'],
  ['31/9', '31/9', '31/9'],
  ['(2+3)×4', '(2+3) * 4', '(2+3)×4'],
  ['√9 (touche √ puis « → »)', 'x^2+sqrt9-1', 'x^2+√9-1'],
  ['√(2+1)', 'sqrt(2+1)', '√(2+1)'],
];
for (const [what, ascii, plain] of typed) {
  const r = asciiToPlain(ascii);
  if (r !== plain) { fail++; console.error('ÉCHEC saisie', JSON.stringify(what), '→', JSON.stringify(r), 'attendu', JSON.stringify(plain)); }
  if (plainToAscii(plain).replace(/ /g, '') !== plain.replace(/ /g, '¤').replace(/×/g, '*').replace(/√/g, 'sqrt')) { fail++; console.error('ÉCHEC rechargement', JSON.stringify(plain)); }
}
// la réponse enregistrée est corrigée comme une réponse tapée au clavier
const short = (answer: string[]) => ({ id: 'q', type: 'short', prompt: '', answer, points: 1 }) as unknown as Parameters<typeof autoCorrect>[0];
const num = (answer: number) => ({ id: 'q', type: 'numeric', prompt: '', answer, points: 1 }) as unknown as Parameters<typeof autoCorrect>[0];
const corr: [Parameters<typeof autoCorrect>[0], string, boolean][] = [
  [short(['3 cm']), asciiToPlain(`3${T}c m`), true],
  [num(3), asciiToPlain(`3${T}c m`), true],
  [num(12345), asciiToPlain(`12${T}345`), true],
  [short(['2x+1']), asciiToPlain(`2${T}x${T}+${T}1`), true],
  [short(['xy']), asciiToPlain('x y'), true],
  [short(['31/9']), asciiToPlain('31/9'), true],
];
for (const [q, a, want] of corr) if (autoCorrect(q, a) !== want) { fail++; console.error('ÉCHEC correction', JSON.stringify(a), 'attendu', want); }
// RM-CRS-040 : étapes en lettres, données avec la règle d'écriture mathématique (rédacteur, relecteurs, correcteur, lot, connecteur)
if (!MATH_RULE.startsWith(STEPS_RULE) || !/« a\) », « b\) »/.test(STEPS_RULE) || !STEPS_RULE.includes('jamais « 1. »')) { fail++; console.error('ÉCHEC règle des étapes en lettres'); }
console.log(fail ? `${fail} échec(s)` : `${cases.length} cas d’affichage, ${typed.length} saisies et ${corr.length} corrections OK`);
process.exit(fail ? 1 : 0);
