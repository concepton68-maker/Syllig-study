import Link from 'next/link';
import { CoursNav } from '@/components/CoursNav';
import { PageTitle } from '@/components/Shell';
import { ListFilter } from '@/components/ListFilter';
import { LevelSelect } from '../../tunnel/LevelSelect';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { Tabs } from '@/components/Tabs';
import { PaneScreen } from '@/components/Layout';
import { qualityRows } from '@/lib/quality';
import { coverage, levelSubjects, loadLevel, type CoverageRow, type CoverageCourse } from '@/lib/attendus';

export const metadata = { title: 'Couverture du programme' };
export const dynamic = 'force-dynamic';

// Couverture du programme officiel (maquette validée le 30/11/2026, RM-CRS-028) : un attendu officiel par ligne, les cours qui le
// traitent, son état ; puis les cours hors programme. Niveau en liste, matière en onglets.
const STATE: Record<CoverageRow['state'], [string, string, string]> = {
  cautionne: ['cautionné', 'bg-[#E7F8EE] text-[#1B5E3A]', 'Traité par un cours publié dont tous les contrôles sont verts'],
  controle: ['en contrôle', 'bg-brand-soft text-brand-dark', 'Traité par un cours rédigé qui n’a pas encore tous ses contrôles verts'],
  a_rediger: ['prévu', 'bg-soft text-ink-2', 'Un cours du programme le traitera, pas encore rédigé'],
  a_couvrir: ['à couvrir', 'bg-warm-soft text-warm-dark', 'Aucun cours ne le traite'],
  ecarte: ['écarté', 'bg-soft text-ink-2', 'Thème exclu par le propriétaire (RM-CRS-020) : ni rédigé ni compté'],
};
type CountKey = 'cautionne' | 'controle' | 'a_rediger' | 'a_couvrir' | 'hors';
const COUNT_LABEL: [CountKey, string][] = [['cautionne', 'Cautionné'], ['controle', 'En contrôle'], ['a_rediger', 'Prévu'], ['a_couvrir', 'À couvrir'], ['hors', 'Hors programme']];

