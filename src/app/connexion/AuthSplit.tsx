import { BookOpen, Pencil, Target, Users } from 'lucide-react';
import { Logo } from '@/components/Logo';

// Écran partagé des pages d'accès (connexion, mot de passe oublié, nouveau mot de passe), maquette du 30/11/2026.
// Couleurs pleines seulement (aucun dégradé). Sur téléphone, la moitié gauche devient un bandeau : logo et accroche.
const POINTS = [
  { icon: BookOpen, tone: 'auth-chip-pink', text: 'Des leçons claires pour mieux comprendre.' },
  { icon: Pencil, tone: 'auth-chip-blue', text: 'Des exercices adaptés au niveau de l’élève.' },
  { icon: Target, tone: 'auth-chip-yellow', text: 'Des révisions ciblées pour consolider les acquis.' },
  { icon: Users, tone: 'auth-chip-green', text: 'Un suivi des progrès accessible aux parents.' },
];

function Books() {
  return (
    <svg className="auth-books" viewBox="0 0 220 150" aria-hidden="true">
      <path d="M152 18 L160 4 M170 26 L184 12 M176 42 L192 38" stroke="#F7D58A" strokeWidth="5" strokeLinecap="round" fill="none" />
      <ellipse cx="104" cy="140" rx="96" ry="7" fill="rgb(0 0 0 / .18)" />
      {/* livre rose (dessous) */}
      <path d="M14 98 L162 90 L176 106 L176 128 L28 136 L14 120 Z" fill="#E58FA6" />
      <path d="M28 112 L176 106 L176 128 L28 136 Z" fill="#F4B6C8" />
      <path d="M32 116 L168 110 L168 124 L32 130 Z" fill="#FDF4EC" />
      <path d="M14 98 L28 112 L28 136 L14 120 Z" fill="#D97A95" />
      {/* livre bleu (dessus) */}
      <path d="M36 60 L170 52 L184 66 L184 88 L50 96 L36 80 Z" fill="#3F67A8" />
      <path d="M50 72 L184 66 L184 88 L50 96 Z" fill="#5B85C6" />
      <path d="M150 70 L180 68.6 L180 85 L150 86.6 Z" fill="#FDF4EC" />
      <path d="M36 60 L50 72 L50 96 L36 80 Z" fill="#335A97" />
    </svg>
  );
}

export function AuthSplit({ title, sub, children, back }: { title: string; sub: string; children: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <main className="auth-page h-full flex flex-col lg:flex-row overflow-hidden">
      <section className="auth-hero relative overflow-hidden shrink-0 lg:w-1/2 lg:h-full">
        <span className="auth-blob auth-blob-1" aria-hidden="true" />
        <span className="auth-blob auth-blob-2" aria-hidden="true" />
        <svg className="auth-wave hidden lg:block" viewBox="0 0 800 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 40 C140 0 260 10 400 40 C540 70 660 60 800 20 V120 H0 Z" />
        </svg>
        <div className="auth-hero-in relative h-full flex flex-col">
          <span className="auth-logo"><Logo onDark size="lg" id="logo-auth" /></span>
          <p className="auth-headline" data-headline>
            <span>Comprendre.</span> <span>S’entraîner.</span>{' '}
            <span className="whitespace-nowrap"><span className="relative inline-block">Progresser
              <svg className="auth-stroke" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true">
                <path d="M4 12 C40 4 70 3 100 7 C130 10 160 6 196 5" stroke="#F4B6C8" strokeWidth="5" strokeLinecap="round" fill="none" />
              </svg>
            </span>.</span>
          </p>
          <div className="auth-more hidden lg:flex flex-col">
            <p className="auth-lead">Un accompagnement scolaire personnalisé, du collège au lycée, en complément des cours et dans le respect des programmes officiels.</p>
            <ul className="auth-points">
              {POINTS.map(({ icon: Icon, tone, text }) => (
                <li key={text}><span className={`auth-chip ${tone}`}><Icon size={18} aria-hidden="true" /></span>{text}</li>
              ))}
            </ul>
            <div className="auth-bottom">
              <p className="auth-quote">Apprendre à son rythme, gagner en autonomie et en confiance.</p>
              <Books />
            </div>
          </div>
          <p className="auth-foot hidden lg:block">Collège et lycée · Programmes officiels</p>
        </div>
      </section>

      <section className="auth-side pane relative flex-1 min-h-0 overflow-y-auto flex">
        {/* décor coupé dans son propre cadre : il n'élargit jamais la zone qui défile (RM-AFF-021) */}
        <span className="auth-dots" aria-hidden="true"><span className="auth-dot auth-dot-1" /><span className="auth-dot auth-dot-2" /></span>
        <div className="auth-form relative w-full flex flex-col lg:my-auto">
          <h1 className="auth-title">{title}</h1>
          <p className="auth-sub">{sub}</p>
          <div className="mt-7">{children}</div>
          {back && <a href={back.href} className="auth-link mt-6 self-start">{back.label}</a>}
        </div>
      </section>
    </main>
  );
}
