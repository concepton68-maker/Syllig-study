import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { Screen } from '@/components/Layout';
import { PageTitle } from '@/components/Shell';
import { Tabs } from '@/components/Tabs';
import { RowMenu, MenuPanel } from '@/components/RowMenu';
import { questionFlags, REASON, FLAG_DAYS, FLAG_MIN_ANSWERS, courseProgramme, APPROVAL_LABEL, type Approval } from '@/lib/quality';
import type { CheckItem, CheckResult } from '@/lib/course-checks';
import type { Review } from '@/lib/course-review';
import { relaunchAction, retireAction, recheckAction } from '../actions';
import { NoteField } from '@/components/NoteField';

export const metadata = { title: 'Dossier de preuve' };
export const dynamic = 'force-dynamic';

// Dossier de preuve d'un cours (maquette validée le 30/11/2026) : un onglet par contrôle, une ligne par élément, détail en infobulle
const TABS = [
  { id: 'programme', label: 'Programme officiel' }, { id: 'calculs', label: 'Calculs' }, { id: 'coherence', label: 'Cohérence' },
  { id: 'relectures', label: 'Relectures' }, { id: 'usage', label: 'Usage' }, { id: 'historique', label: 'Historique' },
] as const;
type Tab = typeof TABS[number]['id'];
const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const GRAV: Record<string, string> = { bloquant: 'text-[#B42318]', important: 'text-warm-dark', mineur: 'muted' };
const PLACE: Record<string, string> = { exercices: 'Exercices', evaluation: 'Évaluation', revision: 'Révision' };
type Check = { kind: string; ok: boolean | null; detail: CheckResult & { status?: string; reason?: string; review_id?: string; provider?: string }; at: Date; version_id: string };

const Line = ({ children, tip, attrs }: { children: React.ReactNode; tip?: string; attrs?: Record<string, string> }) =>
  <div className="flex items-baseline gap-3 py-2 border-t border-soft first:border-t-0 text-sm min-w-0" data-tip={tip} data-tip-pos="bottom" {...attrs}>{children}</div>;
const Verdict = ({ ok, none = 'sans objet' }: { ok: boolean | null | undefined; none?: string }) =>
  <span className={`pill-xs shrink-0 ${ok === true ? 'bg-[#E7F8EE] text-[#1B5E3A]' : ok === false ? 'bg-[#FDECEC] text-[#9B1C1C]' : 'bg-soft text-ink-2'}`}>{ok === true ? 'bon' : ok === false ? 'à corriger' : none}</span>;

