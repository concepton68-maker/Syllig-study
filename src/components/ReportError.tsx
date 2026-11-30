'use client';
import { useState } from 'react';

// « Signaler une erreur » sur une question (qualité des cours, RM-CRS-026) : une raison courte, un texte facultatif (300 caractères).
// Rien n'est envoyé à une IA avec un nom : les relecteurs ne reçoivent que la question et la raison.
const REASONS = [['corrige_faux', 'Corrigé faux'], ['enonce_ambigu', 'Énoncé ambigu'], ['faute', 'Faute'], ['autre', 'Autre']] as const;

export function ReportError({ ctx, refId, q }: { ctx: 'exercices' | 'copie' | 'seance' | 'soumission'; refId: string; q: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  if (state === 'done') return <span className="text-xs muted self-start" role="status" data-report-done>Merci, c’est noté : le cours sera vérifié.</span>;
  if (!open) return <button type="button" className="text-xs muted underline self-start min-h-8 bg-transparent border-0 p-0 cursor-pointer" onClick={() => setOpen(true)} data-report-open>Signaler une erreur</button>;
  const send = async () => {
    setState('busy');
    const r = await fetch('/api/signalement', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ctx, ref: refId, q, reason, note: note.trim() || undefined }) }).catch(() => null);
    setState(r?.ok ? 'done' : 'error');
  };
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2 p-3 max-w-full" data-report-form>
      <span className="text-sm font-semibold">Qu’est-ce qui ne va pas ?</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Raison">
        {REASONS.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={reason === v} data-reason={v} onClick={() => setReason(v)}
          className={`pill !py-1 text-[13px] border ${reason === v ? 'bg-brand text-white border-brand' : 'bg-white border-line text-ink-2'}`}>{l}</button>)}
      </div>
      <textarea className="field text-sm min-h-16" maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder="En quelques mots (facultatif)" aria-label="Précision (facultatif)" />
      <span className="flex items-center gap-2">
        <button type="button" className="btn btn-sm btn-primary" disabled={!reason || state === 'busy'} onClick={() => void send()} data-report-send>{state === 'busy' ? 'Envoi…' : 'Envoyer'}</button>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>Annuler</button>
        <span className="text-xs muted ml-auto">{note.length}/300</span>
      </span>
      {state === 'error' && <span className="text-xs text-warm-dark" role="alert">Envoi impossible, réessaie plus tard.</span>}
    </div>
  );
}
