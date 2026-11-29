import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { sql } from '@/lib/db';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { RowMenu, MenuPanel, MenuAction, MenuCopy } from '@/components/RowMenu';
import { ResetLink } from './ResetLink';
import { FamilyCheck } from './FamilyCheck';
import { logoutEverywhere, grantContentBulk } from './reset-actions';

export type Account = { id: string; login: string; display_name: string; role: string; roles: string[]; last_login_at: Date | null; sessions: number;
  household_id: string | null; household: string | null; level: string | null };
export type Family = { key: string; name: string; accounts: Account[]; last: Date | null };
export const PER_PAGE = 50;
const ROLE: Record<string, string> = { parent: 'parent', student: 'élève', admin: 'contenu' };

const parisDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
/** « aujourd’hui », « hier », « il y a 3 j », « jamais » (jours du calendrier, heure de Paris) */
export function ago(d: Date | null) {
  if (!d) return 'jamais';
  const days = Math.round((Date.parse(parisDay(new Date())) - Date.parse(parisDay(d))) / 86_400_000);
  return days <= 0 ? 'aujourd’hui' : days === 1 ? 'hier' : `il y a ${days} j`;
}
const full = (d: Date | null) => d ? `Dernière connexion le ${d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Jamais connecté';

// Toutes les familles (une ligne chacune), leurs comptes dépliés ; les comptes sans famille forment « Hors famille »
export async function loadFamilies(q: string): Promise<Family[]> {
  const rows = await sql<Account[]>`
    select u.id, u.login, u.display_name, u.role, u.last_login_at,
      coalesce((select array_agg(r.role order by r.role) from user_roles r where r.user_id = u.id), array[u.role]) as roles,
      (select count(*)::int from auth_sessions a where a.user_id = u.id and a.expires_at > now()) as sessions,
      hm.household_id, h.name as household, l.name as level
    from users u
    left join household_members hm on hm.user_id = u.id
    left join households h on h.id = hm.household_id
    left join students s on s.user_id = u.id
    left join levels l on l.code = s.level_code
    order by h.name nulls last, h.created_at, u.role = 'student', u.display_name`;
  const groups = new Map<string, Family>();
  for (const r of rows) {
    const k = r.household_id ?? 'aucune';
    if (!groups.has(k)) groups.set(k, { key: k, name: r.household ?? 'Hors famille', accounts: [], last: null });
    const g = groups.get(k)!;
    if (g.accounts.some(a => a.id === r.id)) continue;
    g.accounts.push(r);
    if (r.last_login_at && (!g.last || r.last_login_at > g.last)) g.last = r.last_login_at;
  }
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const n = norm(q.trim());
  const all = [...groups.values()].sort((a, b) => Number(a.key === 'aucune') - Number(b.key === 'aucune'));
  return n ? all.filter(f => norm(f.name).includes(n) || f.accounts.some(a => norm(a.display_name).includes(n) || norm(a.login).includes(n))) : all;
}

export function Families({ me, families, page, q }: { me: string; families: Family[]; page: number; q: string }) {
  const pages = Math.max(1, Math.ceil(families.length / PER_PAGE));
  const p = Math.min(Math.max(1, page), pages);
  const shown = families.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  const href = (n: number) => `/contenu/comptes?${new URLSearchParams({ onglet: 'familles', ...(q ? { q } : {}), ...(n > 1 ? { page: String(n) } : {}) })}`;
  const others = (f: Family) => f.accounts.filter(a => a.id !== me).map(a => a.id);
  return (
    <section className="card !p-0 flex flex-col lg:flex-1 lg:min-h-0 overflow-hidden" aria-labelledby="familles">
      <h2 id="familles" className="sr-only">Familles</h2>
      <div className="px-2 py-1.5 border-b border-line shrink-0"><BulkBar compact formId="bulk-familles" noun="compte"
        actions={[{ label: 'Déconnecter partout', action: logoutEverywhere, confirm: 'Déconnecter {n} de tous leurs appareils ? Ils devront se reconnecter.' },
          { label: 'Donner l’accès Contenu', action: grantContentBulk, confirm: 'Donner l’accès Contenu à {n} ? (les comptes élèves sont ignorés)' }]} /></div>
      <div className="flex flex-col lg:flex-1 lg:min-h-0 lg:overflow-y-auto pane">
        {shown.length === 0 && <span className="muted text-sm p-4">{q ? 'Aucune famille ne correspond.' : 'Aucun compte.'}</span>}
        {shown.map(f => {
          const parents = f.accounts.filter(a => a.role !== 'student').length, students = f.accounts.length - parents;
          return (
            <div key={f.key} className="relative border-t border-soft first:border-t-0 shrink-0" data-family={f.name}>
              <details className="group/fam" open={!!q || undefined}>
                <summary className="flex items-center gap-2.5 min-h-[44px] pl-[44px] pr-[52px] cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-surface-2/60 text-sm">
                  <ChevronRight size={16} aria-hidden="true" className="shrink-0 muted transition-transform group-open/fam:rotate-90" />
                  <strong className="flex-1 min-w-0 truncate">{f.name}</strong>
                  <span className="row-count" data-tip={`${parents} compte${parents > 1 ? 's' : ''} adulte${parents > 1 ? 's' : ''}`}>{parents} adulte{parents > 1 ? 's' : ''}</span>
                  <span className="row-count">{students} élève{students > 1 ? 's' : ''}</span>
                  <span className="row-count hidden sm:inline w-[86px] text-right" data-tip={full(f.last)}>{ago(f.last)}</span>
                </summary>
                <div className="pl-[34px] pb-1">
                  {f.accounts.map(a => (
                    <div key={a.id} className="row-line !pl-2 !pr-2 text-[13.5px]" data-account={a.login}>
                      {a.id !== me ? <label className="row-check"><BulkCheck formId="bulk-familles" value={a.id} label={a.display_name} /></label> : <span className="w-5 shrink-0" />}
                      <span className="flex-1 min-w-0 truncate font-medium">{a.display_name}{a.level && <span className="muted font-normal"> · {a.level}</span>}</span>
                      <code className="select-all text-[12.5px] max-w-[38%] truncate">{a.login}</code>
                      <span className="hidden sm:flex gap-1">{a.roles.map(r => <span key={r} className="pill-xs bg-soft text-ink-2">{ROLE[r] ?? r}</span>)}</span>
                      {a.id === me && <span className="pill-xs bg-brand text-white">vous</span>}
                      <span className="row-count hidden md:inline w-[86px] text-right" data-tip={`${full(a.last_login_at)}${a.sessions ? ` · connecté sur ${a.sessions} appareil${a.sessions > 1 ? 's' : ''}` : ''}`}>{ago(a.last_login_at)}</span>
                      <RowMenu width={340}>
                        <MenuPanel label="Lien de nouveau mot de passe" keepOpen><ResetLink login={a.login} label="Nouveau lien" auto /></MenuPanel>
                        <MenuCopy text={a.login} label="Copier l’identifiant" />
                        {a.role !== 'student' && !a.roles.includes('admin') && <MenuAction action={grantContentBulk} fields={{ ids: a.id }} label="Donner l’accès Contenu" confirm={`Donner l’accès Contenu à ${a.display_name} ? Il garde son espace Famille.`} />}
                        {a.id !== me && <MenuAction action={logoutEverywhere} fields={{ ids: a.id }} label="Déconnecter partout" confirm={`Déconnecter ${a.display_name} de tous ses appareils ? Il faudra se reconnecter.`} />}
                      </RowMenu>
                    </div>
                  ))}
                </div>
              </details>
              <span className="absolute left-[12px] top-[12px]"><FamilyCheck formId="bulk-familles" ids={others(f)} label={f.name} /></span>
              <span className="absolute right-2 top-[5px]"><RowMenu>
                {others(f).length > 0 && <MenuAction action={logoutEverywhere} fields={{ ids: others(f) }} label="Déconnecter toute la famille" confirm={`Déconnecter les ${others(f).length} comptes de « ${f.name} » de tous leurs appareils ?`} />}
                {f.accounts.some(a => a.role !== 'student' && !a.roles.includes('admin')) && <MenuAction action={grantContentBulk} fields={{ ids: f.accounts.filter(a => a.role !== 'student').map(a => a.id) }} label="Donner l’accès Contenu aux parents" confirm={`Donner l’accès Contenu aux parents de « ${f.name} » ?`} />}
              </RowMenu></span>
            </div>
          );
        })}
      </div>
      {families.length > 0 && <div className="flex items-center gap-2 px-3 py-1.5 border-t border-line text-[13px] shrink-0" data-pages>
        <span className="muted mr-auto">{(p - 1) * PER_PAGE + 1}–{Math.min(p * PER_PAGE, families.length)} sur {families.length}</span>
        {p > 1 ? <Link className="btn btn-sm" href={href(p - 1)}>Précédent</Link> : <span className="btn btn-sm opacity-40" aria-disabled="true">Précédent</span>}
        {p < pages ? <Link className="btn btn-sm" href={href(p + 1)}>Suivant</Link> : <span className="btn btn-sm opacity-40" aria-disabled="true">Suivant</span>}
      </div>}
    </section>
  );
}
