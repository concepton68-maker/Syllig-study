import type { NameStyle } from '@/lib/settings';

// Prénom de l'élève écrit joliment (maquette validée le 30/11/2026, RM-AFF-015) : une seule couleur pleine du thème
// (--name-color sur fond clair, --name-color-dark sur la barre sombre), jamais de dégradé ni de halo.
// Trois écritures au choix de l'élève : calligraphie (Great Vibes), élégant (Playfair Display italique + point doré),
// manuscrit (Dancing Script + « ✦ » dans la deuxième couleur du thème). Un prénom trop long est coupé par « … »,
// le prénom entier reste en infobulle.
export function StudentName({ name, style, size, tip }: { name: string; style: NameStyle; size: 'bar' | 'hero' | 'preview'; tip?: boolean }) {
  return (
    <span className={`sname sname-${size}`} data-student-name={size} data-name-style={style} data-tip={tip ? name : undefined} data-tip-pos={size === 'bar' ? 'bottom' : undefined}>
      <span className="sname-text">{name}</span>
      {style === 'elegant' && <span className="sname-dot" aria-hidden="true" />}
      {style === 'manuscrit' && <span className="sname-star" aria-hidden="true">✦</span>}
    </span>
  );
}
