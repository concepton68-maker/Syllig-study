'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { LEVEL_COOKIE } from './level-cookie';
const remember = (code: string) => { document.cookie = `${LEVEL_COOKIE}=${encodeURIComponent(code)}; path=/contenu; max-age=31536000; samesite=lax`; };

/** Liste déroulante (Couverture du programme). */
export function LevelSelect({ levels, current, stage, path = '/contenu/tunnel' }: { levels: { code: string; name: string }[]; current: string; stage?: string; path?: string }) {
  const router = useRouter();
  useEffect(() => remember(current), [current]);
  return (
    <select aria-label="Niveau" value={current} data-tunnel-level
      onChange={e => { remember(e.target.value); router.push(`${path}?${new URLSearchParams({ niveau: e.target.value, ...(stage ? { etape: stage } : {}) })}`); }}
      className="h-9 rounded-full border border-soft bg-white px-3 text-sm font-semibold max-w-[60vw]">
      {levels.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
    </select>
  );
}

/** Onglets des niveaux, chacun avec son nombre de cours (Contenu › Cours). */
export function LevelTabs({ levels, current }: { levels: { code: string; name: string; n: number }[]; current: string }) {
  useEffect(() => remember(current), [current]);
  return (
    <nav aria-label="Niveaux" className="flex gap-1.5 overflow-x-auto pane -mx-1 px-1 pb-0.5" data-level-tabs>
      {levels.map(l => {
        const on = l.code === current;
        return (
          <Link key={l.code} href={`/contenu/tunnel?niveau=${encodeURIComponent(l.code)}`} onClick={() => remember(l.code)} aria-current={on ? 'page' : undefined} data-level-tab={l.code}
            className={`no-underline shrink-0 h-9 rounded-full px-3.5 inline-flex items-center gap-2 text-sm font-semibold border ${on ? 'bg-brand text-white border-brand' : 'bg-white text-ink border-line hover:border-brand'}`}>
            {l.name}<span className={`text-xs tabular-nums ${on ? 'opacity-85' : 'muted'}`}>{l.n}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Recherche sur tout le niveau, toutes les étapes (RM-CRS-036) : la liste est recalculée par le serveur à chaque pause de frappe. */
export function LevelSearch({ niveau, q0, stage }: { niveau: string; q0: string; stage: string }) {
  const router = useRouter();
  const [q, setQ] = useState(q0);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const go = (v: string) => {
    clearTimeout(t.current);
    t.current = setTimeout(() => router.replace(`/contenu/tunnel?${new URLSearchParams({ niveau, etape: stage, ...(v.trim() ? { q: v.trim() } : {}) })}`, { scroll: false }), 350);
  };
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <label className="relative block w-full min-w-0">
      <span className="sr-only">Chercher un cours dans tout le niveau</span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="absolute left-3 top-[9px] text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <input type="search" value={q} onChange={e => { setQ(e.target.value); go(e.target.value); }} placeholder="Chercher un cours : tout le niveau, toutes les étapes" enterKeyHint="search"
        className="field !min-h-9 !py-1 !pl-[38px] text-sm w-full" data-level-search />
    </label>
  );
}
