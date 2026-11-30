// Calculs refaits par la machine (qualité des cours, décision du propriétaire du 30/11/2026, RM-CRS-022).
// Arithmétique rationnelle exacte (entiers BigInt) : + − × ÷, parenthèses, puissances entières, décimaux à virgule ou à
// point, fractions (a/b, \frac{a}{b}), carrés et cubes (², ³), valeur d'une expression « pour x = … ».
// Aucune dépendance. Un énoncé qui n'est pas un calcul pur est « non vérifiable par la machine », jamais une erreur.

export type Rat = { n: bigint; d: bigint };   // d > 0, fraction réduite

const abs = (a: bigint) => (a < 0n ? -a : a);
export function gcd(a: bigint, b: bigint): bigint { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; }
export function rat(n: bigint, d: bigint = 1n): Rat {
  if (d === 0n) throw new MathError('division par zéro');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
export class MathError extends Error {}
const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d);
const div = (a: Rat, b: Rat) => { if (b.n === 0n) throw new MathError('division par zéro'); return rat(a.n * b.d, a.d * b.n); };
function pow(a: Rat, e: Rat): Rat {
  if (e.d !== 1n) throw new MathError('exposant non entier');
  if (abs(e.n) > 64n) throw new MathError('exposant trop grand');
  let r = rat(1n), k = abs(e.n);
  while (k-- > 0n) r = mul(r, a);
  return e.n < 0n ? div(rat(1n), r) : r;
}
export const eq = (a: Rat, b: Rat) => a.n === b.n && a.d === b.d;
export const toNumber = (a: Rat) => Number(a.n) / Number(a.d);
/** Écriture française : entier, décimal exact (virgule) sinon fraction. */
export function show(a: Rat): string {
  if (a.d === 1n) return `${a.n < 0n ? '−' : ''}${abs(a.n)}`;
  let d = a.d, p2 = 0, p5 = 0;
  while (d % 2n === 0n) { d /= 2n; p2++; }
  while (d % 5n === 0n) { d /= 5n; p5++; }
  if (d === 1n && Math.max(p2, p5) <= 12) {
    const k = Math.max(p2, p5), scale = 10n ** BigInt(k), v = a.n * scale / a.d;
    const s = abs(v).toString().padStart(k + 1, '0');
    return `${v < 0n ? '−' : ''}${s.slice(0, -k)},${s.slice(-k)}`.replace(/,?0+$/, '');
  }
  return `${a.n < 0n ? '−' : ''}${abs(a.n)}/${a.d}`;
}
/** Nombre décimal écrit (« 3,25 », « -0.5 ») → rationnel exact. */
function decimal(s: string): Rat {
  const m = /^(\d*)(?:[.,](\d+))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) throw new MathError(`nombre illisible « ${s} »`);
  const frac = m[2] ?? '';
  return rat(BigInt((m[1] || '0') + frac), 10n ** BigInt(frac.length));
}
/** Valeur exacte d'un nombre JavaScript (réponse numérique d'un cours : 0.85 → 17/20). */
export function fromNumber(x: number): Rat {
  if (!Number.isFinite(x)) throw new MathError('nombre infini');
  const s = String(x);
  if (/e/i.test(s)) {
    const [m, e] = s.toLowerCase().split('e');
    const base = fromNumber(Number(m)), k = Number(e);
    return k >= 0 ? mul(base, rat(10n ** BigInt(k))) : div(base, rat(10n ** BigInt(-k)));
  }
  const neg = s.startsWith('-');
  const r = decimal(neg ? s.slice(1) : s);
  return neg ? rat(-r.n, r.d) : r;
}

// ───────── Lecture d'une expression ─────────
type Tok = { t: 'num'; v: Rat } | { t: 'op'; v: string } | { t: 'var'; v: string };

const SUP: Record<string, string> = { '⁻': '-', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
/** Mise à plat : signes typographiques, LaTeX simple, espaces des milliers. */
export function normalizeExpr(raw: string): string {
  let s = raw.replace(/\$/g, ' ');
  // \frac{a}{b} (imbriqués compris) → ((a)/(b))
  for (let i = 0; i < 10 && /\\[dt]?frac\s*\{/.test(s); i++) s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '(($1)/($2))');
  s = s.replace(/\\left|\\right|\\,|\\;|\\!|\\quad/g, ' ')
    .replace(/\\times|\\cdot/g, '×').replace(/\\div/g, '÷')
    .replace(/[{[]/g, '(').replace(/[}\]]/g, ')')
    .replace(/[−–—]/g, '-').replace(/[×·∙*]/g, '*').replace(/÷/g, '/')
    .replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => `^(${[...m].map(c => SUP[c]).join('')})`)
    .replace(/[   ]/g, ' ');
  // espaces des milliers : « 12 500 » (groupes de trois chiffres)
  s = s.replace(/(\d) (?=\d{3}(?!\d))/g, '$1');
  return s.trim();
}

