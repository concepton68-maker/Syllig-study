'use client';
import { useRouter } from 'next/navigation';

// Choix du niveau (rubrique Cours : Avancement et Couverture) : la page change aussitôt (étape gardée dans le tunnel)
export function LevelSelect({ levels, current, stage, path = '/contenu/tunnel' }: { levels: { code: string; name: string }[]; current: string; stage?: string; path?: string }) {
  const router = useRouter();
  return (
    <select aria-label="Niveau" value={current} data-tunnel-level
      onChange={e => router.push(`${path}?${new URLSearchParams({ niveau: e.target.value, ...(stage ? { etape: stage } : {}) })}`)}
      className="h-9 rounded-full border border-soft bg-white px-3 text-sm font-semibold max-w-[60vw]">
      {levels.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
    </select>
  );
}
