'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

// RM-EVA-018 : ailleurs dans l'espace élève, une évaluation en cours reste visible, avec son temps et « Reprendre »
export function EvalBanner({ courseId, deadline, paused }: { courseId: number; deadline: number | null; paused: boolean }) {
  const path = usePathname();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const href = `/eleve/cours/${courseId}/evaluation`;
  if (path === href) return null;
  const min = deadline ? Math.max(0, Math.ceil((deadline - now) / 60_000)) : null;
  return (
    <div className="shrink-0 flex items-center justify-between gap-3 rounded-2xl bg-ink text-white px-4 py-2.5" role="status" data-eval-banner>
      <span className="text-sm sm:text-base">{paused ? 'Évaluation en pause' : <>Évaluation en cours{min !== null && <> · <strong>{min} min</strong></>}</>}</span>
      <Link href={href} className="btn btn-primary btn-sm shrink-0" data-eval-resume>Reprendre</Link>
    </div>
  );
}