function tokenize(src: string, variable?: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ') { i++; continue; }
    // « 2/3 » écrit sans espace = une fraction (un seul nombre) : « 2/3 ÷ 4/9 » se lit (2/3) ÷ (4/9), comme en classe
    const frac = /^(\d+)\/(\d+)(?![\d.,])/.exec(src.slice(i));
    if (frac) { out.push({ t: 'num', v: div(decimal(frac[1]), decimal(frac[2])) }); i += frac[0].length; continue; }
    const num = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(src.slice(i));
    if (num) { out.push({ t: 'num', v: decimal(num[1]) }); i += num[1].length; continue; }
    if ('+-*/^()√'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    // « : » entre deux nombres = division (écriture française)
    if (c === ':' && out.length && (out.at(-1)!.t === 'num' || out.at(-1)!.v === ')')) { out.push({ t: 'op', v: '/' }); i++; continue; }
    if (variable && c === variable && !/[a-zà-ÿ]/i.test(src[i + 1] ?? '') && !/[a-zà-ÿ]/i.test(src[i - 1] ?? '')) { out.push({ t: 'var', v: c }); i++; continue; }
    // « x » de multiplication, entouré d'espaces, entre deux opérandes : « 3 x 4 »
    if ((c === 'x' || c === 'X') && !variable && src[i - 1] === ' ' && src[i + 1] === ' ') { out.push({ t: 'op', v: '*' }); i++; continue; }
    throw new MathError(`caractère inattendu « ${c} »`);
  }
  // multiplication sous-entendue : 2(3+4), (1+2)(3+4), 3x, x(…)
  const res: Tok[] = [];
  for (const t of out) {
    const p = res.at(-1);
    const leftOperand = p && (p.t === 'num' || p.t === 'var' || (p.t === 'op' && p.v === ')'));
    const rightStart = t.t === 'var' || (t.t === 'op' && (t.v === '(' || t.v === '√')) || (t.t === 'num' && p?.t === 'var');
    if (leftOperand && rightStart) res.push({ t: 'op', v: '*' });
    res.push(t);
  }
  return res;
}

/** Évalue une expression ; lève MathError si elle est illisible. */
export function evaluate(expr: string, vars: Record<string, Rat> = {}): Rat {
  const names = Object.keys(vars);
  const toks = tokenize(normalizeExpr(expr), names[0]);
  if (!toks.length) throw new MathError('expression vide');
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => { const t = peek(); return !!t && t.t === 'op' && t.v === v; };
  // expr := term (('+'|'-') term)* ; term := unary (('*'|'/') unary)* ; unary := ('+'|'-') unary | power ; power := atom ('^' unary)?
  const expression = (): Rat => {
    let v = term();
    while (isOp('+') || isOp('-')) { const o = (toks[i++] as { v: string }).v; const r = term(); v = o === '+' ? add(v, r) : sub(v, r); }
    return v;
  };
  const term = (): Rat => {
    let v = unary();
    while (isOp('*') || isOp('/')) { const o = (toks[i++] as { v: string }).v; const r = unary(); v = o === '*' ? mul(v, r) : div(v, r); }
    return v;
  };
  const unary = (): Rat => {
    if (isOp('-')) { i++; const v = unary(); return rat(-v.n, v.d); }
    if (isOp('+')) { i++; return unary(); }
    return power();
  };
  const root = (): Rat => {   // √9, √(9 × 16) : seulement si la racine est exacte (sinon non vérifiable)
    i++;
    const v = atom();
    if (v.n < 0n) throw new MathError('racine d’un nombre négatif');
    const r = (x: bigint) => { let y = BigInt(Math.floor(Math.sqrt(Number(x)))); while (y * y > x) y--; while ((y + 1n) * (y + 1n) <= x) y++; return y * y === x ? y : null; };
    const a = r(v.n), b = r(v.d);
    if (a === null || b === null) throw new MathError('racine non exacte');
    return rat(a, b);
  };
  const power = (): Rat => {
    const base = isOp('√') ? root() : atom();
    if (isOp('^')) { i++; return pow(base, unary()); }   // −2² = −(2²) : le moins s'applique après la puissance
    return base;
  };
  const atom = (): Rat => {
    const t = peek();
    if (!t) throw new MathError('expression incomplète');
    if (t.t === 'num') { i++; return t.v; }
    if (t.t === 'var') { i++; return vars[t.v]; }
    if (t.v === '(') { i++; const v = expression(); if (!isOp(')')) throw new MathError('parenthèse non fermée'); i++; return v; }
    throw new MathError(`« ${t.v} » inattendu`);
  };
  const v = expression();
  if (i < toks.length) throw new MathError('fin de l’expression illisible');
  return v;
}

