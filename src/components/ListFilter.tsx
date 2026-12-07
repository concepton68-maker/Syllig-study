'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Recherche rapide + filtres multicritères par cases à cocher (standard des listes du Contenu, 06/12/2026, RM-AFF-018).
// Les lignes sont rendues par le serveur : chacune porte data-course-item, data-text (mots cherchés) et, pour chaque critère,
// data-f-<clé> = valeurs séparées par « | ». Dans un critère, les cases cochées s'additionnent (OU) ; les critères se combinent (ET).
// Les groupes data-course-group se masquent s'ils sont vides. Une ligne masquée est décochée (les actions groupées ne portent que
// sur ce qu'on voit). Le filtre est gardé dans l'adresse (?q=… &f_<clé>=a,b).

export type Facet = { key: string; label: string; options: { id: string; label?: string }[] };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function ListFilter({ listId, facets, placeholder = 'Chercher', noun = 'lignes', q0 = '', sel0 = {}, noText = false }: {
  listId: string; facets: Facet[]; placeholder?: string; noun?: string; q0?: string; sel0?: Record<string, string>;
  noText?: boolean;   // la recherche par mots est faite ailleurs (ex. Contenu › Cours : tout le niveau, par le serveur) ; ?q= n'est pas touché
}) {
  const shown = facets.filter(f => f.options.length > 1);
  const [q, setQ] = useState(q0);
  const [sel, setSel] = useState<Record<string, string[]>>(() => Object.fromEntries(shown.map(f => {
    const ids = new Set(f.options.map(o => o.id));
    return [f.key, (sel0[f.key] ?? '').split(',').filter(v => ids.has(v))];
  })));
  const [n, setN] = useState<number | null>(null);
  const [counts, setCounts] = useState<Record<string, Record<string, number>>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const first = useRef(true);
  const box = useRef<HTMLDivElement>(null);

  useIso(() => {
    const root = document.getElementById(listId);
    if (!root) return;
    const words = norm(q.trim()).split(/\s+/).filter(Boolean);
    const items = [...root.querySelectorAll<HTMLElement>('[data-course-item]')];
    const vals = (el: HTMLElement, k: string) => (el.getAttribute(`data-f-${k}`) ?? '').split('|');
    const pass = (el: HTMLElement, skip?: string) => words.every(w => norm(el.dataset.text ?? '').includes(w))
      && shown.every(f => f.key === skip || !sel[f.key]?.length || vals(el, f.key).some(v => sel[f.key].includes(v)));
    let total = 0;
    for (const el of items) {
      const ok = pass(el);
      el.hidden = !ok;
      if (ok) total++;
      else el.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked').forEach(b => { b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); });
    }
    // nombre de lignes par case, compte tenu des autres critères (ce qu'on obtiendrait en la cochant)
    const c: Record<string, Record<string, number>> = {};
    for (const f of shown) {
      c[f.key] = {};
      for (const el of items) if (pass(el, f.key)) for (const v of vals(el, f.key)) c[f.key][v] = (c[f.key][v] ?? 0) + 1;
    }
    setCounts(c);
    root.querySelectorAll<HTMLElement>('[data-course-group]').forEach(g => {
      const visible = g.querySelectorAll('[data-course-item]:not([hidden])').length;
      g.hidden = visible === 0;
      const gc = g.querySelector<HTMLElement>('[data-group-count]');
      if (gc) gc.textContent = String(visible);
    });
    setN(total);
    if (first.current) { first.current = false; return; }
    const u = new URL(window.location.href);
    if (!noText) { if (q.trim()) u.searchParams.set('q', q.trim()); else u.searchParams.delete('q'); }
    for (const f of shown) { const v = sel[f.key] ?? []; if (v.length) u.searchParams.set(`f_${f.key}`, v.join(',')); else u.searchParams.delete(`f_${f.key}`); }
    window.history.replaceState(window.history.state, '', u);
  }, [q, sel, listId]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(null); };
    const off = () => setOpen(null);
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close); window.addEventListener('resize', off);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); window.removeEventListener('resize', off); };
  }, [open]);

  const toggle = (k: string, v: string) => setSel(s => ({ ...s, [k]: s[k]?.includes(v) ? s[k].filter(x => x !== v) : [...(s[k] ?? []), v] }));
  const active = !!q.trim() || shown.some(f => sel[f.key]?.length);
  const pill = (on: boolean) => `h-8 rounded-full border px-3 text-[13px] font-semibold inline-flex items-center gap-1.5 max-w-[70vw] ${on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-white text-ink'}`;
  const chosen = shown.flatMap(f => (sel[f.key] ?? []).map(v => ({ f, v, label: f.options.find(o => o.id === v)?.label ?? v })));

  return (
    <div className="flex flex-col gap-2" data-list-filter ref={box}>
      <div className="flex flex-wrap items-center gap-2">
        {!noText && <label className="relative block flex-[1_1_220px] min-w-0">
          <span className="sr-only">{placeholder}</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="absolute left-3 top-[9px] text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} enterKeyHint="search"
            className="field !min-h-9 !py-1 !pl-[38px] text-sm" data-filter-search />
        </label>}
        {shown.map(f => {
          const k = sel[f.key]?.length ?? 0;
          return (
            <div key={f.key} className="relative">
              <button type="button" className={pill(k > 0)} aria-expanded={open === f.key} onClick={e => {
                // panneau posé au-dessus de la page (jamais rogné par la carte), sous le bouton, gardé dans l'écran
                const r = e.currentTarget.getBoundingClientRect(), w = Math.min(300, window.innerWidth * 0.85);
                setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) });
                setOpen(o => o === f.key ? null : f.key);
              }} data-facet={f.key}>
                <span className="truncate">{f.label}{k ? ` · ${k}` : ''}</span>
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M6 9l6 6 6-6" /></svg>
              </button>
              {open === f.key && (
                <div role="group" aria-label={f.label} style={pos ? { top: pos.top, left: pos.left, maxHeight: `min(320px, ${Math.max(160, window.innerHeight - pos.top - 12)}px)` } : undefined}
                  className="fixed z-[80] w-[min(300px,85vw)] overflow-y-auto rounded-xl border border-line bg-white shadow-lg p-1.5 flex flex-col" data-facet-panel={f.key}>
                  {f.options.map(o => {
                    const c = counts[f.key]?.[o.id] ?? 0;
                    const on = !!sel[f.key]?.includes(o.id);
                    return (
                      <label key={o.id} className={`flex items-center gap-2.5 min-h-[40px] px-2 rounded-lg text-[13.5px] cursor-pointer hover:bg-surface-2 ${!c && !on ? 'opacity-50' : ''}`}>
                        <input type="checkbox" className="w-[18px] h-[18px] shrink-0 accent-brand" checked={on} onChange={() => toggle(f.key, o.id)} data-facet-option={o.id} />
                        <span className="flex-1 min-w-0 truncate">{o.label ?? o.id}</span>
                        <span className="text-xs muted tabular-nums">{c}</span>
                      </label>
                    );
                  })}
                  {k > 0 && <button type="button" className="self-start h-8 px-2 text-[13px] font-semibold text-brand-dark" onClick={() => setSel(s => ({ ...s, [f.key]: [] }))}>Tout décocher</button>}
                </div>
              )}
            </div>
          );
        })}
        {active && <button type="button" className="h-8 px-2 text-[13px] font-semibold text-brand-dark" onClick={() => { setQ(''); setSel({}); }} data-filter-clear>Effacer</button>}
      </div>
      {chosen.length > 0 && <div className="flex flex-wrap gap-1.5" data-filter-chips>
        {chosen.map(({ f, v, label }) => <button key={`${f.key}:${v}`} type="button" onClick={() => toggle(f.key, v)} className="pill-xs bg-brand-soft text-brand-dark inline-flex items-center gap-1" aria-label={`Retirer ${label}`}>
          {label}<span aria-hidden="true">×</span></button>)}
      </div>}
      {n !== null && <span className="text-xs muted" data-filter-count>{n} {noun}{active ? ' affichés' : ''}</span>}
    </div>
  );
}
