import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { AuthSplit } from './AuthSplit';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Connexion' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  // retour après connexion : seulement l'autorisation du connecteur Claude
  const { suite } = await searchParams;
  const next = suite && suite.startsWith('/oauth/authorize?') ? suite : '';
  if (await currentUser()) redirect(next || '/');
  return (
    <AuthSplit title="Connexion" sub="Élève ou parent, accédez à votre espace personnel.">
      <LoginForm next={next} />
    </AuthSplit>
  );
}
