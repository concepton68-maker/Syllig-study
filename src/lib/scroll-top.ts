/** Ramène le début d'une zone de contenu en vue. Sur grand écran la zone défile elle-même ; sur téléphone elle ne défile
 *  pas (c'est `main` qui défile) : on remonte alors `main` jusqu'au haut de la carte qui la contient. */
export function scrollAreaToTop(el: HTMLElement | null) {
  if (!el) return;
  if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) { el.scrollTo({ top: 0 }); return; }
  const card = (el.closest('section, article') as HTMLElement | null) ?? el;
  if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
}