/** Réponse écrite (« -7/12 », « 0,75 », « −3 ») → valeur, ou null si ce n'est pas un nombre. */
export function parseAnswer(s: string): Rat | null {
  const t = s.trim().replace(/[−–]/g, '-');
  if (!/^[-+]?\s*\(?\s*[\d.,\s]+(\s*\/\s*[\d.,\s]+)?\s*\)?$/.test(t)) return null;
  try { return evaluate(t); } catch { return null; }
}
/** Forme irréductible : un entier, ou −a/b avec a et b premiers entre eux et b > 1. */
export function isIrreducibleForm(s: string): boolean {
  const t = s.trim().replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (/^-?\d+$/.test(t)) return true;
  const m = /^-?(\d+)\/(\d+)$/.exec(t);
  if (!m) return false;
  const a = BigInt(m[1]), b = BigInt(m[2]);
  return b > 1n && gcd(a, b) === 1n;
}

// ───────── Énoncé → calcul ─────────
export type Extracted = { expr: string; vars: Record<string, Rat>; irreducible: boolean; decimalForm: boolean } | { reason: string };
const VERB = /^(?:calcule[rz]?|effectue[rz]?|simplifie[rz]?|réduis|donne la valeur(?: exacte)? de|que vaut|combien (?:vaut|valent|font|fait))\s+/i;
// phrases qui suivent le calcul sans le changer : forme demandée, ordre des calculs, façon d'écrire
const BENIGN = /^(?:donne|écris|ecris|commence|tape|présente|presente|mets|pense|attention|exprime|le résultat|ta réponse)\b/i;

