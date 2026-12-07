import Link from 'next/link';
import { requireParent } from '@/lib/access';
import { weekReport, hm } from '@/lib/week';
import { weekTimeline, type Kind, type TimelineItem } from '@/lib/review';
import { dayTimeline } from '@/lib/live';
import { DayChart } from '@/components/DayChart';
import { pauseRuleSince, ruleNote } from '@/lib/time-rule';
import { PageTitle } from '@/components/Shell';
import { ChildPicker } from '@/components/ChildPicker';
import { Screen } from '@/components/Layout';
import { Info } from '@/components/Info';
import { planOn, planWeekFor } from '@/lib/planning';
import { PlanStats, PlanSeances } from '@/components/PlanSeances';

export const metadata = { title: 'Activité' };
export const dynamic = 'force-dynamic';

// Activité de la semaine (maquette validée par le propriétaire le 26/11/2026) : 3 chiffres, puis ce qui a été fait, jour par jour,
// avec « Revoir » sur chaque série d'exercices et chaque copie. Uniquement des faits enregistrés.
const ICON: Record<Kind, { letter: string; cls: string; label: string }> = {
  lesson: { letter: 'L', cls: 'bg-brand-soft text-brand-dark', label: 'Leçon' },
  exercises: { letter: 'E', cls: 'bg-[#E7F8EE] text-[#1B5E3A]', label: 'Exercices' },
  evaluation: { letter: 'É', cls: 'bg-warm-soft text-warm-dark', label: 'Évaluation' },
  review: { letter: 'R', cls: 'bg-[#F1ECFF] text-[#5B3CC4]', label: 'Révision' },
  other: { letter: '·', cls: 'bg-soft text-ink-2', label: 'Autre' },
};
const FILTERS: { id: string; label: string; kind?: Kind }[] = [
  { id: '', label: 'Tout' }, { id: 'lecons', label: 'Leçons', kind: 'lesson' }, { id: 'exercices', label: 'Exercices', kind: 'exercises' }, { id: 'evaluations', label: 'Évaluations', kind: 'evaluation' }, { id: 'revisions', label: 'Révisions', kind: 'review' },
];
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const dayName = (d: string) => { const s = new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };

type TDay = { day: string; minutes: number; items: { kind: string }[] };
/** Regroupe les jours sans aucune activité qui se suivent (un jour passé ou à venir sans rien). */
function groupEmpty<T extends TDay>(days: T[]): ({ day: T } | { empty: T[] })[] {
  const out: ({ day: T } | { empty: T[] })[] = [];
  for (const d of days) {
    const last = out[out.length - 1];
    if (d.items.length === 0 && d.minutes === 0) { if (last && 'empty' in last) last.empty.push(d); else out.push({ empty: [d] }); }
    else out.push({ day: d });
  }
  return out;
}

