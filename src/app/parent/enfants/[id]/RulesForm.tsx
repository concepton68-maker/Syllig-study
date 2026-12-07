'use client';
import { useActionState, useState } from 'react';
import { THEMES, type StudentSettings } from '@/lib/settings';
import { saveRulesAction } from './actions';
import { BirthClassFields } from '../Forms';
import { Info } from '@/components/Info';
import { split, clock, toMin, isClock, CARRY_MAX, MARGIN, type Frame } from '@/lib/planning-core';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const CHIPS = ['L', 'M', 'Me', 'J', 'V', 'S', 'D'];
const hm2 = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Le planning : combien et quels jours (réparti tout seul), l'heure et la durée de chaque séance, le cadre, le report, l'alerte
function PlanningFields({ s, name }: { s: StudentSettings; name: string }) {
  const init = s.plan_slots.length ? s.plan_slots : [1, 3, 5].map((dow, i) => ({ dow, start: '17:00', minutes: split(180, 3)[i] }));
  const [slots, setSlots] = useState(init);
  const [total, setTotal] = useState(init.reduce((n, x) => n + x.minutes, 0));
  const [frame, setFrame] = useState<Frame>(s.plan_frame);
  const sum = slots.reduce((n, x) => n + x.minutes, 0);
  const spread = (days: number[], t: number) => { const m = split(t, days.length); setSlots(days.map((dow, i) => ({ dow, start: slots.find(x => x.dow === dow)?.start ?? '17:00', minutes: m[i] }))); };
  const toggle = (dow: number) => { const days = slots.some(x => x.dow === dow) ? slots.filter(x => x.dow !== dow).map(x => x.dow) : [...slots.map(x => x.dow), dow].sort(); spread(days, total); };
  const setOne = (dow: number, patch: Partial<{ start: string; minutes: number }>) => {
    const next = slots.map(x => x.dow === dow ? { ...x, ...patch } : x); setSlots(next); setTotal(next.reduce((n, x) => n + x.minutes, 0)); };
  const per = slots.length ? split(total, slots.length) : [];
  return (
    <div className="grid gap-5 xl:grid-cols-2 xl:gap-x-10 items-start" data-plan-form>
      <fieldset className="flex flex-col gap-3 border-0 p-0 m-0">
        <legend className="text-sm font-semibold mb-1.5">1. Combien, quels jours</legend>
        <span className="flex items-center gap-2 text-sm flex-wrap">
          <input className="field w-16 text-right tabular-nums" type="number" inputMode="numeric" min={0} max={40} name="plan_total_h" aria-label="Heures par semaine" value={Math.floor(total / 60)}
            onChange={e => { const t = Math.max(0, Math.min(40, Math.floor(Number(e.target.value) || 0))) * 60 + (total % 60); setTotal(t); spread(slots.map(x => x.dow), t); }} />h
          <input className="field w-16 text-right tabular-nums" type="number" inputMode="numeric" min={0} max={55} step={5} name="plan_total_m" aria-label="Minutes par semaine" value={String(total % 60).padStart(2, '0')}
            onChange={e => { const t = Math.floor(total / 60) * 60 + Math.max(0, Math.min(59, Math.floor(Number(e.target.value) || 0))); setTotal(t); spread(slots.map(x => x.dow), t); }} />
          <span>par semaine, sur</span>
        </span>
        <div className="flex gap-1.5 flex-wrap" data-plan-days>{CHIPS.map((l, i) => { const d = i + 1, on = slots.some(x => x.dow === d); return (
          <label key={d} className={`h-10 min-w-10 px-2 rounded-[10px] grid place-items-center cursor-pointer font-semibold text-sm ${on ? 'bg-brand text-white' : 'border border-line-strong'}`}>
            <input type="checkbox" checked={on} onChange={() => toggle(d)} className="sr-only" aria-label={JOURS[i].toLowerCase()} data-plan-day={d} />{l}</label>); })}</div>
        {slots.length > 0 && <span className="text-sm text-ink-2">{per.every(m => m === per[0]) ? <>Réparti tout seul : <strong>{hm2(per[0])} par jour</strong>.</> : <>Réparti tout seul sur {slots.length} jours.</>} Changez une durée ci-dessous si un jour doit compter plus.</span>}
      </fieldset>
      <fieldset className="flex flex-col gap-2 border-0 p-0 m-0">
        <legend className="text-sm font-semibold mb-1.5">2. Quand : une séance par jour</legend>
        {slots.length === 0 && <span className="text-sm muted">Choisissez au moins un jour.</span>}
        {slots.length > 0 && <div className="grid grid-cols-[minmax(0,90px)_auto_auto_auto] max-sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 gap-y-2 items-center text-sm" data-plan-slots>
          <span className="text-xs font-semibold muted uppercase">Jour</span><span className="text-xs font-semibold muted uppercase">Commence à</span><span className="text-xs font-semibold muted uppercase">Durée (min)</span><span className="text-xs font-semibold muted uppercase max-sm:hidden">Fin prévue</span>
          {slots.map(x => <Row key={x.dow} x={x} onChange={p => setOne(x.dow, p)} />)}
        </div>}
        <input type="hidden" name="plan_slots" value={JSON.stringify(slots)} />
        <span className="flex justify-between border-t border-soft pt-2 text-sm max-w-[460px]"><span>Total</span><strong data-plan-total>{hm2(sum)} par semaine</strong></span>
      </fieldset>
      <fieldset className="flex flex-col gap-2 border-0 p-0 m-0" data-plan-frame>
        <legend className="text-sm font-semibold mb-1.5">3. Le cadre</legend>
        {([['souple', 'Souple', `${name} travaille quand elle veut ces jours-là. On vous dit seulement si la durée est faite.`],
          ['cadre', 'Cadré', `La séance s’ouvre à l’heure prévue (${MARGIN} min de marge). Avant la fin, « Quitter » demande confirmation ; « Pause » reste possible. Le travail en dehors compte en plus, pas pour la séance.`],
          ['strict', 'Strict', 'Comme Cadré ; en dehors des séances, seules les révisions sont ouvertes.']] as const).map(([id, label, text]) => (
          <label key={id} className={`flex gap-3 items-start rounded-xl p-3 cursor-pointer border ${frame === id ? 'border-2 border-brand bg-brand-soft' : 'border-line-strong'}`}>
            <input type="radio" name="plan_frame" value={id} checked={frame === id} onChange={() => setFrame(id)} className="mt-1 w-4 h-4" />
            <span><strong>{label}</strong>{id === 'cadre' && <span className="text-xs font-semibold text-brand-dark"> · conseillé</span>}<span className="block text-sm text-ink-2">{text.replace('elle veut', s.gender === 'garcon' ? 'il veut' : 'elle veut')}</span></span>
          </label>))}
      </fieldset>
      <fieldset className="flex flex-col gap-2 border-0 p-0 m-0">
        <legend className="text-sm font-semibold mb-1.5">4. Si une séance n’est pas finie</legend>
        <label className="flex gap-2.5 items-center text-sm"><input type="radio" name="plan_carry" value="0" defaultChecked={!s.plan_carry} className="w-4 h-4" />Rien : la séance suivante ne change pas</label>
        <label className="flex gap-2.5 items-center text-sm"><input type="radio" name="plan_carry" value="1" defaultChecked={s.plan_carry} className="w-4 h-4" data-plan-carry />Le temps qui manque passe à la séance suivante ({CARRY_MAX} min de plus au maximum, dans la semaine)</label>
        <label className="flex gap-2.5 items-center text-sm"><input type="checkbox" name="plan_alert" defaultChecked={s.plan_alert} className="w-4 h-4" />Me prévenir si une séance n’a pas commencé {MARGIN} min après l’heure</label>
      </fieldset>
    </div>
  );
}
function Row({ x, onChange }: { x: { dow: number; start: string; minutes: number }; onChange: (p: { start?: string; minutes?: number }) => void }) {
  return <>
    <strong>{JOURS[x.dow - 1]}</strong>
    <input className="field w-[110px]" type="time" value={x.start} aria-label={`${JOURS[x.dow - 1]} : début`} data-plan-start={x.dow} onChange={e => isClock(e.target.value) && onChange({ start: e.target.value })} />
    <input className="field w-20 text-right tabular-nums" type="number" inputMode="numeric" min={5} max={480} step={5} value={x.minutes} aria-label={`${JOURS[x.dow - 1]} : durée en minutes`} data-plan-minutes={x.dow}
      onChange={e => onChange({ minutes: Math.max(0, Math.min(480, Math.floor(Number(e.target.value) || 0))) })} />
    <span className="muted max-sm:hidden tabular-nums">{clock(toMin(x.start) + x.minutes)}</span>
  </>;
}

