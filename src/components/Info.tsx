'use client';
// « ⓘ » : la définition, la période ou l'explication d'un chiffre, en infobulle (règle Minimalisme : rien n'est retiré,
// le détail reste à portée, au survol, au clavier ou au toucher). `pos="bottom"` près du haut d'une zone qui défile.
// Un clic (ou un toucher) sur « ⓘ » ne coche pas la case d'un <label> et n'ouvre pas un <details> : il montre seulement la bulle.
export function Info({ tip, pos, className = '', label = 'Définition', hook }: { tip: string; pos?: 'bottom'; className?: string; label?: string; hook?: string }) {
  return <span className={`muted text-sm font-normal cursor-help ${className}`} tabIndex={0} data-tip={tip} data-tip-pos={pos} aria-label={`${label} : ${tip}`}
    onClick={e => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).focus(); }}
    {...(hook ? { [`data-${hook}`]: '' } : {})}>ⓘ</span>;
}
