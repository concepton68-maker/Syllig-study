'use client';
import { useEffect } from 'react';

// Clavier du téléphone (validé le 30/11/2026). Quand un champ de réponse prend le focus sur un écran tactile étroit :
//  - html[data-kb] masque la barre d'onglets et la barre du haut (globals.css) : environ 150 px rendus aux questions ;
//  - le champ (et la barre de touches maths qui le suit) est ramené dans la partie visible de sa zone qui défile, un peu
//    au-dessus du milieu pour que la question reste lisible au-dessus. La partie visible est celle du `visualViewport`
//    (sur iPhone, le clavier recouvre la page sans la redimensionner).
// Seules les zones de contenu défilent : la page elle-même n'est jamais déplacée (écran fixe).
// Sans effet sur le temps de travail : aucun événement n'est émis ni intercepté (ActivityTracker écoute les gestes à part).
const EDITABLE = 'textarea, math-field, [contenteditable=""], [contenteditable="true"], input:not([type=radio]):not([type=checkbox]):not([type=range]):not([type=submit]):not([type=button]):not([type=reset]):not([type=file]):not([type=hidden]):not([type=color])';

const isEditable = (el: Element | null): el is HTMLElement => !!el && el instanceof HTMLElement && el.matches(EDITABLE) && !(el as HTMLInputElement).readOnly;
const scrollable = (el: HTMLElement) => { const cs = getComputedStyle(el); return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1; };

/** Ramène `target` dans la partie visible de ses zones qui défilent (jamais la page entière) : la question entière si elle tient,
 *  sinon le champ en bas de la partie visible avec le plus possible de la question au-dessus. Les bandeaux collants (progression
 *  des réponses) en haut de la zone sont retirés de la partie visible. */
export function revealField(target: HTMLElement) {
  const box = (target.closest('[data-math-answer]') as HTMLElement | null) ?? target;
  const question = box.parentElement?.closest('section') as HTMLElement | null;
  const vv = window.visualViewport;
  const viewTop = vv ? vv.offsetTop : 0, viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  for (let p = box.parentElement; p && p !== document.body; p = p.parentElement) {
    if (!scrollable(p)) continue;
    const pr = p.getBoundingClientRect();
    let top = Math.max(pr.top, viewTop) + 8;
    const bottom = Math.min(pr.bottom, viewBottom) - 8;
    for (const st of p.querySelectorAll<HTMLElement>('.sticky')) {
      const sr = st.getBoundingClientRect();
      if (sr.height && sr.top <= top + 4 && sr.bottom > top - 8 && !st.contains(box)) top = Math.max(top, sr.bottom + 8);
    }
    const room = bottom - top;
    const r = box.getBoundingClientRect();
    const qTop = question ? Math.min(question.getBoundingClientRect().top, r.top) : r.top;
    if (qTop >= top && r.bottom <= bottom) return;          // question et champ déjà visibles : on ne bouge rien
    const delta = r.height >= room ? r.top - top               // champ plus grand que la place : son haut en haut
      : r.bottom - qTop <= room ? qTop - top                    // la question entière tient
      : r.bottom - bottom;                                      // sinon le champ en bas, la fin de la question au-dessus
    p.scrollTop += delta;
  }
}

export function PhoneKeyboard() {
  useEffect(() => {
    const small = window.matchMedia('(max-width: 1023px) and (pointer: coarse)');
    const html = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined, off: ReturnType<typeof setTimeout> | undefined;
    const current = () => { const a = document.activeElement; return isEditable(a) ? a : null; };
    const reveal = (delay: number) => { clearTimeout(timer); timer = setTimeout(() => { const a = current(); if (a && html.dataset.kb) revealField(a); }, delay); };
    const onIn = (e: FocusEvent) => {
      if (!small.matches || !isEditable(e.target as Element)) return;
      clearTimeout(off);
      if (!html.dataset.kb) html.dataset.kb = '1';
      reveal(350);   // le temps que le clavier s'ouvre et que les barres s'effacent
    };
    const onOut = () => { clearTimeout(off); off = setTimeout(() => { if (!current()) delete html.dataset.kb; }, 250); };
    const onResize = () => { if (html.dataset.kb) reveal(120); };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    window.visualViewport?.addEventListener('resize', onResize);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut);
      window.visualViewport?.removeEventListener('resize', onResize); window.removeEventListener('resize', onResize);
      clearTimeout(timer); clearTimeout(off); delete html.dataset.kb;
    };
  }, []);
  return null;
}
