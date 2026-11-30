'use client';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveKey, saveTasks, runAutoNow, saveSlot, saveAssignments, testProvider, type KeyState, type TaskState } from './actions';
import { PRESETS } from '@/lib/ai-presets';

type Model = { id: string; label: string };
type ProviderView = { id: string; custom?: boolean; base?: string; name: string; eu: boolean; where: string; help: string; placeholder: string; hint?: string; models: Model[] };

// Page prête (code chargé) : avant, un clic enverrait le formulaire par le navigateur, clé comprise dans l'adresse.
function useReady() { const [r, setR] = useState(false); useEffect(() => setR(true), []); return r; }

// envoi manuel : pas de remise à zéro automatique du formulaire après l'enregistrement
const send = (action: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); };

export function KeyForm({ p }: { p: ProviderView }) {
  const [state, action, pending] = useActionState<KeyState, FormData>(saveKey, undefined);
  const ready = useReady();
  return (
    <form method="post" onSubmit={send(action)} className="flex flex-col gap-2 min-w-0" data-provider={p.id}>
      <input type="hidden" name="provider" value={p.id} />
      <input className="field font-mono !min-h-9 !py-1 text-sm" name="key" type="password" autoComplete="off" placeholder={`Nouvelle clé ${p.name}`} aria-label={`Nouvelle clé ${p.name}`} required />
      {p.custom && <input className="field font-mono !min-h-9 !py-1 text-sm" name="base_url" defaultValue={p.base ?? ''} autoComplete="off" aria-label="Adresse de l’API" placeholder="Adresse de l’API" />}
      {p.custom && <input className="field font-mono !min-h-9 !py-1 text-sm" name="models" autoComplete="off" placeholder="Modèles à la main (facultatif), ex. glm-4.6" aria-label="Modèles à ajouter à la main" />}
      <span className="flex items-center gap-2">
        <button className="btn btn-sm btn-primary" type="submit" disabled={pending || !ready}>{pending ? 'Vérification…' : 'Vérifier et enregistrer'}</button>
        {p.help && <span className="muted text-xs truncate" data-tip={p.help}>{p.help}</span>}
      </span>
      {state?.error && <p role="alert" className="m-0 rounded-lg bg-warm-soft text-warm-dark px-3 py-2 text-[13px]">{state.error}</p>}
      {state?.ok && <p role="status" className="m-0 rounded-lg bg-brand-soft text-brand-ink px-3 py-2 text-[13px]">{state.ok}</p>}
    </form>
  );
}