export function RulesForm({ studentId, s, levels, level, part, name = 'l’élève' }: { studentId: string; s: StudentSettings; name?: string; levels: { code: string; name: string }[]; level: string; part: 'profil' | 'temps' | 'evaluations' | 'theme' }) {
  const [state, action, pending] = useActionState(saveRulesAction, undefined);
  const [mode, setMode] = useState<'semaine' | 'jour'>(s.goal_mode);
  const [daily, setDaily] = useState(s.daily_goal_minutes);
  const [days, setDays] = useState<number[]>(s.goal_days);
  const [week, setWeek] = useState(s.weekly_goal_minutes);
  const [plan, setPlan] = useState<'objectif' | 'planning'>(s.plan_mode);
  const fmt = (m: number) => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`;
  return (
    <form action={action} className="flex flex-col gap-5" data-part={part}>
      <input type="hidden" name="student" value={studentId} />
      <input type="hidden" name="part" value={part} />
      {part === 'profil' && <>
      <fieldset className="flex flex-col gap-3 border-0 p-0 m-0" data-profile>
        <legend className="text-base font-semibold mb-1">Profil scolaire</legend>
        <BirthClassFields levels={levels} birth={s.birth} gender={s.gender} level={level} extraTime={s.extra_time} fixedLevel />
      </fieldset>
      </>}
      {part === 'temps' && <>
        {/* planning de travail (maquette validée le 06/12/2026) : « Objectif seul » (l'objectif de temps) ou « Planning » (une séance à heure fixe par jour) */}
        <div role="radiogroup" aria-label="Façon de régler le temps" className="inline-flex self-start h-10 rounded-full border border-line bg-white overflow-hidden text-sm font-semibold" data-plan-mode>
          {(['objectif', 'planning'] as const).map(m => <label key={m} className={`px-4 inline-flex items-center cursor-pointer ${plan === m ? 'bg-brand text-white' : 'hover:bg-surface-2'}`}>
            <input type="radio" name="plan_mode" value={m} checked={plan === m} onChange={() => setPlan(m)} className="sr-only" />{m === 'objectif' ? 'Objectif seul' : 'Planning'}</label>)}
        </div>
        {plan === 'planning' ? <PlanningFields s={s} name={name} /> : <>
        <fieldset className="basis-full flex flex-col gap-3 border-0 p-0 m-0" data-goal-form>
          <legend className="text-sm font-semibold mb-1.5">Objectif de temps de travail</legend>
          <div role="radiogroup" className="flex gap-2">
            {(['jour', 'semaine'] as const).map(m => <label key={m} className={`btn ${mode === m ? 'btn-primary' : ''}`}><input type="radio" name="goal_mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />{m === 'jour' ? 'Par jour' : 'Par semaine'}</label>)}
          </div>
          {mode === 'jour' ? (<>
            <div className="flex flex-wrap gap-4 items-end">
              <div className="flex flex-col gap-1.5 text-sm font-semibold">Temps par jour
                <Hm name="daily" value={daily} onChange={setDaily} maxH={8} /></div>
              <div className="flex flex-col gap-1.5 text-sm font-semibold">Les jours concernés
                <div className="flex gap-1.5">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l, i) => { const d = i + 1, on = days.includes(d); return (
                  <label key={d} className={`size-11 rounded-[10px] grid place-items-center cursor-pointer font-semibold ${on ? 'bg-brand text-white' : 'border border-line-strong'}`}>
                    <input type="checkbox" name="goal_days" value={d} checked={on} onChange={() => setDays(x => on ? x.filter(y => y !== d) : [...x, d].sort())} className="sr-only" aria-label={['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'][i]} />{l}</label>); })}</div>
              </div>
            </div>
            <span className="text-sm text-ink-2" data-goal-week>Soit <strong>{fmt(daily * days.length)} par semaine</strong> ({fmt(daily)} × {days.length} jour{days.length > 1 ? 's' : ''}) <Info label="À savoir" tip="C’est ce chiffre qu’affichent l’Activité, le Bilan et le message du lundi. Un changement s’applique aussi aux jours déjà passés." /></span>
          </>) : (
            <div className="flex flex-col gap-1.5 text-sm font-semibold"><span>Temps de travail visé par semaine <Info label="À savoir" tip="Un changement s’applique aussi aux semaines déjà passées dans l’Activité et le Bilan." /></span>
              <Hm name="week" value={week} onChange={setWeek} maxH={40} /></div>
          )}
        </fieldset></>}
        <label className="max-w-[340px] flex flex-col gap-1.5 text-sm font-semibold"><span>Pause automatique du temps après <Info label="À savoir" tip="Au-delà, « Tu es là ? » ; sans réponse, le temps s’arrête au dernier geste." /></span>
          <select className="field" name="idle" defaultValue={String([300, 600, 900].includes(s.idle_seconds) ? s.idle_seconds : 600)}>{[300, 600, 900].map(d => <option key={d} value={d}>{d / 60} min sans rien toucher</option>)}</select>
        </label>
      </>}
      {part === 'evaluations' && <>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="approval" defaultChecked={s.eval_requires_approval} className="mt-1 w-5 h-5" />
        <span><strong>Évaluation avec mon accord</strong> <Info label="À savoir" tip="L’élève vous envoie une demande avant chaque évaluation (elle apparaît dans « À faire »). Sinon, l’évaluation s’ouvre dès que les exercices sont faits." /></span>
      </label>
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="eval_pause" defaultChecked={s.eval_pause} className="mt-1 w-5 h-5" />
          <span><strong>Pause possible pendant une évaluation</strong> <Info label="À savoir" tip="L’élève peut cliquer « Pause » en disant pourquoi : les questions sont cachées et le chrono s’arrête. Chaque pause apparaît sur la copie." /></span>
        </label>
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="course_rating" defaultChecked={s.course_rating} className="mt-1 w-5 h-5" data-course-rating />
          <span><strong>Demander son avis à la fin de chaque leçon</strong> <Info label="À savoir" tip="« Tu as compris cette leçon ? » en étoiles, une fois par cours. L’avis ne note jamais votre enfant : il sert à repérer les cours peu clairs, sans son prénom." /></span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold"><span>Délai avant une nouvelle tentative <Info label="À savoir" tip="Laisser passer quelques jours permet de vérifier que c’est bien retenu. « Faire refaire » une copie se fait depuis la copie." /></span>
          <span className="flex items-center gap-2 font-normal"><input className="field w-20 text-right tabular-nums" type="number" inputMode="numeric" min={1} max={30} name="retry" defaultValue={Math.max(1, s.retry_delay_days)} aria-label="Délai en jours" />jour(s)</span></label>
      </>}
      {part === 'theme' && <>
      <fieldset className="flex flex-col gap-2 border-0 p-0 m-0">
        <legend className="text-sm font-semibold mb-1.5">Thème d’affichage de son espace <span className="muted font-normal">(l’élève peut aussi le changer)</span></legend>
        <div className="flex flex-wrap gap-2">
          {THEMES.map(t => (
            <label key={t.id} data-theme={t.id} className="flex-[1_1_200px] flex items-start gap-2.5 p-3 rounded-xl border border-line-strong cursor-pointer bg-brand-soft">
              <input type="radio" name="theme" value={t.id} defaultChecked={s.theme === t.id} className="mt-1 w-4 h-4" />
              <span><strong className="text-brand-ink">{t.name}</strong><span className="block text-sm text-ink-2">{t.desc}</span>
                <span className="flex gap-1 mt-1.5" aria-hidden="true"><span className="w-5 h-5 rounded-full" style={{ background: 'var(--side-bg)' }} /><span className="w-5 h-5 rounded-full bg-brand" /><span className="w-5 h-5 rounded-full bg-brand-mid" /><span className="w-5 h-5 rounded-full bg-accent" /></span></span>
            </label>
          ))}
        </div>
      </fieldset>
      </>}
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? 'Enregistrement…' : 'Enregistrer'}</button>
        {!state && <span className="text-xs muted">N’enregistre que cette partie.</span>}
        {state?.ok && <span role="status" className="text-sm text-brand-ink">{state.ok}</span>}
        {state?.error && <span role="alert" className="text-sm text-warm-dark">{state.error}</span>}
      </div>
    </form>
  );
}

// Durée libre en heures et minutes (pas de liste imposée) ; seules des bornes contre les fautes de frappe
function Hm({ name, value, onChange, maxH }: { name: string; value: number; onChange: (m: number) => void; maxH: number }) {
  const h = Math.floor(value / 60), m = value % 60;
  const set = (hh: number, mm: number) => onChange(Math.max(0, Math.min(maxH * 60, (Number.isFinite(hh) ? hh : 0) * 60 + (Number.isFinite(mm) ? mm : 0))));
  return (
    <span className="flex items-center gap-1.5 font-normal" data-duration={name}>
      <input className="field w-20 text-right tabular-nums" type="number" inputMode="numeric" min={0} max={maxH} step={1} name={`${name}_h`} value={h} aria-label={`${name === 'daily' ? 'Par jour' : 'Par semaine'} : heures`}
        onChange={e => set(Math.floor(Number(e.target.value)), m)} /><span>h</span>
      <input className="field w-20 text-right tabular-nums" type="number" inputMode="numeric" min={0} max={59} step={5} name={`${name}_m`} value={String(m).padStart(2, '0')} aria-label={`${name === 'daily' ? 'Par jour' : 'Par semaine'} : minutes`}
        onChange={e => set(h, Math.floor(Number(e.target.value)))} /><span>min</span>
    </span>
  );
}