export default async function Couverture({ searchParams }: { searchParams: Promise<{ niveau?: string; matiere?: string; q?: string; f_theme?: string; f_etat?: string }> }) {
  await requireUser('admin');
  const sp = await searchParams;
  const levels = (await sql<{ code: string; name: string }[]>`select code, name from levels where removed_at is null order by position`).filter(l => loadLevel(l.code));
  const level = levels.find(l => l.code === sp.niveau) ?? levels.find(l => l.code === 'quatrieme') ?? levels[0];
  const subjects = level ? levelSubjects(level.code) : [];
  const subject = subjects.find(s => s.matiere === sp.matiere) ?? subjects[0];
  const href = (niveau: string, matiere?: string) => `/contenu/qualite/couverture?${new URLSearchParams({ niveau, ...(matiere ? { matiere } : {}) })}`;

  let cov: ReturnType<typeof coverage> = null;
  if (level && subject) {
    const courses = await sql<{ id: number; code: string | null; title: string; title_src: string; subject: string; approval: string; declared: unknown; has_content: boolean }[]>`
      select c.id, c.code, c.title, coalesce(c.source_title, c.title) as title_src, coalesce(s.source_name, s.name) as subject, a.approval,
        (select v.document->'attendus' from course_versions v where v.course_id = c.id and v.status in ('published', 'draft') order by v.status = 'published' desc, v.version desc limit 1) as declared,
        exists (select 1 from course_versions v where v.course_id = c.id and v.status in ('published', 'draft')) as has_content
      from courses c join course_approval a on a.id = c.id join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
      where s.level_code = ${level.code} and c.removed_at is null order by s.position, ch.position, c.position`;
    const status = new Map((await qualityRows()).map(r => [r.id, r.status]));
    cov = coverage(level.code, subject.matiere, courses.map(c => ({
      id: c.id, code: c.code, title: c.title_src, subject: c.subject, declared: c.declared,
      state: (c.approval === 'ecarte' ? 'ecarte' : status.get(c.id) === 'cautionne' ? 'cautionne' : c.has_content ? 'controle' : c.approval === 'retenu' ? 'a_rediger' : 'a_decider') as CoverageCourse['state'],
    })));
    // le titre affiché est le titre actuel du cours
    const shown = new Map(courses.map(c => [c.id, c.title]));
    if (cov) { for (const r of cov.rows) r.courses = r.courses.map(c => ({ ...c, title: shown.get(c.id) ?? c.title })); for (const h of cov.hors) h.title = shown.get(h.id) ?? h.title; }
  }
  const themes = cov ? [...new Set(cov.rows.map(r => r.attendu.theme))] : [];
  const src = cov?.rows.find(r => r.attendu.source)?.attendu.source;

  return (
    <PaneScreen top={<div className="flex flex-col gap-2" data-couverture>
      <CoursNav current="couverture" niveau={level?.code} />
      <PageTitle kicker="Cours" title={level ? `${level.name} · couverture du programme` : 'Couverture du programme'}>
        {level && <LevelSelect levels={levels} current={level.code} path="/contenu/qualite/couverture" />}
      </PageTitle>
      {level && <Tabs label="Matières" current={subject?.matiere ?? ''} href={m => href(level.code, m)}
        tabs={subjects.map(s => ({ id: s.matiere, label: s.matiere }))} />}
      {cov && <div className="flex flex-wrap gap-1.5 text-[13px]" data-cov-counts>
        {COUNT_LABEL.map(([k, l]) => <span key={k} className={`pill-xs ${k === 'hors' ? 'bg-soft text-ink-2' : STATE[k as CoverageRow['state']][1]}`} data-count={k}
          data-tip={k === 'hors' ? 'Cours de cette matière qu’aucun attendu officiel ne couvre' : STATE[k as CoverageRow['state']][2]}>{l} : {cov.counts[k]}</span>)}
        {subject && subject.statut !== 'lu' && <span className="pill-xs bg-warm-soft text-warm-dark" data-tip={subject.note ?? ''}>texte {subject.statut}</span>}
        {src && <a className="text-xs self-center ml-1" href={src.url} target="_blank" rel="noreferrer" data-tip={`${src.titre} · ${src.reference} · lu le ${src.lu_le.split('-').reverse().join('/')}`}>source officielle</a>}
      </div>}
    </div>}>
      <section className="card !p-0 flex flex-col lg:flex-1 lg:min-h-0 overflow-hidden max-w-[1100px] w-full" aria-label="Attendus" data-cov-list>
        {cov && cov.rows.length + cov.hors.length > 1 && <div className="px-3 pt-3 pb-2 shrink-0">
          <ListFilter key={`${level?.code}-${subject?.matiere}`} listId="cov-list" noun="lignes" placeholder="Mot de l’attendu, titre d’un cours" q0={sp.q ?? ''} sel0={{ theme: sp.f_theme ?? '', etat: sp.f_etat ?? '' }}
            facets={[{ key: 'theme', label: 'Thème', options: [...themes, ...(cov.hors.length ? ['Hors programme officiel'] : [])].map(id => ({ id })) },
              { key: 'etat', label: 'État', options: [...(Object.keys(STATE) as CoverageRow['state'][]).filter(k => cov!.rows.some(r => r.state === k)).map(k => ({ id: k, label: STATE[k][0] })), ...(cov.hors.length ? [{ id: 'hors', label: 'hors programme' }] : [])] }]} />
        </div>}
        <div className="hidden sm:grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_96px] gap-3 px-3 py-1.5 border-b border-line text-[11px] font-bold uppercase tracking-wide muted shrink-0" aria-hidden="true">
          <span>Attendu officiel</span><span>Cours qui le traitent</span><span>État</span>
        </div>
        <div id="cov-list" className="flex flex-col lg:flex-1 lg:min-h-0 lg:overflow-y-auto pane">
          {!cov && <span className="muted text-sm p-4">Aucun texte officiel recopié pour ce niveau.</span>}
          {cov && cov.rows.length === 0 && <span className="muted text-sm p-4" data-cov-empty>Texte officiel pas encore recopié pour cette matière{subject?.note ? ` : ${subject.note}` : '.'}</span>}
          {themes.map(t => <div key={t} className="contents" data-course-group>
            <div className="px-3 py-1 text-[13px] font-bold bg-surface-2 border-t border-soft">{t}</div>
            {cov!.rows.filter(r => r.attendu.theme === t).map(r => {
              const a = r.attendu;
              const live = r.courses.filter(c => c.state !== 'ecarte');
              return (
                <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_96px] gap-x-3 items-center px-3 py-1.5 min-h-[40px] border-t border-soft text-sm" data-cov-row={a.id} data-state={r.state}
                  data-course-item data-text={`${a.id} ${a.texte} ${t} ${r.courses.map(c => c.title).join(' ')}`} data-f-theme={t} data-f-etat={r.state}>
                  <span className="truncate" data-tip={`${a.id} · ${a.texte} — ${a.ou}${a.ecarte ? ` · écarté : ${a.ecarte}` : ''}`} data-tip-pos="bottom">{a.texte}</span>
                  <span className="truncate muted text-[13px] col-start-1 row-start-2 sm:col-start-2 sm:row-start-1" data-tip={live.length > 1 ? live.map(c => c.title).join(' · ') : undefined}>
                    {live.length ? live.map((c, i) => <span key={c.id}>{i ? ' · ' : ''}<Link href={`/contenu/qualite/${c.id}?onglet=programme`} className="no-underline text-ink-2">{c.title}</Link></span>) : <span className="text-ink-3">aucun</span>}
                  </span>
                  <span className={`pill-xs justify-self-start row-span-2 sm:row-span-1 ${STATE[r.state][1]}`} data-tip={STATE[r.state][2]}>{STATE[r.state][0]}</span>
                </div>
              );
            })}
          </div>)}
          {cov && cov.hors.length > 0 && <div className="contents" data-cov-hors data-course-group>
            <div className="px-3 py-1 text-[13px] font-bold bg-surface-2 border-t border-soft">Hors programme officiel</div>
            {cov.hors.map(h => <div key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_96px] gap-x-3 items-center px-3 py-1.5 min-h-[40px] border-t border-soft text-sm" data-cov-hors-row={h.id}
              data-course-item data-text={`${h.title} ${h.motif}`} data-f-theme="Hors programme officiel" data-f-etat="hors">
              <span className="truncate muted" data-tip={h.motif}>{h.motif.replace(/^hors programme : /, '')}</span>
              <Link href={`/contenu/qualite/${h.id}?onglet=programme`} className="truncate no-underline text-ink-2 text-[13px] col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">{h.title}</Link>
              <span className="pill-xs justify-self-start row-span-2 sm:row-span-1 bg-soft text-ink-2" data-tip="Aucun attendu officiel : à garder ou à retirer (Qualité › Retirer)">à retirer ?</span>
            </div>)}
          </div>}
        </div>
      </section>
    </PaneScreen>
  );
}
