import Link from 'next/link';
import { CoursNav } from '@/components/CoursNav';
import { lessonsToCreate } from '@/lib/lesson-count';
import { PageTitle } from '@/components/Shell';
import { ListFilter } from '@/components/ListFilter';
import { requireUser } from '@/lib/auth';
import { Tabs } from '@/components/Tabs';
import { PaneScreen } from '@/components/Layout';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { RowMenu, MenuAction, MenuPanel } from '@/components/RowMenu';
import { AutoRefresh } from '@/components/AutoRefresh';
import { qualityRows, retryCrossReviews, FLAG_DAYS, type QualityRow, type QualityStatus } from '@/lib/quality';
import { recheckAction, relaunchAction, retireAction, schemasAction, altAction } from './actions';
import { SCHEMAS_ACTION, ALT_ACTION, REVIEW_DETAILS, REVIEW_NOTE } from '@/lib/schemas-text';

export const metadata = { title: 'Qualité' };
export const dynamic = 'force-dynamic';

// Qualité des cours (maquette validée le 30/11/2026) : une ligne par cours, une colonne courte par contrôle (détail en infobulle),
// une pastille d'état ; onglets À examiner / Cautionnés / Signalés / Retirés ; dossier de preuve par cours.
const TABS: { id: QualityStatus; label: string }[] = [
  { id: 'examiner', label: 'À examiner' }, { id: 'cautionne', label: 'Cautionnés' }, { id: 'signale', label: 'Signalés' }, { id: 'retire', label: 'Retirés' },
];
const PILL: Record<QualityStatus, [string, string]> = {
  examiner: ['À examiner', 'bg-warm-soft text-warm-dark'], cautionne: ['Cautionné', 'bg-[#E7F8EE] text-[#1B5E3A]'],
  signale: ['Signalé', 'bg-[#FDECEC] text-[#9B1C1C]'], retire: ['Retiré', 'bg-soft text-ink-2'],
};
const OPEN = ['redaction', 'relecture', 'verification', 'correction'];

function cells(r: QualityRow) {
  const counts = (r.calc_detail?.counts ?? {}) as Record<string, number>;
  const calc = !r.calc_ran ? ['·', 'Pas encore contrôlé : « Refaire les contrôles »']
    : r.calc_ok === null ? ['s.o.', `Aucune question de calcul pur${counts.non_verifiables ? ` (${counts.non_verifiables} non vérifiable${counts.non_verifiables > 1 ? 's' : ''} par la machine)` : ''}`]
    : r.calc_ok ? ['✓', `${counts.verifies} calcul${counts.verifies > 1 ? 's' : ''} refait${counts.verifies > 1 ? 's' : ''} par la machine, tous justes${counts.non_verifiables ? ` · ${counts.non_verifiables} non vérifiable${counts.non_verifiables > 1 ? 's' : ''}` : ''}`]
    : [`${counts.faux} ✗`, `${counts.faux} corrigé${counts.faux > 1 ? 's' : ''} faux d’après la machine`];
  const fails = r.coh_detail?.failures ?? [];
  const coh = !r.coh_ran ? ['·', 'Pas encore contrôlé'] : r.coh_ok ? ['✓', 'Format, QCM, barème, sujets équivalents, compétences, doublons : rien à redire']
    : [`${fails.length} ✗`, fails.slice(0, 3).map(f => `${f.ou} : ${f.constat}`).join(' · ') + (fails.length > 3 ? ' …' : '')];
  const okReviews = Number(r.claude_ok === true) + Number(r.cross_ok === true);
  const said = (ok: boolean | null, done: boolean) => !done ? 'pas faite' : ok === true ? 'sans problème' : ok === false ? 'problèmes bloquants ou importants' : 'non faite';
  const crossNote = r.cross_detail?.status === 'non_faite' || r.cross_detail?.status === 'echec' ? ` (${r.cross_detail.reason})` : '';
  const rel = [`${okReviews}/2`, `Relecture Claude : ${said(r.claude_ok, r.claude_ok !== null)} · Seconde relecture : ${said(r.cross_ok, r.cross_ran)}${crossNote}`];
  const use = r.reports + r.flags.length;
  const usage = use ? [`${use} ⚑`, [r.reports ? `${r.reports} signalement${r.reports > 1 ? 's' : ''} ouvert${r.reports > 1 ? 's' : ''}` : '', ...r.flags.map(f => `${f.qid} : ${f.wrong}/${f.total} faux au premier essai`)].filter(Boolean).join(' · ')]
    : ['—', `Aucun signalement ; aucune question à plus de 80 % d’échec (${FLAG_DAYS} jours)`];
  const nf = r.fig_lesson + r.fig_ex + r.fig_eval;
  const fig = [String(nf), nf ? `Leçon ${r.fig_lesson} · exercices ${r.fig_ex} · évaluation ${r.fig_eval}${r.published ? '' : ' (brouillon)'}` : `Aucun schéma${r.published ? ' dans la version en ligne' : ''}`];
  return { calc, coh, rel, usage, fig, figBand: nf === 0 ? 'aucun' : nf <= 2 ? '1-2' : '3+', bad: { calc: r.calc_ok === false, coh: r.coh_ran && !r.coh_ok, rel: okReviews < 2 && (r.claude_ok === false || r.cross_ok === false), use: use > 0 } };
}

