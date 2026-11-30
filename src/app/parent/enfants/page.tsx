import Link from 'next/link';
import { sql } from '@/lib/db';
import { requireParent } from '@/lib/access';
import { PageTitle } from '@/components/Shell';
import { AddChildForm } from './Forms';
import { Screen } from '@/components/Layout';
import { Tabs } from '@/components/Tabs';
import { Info } from '@/components/Info';
import { RowMenu } from '@/components/RowMenu';
import { ageAt, pathNote } from '@/lib/school-class';

export const metadata = { title: 'Mes enfants' };
export const dynamic = 'force-dynamic';

// Vos enfants (Minimalisme) : une ligne par enfant, le détail en infobulle, les raccourcis dans « ⋯ » ; l'ajout dans son onglet
export default async function Children({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const { onglet } = await searchParams;
  const { students } = await requireParent();
  const tab = onglet === 'ajouter' || students.length === 0 ? 'ajouter' : 'liste';
  const levels = await sql<{ code: string; name: string }[]>`select code, name from levels where (active and removed_at is null) or code in (select level_code from students) order by position, name`;
  const logins = await sql<{ id: string; login: string; last_login_at: Date | null }[]>`
    select s.id, u.login, u.last_login_at from students s join users u on u.id = s.user_id where s.id in ${sql(students.length ? students.map(s => s.id) : ['00000000-0000-0000-0000-000000000000'])}`;
  const byId = new Map(logins.map(l => [l.id, l]));
  return (
    <Screen top={<div className="flex flex-col gap-3">
      <PageTitle kicker="Mes enfants" title="Vos enfants" info="Une fiche par enfant : ses cours, son dossier scolaire (niveau, années), ses règles et son thème, son compte. Les comptes sont créés par vous, sans inscription libre." />
      <Tabs label="Enfants" current={tab} href={id => id === 'liste' ? '/parent/enfants' : '/parent/enfants?onglet=ajouter'}
        tabs={[{ id: 'liste', label: `Mes enfants${students.length ? ` (${students.length})` : ''}` }, { id: 'ajouter', label: '+ Ajouter un enfant' }]} />
    </div>}>
      {tab === 'liste' && <section className="card !py-2 flex flex-col" aria-label="Vos enfants">
        {students.map((s, i) => {
          const acc = byId.get(s.id);
          const note = s.settings.birth ? pathNote(Number(s.settings.birth.slice(0, 4)), s.level_name) : null;
          const tip = [`Identifiant : ${acc?.login ?? '—'}`, acc?.last_login_at ? `dernière connexion le ${acc.last_login_at.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}` : 'aucune connexion pour l’instant', note].filter(Boolean).join(' · ');
          return (
            <div key={s.id} className={`flex items-center gap-3 py-2.5 ${i ? 'border-t border-soft' : ''}`} data-child={s.id}>
              <span data-theme={s.settings.theme !== 'classique' ? s.settings.theme : undefined} className="shrink-0"><span className="avatar !w-9 !h-9 !text-sm !rounded-xl" aria-hidden="true">{s.first_name.slice(0, 1).toUpperCase()}</span></span>
              <span className="flex-1 min-w-0 flex items-center gap-2 flex-wrap" tabIndex={0} data-tip={tip}>
                <strong className="text-[15px] truncate">{s.first_name}</strong>
                <span className="pill !py-0 bg-brand-soft text-brand-dark">{s.level_name}</span>
                {s.settings.birth && <span className="muted text-sm whitespace-nowrap hidden sm:inline">{ageAt(s.settings.birth)} ans</span>}
                {s.settings.extra_time && <span className="pill !py-0 bg-soft text-ink-2">tiers-temps</span>}
              </span>
              <Link className="btn btn-sm btn-primary" href={`/parent/enfants/${s.id}`}>Ouvrir la fiche</Link>
              <RowMenu>
                <Link role="menuitem" className="menu-item no-underline" href={`/parent/enfants/${s.id}?onglet=dossier`}>Dossier scolaire</Link>
                <Link role="menuitem" className="menu-item no-underline" href={`/parent/enfants/${s.id}?onglet=regles`}>Règles et thème</Link>
                <Link role="menuitem" className="menu-item no-underline" href={`/parent/enfants/${s.id}?onglet=compte`}>Compte</Link>
              </RowMenu>
            </div>
          );
        })}
      </section>}
      {tab === 'ajouter' && <section className="card flex flex-col gap-3 max-w-[760px]"><h2 className="text-lg font-semibold">Ajouter un enfant</h2><AddChildForm levels={levels} /></section>}
    </Screen>
  );
}