export function TaskForm({ enabled, allowNonEu, retention, autoCours }: { enabled: boolean; allowNonEu: boolean; retention: number; autoCours: boolean }) {
  const [state, action, pending] = useActionState<TaskState, FormData>(saveTasks, undefined);
  const ready = useReady();
  return (
    <form method="post" onSubmit={send(action)} className="flex flex-col gap-1">
      <label className="flex items-center gap-2.5 text-sm font-semibold min-h-[40px]">
        <input key={String(enabled)} type="checkbox" name="enabled" defaultChecked={enabled} className="w-5 h-5 accent-[var(--color-brand)]" />
        <span data-tip="Décoché : aucun envoi, pour aucune fonction">IA active</span>
      </label>
      <label className="flex items-center gap-2.5 text-sm min-h-[40px]">
        <input key={String(autoCours)} type="checkbox" name="auto_cours" defaultChecked={autoCours} className="w-5 h-5 accent-[var(--color-brand)]" />
        <span data-tip="Leçons proposées par les bilans (Leçons à créer). Chaque leçon arrive en brouillon « À relire » : rien n’est publié sans vous.">Rédiger seul les leçons de rattrapage</span>
      </label>
      <label className="flex items-center gap-2.5 text-sm min-h-[40px]">
        <input key={String(allowNonEu)} type="checkbox" name="allow_non_eu" defaultChecked={allowNonEu} className="w-5 h-5 accent-[var(--color-warm)]" />
        <span data-tip="Permet de confier la correction ou le bilan à un fournisseur hors UE. Seulement avec un contrat de sous-traitance et des parents informés.">Dérogation : données d’élèves hors Union européenne</span>
      </label>
      <label className="flex flex-wrap items-center gap-2.5 text-sm min-h-[40px]"><span>Conservation des bilans et du journal des envois</span>
        <select key={retention} className="field !w-auto !min-h-9 !py-1 text-sm" name="retention" defaultValue={String(retention)}>
          <option value="180">6 mois</option><option value="365">1 an</option><option value="730">2 ans</option>
        </select>
      </label>
      {state?.error && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{state.error}</p>}
      {state?.ok && <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm">{state.ok}{state.notes?.length ? ` ${state.notes.join(' ')}` : ''}</p>}
      <div className="pt-1"><button className="btn btn-sm btn-primary" type="submit" disabled={pending || !ready}>{pending ? 'Enregistrement…' : 'Enregistrer les réglages'}</button></div>
    </form>
  );
}

export function RunAutoButton() {
  const [state, action, pending] = useActionState<TaskState, FormData>(async () => runAutoNow(), undefined);
  const ready = useReady();
  return (
    <form method="post" onSubmit={send(action)} className="flex flex-wrap items-center gap-2">
      <button className="btn btn-sm" type="submit" disabled={pending || !ready} data-tip="Bilans réguliers et leçons de rattrapage : vérifiés seuls toutes les 30 minutes">{pending ? 'Vérification…' : 'Vérifier les automatismes maintenant'}</button>
      {state?.ok && <span role="status" className="text-[13px]">{state.ok}</span>}
    </form>
  );
}

// ── « Qui fait quoi » : une ligne par fonction de la liste centrale (TASKS) ; une nouvelle fonction y apparaît d'elle-même
export type FnTask = { id: string; label: string; desc: string; studentData: boolean; fallback?: string; serverOnly?: boolean };
export type KeyedProvider = { id: string; name: string; eu: boolean; where: string; models: Model[]; defaults: Record<string, string | undefined> };

export function AssignTable({ tasks, providers, current, allowNonEu, problems }: {
  tasks: FnTask[]; providers: KeyedProvider[]; current: Record<string, { provider: string; model: string } | undefined>; allowNonEu: boolean;
  problems: Record<string, string | null>;
}) {
  const [state, action, pending] = useActionState<TaskState, FormData>(saveAssignments, undefined);
  const ready = useReady();
  const router = useRouter();
  const [sel, setSel] = useState<Record<string, { p: string; m: string }>>(() =>
    Object.fromEntries(tasks.map(t => [t.id, { p: current[t.id]?.provider ?? '', m: current[t.id]?.model ?? '' }])));
  // après l'enregistrement : ce qui a réellement été retenu (ex. modèle retiré remplacé)
  useEffect(() => { if (state?.tasks) setSel(Object.fromEntries(tasks.map(t => [t.id, { p: state.tasks![t.id]?.provider ?? '', m: state.tasks![t.id]?.model ?? '' }]))); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  // clé ajoutée depuis une ligne : dès que ses modèles sont connus, le modèle conseillé est choisi
  useEffect(() => {
    let changed = false; const next = { ...sel };
    for (const t of tasks) { const c = next[t.id]; const pr = providers.find(x => x.id === c.p);
      if (pr && !c.m) { next[t.id] = { p: c.p, m: pr.defaults[t.id] ?? pr.models[0]?.id ?? '' }; changed = true; } }
    if (changed) setSel(next);
  }, [providers]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t: string, p: string) => { const pr = providers.find(x => x.id === p); setSel({ ...sel, [t]: { p, m: pr ? (pr.defaults[t] ?? pr.models[0]?.id ?? '') : '' } }); };
  // tous les fournisseurs : ceux qui ont une clé, puis ceux de la liste sans clé (la clé se colle dans la ligne)
  const keyedIds = new Set(providers.map(p => p.id));
  const keyedNames = new Set(providers.map(p => p.name));
  const others = PRESETS.filter(x => x.id !== 'autre' && !keyedIds.has(x.id) && !keyedNames.has(x.name));
  // rédaction, relecture et correction des cours : une seule ligne (même IA pour « cours » et « relecture » ; circuit Claude si connecteur)
  const MERGED: Record<string, string[]> = tasks.some(t => t.id === 'cours') && tasks.some(t => t.id === 'relecture') ? { cours: ['relecture'] } : {};
  const hiddenIds = new Set(Object.values(MERGED).flat());
  const label = (t: FnTask) => MERGED[t.id] ? 'Cours (rédaction, relecture, correction)' : t.label;
  const rows = tasks.filter(t => !hiddenIds.has(t.id));
  return (
    <form method="post" onSubmit={send(action)} className="flex flex-col" data-assign>
      {rows.map(t => {
        const cur = sel[t.id];
        const pr = providers.find(x => x.id === cur.p);
        const preset = cur.p.startsWith('new:') ? PRESETS.find(x => x.id === cur.p.slice(4)) : undefined;
        const models = pr ? (pr.models.some(m => m.id === cur.m) || !cur.m ? pr.models : [...pr.models, { id: cur.m, label: cur.m }]) : [];
        const lock = (eu: boolean) => t.studentData && !eu && !allowNonEu;
        const problem = [t.id, ...(MERGED[t.id] ?? [])].map(id => problems[id]).find(Boolean) ?? null;
        const fb = t.fallback ? tasks.find(x => x.id === t.fallback) : undefined;
        return (
          <div key={t.id} className="grid gap-x-3 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_14px] items-center px-1 py-2 border-t border-soft first:border-t-0" data-task={t.id}>
            <span className="text-sm min-w-0 flex items-center gap-2"><strong className="truncate" data-tip={t.studentData ? 'Données d’élèves (sans nom) : fournisseur européen' : 'Aucune donnée d’élève : tout fournisseur'}>{label(t)}</strong>
              {pr && lock(pr.eu) && <span className="pill-xs bg-warm-soft text-warm-dark" data-tip={`${pr.name} est hors UE et la dérogation n’est pas accordée : choisissez une IA européenne.`}>⚠ bloqué</span>}</span>
            <span className={`dot md:order-last ${problem ? 'bg-line-strong' : 'bg-brand'}`} data-tip={problem ?? 'Prête'} data-ready={problem ? '0' : '1'} aria-label={problem ? `Pas prête : ${problem}` : 'Prête'} role="img" />
            <select className="field !min-h-9 !py-1 text-sm col-span-2 md:col-span-1" name={`task_${t.id}`} value={cur.p} onChange={e => pick(t.id, e.target.value)} aria-label={`Fournisseur pour ${label(t)}`}>
              <option value="">{fb ? `— Même IA que « ${MERGED[fb.id] || hiddenIds.has(fb.id) ? 'Cours' : fb.label} »${t.serverOnly ? ' (sauf connecteur)' : ''} —` : '— Aucune IA —'}</option>
              <optgroup label="Clé enregistrée">
                {providers.map(p => <option key={p.id} value={p.id} disabled={lock(p.eu)}>{p.name}{lock(p.eu) ? ' — 🔒 hors UE' : p.eu ? ' · Europe' : ''}</option>)}
              </optgroup>
              {!t.studentData && !t.serverOnly && <optgroup label="Sans clé">
                <option value="connecteur">Claude (connecteur, ton abonnement)</option>
              </optgroup>}
              <optgroup label="Clé à ajouter">
                {others.map(x => <option key={x.id} value={`new:${x.id}`} disabled={lock(x.eu)}>{x.name}{lock(x.eu) ? ' — 🔒 hors UE' : x.eu ? ' · Europe' : ''}</option>)}
              </optgroup>
            </select>
            {(MERGED[t.id] ?? []).map(id => <span key={id} className="contents"><input type="hidden" name={`task_${id}`} value={cur.p.startsWith('new:') ? '' : cur.p} /><input type="hidden" name={`model_${id}`} value={cur.m} /></span>)}
            <span className="col-span-2 md:col-span-1 min-w-0">
              {pr ? (
                <select className="field !min-h-9 !py-1 text-sm w-full" name={`model_${t.id}`} value={cur.m} onChange={e => setSel({ ...sel, [t.id]: { ...cur, m: e.target.value } })} aria-label={`Modèle pour ${label(t)}`}>
                  {models.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              ) : cur.p === 'connecteur' ? (
                <span className="text-[13px] text-ink-2" data-connector-note data-tip={MERGED[t.id] ? 'Tu commandes les cours dans le catalogue ; des agents Claude séparés rédigent, relisent, corrigent puis publient (Contenu › Connecteur Claude).' : 'Dans claude.ai : « fais le travail en attente de Syllig Study ». Suivi dans Contenu › Connecteur Claude.'}>
                  {MERGED[t.id] ? 'Circuit automatique Claude' : 'Par claude.ai'}</span>
              ) : preset ? (
                <InlineKey preset={preset.id} onSaved={id => { setSel(s0 => ({ ...s0, [t.id]: { p: id, m: '' } })); router.refresh(); }} />
              ) : <span className="muted text-sm hidden md:inline">—</span>}
            </span>
          </div>
        );
      })}
      {state?.error && <p role="alert" className="m-0 mt-2 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{state.error}</p>}
      {state?.ok && <p role="status" className="m-0 mt-2 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm">{state.ok}{state.notes?.length ? ` ${state.notes.join(' ')}` : ''}</p>}
      <div className="pt-2"><button className="btn btn-sm btn-primary" type="submit" disabled={pending || !ready || Object.values(sel).some(x => x.p.startsWith('new:'))}>{pending ? 'Vérification…' : 'Enregistrer'}</button></div>
    </form>
  );
}

// Clé collée directement dans une ligne de « Qui fait quoi » (pas de formulaire imbriqué : appel direct de l'action)
function InlineKey({ preset, onSaved }: { preset: string; onSaved: (providerId: string) => void }) {
  const p = PRESETS.find(x => x.id === preset)!;
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const verify = async () => {
    setBusy(true); setErr(null);
    const fd = new FormData(); fd.set('preset', preset); fd.set('key', key.trim()); fd.set('models', p.modelsHint ?? ''); fd.set('base_url', p.base ?? '');
    const r = await saveSlot(undefined, fd);
    setBusy(false);
    if (r?.ok && r.provider) onSaved(r.provider); else setErr(r?.error ?? 'Vérification impossible.');
  };
  return (
    <span className="flex flex-col gap-1">
      <span className="flex gap-2">
        <input className="field font-mono flex-1 min-w-0 !min-h-9 !py-1 text-sm" type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (key.trim()) void verify(); } }} placeholder={`Collez la clé ${p.name}`} aria-label={`Clé ${p.name}`} />
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !key.trim()} onClick={() => void verify()} data-tip={p.help || undefined}>{busy ? '…' : 'Vérifier'}</button>
      </span>
      {err && <span role="alert" className="text-xs font-semibold text-warm-dark">{err}</span>}
    </span>
  );
}

// ── « Mes clés » : ajouter une clé (fournisseur dans la liste + clé ; la technique est dans « Options avancées »)
export function AddKey({ configured, open }: { configured: string[]; open: boolean }) {
  const [shown, setShown] = useState(open);
  const [state, action, pending] = useActionState<KeyState, FormData>(saveSlot, undefined);
  const ready = useReady();
  const [id, setId] = useState('');
  const p = PRESETS.find(x => x.id === id);
  if (state?.ok) return <p role="status" className="m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm">✓ {state.ok} À choisir dans l’onglet Fonctions.</p>;
  if (!shown) return <div><button type="button" className="btn btn-sm" onClick={() => setShown(true)}>+ Ajouter une clé</button></div>;
  const other = p?.id === 'autre';
  return (
    <form method="post" onSubmit={send(action)} className="rounded-xl border border-line p-3 flex flex-col gap-2.5" data-slot>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] items-end">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">Fournisseur
          <select className="field" name="preset" value={id} onChange={e => setId(e.target.value)} required>
            <option value="">— Choisir —</option>
            {PRESETS.filter(x => !(x.builtin && configured.includes(x.id))).map(x => <option key={x.id} value={x.id}>{x.name}{x.where ? ` · ${x.eu ? 'Europe' : x.where}` : ''}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">Clé
          <input className="field font-mono" name="key" type="password" autoComplete="off" required disabled={!p} placeholder={p ? 'Collez la clé' : 'Choisissez le fournisseur'} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={pending || !ready || !p}>{pending ? 'Vérification…' : 'Vérifier et enregistrer'}</button>
      </div>
      {p && <p className="m-0 muted text-xs">{p.help}</p>}
      {other && (
        // « Autre » : ces informations sont indispensables
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Nom affiché<input className="field" name="name" required autoComplete="off" placeholder="ex. Infomaniak" /></label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Adresse de l’API<input className="field font-mono" name="base_url" required placeholder="https://…" autoComplete="off" /></label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Modèle<input className="field font-mono" name="models" autoComplete="off" placeholder="nom du modèle" /></label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Où sont traitées les données ?
            <select className="field" name="eu" defaultValue="non"><option value="non">Hors Union européenne</option><option value="oui">Dans l’Union européenne</option></select></label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Pays<input className="field" name="where" autoComplete="off" placeholder="ex. Suisse" /></label>
        </div>
      )}
      {p && !p.builtin && !other && (
        <details className="text-sm">
          <summary className="cursor-pointer muted">Options avancées (adresse de l’API, modèle)</summary>
          <div className="grid gap-3 sm:grid-cols-2 mt-2">
            <label className="flex flex-col gap-1.5 font-semibold">Adresse de l’API<input key={p.id} className="field font-mono" name="base_url" defaultValue={p.base ?? ''} autoComplete="off" /></label>
            <label className="flex flex-col gap-1.5 font-semibold">Modèle <span className="muted font-normal">(si le fournisseur ne publie pas sa liste)</span>
              <input key={`m-${p.id}`} className="field font-mono" name="models" defaultValue={p.modelsHint ?? ''} autoComplete="off" /></label>
          </div>
        </details>
      )}
      {state?.error && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2.5 text-sm">{state.error}</p>}
    </form>
  );
}

// « Tester » : diagnostic d'une clé enregistrée (temps de réponse, réponse structurée, réception au fil de l'eau, erreur et piste).
// `auto` : le test part dès l'ouverture (menu « ⋯ » de la clé).
export function TestKey({ provider, auto }: { provider: string; auto?: boolean }) {
  const [state, action, pending] = useActionState<KeyState, FormData>(testProvider, undefined);
  const ready = useReady();
  const sent = useRef(false);
  useEffect(() => { if (auto && ready && !sent.current) { sent.current = true; const fd = new FormData(); fd.set('provider', provider); startTransition(() => action(fd)); } }, [auto, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form method="post" onSubmit={send(action)} className="flex flex-col gap-2 min-w-0" data-test={provider}>
      <input type="hidden" name="provider" value={provider} />
      {pending && <span className="muted text-[13px]">Test en cours…</span>}
      {state?.ok && <span role="status" className="text-[13px] text-brand-dark font-semibold">✓ {state.ok}</span>}
      {state?.error && <span role="alert" className="text-[13px] text-warm-dark font-semibold">✗ {state.error}</span>}
      <span><button className="btn btn-sm" type="submit" disabled={pending || !ready}>{pending ? 'Test…' : state ? 'Tester de nouveau' : 'Tester'}</button></span>
    </form>
  );
}
