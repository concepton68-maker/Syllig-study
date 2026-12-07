// « Explique-moi autrement » (RM-CRS-041 à 043) : contrôle de la machine et calcul par partie. Usage : npx tsx tests/unit-autrement.ts
import { readFileSync } from 'node:fs';
import { CourseDocument } from '../src/lib/course-format';
import { altOnly, countAlt } from '../src/lib/alt-add';
import { figuresOnly } from '../src/lib/figure-add';
import { altStatsFrom, altNote, ALT_HIGH } from '../src/lib/alt-core';
import { ALT_RULE } from '../src/lib/prompt-builder';

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('ÉCHEC :', m); } else console.log('  ✓', m); };
const base = CourseDocument.parse(JSON.parse(readFileSync('content/quatrieme/cours/QG001.json', 'utf8')));
const copy = () => CourseDocument.parse(JSON.parse(JSON.stringify(base)));
const alt = [{ type: 'text' as const, text: 'Pense à 3 pizzas coupées en quarts.' }, { type: 'list' as const, items: ['a) 3 pizzas', 'b) 4 quarts chacune', 'c) 3 × 4 = 12'] }];

console.log('1. Format du cours');
ok(CourseDocument.safeParse({ ...copy(), lesson: { ...copy().lesson, parts: copy().lesson.parts.map(p => ({ ...p, autrement: alt })) } }).success, 'champ « autrement » accepté sur une partie');
ok(!CourseDocument.safeParse({ ...copy(), lesson: { ...copy().lesson, parts: copy().lesson.parts.map(p => ({ ...p, autrement: [] })) } }).success, '« autrement » vide refusé');
ok(ALT_RULE.includes('« autrement »') && ALT_RULE.includes('jamais la réponse du point de contrôle'), 'règle donnée au rédacteur, aux relecteurs et au correcteur');

console.log('2. Ajouter « autrement » : la machine n’accepte que des explications ajoutées');
const same = altOnly(base, copy());
ok(!same.ok && same.failures.includes('Aucune explication « autrement » ajoutée'), 'rien d’ajouté : refusé');
const a = copy(); a.lesson.parts[0].autrement = alt; a.lesson.parts[1].autrement = alt;
const ra = altOnly(base, a);
ok(ra.ok && ra.added === 2 && ra.where[0].startsWith('Leçon · partie 1'), 'deux parties reçoivent leur explication : accepté, places données aux relecteurs');
ok(countAlt(a) === countAlt(base) + 2, 'compte des parties avec « autrement »');
const b = copy(); b.lesson.parts[0].autrement = alt; b.title = b.title + ' bis';
ok(!altOnly(base, b).ok, 'titre changé en même temps : refusé');
const c = copy(); c.lesson.parts[0].autrement = alt; c.lesson.parts[0].blocks = [...c.lesson.parts[0].blocks, { type: 'text', text: 'ajout' }];
ok(!altOnly(base, c).ok, 'bloc de la leçon ajouté : refusé');
const withAlt = copy(); withAlt.lesson.parts[0].autrement = alt;
const d = CourseDocument.parse(JSON.parse(JSON.stringify(withAlt))); d.lesson.parts[0].autrement = [{ type: 'text', text: 'Autre chose.' }]; d.lesson.parts[1].autrement = alt;
ok(!altOnly(withAlt, d).ok, 'explication d’origine réécrite : refusé');
ok(!figuresOnly(base, a).ok, 'le circuit des schémas, lui, refuse un ajout d’« autrement »');

console.log('3. Ouvert par partie : élèves différents, rien conclu sous 8 lecteurs');
const at = new Date(Date.UTC(2026, 11, 1));
const old = new Date(Date.UTC(2026, 8, 1));
const parts = [{ title: 'Rappel', hasAlt: true, hasCheckpoint: true }, { title: 'La règle', hasAlt: true, hasCheckpoint: true }, { title: 'Sans contrôle', hasAlt: true, hasCheckpoint: false }];
const ev = (student: string, part: number, when = at) => ({ student, part, at: when });
const answers = Array.from({ length: 10 }, (_, i) => [ev(`e${i}`, 0), ev(`e${i}`, 1), ev(`e${i}`, 1)]).flat();
const views = [ev('e0', 1), ev('e0', 1), ev('e1', 1), ev('e2', 1), ev('x', 1), ev('e3', 0), ev('e4', 1, old), ev('e5', 2)];
const st = altStatsFrom(parts, views, answers, new Date(Date.UTC(2026, 10, 1)));
ok(st[1].opened === 3 && st[1].readers === 10 && st[1].pct === 30, 'partie 2 : 3 lecteurs sur 10 (ouverture répétée comptée une fois, ancienne ignorée, élève sans réponse hors du calcul) = 30 %');
ok(st[1].often && 30 >= ALT_HIGH * 100, '30 % avec 10 lecteurs : « souvent ouvert » (borne incluse)');
ok(st[0].pct === 10 && !st[0].often, 'partie 1 : 10 %, rien de signalé');
ok(st[2].pct === null && st[2].openedAll === 1 && !st[2].often, 'partie sans point de contrôle : pas de pourcentage, seulement le nombre d’élèves qui l’ont ouverte');
const noAlt = altStatsFrom([{ title: 'Sans autrement', hasAlt: false, hasCheckpoint: true }], [], answers);
ok(noAlt[0].pct === null, 'partie sans seconde explication : pas de pourcentage (rien à ouvrir)');
const few = altStatsFrom(parts, views, answers.slice(0, 9), new Date(Date.UTC(2026, 10, 1)));
ok(few[1].readers < 8 && !few[1].often, 'moins de 8 lecteurs : rien de conclu');
const note = altNote(st);
ok(note.includes('partie 2 « La règle » : 30 % des lecteurs (3 sur 10)') && !note.includes('plus claire') && !/\be\d\b/.test(note) && !note.includes('x '), `précision pour Claude, sans aucun élève : « ${note.slice(0, 90)}… »`);
ok(altNote(few) === '', 'rien de signalé : aucune précision');

process.exit(fails ? 1 : 0);
