// Fractions dans les schémas (SVG affichés en image) : « 1/4 » seul dans une étiquette devient une fraction empilée (barre horizontale),
// et au milieu d'une phrase une fraction typographique (numérateur relevé, barre de fraction ⁄). Le SVG d'origine n'est pas modifié.
const FRAC = /(?<![\d/.,])(−?\d+)\/(\d+)(?![\d/])/g;
const attr = (a: string, n: string) => a.match(new RegExp(`\\b${n}="([^"]*)"`))?.[1];

export function svgMath(svg: string): string {
  return svg.replace(/<text\b([^>]*)>([^<]*)<\/text>/g, (all, attrs: string, content: string) => {
    if (!FRAC.test(content)) return all;
    FRAC.lastIndex = 0;
    const fs = Number((attr(attrs, 'font-size') ?? '16').replace('px', '')) || 16;
    const whole = content.trim().match(/^(−?\d+)\/(\d+)$/);
    const x = Number(attr(attrs, 'x')), y = Number(attr(attrs, 'y'));
    if (whole && Number.isFinite(x) && Number.isFinite(y)) {
      // fraction seule : numérateur, barre, dénominateur, centrés sur le point d'ancrage
      const [, a, b] = whole;
      const anchor = attr(attrs, 'text-anchor') ?? 'start';
      const w = Math.max(a.length, b.length) * fs * 0.62 + fs * 0.3;
      const cx = anchor === 'middle' ? x : anchor === 'end' ? x - w / 2 : x + w / 2;
      const mid = y - fs * 0.32;
      const color = attr(attrs, 'fill') ?? '#111827';
      const base = attrs.replace(/\s(x|y|text-anchor|dominant-baseline)="[^"]*"/g, '');
      const r = (n: number) => Math.round(n * 10) / 10;
      return `<text${base} x="${r(cx)}" y="${r(mid - fs * 0.22)}" text-anchor="middle">${a}</text>`
        + `<line x1="${r(cx - w / 2)}" y1="${r(mid)}" x2="${r(cx + w / 2)}" y2="${r(mid)}" stroke="${color}" stroke-width="${r(Math.max(1.2, fs / 14))}"/>`
        + `<text${base} x="${r(cx)}" y="${r(mid + fs * 0.92)}" text-anchor="middle">${b}</text>`;
    }
    // dans une phrase : fraction typographique
    const k = (n: number) => Math.round(n * 10) / 10;
    const inner = content.replace(FRAC, (_m, a: string, b: string) =>
      `<tspan font-size="${k(fs * 0.8)}" dy="${k(-fs * 0.34)}">${a}</tspan><tspan dy="${k(fs * 0.34)}">⁄</tspan><tspan font-size="${k(fs * 0.8)}">${b}</tspan>`);
    return `<text${attrs}>${inner}</text>`;
  });
}