export default async function Qualite({ searchParams }: { searchParams: Promise<{ onglet?: string; q?: string; fait?: string; erreur?: string; f_niveau?: string; f_matiere?: string; f_probleme?: string; f_schemas?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  await retryCrossReviews(true).catch(() => 0);   // seconde relecture restée « non faite » : reprise dès qu'une IA est prête
  const all = await qualityRows();
  const q = (sp.q ?? '').trim().slice(0, 100);
  const found = all;
  const tab: QualityStatus = TABS.some(t => t.id === sp.onglet) ? sp.onglet as QualityStatus : 'examiner';
  const rows = found.filter(r => r.status === tab);
  const count = (s: QualityStatus) => found.filter(r => r.status === s).length;
  const self = `/contenu/qualite?${new URLSearchParams({ onglet: tab })}`;
  const busy = all.some(r => r.pipe_status === 'verification');
  const C = ({ v, bad, l }: { v: string[]; bad?: boolean; l: string }) => <span data-l={l} className={`sm:text-center text-[13px] tabular-nums whitespace-nowrap ${bad ? 'text-[#B42318] font-semibold' : 'muted'}`} data-tip={v[1]} data-tip-pos="bottom">{v[0]}</span>;
  return (
    <PaneScreen top={<div className="flex flex-col gap-2" data-qualite>
      <CoursNav lessons={await lessonsToCreate()} current="qualite" />
      <AutoRefresh active={busy} every={15000} />
      <PageTitle kicker="Cours" title={`Qualité · ${all.length} cours`} info="Cours qui ont du contenu, de tous les niveaux : contrôles de la machine, relectures, usage." />
      {sp.fait && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm" data-done>{sp.fait}</p>}
      {sp.erreur && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{sp.erreur}</p>}
      <Tabs label="États" current={tab} href={id => `/contenu/qualite?${new URLSearchParams({ onglet: id })}`}
        tabs={TABS.map(t => ({ id: t.id, label: <>{t.label} <span className="font-normal muted" data-tab-count>{count(t.id)}</span></> }))} />
    </div>}>
      <section className="card !p-0 flex flex-col lg:flex-1 lg:min-h-0 overflow-hidden w-full" aria-label="Cours" data-quality-list>
        {rows.length > 1 && <div className="px-3 pt-3 pb-2 shrink-0 border-b border-line">
          <ListFilter key={tab} listId="quality-list" noun="cours" placeholder="Titre, code" q0={q} sel0={{ niveau: sp.f_niveau ?? '', matiere: sp.f_matiere ?? '', probleme: sp.f_probleme ?? '', schemas: sp.f_schemas ?? '' }}
            facets={[{ key: 'niveau', label: 'Niveau', options: [...new Set(rows.map(r => r.level))].map(id => ({ id })) },
              { key: 'matiere', label: 'Matière', options: [...new Set(rows.map(r => r.subject))].sort().map(id => ({ id })) },
              { key: 'probleme', label: 'Problème', options: [['prog', 'Programme officiel'], ['calc', 'Calculs faux'], ['coh', 'Cohérence'], ['rel', 'Relectures'], ['use', 'Usage (signalé, échecs)'], ['circuit', 'Dans le circuit']].map(([id, label]) => ({ id, label })) },
              { key: 'schemas', label: 'Schémas', options: [['aucun', 'Aucun'], ['1-2', '1 à 2'], ['3+', '3 et plus']].map(([id, label]) => ({ id, label })) }]} />
        </div>}
        <div className="hidden sm:grid q-grid q-head px-3 py-1.5 border-b border-line text-[11px] font-bold uppercase tracking-wide muted shrink-0" aria-hidden="true">
          <span /><span>Cours</span><span className="text-center" data-tip="Rattachement au programme officiel">Prog.</span><span className="text-center" data-tip="Calculs refaits par la machine">Calc.</span>
          <span className="text-center" data-tip="Cohérence du cours">Cohér.</span><span className="text-center" data-tip="Deux relectures indépendantes">Relec.</span><span className="text-center" data-tip="Nombre de schémas (leçon, exercices, évaluation)">Schémas</span><span className="text-center" data-tip="Signalements et taux d’échec">Usage</span><span>État</span><span />
        </div>
        <div id="quality-list" className="flex flex-col lg:flex-1 lg:min-h-0 lg:overflow-y-auto pane">
          {rows.length === 0 && <span className="muted text-sm p-4">Aucun cours dans cet onglet.</span>}
          {rows.map(r => {
            const c = cells(r);
            const inCircuit = !!r.pipe_status && OPEN.includes(r.pipe_status);
            return (
              <div key={r.id} className="q-grid grid items-center px-3 py-1.5 min-h-[44px] border-t border-soft first:border-t-0 text-sm hover:bg-surface-2/60" data-quality-row={r.id} data-title={r.title}
                data-course-item data-text={`${r.code ?? ''} ${r.title} ${r.subject} ${r.level}`} data-f-niveau={r.level} data-f-matiere={r.subject} data-f-schemas={c.figBand}
                data-f-probleme={[r.prog.ok === false && 'prog', c.bad.calc && 'calc', c.bad.coh && 'coh', c.bad.rel && 'rel', c.bad.use && 'use', inCircuit && 'circuit'].filter(Boolean).join('|')}>
                <BulkCheck formId="bulk-qualite" value={r.id} label={r.title} />
                <Link href={`/contenu/qualite/${r.id}`} className="q-title min-w-0 truncate no-underline text-ink font-medium" data-tip={`${r.level} · ${r.subject}${r.code ? ` · ${r.code}` : ''}${r.version ? ` · v${r.version}${r.published ? '' : ' (brouillon)'}` : ''}`} data-tip-pos="bottom">{r.title}</Link>
                <span className="q-cells">
                  <span data-col="prog" className="contents"><C l="Prog." v={[r.prog.ok === true ? '✓' : r.prog.short, r.prog.detail]} bad={r.prog.ok === false} /></span>
                  <span data-col="calc" className="contents"><C l="Calc." v={c.calc} bad={c.bad.calc} /></span>
                  <span data-col="coh" className="contents"><C l="Cohér." v={c.coh} bad={c.bad.coh} /></span>
                  <span data-col="rel" className="contents"><C l="Relec." v={c.rel} bad={c.bad.rel} /></span>
 
                  <span data-col="fig" className="contents"><C l="Schémas" v={c.fig} /></span>
                  <span data-col="use" className="contents"><C l="Usage" v={c.usage} bad={c.bad.use} /></span>
                </span>
                <span className="q-state flex items-center gap-1 min-w-0">
                  <span className={`pill-xs shrink-0 ${PILL[r.status][1]}`} data-quality-status={r.status}
                    data-tip={r.status === 'retire' ? (r.approval_note ?? 'Écarté par le propriétaire') : inCircuit ? `Dans le circuit (${r.pipe_status})` : undefined}>{PILL[r.status][0]}</span>
                  {inCircuit && <span className="pill-xs shrink-0 bg-brand-soft text-brand-dark" data-tip={r.pipe_purpose === 'schemas' ? 'Chez Claude pour des schémas : la version en ligne reste visible' : r.pipe_purpose === 'autrement' ? 'Chez Claude pour les explications « autrement » : la version en ligne reste visible' : 'Dans le circuit : relecture, contrôles ou correction en cours'}>{r.pipe_purpose === 'schemas' ? 'schémas' : r.pipe_purpose === 'autrement' ? 'autrement' : 'circuit'}</span>}
                </span>
                <span className="q-menu justify-self-end"><RowMenu>
                  <Link role="menuitem" className="menu-item" href={`/contenu/qualite/${r.id}`}>Voir le dossier</Link>
                  {r.status !== 'retire' && <MenuAction action={recheckAction} fields={{ ids: r.id, back: self }} label="Refaire les contrôles" />}
                  {r.status !== 'retire' && !inCircuit && <MenuAction action={relaunchAction} fields={{ ids: r.id, back: self }} label="Faire corriger (circuit)" />}
                  {r.status !== 'retire' && <MenuPanel label="Retirer…">
                    <form action={retireAction} className="flex flex-col gap-1.5">
                      <input type="hidden" name="ids" value={r.id} /><input type="hidden" name="back" value={self} />
                      <input className="field !min-h-9 !py-1 text-sm" name="reason" maxLength={300} placeholder="Raison (ex. hors programme)" aria-label="Raison du retrait" required />
                      <button className="btn btn-sm btn-danger self-start" type="submit">Retirer</button>
                    </form>
                  </MenuPanel>}
                </RowMenu></span>
              </div>
            );
          })}
        </div>
        <div className="p-1.5 border-t border-line shrink-0">
          <BulkBar compact formId="bulk-qualite" noun="cours" hidden={{ back: self }}
            children={tab !== 'retire' ? <input className="field !min-h-8 !py-0.5 text-[13px] w-full sm:w-56" name="reason" maxLength={300} placeholder="Raison d’un retrait" aria-label="Raison du retrait" data-bulk-reason /> : undefined}
            actions={tab === 'retire' ? [] : [
              { label: 'Refaire les contrôles', action: recheckAction, tone: 'primary' },
              { ...SCHEMAS_ACTION, action: schemasAction },
              { ...ALT_ACTION, action: altAction },
              { label: 'Faire corriger', action: relaunchAction, confirm: 'Faire corriger {n} par le circuit ? Relecture de la version actuelle, signalements compris.', details: REVIEW_DETAILS, ...REVIEW_NOTE },
              { label: 'Retirer', action: retireAction, tone: 'danger', confirm: 'Retirer {n} ? Ils ne seront plus visibles pour les élèves, et plus rien ne se rédige ni ne se relit.' },
            ]} />
        </div>
      </section>
    </PaneScreen>
  );
}
