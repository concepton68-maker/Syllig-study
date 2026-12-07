import Link from 'next/link';
import { CoursNav } from '@/components/CoursNav';
import { lessonsToCreate } from '@/lib/lesson-count';
import { CoverageBar, CoverageLegend } from '@/components/CoverageBar';
import { levelCoverage } from '@/lib/coverage-stats';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { RowMenu, MenuAction } from '@/components/RowMenu';
import { cookies } from 'next/headers';
import { ListFilter } from '@/components/ListFilter';
import { ConfirmButton } from '@/components/ConfirmButton';
import { AutoRefresh } from '@/components/AutoRefresh';
import { STAGES, STEPS, tunnelRows, courseThread, type Stage, type TunnelRow } from '@/lib/tunnel';
import { LevelTabs, LevelSearch } from './LevelSelect';
import { LEVEL_COOKIE } from './level-cookie';
import { NoteField } from '@/components/NoteField';
import { retainAction, rejectAction, orderAction, writeAction, undecideAction, stopAction, relaunchAction, publishAction, schemasAction, altAction } from './actions';
import { altStats, altNote, ALT_DAYS, ALT_HIGH } from '@/lib/alt-stats';
import { SCHEMAS_ACTION, ALT_ACTION, REVIEW_DETAILS, REVIEW_NOTE } from '@/lib/schemas-text';
import type { BulkAction } from '@/components/Bulk';
import { courseStats, shownAvg, shownPct, FRAGILE, RATING_DAYS, ratingNote, VERDICT, REASONS, MIN_STUDENTS, type Verdict } from '@/lib/ratings';

export const metadata = { title: 'Cours' };
export const dynamic = 'force-dynamic';

// Tunnel des cours (maquette validée le 06/12/2026, RM-CRS-030) : la seule page qui dit où en est chaque cours et quoi faire.
const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
type View = Stage | 'ecarte';
const uniq = (v: string[]) => [...new Set(v.filter(Boolean))].map(id => ({ id }));
// situation d'un cours sans les numéros (version, nombre d'erreurs), pour le filtre
const situation = (now: string) => now.replace(/ · v\d+/g, '').replace(/ \(tour \d+\)/g, '').replace(/\b\d+ /g, '').trim();
// RM-CRS-035 : faire écrire en un geste (retenir + commander), et revenir sur un « Retenir » sans rien désactiver ni supprimer
const WRITE: BulkAction = { label: 'Faire écrire par Claude', action: writeAction, tone: 'primary', confirm: 'Faire écrire {n} par Claude ? Ils sont retenus, puis rédaction, deux relectures, correction et publication si tout est vert. Rien d’autre n’est commandé.' };
const UNDECIDE: BulkAction = { label: 'Remettre à décider', action: undecideAction, confirm: 'Remettre {n} à décider ? Rien n’est désactivé ni supprimé ; un cours déjà écrit ou chez Claude reste retenu.' };
const REJECT: BulkAction = { label: 'Écarter', action: rejectAction, tone: 'danger', confirm: 'Écarter {n} ? Ils ne seront ni rédigés, ni relus, ni montrés aux élèves.' };
const SEARCH_ACTIONS: BulkAction[] = [WRITE, UNDECIDE, REJECT];
const ACTIONS: Record<View, BulkAction[]> = {
  'feu-vert': [WRITE, { label: 'Retenir sans commander', action: retainAction }, REJECT],
  commander: [WRITE, UNDECIDE, REJECT],
  claude: [{ label: 'Arrêter', action: stopAction, tone: 'danger', confirm: 'Arrêter le circuit de {n} ? Claude n’y travaillera plus.' }],
  trancher: [{ label: 'Publier', action: publishAction, tone: 'primary', confirm: 'Publier {n} ? Les élèves les verront aussitôt.' },
    { label: 'Relancer un tour', action: relaunchAction, confirm: 'Relancer {n} pour un tour de plus (nouvelle relecture par Claude) ?' },
    { label: 'Écarter', action: rejectAction, tone: 'danger', confirm: 'Écarter {n} ? Ils ne seront plus montrés aux élèves.' }],
  'en-ligne': [{ ...SCHEMAS_ACTION, action: schemasAction }, { ...ALT_ACTION, action: altAction }, { label: 'Faire relire par Claude', action: orderAction, confirm: 'Faire relire {n} par Claude ?', details: REVIEW_DETAILS, ...REVIEW_NOTE }],
  ecarte: [{ label: 'Retenir', action: retainAction, tone: 'primary' }, UNDECIDE],
};
const STAGE_NAME: Record<View, string> = { ...Object.fromEntries(STAGES.map(x => [x.id, x.label])) as Record<Stage, string>, ecarte: 'Écarté' };
const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// dates à l'heure de Paris : courte dans la liste, entière en infobulle
const short = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const full = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function Dots({ step }: { step: number }) {
  if (step < 0) return <span className="w-[98px] shrink-0 hidden sm:block" />;
  return (
    <span className="hidden sm:inline-flex gap-[3px] shrink-0" aria-label={step >= STEPS.length ? 'Circuit terminé' : `Étape ${step + 1} sur ${STEPS.length} : ${STEPS[step]}`} data-tip={STEPS.map((s, i) => `${i < step ? '✓' : i === step ? '•' : '○'} ${s}`).join('  ')}>
      {STEPS.map((_, i) => <span key={i} className={`w-[17px] h-1.5 rounded-full ${i < step ? 'bg-brand' : i === step ? 'bg-brand-mid' : 'bg-soft'}`} />)}
    </span>
  );
}

