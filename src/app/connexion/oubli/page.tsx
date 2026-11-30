import { AuthSplit as AuthFrame } from '../AuthSplit';
import { ForgotForm } from './Form';

const BACK = { href: '/connexion', label: '‹ Retour à la connexion' };

export const metadata = { title: 'Mot de passe oublié' };

export default function Forgot() {
  return (
    <AuthFrame back={BACK} title="Mot de passe oublié" sub="Indique ton identifiant (ou ton e-mail pour un compte parent). On prévient la bonne personne.">
      <ForgotForm />
    </AuthFrame>
  );
}
