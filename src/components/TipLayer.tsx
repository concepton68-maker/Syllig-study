'use client';
import { useEffect, useRef } from 'react';

// Infobulles sur un élément qui coupe ce qui dépasse (titre tronqué par « … » : classe truncate, ou data-tip-fixed) : la bulle CSS (::after)
// y serait rognée et seule son ombre se verrait. On la remplace par une bulle posée au-dessus de la page (position fixe).
// La bulle vit dans un conteneur rendu par ce composant : rien n'est ajouté ni modifié ailleurs dans la page (pas d'écart à l'hydratation).
export function TipLayer() {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = layer.current;
    if (!box || !window.matchMedia('(hover: hover)').matches) return;
    let cur: HTMLElement | null = null;
    const hide = () => { box.replaceChildren(); cur = null; };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]');
      if (el === cur) return;
      hide();
      if (!el || !el.dataset.tip || !el.matches('.truncate, [data-tip-fixed]')) return;
      cur = el;
      const tip = document.createElement('div');
      tip.className = 'tip-float';
      tip.setAttribute('role', 'tooltip');
      tip.textContent = el.dataset.tip;
      box.appendChild(tip);
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
      const below = el.dataset.tipPos === 'bottom' || r.top - t.height - 8 < 4;
      tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), window.innerWidth - t.width - 8)}px`;
      tip.style.top = `${below ? r.bottom + 8 : r.top - t.height - 8}px`;
    };
    document.addEventListener('pointerover', over);
    window.addEventListener('scroll', hide, true);
    document.addEventListener('pointerdown', hide);
    return () => { document.removeEventListener('pointerover', over); window.removeEventListener('scroll', hide, true); document.removeEventListener('pointerdown', hide); hide(); };
  }, []);
  return <div ref={layer} aria-live="off" data-tip-layer />;
}
