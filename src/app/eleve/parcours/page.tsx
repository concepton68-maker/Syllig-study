import Link from 'next/link';
import { requireStudent } from '@/lib/access';
import { parcours, type ParcoursItem } from '@/lib/progress';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';
import { EmptyState } from '@/components/EmptyState';
import { CourseFilter } from '@/components/CourseFilter';
import { COURSE_STATES, courseStates, bySubject } from '@/lib/course-states';

export const metadata = { title: 'Mes cours' };
export const dynamic = 'force-dynamic';

// Mes cours (maquette validée le 06/12/2026) : tous les cours en ligne, une recherche et deux petits filtres (Matière, État),
// une ligne par cours ; ★ = conseillé par l'application. L'ordre conseillé reste celui de l'accueil « Aujourd'hui ».
const OLD_TABS: Record<string, string> = { 'a-faire': 'a-faire', acquis: 'acquis', 'a-venir': 'bientot' };

function StatePill({ c }: { c: ParcoursItem }) {
  const st = courseStates(c);
  if (st.includes('bientot')) return <span className="pill bg-soft text-muted">Bientôt</span>;
  if (st.includes('acquis')) return <span className="pill bg-brand-mid text-brand-ink">✓ Acquis</span>;
  if (c.skipped) return <span className="pill bg-soft text-ink-2" data-skipped-pill>Passée</span>;
  if (st.includes('commences')) return <span className="pill bg-warm-soft text-warm-dark">Commencé</span>;
  if (st.includes('conseilles')) return <span className="pill border border-brand text-brand-dark bg-white" data-tip="Conseillé par l’application">★ Conseillé</span>;
  return <span className="pill bg-soft text-ink-2">Nouveau</span>;
}

export default async function MyCourses({ searchParams }: { searchParams: Promise<{ onglet?: string; q?: string; matiere?: string; etat?: string }> }) {
  const sp = await searchParams;
  const { student } = await requireStudent();
  const items = await parcours(student.id, student.level_code);
  const groups = bySubject(items);
  const live = items.filter(c => c.published).length;
  const row = (c: ParcoursItem) => {
    const text = [c.title, c.chapter, c.subject, c.code ?? ''].join(' ');
    const inner = <><span className="min-w-0 truncate font-medium" data-tip={c.title}>{c.title}</span><StatePill c={c} />
      <span aria-hidden="true" className="text-muted font-bold w-3">{c.published ? '›' : ''}</span></>;
    const cls = 'grid grid-cols-[minmax(0,1fr)_auto_12px] items-center gap-2.5 min-h-12 px-3.5 border-t border-soft no-underline text-ink';
    return (
      <li key={c.course_id} data-course-item data-text={text} data-subject={c.subject} data-states={courseStates(c).join(' ')} className="list-none">
        {c.published
          ? <Link href={`/eleve/cours/${c.course_id}`} className={`${cls} hover:bg-surface-2`} {...(c.mastery >= 4 ? { 'data-review-course': '' } : {})}>{inner}</Link>
          : <div className={`${cls} text-muted`}>{inner}</div>}
      </li>
    );
  };
  return (
    <Screen top={<div className="flex flex-col gap-2.5">
      <PageTitle kicker={student.level_name} title="Mes cours" sub={`${live} en ligne`} />
      <CourseFilter listId="mes-cours" subjects={groups.map(([s]) => s)} states={COURSE_STATES}
        q0={sp.q ?? ''} subject0={sp.matiere ?? ''} state0={sp.etat ?? OLD_TABS[sp.onglet ?? ''] ?? ''} />
    </div>}>
      {items.length === 0 ? <section className="card"><EmptyState title="Pas encore de cours" text="Les cours arrivent bientôt." /></section> : (
        <section id="mes-cours" aria-label="Cours" className="card !p-0 overflow-hidden flex flex-col">
          {groups.map(([subject, list]) => (
            <div key={subject} data-course-group className="flex flex-col">
              <div className="flex justify-between gap-3 px-3.5 pt-3 pb-1.5 text-[13px] font-bold border-t border-line first:border-t-0">
                <span>{subject}</span><span className="muted font-medium"><span data-group-count>{list.length}</span> cours</span>
              </div>
              <ul className="m-0 p-0">{list.map(row)}</ul>
            </div>
          ))}
        </section>
      )}
    </Screen>
  );
}
