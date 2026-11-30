import { AuthSplit as AuthFrame } from '../AuthSplit';
import { userForToken } from '@/lib/password';
import { NewPasswordForm } from './Form';

const BACK = { href: '/connexion', label: '‹ Retour à la connexion' };

export const metadata = { title: 'Nouveau mot de passe' };
export const dynamic = 'force-dynamic';

export default async function NewPassword({ searchParams }: { searchParams: Promise<{ jeton?: string }> }) {
  const token = (await searchParams).jeton ?? '';
  const u = await userForToken(token);
  if (!u) return (
    <AuthFrame back={BACK} title="Lien expiré" sub="Ce lien a déjà servi ou n’est plus valable (48 h).">
      <a className="btn btn-primary" href="/connexion/oubli">Faire une nouvelle demande</a>
    </AuthFrame>
  );
  return (
    <AuthFrame back={BACK} title="Nouveau mot de passe" sub={`Compte : ${u.display_name} (${u.login})`}>
      <NewPasswordForm token={token} login={u.login} />
    </AuthFrame>
  );
}
