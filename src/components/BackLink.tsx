'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { askConfirm } from './Dialog';

// « Quitter » pendant une séance du planning pas finie (Cadré ou Strict, RM-TPS-017) : on demande, sans bloquer.
export function BackLink({ href, guard }: { href: string; guard: string }) {
  const router = useRouter();
  return (
    <Link className="btn work-back" href={href} data-back-guard onClick={async e => {
      e.preventDefault();
      if (await askConfirm({ title: guard, message: 'Tu veux vraiment arrêter maintenant ?', confirmLabel: 'Arrêter quand même', cancelLabel: 'Continuer ma séance' })) router.push(href);
    }}><span aria-hidden="true">‹</span><span className="max-sm:sr-only"> Quitter</span></Link>
  );
}
