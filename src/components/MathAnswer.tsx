'use client';
import { useEffect, useRef, useState } from 'react';
import { asciiToPlain, plainToAscii, MATH_MODE_SPACE, SPACE_MARK } from '@/lib/math-text';

// Saisie mathématique (maquette validée le 29/11/2026) : champ MathLive (libre, chargé seulement sur les questions de maths),
// fractions empilées dès qu'on tape « / », puissances avec « ^ », touches pour ce qu'un clavier n'a pas.
// La réponse est enregistrée « au clavier » (31/9, (3×4)/5, √(2), x^2) : la correction automatique et l'affichage la relisent.
type MF = HTMLElement & { value: string; getValue: (f?: string) => string; setValue: (v: string, o?: object) => void; executeCommand: (c: unknown) => boolean; focus: () => void;
  mathVirtualKeyboardPolicy?: string; mathModeSpace?: string; menuItems?: unknown[]; smartFence?: boolean; disabled?: boolean };

const KEYS: { label: string; aria: string; cmd: unknown }[] = [
  { label: '▭⁄▭', aria: 'Fraction', cmd: ['insert', '\\frac{#@}{#?}'] },
  { label: 'x²', aria: 'Puissance', cmd: ['insert', '#@^{#?}'] },
  { label: '√', aria: 'Racine carrée', cmd: ['insert', '\\sqrt{#?}'] },
  { label: '( )', aria: 'Parenthèses', cmd: ['insert', '\\left(#?\\right)'] },
  // le clavier du téléphone n'a pas de flèches : sans elles, on restait coincé dans un dénominateur, un exposant, une racine
  { label: '←', aria: 'Reculer', cmd: 'moveToPreviousChar' },
  { label: '→', aria: 'Avancer (sortir de la fraction, de la puissance…)', cmd: 'moveToNextChar' },
  { label: '×', aria: 'Multiplié par', cmd: ['insert', '\\times'] },
  { label: '÷', aria: 'Divisé par', cmd: ['insert', '\\div'] },
  { label: '−', aria: 'Moins', cmd: ['insert', '-'] },
  { label: 'π', aria: 'Pi', cmd: ['insert', '\\pi'] },
  { label: '≤', aria: 'Inférieur ou égal', cmd: ['insert', '\\le'] },
  { label: '≥', aria: 'Supérieur ou égal', cmd: ['insert', '\\ge'] },
  { label: '°', aria: 'Degré', cmd: ['insert', '\\degree'] },
  { label: '⌫', aria: 'Effacer', cmd: 'deleteBackward' },
];

export { asciiToPlain };

let loaded: Promise<unknown> | null = null;
let asciiToLatex: (a: string) => string = a => a;
const load = () => loaded ??= import('mathlive').then(m => {
  const MFE = (m as unknown as { MathfieldElement: { fontsDirectory: string | null; soundsDirectory: string | null } }).MathfieldElement;
  MFE.fontsDirectory = '/mathlive/fonts'; MFE.soundsDirectory = null;
  asciiToLatex = (m as unknown as { convertAsciiMathToLatex: (a: string) => string }).convertAsciiMathToLatex;
});

export function MathAnswer({ id, value, onChange, disabled, label }: { id: string; value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  const ref = useRef<MF | null>(null);
  const [ready, setReady] = useState(false);
  // curseur pas tout au bout (dans un dénominateur, un exposant…) : la touche « → » est mise en avant pour en sortir
  const [inside, setInside] = useState(false);
  const last = useRef(value);
  useEffect(() => { let off = false; load().then(() => { if (!off) setReady(true); }); return () => { off = true; }; }, []);
  useEffect(() => {
    const mf = ref.current;
    if (!ready || !mf) return;
    // Téléphone (validé le 30/11/2026) : le clavier du téléphone et notre barre de touches, jamais le grand clavier virtuel
    // de MathLive (il cachait la moitié de l'écran et n'avait pas d'espace). MathLive met `inputmode=none` sur son champ
    // caché : on le remet à `text` pour que le clavier du téléphone s'ouvre. La barre d'espace insère une espace.
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.mathModeSpace = MATH_MODE_SPACE;
    mf.menuItems = [];
    mf.smartFence = true;
    const nativeKeyboard = () => mf.shadowRoot?.querySelector('[part=keyboard-sink]')?.setAttribute('inputmode', 'text');
    nativeKeyboard();
    // réponse rechargée : les espaces tapées restent des espaces
    if (value) mf.setValue(asciiToLatex(plainToAscii(value)).split(SPACE_MARK).join(MATH_MODE_SPACE));
    const m = mf as MF & { position: number; lastOffset: number };
    const onSel = () => setInside(m.position < m.lastOffset);
    const onInput = () => { const v = asciiToPlain(mf.getValue('ascii-math')); last.current = v; onChange(v); onSel(); };
    mf.addEventListener('input', onInput);
    mf.addEventListener('focusin', nativeKeyboard);
    mf.addEventListener('selection-change', onSel);
    return () => { mf.removeEventListener('input', onInput); mf.removeEventListener('focusin', nativeKeyboard); mf.removeEventListener('selection-change', onSel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return (
    <div className="flex flex-col gap-2" data-math-answer={id}>
      {ready ? (
        <math-field ref={ref as never} aria-label={label} data-math-field={id}
          class={`field !min-h-[60px] !text-[22px] ${disabled ? 'opacity-60 pointer-events-none' : ''}`} style={{ display: 'block' }} />
      ) : <input className="field" value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-label={label} />}
      {ready && !disabled && (
        <div className="flex flex-wrap gap-1.5 math-keys" role="toolbar" aria-label="Touches mathématiques">
          {KEYS.map(k => <button key={k.aria} type="button" className={`btn btn-sm min-w-11 text-base ${k.cmd === 'moveToNextChar' && inside ? 'btn-primary' : ''}`} aria-label={k.aria} data-math-key={k.aria}
            onMouseDown={e => e.preventDefault()} onClick={() => { ref.current?.executeCommand(k.cmd); ref.current?.focus(); }}>{k.label}</button>)}
        </div>
      )}
      {ready && !disabled && <span className="text-xs muted math-hint">Astuce : « / » fait une fraction, « ^ » une puissance. « → » pour en sortir.</span>}
    </div>
  );
}

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX { interface IntrinsicElements { 'math-field': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { class?: string } } }
}
