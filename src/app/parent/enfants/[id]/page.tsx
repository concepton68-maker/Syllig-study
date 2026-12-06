import Link from 'next/link';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { assertParentOf } from '@/lib/access';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { MasteryPill } from '@/components/Mastery';
import { ResetCourse, ResetStudent } from './ResetForms';
import { RulesForm } from './RulesForm';
import { ResetForm } from '../Forms';
import { setForcedAction, resetCoursesBulkAction, setForcedBulkAction, forcedNowBulkAction, forcedLaterBulkAction, forcedNormalBulkAction } from './actions';
import { CourseFilter } from '@/components/CourseFilter';
import { PARENT_STATES, parentStates } from '@/lib/course-states';
import { parcours, type ParcoursItem } from '@/lib/progress';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { YearCard } from '@/components/Dossier';
import { LevelForm, SubjectsForm } from './LevelForms';
import { levels as allLevels, yearsOf, yearSummary } from '@/lib/school-years';
import { duree } from '@/lib/duration';
import { MASTERY } from '@/lib/settings';
import { Tabs } from '@/components/Tabs';
import { Info } from '@/components/Info';
import { RowMenu, MenuPanel, MenuAction } from '@/components/RowMenu';
import { planOn, planOffList, type PlanOff } from '@/lib/planning';
import { addPlanOffAction, removePlanOffAction } from './actions';

// Planning : exceptions (un jour sans séance, des vacances) — RM-TPS-020
const dayFr = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
function PlanOffCard({ studentId, list }: { studentId: string; list: PlanOff[] }) {
  return (
    <section className="card max-w-[760px] flex flex-col gap-3" data-plan-off>
      <h2 className="text-base font-semibold m-0">5. Exceptions</h2>
      <form action={addPlanOffAction} className="flex flex-wrap items-end gap-2 text-sm">
        <input type="hidden" name="student" value={studentId} />
        <label className="flex flex-col gap-1 font-semibold">Pas de séance du<input className="field" type="date" name="from" required data-off-from /></label>
        <label className="flex flex-col gap-1 font-semibold">au (facultatif)<input className="field" type="date" name="to" data-off-to /></label>
        <button className="btn" type="submit" data-off-add>Ajouter</button>
      </form>
      {list.length === 0 ? <span className="text-sm muted">Aucune exception à venir.</span> : <>
        <BulkBar compact formId="bulk-off" noun="exception" feminine hidden={{ student: studentId }} actions={[{ label: 'Retirer', action: removePlanOffAction, tone: 'danger' }]} />
        <div className="flex flex-col">{list.map(o => (
          <label key={o.id} className="flex items-center gap-3 py-2 border-t border-soft text-sm" data-off-row>
            <BulkCheck formId="bulk-off" value={o.id} label={dayFr(o.day_from)} />
            <span>{o.day_from === o.day_to ? dayFr(o.day_from) : `${dayFr(o.day_from)} → ${dayFr(o.day_to)}`}</span>
          </label>))}</div>
      </>}
    </section>
  );
}

export const metadata = { title: 'Fiche enfant' };
export const dynamic = 'force-dynamic';

type Row = { course_id: number; title: string; subject: string; mastery: number; best: string | null; attempts: number; minutes: number; last: Date | null };
type Pub = { course_id: number; title: string; subject: string; mastery: number; forced: string | null };
const PARTS = [
  { id: 'profil', label: 'Profil scolaire', sub: 'classe, naissance, tiers-temps' },
  { id: 'temps', label: 'Temps de travail', sub: 'objectif ou planning, pause' },
  { id: 'evaluations', label: 'Évaluations', sub: 'accord, délai' },
  { id: 'theme', label: 'Thème', sub: 'couleurs de son espace' },
] as const;
const TABS = [
  { id: 'cours', label: 'Cours' },
  { id: 'ordre', label: 'Ordre' },
  { id: 'dossier', label: 'Dossier' },
  { id: 'regles', label: 'Réglages' },
  { id: 'compte', label: 'Compte' },
  { id: 'zero', label: 'Repartir de zéro' },
] as const;

// état court d'un cours pour le parent : note si évalué, sinon l'étape atteinte
function ParentPill({ c, started }: { c: ParcoursItem; started: boolean }) {
  if (!c.published) return <span className="pill bg-soft text-muted">Bientôt</span>;
  if (c.mastery >= 4) return <span className="pill bg-brand-mid text-brand-ink">✓ {c.best ? `${Number(c.best).toLocaleString('fr-FR')}/20` : 'Acquis'}</span>;
  if (c.best) return <span className="pill bg-warm-soft text-warm-dark">Éval. {Number(c.best).toLocaleString('fr-FR')}/20</span>;
  if (c.exercises_done) return <span className="pill bg-warm-soft text-warm-dark">Exercices</span>;
  if (c.lesson_done || c.lesson_started || started) return <span className="pill bg-soft text-ink-2">Leçon</span>;
  return <span className="pill bg-white border border-line text-muted">—</span>;
}

