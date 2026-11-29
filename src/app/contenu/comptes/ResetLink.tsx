'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { makeResetLink } from './reset-actions';

// Crée un lien à usage unique (48 h) pour qu'un compte choisisse un nouveau mot de passe ; à transmettre par SMS, messagerie…
// `auto` : le lien est créé dès l'ouverture (menu « ⋯ » d'une ligne).
export function ResetLink({ login, label = 'Créer un lien', auto }: { login?: string; label?: string; auto?: boolean }) {
  const [state, action, pending] = useActionState(makeResetLink, undefined);
  const [copied, setCopied] = useState(false);
  const form = useRef<HTMLFormElement>(null), sent = useRef(false);
  useEffect(() => { if (auto && login && !sent.current) { sent.current = true; form.current?.requestSubmit(); } }, [auto, login]);
  return (
    <form ref={form} action={action} className="flex flex-wrap items-center gap-2 min-w-0" data-reset-link>
      {login ? <input type="hidden" name="login" value={login} />
        : <input className="field !min-h-9 !py-1 text-sm flex-[1_1_220px] min-w-0" name="login" required autoComplete="off" placeholder="E-mail ou identifiant du compte" aria-label="E-mail ou identifiant du compte" />}
      {!(auto && (pending || state?.link)) && <button className="btn btn-sm" type="submit" disabled={pending}>{pending ? 'Un instant…' : label}</button>}
      {auto && pending && <span className="muted text-sm">Création du lien…</span>}
      {state?.error && <p role="alert" className="basis-full m-0 text-sm text-warm-dark">{state.error}</p>}
      {state?.link && (
        <div className="basis-full flex flex-wrap items-center gap-2 rounded-xl bg-brand-soft px-2.5 py-2 text-[13px] min-w-0">
          <code className="flex-1 min-w-0 break-all select-all">{state.link}</code>
          <button type="button" className="btn btn-sm" onClick={() => { navigator.clipboard?.writeText(state.link!).then(() => setCopied(true)).catch(() => null); }}
            data-tip={`Valable 48 h, une seule fois. À envoyer à ${state.name} (SMS, messagerie…).`}>{copied ? 'Copié ✓' : 'Copier'}</button>
        </div>
      )}
    </form>
  );
}
