import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { aiOverview, TASKS, defaultModel, type Task } from '@/lib/ai';
import { Screen } from '@/components/Layout';
import { Tabs } from '@/components/Tabs';
import { RowMenu, MenuPanel } from '@/components/RowMenu';
import { ConfirmButton } from '@/components/ConfirmButton';
import { KeyForm, TaskForm, RunAutoButton, AssignTable, AddKey, TestKey } from './Form';
import { removeKey, retryJobs, deleteJobs } from './actions';
import { sql } from '@/lib/db';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { AutoRefresh } from '@/components/AutoRefresh';

export const metadata = { title: 'IA' };
export const dynamic = 'force-dynamic';

export default async function AiPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  const o = await aiOverview();
  const all = Object.values(o.catalog).map(info => ({ ...info, hint: o.providers[info.id]?.key_hint, models: o.providers[info.id]?.models ?? [] }));
  const providers = all.filter(p => p.hint);   // seuls les fournisseurs enregistrés sont affichés ; « + » pour en ajouter
  // fonctions attribuables : la liste centrale TASKS (une nouvelle fonction y apparaît d'elle-même)
  // les cours (rédaction, relecture, seconde relecture, correction, programme) : toujours Claude par le connecteur (décision du
  // propriétaire, 06/12/2026) ; ne se choisissent donc ici que les fonctions qui portent des données d'élèves
  const tasks = (Object.keys(TASKS) as Task[]).filter(id => TASKS[id].studentData).map(id => ({ id, ...TASKS[id] }));
  const keyed = providers.map(p => ({ id: p.id, name: p.name, eu: p.eu, where: p.where, models: p.models,
    defaults: Object.fromEntries(tasks.map(t => [t.id, defaultModel(p, p.models, t.id)])) }));
  const jobs = await sql<{ id: string; kind: string; status: string; attempts: number; error: string | null; created_at: Date; finished_at: Date | null; started_at: Date | null; progress: string | null; label: string | null }[]>`
    select j.id::text, j.kind, j.status, j.attempts, j.error, j.created_at, j.finished_at, j.started_at, j.progress,
      coalesce(c.title, s.first_name, (select title from courses x join eval_attempts a on a.course_id = x.id where a.id::text = j.payload->>'attemptId')) as label
    from jobs j left join courses c on c.id::text = j.payload->>'courseId' left join students s on s.id::text = j.payload->>'studentId'
    order by j.id desc limit 40`;
  const running = jobs.filter(j => j.status === 'en_attente' || j.status === 'en_cours').length;
  const TABS = [{ id: 'fonctions', label: 'Fonctions' }, { id: 'cles', label: `Clés (${providers.length})` },
    { id: 'taches', label: `Tâches (${running} en cours)` }, { id: 'reglages', label: 'Réglages' }];
  const tab = TABS.find(t => t.id === sp.onglet)?.id ?? 'fonctions';
  const KIND: Record<string, string> = { correction: 'Correction', bilan: 'Bilan', cours: 'Rédaction', relecture: 'Relecture', cours_corrige: 'Correction du cours', relecture_croisee: 'Seconde relecture' };
  const STATUS: Record<string, [string, string]> = { en_attente: ['en attente', 'bg-soft text-ink-2'], en_cours: ['en cours', 'bg-brand-soft text-brand-dark'], fait: ['terminé', 'bg-brand-soft text-brand-dark'], echec: ['échec', 'bg-warm-soft text-warm-dark'] };
  const at = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const jobTip = (j: typeof jobs[number]) => [`Créée le ${at(j.created_at)}`,
    j.status === 'en_cours' && j.started_at ? `en cours depuis ${Math.max(1, Math.round((Date.now() - j.started_at.getTime()) / 60000))} min${j.progress ? ` (${j.progress})` : ''}` : '',
    j.finished_at ? `finie le ${at(j.finished_at)}` : '', j.attempts > 1 ? `tentative ${j.attempts}/3` : '', j.error ? `erreur : ${j.error}` : ''].filter(Boolean).join(' · ');
  return (
    <Screen top={<div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="m-0 text-[22px] font-bold">IA</h1>
        <span className={`pill-xs ${o.enabled ? 'bg-brand-soft text-brand-dark' : 'bg-warm-soft text-warm-dark'}`} data-ai-state
          data-tip={o.enabled ? 'L’IA propose, vous validez. Données d’élèves seulement chez une IA européenne, sauf dérogation.' : 'Rien n’est envoyé (onglet Réglages)'}>{o.enabled ? 'activée' : 'désactivée'}</span>
      </div>
      <Tabs tabs={TABS} current={tab} href={id => `/contenu/ia?onglet=${id}`} />
    </div>}>
      {tab === 'fonctions' && <section className="card max-w-[900px] !py-2" aria-label="Fonctions">
        <AssignTable tasks={tasks} providers={keyed} current={o.tasks} allowNonEu={o.allow_non_eu} problems={o.problems} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2.5 border-t border-soft text-sm" data-task-claude>
          <strong>Cours (rédaction, relecture, seconde relecture, correction, programme)</strong>
          <span className="text-ink-2" data-tip="Aucune donnée d’élève. Chaque étape par un agent Claude séparé ; publication quand les deux relectures et les contrôles de la machine sont verts (Contenu › Connecteur Claude).">Claude (connecteur) · circuit automatique</span>
        </div>
      </section>}

      {tab === 'cles' && <section className="card max-w-[900px] !py-2 flex flex-col" aria-labelledby="cles">
        <h2 id="cles" className="sr-only">Clés</h2>
        {providers.map(p => {
          const used = tasks.filter(t => o.tasks[t.id]?.provider === p.id).map(t => t.label).join(' · ') || 'aucune fonction';
          return (
            <div key={p.id} className="row-line !px-1" data-key-row={p.id}>
              <strong className="flex-1 min-w-0 truncate" data-tip={`Utilisée pour : ${used}`}>{p.name}</strong>
              <span className="row-count hidden sm:inline">clé ✓ {p.hint}</span>
              <span className={`pill-xs ${p.eu ? 'bg-brand-soft text-brand-dark' : 'bg-warm-soft text-warm-dark'}`} data-tip={p.eu ? 'Données traitées dans l’Union européenne' : 'Hors Union européenne : jamais de données d’élèves sans dérogation'}>{p.eu ? 'Europe' : p.where}</span>
              <RowMenu width={360}>
                <MenuPanel label="Tester" keepOpen><TestKey provider={p.id} auto /></MenuPanel>
                <MenuPanel label={p.custom ? 'Changer la clé ou l’adresse' : 'Changer la clé'} keepOpen><KeyForm p={p} /></MenuPanel>
                <form action={removeKey.bind(null, p.id)}><ConfirmButton className="menu-item text-warm-dark" danger confirmLabel="Retirer"
                  message={`Retirer la clé ${p.name} ? Les fonctions qu’il assure n’auront plus d’IA.`}>Retirer</ConfirmButton></form>
              </RowMenu>
            </div>
          );
        })}
        <div className={providers.length ? 'pt-2 border-t border-soft' : ''}><AddKey configured={providers.map(p => p.id)} open={providers.length === 0} /></div>
      </section>}

      {tab === 'taches' && <section className="card max-w-[900px] !py-2 flex flex-col gap-2" aria-label="Tâches en arrière-plan" data-jobs>
        <AutoRefresh active={running > 0} />
        <div className="flex flex-wrap items-center gap-2"><RunAutoButton /></div>
        {jobs.length === 0 ? <span className="text-sm muted py-2">Aucune tâche pour l’instant.</span> : <>
          <BulkBar compact formId="bulk-jobs" noun="tâche" feminine actions={[{ label: 'Relancer', action: retryJobs, tone: 'primary' }, { label: 'Retirer', action: deleteJobs, confirm: 'Retirer {n} de la liste ?' }]} />
          <div className="flex flex-col">
            {jobs.map(j => (
              <div key={j.id} className="row-line !px-1" data-job={j.status}>
                <label className="row-check"><BulkCheck formId="bulk-jobs" value={j.id} label={`tâche ${j.id}`} /></label>
                <strong className="shrink-0 text-[13.5px]">{KIND[j.kind] ?? j.kind}</strong>
                <span className="flex-1 min-w-0 truncate muted text-[13.5px]">{j.label ?? ''}</span>
                <span className={`pill-xs ${STATUS[j.status]?.[1] ?? 'bg-soft'}`} data-tip={jobTip(j)} data-tip-pos="bottom">{STATUS[j.status]?.[0] ?? j.status}</span>
              </div>
            ))}
          </div>
        </>}
      </section>}

      {tab === 'reglages' && <>
        <section className="card max-w-[900px] !py-2" aria-labelledby="reglages">
          <h2 id="reglages" className="sr-only">Réglages</h2>
          <TaskForm enabled={o.enabled} allowNonEu={o.allow_non_eu} retention={o.retention_days} autoCours={o.auto_cours} />
        </section>
        <section className="card max-w-[900px] !py-3 flex flex-col gap-1 text-[13.5px]" aria-label="Protection des données">
          <strong>Protection des données</strong>
          <span>Accord du parent pour chaque enfant · jamais de nom envoyé · chaque envoi consigné.</span>
          <span data-tip="Les offres gratuites peuvent réutiliser les données.">Offres payantes seulement · clés chiffrées, jamais réaffichées.</span>
          <Link href="/confidentialite" className="font-semibold self-start">Page Confidentialité (parents)</Link>
        </section>
      </>}
    </Screen>
  );
}
