import Link from 'next/link';
import { rows, pointText, frozenAt, type WeeklyData } from '@/lib/weekly';
import { Info } from './Info';

// Le message du lundi, tel qu'il est envoyé par e-mail (maquette validée le 27/11/2026)
export function WeeklyCard({ d, more, dated }: { d: WeeklyData; more?: string; dated?: boolean }) {
  const short = new Date(`${d.week_start}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  return (
    <section aria-labelledby={`msg-${d.week_start}`} className="card flex flex-col gap-3.5 border-brand-mid" data-weekly={d.week_start}>
      <div className="flex flex-wrap justify-between items-baseline gap-2">
        <h2 id={`msg-${d.week_start}`} className="text-lg font-semibold m-0">La semaine de {d.first_name}{dated && <span className="muted font-normal text-sm"> · du {short}</span>} <Info pos="bottom" label="Période et définitions" tip={`${d.label.charAt(0).toUpperCase()}${d.label.slice(1)}. Chiffres mesurés par la plateforme${frozenAt(d) ? `, arrêtés le ${frozenAt(d)}` : ''} (l’Activité, elle, est à jour) ; l’idée est une simple suggestion. Aussi par e-mail le lundi si vous l’avez demandé (Mon compte).`} /></h2>
        {more && <Link className="text-sm font-semibold" href={more}>Messages précédents</Link>}
      </div>
      <div className="grid gap-2 sm:gap-3 grid-cols-2 sm:[grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        {rows(d).map(([k, v, x]) => <div key={k} className="rounded-xl bg-surface-2 px-3 py-2.5 min-w-0" data-tip={x} data-tip-pos="bottom" tabIndex={x ? 0 : undefined}><span className="block text-[13px] muted truncate">{k}</span><strong className="block text-[15px] leading-snug">{v}</strong></div>)}
      </div>
      {(d.point || d.idea) && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
        {d.point && <div className="rounded-xl bg-warm-soft px-3.5 py-3 flex flex-col gap-1" data-weekly-point><strong className="text-sm text-warm-dark">À regarder avec {d.first_name}</strong><span className="text-[15px]">{pointText(d.point)}</span>
          <Link className="text-sm font-semibold" href={d.point.href}>{d.point.kind === 'copie' ? 'Revoir la copie' : 'Revoir les exercices'} ›</Link></div>}
        {d.idea && <div className="rounded-xl bg-soft px-3.5 py-3 flex flex-col gap-1"><strong className="text-sm">Une idée</strong><span className="text-[15px]">{d.idea}</span></div>}
      </div>}
    </section>
  );
}
