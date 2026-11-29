'use client';
import { useEffect, useRef, useState } from 'react';

// Saisie mathématique (maquette validée le 29/11/2026) : champ MathLive (libre, chargé seulement sur les questions de maths),
// fractions empilées dès qu'on tape « / », puissances avec « ^ », touches pour ce qu'un clavier n'a pas.
// La réponse est enregistrée « au clavier » (31/9, (3×4)/5, √(2), x^2) : la correction automatique et l'affichage la relisent.
type MF = HTMLElement & { value: string; getValue: (f?: string) => string; setValue: (v: string, o?: object) => void; executeCommand: (c: unknown) => boolean; focus: () => void;
  mathVirtualKeyboardPolicy?: string; smartFence?: boolean; disabled?: boolean };

const KEYS: { label: string; aria: string; cmd: unknown }[] = [
  { label: '▭⁄▭', aria: 'Fraction', cmd: ['insert', '\\frac{#@}{#?}'] },
  { label: 'x²', aria: 'Puissance', cmd: ['insert', '#@^{#?}'] },
  { label: '√', aria: 'Racine carrée', cmd: ['insert', '\\sqrt{#?}'] },
  { label: '×', aria: 'Multiplié par', cmd: ['insert', '\\times'] },
  { label: '÷', aria: 'Divisé par', cmd: ['insert', '\\div'] },
  { label: '−', aria: 'Moins', cmd: ['insert', '-'] },
  { label: '( )', aria: 'Parenthèses', cmd: ['insert', '\\left(#?\\right)'] },
  { label: 'π', aria: 'Pi', cmd: ['insert', '\\pi'] },
  { label: '≤', aria: 'Inférieur ou égal', cmd: ['insert', '\\le'] },
  { label: '≥', aria: 'Supérieur ou égal', cmd: ['insert', '\\ge'] },
  { label: '°', aria: 'Degré', cmd: ['insert', '\\degree'] },
  { label: '⌫', aria: 'Effacer', cmd: 'deleteBackward' },
];

/** ASCII-math de MathLive → écriture « au clavier » de la plateforme. */
export function asciiToPlain(a: string) {
  return a.replace(/\(([\w.,]+)\)/g, '$1').replace(/\*/g, '×').replace(/sqrt\(/g, '√(').replace(/\bpi\b/g, 'π').replace(/<=/g, '≤').replace(/>=/g, '≥')
    .replace(/\^\((\d+)\)/g, '^$1').replace(/\s+/g, ' ').trim();
}

let loaded: Promise<unknown> | null = null;
const load = () => loaded ??= import('mathlive').then(m => {
  const MFE = (m as unknown as { MathfieldElement: { fontsDirectory: string | null; soundsDirectory: string | null } }).MathfieldElement;
  MFE.fontsDirectory = '/mathlive/fonts'; MFE.soundsDirectory = null;
});

export function MathAnswer({ id, value, onChange, disabled, label }: { id: string; value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  const ref = useRef<MF | null>(null);
  const [ready, setReady] = useState(false);
  const last = useRef(value);
  useEffect(() => { let off = false; load().then(() => { if (!off) setReady(true); }); return () => { off = true; }; }, []);
  useEffect(() => {
    const mf = ref.current;
    if (!ready || !mf) return;
    mf.mathVirtualKeyboardPolicy = 'auto';
    mf.smartFence = true;
    if (value) mf.setValue(value.replace(/×/g, '*').replace(/√\(/g, 'sqrt('), { format: 'ascii-math' });
    const onInput = () => { const v = asciiToPlain(mf.getValue('ascii-math')); last.current = v; onChange(v); };
    mf.addEventListener('input', onInput);
    return () => mf.removeEventListener('input', onInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return (
    <div className="flex flex-col gap-2" data-math-answer={id}>
      {ready ? (
        <math-field ref={ref as never} aria-label={label} data-math-field={id}
          class={`field !min-h-[60px] !text-[22px] ${disabled ? 'opacity-60 pointer-events-none' : ''}`} style={{ display: 'block' }} />
      ) : <input className="field" value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-label={label} />}
      {ready && !disabled && (
        <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Touches mathématiques">
          {KEYS.map(k => <button key={k.aria} type="button" className="btn btn-sm min-w-11 text-base" aria-label={k.aria} data-math-key={k.aria}
            onMouseDown={e => e.preventDefault()} onClick={() => { ref.current?.executeCommand(k.cmd); ref.current?.focus(); }}>{k.label}</button>)}
        </div>
      )}
      {ready && !disabled && <span className="text-xs muted">Au clavier aussi : « / » fait une fraction, « ^ » une puissance.</span>}
    </div>
  );
}

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX { interface IntrinsicElements { 'math-field': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { class?: string } } }
}
