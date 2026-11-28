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
import { setForcedAction, resetCoursesBulkAction, setForcedBulkAction } from './actions';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { YearCard } from '@/components/Dossier';
import { LevelForm, SubjectsForm } from './LevelForms';
import { levels as allLevels, yearsOf, yearSummary } from '@/lib/school-years';
import { duree } from '@/lib/duration';

export const metadata = { title: 'Fiche enfant' };
export const dynamic = 'force-dynamic';

type Row = { course_id: number; title: string; subject: string; mastery: number; best: string | null; attempts: number; minutes: number; last: Date | null };
type Pub = { course_id: number; title: string; subject: string; mastery: number; forced: string | null };
const PARTS = [
  { id: 'profil', label: 'Profil scolaire', sub: 'classe, naissance, tiers-temps' },
  { id: 'temps', label: 'Temps de travail', sub: 'objectif, pause' },
  { id: 'evaluations', label: 'Évaluations', sub: 'accord, délai' },
  { id: 'theme', label: 'Thème', sub: 'couleurs de son espace' },
] as const;
const TABS = [
  { id: 'cours', label: 'Cours' },
  { id: 'dossier', label: 'Dossier scolaire' },
  { id: 'regles', label: 'Réglages' },
  { id: 'compte', label: 'Compte' },
  { id: 'zero', label: 'Repartir de zéro' },
] as const;