type CellV = { value: string; sub?: string; href?: string | null; warn?: boolean; redo?: boolean } | null;
type Row = { key: string; courseId: number | null; title: string; subject: string; minutes: number; items: TimelineItem[]; lesson: CellV; exercises: CellV; evaluation: CellV; review: CellV };
/** Une ligne par cours du jour : leçon, exercices, évaluation (et révision), d'après les faits du fil (le dernier de chaque sorte). */
function courseRows(items: TimelineItem[]): Row[] {
  const by = new Map<string, Row>();
  for (const it of items) {
    const k = it.courseId === null || it.courseId === undefined ? `x-${it.title}` : `c-${it.courseId}`;
    const r = by.get(k) ?? { key: k, courseId: it.courseId ?? null, title: it.title, subject: it.subject, minutes: 0, items: [], lesson: null, exercises: null, evaluation: null, review: null };
    r.items.push(it); r.minutes += it.minutes ?? 0; by.set(k, r);
  }
  for (const r of by.values()) {
    const last = (k: Kind) => [...r.items].reverse().find(i => i.kind === k);
    const all = (k: Kind) => r.items.filter(i => i.kind === k);
    const l = all('lesson'), lr = l.find(i => i.result);
    r.lesson = lr ? { value: lr.result!.replace(/^contrôles (\d+)\/(\d+)$/, '$1 sur $2'), sub: 'contrôles réussis' }
      : l.some(i => i.what === 'leçon terminée') ? { value: 'terminée' } : l.some(i => i.what.startsWith('passée')) ? { value: 'passée' } : l.length ? { value: 'commencée' } : null;
    const ex = all('exercises'), exDone = [...ex].reverse().find(i => i.href);
    r.exercises = exDone ? { value: exDone.result ?? 'remis', href: exDone.href, sub: ex.filter(i => i.href).length > 1 ? `${ex.filter(i => i.href).length} séries` : undefined } : ex.length ? { value: 'commencés' } : null;
    const evs = all('evaluation'), ev = [...evs].reverse().find(i => i.href) ?? last('evaluation');   // une copie remise l'emporte sur un arrêt (mauvais clic)
    r.evaluation = ev ? (ev.href ? { value: ev.result ?? 'remise', href: ev.href, warn: ev.warn, redo: ev.redo } : { value: ev.result === 'ne compte pas' ? 'arrêtée' : 'commencée' }) : null;
    const rv = last('review');
    r.review = rv ? { value: rv.result ?? '—', sub: rv.what.startsWith('entraînement') ? 'entraînement' : rv.what.startsWith('petit entraînement') ? 'petit entraînement' : undefined, warn: rv.warn } : null;
  }
  return [...by.values()];
}
// Une case : la valeur seule ; le détail (« contrôles réussis », nombre de séries) en infobulle, la valeur mène à « Revoir » (Minimalisme)
function Cell({ label, c }: { label: string; c: CellV }) {
  const v = c && <>{c.value}{c.redo && <span className="ml-1 pill !py-0 text-[11px] bg-warm-soft text-warm-dark">à refaire</span>}</>;
  return (
    <span className="min-w-0 flex flex-col leading-tight text-[13.5px]" data-cell={label} {...(c?.sub ? { tabIndex: 0, 'data-tip': `${label} : ${c.value} ${c.sub}` } : {})}>
      <span className="sm:hidden text-[11px] muted uppercase tracking-wide">{label}</span>
      {c ? (c.href ? <Link className={`font-bold tabular-nums no-underline ${c.warn ? 'text-warm-dark' : ''}`} href={c.href}>{v}<span className="sr-only"> · Revoir</span> ›</Link>
        : <strong className={`tabular-nums ${c.warn ? 'text-warm-dark' : ''}`}>{v}</strong>)
        : <span className="muted">—</span>}
    </span>
  );
}

