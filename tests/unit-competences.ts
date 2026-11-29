// Compétences mesurées (src/lib/skills.ts) : valeurs attendues calculées à la main.
// Usage : npx tsx tests/unit-competences.ts (code de sortie 1 en cas d'échec)
import { evaluationAnswers, exerciseAnswers, reviewAnswer, skillState, skillTable, sourcesText, relativeDay, type SkillAnswer } from '../src/lib/skills';
import type { CourseDocument } from '../src/lib/course-format';

let failed = 0;
const ok = (c: boolean, m: string) => { if (!c) { failed++; console.error('ÉCHEC :', m); } else console.log('  ✓', m); };

const doc = {
  skills: [{ id: 'a', label: 'Compétence A' }, { id: 'b', label: 'Compétence B' }],
  exercises: { items: [
    { id: 'e1', type: 'qcm', prompt: 'x', options: ['1', '2'], answer: 0, solution: '', skills: ['a'] },
    { id: 'e2', type: 'short', prompt: 'x', answer: ['oui'], solution: '', skills: ['a', 'b'] },
    { id: 'e3', type: 'open', prompt: 'x', solution: '', skills: ['a'] },                          // rédigée : jamais comptée
    { id: 'e4', type: 'numeric', prompt: 'x', answer: 3, solution: '' },                          // sans compétence
    { id: 'e5', type: 'qcm', prompt: 'x', options: ['1', '2'], answer: 1, solution: '', skills: ['z'], text_ref: 't1' },   // texte support, compétence non déclarée
  ] },
  evaluation: { variants: [{ sections: [{ label: 's', questions: [
    { id: 'q1', type: 'qcm', prompt: 'x', options: ['1', '2'], answer: 0, solution: '', points: 2, skills: ['a'] },
    { id: 'q2', type: 'short', prompt: 'x', answer: ['x'], solution: '', points: 1, skills: ['b'] },
    { id: 'q3', type: 'open', prompt: 'x', solution: '', points: 4, skills: ['a'] },
  ] }] }] },
  lesson: { parts: [] },
} as unknown as CourseDocument;

console.log('Lecture des réponses');
const ex = exerciseAnswers(doc, { e1: false, e2: true, e4: true, e5: true });
ok(ex.length === 4 && ex.find(x => x.qid === 'e2')!.skills.map(s => s.id).join() === 'a,b', 'exercices : 4 questions corrigées par la plateforme, e2 compte pour A et B');
ok(ex.find(x => x.qid === 'e5')!.skills[0].label === 'z', 'compétence non déclarée : son identifiant sert de libellé');
ok(!ex.some(x => x.qid === 'e3'), 'question rédigée (open) jamais comptée');
ok(reviewAnswer(doc, 'cp:0:1', false) === null, 'point de contrôle : pas de compétence, pas compté');
ok(reviewAnswer(doc, 'ex:e1', true)!.correct === true && reviewAnswer(doc, 'ex:e3', true) === null, 'révision : question d’exercice comptée, rédigée ignorée');
const ev = evaluationAnswers(doc, 0, { q1: 1.5, q2: 1, q3: 4 });
ok(ev.length === 2 && ev.find(x => x.qid === 'q1')!.correct === false && ev.find(x => x.qid === 'q2')!.correct === true, 'évaluation : 1,5/2 = faux (pas tous les points), 1/1 = juste, rédigée ignorée');
ok(evaluationAnswers(doc, 0, null).length === 0, 'copie sans note : rien');
ok(exerciseAnswers(doc, { e1: false, e2: false }, { e1: '  ', e2: 'non' }).map(x => x.qid).join() === 'e2', 'exercices : champ laissé vide = pas un essai, pas compté');
ok(evaluationAnswers(doc, 0, { q1: 0, q2: 0 }, { q1: '', q2: 'y' }).map(x => x.qid).join() === 'q2', 'évaluation : question sans réponse pas comptée');

console.log('Seuils');
ok(skillState(4, 4) === 'peu', '4/4 : moins de 5 réponses → gris');
ok(skillState(4, 5) === 'reussie', '4/5 = 80 % → réussie');
ok(skillState(7, 9) === 'a_revoir', '7/9 = 77,8 % → à revoir');
ok(skillState(8, 10) === 'reussie' && skillState(0, 5) === 'a_revoir', '8/10 → réussie ; 0/5 → à revoir');

console.log('Tableau');
const now = new Date('2026-11-29T12:00:00Z');
const d = (days: number) => new Date(now.getTime() - days * 864e5);
const A = { id: 'a', label: 'Compétence A' }, B = { id: 'b', label: 'Compétence B' };
const ans: SkillAnswer[] = [
  { subject: 'Maths', course_id: 1, skills: [A], correct: true, at: d(1), source: 'exercices' },
  { subject: 'Maths', course_id: 1, skills: [A, B], correct: false, at: d(2), source: 'exercices' },
  { subject: 'Maths', course_id: 2, skills: [A], correct: true, at: d(3), source: 'revisions' },   // même compétence, autre cours : même ligne
  { subject: 'Maths', course_id: 1, skills: [A], correct: true, at: d(10), source: 'evaluations' },
  { subject: 'Maths', course_id: 1, skills: [A], correct: true, at: d(59.9), source: 'entrainements' },
  { subject: 'Maths', course_id: 1, skills: [A], correct: false, at: d(60.1), source: 'exercices' },  // hors période
  { subject: 'Français', course_id: 3, skills: [A], correct: false, at: d(0), source: 'petits' },  // autre matière : autre ligne
];
const t = skillTable(ans, now);
ok(t.map(s => s.subject).join() === 'Français,Maths', 'groupé par matière');
const ma = t.find(s => s.subject === 'Maths')!.skills, a = ma.find(r => r.id === 'a')!, b = ma.find(r => r.id === 'b')!;
ok(a.ok === 4 && a.total === 5 && a.state === 'reussie', `Maths A : 4 / 5, réussie (${a.ok}/${a.total} ${a.state})`);
ok(b.ok === 0 && b.total === 1 && b.state === 'peu', 'Maths B : 0 / 1, gris');
ok(sourcesText(a) === 'exercices 2 · révisions 1 · entraînements 1 · évaluations 1', `sources : « ${sourcesText(a)} »`);
ok(a.last.getTime() === d(1).getTime(), 'dernière réponse : il y a 1 jour');
ok(t.find(s => s.subject === 'Français')!.skills[0].total === 1, 'Français A : 1 réponse (petit entraînement)');
ok(relativeDay(d(0), now) === 'aujourd’hui' && relativeDay(d(1), now) === 'hier' && relativeDay(d(3), now) === 'il y a 3 jours', 'dates relatives');

if (failed) { console.error(`\n${failed} échec(s)`); process.exit(1); }
console.log('\nCompétences (calcul) : OK');
