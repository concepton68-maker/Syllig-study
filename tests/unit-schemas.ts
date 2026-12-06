// « Ajouter des schémas » (RM-CRS-033) : la machine n'accepte qu'un ajout de schémas. Usage : npx tsx tests/unit-schemas.ts
import { readFileSync } from 'node:fs';
import { CourseDocument } from '../src/lib/course-format';
import { figuresOnly, countFigures, addedTotal } from '../src/lib/figure-add';

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('ÉCHEC :', m); } else console.log('  ✓', m); };
const base = CourseDocument.parse(JSON.parse(readFileSync('content/quatrieme/cours/QG001.json', 'utf8')));
const copy = () => CourseDocument.parse(JSON.parse(JSON.stringify(base)));
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
const fig = { type: 'figure' as const, svg, alt: 'Un carré' };
const n0 = countFigures(base);

const same = figuresOnly(base, copy());
ok(!same.ok && same.failures.includes('Aucun schéma ajouté'), 'rien d’ajouté : refusé (« Aucun schéma ajouté »)');

const a = copy();
a.lesson.parts[0].blocks.splice(1, 0, fig, { type: 'text', text: 'Observe le schéma ci-dessus.' });
a.exercises.items[0].figure ??= { svg, alt: 'Figure' };
const ra = figuresOnly(base, a);
const qAdded = base.exercises.items[0].figure ? 0 : 1;
ok(ra.ok && ra.added.lesson === 1 && ra.added.exercises === qAdded && ra.links === 1, `un schéma dans la leçon + une phrase de renvoi${qAdded ? ' + un schéma de question' : ''} : accepté`);
ok(countFigures(a) === n0 + addedTotal(ra), `compte des schémas : ${n0} → ${countFigures(a)}`);
ok(ra.where[0]?.startsWith('Leçon · partie 1'), 'la place du schéma ajouté est donnée aux relecteurs');

const b = copy();
b.lesson.parts[0].blocks.splice(1, 0, fig, { type: 'text', text: 'Une.' }, { type: 'text', text: 'Deux.' });
ok(!figuresOnly(base, b).ok, 'deux phrases pour un seul schéma : refusé');

const c = copy();
c.lesson.parts[0].blocks.splice(1, 0, fig, { type: 'text', text: 'x'.repeat(241) });
ok(!figuresOnly(base, c).ok, 'texte ajouté de 241 caractères : refusé');

const d = copy();
d.lesson.parts[0].blocks.push(fig);
const t0 = d.lesson.parts[0].blocks.findIndex(x => x.type === 'text');
if (t0 >= 0) (d.lesson.parts[0].blocks[t0] as { text: string }).text += ' (modifié)';
ok(t0 < 0 || !figuresOnly(base, d).ok, 'texte d’origine modifié : refusé');

const e = copy();
e.lesson.parts[0].blocks.push(fig);
e.exercises.items[0].solution += ' (modifié)';
ok(!figuresOnly(base, e).ok, 'corrigé d’un exercice modifié : refusé');

const f = copy();
f.lesson.parts[0].blocks.push(fig);
const q = f.evaluation.variants[0].sections[0].questions[0];
if (q.points !== undefined) q.points += 1;
ok(!figuresOnly(base, f).ok, 'barème modifié : refusé');

const g = copy();
g.lesson.parts[0].blocks.push(fig);
g.lesson.parts[0].blocks.splice(0, 1);
ok(!figuresOnly(base, g).ok, 'bloc d’origine retiré : refusé');

const h = copy();
h.lesson.parts[0].blocks.push(fig, { type: 'heading', text: 'Titre ajouté' });
ok(!figuresOnly(base, h).ok, 'autre bloc ajouté (titre) : refusé');

if (fails) { console.error(`${fails} échec(s)`); process.exit(1); }
console.log('Schémas ajoutés : OK');
