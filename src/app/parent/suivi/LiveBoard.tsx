'use client';
import { useEffect, useState } from 'react';
import { duree } from '@/lib/duration';
import { DayChart, C_WORK, C_PAUSE, type ChartSegment, type ChartPause } from '@/components/DayChart';
import { Info } from '@/components/Info';

// Partie « en direct » : état de l'élève à l'instant et frise de la journée, rafraîchis toutes les 10 secondes.
type Live = { state: 'travaille' | 'pause' | 'hors_ligne'; since: string | null; lastSeen: string | null; kind: string | null; course: string | null; sessionMin: number; sessionActiveMin: number };
type Data = { live: Live; today: { day: string; segments: ChartSegment[]; active: number; pause: number; requested: number; pauses: ChartPause[] }; now: string };
export { C_WORK, C_PAUSE } from '@/components/DayChart';
const KIND: Record<string, string> = { lesson: 'Leçon', exercises: 'Exercices', evaluation: 'Évaluation', review: 'Révision ou entraînement', other: 'Travail' };
const ago = (iso: string, now: Date) => {
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'à l’instant'; if (m < 24 * 60) return `depuis ${duree(m)}`;
  return `depuis le ${new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' })}`;
};

export function LiveBoard({ studentId, name, initial, idleMin = 10 }: { studentId: string; name: string; initial: Data; idleMin?: number }) {
  const [data, setData] = useState<Data>(initial);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const r = await fetch(`/api/parent/live?eleve=${studentId}`, { cache: 'no-store' }); if (r.ok && !stop) setData(await r.json()); } catch { /* réseau : on réessaiera */ }
    };
    const t = setInterval(load, 10_000);
    return () => { stop = true; clearInterval(t); };
  }, [studentId]);

  const { live, today } = data;
  const now = new Date(data.now);
  const label = live.state === 'travaille' ? 'Au travail' : live.state === 'pause' ? 'En pause' : 'Aucune page de travail ouverte';
  const dot = live.state === 'travaille' ? C_WORK : live.state === 'pause' ? C_PAUSE : '#98A2B3';
  return (
    <>
      <section className="card !py-4 flex flex-wrap items-center gap-x-5 gap-y-2" data-live={live.state} aria-live="polite">
        <span className="relative flex size-4 shrink-0" aria-hidden>
          {live.state !== 'hors_ligne' && <span className="absolute inline-flex size-full rounded-full opacity-60 animate-ping" style={{ background: dot }} />}
          <span className="relative inline-flex size-4 rounded-full" style={{ background: dot }} />
        </span>
        <span className="flex-[1_1_200px] min-w-0">
          <span className="flex items-baseline gap-2"><span className="text-xl sm:text-2xl font-bold" data-live-label>{label}</span>
            <Info pos="bottom" label="Ce que veut dire l’état" tip={`Mise à jour toutes les 10 secondes. « Au travail » : page de travail visible à l’écran (réflexion et brouillon compris). « En pause » : page cachée (autre onglet, fenêtre réduite, écran verrouillé) ou rien touché depuis ${idleMin} min. Si personne ne répond alors à « Tu es là ? » dans les 60 s, la séance se ferme et ces ${idleMin} min ne sont pas comptées.`} /></span>
          <span className="block muted text-sm truncate">
            {live.state === 'hors_ligne'
              ? (live.lastSeen ? `Dernière activité ${ago(live.lastSeen, now).replace('depuis', 'il y a').replace('il y a le', 'le')}` : `${name} n’a encore jamais travaillé sur la plateforme.`)
              : `${live.since ? ago(live.since, now) : ''} · ${KIND[live.kind ?? 'other']}${live.course ? ` : ${live.course}` : ''}`}
          </span>
        </span>
        {live.state !== 'hors_ligne' && (
          <span className="text-sm" tabIndex={0} data-tip="temps de travail depuis l’ouverture de cette page"><strong className="text-lg">{duree(live.sessionActiveMin)}</strong> sur cette page</span>
        )}
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold m-0">Aujourd’hui</h2>
        <DayChart day={today.day} segments={today.segments} pauses={today.pauses ?? []} now={data.now} totals={{ active: today.active, pause: today.pause, requested: today.requested ?? 0 }} />
      </section>
    </>
  );
}
