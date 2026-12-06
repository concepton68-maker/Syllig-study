import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { circuitSettings } from '@/lib/pipeline';
import { saveCircuitAction } from '../../claude/actions';

export const metadata = { title: 'Réglages du circuit' };
export const dynamic = 'force-dynamic';

// Réglages du circuit des cours (une seule porte, RM-AFF-020) : venus de Connecteur Claude › Circuit, ouverts par le « ⋯ » de Cours.
export default async function CircuitSettings({ searchParams }: { searchParams: Promise<{ enregistre?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  const s = await circuitSettings();
  return (
    <Screen top={<PageTitle kicker="Cours" title="Réglages du circuit"><Link className="btn" href="/contenu/tunnel">‹ Cours</Link></PageTitle>}>
      {sp.enregistre && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-3 text-sm" data-saved>Réglages enregistrés. Ils valent pour les prochains circuits.</p>}
      <section className="card max-w-[760px] flex flex-col gap-3">
        <p className="m-0 text-sm">Pour chaque cours retenu : rédaction, deux relectures par deux agents Claude séparés, correction, contrôles de la machine. Claude passe toutes les heures.</p>
        <form action={saveCircuitAction} className="flex flex-col gap-3 text-sm" data-circuit-settings>
          <label className="flex flex-wrap items-center gap-2"><span className="font-semibold w-48">Nombre de tours au plus</span>
            <select name="max_rounds" defaultValue={String(s.max_rounds)} className="input !w-auto !py-1">{[2, 3, 4].map(n => <option key={n} value={n}>{n} tours</option>)}</select>
            <span className="muted">au-delà, le cours va dans « À trancher »</span></label>
          <label className="flex flex-wrap items-center gap-2"><span className="font-semibold w-48">Quand tout est vert</span>
            <select name="auto_publish" defaultValue={s.auto_publish ? '1' : '0'} className="input !w-auto !py-1"><option value="1">publier seul</option><option value="0">prêt à publier (je décide)</option></select></label>
          <div><button className="btn btn-primary" type="submit">Enregistrer</button></div>
        </form>
      </section>
    </Screen>
  );
}
