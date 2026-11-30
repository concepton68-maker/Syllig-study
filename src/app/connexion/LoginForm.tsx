'use client';
import { useActionState, useState } from 'react';
import { Lock, User } from 'lucide-react';
import { loginAction } from './actions';

export function LoginForm({ next = '' }: { next?: string }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const [shown, setShown] = useState(false);
  return (
    <form action={action} className="flex flex-col">
      {next && <input type="hidden" name="suite" value={next} />}
      <label className="auth-label" htmlFor="login">Identifiant ou e-mail</label>
      <div className="auth-box">
        <User size={22} aria-hidden="true" />
        <input className="auth-input" id="login" name="login" autoComplete="username" placeholder="Identifiant ou e-mail" required autoFocus
          autoCapitalize="none" spellCheck={false} />
      </div>
      <label className="auth-label mt-6" htmlFor="password">Mot de passe</label>
      <div className="auth-box">
        <Lock size={22} aria-hidden="true" />
        <input className="auth-input has-toggle" id="password" name="password" type={shown ? 'text' : 'password'} autoComplete="current-password"
          placeholder="Mot de passe" required />
        <button type="button" className="auth-toggle" data-toggle-password aria-pressed={shown} aria-controls="password"
          aria-label={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={() => setShown(s => !s)}>
          {shown ? 'Masquer' : 'Voir'}
        </button>
      </div>
      <label className="auth-check mt-5"><input type="checkbox" name="remember" value="1" data-remember /> Rester connecté sur cet appareil</label>
      {state?.error && <p role="alert" className="mt-4 mb-0 text-[15px] font-medium rounded-lg px-3 py-2" style={{ backgroundColor: '#FCE8EC', color: '#8A1C38' }}>{state.error}</p>}
      <button className="auth-submit mt-6" type="submit" disabled={pending}>{pending ? 'Connexion…' : 'Se connecter'}</button>
      <div className="flex flex-wrap justify-between gap-x-5 gap-y-2 mt-7">
        <a href="/connexion/oubli" className="auth-link">Mot de passe oublié ?</a>
        <a href="/confidentialite" className="auth-link auth-link-2">Confidentialité</a>
      </div>
    </form>
  );
}
