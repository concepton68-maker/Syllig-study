import Link from 'next/link';

// Onglets d'une page (un lien par onglet, `?onglet=…`) : règle « Onglets plutôt que défilement »
export function Tabs({ tabs, current, href, label = 'Parties' }: { tabs: { id: string; label: React.ReactNode }[]; current: string; href: (id: string) => string; label?: string }) {
  return (
    <nav aria-label={label} className="flex gap-1 border-b border-line overflow-x-auto" data-tabs>
      {tabs.map(t => <Link key={t.id} href={href(t.id)} aria-current={t.id === current ? 'page' : undefined} data-tab={t.id}
        className={`shrink-0 px-2.5 sm:px-3 py-2 text-sm font-semibold no-underline border-b-[3px] -mb-px whitespace-nowrap ${t.id === current ? 'border-brand text-brand-dark' : 'border-transparent text-ink-2'}`}>{t.label}</Link>)}
    </nav>
  );
}
