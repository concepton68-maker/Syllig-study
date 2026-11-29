'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { confirmSubmit, splitQuestion } from './Dialog';

// Menu « ⋯ » d'une ligne (règle Minimalisme) : positionné à l'écran (jamais coupé par la zone qui défile), fermé par Échap
// ou un clic ailleurs. Le menu reste monté une fois ouvert (caché ensuite) : une confirmation (askConfirm) peut donc renvoyer
// son formulaire après la fermeture. <MenuPanel> : élément qui ouvre un petit panneau dans le menu (renommer, changer une clé…).
type Ctx = { panel: string | null; setPanel: (p: string | null) => void };
const MenuCtx = createContext<Ctx>({ panel: null, setPanel: () => {} });

export function RowMenu({ children, label = 'Autres actions', className = '', width, trigger, triggerClass = 'btn btn-sm' }: {
  children: React.ReactNode; label?: string; className?: string; width?: number;
  trigger?: React.ReactNode; triggerClass?: string;   // bouton texte (ex. « + Ajouter ») au lieu de « ⋯ »
}) {
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(x => x !== null && x !== undefined && x !== false);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [panel, setPanel] = useState<string | null>(null);
  const btn = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const close = () => { setOpen(false); setPanel(null); };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => { if (box.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return; close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
    // un panneau ouvert (champ à remplir) ne se ferme pas au défilement ni au clavier du téléphone qui redimensionne l'écran
    const onMove = (e: Event) => { if (panel || (e.target instanceof Node && box.current?.contains(e.target))) return; close(); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey); window.addEventListener('scroll', onMove, true); window.addEventListener('resize', onMove);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove); };
  }, [open, panel]);
  if (!items.length) return <span className={`w-[34px] shrink-0 ${className}`} />;
  const toggle = () => {
    if (open) return close();
    const r = btn.current!.getBoundingClientRect();
    const up = r.bottom + 220 > window.innerHeight && r.top > 240;
    const w = Math.min(width ?? 240, window.innerWidth - 16);
    const horiz = r.right < w + 8 ? { left: Math.max(8, r.left) } : { right: Math.max(8, window.innerWidth - r.right) };
    setPos({ position: 'fixed', ...horiz, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), ...(width ? { width: w } : {}) });
    setMounted(true); setOpen(true);
  };
  // un élément du menu choisi : le menu se ferme (après l'envoi du formulaire), sauf pour ouvrir un panneau
  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-menu-open]') || t.closest('[data-menu-panel]')) return;
    if (t.closest('.menu-item')) setTimeout(close, 0);
  };
  return (
    <span className={`shrink-0 inline-flex ${className}`} data-row-menu>
      {trigger ? <button ref={btn} type="button" className={triggerClass} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>{trigger}</button>
        : <button ref={btn} type="button" className="btn btn-sm btn-icon" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={toggle}><MoreHorizontal size={16} aria-hidden="true" /></button>}
      {mounted && <div ref={box} role="menu" className="menu-pop" data-panel={panel ?? undefined}
        style={{ ...pos, ...(open ? {} : { display: 'none' }) }} onClick={onClick} onSubmit={e => { if (panel && !(e.target as HTMLElement).closest?.('[data-keep-open]')) setTimeout(close, 0); }}>
        <MenuCtx.Provider value={{ panel, setPanel }}>{items}</MenuCtx.Provider>
      </div>}
    </span>
  );
}

/** Élément du menu qui ouvre un panneau (formulaire court) à la place de la liste. */
export function MenuPanel({ label, children, tone, bare, keepOpen }: { label: string; children: React.ReactNode; tone?: 'danger'; bare?: boolean;
  keepOpen?: boolean;   // le panneau reste ouvert après l'envoi (il affiche un résultat : lien créé, test, clé vérifiée)
}) {
  const c = useContext(MenuCtx);
  if (c.panel === label) return (
    <div className={bare ? 'flex flex-col' : 'menu-panel'} data-menu-panel={label} data-keep-open={keepOpen ? '' : undefined}>
      {!bare && <div className="flex items-center justify-between gap-2"><strong className="text-[13px]">{label}</strong>
        <button type="button" className="text-[13px] font-semibold text-brand-dark" onClick={() => c.setPanel(null)}>Retour</button></div>}
      {children}
    </div>);
  return <button type="button" role="menuitem" className={`menu-item ${tone === 'danger' ? 'text-warm-dark' : ''}`} data-menu-open={label} onClick={() => c.setPanel(label)}>{label}</button>;
}

/** Copier un texte (identifiant…) dans le presse-papiers. */
export function MenuCopy({ text, label }: { text: string; label: string }) {
  return <button type="button" role="menuitem" className="menu-item" onClick={() => { navigator.clipboard?.writeText(text).catch(() => null); }}>{label}</button>;
}

/** Action du menu envoyée au serveur (champs cachés), avec confirmation de l'application si besoin. */
export function MenuAction({ action, fields, label, confirm, danger }: {
  action: (f: FormData) => void | Promise<void>; fields: Record<string, string | number | (string | number)[]>; label: string; confirm?: string; danger?: boolean;
}) {
  return (
    <form action={action}>
      {Object.entries(fields).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}-${i}`} type="hidden" name={k} value={x} />))}
      <button type="submit" role="menuitem" className={`menu-item ${danger ? 'text-warm-dark' : ''}`}
        onClick={confirm ? e => confirmSubmit(e, { ...splitQuestion(confirm), confirmLabel: label, tone: danger ? 'danger' : 'primary' }) : undefined}>{label}</button>
    </form>
  );
}
