'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Recherche et filtres d'une liste de cours (élève et parent, maquette validée le 06/12/2026).
// Les lignes sont rendues par le serveur : chacune porte data-course-item, data-text (titre, chapitre, matière, code),
// data-subject et data-states (états séparés par des espaces) ; les groupes data-course-group se masquent s'ils sont vides.
// Une ligne masquée est décochée (les actions groupées ne portent que sur ce qu'on voit).

export type FilterState = { id: string; label: string };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function CourseFilter({ listId, subjects, states, q0 = '', subject0 = '', state0 = '', noun = 'cours' }: {
  listId: string; subjects: string[]; states: FilterState[]; q0?: string; subject0?: string; state0?: string; noun?: string;
}) {
  const [q, setQ] = useState(q0);
  const [subject, setSubject] = useState(subjects.includes(subject0) ? subject0 : '');
  const [state, setState] = useState(states.some(s => s.id === state0) ? state0 : '');
  const [n, setN] = useState<number | null>(null);
  const first = useRef(true);

  useIso(() => {
    const root = document.getElementById(listId);
    if (!root) return;
    const words = norm(q.trim()).split(/\s+/).filter(Boolean);
    let shown = 0;
    root.querySelectorAll<HTMLElement>('[data-course-item]').forEach(el => {
      const text = norm(el.dataset.text ?? '');
      const ok = words.every(w => text.includes(w))
        && (!subject || el.dataset.subject === subject)
        && (!state || (el.dataset.states ?? '').split(' ').includes(state));
      el.hidden = !ok;
      if (ok) shown++;
      else el.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked').forEach(b => { b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); });
    });
    root.querySelectorAll<HTMLElement>('[data-course-group]').forEach(g => {
      const visible = g.querySelectorAll('[data-course-item]:not([hidden])').length;
      g.hidden = visible === 0;
      const c = g.querySelector<HTMLElement>('[data-group-count]');
      if (c) c.textContent = String(visible);
    });
    // regroupé par matière sans recherche ; une recherche donne une seule liste (les groupes restent, sans en-tête vide)
    setN(shown);
    if (first.current) { first.current = false; return; }
    const u = new URL(window.location.href);
    for (const [k, v] of [['q', q.trim()], ['matiere', subject], ['etat', state]] as const) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
    u.searchParams.delete('onglet');
    window.history.replaceState(window.history.state, '', u);
  }, [q, subject, state, listId]);

  const pill = (on: boolean) => `h-8 rounded-full border px-3 text-[13px] font-semibold max-w-[38vw] sm:max-w-[240px] truncate ${on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-white text-ink'}`;
  const active = !!(q || subject || state);
  const stateLabel = states.find(s => s.id === state)?.label;
  return (
    <div className="flex flex-col gap-2" data-course-filter>
      <label className="relative block">
        <span className="sr-only">Chercher un cours</span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="absolute left-3 top-[11px] text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Titre, chapitre, mot du cours" enterKeyHint="search"
          className="field !min-h-10 !py-1 !pl-[38px]" data-course-search />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Matière" value={subject} onChange={e => setSubject(e.target.value)} className={pill(!!subject)} data-filter-subject>
          <option value="">Matière : toutes</option>
          {subjects.map(s => <option key={s} value={s}>Matière : {s}</option>)}
        </select>
        {states.length > 0 && <select aria-label="État" value={state} onChange={e => setState(e.target.value)} className={pill(!!state)} data-filter-state>
          <option value="">État : tous</option>
          {states.map(s => <option key={s.id} value={s.id}>État : {s.label}</option>)}
        </select>}
        {active && <button type="button" className="h-8 px-2 text-[13px] font-semibold text-brand-dark" onClick={() => { setQ(''); setSubject(''); setState(''); }} data-filter-clear>Effacer</button>}
      </div>
      {n !== null && <span className="text-xs muted" data-filter-count>{n} {noun}{q.trim() ? ` pour « ${q.trim()} »` : ''}{subject ? ` · ${subject}` : ''}{stateLabel ? ` · ${stateLabel.toLowerCase()}` : ''}</span>}
    </div>
  );
}
