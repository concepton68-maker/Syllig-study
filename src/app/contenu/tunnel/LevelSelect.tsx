'use client';
import { useRouter } from 'next/navigation';

// Choix du niveau du tunnel : la page change aussitôt (étape gardée)
export function LevelSelect({ levels, current, stage }: { levels: { code: string; name: string }[]; current: string; stage: string }) {
  const router = useRouter();
  return (
    <select aria-label="Niveau" value={current} data-tunnel-level
      onChange={e => router.push(`/contenu/tunnel?${new URLSearchParams({ niveau: e.target.value, etape: stage })}`)}
      className="h-9 rounded-full border border-soft bg-white px-3 text-sm font-semibold max-w-[60vw]">
      {levels.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
    </select>
  );
}
