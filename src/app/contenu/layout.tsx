import { requireUser, spacesFor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Shell } from '@/components/Shell';
import { lessonsToCreate } from '@/lib/lesson-count';

export default async function ContentLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser('admin');
  // tunnel des cours (RM-CRS-030) : ce qui est arrêté en attendant le propriétaire (à trancher, signalements) ; le feu vert est dans la page
  const [{ t }] = await sql<{ t: number }[]>`select (
      (select count(*) from (select distinct on (course_id) status from course_pipelines order by course_id, id desc) p where p.status in ('bloque', 'pret'))
    + (select count(distinct course_id) from course_reports where status = 'ouvert'))::int as t`;
  const c = await lessonsToCreate();
  return (
    <Shell showVersion={u.roles.includes('admin')} role="Contenu" spaces={spacesFor(u, 'admin')} nav={[
      // une seule porte pour les cours (maquette validée le 06/12/2026, RM-AFF-020) : tout ce qui touche aux cours est rangé sous « Cours »
      { href: '/contenu/tunnel', label: 'Cours', short: 'Cours', icon: 'review', badge: t + c,
        also: ['/contenu/qualite', '/contenu/a-creer', '/contenu/importer', '/contenu/catalogue', '/contenu/cours', '/contenu/generer', '/contenu/a-relire', '/contenu/format', '/contenu/claude/circuit'] },
      { href: '/contenu/programmes', label: 'Programmes', short: 'Niveaux', icon: 'programmes' },
      { href: '/contenu/comptes', label: 'Comptes', icon: 'accounts' },
      { href: '/contenu/ia', label: 'IA', short: 'IA', icon: 'ai' },
      { href: '/contenu/claude', label: 'Connecteur Claude', short: 'Claude', icon: 'connector' },
      { href: '/contenu/emails', label: 'E-mails', short: 'E-mails', icon: 'mail' },
      { href: '/contenu/regles', label: 'Règles', short: 'Règles', icon: 'rules' },
    ]} user={{ name: u.display_name, sub: 'Contenu pédagogique' }}>
      {children}
    </Shell>
  );
}
