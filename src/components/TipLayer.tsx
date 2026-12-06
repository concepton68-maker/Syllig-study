'use client';
import { useEffect } from 'react';

// Infobulles sur un élément qui coupe ce qui dépasse (titre tronqué par « … », overflow caché) : la bulle CSS (::after)
// y serait rognée et seule son ombre se verrait. On la remplace alors par une bulle posée au-dessus de la page (position fixe).
export function TipLayer() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    let tip: HTMLDivElement | null = null;
    let cur: HTMLElement | null = null;
    const hide = () => { tip?.remove(); tip = null; cur = null; };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]');
      if (el === cur) return;
      hide();
      if (!el || !el.dataset.tip) return;
      const cs = getComputedStyle(el);
      if (cs.overflow === 'visible' && cs.overflowX === 'visible' && cs.overflowY === 'visible' && !el.hasAttribute('data-tip-fixed')) return;
      el.setAttribute('data-tip-fixed', '');
      cur = el;
      tip = document.createElement('div');
      tip.className = 'tip-float';
      tip.setAttribute('role', 'tooltip');
      tip.textContent = el.dataset.tip;
      document.body.appendChild(tip);
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
      const below = el.dataset.tipPos === 'bottom' || r.top - t.height - 8 < 4;
      const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), window.innerWidth - t.width - 8);
      tip.style.left = `${left}px`;
      tip.style.top = `${below ? r.bottom + 8 : r.top - t.height - 8}px`;
    };
    document.addEventListener('pointerover', over);
    window.addEventListener('scroll', hide, true);
    document.addEventListener('pointerdown', hide);
    return () => { document.removeEventListener('pointerover', over); window.removeEventListener('scroll', hide, true); document.removeEventListener('pointerdown', hide); hide(); };
  }, []);
  return null;
}