// « Faire écrire par Claude » : pas encore en ligne ni chez Claude (À décider, retenu pas commandé, écarté)
const writable = (r: TunnelRow) => r.stage === 'feu-vert' || (r.stage === 'commander' && r.empty) || (r.stage === 'ecarte' && !r.published);
const Hidden = ({ h }: { h: Record<string, string | number> }) => <>{Object.entries(h).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;

export default async function Tunnel({ searchParams }: { searchParams: Promise<{ niveau?: string; etape?: string; cours?: string; signales?: string; fait?: string; erreur?: string; tri?: string; q?: string; f_matiere?: string; f_chapitre?: string; f_situation?: string; avis?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  // niveaux en onglets, chacun avec son nombre de cours (non écartés) ; la page rouvre sur le dernier niveau choisi (RM-CRS-037)
  const levels = await sql<{ code: string; name: string; n: number }[]>`select l.code, l.name,
      (select count(*)::int from subjects s join chapters ch on ch.subject_id = s.id join courses c on c.chapter_id = ch.id join course_approval a on a.id = c.id
        where s.level_code = l.code and c.removed_at is null and ch.removed_at is null and s.removed_at is null and a.approval <> 'ecarte') as n
    from levels l where l.removed_at is null
    and exists (select 1 from subjects s join chapters ch on ch.subject_id = s.id join courses c on c.chapter_id = ch.id where s.level_code = l.code and c.removed_at is null)
    order by l.position, l.name`;
  const saved = (await cookies()).get(LEVEL_COOKIE)?.value;
  const level = levels.find(l => l.code === sp.niveau) ?? levels.find(l => l.code === saved) ?? levels[0];
  const q = (sp.q ?? '').trim();
  const searching = q.length > 0;   // recherche sur tout le niveau, toutes les étapes (RM-CRS-036)
  if (!level) return <Screen top={<PageTitle kicker="Cours" title="Aucun cours" />}><p className="muted">Ajoutez d’abord un niveau dans Programmes.</p></Screen>;
  const rows = await tunnelRows(level.code);
  const cov = await levelCoverage(level.code);
  const by = (s: View) => rows.filter(r => r.stage === s);
  const count = Object.fromEntries([...STAGES.map(s => s.id), 'ecarte'].map(s => [s, by(s as View).length])) as Record<View, number>;
  const views: View[] = [...STAGES.map(s => s.id), 'ecarte'];
  const stage: View = views.includes(sp.etape as View) ? sp.etape as View
    : count.trancher ? 'trancher' : count['feu-vert'] ? 'feu-vert' : count.claude ? 'claude' : count.commander ? 'commander' : 'en-ligne';
  // date de sortie (RM-CRS-031) : seulement sur les cours écrits — En ligne « Sorti le » (version visible), À trancher « Déposé le » (brouillon)
  const dated = !searching && (stage === 'en-ligne' || stage === 'trancher');
  const dateOf = (r: TunnelRow) => stage === 'en-ligne' ? r.published_at : r.draft_at;
  const recent = dated && sp.tri === 'sortie';
  const words = norm(q).split(/\s+/).filter(Boolean);
  // avis des élèves croisés avec leurs résultats (RM-CRS-038), cours en ligne seulement ; rien conclu sous 8 élèves différents
  const stats = await courseStats(rows.filter(r => r.published).map(r => r.id));
  const verdict = (id: number): Verdict => stats.get(id)?.verdict ?? 'trop_tot';
  const unclear = rows.filter(r => r.stage === 'en-ligne' && verdict(r.id) === 'peu_clair');
  const tricky = rows.filter(r => r.stage === 'en-ligne' && verdict(r.id) === 'trompeur');
  const avis = sp.avis === 'peu_clair' || sp.avis === 'trompeur' ? sp.avis : null;
  const list = (searching ? rows.filter(r => words.every(w => norm(`${r.code ?? ''} ${r.title} ${r.chapter} ${r.subject}`).includes(w)))
    : by(stage).filter(r => !(stage === 'en-ligne' && sp.signales) || r.reports > 0).filter(r => !(stage === 'en-ligne' && avis) || verdict(r.id) === avis))
    .sort((a, b) => recent ? (dateOf(b)?.getTime() ?? 0) - (dateOf(a)?.getTime() ?? 0) : 0);
  const sel: TunnelRow | undefined = rows.find(r => String(r.id) === sp.cours) ?? list[0];
  const thread = sel ? await courseThread(sel) : [];
  const altParts = sel?.published ? await altStats(sel.id) : null;   // « Explique-moi autrement » ouvert, par partie (RM-CRS-043)
  const toOrder = rows.filter(r => r.stage === 'commander' && r.empty);
  const reported = rows.filter(r => r.stage === 'en-ligne' && r.reports > 0);
  const href = (p: Record<string, string>) => `/contenu/tunnel?${new URLSearchParams({ niveau: level.code, etape: stage, ...(searching ? { q } : {}), ...(recent ? { tri: 'sortie' } : {}), ...p })}`;
  const stageHref = (p: Record<string, string>) => `/contenu/tunnel?${new URLSearchParams({ niveau: level.code, ...p })}`;
  const here = (etape: string) => !searching && stage === etape;
  const formHidden = { niveau: level.code, etape: stage, ...(searching ? { q } : {}) };
  // cadre « À faire » (RM-CRS-035) : chaque point mène à sa liste, où l'on coche ce qu'on veut ; plus aucun envoi en masse en un clic
  const todo = [
    count['feu-vert'] > 0 && { id: 'feu-vert', title: `${count['feu-vert']} cours à décider`, sub: 'retenir ou écarter', go: stageHref({ etape: 'feu-vert' }), on: here('feu-vert') },
    toOrder.length > 0 && { id: 'commander', title: `${toOrder.length} cours retenu${toOrder.length > 1 ? 's' : ''}, pas encore commandé${toOrder.length > 1 ? 's' : ''}`, sub: 'cochez ceux à faire écrire', go: stageHref({ etape: 'commander' }), on: here('commander') },
    count.trancher > 0 && { id: 'trancher', title: `Trancher ${count.trancher} cours`, sub: 'prêts à publier, ou encore des erreurs après plusieurs tours : publier, relancer ou écarter', go: stageHref({ etape: 'trancher' }), on: here('trancher') },
    unclear.length > 0 && { id: 'peu-clairs', title: `${unclear.length} cours peu clair${unclear.length > 1 ? 's' : ''} d’après les élèves`, sub: 'mal notés et mal réussis : à faire relire', go: stageHref({ etape: 'en-ligne', avis: 'peu_clair' }), on: here('en-ligne') && avis === 'peu_clair' },
    tricky.length > 0 && { id: 'trompeurs', title: `${tricky.length} cours trompeusement facile${tricky.length > 1 ? 's' : ''}`, sub: 'bien notés, mais mal réussis', go: stageHref({ etape: 'en-ligne', avis: 'trompeur' }), on: here('en-ligne') && avis === 'trompeur' },
    reported.length > 0 && { id: 'signales', title: `${reported.length} cours avec une erreur signalée`, sub: 'par un élève ou un parent : à faire relire', go: stageHref({ etape: 'en-ligne', signales: '1' }), on: here('en-ligne') && !!sp.signales },
  ].filter(Boolean) as { id: string; title: string; sub: string; go: string; on: boolean }[];
  const HELP: Record<View, string> = {
    'feu-vert': 'Cochez des cours. « Faire écrire par Claude » : il l’écrit, le fait relire deux fois et le met en ligne si tout est bon. Écarter : jamais écrit ni montré aux élèves.',
    commander: 'Retenus, pas encore écrits. Cochez ceux à faire écrire : seuls ceux-là partent chez Claude.',
    claude: 'Claude écrit, relit et corrige seul, à chaque passage (toutes les heures). Rien à faire.',
    trancher: 'Prêt à publier : les deux relectures sont bonnes, publiez. Bloqué : encore des erreurs après plusieurs tours, relancez un tour ou écartez.',
    'en-ligne': 'Ce que voient les élèves. Une erreur signalée : « Faire relire par Claude », le cours reste visible pendant ce temps.',
    ecarte: 'Jamais écrits ni montrés aux élèves. « Retenir » les remet dans le circuit.',
  };
  const SEARCH_HELP = 'Recherche dans tout le niveau, toutes les étapes. Chaque ligne dit où en est le cours.';
  const stageName = stage === 'ecarte' ? 'Écartés' : STAGES.find(s => s.id === stage)!.label;
  const num = STAGES.findIndex(s => s.id === stage) + 1;

  return (
    <Screen top={<div className="flex flex-col gap-3">
      <CoursNav lessons={await lessonsToCreate()} current="avancement" niveau={level.code} />
      <PageTitle kicker="Cours" title={`${level.name} · ${rows.length - count.ecarte} cours`}>
        {/* une seule porte (RM-AFF-020) : ce qui sert rarement, rangé dans le « ⋯ » de la page (3 entrées) */}
        <RowMenu label="Autres actions sur les cours" width={300}>
          <Link role="menuitem" className="menu-item" href="/contenu/tunnel/reglages" data-page-menu="reglages">Réglages du circuit</Link>
          <Link role="menuitem" className="menu-item" href={`/contenu/programmes?niveau=${level.code}`} data-page-menu="programmes">Programme de la {level.name} (retenir, écarter, remettre à décider)</Link>
          <Link role="menuitem" className="menu-item" href="/contenu/catalogue" data-page-menu="catalogue">Travailler sans le connecteur (fichiers)</Link>
        </RowMenu>
      </PageTitle>
      {levels.length > 1 && <LevelTabs levels={levels} current={level.code} />}
    </div>}>
      {cov && <section aria-label="Couverture du programme" className="card !py-3 grid sm:grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 items-center" data-coverage>
        <Link href={`/contenu/qualite/couverture?niveau=${level.code}`} className="no-underline text-ink flex flex-col">
          <strong className="text-[40px] leading-none tracking-tight tabular-nums" data-cov-written>{cov.total.ecrit} %</strong>
          <span className="text-[14px] font-semibold muted mt-1">du programme écrit</span>
        </Link>
        <div className="flex flex-col gap-1.5 min-w-0">
          <CoverageBar s={cov.total} label={`Couverture du programme de ${level.name}`} />
          <CoverageLegend s={cov.total} />
        </div>
        <span className="sm:col-span-2 text-xs muted">Part des {cov.total.total} attendus officiels de {level.name} (textes officiels recopiés) traités par au moins un cours. Mesuré à l’instant ; les thèmes écartés ne comptent pas. Détail par matière : Couverture du programme.</span>
      </section>}
      <AutoRefresh active={count.claude > 0} every={15000} />
      <nav aria-label="Étapes du tunnel" className="grid grid-cols-5 gap-1 sm:gap-1.5" data-tunnel>
        {STAGES.map((s, i) => {
          const on = !searching && s.id === stage;
          return (
            <Link key={s.id} href={stageHref({ etape: s.id })} aria-current={on ? 'step' : undefined} data-stage={s.id}
              className={`no-underline rounded-xl sm:rounded-2xl px-1.5 sm:px-3.5 py-1.5 sm:py-2.5 flex flex-col gap-0.5 border-2 min-w-0 ${on ? 'bg-brand text-white border-brand' : s.mine && count[s.id] ? 'bg-white border-warm text-ink' : 'bg-white border-soft text-ink'}`}>
              <span className="text-[10px] sm:text-xs font-semibold opacity-80 truncate"><span className="hidden sm:inline">{i + 1} · {s.label}</span><span className="sm:hidden">{s.short}</span></span>
              <span className="text-lg sm:text-2xl font-bold leading-tight tabular-nums" data-stage-count>{count[s.id]}</span>
              <span className="hidden sm:block text-xs opacity-85 truncate">{s.id === 'en-ligne' && reported.length ? `${reported.length} signalé${reported.length > 1 ? 's' : ''}` : s.who}</span>
            </Link>
          );
        })}
      </nav>

      <section aria-labelledby="todo" className="card !py-3 flex flex-col gap-1 border-2 border-brand" data-todo>
        <h2 id="todo" className="text-base font-bold m-0">{todo.length ? `À faire par vous · ${todo.length} chose${todo.length > 1 ? 's' : ''}` : 'Rien à faire par vous'}</h2>
        {todo.map((t, i) => (
          <div key={t.id} className="flex flex-wrap items-center gap-3 py-2 border-t border-soft text-sm" data-todo-item={t.id}>
            <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold inline-flex items-center justify-center shrink-0">{i + 1}</span>
            <span className="flex-[1_1_260px] min-w-0"><strong>{t.title}</strong> <span className="muted">· {t.sub}</span></span>
            {t.on
              ? <a className="text-sm font-semibold text-brand-dark no-underline" href="#liste" data-todo-here>↓ liste ci-dessous</a>
              : <Link className={`btn btn-sm ${i === 0 ? 'btn-primary' : ''}`} href={t.go} data-todo-go>Voir</Link>}
          </div>
        ))}
        <p className="m-0 text-[13px] muted pt-1">{count.claude ? `Le reste avance seul : Claude repasse toutes les heures (${count.claude} cours chez lui).` : 'Le reste avance seul : Claude repasse toutes les heures.'}</p>
      </section>

      {sp.fait && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2.5 text-sm" data-done>{sp.fait}</p>}
      {sp.erreur && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2.5 text-sm" data-error>{sp.erreur}</p>}

      <div className="flex flex-wrap gap-4 items-start">
        <section aria-labelledby="liste" className="card !py-3 flex flex-col gap-2 flex-[999_1_520px] min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="liste" className="text-base font-bold m-0" data-stage-title>{searching
              ? `${list.length} cours trouvé${list.length > 1 ? 's' : ''} en ${level.name}`
              : <>{num > 0 ? `${num} · ` : ''}{stageName} · {list.length} cours{stage === 'en-ligne' && sp.signales ? ' signalés' : ''}{stage === 'en-ligne' && avis ? ` · ${VERDICT[avis].label.toLowerCase()}` : ''}</>}</h2>
            {!searching && stage === 'en-ligne' && (sp.signales || avis) && <Link className="text-sm" href={stageHref({ etape: 'en-ligne' })}>Tous les cours en ligne</Link>}
          </div>
          <LevelSearch key={level.code} niveau={level.code} q0={q} stage={stage} />
          <p className="m-0 text-[13px] text-ink-2" data-stage-help>{searching ? SEARCH_HELP : HELP[stage]}</p>
          {list.length > 1 && <ListFilter key={searching ? `q:${q}` : stage} listId="tunnel-list" noun="cours" noText sel0={{ matiere: sp.f_matiere ?? '', chapitre: sp.f_chapitre ?? '', situation: sp.f_situation ?? '' }}
            facets={[{ key: 'matiere', label: 'Matière', options: uniq(list.map(r => r.subject)) }, { key: 'chapitre', label: 'Chapitre', options: uniq(list.map(r => r.chapter)) },
              { key: 'situation', label: 'Situation', options: uniq(list.map(r => situation(r.now))) }]} />}
          {list.length > 0 && <BulkBar formId="bulk-tunnel" noun="cours" compact hidden={formHidden} actions={searching ? SEARCH_ACTIONS : ACTIONS[stage]} />}
          {list.length === 0
            ? <p className="m-0 muted text-sm py-3" data-empty>{searching ? `Aucun cours de ${level.name} ne contient « ${q} ».` : 'Aucun cours ici.'}</p>
            : <ul id="tunnel-list" className="m-0 p-0 list-none flex flex-col">
                {dated && <li className="flex items-center gap-2.5 px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide muted" data-list-head>
                  <span className="w-5 shrink-0" /><span className="w-12 shrink-0 hidden sm:block">Code</span><span className="flex-[1_1_160px] min-w-[120px]">Cours</span>
                  <span className="hidden min-[1600px]:block flex-[0_100_28%] max-w-[340px] min-w-0" />
                  <Link href={`/contenu/tunnel?${new URLSearchParams({ niveau: level.code, etape: stage, ...(recent ? {} : { tri: 'sortie' }), ...(sp.signales ? { signales: '1' } : {}) })}`}
                    className={`w-[96px] shrink-0 text-right no-underline ${recent ? 'text-brand-dark' : 'text-ink-2'}`} aria-current={recent ? 'true' : undefined} data-sort-date
                    data-tip={recent ? 'Revenir à l’ordre du programme' : 'Du plus récent au plus ancien'}>{stage === 'en-ligne' ? 'Sorti le' : 'Déposé le'} {recent ? '↓' : '↕'}</Link>
                  <span className="w-[98px] shrink-0 hidden sm:block" /><span className="w-[38%] sm:w-[190px] shrink-0" /><span className="w-9 shrink-0" />
                </li>}
                {list.map(r => (
                  <li key={r.id} data-course-item data-tunnel-row={r.code ?? r.id} data-text={`${r.code ?? ''} ${r.title} ${r.chapter} ${r.subject}`} data-subject={r.subject} data-f-matiere={r.subject} data-f-chapitre={r.chapter} data-f-situation={situation(r.now)}
                    className={`flex items-center gap-2.5 px-1.5 py-2 border-t border-soft rounded-lg min-w-0 ${sel?.id === r.id ? 'bg-brand-soft/60' : ''}`}>
                    <BulkCheck formId="bulk-tunnel" value={r.id} label={r.title} />
                    <span className="w-12 shrink-0 text-xs muted tabular-nums hidden sm:block">{r.code}</span>
                    <Link href={href({ cours: String(r.id) })} scroll={false} className="flex-[1_1_160px] min-w-[120px] truncate font-semibold text-[14px] no-underline text-ink" data-tip={`${r.subject} · ${r.chapter}`}>{r.title}</Link>
                    <span className="hidden min-[1600px]:block flex-[0_100_28%] max-w-[340px] min-w-0 truncate text-xs muted" data-tip={`${r.subject} · ${r.chapter}`} data-where-col>{r.subject} · {r.chapter}</span>
                    {dated && <span className="w-[96px] shrink-0 text-xs tabular-nums text-right whitespace-nowrap" data-when tabIndex={0}
                      data-tip={stage === 'en-ligne' ? (r.history ?? []).map(h => `v${h.v} sortie le ${full(new Date(h.pub))}${h.arch ? `, retirée le ${full(new Date(h.arch))}` : ''}`).join(' · ') || 'Date inconnue'
                        : dateOf(r) ? `Version déposée le ${full(dateOf(r)!)}` : 'Date inconnue'}>{dateOf(r) ? short(dateOf(r)!) : '—'}</span>}
                    {r.published && verdict(r.id) !== 'trop_tot' && <span className={`pill-xs shrink-0 ${verdict(r.id) === 'modele' ? 'bg-[#E7F8EE] text-[#1B5E3A]' : verdict(r.id) === 'exigeant' ? 'bg-soft text-ink-2' : 'bg-warm-soft text-warm-dark'}`}
                      data-verdict={verdict(r.id)} data-tip={VERDICT[verdict(r.id)].tip}>{VERDICT[verdict(r.id)].label}</span>}
                    {searching && <span className="pill-xs bg-soft text-ink-2 shrink-0 hidden sm:inline-block" data-row-stage={r.stage}>{STAGE_NAME[r.stage]}</span>}
                    <Dots step={r.step} />
                    <span className={`w-[38%] sm:w-[190px] shrink-0 truncate text-xs font-semibold ${r.mine ? 'text-warm-dark' : /attend|Pas encore|prochain/.test(r.now) ? 'muted' : 'text-brand-dark'}`} data-tip={r.now} data-now>{r.now}</span>
                    <RowMenu>
                      <Link role="menuitem" className="menu-item" href={`/contenu/cours/${r.id}`}>Lire le cours</Link>
                      <Link role="menuitem" className="menu-item" href={`/contenu/qualite/${r.id}`}>Preuves</Link>
                      {(r.pipe_id ?? r.last_id) && <Link role="menuitem" className="menu-item" href={`/contenu/claude/circuit/${r.pipe_id ?? r.last_id}`}>Circuit en détail</Link>}
                      {writable(r) && <MenuAction action={writeAction} fields={{ ...formHidden, ids: r.id, cours: r.id }} label="Faire écrire par Claude"
                        confirm={`Faire écrire « ${r.title} » par Claude ? Seul ce cours part chez Claude.`} />}
                      {r.approval === 'retenu' && <Link role="menuitem" className="menu-item" href={`/contenu/generer/${r.id}`} data-row-consigne>Préparer la consigne</Link>}
                    </RowMenu>
                  </li>
                ))}
              </ul>}
          {count.ecarte > 0 && (searching || stage !== 'ecarte') && <Link className="text-xs muted self-start" href={stageHref({ etape: 'ecarte' })} data-stage="ecarte">{count.ecarte} cours écarté{count.ecarte > 1 ? 's' : ''}</Link>}
        </section>

        {sel && (
          <aside aria-labelledby="fil" className="card !py-3 flex flex-col gap-3 flex-[1_1_320px] min-w-0" data-thread={sel.code ?? sel.id}>
            <div>
              <div className="text-xs muted">{[sel.code, sel.subject, sel.chapter].filter(Boolean).join(' · ')}</div>
              <h2 id="fil" className="text-[17px] font-bold m-0 mt-0.5">{sel.title}</h2>
            </div>
            <p className={`m-0 rounded-xl px-3 py-2 text-sm ${sel.mine ? 'bg-warm-soft text-warm-dark' : 'bg-brand-soft text-brand-ink'}`} data-where>
              <strong>Où il en est :</strong> {sel.now}. {sel.mine ? <strong>À vous de décider.</strong> : <span>Rien à faire de votre côté.</span>}
            </p>
            <ol className="m-0 p-0 list-none flex flex-col">
              {thread.map((m, i) => (
                <li key={i} className="flex gap-2.5 py-1.5" data-moment={m.state}>
                  <span aria-hidden="true" className={`w-[22px] h-[22px] shrink-0 rounded-full inline-flex items-center justify-center text-xs font-bold ${m.state === 'fait' ? 'bg-brand text-white' : m.state === 'en-cours' ? 'border-2 border-brand text-brand' : m.state === 'alerte' ? 'bg-warm-soft text-warm-dark' : 'bg-soft muted'}`}>
                    {m.state === 'fait' ? '✓' : m.state === 'en-cours' ? '•' : m.state === 'alerte' ? '!' : ''}</span>
                  <span className="flex-1 min-w-0 text-[13px] leading-snug">
                    <strong className={m.state === 'a-venir' ? 'muted' : m.state === 'en-cours' ? 'text-brand-dark' : ''}>{m.label}</strong>{m.at && <span className="muted"> · {when(m.at)}</span>}
                    {m.detail && <span className="block muted truncate" data-tip={m.detail.length > 60 ? m.detail : undefined}>{m.detail}</span>}
                  </span>
                </li>
              ))}
            </ol>
            {(writable(sel) || sel.stage === 'commander' || sel.stage === 'ecarte') && <div className="flex flex-wrap gap-2" data-panel-actions>
              {writable(sel) && <form action={writeAction}><Hidden h={{ ...formHidden, ids: sel.id, cours: sel.id }} />
                <button className="btn btn-sm btn-primary" type="submit" data-write-one>Faire écrire ce cours par Claude</button></form>}
              {sel.stage === 'ecarte' && <form action={retainAction}><Hidden h={{ ...formHidden, ids: sel.id, cours: sel.id }} /><button className="btn btn-sm" type="submit">Retenir</button></form>}
              {(sel.stage === 'commander' || sel.stage === 'ecarte') && sel.approval !== 'a_decider' && !sel.published && !sel.draft && <form action={undecideAction}><Hidden h={{ ...formHidden, ids: sel.id, cours: sel.id }} />
                <button className="btn btn-sm" type="submit" data-undecide-one>Remettre à décider</button></form>}
              {sel.stage !== 'ecarte' && <form action={rejectAction}><Hidden h={{ ...formHidden, ids: sel.id, cours: sel.id }} />
                <ConfirmButton className="btn btn-sm text-warm-dark" confirmLabel="Écarter" danger message={`Écarter « ${sel.title} » ? Il ne sera ni rédigé, ni relu, ni montré aux élèves.`}>Écarter</ConfirmButton></form>}
            </div>}
            {sel.published && (() => { const st = stats.get(sel.id); if (!st) return null; const v = st.verdict;
              const pct = (x: number | null) => x === null ? '—' : `${shownPct(x)} %`;
              const fragile = (n: number) => n > 0 && n < FRAGILE ? <span className="text-[11px] text-ink-2" data-tip={`Moins de ${FRAGILE} élèves : un ou deux élèves de plus peuvent changer ce chiffre`}> · estimation fragile</span> : null;
              return <section aria-label="Avis des élèves" className="flex flex-col gap-2 rounded-xl border border-soft p-2.5" data-avis>
                <strong className="text-[13px]">Avis des élèves · version en ligne</strong>
                <table className="w-full text-[13px]"><tbody>
                  <tr><td className="py-0.5">Compréhension (avis)</td><td className="text-right whitespace-nowrap" data-avis-avg>{st.avg === null ? '—' : <><span className="text-[#C98A0C]">{'★'.repeat(Math.round(st.avg))}{'☆'.repeat(5 - Math.round(st.avg))}</span> {shownAvg(st.avg).toFixed(1).replace('.', ',')} / 5</>}</td><td className="text-right muted w-16 whitespace-nowrap">{st.raters} élève{st.raters > 1 ? 's' : ''}{fragile(st.raters)}</td></tr>
                  <tr><td className="py-0.5" data-tip={`Exercices, révisions, évaluations : part des bonnes réponses parmi les premières réponses de chaque élève à chaque question corrigée par la plateforme (réponse vide en évaluation = fausse), ${RATING_DAYS} derniers jours`}>Réussite au 1er essai</td><td className="text-right" data-avis-success>{pct(st.success)}</td><td className="text-right muted whitespace-nowrap">{st.answerers} élève{st.answerers > 1 ? 's' : ''}{fragile(st.answerers)}</td></tr>
                </tbody></table>
                {st.withReasons > 0 && <span className="text-xs text-ink-2" data-avis-reasons>Difficile : {REASONS.filter(x => st.reasons[x.id]).map(x => `${x.label.toLowerCase()} (${st.reasons[x.id]})`).join(', ')}</span>}
                <span className={`self-start pill-xs ${v === 'modele' ? 'bg-[#E7F8EE] text-[#1B5E3A]' : v === 'trop_tot' || v === 'exigeant' ? 'bg-soft text-ink-2' : 'bg-warm-soft text-warm-dark'}`} data-avis-verdict={v}
                  data-tip={VERDICT[v].tip}>{v === 'trop_tot' ? `Trop tôt pour conclure (il faut ${MIN_STUDENTS} élèves différents)` : VERDICT[v].label}</span>
              </section>; })()}
            {altParts && <section aria-label="Explique-moi autrement" className="flex flex-col gap-2 rounded-xl border border-soft p-2.5" data-alt-stats>
              <strong className="text-[13px]" data-tip={`Parmi les élèves différents qui ont répondu au point de contrôle de la partie (les lecteurs), part de ceux qui ont ouvert l’autre explication · version en ligne · ${ALT_DAYS} derniers jours. Rien n’est conclu sous ${MIN_STUDENTS} lecteurs ; un élève qui lit sans répondre n’est pas compté.`}>« Autrement » ouvert, par partie</strong>
              <table className="w-full text-[13px]"><tbody>
                {altParts.map(a => <tr key={a.index} data-alt-part={a.index + 1}>
                  <td className="py-0.5 max-w-0 w-full"><span className="block truncate" data-tip={a.title}>{a.index + 1} · {a.title}</span></td>
                  <td className="text-right whitespace-nowrap px-1">{!a.hasAlt ? <span className="text-ink-2" data-tip="Pas encore d’explication « autrement » pour cette partie">—</span> : a.often ? <span className="pill-xs bg-warm-soft text-warm-dark" data-alt-often data-tip={`${a.pct} % des lecteurs l’ont ouverte (au moins ${Math.round(ALT_HIGH * 100)} %, ${MIN_STUDENTS} lecteurs ou plus)`}>souvent ouvert</span> : null}</td>
                  <td className="text-right whitespace-nowrap tabular-nums" data-alt-pct>{a.pct === null ? '—' : a.readers < MIN_STUDENTS ? <span className="text-ink-2" data-tip={`Moins de ${MIN_STUDENTS} lecteurs : rien n’est conclu`}>trop tôt</span> : `${a.pct} %`}</td>
                  <td className="text-right muted whitespace-nowrap tabular-nums pl-1.5">{!a.hasCheckpoint ? <span data-tip="Pas de point de contrôle : on ne sait pas qui a lu la partie">{a.openedAll} élève{a.openedAll > 1 ? 's' : ''}</span>
                    : <>{a.opened} / {a.readers}{a.hasAlt && a.readers >= MIN_STUDENTS && a.readers < FRAGILE && <span className="text-[11px]" data-tip={`Moins de ${FRAGILE} lecteurs : un ou deux élèves de plus peuvent changer ce chiffre`}> · estimation fragile</span>}</>}</td>
                </tr>)}
              </tbody></table>
            </section>}
            {sel.stage === 'en-ligne' && <form action={orderAction} className="flex flex-col gap-2 rounded-xl bg-surface-2 p-2.5" data-review-note>
              <input type="hidden" name="ids" value={sel.id} /><input type="hidden" name="niveau" value={level.code} /><input type="hidden" name="etape" value={stage} /><input type="hidden" name="cours" value={sel.id} />
              <NoteField key={sel.id} id={`note-${sel.id}`} placeholder="ex. « Exercice 6 : prendre le rat au lieu du cheval »" initial={[stats.get(sel.id) ? ratingNote(stats.get(sel.id)!) : '', altParts ? altNote(altParts) : ''].filter(Boolean).join('\n\n')} />
              <button className="btn btn-sm btn-primary self-start" type="submit" data-review-send>Faire relire par Claude</button>
            </form>}
            <div className="flex flex-wrap gap-2">
              {(sel.published || sel.draft) && <Link className="btn btn-sm" href={`/contenu/cours/${sel.id}`}>Lire le cours</Link>}
              <Link className="btn btn-sm" href={`/contenu/qualite/${sel.id}`}>Preuves</Link>
              {(sel.draft || (sel.history?.length ?? 0) > 1) && <Link className="btn btn-sm" href={`/contenu/cours/${sel.id}/comparer`} data-compare-link>Comparer</Link>}
            </div>
          </aside>
        )}
      </div>
    </Screen>
  );
}
