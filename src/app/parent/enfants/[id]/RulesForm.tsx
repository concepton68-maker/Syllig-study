'use client';
import { useActionState, useState } from 'react';
import { THEMES, type StudentSettings } from '@/lib/settings';
import { saveRulesAction } from './actions';
import { BirthClassFields } from '../Forms';
import { Info } from '@/components/Info';

export function RulesForm({ studentId, s, levels, level, part }: { studentId: string; s: StudentSettings; levels: { code: string; name: string }[]; level: string; part: 'profil' | 'temps' | 'evaluations' | 'theme' }) {
  const [state, action, pending] = useActionState(saveRulesAction, undefined);
  const [mode, setMode] = useState<'semaine' | 'jour'>(s.goal_mode);
  const [daily, setDaily] = useState(s.daily_goal_minutes);
  const [days, setDays] = useState<number[]>(s.goal_days);
  const [week, setWeek] = useState(s.weekly_goal_minutes);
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
        </fieldset>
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
