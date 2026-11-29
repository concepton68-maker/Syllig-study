import Link from 'next/link';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { resourceUrl } from '@/lib/oauth';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { CopyUrl } from './CopyUrl';
import { revokeAction } from './actions';

export const metadata = { title: 'Connecteur Claude' };
export const dynamic = 'force-dynamic';

const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const TOOL: Record<string, string> = { consigne_cours: 'a lu la consigne', lire_cours: 'a lu le cours', deposer_cours: 'a déposé', deposer_partie: 'a déposé une partie', finaliser_cours: 'a finalisé' };

// Connecteur Claude (MCP) : Claude rédige et relit les cours avec l'abonnement du propriétaire ; tout arrive en brouillon « À relire »
export default async function ClaudeConnector() {
  await requireUser('admin');
  const conns = await sql<{ client_id: string; client_name: string; user: string; last: Date | null; created: Date }[]>`
    select t.client_id, c.client_name, u.login as user, max(t.last_used_at) as last, min(t.created_at) as created
    from oauth_tokens t join oauth_clients c on c.client_id = t.client_id join users u on u.id = t.user_id
    where t.revoked_at is null and t.expires_at > now() group by t.client_id, c.client_name, u.login order by created desc`;
  const logs = await sql<{ id: number; tool: string; ok: boolean; detail: string; at: Date; course_id: number | null; title: string | null }[]>`
    select l.id, l.tool, l.ok, l.detail, l.at, l.course_id, c.title from mcp_log l left join courses c on c.id = l.course_id order by l.at desc limit 30`;
  return (
    <Screen top={<PageTitle kicker="Contenu" title="Connecteur Claude" sub="Claude rédige et relit les cours avec ton abonnement Claude, sans clé API. Tout arrive en brouillon « À relire »." />}>
      <section className="card max-w-[860px] flex flex-col gap-3" data-mcp-setup>
        <h2 className="text-lg font-semibold m-0">Relier Claude, une seule fois</h2>
        <ol className="m-0 pl-5 flex flex-col gap-2 text-[15px]">
          <li>Dans claude.ai : <strong>Réglages › Connecteurs › Ajouter un connecteur personnalisé</strong>, nom « Syllig Study », adresse :<div className="mt-1.5"><CopyUrl url={resourceUrl()} /></div></li>
          <li>Claude ouvre une page Syllig : connecte-toi avec ce compte administrateur et clique « Autoriser ».</li>
          <li>Dans une conversation, active le connecteur et demande par exemple : « Rédige les cours de maths de 4e qui n’ont pas encore de contenu ».</li>
        </ol>
        <p className="m-0 text-sm muted">Claude lit le catalogue et la consigne, dépose chaque cours (en trois parties s’il est long) ; le validateur le vérifie comme un import. Aucune donnée d’élève n’est accessible.</p>
      </section>
      <section className="card max-w-[860px] flex flex-col gap-2" data-mcp-conns>
        <h2 className="text-lg font-semibold m-0">Connexions actives</h2>
        {conns.length === 0 ? <span className="text-sm muted">Aucune.</span> : <>
          {conns.map(c => <div key={c.client_id} className="flex items-center gap-3 py-2 border-t border-soft text-sm first:border-t-0">
            <BulkCheck formId="bulk-mcp" value={c.client_id} label={c.client_name} />
            <span className="flex-1"><strong>{c.client_name || 'Claude'}</strong> · compte {c.user} · reliée le {when(c.created)}{c.last ? ` · utilisée le ${when(c.last)}` : ''}</span></div>)}
          <BulkBar formId="bulk-mcp" noun="connexion" feminine actions={[{ label: 'Couper l’accès', action: revokeAction, tone: 'danger', confirm: 'Couper l’accès de {n} ? Il faudra autoriser Claude de nouveau.' }]} />
        </>}
      </section>
      <section className="card max-w-[860px] flex flex-col" data-mcp-log>
        <h2 className="text-lg font-semibold m-0 mb-2">Ce que Claude a fait</h2>
        {logs.length === 0 ? <span className="text-sm muted">Rien pour l’instant.</span> : logs.map(l => (
          <div key={l.id} className="flex flex-wrap items-baseline gap-x-3 py-2 border-t border-soft text-sm first:border-t-0">
            <span className="muted tabular-nums w-28">{when(l.at)}</span>
            <span className={l.ok ? '' : 'text-warm-dark'}>{l.ok ? (TOOL[l.tool] ?? l.tool) : 'refusé par le validateur'}{l.title ? <> · {l.course_id ? <Link href={`/contenu/cours/${l.course_id}`}>{l.title}</Link> : l.title}</> : ''}</span>
            <span className="muted basis-full sm:basis-auto">{l.detail}</span>
          </div>))}
      </section>
    </Screen>
  );
}
