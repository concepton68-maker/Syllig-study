import { notFound } from 'next/navigation';
import Link from 'next/link';
import { promptContext } from '@/lib/prompt-context';
import { PageTitle } from '@/components/Shell';
import { Generator } from './Generator';
import { PaneScreen } from '@/components/Layout';

export const metadata = { title: 'Générer une consigne' };
export const dynamic = 'force-dynamic';

export default async function GeneratePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId)) notFound();
  const ctx = await promptContext(courseId);
  if (!ctx) notFound();
  return (
    <PaneScreen top={
      <PageTitle kicker={`${ctx.subject} · ${ctx.chapter} · ${ctx.code}`} title={`Consigne Claude : ${ctx.title}`}
        sub={ctx.isNewVersion ? 'Ce cours est déjà publié : la consigne demandera une nouvelle version complète, à relire avant publication.' : 'La fiche du cours, le programme officiel, les cours voisins et les compétences existantes sont déjà intégrés.'}>
        <span className="flex gap-2"><Link className="btn" href="/contenu/tunnel">‹ Cours</Link>
          {/* suite du parcours manuel : coller la réponse de Claude (une seule porte, RM-AFF-020 : Importer n'est plus dans le menu) */}
          <Link className="btn btn-primary" href="/contenu/importer" data-goto-import>Importer la réponse</Link></span>
      </PageTitle>}>
      <Generator ctx={ctx} />
    </PaneScreen>
  );
}
