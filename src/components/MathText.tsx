// Texte avec écriture mathématique (fractions empilées, puissances, LaTeX entre $…$), rendu par KaTeX (libre, sans service extérieur).
import katex from 'katex';
import { Fragment } from 'react';
import { mathSegments, hasMath } from '@/lib/math-text';

export function texHtml(latex: string, display = false) {
  return katex.renderToString(latex, { throwOnError: false, displayMode: display, output: 'html', strict: 'ignore' });
}
export function MathText({ text }: { text: string }) {
  if (!hasMath(text)) return <>{text}</>;
  return <>{mathSegments(text).map((s, i) => s.t === 'text' ? <Fragment key={i}>{s.v}</Fragment>
    : <span key={i} className="math" data-math data-src={s.src} role="img" aria-label={s.src} dangerouslySetInnerHTML={{ __html: texHtml(s.latex) }} />)}</>;
}
