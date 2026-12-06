import type { CovCounts } from '@/lib/coverage-core';

// Barre de couverture du programme (maquette validée le 06/12/2026) : quatre parts d'un même bleu, du plus foncé (vérifié) au gris (sans cours).
export const COV_LABEL: Record<keyof CovCounts, [string, string]> = {
  cautionne: ['En ligne, vérifié', 'bg-[#1d34a8]'],
  controle: ['Écrit, en vérification', 'bg-[#6f86ee]'],
  a_rediger: ['Prévu, pas encore écrit', 'bg-[#c9d3fb]'],
  a_couvrir: ['Sans cours', 'bg-[#d5d8e2]'],
};

export function CoverageLegend({ s }: { s: CovCounts }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]" data-cov-legend>
      {(Object.keys(COV_LABEL) as (keyof CovCounts)[]).map(k => <span key={k} className="inline-flex items-center gap-1.5">
        <i className={`inline-block w-[11px] h-[11px] rounded-[3px] ${COV_LABEL[k][1]}`} aria-hidden="true" />{COV_LABEL[k][0]} <b className="tabular-nums" data-cov-part={k}>{s[k]} %</b></span>)}
    </div>
  );
}

export function CoverageBar({ s, h = 'h-4', label }: { s: CovCounts; h?: string; label: string }) {
  return (
    <div className={`flex ${h} rounded-[5px] overflow-hidden gap-[2px] bg-white`} role="img" aria-label={label}>
      {(Object.keys(COV_LABEL) as (keyof CovCounts)[]).filter(k => s[k] > 0).map(k =>
        <i key={k} className={`block h-full ${COV_LABEL[k][1]}`} style={{ width: `${s[k]}%` }} data-part={k} data-tip={`${COV_LABEL[k][0]} : ${s[k]} %`} data-tip-fixed="" />)}
    </div>
  );
}
