// Avis des élèves sur les cours (maquette validée le 07/12/2026, RM-CRS-038) — calcul pur, testable.
// Définitions exactes :
// - avis : note de compréhension de 1 à 5 étoiles, une seule par élève et par version publiée (la version en ligne seule compte ;
//   une nouvelle version repart de zéro) ; moyenne arithmétique des notes ;
// - réussite au 1er essai : part des bonnes réponses parmi les PREMIÈRES réponses de chaque élève à chaque question corrigée par la
//   plateforme, toutes sources mêlées (exercices, révisions et entraînements, évaluations notées, où une réponse vide compte fausse),
//   de cette même version. Le 1er essai est cherché sur toute la période, puis seuls ceux des RATING_DAYS derniers jours comptent ;
// - fenêtre : avis et 1ers essais des RATING_DAYS (60) derniers jours ;
// - le classement se fait sur les valeurs AFFICHÉES (moyenne arrondie au dixième, pourcentage entier) ; sous FRAGILE élèves,
//   l'estimation est dite fragile ;
// - élèves : nombre d'élèves DIFFÉRENTS. Rien n'est conclu tant que les avis OU les résultats viennent de moins de MIN_STUDENTS élèves
//   (« la machine ne s'emballe pas ») ; rien ne part seul chez Claude : le propriétaire décide.
export const MIN_STUDENTS = 8;
export const RATING_DAYS = 60;
export const FRAGILE = 30;         // sous 30 élèves : « estimation fragile »
export const LOW_STARS = 2.5;        // avis bas : moyenne ≤ 2,5 étoiles
export const LOW_SUCCESS = 0.5;      // résultats bas : moins de 50 % de réussite au 1er essai
export const REASONS = [
  { id: 'long', label: 'Trop long' },
  { id: 'mots', label: 'Mots difficiles' },
  { id: 'etapes', label: 'Il manque des étapes' },
  { id: 'exemples', label: 'Exemples pas clairs' },
] as const;
export type ReasonId = typeof REASONS[number]['id'];
export const STAR_LABELS = ['Pas du tout', 'Un peu', 'À moitié', 'Presque tout', 'Tout compris'] as const;
export const isReason = (v: unknown): v is ReasonId => REASONS.some(r => r.id === v);

export type Verdict = 'trop_tot' | 'modele' | 'peu_clair' | 'trompeur' | 'exigeant';
export const VERDICT: Record<Verdict, { label: string; tip: string }> = {
  trop_tot: { label: 'Trop tôt', tip: `Moins de ${MIN_STUDENTS} élèves différents : rien n’est conclu` },
  modele: { label: 'Cours modèle', tip: 'Avis haut (plus de 2,5 étoiles) et réussite au 1er essai d’au moins 50 % : donné en exemple à Claude pour la même matière' },
  peu_clair: { label: 'Peu clair', tip: 'Avis bas (2,5 étoiles ou moins) et réussite au 1er essai sous 50 %' },
  trompeur: { label: 'Trompeusement facile', tip: 'Avis haut (plus de 2,5 étoiles) et réussite au 1er essai sous 50 %' },
  exigeant: { label: 'Exigeant, efficace', tip: 'Avis bas (2,5 étoiles ou moins) et réussite au 1er essai d’au moins 50 %' },
};

export type RatingIn = { student: string; stars: number; reasons: string[]; at?: Date };
export type AnswerIn = { student: string; qid: string; correct: boolean; at: Date };
export type Stats = {
  raters: number; avg: number | null; reasons: Record<ReasonId, number>; withReasons: number;
  answerers: number; success: number | null; worst: { qid: string; rate: number; total: number }[]; verdict: Verdict;
};

/** Valeurs affichées : moyenne au dixième, pourcentage entier (le classement suit ce que l'on voit). */
export const shownAvg = (avg: number) => Math.round(avg * 10) / 10;
export const shownPct = (x: number) => Math.round(x * 100);
export function verdictOf(raters: number, avg: number | null, answerers: number, success: number | null): Verdict {
  if (raters < MIN_STUDENTS || answerers < MIN_STUDENTS || avg === null || success === null) return 'trop_tot';
  const low = shownAvg(avg) <= LOW_STARS, bad = shownPct(success) < LOW_SUCCESS * 100;
  return low ? (bad ? 'peu_clair' : 'exigeant') : (bad ? 'trompeur' : 'modele');
}

