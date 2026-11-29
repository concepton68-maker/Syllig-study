import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { PaneScreen } from '@/components/Layout';
import { Tabs } from '@/components/Tabs';
import { RowMenu, MenuPanel, MenuAction, MenuCopy } from '@/components/RowMenu';
import { ResetLink } from './ResetLink';
import { Families, loadFamilies } from './Families';
import { dismissAdultRequests } from './reset-actions';

export const metadata = { title: 'Comptes' };
export const dynamic = 'force-dynamic';

// Donner l'accès « Contenu » à un compte parent existant (un seul compte, deux espaces)
async function grant(form: FormData) {
  'use server';
  await requireUser('admin');
  const login = String(form.get('login') ?? '').trim().toLowerCase();
  const [u] = await sql<{ id: string; role: string; display_name: string }[]>`select id, role, display_name from users where login = ${login}`;
  if (!u) redirect(`/contenu/comptes?onglet=contenu&erreur=${encodeURIComponent(`Aucun compte avec l’e-mail ${login}.`)}`);
  if (u.role === 'student') redirect(`/contenu/comptes?onglet=contenu&erreur=${encodeURIComponent('Un compte élève ne peut pas recevoir l’accès Contenu.')}`);
  await sql`insert into user_roles (user_id, role) values (${u.id}, 'admin') on conflict do nothing`;
  revalidatePath('/contenu/comptes');
  redirect(`/contenu/comptes?onglet=contenu&ok=${encodeURIComponent(`Accès Contenu donné à ${u.display_name}.`)}`);
}
// retrait groupé (on ne se retire jamais son propre accès ; il reste toujours au moins un administrateur)
async function revoke(form: FormData) {
  'use server';
  const me = await requireUser('admin');
  let removed = 0;
  for (const id of form.getAll('ids').map(String)) {
    if (id === me.id || !/^[0-9a-f-]{36}$/i.test(id)) continue;
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from user_roles where role = 'admin'`;
    if (n <= 1) break;
    removed += (await sql`delete from user_roles r using users u where r.user_id = ${id} and r.role = 'admin' and u.id = r.user_id and u.role <> 'admin' returning 1`).length;
  }
  revalidatePath('/contenu/comptes');
  redirect(`/contenu/comptes?onglet=contenu&ok=${encodeURIComponent(`Accès Contenu retiré à ${removed} compte${removed > 1 ? 's' : ''}.`)}`);
}

export default async function Accounts({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string; onglet?: string; q?: string; page?: string }> }) {
  const sp = await searchParams;
  const me = await requireUser('admin');
  const q = (sp.q ?? '').slice(0, 80);
  const admins = await sql<{ id: string; login: string; display_name: string; roles: string[] }[]>`
    select u.id, u.login, u.display_name, array_agg(r2.role order by r2.role) as roles
    from users u join user_roles r on r.user_id = u.id and r.role = 'admin' join user_roles r2 on r2.user_id = u.id
    group by u.id order by u.display_name, u.login`;
  const requests = await sql<{ id: string; login: string; display_name: string; created_at: Date }[]>`
    select r.id::text, u.login, u.display_name, r.created_at from password_requests r join users u on u.id = r.user_id
    where r.done_at is null and u.role <> 'student' order by r.created_at`;
  const families = await loadFamilies(q);
  const TABS = [{ id: 'familles', label: `Familles (${families.filter(f => f.key !== 'aucune').length})` },
    { id: 'contenu', label: `Accès Contenu (${admins.length})` }, { id: 'mdp', label: `Mots de passe (${requests.length})` }];
  const tab = TABS.find(t => t.id === sp.onglet)?.id ?? 'familles';
  const revocable = (a: typeof admins[number]) => a.id !== me.id && a.roles.includes('parent');
  const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return (
    <PaneScreen top={<div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="m-0 text-[22px] font-bold">Comptes</h1>
        <span className="flex-1" />
        <form method="get" action="/contenu/comptes" className="flex gap-1.5 w-full sm:w-auto" role="search">
          <input type="hidden" name="onglet" value="familles" />
          <input className="field !min-h-9 !py-1 text-sm flex-1 sm:!w-64" type="search" name="q" defaultValue={q} placeholder="Famille, nom ou identifiant" aria-label="Rechercher une famille ou un compte" />
          <button className="btn btn-sm" type="submit">Chercher</button>
        </form>
      </div>
      <Tabs tabs={TABS} current={tab} href={id => `/contenu/comptes?${new URLSearchParams({ onglet: id, ...(q && id === 'familles' ? { q } : {}) })}`} />
      {sp.ok && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm">{sp.ok}</p>}
      {sp.erreur && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{sp.erreur}</p>}
    </div>}>
      <div className="flex flex-col gap-3 max-w-[1000px] w-full lg:flex-1 lg:min-h-0">
        {tab === 'familles' && <Families me={me.id} families={families} page={Number(sp.page) || 1} q={q} />}

        {tab === 'contenu' && <>
          <section className="card !p-0 flex flex-col lg:min-h-0 overflow-hidden" aria-label="Comptes avec l’accès Contenu" data-admins>
            <div className="px-2 py-1.5 border-b border-line shrink-0"><BulkBar compact formId="bulk-comptes" noun="compte"
              actions={[{ label: 'Retirer l’accès Contenu', action: revoke, tone: 'danger', confirm: 'Retirer l’accès Contenu à {n} ? Ils gardent leur espace Famille.' }]} /></div>
            <div className="flex flex-col lg:min-h-0 lg:overflow-y-auto pane">
              {admins.map(a => (
                <div key={a.id} className="row-line shrink-0" data-admin={a.login}>
                  {revocable(a) ? <label className="row-check"><BulkCheck formId="bulk-comptes" value={a.id} label={a.display_name} /></label> : <span className="w-5 shrink-0" />}
                  <span className="flex-1 min-w-0 truncate font-medium">{a.display_name}</span>
                  <code className="text-[12.5px] max-w-[45%] truncate">{a.login}</code>
                  {a.id === me.id && <span className="pill-xs bg-brand text-white">vous</span>}
                  <RowMenu>
                    <MenuCopy text={a.login} label="Copier l’identifiant" />
                    {revocable(a) && <MenuAction action={revoke} fields={{ ids: a.id }} label="Retirer l’accès Contenu" danger confirm={`Retirer l’accès Contenu à ${a.display_name} ? Il garde son espace Famille.`} />}
                  </RowMenu>
                </div>
              ))}
            </div>
          </section>
          <form action={grant} className="card !py-2.5 flex flex-wrap items-center gap-2 shrink-0" data-grant>
            <label htmlFor="grant-login" className="text-sm font-semibold" data-tip="Un seul compte, deux espaces : le parent bascule depuis la barre du haut. Les comptes élèves ne peuvent pas recevoir cet accès.">E-mail du parent</label>
            <input id="grant-login" className="field !min-h-9 !py-1 text-sm flex-[1_1_220px] min-w-0" name="login" type="email" required autoComplete="off" />
            <button className="btn btn-sm btn-primary" type="submit">Donner l’accès</button>
          </form>
        </>}

        {tab === 'mdp' && <>
          <section className="card !p-0 flex flex-col lg:min-h-0 overflow-hidden" aria-label="Mots de passe oubliés" data-requests>
            <div className="px-2 py-1.5 border-b border-line shrink-0"><BulkBar compact formId="bulk-mdp" noun="demande" feminine actions={[{ label: 'Marquer comme réglée', action: dismissAdultRequests }]} /></div>
            <div className="flex flex-col lg:min-h-0 lg:overflow-y-auto pane">
              {requests.length === 0 && <span className="muted text-sm p-4">Aucune demande en attente.</span>}
              {requests.map(r => (
                <div key={r.id} className="row-line shrink-0" data-request={r.login}>
                  <label className="row-check"><BulkCheck formId="bulk-mdp" value={r.id} label={r.display_name} /></label>
                  <span className="flex-1 min-w-0 truncate font-medium" data-tip={`Demandé le ${when(r.created_at)}`}>{r.display_name}</span>
                  <code className="text-[12.5px] max-w-[45%] truncate">{r.login}</code>
                  <RowMenu width={340}>
                    <MenuPanel label="Créer un lien de nouveau mot de passe" keepOpen><ResetLink login={r.login} label="Nouveau lien" auto /></MenuPanel>
                    <MenuCopy text={r.login} label="Copier l’identifiant" />
                    <MenuAction action={dismissAdultRequests} fields={{ ids: r.id }} label="Marquer comme réglée" />
                  </RowMenu>
                </div>
              ))}
            </div>
          </section>
          <div className="card !py-2.5 flex flex-wrap items-center gap-2 shrink-0" data-reset-tool>
            <span className="text-sm font-semibold" data-tip="Pour quelqu’un qui ne peut plus se connecter : il choisit lui-même un nouveau mot de passe (lien valable 48 h, une seule fois).">Lien de nouveau mot de passe</span>
            <div className="flex-[1_1_320px] min-w-0"><ResetLink /></div>
          </div>
        </>}
      </div>
    </PaneScreen>
  );
}
