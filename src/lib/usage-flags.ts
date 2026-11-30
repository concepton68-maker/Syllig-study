// Surveillance après publication (qualité des cours, RM-CRS-027) : questions au taux d'échec anormal. Calcul pur, testable.
// Définition exacte : pour chaque question de la version publiée, la PREMIÈRE réponse de chaque élève sur les 60 derniers jours
// (exercices, révisions et entraînements, évaluations notées ; questions corrigées par la plateforme seulement).
// Signalée si au moins 10 premières réponses et plus de 80 % fausses.
export const FLAG_RATE = 0.8;
export const FLAG_MIN_ANSWERS = 10;
export const FLAG_DAYS = 60;
export type Flag = { place: 'exercices' | 'evaluation'; qid: string; wrong: number; total: number };
export type FirstTry = { course_id: number; place: 'exercices' | 'evaluation'; qid: string; student: string; correct: boolean; at: Date };
/** Calcul pur (testable) : premières réponses par élève, puis seuils. */
export function flagsFrom(answers: FirstTry[]): Map<number, Flag[]> {
  const first = new Map<string, FirstTry>();
  for (const a of answers) {
    const k = `${a.course_id}|${a.place}|${a.qid}|${a.student}`;
    const cur = first.get(k);
    if (!cur || a.at < cur.at) first.set(k, a);
  }
  const agg = new Map<string, { course_id: number; place: Flag['place']; qid: string; wrong: number; total: number }>();
  for (const a of first.values()) {
    const k = `${a.course_id}|${a.place}|${a.qid}`;
    const g = agg.get(k) ?? { course_id: a.course_id, place: a.place, qid: a.qid, wrong: 0, total: 0 };
    g.total++; if (!a.correct) g.wrong++;
    agg.set(k, g);
  }
  const out = new Map<number, Flag[]>();
  for (const g of agg.values()) if (g.total >= FLAG_MIN_ANSWERS && g.wrong > FLAG_RATE * g.total) {
    out.set(g.course_id, [...(out.get(g.course_id) ?? []), { place: g.place, qid: g.qid, wrong: g.wrong, total: g.total }]);
  }
  return out;
}
