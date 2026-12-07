// Avis des élèves (RM-CRS-038) : calcul pur. Usage : npx tsx tests/unit-avis.ts
import { statsFrom, verdictOf, ratingNote, MIN_STUDENTS } from '../src/lib/ratings-core';
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('ÉCHEC :', m); } else console.log('  ✓', m); };
const d = (m: number) => new Date(Date.UTC(2026, 11, 1, 0, m));
const students = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`);

// 1. rien conclu sous 8 élèves différents (avis ET résultats)
ok(verdictOf(7, 1, 20, 0.1) === 'trop_tot', '7 avis : trop tôt, même très bas');
ok(verdictOf(20, 1, 7, 0.1) === 'trop_tot', '7 élèves avec des résultats : trop tôt');
ok(verdictOf(MIN_STUDENTS, 2.5, MIN_STUDENTS, 0.49) === 'peu_clair', '8 et 8, 2,5 étoiles, 49 % : peu clair (bornes incluses)');
ok(verdictOf(8, 2.6, 8, 0.49) === 'trompeur', 'avis 2,6, 49 % : trompeusement facile');
ok(verdictOf(8, 2.5, 8, 0.5) === 'exigeant', 'avis 2,5, 50 % : exigeant mais efficace');
ok(verdictOf(8, 4, 8, 0.8) === 'modele', 'avis 4, 80 % : modèle');

// 2. un avis par élève ; doublon = un seul ; note hors 1..5 ignorée ; raisons hors liste ignorées
const rs = [...students(8).map(s => ({ student: s, stars: 2, reasons: ['etapes'] })), { student: 'e0', stars: 2, reasons: ['etapes', 'pirate'] }, { student: 'x', stars: 9, reasons: [] }];
// 3. premières réponses seulement : e0 se trompe puis réussit la même question → compte faux
const ans = students(8).flatMap(s => [{ student: s, qid: 'exercice q1', correct: s !== 'e0' && s !== 'e1' && s !== 'e2' && s !== 'e3' && s !== 'e4', at: d(1) }, { student: s, qid: 'exercice q1', correct: true, at: d(5) }]);
const st = statsFrom(rs, ans);
ok(st.raters === 8 && st.avg === 2 && st.reasons.etapes === 8 && st.withReasons === 8, '8 élèves, moyenne 2, raisons comptées une fois par élève');
ok(st.answerers === 8 && Math.abs(st.success! - 3 / 8) < 1e-9, 'réussite au 1er essai : 3 sur 8 (seconde réponse ignorée)');
ok(st.verdict === 'peu_clair' && st.worst.length === 1 && st.worst[0].qid === 'exercice q1', 'peu clair ; question la plus ratée relevée');
const note = ratingNote(st);
ok(note.includes('2,0 étoiles') && note.includes('il manque des étapes (8)') && note.includes('exercice q1 (38 %)') && !/e\d/.test(note), `précision pour Claude, sans aucun élève : « ${note.slice(0, 80)}… »`);
ok(ratingNote(statsFrom(rs.slice(0, 3), ans)) === '', 'trop tôt : aucune précision proposée');


// 4. fenêtre : le 1er essai est cherché sur toute la période, PUIS filtré ; un avis trop ancien ne compte pas
const old = students(8).flatMap(s => [{ student: s, qid: 'exercice q1', correct: false, at: d(1) }, { student: s, qid: 'exercice q1', correct: true, at: d(100) }]);
const w = statsFrom(rs.map(r => ({ ...r, at: d(1) })), old, d(50));
ok(w.answerers === 0 && w.raters === 0 && w.verdict === 'trop_tot', 'avant la fenêtre : le 1er essai faux n’est pas remplacé par la 2e réponse ; avis anciens ignorés');
// 5. le classement suit les valeurs affichées
ok(verdictOf(8, 2.54, 8, 0.6) === 'exigeant' && verdictOf(8, 3, 8, 0.496) === 'modele', '2,54 affiché 2,5 : avis bas ; 49,6 % affiché 50 % : réussite suffisante');
ok(!ratingNote(statsFrom(rs, ans)).includes('rassure'), 'précision factuelle, sans cause supposée');

process.exit(fails ? 1 : 0);
