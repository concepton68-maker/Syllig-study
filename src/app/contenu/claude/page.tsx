import Link from 'next/link';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { resourceUrl } from '@/lib/oauth';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { CopyUrl } from './CopyUrl';
import { revokeAction, stopCircuitAction, relaunchCircuitAction, saveCircuitAction } from './actions';
import { AutoRefresh } from '@/components/AutoRefresh';
import { adoptAll, circuitSettings, STATUS_LABEL, OPEN, type PipelineStatus } from '@/lib/pipeline';

export const metadata = { title: 'Connecteur Claude' };
export const dynamic = 'force-dynamic';

const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const TOOL: Record<string, string> = { mission: 'a pris une mission', deposer_relecture: 'a déposé une relecture', consigne_cours: 'a lu la consigne', lire_cours: 'a lu le cours', deposer_cours: 'a déposé', deposer_partie: 'a déposé une partie', finaliser_cours: 'a finalisé' };

// Connecteur Claude (MCP) : Claude rédige et relit les cours avec l'abonnement du propriétaire ; tout arrive en brouillon « À relire »
const TABS = [{ id: 'circuit', label: 'Circuit' }, { id: 'relier', label: 'Relier Claude' }, { id: 'connexions', label: 'Connexions' }, { id: 'journal', label: 'Journal' }] as const;
// une pastille courte par cours ; le détail au survol (infobulle)
const PILL: Record<PipelineStatus, string> = {
  redaction: 'bg-brand-soft text-brand-dark', relecture: 'bg-brand-soft text-brand-dark', verification: 'bg-brand-soft text-brand-dark', correction: 'bg-brand-soft text-brand-dark',
  publie: 'bg-[#E7F8EE] text-[#1B5E3A]', pret: 'bg-[#E7F8EE] text-[#1B5E3A]', bloque: 'bg-warm-soft text-warm-dark', arrete: 'bg-soft text-ink-2',
};

