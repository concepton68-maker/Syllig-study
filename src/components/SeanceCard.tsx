import Link from 'next/link';
import type { Today } from '@/lib/planning';
import { heure, clock, MARGIN, type Slot } from '@/lib/planning-core';

// Planning de travail, côté élève (maquette validée le 06/12/2026) : une carte, une phrase, une action évidente.
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const duree = (m: number) => m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : m === 60 ? '1 heure' : `${m / 60} heures`;

export function SeanceCard({ t, slots, startHref, strict }: { t: Today; slots: Slot[]; startHref: string | null; strict: boolean }) {
  const s = t.seance;
  const done = s ? Math.floor(s.doneSec / 60) : 0;
  const list = slots.map(x => `${JOURS[x.dow - 1]} ${heure(x.start)}`).join(', ');
  return (
    <section aria-label="Ta séance" className="card flex flex-col gap-3" data-seance={s?.state ?? 'aucune'}>
      {!s && <>
        <span className="lbl">Ta séance</span>
        <strong className="text-xl">Pas de séance aujourd’hui</strong>
        {t.next && <span className="text-ink-2">Prochaine : {t.next.label}.</span>}
      </>}
      {s?.state === 'a-venir' && <>
        <span className="lbl">Ta séance</span>
        <strong className="text-[22px]">Aujourd’hui à {heure(s.start)}</strong>
        <span className="text-ink-2">{duree(s.due)}</span>
        <span className="btn self-start opacity-70 cursor-default" aria-disabled="true" data-seance-wait>Ça ouvre à {heure(clock(s.startMin - MARGIN))}</span>
      </>}
      {s && ['ouverte', 'pas-commencee'].includes(s.state) && <>
        <span className="lbl">Ta séance</span>
        <strong className="text-[22px]">C’est l’heure !</strong>
        <span className="text-ink-2">{duree(s.due)}</span>
        {startHref && <Link className="btn btn-primary self-start min-h-[48px] px-6" href={startHref} data-seance-start>Commencer ma séance</Link>}
      </>}
      {s?.state === 'en-cours' && <>
        <div className="flex justify-between items-baseline gap-3"><span className="lbl">Ta séance</span><strong className="tabular-nums" data-seance-done>{done} min <span className="muted font-medium">sur {s.due}</span></strong></div>
        <div className="h-2.5 rounded-full bg-track overflow-hidden"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (done / Math.max(1, s.due)) * 100)}%` }} /></div>
        {startHref && <Link className="btn btn-primary self-start min-h-[48px] px-6" href={startHref} data-seance-start>Continuer ma séance</Link>}
      </>}
      {s?.state === 'faite' && <>
        <div className="flex items-center gap-3">
          <svg width="44" height="44" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0"><circle cx="32" cy="32" r="30" className="fill-brand" /><path d="M20 33l8 8 16-17" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="flex flex-col"><strong className="text-[22px]">Séance faite</strong><span className="text-ink-2">{duree(done)} de travail. Bravo.</span></span>
        </div>
        {t.next && <span className="text-ink-2">Prochaine : {t.next.label}.</span>}
      </>}
      {(strict ? !t.open : s?.state === 'a-venir') && <span className="flex justify-between items-center gap-3 border-t border-soft pt-3 text-[15px]" data-seance-meanwhile>En attendant, tu peux réviser.<Link className="font-semibold" href="/eleve/revision">Réviser</Link></span>}
      <span className="text-xs muted">Tes séances : {list}.</span>
    </section>
  );
}
