// Compétences mesurées (maquette validée par le propriétaire le 29/11/2026) : onglet « Compétences » du Bilan du parent.
// Calcul pur, sans accès à la base (lecture des réponses : src/lib/skills-data.ts ; test : tests/unit-competences.ts).
//
// DÉFINITION EXACTE (règles RM-COMP-101 à RM-COMP-110, referentiel/revisions-ciblees.json, competences-mesurees.json, petit-entrainement.json)
//  - Période : les 60 derniers jours glissants (réponses datées d'après maintenant − 60 × 24 h).
//  - Une « réponse » est le PREMIER ESSAI de l'élève à une question, à chaque fois que cette question lui est posée :
//      · série d'exercices remise : chaque question corrigée par la plateforme (QCM, numérique, réponse courte), juste ou fausse
//        selon la correction automatique enregistrée à la remise (exercise_submissions.auto_results) ; date : la remise ;
//      · séance de révision, d'entraînement ou de petit entraînement : chaque question répondue (une seule réponse possible par
//        question et par séance : review_items.correct) ; date : la réponse ;
//      · copie d'évaluation notée qui n'est pas renvoyée par « Faire refaire » (status 'graded', redo_at null) : chaque question
//        corrigée par la plateforme, juste SEULEMENT si elle a reçu tous ses points (note validée ≥ points de la question) ;
//        date : la remise de la copie ;
//      · points de contrôle de la leçon : le format des cours ne leur associe aucune compétence, ils ne comptent donc pas.
//    Les essais suivants d'un même passage (deuxième essai d'un point de contrôle) n'existent pas ailleurs et ne comptent pas.
//    Questions ouvertes (rédigées, vérifiées par l'élève ou notées à la main) : jamais comptées. Question laissée sans réponse
//    (série remise ou copie rendue avec le champ vide) : aucun essai, pas comptée.
//  - Une réponse compte pour chaque compétence déclarée de la question (Question.skills ; libellé dans doc.skills), d'après la
//    version du cours réellement passée. Question sans compétence, cours ancien sans compétences : rien n'est compté.
//  - Une ligne = une compétence (son identifiant) dans une matière : « bonnes / réponses », date de la dernière réponse.
//  - État : « réussie » si au moins 5 réponses et au moins 80 % de bonnes ; « à revoir » si au moins 5 réponses et moins de 80 % ;
//    « peu de réponses » (gris) en dessous de 5 réponses. Aucun score global, aucune moyenne entre compétences, aucune tendance.
import { autoCorrect, evalQuestions, type CourseDocument, type Question } from './course-format';

export const SKILL_WINDOW_DAYS = 60;
export const SKILL_MIN_ANSWERS = 5;
export const SKILL_OK_RATE = 0.8;

export type SkillSource = 'exercices' | 'revisions' | 'entrainements' | 'petits' | 'evaluations';
export const SOURCE_LABEL: Record<SkillSource, string> = { exercices: 'exercices', revisions: 'révisions', entrainements: 'entraînements', petits: 'petits entraînements', evaluations: 'évaluations' };
export type SkillRef = { id: string; label: string };
/** Une réponse mesurée : premier essai à une question corrigée par la plateforme, avec les compétences de la question. */
export type SkillAnswer = { subject: string; course_id: number; skills: SkillRef[]; correct: boolean; at: Date; source: SkillSource };
export type SkillState = 'reussie' | 'a_revoir' | 'peu';
export type SkillRow = { key: string; id: string; label: string; ok: number; total: number; last: Date; state: SkillState; bySource: Partial<Record<SkillSource, number>> };
export type SkillSubject = { subject: string; skills: SkillRow[] };

const refs = (doc: CourseDocument, q: Question): SkillRef[] => [...new Set(q.skills ?? [])].map(id => ({ id, label: doc.skills?.find(s => s.id === id)?.label ?? id }));
const platform = (q: Question) => autoCorrect(q, '') !== null;
// réponses données (absentes : on ne sait pas, tout compte) ; un champ vide n'est pas un essai
const answered = (given: Record<string, string> | null | undefined, id: string) => !given || String(given[id] ?? '').trim() !== '';

