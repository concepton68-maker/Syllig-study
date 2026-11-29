import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { Logo } from '@/components/Logo';
import { decideAction } from './actions';

export const metadata = { title: 'Autoriser Claude' };
export const dynamic = 'force-dynamic';

// Autorisation du connecteur Claude (OAuth, PKCE) : un administrateur connecté accepte ; Claude reçoit un code à usage unique.
type Q = { response_type?: string; client_id?: string; redirect_uri?: string; state?: string; code_challenge?: string; code_challenge_method?: string };
export default async function Authorize({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const [client] = q.client_id ? await sql<{ client_name: string; redirect_uris: string[] }[]>`select client_name, redirect_uris from oauth_clients where client_id = ${q.client_id}` : [];
  const bad = !client ? 'Application inconnue : ajoute de nouveau le connecteur dans Claude.'
    : !q.redirect_uri || !client.redirect_uris.includes(q.redirect_uri) ? 'Adresse de retour non autorisée.'
    : q.response_type !== 'code' || !q.code_challenge || q.code_challenge_method !== 'S256' ? 'Demande incomplète (PKCE S256 obligatoire).' : null;
  const u = await currentUser();
  if (!bad && !u) redirect(`/connexion?suite=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(q as Record<string, string>)}`)}`);
  const notAdmin = u && !u.roles.includes('admin');
  return (
    <main className="h-full overflow-y-auto pane flex items-center justify-center p-6 bg-[#F6F7FB]">
      <section className="card max-w-lg w-full flex flex-col gap-4" data-oauth>
        <Logo id="logo-oauth" />
        {bad || notAdmin ? <>
          <h1 className="text-xl font-bold m-0">Autorisation impossible</h1>
          <p className="m-0" role="alert">{bad ?? 'Seul un compte administrateur peut relier Claude à Syllig Study.'}</p>
        </> : <>
          <h1 className="text-xl font-bold m-0">Relier {client!.client_name || 'Claude'} à Syllig Study ?</h1>
          <p className="m-0 text-[15px]">Claude pourra, avec ton compte <strong>{u!.login}</strong> :</p>
          <ul className="m-0 pl-5 list-disc text-[15px] flex flex-col gap-1">
            <li>lire les programmes et le catalogue des cours, avec la consigne de rédaction ;</li>
            <li>lire un cours existant pour le relire ;</li>
            <li>déposer des cours : ils arrivent en <strong>brouillon dans « À relire »</strong>, jamais publiés sans toi.</li>
          </ul>
          <p className="m-0 text-sm muted">Aucune donnée d’élève n’est accessible. Tu peux couper l’accès à tout moment dans Contenu › IA.</p>
          <form action={decideAction} className="flex gap-2 justify-end">
            {Object.entries(q).map(([k, v]) => typeof v === 'string' && <input key={k} type="hidden" name={k} value={v} />)}
            <button className="btn" type="submit" name="decision" value="non">Refuser</button>
            <button className="btn btn-primary" type="submit" name="decision" value="oui" data-oauth-allow>Autoriser</button>
          </form>
        </>}
      </section>
    </main>
  );
}