// Fiche d'un enfant : tout ce que le parent règle pour lui, au même endroit
export default async function ChildSheet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; partie?: string; reinitialise?: string; t?: string; p?: string; groupe?: string; refus?: string; niveau?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { onglet } = sp;
  const tab = TABS.some(t => t.id === onglet) ? onglet! : 'cours';
  const part = (PARTS.find(p => p.id === sp.partie) ?? PARTS[0]).id;
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, id);
  const [acc] = await sql<{ login: string; last_login_at: Date | null }[]>`select login, last_login_at from users where id = ${s.user_id}`;

  let body: React.ReactNode = null;
  if (tab === 'cours') {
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
    const [resetTitle] = sp.reinitialise ? await sql<{ title: string }[]>`select title from courses where id = ${Number(sp.reinitialise) || 0}` : [];
    body = (
      <>
        {sp.groupe !== undefined && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-3 text-sm"><strong>{Number(sp.groupe) || 0} cours remis à zéro.</strong> {Number(sp.t) || 0} tentative(s) d’évaluation et {Number(sp.p) || 0} gain(s) de points effacés.{Number(sp.refus) ? ` ${Number(sp.refus)} cours non réinitialisé(s) : une évaluation y est en cours.` : ''}</p>}
        {resetTitle && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-3 text-sm"><strong>« {resetTitle.title} » est remis à zéro.</strong> {Number(sp.t) || 0} tentative(s) d’évaluation et {Number(sp.p) || 0} gain(s) de points effacés ; le cours redevient « Pas encore commencé ».</p>}
        <section className="card flex flex-col">
          <h2 className="text-xl font-semibold">Cours commencés</h2>
          <p className="muted text-sm mt-1 mb-3">Réinitialiser un cours efface ses tentatives et ses notes : elles ne comptent plus nulle part (moyenne, niveaux, points).</p>
          {rows.length === 0 && <span className="muted text-sm">Aucun cours commencé pour l’instant.</span>}
          {rows.length > 1 && <div className="mb-2"><BulkBar formId="bulk-reset" noun="cours" hidden={{ student: s.id }}
            actions={[{ label: 'Réinitialiser la sélection', action: resetCoursesBulkAction, tone: 'danger', confirm: 'Remettre à zéro {n} ? Tentatives, notes, exercices et points de ces cours seront effacés.' }]}>
            <label className="flex items-center gap-2"><input type="checkbox" name="sessions" defaultChecked className="w-4 h-4" /> effacer aussi le temps de travail</label>
          </BulkBar></div>}
          {rows.map(r => (
            <div key={r.course_id} className="flex flex-wrap items-center gap-3 py-3 border-t border-soft text-sm">
              {rows.length > 1 && <BulkCheck formId="bulk-reset" value={r.course_id} label={r.title} />}
              <span className="flex-[1_1_260px] min-w-0"><strong>{r.title}</strong><span className="block muted">{r.subject}</span></span>
              <MasteryPill level={r.mastery} />
              <span className="w-32">{r.attempts} tentative{r.attempts > 1 ? 's' : ''}{r.best ? ` · ${Number(r.best).toLocaleString('fr-FR')}/20` : ''}</span>
              <span className="w-20 muted tabular-nums">{duree(r.minutes)}</span>
              <ResetCourse studentId={s.id} courseId={r.course_id} title={r.title} />
            </div>
          ))}
        </section>
        <section className="card flex flex-col">
          <h2 className="text-xl font-semibold">Ordre du parcours</h2>
          <p className="muted text-sm mt-1 mb-3">Par défaut, le parcours suit les priorités du programme en alternant les matières. Faites passer un cours en premier, ou repoussez-le : le choix est enregistré aussitôt.</p>
          {pub.length === 0 && <span className="muted text-sm">Aucun cours publié pour ce niveau.</span>}
          {pub.length > 1 && <div className="mb-2"><BulkBar formId="bulk-ordre" noun="cours" hidden={{ student: s.id }}
            actions={[{ label: 'Appliquer à la sélection', action: setForcedBulkAction, tone: 'primary' }]}>
            <select className="field w-auto min-w-[200px] !min-h-10" name="forced" aria-label="Place des cours sélectionnés">
              <option value="">Ordre normal</option><option value="now">À faire en premier</option><option value="later">Plus tard</option>
            </select>
          </BulkBar></div>}
          {[...new Set(pub.map(c => c.subject))].map(subj => (
            <div key={subj} className="flex flex-col">
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted mt-4 mb-1">{subj}</h3>
              {pub.filter(c => c.subject === subj).map(c => (
                <form key={c.course_id} action={setForcedAction} className="flex flex-wrap items-center gap-3 py-2.5 border-t border-soft text-sm">
                  {pub.length > 1 && <BulkCheck formId="bulk-ordre" value={c.course_id} label={c.title} />}
                  <input type="hidden" name="student" value={s.id} /><input type="hidden" name="course" value={c.course_id} />
                  <span className="flex-[1_1_260px] min-w-0"><strong>{c.title}</strong></span>
                  <MasteryPill level={c.mastery} />
                  <AutoSubmitSelect className={`field w-auto min-w-[200px] ${c.forced ? 'border-brand bg-brand-soft' : ''}`} name="forced" defaultValue={c.forced ?? ''} aria-label={`Place de « ${c.title} » dans le parcours`}>
                    <option value="">Ordre normal</option><option value="now">À faire en premier</option><option value="later">Plus tard</option>
                  </AutoSubmitSelect>
                </form>
              ))}
            </div>
          ))}
        </section>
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
        <div className="flex flex-wrap gap-4 items-start" data-reglages>
          <nav aria-label="Parties des réglages" className="card !p-2 flex flex-col gap-0.5 w-full sm:w-[240px]">
            {PARTS.map(p => <Link key={p.id} href={`/parent/enfants/${s.id}?onglet=regles&partie=${p.id}`} aria-current={p.id === part ? 'page' : undefined} data-part-link={p.id}
              className={`flex flex-col px-3 py-2.5 rounded-xl no-underline ${p.id === part ? 'bg-brand-soft text-brand-dark' : 'text-ink hover:bg-surface-2'}`}>
              <strong className="text-sm">{p.label}</strong><span className="text-xs muted">{p.sub}</span></Link>)}
          </nav>
          <section className="card flex-[1_1_480px] max-w-[760px]"><RulesForm key={part} part={part} studentId={s.id} s={s.settings} level={s.level_code} levels={(await allLevels()).map(l => ({ code: l.code, name: l.name }))} /></section>
        </div>
        <section className="card max-w-[900px] bg-surface-2 flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Ce que Syllig Study ne fait jamais</h2>
          <ul className="m-0 pl-5 list-disc text-sm text-ink-2 flex flex-col gap-1"><li>Filmer, enregistrer le micro ou l’écran</li><li>Lire ce que l’élève fait hors de Syllig Study</li><li>Comparer l’élève à d’autres ou afficher un classement</li></ul>
        </section>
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
    <Screen top={<div className="flex flex-col gap-4">
      <PageTitle kicker="Enfants" title={s.first_name} sub={`${s.level_name} · identifiant ${acc?.login ?? '—'}`}>
        <Link className="btn" href="/parent/enfants">‹ Tous les enfants</Link>
      </PageTitle>
      <nav aria-label="Rubriques" className="flex flex-nowrap sm:flex-wrap overflow-x-auto gap-2 border-b border-line pb-3 [scrollbar-width:none]">
        {TABS.map(t => (
          <Link key={t.id} href={`/parent/enfants/${s.id}?onglet=${t.id}`} aria-current={tab === t.id ? 'page' : undefined}
            className={`navlink border shrink-0 whitespace-nowrap ${tab === t.id ? (t.id === 'zero' ? 'bg-warm text-white border-warm hover:text-white' : 'bg-brand text-white border-brand hover:bg-brand-dark hover:text-white') : t.id === 'zero' ? 'border-warm-mid text-warm-dark' : 'border-line'}`}>{t.label}</Link>
        ))}
      </nav>
    </div>}>
      {body}
    </Screen>
  );
}
