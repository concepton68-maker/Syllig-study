'use client';
import { useState } from 'react';

// « Ce que Claude doit revoir » (maquette validée le 06/12/2026, RM-CRS-034) : précision facultative, avec le nombre de caractères.
export function NoteField({ id, label = 'Ce que Claude doit revoir (facultatif)', max = 1500, placeholder }: { id: string; label?: string; max?: number; placeholder?: string }) {
  const [n, setN] = useState(0);
  return (
    <span className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-bold">{label}</label>
      <textarea id={id} name="note" maxLength={max} rows={3} placeholder={placeholder} onChange={e => setN(e.target.value.length)}
        className="field text-sm min-h-[72px]" data-note-field />
      <span className="text-xs muted self-end tabular-nums" aria-live="polite">{n} / {max.toLocaleString('fr-FR')} caractères</span>
    </span>
  );
}
