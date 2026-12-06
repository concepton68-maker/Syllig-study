// Couverture du programme en pourcentages (maquette validée le 06/12/2026, RM-CRS-032) — calcul pur.
// Unité : un attendu du programme officiel recopié (content/<niveau>/attendus.json), hors attendus écartés (thèmes exclus).
// Parts : en ligne et vérifié (cautionne), écrit en vérification (controle), prévu pas encore écrit (a_rediger), sans cours (a_couvrir).
// « Écrit » = cautionne + controle. Pourcentages entiers répartis au plus grand reste : les quatre parts font exactement 100.
export type CovCounts = { cautionne: number; controle: number; a_rediger: number; a_couvrir: number };
export const COV_PARTS = ['cautionne', 'controle', 'a_rediger', 'a_couvrir'] as const;

export function shares(c: CovCounts): CovCounts & { total: number; ecrit: number } {
  const total = COV_PARTS.reduce((s, k) => s + c[k], 0);
  if (!total) return { cautionne: 0, controle: 0, a_rediger: 0, a_couvrir: 0, total: 0, ecrit: 0 };
  const raw = COV_PARTS.map(k => (c[k] * 100) / total);
  const out = raw.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (rest <= 0) break; out[i]++; rest--; }
  const [cautionne, controle, a_rediger, a_couvrir] = out;
  return { cautionne, controle, a_rediger, a_couvrir, total, ecrit: cautionne + controle };
}
