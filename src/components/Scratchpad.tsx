'use client';
import { useEffect, useRef, useState } from 'react';
import { MathText } from './MathText';

// Brouillon d'une question (maquette validée le 29/11/2026) : écrire ou dessiner (souris, doigt, stylet), non noté,
// enregistré au fil de l'eau ; le parent le voit dans « Revoir ensemble » ; jamais envoyé à l'IA.
// Le dessin est gardé en traits (coordonnées sur une surface 600 × 400), pas en image.
export type ScratchData = { text: string; strokes: number[][] };
const W = 600, H = 400;
// touches du brouillon : écrites « au clavier », l'aperçu les affiche comme en maths (36/9 → fraction)
const KEYS: [string, string, string][] = [['▭⁄▭', 'Fraction', '/'], ['x²', 'Au carré', '²'], ['xⁿ', 'Puissance', '^'], ['√', 'Racine', '√('], ['×', 'Multiplié par', ' × '], ['÷', 'Divisé par', ' ÷ '],
  ['−', 'Moins', ' − '], ['( )', 'Parenthèses', '()'], ['π', 'Pi', 'π'], ['≤', 'Inférieur ou égal', ' ≤ '], ['≥', 'Supérieur ou égal', ' ≥ '], ['°', 'Degré', '°']];

export function ScratchView({ s, className = '' }: { s: ScratchData; className?: string }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {s.text.trim() && <p className="m-0 whitespace-pre-wrap text-[15px] text-ink-2"><MathText text={s.text} /></p>}
      {s.strokes.length > 0 && <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[420px] bg-white rounded-lg border border-line" role="img" aria-label="Dessin du brouillon">
        {s.strokes.map((p, i) => <polyline key={i} points={pairs(p)} fill="none" stroke="#374151" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />)}
      </svg>}
    </div>
  );
}
const pairs = (p: number[]) => { const o: string[] = []; for (let i = 0; i + 1 < p.length; i += 2) o.push(`${p[i]},${p[i + 1]}`); return o.join(' '); };

export function Scratchpad({ kind, owner, q, initial }: { kind: 'eval' | 'exercises'; owner: string; q: string; initial?: ScratchData }) {
  const [open, setOpen] = useState(!!initial && (!!initial.text.trim() || initial.strokes.length > 0));
  const [mode, setMode] = useState<'ecrire' | 'dessiner'>(initial?.strokes.length && !initial.text.trim() ? 'dessiner' : 'ecrire');
  const [text, setText] = useState(initial?.text ?? '');
  const [strokes, setStrokes] = useState<number[][]>(initial?.strokes ?? []);
  const [saved, setSaved] = useState<'ok' | 'en_cours' | 'erreur'>('ok');
  const cv = useRef<HTMLCanvasElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const insert = (t: string) => { const el = ta.current; if (!el) return; const a = el.selectionStart, b = el.selectionEnd, v = el.value.slice(0, a) + t + el.value.slice(b);
    setText(v); const c = a + (t === '()' ? 1 : t.length); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(c, c); }); };
  const drawing = useRef<number[] | null>(null);
  const first = useRef(true);

  // enregistrement 1 s après la dernière modification
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaved('en_cours');
    const t = setTimeout(() => {
      fetch('/api/scratch', { method: 'POST', body: JSON.stringify({ kind, owner, q, text, strokes }) })
        .then(r => setSaved(r.ok ? 'ok' : 'erreur')).catch(() => setSaved('erreur'));
    }, 1000);
    return () => clearTimeout(t);
  }, [text, strokes, kind, owner, q]);

  // redessine le canevas à partir des traits
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const g = c.getContext('2d')!; g.clearRect(0, 0, W, H);
    g.lineWidth = 2.5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#374151';
    for (const p of strokes) { g.beginPath(); for (let i = 0; i + 1 < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); g.stroke(); }
  }, [strokes, mode, open]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = pos(e); };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const [x, y] = pos(e); const p = drawing.current;
    if (Math.abs(x - p[p.length - 2]) + Math.abs(y - p[p.length - 1]) < 3) return;
    p.push(x, y);
    const g = e.currentTarget.getContext('2d')!; g.lineWidth = 2.5; g.lineCap = 'round'; g.strokeStyle = '#374151';
    g.beginPath(); g.moveTo(p[p.length - 4], p[p.length - 3]); g.lineTo(x, y); g.stroke();
  };
  const up = () => { const p = drawing.current; drawing.current = null; if (p && p.length >= 4) setStrokes(s => [...s, p].slice(-300)); };

  if (!open) return <button type="button" className="btn btn-sm self-start" onClick={() => setOpen(true)} data-scratch-open={q}>✎ Brouillon</button>;
  return (
    <div className="rounded-xl border border-dashed border-[#F5C26B] bg-[#FFFBEB] p-3 flex flex-col gap-2" data-scratch={q}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <strong>Brouillon</strong><span className="text-xs text-[#7A5B12]">non noté · {saved === 'en_cours' ? 'enregistrement…' : saved === 'erreur' ? 'pas enregistré' : 'enregistré'}</span>
        <span className="flex-1" />
        <button type="button" className={`btn btn-sm ${mode === 'ecrire' ? 'btn-primary' : ''}`} onClick={() => setMode('ecrire')}>Écrire</button>
        <button type="button" className={`btn btn-sm ${mode === 'dessiner' ? 'btn-primary' : ''}`} onClick={() => setMode('dessiner')} data-scratch-draw>Dessiner</button>
        {mode === 'dessiner' && <button type="button" className="btn btn-sm" onClick={() => setStrokes(s => s.slice(0, -1))} disabled={!strokes.length}>Annuler le trait</button>}
        <button type="button" className="btn btn-sm" onClick={() => mode === 'ecrire' ? setText('') : setStrokes([])}>Effacer</button>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(false)} aria-label="Fermer le brouillon">×</button>
      </div>
      {mode === 'ecrire'
        ? <>
            <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Touches mathématiques du brouillon">
              {KEYS.map(([l, a, t]) => <button key={a} type="button" className="btn btn-sm min-w-10 bg-white" aria-label={a} onMouseDown={e => e.preventDefault()} onClick={() => insert(t)}>{l}</button>)}
            </div>
            <textarea ref={ta} className="field min-h-28 bg-white text-[16px]" value={text} onChange={e => setText(e.target.value)} maxLength={5000} placeholder="Tes calculs, tes idées… (36/9 − 5/9 devient une fraction dans l’aperçu)" aria-label={`Brouillon de ${q}`} data-scratch-text />
            {/[/^√]/.test(text) && <div className="rounded-lg bg-white border border-line px-3 py-2 text-[16px] whitespace-pre-wrap leading-[2.6]" data-scratch-preview><span className="text-xs muted block">Aperçu</span><MathText text={text} /></div>}
          </>
        : <canvas ref={cv} width={W} height={H} className="w-full max-w-[600px] aspect-[3/2] bg-white rounded-lg border border-[#F5C26B] touch-none cursor-crosshair"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={`Dessin du brouillon de ${q}`} data-scratch-canvas />}
      <span className="text-xs text-[#7A5B12]">Ton parent peut voir ton brouillon en revoyant la copie avec toi. Il ne compte pas dans la note.</span>
    </div>
  );
}
