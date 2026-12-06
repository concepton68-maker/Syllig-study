'use client';
import { useEffect, useRef, useState } from 'react';

// Le temps compte tant que la page de travail est visible et qu'un geste a eu lieu depuis moins de `idleSeconds` (10 min par défaut :
// le délai laisse le temps au brouillon et à la réflexion). Mesuré : page cachée = autre onglet, fenêtre réduite, écran verrouillé,
// autre application sur téléphone ; une fenêtre posée à côté sur ordinateur laisse la page visible.
// Au-delà du délai : « Tu es là ? » avec un compte à rebours de 60 s ; sans réponse, la séance se ferme et le temps s'arrête
// au dernier geste (décision du propriétaire, 26/11/2026). Jamais pendant une évaluation (son chrono officiel continue).
// En plus, sans effet sur le temps : « geste dans la dernière minute » (rythme). Rien de ce qui est tapé n'est transmis.
const COUNTDOWN = 60;
// Pause demandée par l'élève (validé le 29/11/2026) : raison choisie, précision libre ; le temps ne compte pas, la page est masquée.
// En évaluation, le chrono s'arrête : la page est rechargée pour que le serveur recalcule le temps restant à la reprise.
const REASONS = [['repas', 'Repas'], ['besoin', 'Besoin d’une pause'], ['appel', 'On m’appelle'], ['toilettes', 'Toilettes'], ['autre', 'Autre']] as const;
type Pause = { id: string; reason: string; note: string | null; since: string };
const fmtSince = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export function ActivityTracker({ kind, courseId, idleSeconds = 600, todaySec, goalMin, seance, canPause = true, where }: { kind: string; courseId: number | null; idleSeconds?: number; todaySec?: number; goalMin?: number | null; seance?: { due: number; offsetSec: number; open: boolean; start: string } | null; guard?: string | null; canPause?: boolean; where?: string }) {
  const session = useRef<string | null>(null);
  const lastInput = useRef(Date.now());
  const [away, setAway] = useState(false);
  const [paused, setPaused] = useState(false);
  const [left, setLeft] = useState(COUNTDOWN);
  // temps du jour affiché en direct : toujours le total compté par le serveur (au chargement, puis renvoyé à chaque signal accepté)
  const [today, setToday] = useState(todaySec ?? 0);
  const [pause, setPause] = useState<Pause | null>(null);
  const pauseRef = useRef<Pause | null>(null);
  pauseRef.current = pause;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<string>('besoin');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    let stopped = false;
    const mark = () => { lastInput.current = Date.now(); setPaused(false); setAway(false); setLeft(COUNTDOWN); };
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart', 'mousemove'] as const;
    // capture : le défilement des zones intérieures (pas seulement de la fenêtre) compte comme activité
    events.forEach(e => window.addEventListener(e, mark, { passive: true, capture: true }));
    const isActive = () => document.visibilityState === 'visible' && Date.now() - lastInput.current < idleSeconds * 1000;
    const gesture = () => Date.now() - lastInput.current < 60_000;
    const post = (body: object) => fetch('/api/activity', { method: 'POST', body: JSON.stringify(body), keepalive: true }).then(r => r.json()).catch(() => null);

    post({ action: 'start', kind, courseId }).then(r => { if (!stopped && r?.session) { session.current = r.session; if (r.pause) setPause(r.pause); } });
    const timer = setInterval(() => {
      const idle = Date.now() - lastInput.current;
      const inPause = !!pauseRef.current;
      setPaused(inPause || idle >= idleSeconds * 1000);
      if (!inPause && idle >= idleSeconds * 1000 && document.visibilityState === 'visible' && kind !== 'evaluation') setAway(true);
      if (session.current) post({ action: 'beat', session: session.current, active: !inPause && isActive(), gesture: !inPause && gesture(), paused: inPause })
        .then(r => { if (!stopped && typeof r?.today === 'number') setToday(r.today); });
    }, 15_000);
    const end = () => {
      if (session.current) navigator.sendBeacon('/api/activity', JSON.stringify({ action: 'end', session: session.current, active: !pauseRef.current && isActive(), gesture: !pauseRef.current && gesture() }));
      session.current = null;
    };
    window.addEventListener('pagehide', end);
    return () => {
      stopped = true;
      clearInterval(timer);
      events.forEach(e => window.removeEventListener(e, mark, { capture: true }));
      window.removeEventListener('pagehide', end);
      end();
    };
  }, [kind, courseId, idleSeconds]);

  // compte à rebours : sans réponse, la séance se ferme (le temps sans geste n'est pas compté) et l'élève revient à son accueil
  useEffect(() => {
    if (!away) return;
    const t = setInterval(() => setLeft(n => n - 1), 1000);
    return () => clearInterval(t);
  }, [away]);
  const closing = useRef(false);
  useEffect(() => {
    if (!away || left > 0 || closing.current) return;
    closing.current = true;
    const s = session.current;
    session.current = null;
    const abandoned = Math.min(3600, Math.round((Date.now() - lastInput.current) / 1000));
    (s ? fetch('/api/activity', { method: 'POST', body: JSON.stringify({ action: 'end', session: s, active: false, abandoned }) }).catch(() => null) : Promise.resolve())
      .finally(() => { window.location.href = '/eleve?ferme=1'; });
  }, [away, left]);

  // l'écran de pause affiche depuis combien de temps (rafraîchi chaque minute)
  useEffect(() => { if (!pause) return; const t = setInterval(() => tick(n => n + 1), 20_000); return () => clearInterval(t); }, [pause]);
  const startPause = async () => {
    setErr(null);
    if (!session.current) return;
    const r = await fetch('/api/activity', { method: 'POST', body: JSON.stringify({ action: 'pause_start', session: session.current, reason, note: note.trim() || undefined }) }).then(x => x.json().then(j => ({ ok: x.ok, j }))).catch(() => null);
    if (!r?.ok || !r.j?.pause) { setErr(r?.j?.error ?? 'La pause n’a pas pu commencer. Réessaie.'); return; }
    setAsking(false); setNote('');
    if (kind === 'evaluation') { window.location.reload(); return; }   // le serveur masque la copie et arrête le chrono
    setPause({ id: r.j.pause, reason, note: note.trim() || null, since: new Date().toISOString() });
    setPaused(true);
  };
  const resume = async () => {
    const p = pause;
    if (!p) return;
    await fetch('/api/activity', { method: 'POST', body: JSON.stringify({ action: 'pause_end', pause: p.id }) }).catch(() => null);
    lastInput.current = Date.now();
    if (kind === 'evaluation') { window.location.reload(); return; }   // le chrono repart avec le temps qui restait
    setPause(null); setPaused(false);
  };
  const reasonLabel = (r: string) => REASONS.find(x => x[0] === r)?.[1] ?? r;

  const mins = Math.floor(today / 60);
  const statusText = pause ? 'En pause' : paused ? (kind === 'evaluation' ? 'Temps de travail en pause (le chrono de l’évaluation continue)' : 'Temps de travail en pause') : 'Temps de travail compté';
  return (
    <>
      {canPause && !pause && (
        <button type="button" className="btn btn-sm inline-flex items-center gap-1.5 work-pause" onClick={() => { setErr(null); setAsking(true); }} data-pause-open>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1" width="3" height="10" rx="1" fill="currentColor" /><rect x="7.5" y="1" width="3" height="10" rx="1" fill="currentColor" /></svg><span className="max-sm:sr-only">Pause</span></button>
      )}
      {asking && (
        <div role="dialog" aria-modal="true" aria-labelledby="pause-title" className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-pause-dialog>
          <div className="card w-full max-w-md flex flex-col gap-3">
            <h2 id="pause-title" className="text-xl font-semibold m-0">Faire une pause</h2>
            <span className="text-sm text-ink-2">Pourquoi ? (ton parent le verra)</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Raison">
              {REASONS.map(([id, label]) => <label key={id} className={`btn btn-sm rounded-full ${reason === id ? 'btn-primary' : ''}`}>
                <input type="radio" name="pause_reason" value={id} checked={reason === id} onChange={() => setReason(id)} className="sr-only" />{label}</label>)}
            </div>
            <input className="field" value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Précise si tu veux" aria-label="Précise si tu veux" data-pause-note />
            <span className="text-xs muted">Pendant la pause, le temps ne compte pas et la page est masquée{kind === 'evaluation' ? ' ; le chrono de l’évaluation est arrêté' : ''}. Tu reprends quand tu veux, là où tu en étais.</span>
            {err && <span role="alert" className="text-sm text-warm-dark">{err}</span>}
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAsking(false)}>Annuler</button>
              <button type="button" className="btn btn-primary" onClick={startPause} data-pause-start>Mettre en pause</button></div>
          </div>
        </div>
      )}
      {pause && (
        <div role="dialog" aria-modal="true" aria-labelledby="paused-title" className="fixed inset-0 z-50 bg-surface-2 flex items-center justify-center p-4" data-paused>
          <div className="card w-full max-w-md flex flex-col items-center gap-2.5 text-center !py-8">
            <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="27" className="fill-brand-soft" /><rect x="19" y="16" width="6" height="24" rx="2" className="fill-brand" /><rect x="31" y="16" width="6" height="24" rx="2" className="fill-brand" /></svg>
            <h2 id="paused-title" className="text-2xl font-bold m-0">En pause depuis {fmtSince(Date.now() - new Date(pause.since).getTime())}</h2>
            <span className="text-ink-2">{reasonLabel(pause.reason)}{pause.note ? ` · « ${pause.note} »` : ''}</span>
            {where && <span className="text-sm muted">{where}</span>}
            <button type="button" className="btn btn-primary min-h-[52px] px-8 text-base mt-2" onClick={resume} autoFocus data-pause-resume>Reprendre</button>
            {kind === 'evaluation' && <span className="text-xs muted">Les questions sont cachées et le chrono est arrêté pendant la pause.</span>}
          </div>
        </div>
      )}
      {/* planning (RM-TPS-015) : la séance du jour à la place de l'objectif ; le temps hors séance du jour (avant l'ouverture) n'y compte pas */}
      {todaySec !== undefined && seance && kind !== 'evaluation' && (() => {
        const sm = Math.max(0, Math.floor((today - seance.offsetSec) / 60));
        return (
          <span className="flex items-center gap-2 text-[13px] font-semibold whitespace-nowrap" data-seance-bar aria-label={seance.open ? `Ta séance ${sm} minutes sur ${seance.due}` : `Ta séance commence à ${seance.start}`}>
            {!seance.open ? <>Séance à {seance.start.replace(':', ' h ').replace(' h 00', ' h')}</> : sm >= seance.due ? <>Séance faite ✓</> : <>Séance {sm} / {seance.due} min
              <span className="w-20 max-sm:w-10 h-2 rounded-full bg-track overflow-hidden"><span className="block h-2 rounded-full bg-brand" style={{ width: `${Math.min(100, (sm / seance.due) * 100)}%` }} /></span></>}
          </span>);
      })()}
      {todaySec !== undefined && !seance && (
        <span className="flex items-center gap-2 text-[13px] font-semibold whitespace-nowrap" data-today-bar aria-label={goalMin ? `Aujourd’hui ${mins} minutes sur ${goalMin}` : `Aujourd’hui ${mins} minutes`}>
          {goalMin ? <>{mins >= goalMin ? 'Objectif du jour atteint' : `Aujourd’hui ${mins} / ${goalMin} min`}
            <span className="w-20 max-sm:w-10 h-2 rounded-full bg-track overflow-hidden"><span className="block h-2 rounded-full bg-brand" style={{ width: `${Math.min(100, (mins / goalMin) * 100)}%` }} /></span></>
            : <>Aujourd’hui {mins} min</>}
        </span>
      )}
      {/* sur téléphone : une simple pastille de couleur, le texte en infobulle (Minimalisme) */}
      <span className={`pill work-status ${paused ? 'bg-soft text-ink-2' : 'bg-brand-soft text-brand-dark'}`} aria-live="polite" tabIndex={0} data-tip-pos="bottom" data-tip={statusText} data-status={paused ? 'pause' : 'compte'}>
        <span className={`w-2 h-2 rounded-full shrink-0 ${paused ? 'bg-muted-2' : 'bg-brand'}`} aria-hidden="true" />
        <span className="max-sm:sr-only">{statusText}</span>
      </span>
      {away && (
        <div role="dialog" aria-modal="true" aria-labelledby="away-title" className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-6">
          <div className="card max-w-sm flex flex-col gap-3">
            <h2 id="away-title" className="text-xl font-semibold">Tu es là ?</h2>
            <p className="muted m-0">Rien n’a bougé depuis {Math.round(idleSeconds / 60)} min. La séance se ferme dans <strong className="text-ink" data-countdown>{Math.max(0, left)} s</strong>.</p>
            <button className="btn btn-primary" type="button" autoFocus onClick={() => { lastInput.current = Date.now(); setAway(false); setPaused(false); setLeft(COUNTDOWN); }}>Je suis là</button>
          </div>
        </div>
      )}
    </>
  );
}
