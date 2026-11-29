'use client';
import { useEffect, useRef, useState } from 'react';

// Case d'une famille : coche ou décoche d'un coup tous ses comptes (cases <BulkCheck> de la barre groupée)
export function FamilyCheck({ formId, ids, label }: { formId: string; ids: string[]; label: string }) {
  const [state, setState] = useState<'none' | 'some' | 'all'>('none');
  const ref = useRef<HTMLInputElement>(null);
  const boxes = () => ids.map(id => document.querySelector<HTMLInputElement>(`input[data-bulk="${formId}"][value="${id}"]`)).filter((x): x is HTMLInputElement => !!x);
  useEffect(() => {
    const sync = () => { const b = boxes(); const n = b.filter(x => x.checked).length; setState(!b.length || !n ? 'none' : n === b.length ? 'all' : 'some'); };
    sync();
    const on = (e: Event) => { if ((e.target as HTMLElement).dataset?.bulk === formId) sync(); };
    document.addEventListener('change', on);
    return () => document.removeEventListener('change', on);
  }, [formId, ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some'; }, [state]);
  if (!ids.length) return <span className="w-5 shrink-0" />;
  const toggle = () => {
    const on = state !== 'all';
    for (const b of boxes()) if (b.checked !== on) { b.checked = on; b.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  return <input ref={ref} type="checkbox" checked={state === 'all'} onChange={toggle} aria-label={`Sélectionner la famille ${label}`}
    className="w-5 h-5 shrink-0 accent-[var(--color-brand)] cursor-pointer" />;
}
