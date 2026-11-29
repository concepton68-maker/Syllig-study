import type { Couverture, Fondement } from '@/lib/rules';

// Pastilles courtes du référentiel (règle Minimalisme) : le détail est dans l'infobulle.
const F: Record<Fondement, { cls: string; tip: string }> = {
  loi: { cls: 'bg-warm-soft text-warm-dark', tip: 'Fondée sur un texte de loi (article cité dans la fiche)' },
  science: { cls: 'bg-brand-soft text-brand-dark', tip: 'Fondée sur des travaux scientifiques (référence citée dans la fiche)' },
  choix: { cls: 'bg-soft text-ink-2', tip: 'Choix du propriétaire' },
};
const C: Record<Couverture, { cls: string; tip: string }> = {
  oui: { cls: 'bg-[#E7F8EE] text-[#1B5E3A]', tip: 'Le code applique la règle' },
  partiel: { cls: 'bg-warm-soft text-warm-dark', tip: 'Le code applique la règle en partie' },
  non: { cls: 'bg-soft text-ink-2', tip: 'Décidée, pas (ou plus) dans le code' },
};

export function FondementPill({ f }: { f: Fondement }) {
  const x = F[f] ?? F.choix;
  return <span className={`pill-xs justify-self-start ${x.cls}`} data-tip={x.tip} data-pill="fondement">{f}</span>;
}
export function CouverturePill({ c, gap }: { c: Couverture; gap?: boolean }) {
  const x = C[c] ?? C.non;
  return <span className={`pill-xs justify-self-start ${x.cls}`} data-tip={`${x.tip}${gap ? ' · écart décrit dans la fiche' : ''}`} data-pill="code">
    <span className="sm:hidden mr-1">code</span>{c}{gap ? ' ⚠' : ''}</span>;
}
export function TestPill({ ok }: { ok: boolean }) {
  return <span className={`pill-xs justify-self-start ${ok ? 'bg-[#E7F8EE] text-[#1B5E3A]' : 'bg-soft text-ink-2'}`} data-tip={ok ? 'Un test automatique la vérifie' : 'Aucun test automatique'} data-pill="test">
    <span className="sm:hidden mr-1">test</span>{ok ? 'oui' : 'non'}</span>;
}
