// Écriture mathématique dans les textes (maquette validée le 29/11/2026).
// Les contenus écrivent les maths « au clavier » : 36/9, (3 × 4)/(5 × 4), √(25/4), 10^-3, x². On les affiche comme en maths
// (fractions empilées, puissances) avec KaTeX, sans rien changer aux données. Une formule LaTeX explicite s'écrit entre $…$.
// Règles prudentes : une fraction n'est reconnue que collée à ses deux opérandes (« 36/9 », pas « 36 / 9 »), jamais dans une date
// (24/11/2026) ni entre deux mots (km/h, et/ou).

export type MathSeg = { t: 'text'; v: string } | { t: 'math'; latex: string; src: string };

const NUM = String.raw`[−-]?\d+(?:[.,]\d+)?`;
// opérande : groupe entre parenthèses (équilibré, sans retour à la ligne), racine, nombre éventuellement suivi d'une lettre, lettre seule
const closeParen = (s: string, i: number) => { let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === '\n') return -1; if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) return j; } return -1; };
const openParen = (s: string, i: number) => { let d = 0; for (let j = i; j >= 0; j--) { if (s[j] === '\n') return -1; if (s[j] === ')') d++; else if (s[j] === '(' && --d === 0) return j; } return -1; };

/** Opérande qui finit juste avant la position `end` (exclue) : renvoie son début, ou -1. */
function leftOperand(s: string, end: number): number {
  let i = end - 1;
  if (i < 0) return -1;
  while (i >= 0 && /[²³]/.test(s[i])) i--;
  if (s[i] === ')') { const o = openParen(s, i); if (o < 0) return -1; let st = o; if (s[st - 1] === '√') st--; else if (/[−-]/.test(s[st - 1] ?? '') && !/[\p{L}\d)]/u.test(s[st - 2] ?? '')) st--; return st; }
  const m = s.slice(Math.max(0, end - 24), end).match(new RegExp(String.raw`√?(?:${NUM}|\d*[a-zA-Z])[²³]*$`, 'u'));
  if (!m) return -1;
  let st = end - m[0].length;
  const word = m[0].replace(/[²³]/g, '');
  if (/^[a-zA-Z]{2,}$/.test(word)) return -1;                       // un mot (km/h)
  // le signe moins n'est gardé que s'il ne suit pas un opérande (4−5/9 : le « − » est une soustraction)
  if (/^[−-]/.test(m[0]) && /[\p{L}\d)²³]/u.test(s[st - 1] ?? '')) st++;
  if (/[\p{L}]/u.test(s[st - 1] ?? '')) return -1;                    // collé à un mot
  if (s[st - 1] === '/' || /\d/.test(s[st - 1] ?? '')) return -1;    // date, ou suite de chiffres
  if (/^[a-zA-Z]$/.test(word) && /\d\s$/.test(s.slice(Math.max(0, st - 2), st))) return -1;   // unité après un nombre (3 m/s)
  return st;
}
/** Opérande qui commence à `start` : renvoie sa fin (exclue), ou -1. */
function rightOperand(s: string, start: number): number {
  let i = start;
  if (s[i] === '√') i++;
  if (s[i] === '(') { const c = closeParen(s, i); if (c < 0) return -1; i = c + 1; }
  else {
    const m = s.slice(i, i + 24).match(new RegExp(String.raw`^(?:${NUM}[a-zA-Z]?|[a-zA-Z](?![a-zA-Z]))`, 'u'));
    if (!m) return -1;
    i += m[0].length;
  }
  while (/[²³]/.test(s[i] ?? '')) i++;
  if (s[i] === '/' || /[\p{L}\d]/u.test(s[i] ?? '')) return -1;      // date (24/11/2026) ou mot collé
  return i;
}

/** Texte « au clavier » → LaTeX (pour une opérande ou une réponse d'élève). */
export function plainToLatex(x: string): string {
  let s = x.trim();
  if (s.startsWith('(') && closeParen(s, 0) === s.length - 1) s = s.slice(1, -1);
  return s
    .replace(/√\(([^()]*)\)/g, (_, a) => `\\sqrt{${a}}`).replace(/√(\d+(?:[.,]\d+)?|[a-zA-Z])/g, (_, a) => `\\sqrt{${a}}`)
    .replace(/×/g, '\\times ').replace(/÷/g, '\\div ').replace(/−/g, '-').replace(/²/g, '^{2}').replace(/³/g, '^{3}')
    .replace(/(\d),(\d)/g, '$1{,}$2').replace(/π/g, '\\pi ');
}

