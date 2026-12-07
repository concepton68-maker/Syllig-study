'use client';
import { useState } from 'react';

// « Ce que Claude doit revoir » (maquette validée le 06/12/2026, RM-CRS-034) : précision facultative, avec le nombre de caractères.
export function NoteField({ id, label = 'Ce que Claude doit revoir (facultatif)', max = 1500, placeholder, initial = '' }: { id: string; label?: string; max?: number; placeholder?: string;
  initial?: string;   // précision préremplie (ex. avis des élèves, RM-CRS-038), modifiable
}) {
  const [n, setN] = useState(initial.length);
  return (
    <span className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-bold">{label}</label>
      <textarea id={id} name="note" maxLength={max} rows={initial ? 6 : 3} placeholder={placeholder} defaultValue={initial || undefined} onChange={e => setN(e.target.value.length)}
        className="field text-sm min-h-[72px]" data-note-field />
      <span className="text-xs muted self-end tabular-nums" aria-live="polite">{n} / {max.toLocaleString('fr-FR')} caractères</span>
    </span>
  );
}
