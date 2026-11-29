import Link from 'next/link';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { resourceUrl } from '@/lib/oauth';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { CopyUrl } from './CopyUrl';
import { revokeAction, cancelOrdersAction, reorderAction, removeOrdersAction } from './actions';

export const metadata = { title: 'Connecteur Claude' };
export const dynamic = 'force-dynamic';

const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const TOOL: Record<string, string> = { consigne_cours: 'a lu la consigne', lire_cours: 'a lu le cours', deposer_cours: 'a déposé', deposer_partie: 'a déposé une partie', finaliser_cours: 'a finalisé' };

// Connecteur Claude (MCP) : Claude rédige et relit les cours avec l'abonnement du propriétaire ; tout arrive en brouillon « À relire »
const TABS = [{ id: 'commandes', label: 'Commandes' }, { id: 'relier', label: 'Relier Claude' }, { id: 'connexions', label: 'Connexions' }, { id: 'journal', label: 'Journal' }] as const;
const STATE: Record<string, { label: string; cls: string }> = {
  en_attente: { label: 'Commandée', cls: 'bg-soft text-ink-2' }, en_cours: { label: 'En cours', cls: 'bg-brand-soft text-brand-dark' },
  fait: { label: 'Faite', cls: 'bg-[#E7F8EE] text-[#1B5E3A]' }, echec: { label: 'Arrêtée', cls: 'bg-warm-soft text-warm-dark' },
};