/** Découpe un texte en morceaux de texte et de maths (fractions et puissances au clavier, LaTeX entre $…$). */
export function mathSegments(text: string): MathSeg[] {
  const out: MathSeg[] = [];
  const push = (v: string) => { if (!v) return; const l = out[out.length - 1]; if (l?.t === 'text') l.v += v; else out.push({ t: 'text', v }); };
  // 1) LaTeX explicite
  const parts = text.split(/(\$[^$\n]+\$)/g);
  for (const part of parts) {
    if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) { out.push({ t: 'math', latex: part.slice(1, -1), src: part }); continue; }
    // 2) fractions et puissances écrites au clavier
    let last = 0;
    const re = /\/|\^/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(part))) {
      const k = m.index;
      if (k < last) continue;
      const a = leftOperand(part, k);
      if (a < last || a < 0) continue;
      if (m[0] === '/') {
        const b = rightOperand(part, k + 1);
        if (b < 0) continue;
        if (/^[A-Z]$/.test(part.slice(a, k)) && /^[A-Z]$/.test(part.slice(k + 1, b))) continue;   // génotype (A/O), pas une fraction
        push(part.slice(last, a));
        out.push({ t: 'math', latex: `\\dfrac{${plainToLatex(part.slice(a, k))}}{${plainToLatex(part.slice(k + 1, b))}}`, src: part.slice(a, b) });
        last = b; re.lastIndex = b;
      } else {
        const e = part.slice(k + 1).match(/^(?:\([^()\n]*\)|[−-]?\d+|[a-zA-Z])/);
        if (!e) continue;
        push(part.slice(last, a));
        out.push({ t: 'math', latex: `${plainToLatex(part.slice(a, k))}^{${plainToLatex(e[0])}}`, src: part.slice(a, k + 1 + e[0].length) });
        last = k + 1 + e[0].length; re.lastIndex = last;
      }
    }
    push(part.slice(last));
  }
  return out;
}

export const hasMath = (text: string) => /[/^$]/.test(text);

/** Matières où la réponse se saisit en écriture mathématique (champ maths et touches). */
export const isMathSubject = (subject: string | null | undefined) => /math|physique|scientifique/i.test(subject ?? '');

/** Questions dont la réponse se saisit en maths : numériques, ou courtes dont toutes les réponses attendues sont des écritures
 *  mathématiques (chiffres, lettres isolées, signes), jamais des mots (« positif »). */
export function mathQuestionIds(subject: string | null | undefined, qs: { id: string; type: string; answer?: unknown }[]): string[] {
  if (!isMathSubject(subject)) return [];
  return qs.filter(q => q.type === 'numeric' || (q.type === 'short' && Array.isArray(q.answer) && q.answer.length > 0 &&
    q.answer.every(a => typeof a === 'string' && /[\d√π²³^/]/.test(a) && !/[a-zA-Zéèàùç]{3,}/.test(a)))).map(q => q.id);
}

/** Des choix courts (nombres, fractions, mots brefs) s'affichent côte à côte plutôt qu'en colonne. */
export const shortOptions = (opts: string[] | undefined) => !!opts && opts.length > 1 && opts.every(o => o.replace(/\*\*/g, '').length <= 14);

// Espace tapée dans le champ maths (MathLive `mathModeSpace`, validé le 30/11/2026) : une espace fine U+2009, qui s'affiche
// comme une espace et ressort telle quelle de l'ASCII-math de MathLive. Les espaces ordinaires de cet ASCII-math sont, elles,
// ajoutées par MathLive entre deux lettres (« ab » → « a b », « cm » → « c m ») : elles ne viennent pas de l'élève.
export const TYPED_SPACE = '\u2009';
export const MATH_MODE_SPACE = '\\unicode{"2009}';

/** ASCII-math de MathLive → écriture « au clavier » de la plateforme (« 3 cm », « 31/9 », « √(2) », « x^2 »). */
export function asciiToPlain(a: string) {
  return a.replace(/\(([\w.,]+)\)/g, '$1').replace(/\*/g, '×').replace(/sqrt\(/g, '√(').replace(/sqrt(?=[\w.])/g, '√').replace(/\bpi\b/g, 'π').replace(/<=/g, '≤').replace(/>=/g, '≥')
    .replace(/\^\((\d+)\)/g, '^$1')
    .replace(/[ \t\n]+/g, '')                     // séparateurs ajoutés par MathLive
    .replace(/\u2009+/g, ' ').trim();               // une espace tapée par l'élève = une espace normale
}

/** Écriture « au clavier » → ASCII-math pour recharger une réponse dans le champ. Chaque espace devient la marque `SPACE_MARK`
 *  (entourée d'espaces, que l'analyseur ASCII-math ignore), remplacée ensuite par `MATH_MODE_SPACE` dans le LaTeX obtenu. */
export const SPACE_MARK = '¤';
export function plainToAscii(v: string) {
  return v.replace(/×/g, '*').replace(/√/g, 'sqrt').trim().replace(/\s+/g, ` ${SPACE_MARK} `);
}
