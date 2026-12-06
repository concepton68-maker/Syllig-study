import Link from 'next/link';
import { BackLink } from './BackLink';

// En-tête d'une séance de travail (leçon, exercices, évaluation).
// Sur ordinateur : bouton « Quitter », matière et chapitre, titre complet, outils du temps à droite.
// Sur téléphone (moins de 640 px, validé le 30/11/2026) : un bloc compact de deux lignes fines.
//  - Ligne 1 : « ‹ », titre sur une ligne (titre entier en infobulle), étape ; `end` à droite (ex. « Passer cette leçon »).
//  - Ligne 2 : les outils du temps (Pause, temps du jour, pastille « temps compté ») et `aside`.
//  - La matière est cachée. La hauteur passe d'environ 130–160 px à moins de 100 px (test e2e-telephone).
export function WorkHeader({ back, guard, kicker, title, step, stepMore, end, children }: {
  back?: string;            // lien « Quitter » (absent pendant une évaluation commencée)
  guard?: string | null;    // planning Cadré ou Strict : séance pas finie, on demande avant de quitter (RM-TPS-017)
  kicker?: string;          // matière · chapitre… (caché sur téléphone)
  title: string;
  step: string;             // « ① Leçon », « ② Exercices »…
  stepMore?: string;        // complément montré seulement sur grand écran (« tentative 2 »)
  end?: React.ReactNode;    // action courte à droite du titre
  children?: React.ReactNode;   // outils : ActivityTracker, pastille « Partie 2 sur 5 »…
}) {
  const full = `${title} · ${step}${stepMore ? ` · ${stepMore}` : ''}`;
  return (
    <div className="card p-4 flex flex-wrap items-center justify-between gap-3 qhead work-head" data-work-head>
      <div className="work-head-top flex items-center gap-3 flex-wrap min-w-0">
        {back && (guard ? <BackLink href={back} guard={guard} />
          : <Link className="btn work-back" href={back}><span aria-hidden="true">‹</span><span className="max-sm:sr-only"> Quitter</span></Link>)}
        <div className="work-title min-w-0" data-tip={full} data-tip-pos="bottom" tabIndex={0}>
          {kicker && <div className="lbl">{kicker}</div>}
          <h1 className="font-[family-name:var(--font-display)] !text-lg font-bold m-0 leading-snug" aria-label={full}>
            <span className="work-title-text">{title}</span> <span className="work-step">· {step}{stepMore && <span className="max-sm:hidden"> · {stepMore}</span>}</span>
          </h1>
        </div>
        {end && <div className="work-end shrink-0">{end}</div>}
      </div>
      {children && <div className="work-tools flex items-center gap-2.5">{children}</div>}
    </div>
  );
}