/** Série d'exercices remise : les questions corrigées à la remise (auto_results ne contient que celles-là). */
export function exerciseAnswers(doc: CourseDocument, auto: Record<string, boolean> | null, given?: Record<string, string> | null): { qid: string; skills: SkillRef[]; correct: boolean }[] {
  return doc.exercises.items.filter(q => auto && q.id in auto && platform(q) && answered(given, q.id)).map(q => ({ qid: q.id, skills: refs(doc, q), correct: auto![q.id] === true }));
}
/** Réponse d'une séance (révision, entraînement) : clé de la banque `ex:<id>` ; les points de contrôle (`cp:`) n'ont pas de compétence. */
export function reviewAnswer(doc: CourseDocument, key: string, correct: boolean): { skills: SkillRef[]; correct: boolean } | null {
  if (!key.startsWith('ex:')) return null;
  const q = doc.exercises.items.find(x => x.id === key.slice(3));
  return q && platform(q) ? { skills: refs(doc, q), correct } : null;
}
/** Copie notée : questions corrigées par la plateforme ; juste seulement avec tous les points. */
export function evaluationAnswers(doc: CourseDocument, variant: number, scores: Record<string, number> | null, given?: Record<string, string> | null): { qid: string; skills: SkillRef[]; correct: boolean }[] {
  if (!scores) return [];
  return evalQuestions(doc, variant).filter(q => platform(q) && q.id in scores && typeof q.points === 'number' && answered(given, q.id))
    .map(q => ({ qid: q.id, skills: refs(doc, q), correct: Number(scores[q.id]) >= q.points! - 1e-9 }));
}

export function skillState(ok: number, total: number): SkillState {
  if (total < SKILL_MIN_ANSWERS) return 'peu';
  return ok >= SKILL_OK_RATE * total - 1e-9 ? 'reussie' : 'a_revoir';
}

/** Le tableau : une ligne par compétence et par matière, sur les 60 derniers jours (les réponses plus anciennes sont écartées). */
export function skillTable(answers: SkillAnswer[], now = new Date()): SkillSubject[] {
  const since = now.getTime() - SKILL_WINDOW_DAYS * 864e5;
  const rows = new Map<string, SkillRow & { subject: string; labelAt: number }>();
  for (const a of answers) {
    const t = a.at.getTime();
    if (t < since || t > now.getTime()) continue;
    for (const s of a.skills) {
      const key = `${a.subject}|${s.id}`;
      const r = rows.get(key) ?? { key, subject: a.subject, id: s.id, label: s.label, ok: 0, total: 0, last: a.at, state: 'peu' as SkillState, bySource: {}, labelAt: t };
      r.total++; if (a.correct) r.ok++;
      r.bySource[a.source] = (r.bySource[a.source] ?? 0) + 1;
      if (t >= r.last.getTime()) r.last = a.at;
      if (t >= r.labelAt) { r.label = s.label; r.labelAt = t; }   // libellé de la version la plus récente
      rows.set(key, r);
    }
  }
  const bySubject = new Map<string, SkillRow[]>();
  for (const { subject, labelAt: _l, ...r } of rows.values()) {
    r.state = skillState(r.ok, r.total);
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), r]);
  }
  return [...bySubject.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))
    .map(([subject, skills]) => ({ subject, skills: skills.sort((a, b) => a.label.localeCompare(b.label, 'fr')) }));
}

/** D'où viennent les réponses d'une ligne : « exercices 6 · révisions 3 · évaluations 2 ». */
export function sourcesText(r: Pick<SkillRow, 'bySource'>): string {
  return (Object.keys(SOURCE_LABEL) as SkillSource[]).filter(s => r.bySource[s]).map(s => `${SOURCE_LABEL[s]} ${r.bySource[s]}`).join(' · ');
}

/** « aujourd'hui », « hier », « il y a 3 jours » (jours civils, heure de Paris). */
export function relativeDay(at: Date, now = new Date()): string {
  const d = (x: Date) => x.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const n = Math.round((Date.parse(d(now)) - Date.parse(d(at))) / 864e5);
  return n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} jours`;
}
