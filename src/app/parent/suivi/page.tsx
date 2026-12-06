import { requireParent } from '@/lib/access';
import { sql } from '@/lib/db';
import Link from 'next/link';
import { liveStatus, dayTimeline } from '@/lib/live';
import { mondayOf, hm } from '@/lib/week';
import { weekTimeline } from '@/lib/review';
import { PageTitle } from '@/components/Shell';
import { ChildPicker } from '@/components/ChildPicker';
import { Screen } from '@/components/Layout';
import { AutoRefresh } from '@/components/AutoRefresh';
import { LiveBoard } from './LiveBoard';
import { Info } from '@/components/Info';
import { planOn, planToday } from '@/lib/planning';
import { MARGIN } from '@/lib/planning-core';

export const metadata = { title: 'Suivi en direct' };
export const dynamic = 'force-dynamic';

// En direct (maquette validée le 26/11/2026) : seulement maintenant et aujourd'hui. La semaine est dans Activité, la durée dans Bilan.

export default async function Suivi({ searchParams }: { searchParams: Promise<{ eleve?: string }> }) {
  const { eleve } = await searchParams;
  const { students, student } = await requireParent(eleve);
  if (!student) return null;
  const { current } = await mondayOf();
  const [live, today, week] = await Promise.all([liveStatus(student.id), dayTimeline(student.id), weekTimeline(student.id, current)]);
  const items = week.find(d => d.day === today.day)?.items ?? [];
  // rythme du jour : part du temps de travail avec un geste dans la minute (mesuré depuis le 26/11/2026), sans jugement
  const [ry] = await sql<{ g: number | null; s: number }[]>`select sum(gesture_seconds)::int as g, coalesce(sum(active_seconds), 0)::int as s from work_sessions
    where student_id = ${student.id} and gesture_seconds is not null and (started_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date`;
  const rythm = ry.g !== null && ry.s >= 300 ? Math.round((ry.g / ry.s) * 100) : null;

  const plan = planOn(student.settings) ? await planToday(student.id, student.settings) : null;   // RM-TPS-021
  return (
    <Screen top={<>
      <ChildPicker students={students} current={student} path="/parent/suivi" />
      <PageTitle kicker="En direct" title={`${student.first_name}, en ce moment`} info="Heures du serveur. Une minute compte si l’élève agit sur la page de travail." />
    </>}>
      <AutoRefresh active every={60_000} />
      {plan?.seance && (() => { const sc = plan.seance; const late = sc.state === 'pas-commencee';
        const txt = { 'a-venir': 'à venir', ouverte: 'ouverte', 'en-cours': `en cours · ${hm(Math.floor(sc.doneSec / 60))} sur ${hm(sc.due)}`, faite: `faite · ${hm(Math.floor(sc.doneSec / 60))}`, 'pas-commencee': `pas commencée ${MARGIN} min après l’heure`, arretee: 'arrêtée', manquee: 'pas faite', off: 'pas de séance' }[sc.state];
        return <p className={`m-0 rounded-xl px-4 py-3 text-sm ${late ? 'bg-warm-soft text-warm-dark' : 'bg-soft'}`} data-plan-today={sc.state}>
          <strong>Séance du planning</strong> · prévue {sc.start} – {sc.end} · {txt}</p>; })()}
      <LiveBoard studentId={student.id} name={student.first_name} idleMin={student.settings.idle_seconds / 60} initial={{ live, today, now: new Date().toISOString() }} />
      <section className="card flex flex-col" aria-labelledby="seances" data-today-list>
        <div className="flex flex-wrap justify-between items-baseline gap-2 mb-2"><h2 id="seances" className="text-lg font-semibold m-0">Séances du jour <Info label="Définition" tip="Les séances commencées aujourd’hui. Une séance compte pour le jour où elle commence ; la frise ci-dessus compte chaque minute le jour où elle a lieu." /></h2>
          {rythm !== null && <span className="text-sm" data-rythm data-tip="Rythme du jour : part du temps de travail avec un geste (clic, défilement, saisie, souris ou toucher) dans la minute. Ni bon ni mauvais en soi : réfléchir ou écrire au brouillon ne fait pas de geste." tabIndex={0}>Rythme <strong>{rythm} %</strong></span>}</div>
        {items.length === 0 && <p className="m-0 text-sm muted">Rien pour l’instant aujourd’hui.</p>}
        {items.map(it => (
          <div key={it.key} className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-2 border-t border-soft text-sm" data-today-item>
            <span className="muted tabular-nums">{it.time}</span>
            <span className="min-w-0" tabIndex={0} data-tip={[it.title, it.subject, it.what, it.minutes === null ? null : it.minutes ? `${hm(it.minutes)} de travail` : 'moins d’1 min de travail'].filter(Boolean).join(' · ')}>
              <span className="block truncate"><strong>{it.title}</strong><span className="muted"> · {it.what}</span></span></span>
            <span className="flex items-center gap-2.5 whitespace-nowrap">{it.result ? <strong className="tabular-nums">{it.result}</strong> : it.minutes ? <span className="muted tabular-nums">{hm(it.minutes)}</span> : null}{it.href && <Link className="font-semibold no-underline" href={it.href}>Revoir ›</Link>}</span>
          </div>
        ))}
        <Link className="text-sm font-semibold self-start min-h-11 inline-flex items-center mt-1" href={`/parent/journal?eleve=${student.id}`}>Toute la semaine ›</Link>
      </section>
    </Screen>
  );
}
