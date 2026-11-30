'use client';
import { useRef, useState } from 'react';
import { dureeSec } from '@/lib/duration';

// Le temps d'une journée (maquette validée le 29/11/2026) : travail, pause demandée par l'élève, pause automatique et « rien ».
// Pointable à la souris (ou au doigt) : l'heure sous le curseur, l'état de la zone, ses heures exactes et sa durée, zones vides comprises.
// Par défaut, la frise s'étire sur les heures où il s'est passé quelque chose ; « Toute la journée » montre 8 h – 21 h (élargi si besoin).
export type ChartSegment = { start: string; end: string; state: 'travail' | 'pause' | 'demandee'; kind: string; course: string | null };
export type ChartPause = { start: string; end: string; reason: string; note: string | null; kind: string; course: string | null };

export const C_WORK = '#2F4FD8', C_PAUSE = '#f47230', C_ASKED = '#7A5AF8';
const COLOR = { travail: C_WORK, pause: C_PAUSE, demandee: C_ASKED } as const;
const LABEL = { travail: 'Travail', pause: 'En pause automatique (page cachée ou rien touché)', demandee: 'Pause demandée' } as const;
const KIND: Record<string, string> = { lesson: 'Leçon', exercises: 'Exercices', evaluation: 'Évaluation', review: 'Révision ou entraînement', other: 'Travail' };
const len = (sec: number) => sec < 60 ? 'moins d’1 min' : dureeSec(sec);
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
// minuit (heure de Paris) du jour donné, en millisecondes
const midnight = (day: string) => { const d = new Date(`${day}T12:00:00Z`); const h = Number(d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit' }).slice(0, 2)); return d.getTime() - h * 3600_000; };

type Zone = { a: number; b: number; state: 'travail' | 'pause' | 'demandee' | 'rien'; kind?: string; course?: string | null; pause?: ChartPause };

export function DayChart({ day, segments, pauses, now, totals }: { day: string; segments: ChartSegment[]; pauses: ChartPause[]; now?: string; totals: { active: number; pause: number; requested: number } }) {
  const [full, setFull] = useState(false);
  const [tip, setTip] = useState<{ x: number; at: number; z: Zone } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const t0 = midnight(day);
  const segs = segments.map(s => ({ ...s, a: new Date(s.start).getTime(), b: new Date(s.end).getTime() }));
  const nowMs = now ? new Date(now).getTime() : null;
  const first = segs.length ? Math.min(...segs.map(s => s.a)) : null, last = segs.length ? Math.max(...segs.map(s => s.b)) : null;
  // fenêtre : zoom sur l'activité (marge de 10 min, arrondie au quart d'heure), ou toute la journée
  const q = 15 * 60_000;
  let lo = t0 + 8 * 3600_000, hi = t0 + 21 * 3600_000;
  if (first !== null && last !== null) {
    if (full) { lo = Math.min(lo, Math.floor(first / 3600_000) * 3600_000); hi = Math.max(hi, Math.ceil(last / 3600_000) * 3600_000); }
    else { lo = Math.floor((first - 10 * 60_000) / q) * q; hi = Math.ceil((last + 10 * 60_000) / q) * q; if (hi - lo < 60 * 60_000) hi = lo + 60 * 60_000; }
  }
  if (nowMs && nowMs > lo && nowMs < t0 + 86_400_000 && full) hi = Math.max(hi, Math.ceil(nowMs / 3600_000) * 3600_000);
  const W = 1000, x = (ms: number) => ((ms - lo) / (hi - lo)) * W;
  // zones : segments, et « rien » entre eux (y compris avant le premier et après le dernier, dans la fenêtre)
  const zones: Zone[] = [];
  let cur = lo;
  for (const s of [...segs].sort((p, r) => p.a - r.a)) {
    if (s.a - cur > 20_000) zones.push({ a: cur, b: s.a, state: 'rien' });
    const pz = s.state === 'demandee' ? pauses.find(p => new Date(p.start).getTime() <= s.b && new Date(p.end).getTime() >= s.a) : undefined;
    zones.push({ a: s.a, b: s.b, state: s.state, kind: s.kind, course: s.course, pause: pz });
    cur = Math.max(cur, s.b);
  }
  const end = nowMs && nowMs < hi ? Math.max(cur, nowMs) : hi;
  if (end - cur > 20_000) zones.push({ a: cur, b: end, state: 'rien' });
  const zoneAt = (ms: number) => zones.find(z => ms >= z.a && ms <= z.b) ?? null;
  const span = hi - lo, step = span <= 2 * 3600_000 ? 15 * 60_000 : span <= 5 * 3600_000 ? 30 * 60_000 : span <= 9 * 3600_000 ? 3600_000 : 2 * 3600_000;
  const ticks: number[] = []; for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
  const point = (clientX: number) => {
    const r = box.current?.getBoundingClientRect(); if (!r) return;
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width)), at = lo + f * span, z = zoneAt(at);
    if (z) setTip({ x: f, at, z }); else setTip(null);
  };
  const tipText = (z: Zone) => z.state === 'rien' ? 'Rien' : LABEL[z.state];

  return (
    <div className="flex flex-col gap-2" data-day-chart={day}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px]">
        <span className="flex items-center gap-1.5 whitespace-nowrap"><i className="inline-block w-3 h-3 rounded-sm" style={{ background: C_WORK }} />Travail <strong data-today-active>{dureeSec(totals.active)}</strong></span>
        <span className="flex items-center gap-1.5 whitespace-nowrap" tabIndex={0} data-tip="Pause demandée par l’élève (bouton « Pause », en disant pourquoi)"><i className="inline-block w-3 h-3 rounded-sm" style={{ background: C_ASKED }} />Pause élève <strong data-total-asked>{dureeSec(totals.requested)}</strong></span>
        <span className="flex items-center gap-1.5 whitespace-nowrap" tabIndex={0} data-tip="Pause automatique : page cachée ou rien touché"><i className="inline-block w-3 h-3 rounded-sm" style={{ background: C_PAUSE }} />Pause auto <strong>{dureeSec(totals.pause)}</strong></span>
        {segs.length > 0 && <span className="ml-auto flex gap-1" role="group" aria-label="Fenêtre de temps">
          <button type="button" className={`btn btn-sm !min-h-8 !px-2.5 ${!full ? 'btn-primary' : ''}`} onClick={() => { setFull(false); setTip(null); }} data-chart-zoom aria-label="Zoom sur l’activité">Zoom</button>
          <button type="button" className={`btn btn-sm !min-h-8 !px-2.5 ${full ? 'btn-primary' : ''}`} onClick={() => { setFull(true); setTip(null); }} data-chart-full aria-label="Toute la journée">Journée</button>
        </span>}
      </div>
      <div className="relative pt-11" onMouseLeave={() => setTip(null)}>
        <div ref={box} className="relative h-[34px] cursor-crosshair touch-none" onMouseMove={e => point(e.clientX)} onPointerDown={e => point(e.clientX)}>
          <svg viewBox={`0 0 ${W} 34`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full block rounded-md" role="img"
            aria-label={`Journée : ${dureeSec(totals.active)} de travail, ${dureeSec(totals.requested)} de pause demandée, ${dureeSec(totals.pause)} de pause automatique`}>
            <rect x={0} y={0} width={W} height={34} fill="var(--color-track)" />
            {zones.filter(z => z.state !== 'rien').map((z, i) => {
              const a = x(z.a), w = Math.max(2, x(z.b) - a);
              return <rect key={i} data-seg={z.state} x={a} y={0} width={w} height={34} fill={COLOR[z.state as keyof typeof COLOR]} tabIndex={0}
                onFocus={() => setTip({ x: (a + w / 2) / W, at: (z.a + z.b) / 2, z })} onBlur={() => setTip(null)} />;
            })}
          </svg>
          {tip && <span className="absolute -top-2 -bottom-2 border-l-2 border-ink pointer-events-none" style={{ left: `${tip.x * 100}%` }} />}
          {nowMs && nowMs >= lo && nowMs <= hi && <span className="absolute -top-2 -bottom-2 border-l-2 border-dashed border-ink/50 pointer-events-none" style={{ left: `${(x(nowMs) / W) * 100}%` }} aria-hidden="true" />}
        </div>
        <div className="relative h-5 text-xs muted tabular-nums">
          {ticks.map(t => <span key={t} className="absolute top-1 -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(97, Math.max(3, (x(t) / W) * 100))}%` }}>{hhmm(t)}</span>)}
        </div>
        {tip && (
          <div className="absolute top-0 -translate-x-1/2 bg-ink text-white text-xs rounded-md px-2.5 py-1.5 pointer-events-none whitespace-nowrap shadow z-10" data-chart-tip
            style={{ left: `${Math.min(85, Math.max(15, tip.x * 100))}%` }}>
            <strong>{tipText(tip.z)}</strong> · {hhmm(tip.z.a)} – {hhmm(tip.z.b)} ({len((tip.z.b - tip.z.a) / 1000)})
            <span className="block opacity-80">{tip.z.state === 'rien' ? '' : tip.z.pause ? `${tip.z.pause.reason}${tip.z.pause.note ? ` · « ${tip.z.pause.note} »` : ''} · ` : `${KIND[tip.z.kind ?? 'other'] ?? 'Travail'}${tip.z.course ? ` · ${tip.z.course}` : ''} · `}curseur : {hhmm(tip.at)}</span>
          </div>
        )}
      </div>
      {segs.length === 0 && <span className="muted text-sm">Aucune activité mesurée ce jour-là.</span>}
      {pauses.length > 0 && (
        <div className="flex flex-col text-[13px] border-t border-soft pt-1.5" data-pauses aria-label="Pauses demandées">
          {pauses.map((p, i) => {
            const a = new Date(p.start).getTime(), b = new Date(p.end).getTime();
            return <span key={i} data-pause-row className="min-w-0 py-0.5" tabIndex={0} data-tip={`Pause demandée · ${hhmm(a)} – ${hhmm(b)} (${len((b - a) / 1000)}) · ${KIND[p.kind] ?? 'Travail'}${p.course ? ` « ${p.course} »` : ''}`}>
              <span className="block truncate"><span className="muted tabular-nums">Pause {hhmm(a)}</span> · <strong>{p.reason}</strong>{p.note ? ` « ${p.note} »` : ''}</span></span>;
          })}
        </div>
      )}
    </div>
  );
}
