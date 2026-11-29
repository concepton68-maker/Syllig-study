import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { Screen } from '@/components/Layout';
import { ID_RE, isReserved, loadRules } from '@/lib/rules';
import { FondementPill, CouverturePill } from '../Pills';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: ID_RE.test(id) ? id : 'Règle' };
}

const SOURCE_LABEL = { loi: 'loi', science: 'science', choix: 'choix du propriétaire' } as const;

// Fiche d'une règle (maquette validée : « 5 · Une règle ») : lignes libellé / valeur.
export default async function RulePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('admin');
  const { id } = await params;
  const ref = loadRules();
  const r = ref.byId.get(id);
  if (!r) notFound();
  const dom = ref.domains.find(d => d.code === r.domaine);
  const Line = ({ label, children, k }: { label: string; children: React.ReactNode; k: string }) => (
    <div className="grid sm:grid-cols-[150px_minmax(0,1fr)] gap-x-4 gap-y-0.5 py-2.5 border-t border-soft first:border-t-0" data-line={k}>
      <dt className="text-[13px] font-semibold muted">{label}</dt>
      <dd className="m-0 text-[15px] min-w-0 break-words">{children}</dd>
    </div>
  );
  return (
    <Screen top={<div className="flex flex-col gap-1.5">
      <Link href={`/contenu/regles?onglet=${r.domaine}`} className="inline-flex items-center gap-1 text-sm font-semibold no-underline w-fit" data-back>
        <ChevronLeft size={16} aria-hidden="true" />{dom?.nom ?? r.domaine}</Link>
      <h1 className="m-0 text-[22px] font-bold leading-tight"><code className="text-[0.8em] muted mr-2" data-rule-id>{r.id}</code>{r.titre}</h1>
    </div>}>
      <section className="card max-w-[860px] w-full" data-rule-sheet={r.id}>
        <dl className="m-0">
          <Line label="Énoncé" k="enonce">{r.enonce}</Line>
          <Line label="Fondée sur" k="fondement"><span className="inline-flex align-middle mr-2"><FondementPill f={r.fondement} /></span>
            <span className="sr-only">{SOURCE_LABEL[r.fondement]} : </span>{r.source}</Line>
          <Line label="Décidée" k="decidee">{r.decidee}</Line>
          <Line label="Réglage" k="reglage">{r.reglage ?? <span className="muted">sans objet</span>}</Line>
          <Line label="Où dans l’app" k="ou">
            <span className="flex flex-col gap-1">
              {r.code.length > 0 && <span className="flex flex-wrap gap-1.5">{r.code.map(c => <code key={c} className="text-[12.5px] break-all">{c}</code>)}</span>}
              {r.ecrans.length > 0 && <span className="text-sm text-ink-2">{r.ecrans.join(' · ')}</span>}
              {!r.code.length && !r.ecrans.length && <span className="muted">—</span>}
            </span>
          </Line>
          <Line label="Test" k="test">{r.test ? <><code className="text-[12.5px]">{r.test.fichier}</code><span className="text-ink-2"> : {r.test.verifie}</span></> : <span className="muted">aucun test automatique</span>}</Line>
          <Line label="Liée à" k="liees">{r.liees.length ? <span className="flex flex-wrap gap-x-3 gap-y-1">{r.liees.map(l => {
            const o = ref.byId.get(l);
            if (o) return <Link key={l} href={`/contenu/regles/${l}`} className="no-underline" data-tip={o.titre} data-tip-pos="bottom"><code className="text-[12.5px]">{l}</code></Link>;
            return <span key={l} className="muted" data-tip={isReserved(l) ? 'Fiche pas encore écrite' : 'Fiche introuvable'}><code className="text-[12.5px]">{l}</code></span>;
          })}</span> : <span className="muted">—</span>}</Line>
          <Line label="Code" k="couverture"><span className="inline-flex"><CouverturePill c={r.couverture} /></span></Line>
          <Line label="Écart" k="ecart">{r.ecart ? <span className="text-warm-dark">{r.ecart}</span> : 'aucun'}</Line>
        </dl>
      </section>
    </Screen>
  );
}
