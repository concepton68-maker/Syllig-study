import type { PlanWeek, Seance } from '@/lib/planning-core';
import { clock, MARGIN } from '@/lib/planning-core';
import { duree } from '@/lib/duration';

// Planning, côté parent (maquette validée le 06/12/2026) : des faits mesurés, heures et durées, sans jugement (RM-TPS-019).
const dayFr = (d: string) => { const s = new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const hhmm = (sec: number) => { const m = Math.floor(sec / 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

function state(s: Seance): [string, string] {
  const carry = s.carryOut ? ` · ${hhmm(s.carryOut * 60)} reportées` : '';
  switch (s.state) {
    case 'faite': return ['✓ Faite', 'bg-brand-soft text-brand-dark'];
    case 'arretee': return [`Arrêtée à ${clock(s.stoppedMin ?? 0)}${carry}`, 'bg-warm-soft text-warm-dark'];
    case 'manquee': return [`Pas faite${carry}`, 'bg-warm-soft text-warm-dark'];
    case 'pas-commencee': return [`Pas commencée (${MARGIN} min après l’heure)`, 'bg-warm-soft text-warm-dark'];
    case 'en-cours': return ['En cours', 'bg-brand-soft text-brand-dark'];
    case 'ouverte': return ['Ouverte', 'bg-soft text-ink-2'];
    case 'off': return ['Pas de séance (exception)', 'bg-soft text-ink-2'];
    default: return [s.carryIn ? `À venir · ${hhmm(s.carryIn * 60)} reportées` : 'À venir', 'bg-soft text-ink-2'];
  }
}

export function PlanStats({ p, souple }: { p: PlanWeek; souple: boolean }) {
  return <>
    <div className="card !py-3 flex flex-col gap-1" data-plan-done>
      <span className="text-[13px] muted" tabIndex={0} data-tip="séances passées (et celle d’aujourd’hui si elle est commencée) dont la durée prévue est faite">Séances faites</span>
      <strong className="text-[22px] tabular-nums">{p.done} / {p.elapsed}</strong>
    </div>
    {!souple && <div className="card !py-3 flex flex-col gap-1" data-plan-ontime>
      <span className="text-[13px] muted" tabIndex={0} data-tip={`première minute de travail au plus ${MARGIN} min après l’heure prévue`}>Commencées à l’heure</span>
      <strong className="text-[22px] tabular-nums">{p.onTime} / {p.elapsed}</strong>
    </div>}
  </>;
}

export function PlanSeances({ p, name }: { p: PlanWeek; name: string }) {
  if (!p.seances.length) return null;
  return (
    <section aria-labelledby="seances" className="card flex flex-col" data-plan-seances>
      <h2 id="seances" className="text-lg font-semibold m-0 pb-2">Les séances</h2>
      <div className="hidden sm:grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)] gap-x-3 px-1 pb-1 text-[11.5px] font-semibold uppercase tracking-wide muted">
        <span>Séance</span><span>Prévue</span><span>Commencée</span><span>Faite</span><span>État</span></div>
      {p.seances.map(s => { const [label, tone] = state(s); return (
        <div key={s.day} data-seance-row={s.state} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)] gap-x-3 gap-y-1 items-center px-1 py-2.5 border-t border-soft text-sm">
          <strong>{dayFr(s.day)}</strong>
          <span className="tabular-nums max-sm:text-right">{s.state === 'off' ? '—' : `${s.start} – ${s.end}`}</span>
          <span className="tabular-nums">{s.startedMin === null ? <span className="muted">—</span> : <>{clock(s.startedMin)}{s.onTime === false && <span className="muted"> (+{s.startedMin - s.startMin} min)</span>}</>}</span>
          <span className="tabular-nums max-sm:text-right">{s.state === 'off' ? '—' : `${s.doneSec ? hhmm(s.doneSec) : '—'} / ${hhmm(s.due * 60)}`}</span>
          <span className="col-span-2 sm:col-span-1"><span className={`pill !py-0.5 text-[12.5px] ${tone}`}>{label}</span></span>
        </div>); })}
      {p.outsideSec > 0 && (
        <div className="flex justify-between gap-3 px-1 py-2.5 border-t border-soft text-sm muted" data-plan-outside>
          <span>Hors séances</span><span tabIndex={0} data-tip={p.outside.map(o => `${dayFr(o.day)} : ${duree(Math.floor(o.sec / 60))}`).join(' · ')}>{hhmm(p.outsideSec)} · compte en plus</span>
        </div>)}
      <span className="text-xs muted pt-2">Heures et durées mesurées. Une séance compte le temps de travail commencé à partir de l’heure prévue moins {MARGIN} min (tout le jour en Souple). Aucune note de sérieux pour {name}.</span>
    </section>
  );
}