/** Avis d'une version (un par élève : le dernier gardé si doublon) et premières réponses de chaque élève à chaque question.
 *  `since` : seuls les avis et les 1ers essais à partir de cette date comptent (le 1er essai est cherché avant de filtrer). */
export function statsFrom(ratings: RatingIn[], answers: AnswerIn[], since?: Date): Stats {
  const byStudent = new Map<string, RatingIn>();
  for (const r of ratings) if (r.stars >= 1 && r.stars <= 5 && (!since || !r.at || r.at >= since)) byStudent.set(r.student, r);
  const rs = [...byStudent.values()];
  const reasons = Object.fromEntries(REASONS.map(r => [r.id, 0])) as Record<ReasonId, number>;
  let withReasons = 0;
  for (const r of rs) { const ok = [...new Set(r.reasons.filter(isReason))]; if (ok.length) withReasons++; for (const id of ok) reasons[id]++; }
  const avg = rs.length ? rs.reduce((n, r) => n + r.stars, 0) / rs.length : null;
  const first = new Map<string, AnswerIn>();
  for (const a of answers) { const k = `${a.qid}|${a.student}`; const c = first.get(k); if (!c || a.at < c.at) first.set(k, a); }
  const firsts = [...first.values()].filter(a => !since || a.at >= since);
  const answerers = new Set(firsts.map(a => a.student)).size;
  const success = firsts.length ? firsts.filter(a => a.correct).length / firsts.length : null;
  const perQ = new Map<string, { ok: number; total: number }>();
  for (const a of firsts) { const g = perQ.get(a.qid) ?? { ok: 0, total: 0 }; g.total++; if (a.correct) g.ok++; perQ.set(a.qid, g); }
  const worst = [...perQ].map(([qid, g]) => ({ qid, rate: g.ok / g.total, total: g.total })).filter(q => q.total >= MIN_STUDENTS && q.rate < LOW_SUCCESS)
    .sort((a, b) => a.rate - b.rate || a.qid.localeCompare(b.qid)).slice(0, 3);
  return { raters: rs.length, avg, reasons, withReasons, answerers, success, worst, verdict: verdictOf(rs.length, avg, answerers, success) };
}

const pct = (x: number) => `${shownPct(x)} %`;
/** Précision préremplie pour « Faire relire par Claude » : des chiffres par cours seulement, aucune donnée d'élève. */
export function ratingNote(s: Stats): string {
  if (s.verdict !== 'peu_clair' && s.verdict !== 'trompeur') return '';
  const head = s.verdict === 'peu_clair'
    ? `Avis des élèves : ${shownAvg(s.avg!).toFixed(1).replace('.', ',')} étoiles sur 5 pour la compréhension (${s.raters} élèves), ${pct(s.success!)} de réussite au 1er essai.`
    : `Avis des élèves : ${shownAvg(s.avg!).toFixed(1).replace('.', ',')} étoiles sur 5 pour la compréhension (${s.raters} élèves), mais ${pct(s.success!)} de réussite au 1er essai.`;
  const why = REASONS.filter(r => s.reasons[r.id] > 0).sort((a, b) => s.reasons[b.id] - s.reasons[a.id]).map(r => `${r.label.toLowerCase()} (${s.reasons[r.id]})`);
  const worst = s.worst.map(q => `${q.qid} (${pct(q.rate)})`);
  return [head, why.length ? `Ce qui était difficile : ${why.join(', ')}.` : '', worst.length ? `Questions les plus ratées : ${worst.join(', ')}.` : '',
    s.verdict === 'peu_clair' ? 'Rendre la leçon plus claire sur ces points (étapes intermédiaires, exemple résolu pas à pas, mots expliqués).'
      : 'Ajouter des exemples résolus et des points de contrôle qui font vraiment pratiquer ce qui est ensuite demandé.'].filter(Boolean).join(' ');
}
