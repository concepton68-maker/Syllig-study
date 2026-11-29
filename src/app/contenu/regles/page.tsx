import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { Tabs } from '@/components/Tabs';
import { PaneScreen } from '@/components/Layout';
import { FILTRES, keep, loadRules, matches, type Filtre, type Rule } from '@/lib/rules';
import { FondementPill, CouverturePill, TestPill } from './Pills';

export const metadata = { title: 'Règles' };
export const dynamic = 'force-dynamic';

// Référentiel des règles métier (maquette validée : « 4 · Administrateur › Règles ») : un onglet par domaine, une ligne par règle,
// la ligne entière mène à la fiche. Consultation seule : pas d'action groupée.
export default async function Rules({ searchParams }: { searchParams: Promise<{ onglet?: string; q?: string; filtre?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  const ref = loadRules();
  const q = (sp.q ?? '').trim().slice(0, 100);
  const filtre: Filtre = FILTRES.some(f => f.id === sp.filtre) ? sp.filtre as Filtre : 'toutes';
  const shown = (rs: Rule[]) => rs.filter(r => matches(r, q) && keep(r, filtre));
  // avec une recherche, on ouvre le premier domaine qui a un résultat (sauf onglet choisi)
  const tab = ref.domains.find(d => d.code === sp.onglet)?.code
    ?? (q ? ref.domains.find(d => shown(d.rules).length)?.code : undefined) ?? ref.domains[0]?.code ?? '';
  const dom = ref.domains.find(d => d.code === tab);
  const rows = dom ? shown(dom.rules) : [];
  const total = ref.domains.reduce((n, d) => n + shown(d.rules).length, 0);
  const href = (p: { onglet?: string; filtre?: Filtre }) => `/contenu/regles?${new URLSearchParams({
    onglet: p.onglet ?? tab, ...(q ? { q } : {}), ...((p.filtre ?? filtre) !== 'toutes' ? { filtre: p.filtre ?? filtre } : {}) })}`;
  return (
    <PaneScreen top={<div className="flex flex-col gap-2" data-regles>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="m-0 text-[22px] font-bold">Règles</h1>
          <span className="row-count" data-rules-count data-tip={q || filtre !== 'toutes' ? `${total} sur ${ref.rules.length} règles` : 'Règles métier de l’application, vérifiées dans le code'}>
            {q || filtre !== 'toutes' ? `${total} / ${ref.rules.length}` : ref.rules.length}</span>
          <span className="flex-1" />
          <form method="get" action="/contenu/regles" className="flex gap-1.5 w-full sm:w-auto" role="search">
            {filtre !== 'toutes' && <input type="hidden" name="filtre" value={filtre} />}
            <input className="field !min-h-9 !py-1 text-sm flex-1 sm:!w-72" type="search" name="q" defaultValue={q}
              placeholder="Numéro, mot, source ou fichier" aria-label="Rechercher une règle" data-rules-search />
            <button className="btn btn-sm" type="submit">Chercher</button>
          </form>
        </div>
        <Tabs label="Domaines" current={tab} href={id => href({ onglet: id })}
          tabs={ref.domains.map(d => ({ id: d.code, label: <>{d.nom} <span className="font-normal muted" data-tab-count>{shown(d.rules).length}</span></> }))} />
        <nav aria-label="Filtrer" className="flex gap-1.5 overflow-x-auto pb-0.5" data-rules-filters>
          {FILTRES.map(f => <Link key={f.id} href={href({ filtre: f.id })} aria-current={f.id === filtre ? 'true' : undefined} data-filter={f.id}
            className={`pill shrink-0 inline-flex items-center no-underline font-semibold ${f.id === filtre ? 'bg-brand text-white' : 'bg-soft text-ink-2'}`}>{f.label}</Link>)}
        </nav>
      </div>}>
      <section className="card !p-0 flex flex-col lg:flex-1 lg:min-h-0 overflow-hidden max-w-[1000px] w-full" aria-label={dom ? `Règles : ${dom.nom}` : 'Règles'}>
        <div className="hidden sm:grid grid-cols-[104px_minmax(0,1fr)_64px_64px_52px] gap-3 px-3 py-1.5 border-b border-line text-[11px] font-bold uppercase tracking-wide muted shrink-0" aria-hidden="true">
          <span>N°</span><span>Règle</span><span data-tip="Fondée sur : loi, science ou choix du propriétaire">Fondée</span><span>Code</span><span>Test</span>
        </div>
        <div className="flex flex-col lg:flex-1 lg:min-h-0 lg:overflow-y-auto pane" data-rules-list>
          {rows.length === 0 && <span className="muted text-sm p-4">{q ? 'Aucune règle ne correspond dans ce domaine.' : 'Aucune règle dans ce domaine.'}</span>}
          {rows.map(r => (
            <Link key={r.id} href={`/contenu/regles/${r.id}`} data-rule={r.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[104px_minmax(0,1fr)_64px_64px_52px] gap-x-3 gap-y-0.5 items-center px-3 py-2 min-h-[44px] border-t border-soft first:border-t-0 no-underline text-ink hover:bg-surface-2/60 text-sm">
              <code className="text-[12.5px] muted sm:text-ink row-start-1 col-start-1 sm:col-auto">{r.id}</code>
              <span className="min-w-0 line-clamp-2 sm:line-clamp-none sm:truncate font-medium row-start-2 col-span-2 sm:row-auto sm:col-auto">{r.titre}</span>
              <span className="row-start-1 col-start-2 flex gap-1 justify-end sm:contents">
                <FondementPill f={r.fondement} />
                <CouverturePill c={r.couverture} gap={!!r.ecart} />
                <TestPill ok={!!r.test} />
              </span>
            </Link>))}
        </div>
      </section>
    </PaneScreen>
  );
}
