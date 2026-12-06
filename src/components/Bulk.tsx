'use client';
import { useEffect, useRef, useState } from 'react';
import { confirmSubmit, splitQuestion } from './Dialog';

// Actions groupées : chaque ligne d'une liste porte une case <BulkCheck>, reliée par formId au formulaire de la barre <BulkBar>.
// Les cases peuvent être n'importe où dans la page (pas de formulaires imbriqués) ; la barre compte la sélection
// et désactive ses boutons tant que rien n'est coché.

export type BulkAction = {
  label: string;
  action: ((form: FormData) => void | Promise<void>) | string; // action serveur, ou URL (envoi en GET, ex. téléchargement)
  confirm?: string;   // « {n} » est remplacé par le nombre d'éléments sélectionnés
  tone?: 'primary' | 'danger';
  details?: string[];   // une phrase par garantie, listées dans la fenêtre de confirmation
  note?: string;        // précision facultative tapée dans la fenêtre (exemple en texte d'aide), envoyée en « note »
  noteLabel?: string;   // titre de la zone (« {n} » = nombre d'éléments) ; par défaut « Une précision pour Claude (facultatif) »
  noteMax?: number;
};

// seules les lignes visibles comptent (une ligne écartée par un filtre porte [hidden] et n'est jamais cochée par « Tout »)
const boxes = (formId: string) => Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-bulk="${formId}"]`)).filter(x => !x.closest('[hidden]'));

export function BulkCheck({ formId, value, label, name = 'ids' }: { formId: string; value: string | number; label: string; name?: string }) {
  return <input type="checkbox" name={name} value={value} form={formId} data-bulk={formId} aria-label={`Sélectionner ${label}`} className="w-5 h-5 shrink-0 accent-[var(--color-brand)] cursor-pointer" />;
}

export function BulkBar({ formId, actions, hidden, children, noun = 'élément', feminine, compact, allLabel = 'Tout sélectionner' }: {
  formId: string; actions: BulkAction[]; hidden?: Record<string, string>; children?: React.ReactNode; noun?: string; feminine?: boolean;
  compact?: boolean;   // barre d'une ligne, boutons réduits et visibles seulement quand une ligne est cochée (Minimalisme)
  allLabel?: string;
}) {
  const [n, setN] = useState(0);
  const [total, setTotal] = useState(0);
  const noteRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const count = () => { const b = boxes(formId); setTotal(b.length); setN(b.filter(x => x.checked).length); };
    count();
    const onChange = (e: Event) => { if ((e.target as HTMLElement).dataset?.bulk === formId) count(); };
    document.addEventListener('change', onChange);
    const mo = new MutationObserver(count); // lignes filtrées ou rechargées
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    return () => { document.removeEventListener('change', onChange); mo.disconnect(); };
  }, [formId]);
  const all = total > 0 && n === total;
  const toggleAll = () => { const b = boxes(formId); b.forEach(x => { x.checked = !all; }); setN(all ? 0 : b.length); };
  const plural = (k: number) => `${k} ${noun}${k > 1 && !noun.endsWith('s') ? 's' : ''}`;

  return (
    <form id={formId} className={`flex flex-wrap items-center ${compact ? 'gap-x-2 gap-y-1 rounded-lg px-2.5 py-1 text-[13px]' : 'gap-3 rounded-xl px-3 py-2 text-sm'} transition-colors ${n ? 'bg-brand-soft' : 'bg-surface-2'}`}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {actions.some(a => a.note) && <input type="hidden" name="note" ref={noteRef} defaultValue="" />}
      <label className="flex items-center gap-2 font-semibold cursor-pointer">
        <input type="checkbox" checked={all} onChange={toggleAll} disabled={!total} className={`${compact ? 'w-[18px] h-[18px]' : 'w-5 h-5'} accent-[var(--color-brand)]`} />
        {allLabel}
      </label>
      {(!compact || n > 0) && <span className="muted">{n ? `${plural(n)} sélectionné${feminine ? 'e' : ''}${n > 1 ? 's' : ''}` : 'Cochez des lignes pour agir sur plusieurs à la fois'}</span>}
      {children}
      <span className={`flex flex-wrap ${compact ? 'gap-1.5' : 'gap-2'} ml-auto ${compact && !n ? 'hidden' : ''}`}>
        {actions.map(a => (
          <button key={a.label} type="submit" disabled={!n}
            {...(typeof a.action === 'string' ? { formAction: a.action, formMethod: 'get' } : { formAction: a.action })}
            onClick={a.confirm ? e => {
              const q = splitQuestion(a.confirm!.replace('{n}', plural(n)));
              if (noteRef.current) noteRef.current.value = '';
              const message = a.details || a.note ? <div className="flex flex-col gap-2.5" data-bulk-details>
                {q.message && <span>{q.message}</span>}
                {a.details && <ul className="m-0 pl-5 flex flex-col gap-1">{a.details.map(d => <li key={d}>{d}</li>)}</ul>}
                {a.note && <label className="flex flex-col gap-1 text-ink text-sm font-semibold">{(a.noteLabel ?? 'Une précision pour Claude (facultatif)').replace('{n}', plural(n))}
                  <textarea className="field text-sm font-normal min-h-[64px]" maxLength={a.noteMax ?? 500} placeholder={a.note} data-bulk-note
                    onChange={ev => { if (noteRef.current) noteRef.current.value = ev.target.value; }} /></label>}
              </div> : q.message;
              confirmSubmit(e, { title: q.title, message, confirmLabel: a.details ? `Commander (${n})` : `${a.label} (${n})`, tone: a.tone === 'danger' ? 'danger' : 'primary' });
            } : undefined}
            className={`btn ${compact ? 'btn-sm' : ''} ${a.tone === 'primary' ? 'btn-primary' : a.tone === 'danger' ? 'btn-danger' : ''} disabled:opacity-50`}>
            {a.label}{n ? ` (${n})` : ''}
          </button>
        ))}
      </span>
    </form>
  );
}