export default async function ClaudeConnector({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  const tab = TABS.find(t => t.id === sp.onglet)?.id ?? 'circuit';
  await adoptAll();
  const settings = await circuitSettings();
  const pipes = await sql<{ id: string; course_id: number; title: string; status: PipelineStatus; round: number; max_rounds: number; claimed: boolean; claimed_at: Date | null; error: string | null; updated_at: Date; last: string | null }[]>`
    select p.id::text, p.course_id, c.title, p.status, p.round, p.max_rounds, p.claimed_at > now() - interval '90 minutes' as claimed, p.claimed_at, p.error, p.updated_at,
      (select s.detail from pipeline_steps s where s.pipeline_id = p.id order by s.at desc, s.id desc limit 1) as last
    from course_pipelines p join courses c on c.id = p.course_id
    where p.status in ('redaction', 'relecture', 'verification', 'correction') or p.updated_at > now() - interval '30 days'
    order by p.status in ('redaction', 'relecture', 'verification', 'correction') desc, p.status = 'bloque' desc, p.updated_at desc limit 300`;
  const open = pipes.filter(p => OPEN.includes(p.status)).length;
  const pill = (p: typeof pipes[number]) => ['relecture', 'verification', 'correction'].includes(p.status) ? `${STATUS_LABEL[p.status]} ${p.round}/${p.max_rounds}` : STATUS_LABEL[p.status];
  const tip = (p: typeof pipes[number]) => [
    p.last, p.error,
    p.status === 'verification' ? 'Attend la seconde relecture et les contrôles du serveur' : OPEN.includes(p.status) ? (p.claimed ? `Un agent y travaille depuis ${when(p.claimed_at!)}` : 'Attend le prochain passage de Claude') : `Le ${when(p.updated_at)}`,
  ].filter(Boolean).join(' · ');
  const conns = await sql<{ client_id: string; client_name: string; user: string; last: Date | null; created: Date }[]>`
    select t.client_id, c.client_name, u.login as user, max(t.last_used_at) as last, min(t.created_at) as created
    from oauth_tokens t join oauth_clients c on c.client_id = t.client_id join users u on u.id = t.user_id
    where t.revoked_at is null and t.expires_at > now() group by t.client_id, c.client_name, u.login order by created desc`;
  const logs = await sql<{ id: number; tool: string; ok: boolean; detail: string; at: Date; course_id: number | null; title: string | null }[]>`
    select l.id, l.tool, l.ok, l.detail, l.at, l.course_id, c.title from mcp_log l left join courses c on c.id = l.course_id order by l.at desc limit 30`;
  return (
    <Screen top={<>
      <PageTitle kicker="Contenu" title="Connecteur Claude" sub="Claude rédige, relit, corrige et publie les cours, avec ton abonnement." />
      <nav aria-label="Parties" className="flex gap-1 border-b border-line overflow-x-auto" data-claude-tabs>
        {TABS.map(t => <Link key={t.id} href={`/contenu/claude?onglet=${t.id}`} aria-current={t.id === tab ? 'page' : undefined} data-tab={t.id}
          className={`shrink-0 px-3.5 py-2.5 text-sm font-semibold no-underline border-b-[3px] -mb-px ${t.id === tab ? 'border-brand text-brand-dark' : 'border-transparent text-ink-2'}`}>{t.label}{t.id === 'circuit' && open ? ` (${open})` : ''}</Link>)}
      </nav>
    </>}>
      {tab === 'circuit' && <section className="card max-w-[860px] flex flex-col gap-2" data-circuit>
        <AutoRefresh active={open > 0} every={15000} />
        <p className="m-0 text-sm" data-tunnel-link>Où en est chaque cours, et ce qu’il vous reste à faire : <Link href="/contenu/tunnel" className="font-semibold">Contenu › Cours</Link>. Ici : les réglages du circuit et son journal.</p>
        <form action={saveCircuitAction} className="flex flex-wrap items-center gap-2 text-sm" data-circuit-settings>
          <span className="muted" data-tip="Seulement les cours retenus. Rédaction, relecture et correction par des agents Claude séparés ; à chaque version, calculs et cohérence refaits par la machine et seconde relecture par l’IA du serveur ; publication quand tout est sans problème. Claude passe toutes les heures.">Circuit automatique ·</span>
          <label className="flex items-center gap-1.5">au plus <select name="max_rounds" defaultValue={String(settings.max_rounds)} className="input !w-auto !py-1">{[2, 3, 4].map(n => <option key={n} value={n}>{n} tours</option>)}</select></label>
          <label className="flex items-center gap-1.5">· à la fin <select name="auto_publish" defaultValue={settings.auto_publish ? '1' : '0'} className="input !w-auto !py-1"><option value="1">publier seul</option><option value="0">prêt à publier</option></select></label>
          <button className="btn btn-sm" type="submit">Enregistrer</button>
        </form>
        {pipes.length === 0 ? <span className="text-sm muted py-2">Rien dans le circuit. Commande des cours dans le catalogue.</span> : <>
          {pipes.map(p => (
            <div key={p.id} className="grid grid-cols-[22px_minmax(0,1fr)_auto] gap-3 items-center py-1.5 border-t border-soft text-sm" data-pipe={p.status}>
              <BulkCheck formId="bulk-circuit" value={p.id} label={p.title} />
              <Link href={`/contenu/claude/circuit/${p.id}`} className="truncate no-underline text-ink font-medium hover:underline">{p.title}</Link>
              <span className={`pill !py-0.5 text-xs ${PILL[p.status]}`} data-tip={tip(p)} data-tip-pos="bottom">{pill(p)}{p.error ? ' ⚠' : ''}</span>
            </div>))}
          <BulkBar formId="bulk-circuit" noun="cours" actions={[
            { label: 'Relancer', action: relaunchCircuitAction, tone: 'primary', confirm: 'Relancer {n} ? Une nouvelle relecture repart sur la dernière version (cours terminés, bloqués ou arrêtés).' },
            { label: 'Arrêter', action: stopCircuitAction, tone: 'danger', confirm: 'Arrêter {n} ? Claude ne les traitera plus.' },
          ]} />
        </>}
      </section>}
      {tab === 'relier' && <section className="card max-w-[860px] flex flex-col gap-3" data-mcp-setup>
        <h2 className="text-lg font-semibold m-0">Relier Claude, une seule fois</h2>
        <ol className="m-0 pl-5 flex flex-col gap-2 text-[15px]">
          <li>Dans claude.ai : <strong>Réglages › Connecteurs › Ajouter un connecteur personnalisé</strong>, nom « Syllig Study », adresse :<div className="mt-1.5"><CopyUrl url={resourceUrl()} /></div></li>
          <li>Claude ouvre une page Syllig : connecte-toi avec ce compte administrateur et clique « Autoriser ».</li>
          <li>Dans Contenu › IA, choisis « Claude (connecteur, ton abonnement) » pour la rédaction et la relecture des cours.</li>
          <li>Commande des cours dans Contenu › Cours : Claude passe toutes les heures et fait tout le circuit. Le suivi est dans Contenu › Cours.</li>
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
