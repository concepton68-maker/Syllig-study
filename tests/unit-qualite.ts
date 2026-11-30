// Qualité des cours : contrôles de la machine (src/lib/course-checks.ts) et surveillance après publication (src/lib/usage-flags.ts).
// Usage : npx tsx tests/unit-qualite.ts
import fs from 'node:fs';
import path from 'node:path';
import { checkCalculations, checkCoherence } from '../src/lib/course-checks';
import { flagsFrom, FLAG_MIN_ANSWERS, type FirstTry } from '../src/lib/usage-flags';

let fail = 0, n = 0;
const check = (c: boolean, m: string) => { n++; if (!c) { fail++; console.error('ÉCHEC', m); } };
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'troisieme-generale', 'cours', 'TG034.json'), 'utf8'));
const clone = () => JSON.parse(JSON.stringify(sample));

// 1. Le cours de la bibliothèque passe ; un corrigé numérique faux est relevé, au bon endroit
const okCalc = checkCalculations(sample);
check(okCalc.ok === true && okCalc.counts.verifies >= 20 && (okCalc.proofs?.length ?? 0) === okCalc.counts.verifies, `TG034 : calculs justes (${okCalc.counts.verifies})`);
check(checkCoherence(sample).ok === true, 'TG034 : cohérent');
const wrong = clone();
const q = wrong.exercises.items.find((x: { type: string; prompt: string }) => x.type === 'numeric' && /^Calcule/.test(x.prompt));
q.answer = -q.answer;
const bad = checkCalculations(wrong);
check(bad.ok === false && bad.failures.length === 1 && bad.failures[0].ou === `Exercices · ${q.id}`, 'corrigé faux relevé, au bon endroit');

// 2. Cohérence : QCM, sujets équivalents, compétence, doublon
const c1 = clone();
const qcm = c1.exercises.items.find((x: { type: string }) => x.type === 'qcm');
qcm.options[1] = qcm.options[0];
check(checkCoherence(c1).failures.some(f => /identiques/.test(f.constat)), 'deux options identiques');
const c2 = clone();
c2.evaluation.variants[1].sections[0].questions.pop();
const r2 = checkCoherence(c2);
check(r2.ok === false && r2.failures.some(f => /questions, le sujet 1/.test(f.constat) || /points au lieu/.test(f.constat)), 'sujets non équivalents');
const c3 = clone();
delete c3.exercises.items[0].skills;
check(checkCoherence(c3).failures.some(f => /aucune compétence/.test(f.constat)), 'question sans compétence');
const c4 = clone();
const evq = c4.evaluation.variants[0].sections[0].questions[0];
c4.exercises.items[0] = { ...JSON.parse(JSON.stringify(evq)), id: c4.exercises.items[0].id };
delete c4.exercises.items[0].points; delete c4.exercises.items[0].rubric;
check(checkCoherence(c4).failures.some(f => /même question que l’exercice/.test(f.constat)), 'même question en exercice et en évaluation');
const c5 = clone();
const multi = c5.exercises.items.find((x: { type: string }) => x.type === 'qcm');
multi.answer = [0, 1];
check(checkCoherence(c5).failures.some(f => /bonnes options/.test(f.constat)), 'plusieurs bonnes options non annoncées');
check(checkCoherence(sample).notes.some(x => /mots par phrase/.test(x.constat)), 'longueur des phrases mesurée (remarque, sans échec)');

// 3. Surveillance : première réponse de chaque élève, au moins 10, plus de 80 % fausses
const at = (d: number) => new Date(Date.UTC(2026, 10, d));
const tries = (wrongN: number, total: number, qid = 'ex3'): FirstTry[] => Array.from({ length: total }, (_, i) => ({ course_id: 7, place: 'exercices' as const, qid, student: `s${i}`, correct: i >= wrongN, at: at(10) }));
check(flagsFrom(tries(9, 10)).get(7)?.[0]?.qid === 'ex3', '9 fausses sur 10 : signalée');
check(!flagsFrom(tries(8, 10)).get(7), '8 sur 10 (80 %) : pas signalée (strictement plus de 80 %)');
check(!flagsFrom(tries(9, FLAG_MIN_ANSWERS - 1)).get(7), 'moins de 10 réponses : pas signalée');
const again = [...tries(9, 10), ...Array.from({ length: 10 }, (_, i) => ({ course_id: 7, place: 'exercices' as const, qid: 'ex3', student: `s${i}`, correct: true, at: at(12) }))];
check(flagsFrom(again).get(7)?.[0]?.wrong === 9, 'seule la première réponse de chaque élève compte');
const early = [...tries(0, 10), ...Array.from({ length: 10 }, (_, i) => ({ course_id: 7, place: 'exercices' as const, qid: 'ex3', student: `s${i}`, correct: false, at: at(5) }))];
check(flagsFrom(early).get(7)?.[0]?.wrong === 10, 'la plus ancienne réponse est la première, quel que soit l’ordre de lecture');

console.log(fail ? `${fail} échec(s) sur ${n}` : `${n} cas OK`);
process.exit(fail ? 1 : 0);