export default async function Dossier({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; fait?: string; erreur?: string }> }) {
  await requireUser('admin');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const sp = await searchParams;
  const tab: Tab = TABS.some(t => t.id === sp.onglet) ? sp.onglet as Tab : 'calculs';
  const [c] = await sql<{ id: number; title: string; code: string | null; level: string; subject: string; chapter: string; approval: Approval; approval_note: string | null }[]>`
    select c.id, c.title, c.code, l.name as level, s.name as subject, ch.name as chapter, a.approval, c.approval_note
    from courses c join course_approval a on a.id = c.id join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join levels l on l.code = s.level_code where c.id = ${id}`;
  if (!c) notFound();
  const versions = await sql<{ id: string; version: number; status: string; source_name: string | null; created_at: Date; published_at: Date | null }[]>`
    select id, version, status, source_name, imported_at as created_at, published_at from course_versions where course_id = ${id} order by version desc`;
  const cur = versions.find(v => v.status === 'published') ?? versions.find(v => v.status === 'draft') ?? null;
  const checks = await sql<Check[]>`select kind, ok, detail, at, version_id from course_checks where course_id = ${id} order by at desc`;
  const last = (kind: string) => cur ? checks.find(k => k.version_id === cur.id && k.kind === kind) : undefined;
  const calc = last('calculs'), coh = last('coherence'), cross = last('relecture_croisee');
  const [curDoc] = cur ? await sql<{ attendus: unknown }[]>`select document->'attendus' as attendus from course_versions where id = ${cur.id}` : [];
  const prog = await courseProgramme(id, curDoc ? { attendus: curDoc.attendus } : null);
  const reviews = cur ? await sql<{ id: string; kind: string; provider: string; model: string; data: Review; created_at: Date }[]>`
    select id, kind, provider, model, data, created_at from course_reviews where version_id = ${cur.id} order by created_at desc` : [];
  const claude = reviews.find(r => r.kind === 'relecture');
  const allReviews = await sql<{ id: string; version_id: string; kind: string; provider: string; model: string; data: Review; created_at: Date }[]>`
    select id, version_id, kind, provider, model, data, created_at from course_reviews where course_id = ${id} order by created_at desc`;
  const crossReview = cross?.detail.review_id ? reviews.find(r => r.id === cross.detail.review_id) : reviews.find(r => r.kind === 'croisee');
  const reports = await sql<{ id: number; place: string; question_id: string; reason: string; note: string | null; role: string; status: string; created_at: Date; version: number | null }[]>`
    select r.id, r.place, r.question_id, r.reason, r.note, r.role, r.status, r.created_at, v.version from course_reports r left join course_versions v on v.id = r.version_id
    where r.course_id = ${id} order by r.status = 'ouvert' desc, r.created_at desc limit 200`;
  const flags = (await questionFlags([id])).get(id) ?? [];
  const [pipe] = await sql<{ id: string; status: string }[]>`select id::text, status from course_pipelines where course_id = ${id} order by id desc limit 1`;
  const inCircuit = !!pipe && ['redaction', 'relecture', 'verification', 'correction'].includes(pipe.status);
  const self = `/contenu/qualite/${id}?onglet=${tab}`;
  const items = (xs: CheckItem[] | undefined, attr: string) => (xs ?? []).map((x, i) => <Line key={i} tip={x.constat} attrs={{ [attr]: '' }}><span className="shrink-0 muted w-44 truncate">{x.ou}</span><span className="truncate">{x.constat}</span></Line>);
  const reviewCol = (title: string, r: typeof claude, extra?: string) => (
    <section className="card !p-3 flex flex-col min-w-0" data-review-col={title}>
      <div className="flex items-center gap-2 pb-1.5"><strong className="text-sm">{title}</strong>
        {r ? <Verdict ok={!r.data.problemes.some(x => x.gravite !== 'mineur')} /> : <span className="pill-xs bg-soft text-ink-2" data-tip={extra}>{extra ? 'non faite' : 'pas faite'}</span>}
        {r && <span className="muted text-xs truncate" data-tip={`${r.provider} · ${r.model} · ${when(r.created_at)}`}>{r.provider === 'claude-connecteur' ? 'Claude (agent)' : r.provider}</span>}</div>
      {r && r.data.problemes.length === 0 && <span className="text-sm muted py-1">Aucun problème relevé.</span>}
      {r?.data.problemes.map((x, i) => <Line key={i} tip={`${x.constat} → ${x.correction}`} attrs={{ 'data-problem': x.gravite }}>
        <span className={`shrink-0 font-semibold w-[70px] ${GRAV[x.gravite] ?? ''}`}>{x.gravite}</span><span className="shrink-0 muted max-w-[35%] truncate">{x.ou}</span><span className="truncate">{x.constat}</span></Line>)}
      {r?.data.synthese && <span className="text-xs muted pt-1.5 truncate" data-tip={r.data.synthese}>{r.data.synthese}</span>}
    </section>
  );
  return (
    <Screen top={<div className="flex flex-col gap-2">
      <PageTitle kicker={`Qualité · ${c.level} · ${c.subject}`} title={c.title} sub={<span className="text-sm" data-dossier-head>{c.code ?? '—'}{cur ? ` · v${cur.version}${cur.status === 'published' ? ' publiée' : ' (brouillon)'}` : ' · sans contenu'} · {APPROVAL_LABEL[c.approval]}{c.approval_note ? ` (${c.approval_note})` : ''}</span>}>
        <Link className="btn btn-sm" href="/contenu/qualite">‹ Qualité</Link>
        {c.approval === 'retenu' && cur && <form action={recheckAction}><input type="hidden" name="ids" value={id} /><input type="hidden" name="back" value={self} /><button className="btn btn-sm" type="submit">Refaire les contrôles</button></form>}
        {c.approval === 'retenu' && !inCircuit && <details className="relative" data-review-panel>
          <summary className="btn btn-sm btn-primary list-none cursor-pointer">Faire corriger (circuit)</summary>
          <form action={relaunchAction} className="absolute right-0 z-30 mt-1.5 w-[min(420px,85vw)] card shadow-lg flex flex-col gap-2" data-review-note><input type="hidden" name="ids" value={id} /><input type="hidden" name="back" value={self} />
            <NoteField id="note-dossier" placeholder="ex. « Exercice 6 : prendre le rat au lieu du cheval »" />
            <span className="text-xs muted">Relecture de la version actuelle (signalements compris) par deux relecteurs, puis correction si besoin ; chaque point de la précision est vérifié. Le cours reste en ligne.</span>
            <button className="btn btn-sm btn-primary self-start" type="submit" data-review-send>Faire corriger</button>
          </form>
        </details>}
        {inCircuit && <Link className="btn btn-sm" href={`/contenu/claude/circuit/${pipe.id}`}>Dans le circuit</Link>}
        {c.approval !== 'ecarte' && <span data-retire><RowMenu trigger="Retirer" triggerClass="btn btn-sm btn-danger" width={320}>
          <MenuPanel label="Retirer le cours">
            <form action={retireAction} className="flex flex-col gap-1.5">
              <input type="hidden" name="ids" value={id} /><input type="hidden" name="back" value={self} />
              <input className="field !min-h-9 !py-1 text-sm" name="reason" maxLength={300} placeholder="Raison (ex. hors programme)" aria-label="Raison du retrait" required />
              <span className="text-xs muted">Plus visible pour les élèves ; plus rien ne se rédige ni ne se relit.</span>
              <button className="btn btn-sm btn-danger self-start" type="submit">Retirer</button>
            </form>
          </MenuPanel>
        </RowMenu></span>}
      </PageTitle>
      {sp.fait && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm" data-done>{sp.fait}</p>}
      {sp.erreur && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{sp.erreur}</p>}
      <Tabs label="Contrôles" current={tab} href={t => `/contenu/qualite/${id}?onglet=${t}`} tabs={TABS.map(t => ({ id: t.id, label: t.label }))} />
    </div>}>
      <div className="max-w-[1000px] w-full flex flex-col gap-3" data-dossier={tab}>
        {tab === 'programme' && <section className="card !p-3 text-sm" data-programme>
          {prog && <Line tip={prog.detail}><Verdict ok={prog.ok} none={prog.motif === 'source non lue' ? 'texte non lu' : 'non rattaché'} />
            <span className="truncate">{prog.ok === true ? `${prog.attendus.length} attendu${prog.attendus.length > 1 ? 's' : ''} du programme officiel` : prog.detail}</span>
            <span className="muted ml-auto shrink-0 text-xs" data-tip={prog.origin === 'cours' ? 'Déclarés dans le cours (champ « attendus »), vérifiés par la machine' : 'Rattachement prévu au programme (content/<niveau>/rattachement.json) ; les relecteurs vérifient que le cours les traite'}>{prog.origin === 'cours' ? 'déclarés par le cours' : prog.origin ? 'rattachement prévu' : ''}</span></Line>}
          {prog?.attendus.map(a => <Line key={a.id} tip={`${a.texte} — ${a.ou}${a.source ? ` · ${a.source.reference} (lu le ${a.source.lu_le.split('-').reverse().join('/')})` : ''}`} attrs={{ 'data-attendu': a.id }}>
            <span className="shrink-0 muted w-32 tabular-nums">{a.id}</span><span className="truncate">{a.texte}</span>
            {a.source && <a className="ml-auto shrink-0 text-xs" href={a.source.url} target="_blank" rel="noreferrer">texte officiel</a>}</Line>)}
          {prog?.unknown.map(u => <Line key={u} attrs={{ 'data-attendu-inconnu': u }}><span className="shrink-0 w-32 text-[#B42318] font-semibold">{u}</span><span className="truncate">introuvable dans le texte officiel du niveau</span></Line>)}
        </section>}
        {tab === 'calculs' && <section className="card !p-3 flex flex-col" data-calculs>
          {!calc ? <span className="text-sm muted">Pas encore contrôlé : « Refaire les contrôles ».</span> : <>
            <Line tip={`Contrôle du ${when(calc.at)}`}><Verdict ok={calc.ok} /><span>{calc.detail.counts.verifies} calcul{calc.detail.counts.verifies > 1 ? 's' : ''} refait{calc.detail.counts.verifies > 1 ? 's' : ''} par la machine · {calc.detail.counts.faux} faux · {calc.detail.counts.non_verifiables} non vérifiable{calc.detail.counts.non_verifiables > 1 ? 's' : ''}</span><span className="muted ml-auto shrink-0 text-xs">{when(calc.at)}</span></Line>
            {items(calc.detail.failures, 'data-calc-fail')}
            {(calc.detail.proofs?.length ?? 0) > 0 && <details className="border-t border-soft text-sm"><summary className="py-2 cursor-pointer">Calculs refaits ({calc.detail.proofs!.length})</summary>{items(calc.detail.proofs, 'data-calc-proof')}</details>}
            {calc.detail.notes.length > 0 && <details className="border-t border-soft text-sm"><summary className="py-2 cursor-pointer">Non vérifiables par la machine ({calc.detail.notes.length})</summary>{items(calc.detail.notes, 'data-calc-nv')}</details>}
          </>}
        </section>}
        {tab === 'coherence' && <section className="card !p-3 flex flex-col" data-coherence>
          {!coh ? <span className="text-sm muted">Pas encore contrôlé : « Refaire les contrôles ».</span> : <>
            <Line><Verdict ok={coh.ok} /><span>{coh.detail.failures.length ? `${coh.detail.failures.length} écart${coh.detail.failures.length > 1 ? 's' : ''}` : 'Format, QCM, barème, sujets équivalents, compétences, doublons : rien à redire'}</span><span className="muted ml-auto shrink-0 text-xs">{when(coh.at)}</span></Line>
            {items(coh.detail.failures, 'data-coh-fail')}
            {coh.detail.notes.length > 0 && <details className="border-t border-soft text-sm"><summary className="py-2 cursor-pointer" data-tip="Fait mesuré, sans jugement : mots par phrase en moyenne, partie par partie">Longueur des phrases ({coh.detail.notes.length})</summary>{items(coh.detail.notes, 'data-coh-note')}</details>}
          </>}
        </section>}
        {tab === 'relectures' && <div className="grid gap-3 md:grid-cols-2" data-relectures>
          {reviewCol('Relecture (Claude)', claude)}
          {reviewCol('Seconde relecture', crossReview, cross && cross.ok === null ? cross.detail.reason : undefined)}
        </div>}
        {tab === 'usage' && <section className="card !p-3 flex flex-col" data-usage>
          <span className="text-xs muted pb-1" data-tip={`Une question est signalée quand au moins ${FLAG_MIN_ANSWERS} élèves y ont répondu une première fois sur les ${FLAG_DAYS} derniers jours et que plus de 80 % de ces premières réponses sont fausses.`}>Signalements et questions au taux d’échec anormal ({FLAG_DAYS} jours)</span>
          {reports.length === 0 && flags.length === 0 && <span className="text-sm muted py-1">Rien à signaler.</span>}
          {flags.map(f => <Line key={`${f.place}${f.qid}`} attrs={{ 'data-flag': f.qid }}><span className="pill-xs shrink-0 bg-[#FDECEC] text-[#9B1C1C]">échec</span><span className="shrink-0 muted">{PLACE[f.place]} · {f.qid}</span><span>{f.wrong} faux sur {f.total} au premier essai</span></Line>)}
          {reports.map(r => <Line key={r.id} tip={r.note ?? undefined} attrs={{ 'data-report': r.status }}>
            <span className={`pill-xs shrink-0 ${r.status === 'ouvert' ? 'bg-warm-soft text-warm-dark' : 'bg-soft text-ink-2'}`}>{r.status === 'ouvert' ? 'ouvert' : 'traité'}</span>
            <span className="shrink-0 muted">{PLACE[r.place] ?? r.place} · {r.question_id}</span><span className="truncate">{REASON[r.reason] ?? r.reason}{r.note ? ' · …' : ''}</span>
            <span className="muted ml-auto shrink-0 text-xs">{r.role === 'parent' ? 'parent' : 'élève'}{r.version ? ` · v${r.version}` : ''} · {when(r.created_at)}</span></Line>)}
        </section>}
        {tab === 'historique' && <section className="card !p-3 flex flex-col" data-historique>
          {versions.length === 0 && <span className="text-sm muted">Aucune version.</span>}
          {versions.map(v => {
            const ks = checks.filter(k => k.version_id === v.id);
            const rs = allReviews.filter(r => r.version_id === v.id);
            return <details key={v.id} className="border-t border-soft first:border-t-0 text-sm" open={v.id === cur?.id} data-version={v.version}>
              <summary className="flex items-baseline gap-3 py-2 cursor-pointer min-w-0"><strong className="shrink-0">v{v.version}</strong>
                <span className="shrink-0 muted">{v.status === 'published' ? 'publiée' : v.status === 'draft' ? 'brouillon' : 'archivée'}</span>
                <span className="truncate muted" data-tip={v.source_name ?? undefined}>{v.source_name}</span><span className="ml-auto shrink-0 muted text-xs">{when(v.published_at ?? v.created_at)}</span></summary>
              <div className="pl-6 pb-1">
                {ks.length === 0 && rs.length === 0 && <span className="text-xs muted">Aucun contrôle sur cette version.</span>}
                {rs.map(r => <Line key={r.id} tip={r.data.synthese} attrs={{ 'data-check': r.kind }}><span className="shrink-0 w-36">{r.kind === 'croisee' ? 'Seconde relecture' : 'Relecture'}</span><Verdict ok={!r.data.problemes.some(x => x.gravite !== 'mineur')} /><span className="truncate muted text-xs">{r.provider === 'claude-connecteur' ? 'Claude (agent)' : `${r.provider} · ${r.model}`}</span><span className="ml-auto muted text-xs shrink-0">{when(r.created_at)}</span></Line>)}
                {ks.filter(k => k.kind !== 'relecture_croisee' || k.ok === null).map((k, i) => <Line key={i} tip={k.kind === 'relecture_croisee' ? (k.detail.reason ?? k.detail.provider) : undefined} attrs={{ 'data-check': k.kind }}><span className="shrink-0 w-36">{k.kind === 'calculs' ? 'Calculs' : k.kind === 'coherence' ? 'Cohérence' : 'Seconde relecture'}</span><Verdict ok={k.ok} none={k.kind === 'relecture_croisee' ? 'non faite' : 'sans objet'} /><span className="ml-auto muted text-xs shrink-0">{when(k.at)}</span></Line>)}
              </div>
            </details>;
          })}
        </section>}
      </div>
    </Screen>
  );
}
