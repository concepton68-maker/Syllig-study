import Link from 'next/link';

// Rubrique Contenu › Cours : trois vues d'une même rubrique, toujours accessibles en haut de page (06/12/2026).
// Avancement = le tunnel (où en est chaque cours) ; Couverture = attendus du programme officiel ; Qualité = preuves de chaque cours.
const VIEWS = [
  { id: 'avancement', label: 'Avancement', path: '/contenu/tunnel', keep: true },
  { id: 'couverture', label: 'Couverture du programme', path: '/contenu/qualite/couverture', keep: true },
  { id: 'qualite', label: 'Qualité', path: '/contenu/qualite', keep: false },
] as const;
export type CoursView = typeof VIEWS[number]['id'];

export function CoursNav({ current, niveau }: { current: CoursView; niveau?: string }) {
  return (
    <nav aria-label="Cours" className="inline-flex self-start max-w-full h-9 rounded-full border border-line bg-white overflow-x-auto text-[13px] font-semibold" data-cours-nav>
      {VIEWS.map(v => {
        const on = v.id === current;
        const href = v.keep && niveau ? `${v.path}?niveau=${encodeURIComponent(niveau)}` : v.path;
        return <Link key={v.id} href={href} aria-current={on ? 'page' : undefined} data-cours-view={v.id}
          className={`shrink-0 px-3.5 inline-flex items-center no-underline whitespace-nowrap ${on ? 'bg-brand text-white' : 'text-ink hover:bg-surface-2'}`}>{v.label}</Link>;
      })}
    </nav>
  );
}