export default async function Activite({ searchParams }: { searchParams: Promise<{ eleve?: string; semaine?: string; type?: string }> }) {
  const { eleve, semaine, type } = await searchParams;
  const { students, student } = await requireParent(eleve);
  if (!student) return null;
  const w = await weekReport(student, semaine);
  const timeline = await weekTimeline(student.id, w.start);
  // le temps de chaque journée travaillée (graphe pointable, validé le 29/11/2026)
  const charts = new Map((await Promise.all(timeline.filter(d => d.items.length || d.minutes).map(d => dayTimeline(student.id, d.day)))).map(c => [c.day, c]));
  const ruleAt = await pauseRuleSince();
  const weekNote = ruleAt && ruleAt.getTime() > new Date(`${w.start}T00:00:00+01:00`).getTime() ? ruleNote(ruleAt) : null;
  const filter = FILTERS.find(f => f.id === (type ?? '')) ?? FILTERS[0];
  const q = (s?: string | null, t?: string) => `?${new URLSearchParams({ ...(eleve ? { eleve } : {}), ...(s ? { semaine: s } : {}), ...(t ? { type: t } : {}) })}`;
  const name = student.first_name;
  const pct = w.goal_min ? Math.min(1, w.active_min / w.goal_min) : 0;
  const R = 26, L = 2 * Math.PI * R;
  const maxSubj = Math.max(1, ...w.bySubject.map(p => p.minutes));
  // planning de travail (RM-TPS-019) : séances de la semaine, mesurées depuis la mise en place du planning
  const pw = planOn(student.settings) ? await planWeekFor(student.id, student.settings, w.start) : null;
  const souple = student.settings.plan_frame === 'souple';

  return (
    <Screen top={<>
      <ChildPicker students={students} current={student} path="/parent/journal" />
      <PageTitle kicker="Activité" title={`La semaine de ${name}`}>
        {/* Changer de semaine : un seul petit sélecteur de taille fixe (‹ semaine ›), qui ne bouge pas d'une semaine à l'autre */}
        <nav aria-label="Changer de semaine" className="inline-flex items-center h-10 rounded-full border border-line bg-white text-sm overflow-hidden" data-week-nav>
          <Link className="w-10 h-full inline-flex items-center justify-center no-underline text-ink hover:bg-surface-2 border-r border-line" href={q(w.prev, filter.id)} aria-label="Semaine précédente">‹</Link>
          {w.isCurrent
            ? <span className="w-[150px] text-center font-semibold" data-week={w.start} tabIndex={0} data-tip={w.label} data-tip-pos="bottom">Cette semaine</span>
            : <Link className="w-[150px] text-center font-semibold no-underline text-ink hover:bg-surface-2 h-full inline-flex items-center justify-center" href={q(null, filter.id)} data-week={w.start} data-tip={`${w.label} · revenir à cette semaine`} data-tip-pos="bottom">
                {`${shortDay(w.start)} – ${shortDay(w.end)}`}</Link>}
          {w.next
            ? <Link className="w-10 h-full inline-flex items-center justify-center no-underline text-ink hover:bg-surface-2 border-l border-line" href={q(w.next, filter.id)} aria-label="Semaine suivante">›</Link>
            : <span className="w-10 h-full inline-flex items-center justify-center text-muted opacity-40 border-l border-line" aria-hidden="true">›</span>}
        </nav>
      </PageTitle>
    </>}>
      <section aria-label="La semaine en chiffres" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        <div className="card !py-3 flex items-center gap-4" data-goal>
          <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`${hm(w.active_min)} sur ${hm(w.goal_min)}, ${Math.floor(pct * 100)} %`} className="shrink-0">
            <circle cx="32" cy="32" r={R} fill="none" stroke="var(--color-track)" strokeWidth="8" />
            {pct > 0 && <circle cx="32" cy="32" r={R} fill="none" stroke="var(--color-brand)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${pct * L} ${L}`} transform="rotate(-90 32 32)" />}
          </svg>
          <span className="flex flex-col"><span className="text-[13px] muted">Temps de travail{weekNote && <> <Info tip={weekNote} label="Changement de mesure" hook="rule-note" /></>}</span><strong className="text-[22px]">{hm(w.active_min)}</strong><span className="text-[13px] muted">{pw && pw.outsideSec > 0 && <span className="block" data-plan-outside-sum>dont {hm(Math.floor(pw.outsideSec / 60))} hors séances</span>}{pw ? 'prévu' : 'objectif'} {hm(w.goal_min)} · <Link className="font-semibold no-underline" href={`/parent/enfants/${student.id}?onglet=regles&partie=temps`} data-goal-edit>Modifier</Link></span></span>
        </div>
        {pw && pw.seances.length > 0 ? <PlanStats p={pw} souple={souple} /> : <div className="card !py-3 flex flex-col gap-2" data-days>
          <span className="text-[13px] muted" data-tip="jours avec au moins 10 minutes de travail" tabIndex={0}>Jours travaillés</span>
          <span className="flex items-center gap-3 flex-wrap"><strong className="text-[22px]">{w.days_worked} / 7</strong>
            <span className="flex gap-1.5">{w.days.map(d => (
              <span key={d.day} data-tip={`${dayName(d.day)} : ${d.minutes ? hm(d.minutes) : 'rien'}`} tabIndex={0}
                className={`size-[22px] rounded-md text-[11px] font-semibold grid place-items-center ${d.minutes >= 10 ? 'bg-brand text-white' : 'bg-track text-ink-2'}`}>{d.label.charAt(0).toUpperCase()}</span>
            ))}</span>
          </span>
        </div>}
        {(!pw || !pw.seances.length || souple) && <div className="card !py-3 flex flex-col gap-2" data-subjects>
          <span className="text-[13px] muted">Par matière</span>
          {w.bySubject.length === 0 ? <span className="text-sm muted">Pas de temps de travail.</span> : (
            <ul className="list-none m-0 p-0 flex flex-col gap-1.5 text-[13px]">
              {w.bySubject.map(p => (
                <li key={p.label} className="grid grid-cols-[minmax(0,110px)_1fr_auto] items-center gap-2">
                  <span className="truncate">{p.label}</span>
                  <span className="h-2 rounded bg-track"><span className="block h-2 rounded bg-brand" style={{ width: `${(p.minutes / maxSubj) * 100}%` }} /></span>
                  <span className="tabular-nums text-right">{hm(p.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>}
      </section>
      {pw && <PlanSeances p={pw} name={name} />}

      <section aria-labelledby="fil" className="card flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <h2 id="fil" className="text-lg font-semibold m-0">Ce que {name} a fait</h2>
          <nav aria-label="Filtrer" className="flex flex-wrap gap-1.5">
            {FILTERS.map(f => <Link key={f.id} href={q(semaine ? w.start : null, f.id)} aria-current={f.id === filter.id ? 'page' : undefined} data-type={f.id || 'tout'}
              {...(f.id === 'revisions' ? { 'data-tip': 'Révisions, entraînements et petits entraînements', 'data-tip-pos': 'bottom' } : {})}
              className={`btn btn-sm shrink-0 rounded-full !min-h-9 px-3 text-[13px] ${f.id === filter.id ? 'btn-primary' : ''}`}>{f.label}</Link>)}
          </nav>
        </div>
        {(() => {
          // jour ouvert par défaut : le dernier jour travaillé (tous les jours quand un filtre est choisi)
          const lastActive = [...timeline].reverse().find(d => d.items.length)?.day;
          return groupEmpty(timeline).map(g => {
          if ('empty' in g) {   // jours sans activité qui se suivent : une seule ligne
            if (filter.kind) return null;
            const names = g.empty.map(d => dayName(d.day));
            return <div key={g.empty[0].day} className="border-t border-line py-2.5 pl-6 flex justify-between gap-3 text-sm muted" data-empty-days={g.empty.length}>
              <span>{names.length === 1 ? names[0] : names.length === 2 ? `${names[0]}, ${names[1].toLowerCase()}` : `${names[0]} → ${names[names.length - 1].toLowerCase()}`}</span><span>{names.length > 1 ? 'rien ces jours-là' : 'rien ce jour-là'}</span></div>;
          }
          const d = g.day;
          const items = d.items.filter(i => !filter.kind || i.kind === filter.kind);
          if (filter.kind && items.length === 0) return null;
          const rows = courseRows(items);
          const withReview = rows.some(r => r.review);
          const nEval = items.filter(i => i.kind === 'evaluation').length, nRev = items.filter(i => i.kind === 'review').length, nCourses = rows.filter(r => r.courseId !== null).length;
          const summary = [nCourses ? `${nCourses} cours` : '', nEval ? `${nEval} évaluation${nEval > 1 ? 's' : ''}` : '', nRev ? `${nRev} révision${nRev > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
          const cols = withReview ? 'sm:grid-cols-[16px_minmax(0,1fr)_repeat(4,minmax(0,120px))_56px]' : 'sm:grid-cols-[16px_minmax(0,1fr)_repeat(3,minmax(0,130px))_56px]';
          return (
            <details key={d.day} className="border-t border-line group/day" data-day={d.day} open={!!filter.kind || d.day === lastActive}>
              <summary className="list-none cursor-pointer grid grid-cols-[16px_minmax(0,1fr)_auto] sm:grid-cols-[16px_150px_minmax(0,1fr)_56px] items-center gap-x-2.5 py-2.5 text-sm">
                <span className="muted transition-transform group-open/day:rotate-90" aria-hidden="true">›</span>
                <strong>{dayName(d.day)}</strong>
                <span className="muted text-[13px] hidden sm:block">{summary}</span>
                <strong className="text-right tabular-nums">{d.minutes ? hm(d.minutes) : ''}</strong>
              </summary>
              {!filter.kind && charts.get(d.day) && (() => { const c = charts.get(d.day)!; return (
                <div className="pb-3 sm:pl-6"><DayChart day={c.day} segments={c.segments} pauses={c.pauses} totals={{ active: c.active, pause: c.pause, requested: c.requested }} /></div>); })()}
              {items.length === 0 ? <span className="block pb-3 pl-6 text-sm muted">Rien ce jour-là</span> : <div className="pb-2 sm:pl-6">
                <div className={`hidden sm:grid ${cols} gap-x-2.5 px-2 py-1 text-[11.5px] font-semibold uppercase tracking-wide muted`}>
                  <span /><span>Cours</span><span>Leçon</span><span>Exercices</span><span>Évaluation</span>{withReview && <span>Révision</span>}<span className="text-right">Temps</span>
                </div>
                {rows.map(r => (
                  <details key={r.key} className="border-t border-soft group/row" data-course-row={r.title}>
                    <summary className={`list-none cursor-pointer grid grid-cols-[16px_minmax(0,1fr)_auto] ${cols} items-center gap-x-2.5 gap-y-1.5 px-2 py-2 rounded-lg hover:bg-surface-2`}>
                      <span className="muted transition-transform group-open/row:rotate-90" aria-hidden="true">›</span>
                      <span className="min-w-0 leading-snug" tabIndex={0} data-tip={`${r.title} · ${r.subject}`}><strong className="block text-[14.5px] truncate">{r.title}</strong></span>
                      <span className="row-start-1 col-start-3 sm:row-auto sm:col-auto sm:order-last text-right tabular-nums text-sm muted">{r.minutes ? hm(r.minutes) : ''}</span>
                      <span className="col-span-3 sm:col-span-1 grid grid-cols-3 gap-2 sm:contents">
                        <Cell label="Leçon" c={r.lesson} />
                        <Cell label="Exercices" c={r.exercises} />
                        <Cell label="Évaluation" c={r.evaluation} />
                        {withReview && <Cell label="Révision" c={r.review} />}
                      </span>
                    </summary>
                    <div className="mb-2 ml-6 sm:ml-8 border-l-2 border-brand-soft pl-3 flex flex-col">
                      {r.items.map(it => (
                        <div key={it.key} data-item={it.kind} className="grid grid-cols-[44px_minmax(0,1fr)] sm:grid-cols-[48px_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 py-1.5 text-[13px]">
                          <span className="muted tabular-nums">{it.time}</span>
                          <span className="min-w-0"><strong className="font-semibold">{ICON[it.kind].label}</strong> · {[it.what, it.minutes === null ? null : it.minutes ? hm(it.minutes) : 'moins d’1 min'].filter(Boolean).join(' · ')}</span>
                          <span className="col-start-2 sm:col-auto flex items-center gap-3">{it.result && <strong className={`tabular-nums ${it.warn ? 'text-warm-dark' : ''}`} data-result>{it.result}</strong>}{it.redo && <span className="pill !py-0 text-xs bg-warm-soft text-warm-dark">à refaire</span>}</span>
                          <span className="col-start-2 sm:col-auto flex items-center gap-3">
                            {it.href && <Link className="font-semibold no-underline" href={it.href}>Revoir ›</Link>}
                            {it.kind === 'evaluation' && it.attemptId && !it.redo && it.result !== 'non notée' && <Link className="font-semibold no-underline text-warm-dark" href={`/parent/copies/${it.attemptId}#refaire`} data-redo-link>Faire refaire</Link>}
                          </span>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>}
            </details>
          );
        });
        })()}
        <Link className="text-sm font-semibold self-start pt-2" href={`/parent/journal/detail?${new URLSearchParams({ ...(eleve ? { eleve } : {}), avant: w.next ?? '' }).toString().replace(/&?avant=$/, '')}`}>Voir le détail minute par minute</Link>
      </section>
    </Screen>
  );
}
