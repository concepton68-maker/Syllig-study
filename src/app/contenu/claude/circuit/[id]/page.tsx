import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { ConfirmButton } from '@/components/ConfirmButton';
import { STATUS_LABEL, OPEN, type PipelineStatus } from '@/lib/pipeline';
import type { Review } from '@/lib/course-review';
import { restorePreviousAction } from '../../actions';

export const metadata = { title: 'Circuit d’un cours' };
export const dynamic = 'force-dynamic';

// Circuit d'un cours : une ligne par étape ; le détail d'une relecture se déplie (une ligne par problème, la correction au survol)
const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const STEP: Record<string, string> = { redaction: 'Rédaction', relecture: 'Relecture', relecture_croisee: 'Seconde relecture', controles: 'Contrôles', correction: 'Correction', publication: 'Publication', bloque: 'Bloqué', refus: 'Arrêté', schemas_demande: 'Schémas demandés', schemas: 'Schémas déposés', schemas_refus: 'Dépôt refusé', demande: 'Relecture demandée', autrement_demande: 'Explications « autrement » demandées', autrement: 'Explications « autrement » déposées', autrement_refus: 'Dépôt refusé' };
const GRAV: Record<string, string> = { bloquant: 'text-[#B42318]', important: 'text-warm-dark', mineur: 'muted' };

export default async function CircuitDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('admin');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [p] = await sql<{ course_id: number; title: string; status: PipelineStatus; round: number; max_rounds: number; error: string | null }[]>`
    select p.course_id, c.title, p.status, p.round, p.max_rounds, p.error from course_pipelines p join courses c on c.id = p.course_id where p.id = ${id}`;
  if (!p) notFound();
  const steps = await sql<{ id: string; kind: string; round: number; detail: string | null; at: Date; version: number | null; data: Review | null }[]>`
    select s.id::text, s.kind, s.round, s.detail, s.at, v.version, r.data from pipeline_steps s
    left join course_versions v on v.id = s.version_id left join course_reviews r on r.id = s.review_id where s.pipeline_id = ${id} order by s.at, s.id`;
  const [canRestore] = await sql<{ n: number }[]>`select count(*)::int as n from course_versions where course_id = ${p.course_id} and status = 'archived' and published_at is not null`;
  const open = OPEN.includes(p.status);
  return (
    <Screen top={<PageTitle kicker="Circuit" title={p.title}>
      <Link className="btn" href={`/contenu/cours/${p.course_id}`}>Voir le cours</Link>
      <Link className="btn" href={`/contenu/qualite/${p.course_id}`}>Dossier de preuve</Link>
      {steps.some(s => s.kind === 'correction' || s.kind === 'schemas' || s.kind === 'autrement') && <Link className="btn" href={`/contenu/cours/${p.course_id}/comparer`}>Ce qui a changé</Link>}
      {p.status === 'publie' && canRestore.n > 0 && <form action={restorePreviousAction}><input type="hidden" name="course" value={p.course_id} />
        <ConfirmButton className="btn" message="Revenir à la version publiée d’avant ? Les élèves verront de nouveau l’ancienne version." confirmLabel="Revenir">Revenir à la version d’avant</ConfirmButton></form>}
    </PageTitle>}>
      <section className="card flex flex-col" data-circuit-steps>
        <div className="text-sm pb-2" data-circuit-status><strong>{STATUS_LABEL[p.status]}</strong>{open && p.status !== 'redaction' ? ` · tour ${p.round}/${p.max_rounds}` : ''}{p.error ? <span className="text-warm-dark" data-tip={p.error}> · ⚠ dépôt refusé</span> : ''}</div>
        {steps.length === 0 && <span className="text-sm muted py-1">Aucune étape terminée pour l’instant.</span>}
        {steps.map(s => {
          const head = <><span className="muted tabular-nums w-28 shrink-0">{when(s.at)}</span><strong className="shrink-0">{STEP[s.kind] ?? s.kind}{s.kind === 'relecture' || s.kind === 'relecture_croisee' ? ` ${s.round}` : ''}</strong><span className="truncate muted" data-tip={s.detail ?? undefined}>{s.detail}</span></>;
          return (s.kind === 'relecture' || s.kind === 'relecture_croisee') && s.data?.problemes.length
            ? <details key={s.id} className="border-t border-soft text-sm" data-step={s.kind}>
                <summary className="flex gap-3 py-2 cursor-pointer items-baseline min-w-0">{head}</summary>
                <ul className="m-0 pl-[124px] pb-2 flex flex-col gap-1 list-none">
                  {s.data.problemes.map((x, i) => <li key={i} className="flex gap-2 min-w-0" data-tip={`Correction : ${x.correction}`} data-tip-pos="bottom">
                    <span className={`shrink-0 font-semibold ${GRAV[x.gravite] ?? ''}`}>{x.gravite}</span><span className="shrink-0 muted">{x.ou}</span><span className="truncate">{x.constat}</span></li>)}
                </ul>
              </details>
            : <div key={s.id} className="flex gap-3 py-2 border-t border-soft text-sm items-baseline min-w-0" data-step={s.kind}>{head}</div>;
        })}
      </section>
    </Screen>
  );
}
