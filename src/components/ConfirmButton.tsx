'use client';
import { useFormStatus } from 'react-dom';
import { confirmSubmit, splitQuestion } from './Dialog';

// Bouton d'envoi avec confirmation (fenêtre de l'application, jamais celle du navigateur) et état « en cours »
export function ConfirmButton({ message, confirmLabel, cancelLabel, danger, className, children, ...rest }: { message?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; className?: string; children: React.ReactNode } & { [k: `data-${string}`]: string | boolean | undefined }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} {...rest}
      onClick={message ? e => confirmSubmit(e, { ...splitQuestion(message), confirmLabel: confirmLabel ?? 'Oui, confirmer', cancelLabel, tone: danger ? 'danger' : 'primary' }) : undefined}>
      {pending ? 'Un instant…' : children}
    </button>
  );
}