export default async function ClaudeConnector({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  const tab = TABS.find(t => t.id === sp.onglet)?.id ?? 'commandes';
  const jobs = await sql<{ id: string; kind: string; status: string; progress: string | null; error: string | null; result: Record<string, unknown> | null; created_at: Date; started_at: Date | null; finished_at: Date | null; course_id: number | null; title: string | null; code: string | null }[]>`
    select j.id::text, j.kind, j.status, j.progress, j.error, j.result, j.created_at, j.started_at, j.finished_at, x.course_id, c.title, c.code
    from jobs j cross join lateral (select coalesce((j.payload->>'courseId')::int, (select r.course_id from course_reviews r where r.id::text = j.payload->>'reviewId')) as course_id) x
    left join courses c on c.id = x.course_id
    where j.kind in ('cours', 'relecture', 'cours_corrige') and (j.status in ('en_attente', 'en_cours') or j.created_at > now() - interval '30 days')
    order by case j.status when 'en_cours' then 0 when 'en_attente' then 1 else 2 end, coalesce(j.finished_at, j.created_at) desc limit 200`;
  const count = (st: string) => jobs.filter(j => j.status === st).length;
  const conns = await sql<{ client_id: string; client_name: string; user: string; last: Date | null; created: Date }[]>`
    select t.client_id, c.client_name, u.login as user, max(t.last_used_at) as last, min(t.created_at) as created
    from oauth_tokens t join oauth_clients c on c.client_id = t.client_id join users u on u.id = t.user_id
    where t.revoked_at is null and t.expires_at > now() group by t.client_id, c.client_name, u.login order by created desc`;
  const logs = await sql<{ id: number; tool: string; ok: boolean; detail: string; at: Date; course_id: number | null; title: string | null }[]>`
    select l.id, l.tool, l.ok, l.detail, l.at, l.course_id, c.title from mcp_log l left join courses c on c.id = l.course_id order by l.at desc limit 30`;
  return (
    <Screen top={<>
      <PageTitle kicker="Contenu" title="Connecteur Claude" sub="Claude rédige et relit les cours avec ton abonnement Claude, sans clé API. Tout arrive en brouillon « À relire »." />
      <nav aria-label="Parties" className="flex gap-1 border-b border-line overflow-x-auto" data-claude-tabs>
        {TABS.map(t => <Link key={t.id} href={`/contenu/claude?onglet=${t.id}`} aria-current={t.id === tab ? 'page' : undefined} data-tab={t.id}
          className={`shrink-0 px-3.5 py-2.5 text-sm font-semibold no-underline border-b-[3px] -mb-px ${t.id === tab ? 'border-brand text-brand-dark' : 'border-transparent text-ink-2'}`}>{t.label}{t.id === 'commandes' && count('en_attente') + count('en_cours') ? ` (${count('en_attente') + count('en_cours')})` : ''}</Link>)}
      </nav>
    </>}>
      {tab === 'commandes' && <section className="card max-w-[980px] flex flex-col gap-3" data-claude-orders>
        <div className="flex flex-wrap gap-2 text-sm">
          {(['en_attente', 'en_cours', 'fait', 'echec'] as const).map(st => <span key={st} className={`pill ${STATE[st].cls}`} data-count={st}>{STATE[st].label} : {count(st)}</span>)}
        </div>
        <p className="m-0 text-sm muted">Commander : dans le catalogue, coche des cours puis « Commander à Claude » (ou « Faire relire par Claude »). Lancer : dans claude.ai, « fais le travail en attente de Syllig Study ». Une tâche passe « En cours » quand Claude ouvre le cours, « Faite » quand il dépose le brouillon.</p>
        {jobs.length === 0 ? <span className="text-sm muted">Aucune commande.</span> : <>
          {jobs.map(j => (
            <div key={j.id} className="grid grid-cols-[22px_minmax(0,1fr)] sm:grid-cols-[22px_110px_minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-center py-2 border-t border-soft text-sm" data-order={j.status}>
              <BulkCheck formId="bulk-orders" value={j.id} label={j.title ?? j.id} />
              <span className={`pill !py-0.5 text-xs justify-self-start ${STATE[j.status]?.cls ?? ''}`}>{STATE[j.status]?.label ?? j.status}</span>
              <span className="min-w-0 col-start-2 sm:col-start-auto"><strong>{j.kind === 'cours' ? 'Rédiger' : 'Relire'}</strong> · {j.course_id ? <Link href={`/contenu/cours/${j.course_id}`}>{j.title}</Link> : j.title}
                <span className="block text-xs muted">commandée le {when(j.created_at)}{j.started_at ? ` · ouverte par Claude le ${when(j.started_at)}` : ''}{j.finished_at ? ` · ${j.status === 'fait' ? 'faite' : 'arrêtée'} le ${when(j.finished_at)}` : ''}
                  {j.status === 'en_cours' && j.progress ? ` · ${j.progress}` : ''}{j.status === 'fait' && j.result?.version ? ` · brouillon v${j.result.version}` : ''}{j.status === 'fait' && j.result?.resultat ? ` · ${String(j.result.resultat)}` : ''}{j.error && j.status !== 'fait' ? ` · ${j.error.slice(0, 160)}` : ''}</span></span>
              {j.status === 'fait' && j.course_id ? <Link className="btn btn-sm" href={`/contenu/cours/${j.course_id}`}>Relire</Link> : <span />}
            </div>))}
          <BulkBar formId="bulk-orders" noun="commande" feminine actions={[
            { label: 'Commander de nouveau', action: reorderAction, tone: 'primary', confirm: 'Commander de nouveau {n} ? Les commandes faites ou arrêtées repartent dans le travail en attente de Claude.' },
            { label: 'Annuler', action: cancelOrdersAction, confirm: 'Annuler {n} ? Seules les commandes pas encore faites sont annulées ; Claude ne les verra plus.' },
            { label: 'Retirer de la liste', action: removeOrdersAction, tone: 'danger', confirm: 'Retirer {n} de la liste ? Seules les commandes faites ou arrêtées sont retirées ; les cours ne changent pas.' },
          ]} />
        </>}
      </section>}
      {tab === 'relier' && <section className="card max-w-[860px] flex flex-col gap-3" data-mcp-setup>
        <h2 className="text-lg font-semibold m-0">Relier Claude, une seule fois</h2>
        <ol className="m-0 pl-5 flex flex-col gap-2 text-[15px]">
          <li>Dans claude.ai : <strong>Réglages › Connecteurs › Ajouter un connecteur personnalisé</strong>, nom « Syllig Study », adresse :<div className="mt-1.5"><CopyUrl url={resourceUrl()} /></div></li>
          <li>Claude ouvre une page Syllig : connecte-toi avec ce compte administrateur et clique « Autoriser ».</li>
          <li>Dans Contenu › IA, choisis « Claude (connecteur, ton abonnement) » pour la rédaction et la relecture des cours.</li>
          <li>Commande des cours dans le catalogue, puis dans claude.ai : « fais le travail en attente de Syllig Study ». Le suivi est dans l’onglet Commandes.</li>
        </ol>
        <p className="m-0 text-sm muted">Claude lit le catalogue et la consigne, dépose chaque cours (en trois parties s’il est long) ; le validateur le vérifie comme un import. Aucune donnée d’élève n’est accessible.</p>
      </section>}
      {tab === 'connexions' && <section className="card max-w-[860px] flex flex-col gap-2" data-mcp-conns>
        <h2 className="text-lg font-semibold m-0">Connexions actives</h2>
        {conns.length === 0 ? <span className="text-sm muted">Aucune.</span> : <>
          {conns.map(c => <div key={c.client_id} className="flex items-center gap-3 py-2 border-t border-soft text-sm first:border-t-0">
            <BulkCheck formId="bulk-mcp" value={c.client_id} label={c.client_name} />
            <span className="flex-1"><strong>{c.client_name || 'Claude'}</strong> · compte {c.user} · reliée le {when(c.created)}{c.last ? ` · utilisée le ${when(c.last)}` : ''}</span></div>)}
          <BulkBar formId="bulk-mcp" noun="connexion" feminine actions={[{ label: 'Couper l’accès', action: revokeAction, tone: 'danger', confirm: 'Couper l’accès de {n} ? Il faudra autoriser Claude de nouveau.' }]} />
        </>}
      </section>}
      {tab === 'journal' && <section className="card max-w-[860px] flex flex-col" data-mcp-log>
        <h2 className="text-lg font-semibold m-0 mb-2">Ce que Claude a fait</h2>
        {logs.length === 0 ? <span className="text-sm muted">Rien pour l’instant.</span> : logs.map(l => (
          <div key={l.id} className="flex flex-wrap items-baseline gap-x-3 py-2 border-t border-soft text-sm first:border-t-0">
            <span className="muted tabular-nums w-28">{when(l.at)}</span>
            <span className={l.ok ? '' : 'text-warm-dark'}>{l.ok ? (TOOL[l.tool] ?? l.tool) : 'refusé par le validateur'}{l.title ? <> · {l.course_id ? <Link href={`/contenu/cours/${l.course_id}`}>{l.title}</Link> : l.title}</> : ''}</span>
            <span className="muted basis-full sm:basis-auto">{l.detail}</span>
          </div>))}
      </section>}
    </Screen>
  );
}