/** Un énoncé de calcul pur (« Calcule (−3) × (−4) », « Calcule F = 2x² − 3 pour x = −2 »), ou la raison de ne pas le vérifier. */
export function extractComputation(prompt: string): Extracted {
  const p = prompt.replace(/\s+/g, ' ').trim();
  const sentences = p.split(/(?<=[.?!])\s+(?=[A-ZÉÈÀÇ(])/);
  const first = sentences[0];
  const m = VERB.exec(first);
  if (!m) return { reason: 'pas un calcul' };
  if (/arrondi|\benviron\b|approch|à l[’'] ?unité près|au dixième|au centième|calculatrice/i.test(p)) return { reason: 'valeur arrondie demandée' };
  for (const s of sentences.slice(1)) if (!BENIGN.test(s)) return { reason: 'énoncé avec un contexte' };
  let rest = first.slice(m[0].length).replace(/^(?:la valeur de|l[’']expression|le nombre|le produit|la somme|le quotient|la différence)\s+/i, '').replace(/^:\s*/, '');
  rest = rest.replace(/[.?!;:]\s*$/, '').trim();
  // forme demandée dans la même phrase : « Calcule 3/4 + 1/2 et donne le résultat sous forme irréductible »
  rest = rest.replace(/\s*(?:,|\bet)\s+(?:donne|écris|ecris|simplifie|présente|mets).*$/i, '');
  rest = rest.replace(/\s+(?:sous forme|en fraction|en écriture).*$/i, '');
  const vars: Record<string, Rat> = {};
  const forx = /^(.*?),?\s+(?:pour|avec|lorsque|quand|si)\s+([a-z])\s*=\s*(.+)$/i.exec(rest);
  if (forx) {
    try { vars[forx[2]] = evaluate(forx[3]); } catch { return { reason: 'valeur de la lettre illisible' }; }
    rest = forx[1];
  }
  rest = rest.replace(/^[A-Z]\s*(?:\([a-z]\))?\s*=\s*/, '');   // « A = … », « f(x) = … »
  if (!/\d/.test(rest)) return { reason: 'pas de nombre' };
  const flat = normalizeExpr(rest).replace(/^-\s*/, '');
  if (!/[-+*/:^√]|\\frac/.test(flat)) return { reason: 'pas d’opération' };
  if (!Object.keys(vars).length && /[a-z]/i.test(flat.replace(/\\[dt]?frac/g, '').replace(/ [xX] /g, ' * '))) return { reason: 'calcul littéral' };
  return { expr: rest, vars, irreducible: /irréductible|irreductible/i.test(p), decimalForm: /forme décimale|écriture décimale|nombre décimal/i.test(p) };
}

// ───────── Vérification d'une question ─────────
export type QuestionLike = { id: string; type: string; prompt: string; options?: string[]; answer?: unknown; tolerance?: number };
export type MathVerdict =
  | { status: 'ok'; computed: string; expr: string }
  | { status: 'faux'; computed: string; expr: string; problems: string[] }
  | { status: 'nv'; reason: string }        // non vérifiable par la machine
  | { status: 'so' };                       // pas une question de calcul (question ouverte, rédaction…)

export function verifyQuestion(q: QuestionLike): MathVerdict {
  if (!['numeric', 'short', 'qcm'].includes(q.type)) return { status: 'so' };
  const ex = extractComputation(q.prompt);
  if ('reason' in ex) return ex.reason === 'pas un calcul' ? { status: 'so' } : { status: 'nv', reason: ex.reason };
  let value: Rat;
  try { value = evaluate(ex.expr, ex.vars); }
  catch (e) {
    if (e instanceof MathError && e.message === 'division par zéro') return { status: 'faux', computed: '—', expr: ex.expr, problems: ['le calcul demandé divise par zéro'] };
    return { status: 'nv', reason: `expression non lue (${(e as Error).message})` };
  }
  const computed = show(value);
  const problems: string[] = [];
  if (q.type === 'numeric') {
    if (typeof q.answer !== 'number') return { status: 'nv', reason: 'réponse attendue absente' };
    const tol = q.tolerance ?? 0;
    const diff = Math.abs(toNumber(value) - q.answer);
    if (tol > 0 ? diff > tol + 1e-9 : !eq(fromNumber(q.answer), value)) {
      problems.push(`réponse attendue ${show(fromNumber(q.answer))}, la machine trouve ${computed}${tol ? ` (tolérance ${tol})` : ''}`);
    }
  } else if (q.type === 'short') {
    const list = Array.isArray(q.answer) ? q.answer.map(String) : [];
    let read = 0;
    for (const a of list) {
      const v = parseAnswer(a);
      if (!v) continue;   // réponse acceptée écrite en mots : non vérifiable, pas une erreur
      read++;
      if (!eq(v, value)) problems.push(`réponse acceptée « ${a} » = ${show(v)}, la machine trouve ${computed}`);
      else if (ex.irreducible && !isIrreducibleForm(a)) problems.push(`réponse acceptée « ${a} » : pas sous forme irréductible (attendu ${value.d === 1n ? computed : `${value.n}/${value.d}`})`);
    }
    if (!read) return { status: 'nv', reason: 'réponses acceptées écrites autrement qu’en nombres' };
  } else {
    const opts = q.options ?? [];
    const vals = opts.map(o => parseAnswer(o.replace(/\$/g, '')));
    if (vals.some(v => !v)) return { status: 'nv', reason: 'options non numériques' };
    const right = vals.map((v, k) => (eq(v!, value) ? k : -1)).filter(k => k >= 0);
    const ans = (Array.isArray(q.answer) ? q.answer : [q.answer]).map(Number);
    if (!right.length) problems.push(`aucune option ne vaut ${computed}`);
    else if (right.length > 1) problems.push(`plusieurs options valent ${computed} (options ${right.map(k => k + 1).join(', ')})`);
    else if (ans.length !== 1 || ans[0] !== right[0]) problems.push(`l’option désignée (${ans.map(k => k + 1).join(', ')}) n’est pas la bonne : ${computed} est l’option ${right[0] + 1}`);
  }
  return problems.length ? { status: 'faux', computed, expr: ex.expr, problems } : { status: 'ok', computed, expr: ex.expr };
}