// Fiche d'un enfant : tout ce que le parent règle pour lui, au même endroit
export default async function ChildSheet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; q?: string; matiere?: string; etat?: string; partie?: string; reinitialise?: string; t?: string; p?: string; groupe?: string; refus?: string; niveau?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { onglet } = sp;
  const tab = TABS.some(t => t.id === onglet) ? onglet! : 'cours';
  const part = (PARTS.find(p => p.id === sp.partie) ?? PARTS[0]).id;
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, id);
  const [acc] = await sql<{ login: string; last_login_at: Date | null }[]>`select login, last_login_at from users where id = ${s.user_id}`;

  let body: React.ReactNode = null;
  if (tab === 'cours' || tab === 'ordre') {
    const rows = await sql<Row[]>`
      with touched as (
        select course_id from course_progress where student_id = ${s.id} and (mastery > 0 or lesson_done_at is not null)
        union select course_id from eval_attempts where student_id = ${s.id}
        union select course_id from exercise_submissions where student_id = ${s.id}
        union select course_id from work_sessions where student_id = ${s.id} and course_id is not null)
      select c.id as course_id, c.title, sj.name as subject, coalesce(p.mastery, 0) as mastery, p.best_eval_score as best,
        (select count(*)::int from eval_attempts a where a.student_id = ${s.id} and a.course_id = c.id) as attempts,
        (select coalesce(sum(active_seconds), 0)::int / 60 from work_sessions w where w.student_id = ${s.id} and w.course_id = c.id) as minutes,
        (select max(started_at) from work_sessions w where w.student_id = ${s.id} and w.course_id = c.id) as last
      from touched t join courses c on c.id = t.course_id join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id
      left join course_progress p on p.student_id = ${s.id} and p.course_id = c.id
      order by last desc nulls last, c.position`;
    const pub = await sql<Pub[]>`
      select c.id as course_id, c.title, sj.name as subject, coalesce(p.mastery, 0) as mastery, p.forced
      from courses c join chapters ch on ch.id = c.chapter_id join subjects sj on sj.id = ch.subject_id
      join course_versions v on v.course_id = c.id and v.status = 'published'
      left join course_progress p on p.student_id = ${s.id} and p.course_id = c.id
      where sj.level_code = ${s.level_code} order by sj.position, c.position`;
    const all = (await parcours(s.id, s.level_code)).sort((a, b) => a.position - b.position);
    const rowOf = new Map(rows.map(r => [r.course_id, r]));
    const touched = new Set(rows.map(r => r.course_id));
    const [resetTitle] = sp.reinitialise ? await sql<{ title: string }[]>`select title from courses where id = ${Number(sp.reinitialise) || 0}` : [];
    body = (
      <>
        {sp.groupe !== undefined && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-3 text-sm"><strong>{Number(sp.groupe) || 0} cours remis à zéro.</strong> {Number(sp.t) || 0} tentative(s) d’évaluation et {Number(sp.p) || 0} gain(s) de points effacés.{Number(sp.refus) ? ` ${Number(sp.refus)} cours non réinitialisé(s) : une évaluation y est en cours.` : ''}</p>}
        {resetTitle && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-3 text-sm"><strong>« {resetTitle.title} » est remis à zéro.</strong> {Number(sp.t) || 0} tentative(s) d’évaluation et {Number(sp.p) || 0} gain(s) de points effacés ; le cours redevient « Pas encore commencé ».</p>}
        {tab === 'cours' && <section className="card flex flex-col gap-2">
          {/* tous les cours, même recherche que l'élève (maquette validée le 06/12/2026) ; ouvert sur « Commencés » */}
          <CourseFilter listId="cours-enfant" subjects={[...new Set(all.map(c => c.subject))]} states={PARENT_STATES}
            q0={sp.q ?? ''} subject0={sp.matiere ?? ''} state0={sp.etat ?? (touched.size ? 'commences' : '')} />
          <BulkBar compact formId="bulk-cours" noun="cours" hidden={{ student: s.id, sessions: 'on' }}
            actions={[{ label: 'À faire en premier', action: forcedNowBulkAction, tone: 'primary' }, { label: 'Plus tard', action: forcedLaterBulkAction },
              { label: 'Ordre normal', action: forcedNormalBulkAction },
              { label: 'Réinitialiser la sélection', action: resetCoursesBulkAction, tone: 'danger', confirm: 'Remettre à zéro {n} ? Tentatives, notes, exercices, points et temps de travail de ces cours seront effacés.' }]} />
          <div id="cours-enfant" className="flex flex-col">
            {[...new Set(all.map(c => c.subject))].map(subj => (
              <div key={subj} data-course-group className="flex flex-col">
                <h3 className="text-xs font-bold uppercase tracking-wide text-muted mt-3 mb-0.5">{subj} · <span data-group-count>{all.filter(c => c.subject === subj).length}</span></h3>
                {all.filter(c => c.subject === subj).map(c => {
                  const r = rowOf.get(c.course_id);
                  const st = parentStates(c, touched.has(c.course_id));
                  return (
                    <div key={c.course_id} data-course-item data-text={[c.title, c.chapter, c.subject, c.code ?? ''].join(' ')} data-subject={c.subject} data-states={st.join(' ')}
                      className="flex items-center gap-x-2.5 min-h-11 border-t border-soft text-sm" {...(r ? { 'data-started-course': c.course_id } : {})}>
                      <BulkCheck formId="bulk-cours" value={c.course_id} label={c.title} />
                      <span className="flex-1 min-w-0" tabIndex={0} data-tip={`${c.title} · ${c.chapter} · ${MASTERY.labels[c.mastery]}${r ? ` · ${r.attempts} tentative${r.attempts > 1 ? 's' : ''} d’évaluation · ${duree(r.minutes)} de travail` : ''}`}><span className="block truncate font-medium">{c.title}</span></span>
                      {c.forced && <span className="pill border border-brand text-brand-dark bg-white" data-forced={c.forced}>{c.forced === 'now' ? '▲ En premier' : 'Plus tard'}</span>}
                      <ParentPill c={c} started={touched.has(c.course_id)} />
                      <RowMenu width={r ? 340 : 240}>
                        {c.forced !== 'now' && <MenuAction action={setForcedAction} fields={{ student: s.id, course: c.course_id, forced: 'now' }} label="À faire en premier" />}
                        {c.forced !== 'later' && <MenuAction action={setForcedAction} fields={{ student: s.id, course: c.course_id, forced: 'later' }} label="Plus tard" />}
                        {c.forced && <MenuAction action={setForcedAction} fields={{ student: s.id, course: c.course_id, forced: '' }} label="Ordre normal" />}
                        {r && <MenuPanel label="Réinitialiser…" tone="danger"><ResetCourse studentId={s.id} courseId={c.course_id} title={c.title} startOpen /></MenuPanel>}
                      </RowMenu>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </section>}
        {tab === 'ordre' && <section className="card flex flex-col">
          <h2 className="text-lg font-semibold mb-2">Ordre du parcours <Info label="À savoir" tip="Par défaut, le parcours suit les priorités du programme en alternant les matières. Faites passer un cours en premier, ou repoussez-le : le choix est enregistré aussitôt." /></h2>
          {pub.length === 0 && <span className="muted text-sm">Aucun cours publié pour ce niveau.</span>}
          {pub.length > 1 && <div className="mb-2"><BulkBar compact formId="bulk-ordre" noun="cours" hidden={{ student: s.id }}
            actions={[{ label: 'Appliquer à la sélection', action: setForcedBulkAction, tone: 'primary' }]}>
            <select className="field w-auto !min-h-8 !py-1 text-[13px]" name="forced" aria-label="Place des cours sélectionnés">
              <option value="">Ordre normal</option><option value="now">À faire en premier</option><option value="later">Plus tard</option>
            </select>
          </BulkBar></div>}
          {[...new Set(pub.map(c => c.subject))].map(subj => (
            <div key={subj} className="flex flex-col">
              <h3 className="text-xs font-bold uppercase tracking-wide text-muted mt-3 mb-0.5">{subj}</h3>
              {pub.filter(c => c.subject === subj).map(c => (
                <form key={c.course_id} action={setForcedAction} className="flex items-center gap-x-3 py-1.5 border-t border-soft text-sm">
                  {pub.length > 1 && <BulkCheck formId="bulk-ordre" value={c.course_id} label={c.title} />}
                  <input type="hidden" name="student" value={s.id} /><input type="hidden" name="course" value={c.course_id} />
                  <span className="flex-1 min-w-0" tabIndex={0} data-tip={`${c.title} · ${MASTERY.labels[c.mastery]}`}><span className="block truncate font-semibold">{c.title}</span></span>
                  {c.mastery > 0 && <span className="hidden sm:inline-flex"><MasteryPill level={c.mastery} /></span>}
                  <AutoSubmitSelect className={`field w-[124px] sm:w-[168px] !min-h-9 !py-1 text-[13px] ${c.forced ? 'border-brand bg-brand-soft' : ''}`} name="forced" defaultValue={c.forced ?? ''} aria-label={`Place de « ${c.title} » dans le parcours`}>
                    <option value="">Normal</option><option value="now">En premier</option><option value="later">Plus tard</option>
                  </AutoSubmitSelect>
                </form>
              ))}
            </div>
          ))}
        </section>}
      </>
    );
  } else if (tab === 'dossier') {
    const [years, lv] = await Promise.all([yearsOf(s.id), allLevels()]);
    const current = years.find(y => y.status === 'en_cours');
    const live = current ? await yearSummary(s.id, current.level_code, current.started_at, null) : null;
    body = (
      <>
        {sp.niveau && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-3 text-sm"><strong>{sp.niveau === 'correction' ? 'Niveau corrigé.' : 'Nouvelle année scolaire commencée.'}</strong> {s.first_name} est maintenant en {s.level_name} : son parcours est à jour.</p>}
        {current && (
          <YearCard year={current} summary={live} firstName={s.first_name}>
            <details className="rounded-2xl border border-line bg-surface-2 px-4 py-3" open={!!sp.niveau}>
              <summary className="cursor-pointer font-semibold">Matières suivies cette année</summary>
              <p className="muted text-sm mt-2 mb-3">Décochez les matières que {s.first_name} ne suit pas (par exemple l’autre langue vivante 2) : elles disparaissent de son parcours et du bilan.</p>
              <SubjectsForm studentId={s.id} subjects={(live?.subjects ?? []).map(m => ({ id: m.subject_id, name: m.subject, followed: m.followed }))} />
            </details>
            <details className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
              <summary className="cursor-pointer font-semibold">Changer de niveau ou passer dans l’année suivante</summary>
              <div className="mt-3"><LevelForm studentId={s.id} firstName={s.first_name} current={s.level_code} currentYear={current.school_year} levels={lv} /></div>
            </details>
          </YearCard>
        )}
        {years.filter(y => y.status === 'terminee').length > 0 && <h2 className="text-lg font-semibold m-0 mt-2">Années précédentes</h2>}
        {years.filter(y => y.status === 'terminee').map(y => <YearCard key={y.id} year={y} summary={y.summary} firstName={s.first_name} />)}
      </>
    );
  } else if (tab === 'regles') {
    body = (
      <>
        <div className="flex flex-col gap-3" data-reglages>
          <nav aria-label="Parties des réglages" className="flex flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {PARTS.map(p => <Link key={p.id} href={`/parent/enfants/${s.id}?onglet=regles&partie=${p.id}`} aria-current={p.id === part ? 'page' : undefined} data-part-link={p.id}
              data-tip={p.sub} data-tip-pos="bottom" className={`btn btn-sm shrink-0 rounded-full !min-h-9 px-3 text-[13px] no-underline ${p.id === part ? 'btn-primary' : ''}`}>{p.label}</Link>)}
          </nav>
          <section className="card max-w-[760px]"><RulesForm key={part} part={part} name={s.first_name} studentId={s.id} s={s.settings} level={s.level_code} levels={(await allLevels()).map(l => ({ code: l.code, name: l.name }))} /></section>
          {part === 'temps' && planOn(s.settings) && <PlanOffCard studentId={s.id} list={await planOffList(s.id)} />}
        </div>
        <p className="m-0 text-[13px] muted">Ce que Syllig Study ne fait jamais <Info label="Ce que Syllig Study ne fait jamais" tip="Filmer, enregistrer le micro ou l’écran ; lire ce que l’élève fait hors de Syllig Study ; comparer l’élève à d’autres ou afficher un classement." /></p>
      </>
    );
  } else if (tab === 'compte') {
    body = (
      <section className="card max-w-[900px] flex flex-col gap-4">
        <div><span className="lbl">Identifiant de connexion</span><p className="m-0 mt-1 text-lg font-semibold">{acc?.login}</p>
          <span className="muted text-sm">{acc?.last_login_at ? `Dernière connexion le ${acc.last_login_at.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : 'Aucune connexion pour l’instant'}</span></div>
        <div><span className="lbl">Changer son mot de passe</span><div className="mt-2"><ResetForm studentId={s.id} /></div></div>
      </section>
    );
  } else {
    body = (
      <section className="card max-w-[900px] flex flex-col gap-2 border-warm-mid">
        <h2 className="text-xl font-semibold text-warm-dark">Repartir de zéro</h2>
        <ResetStudent studentId={s.id} firstName={s.first_name} />
      </section>
    );
  }

  return (
    <Screen top={<div className="flex flex-col gap-3">
      <PageTitle kicker="Enfants" title={s.first_name} sub={`${s.level_name} · identifiant ${acc?.login ?? '—'}`}>
        <Link className="btn btn-sm" href="/parent/enfants" aria-label="Tous les enfants">‹ Enfants</Link>
      </PageTitle>
      <Tabs label="Rubriques" current={tab} href={id => `/parent/enfants/${s.id}?onglet=${id}`} tabs={TABS.map(t => ({ id: t.id, label: t.id === 'zero' ? <span className="text-warm-dark">{t.label}</span> : t.label }))} />
    </div>}>
      {body}
    </Screen>
  );
}
