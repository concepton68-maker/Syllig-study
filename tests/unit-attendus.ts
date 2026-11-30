// Programme officiel (RM-CRS-028) : attendus recopiés, rattachement des cours, contrôle « Programme » (src/lib/attendus.ts).
// Usage : npx tsx tests/unit-attendus.ts
import { execFileSync } from 'node:child_process';
import { programmeCheck, coverage, attendusForWriter, attendusForReview, loadLevel } from '../src/lib/attendus';
import { CourseDocument } from '../src/lib/course-format';

let fail = 0, n = 0;
const check = (c: boolean, m: string) => { n++; if (!c) { fail++; console.error('ÉCHEC', m); } };
const L = 'troisieme-generale';

// 0. Les fichiers officiels et les rattachements sont valides (ids existants, chaque cours du programme une fois)
try { execFileSync('node', ['scripts/check-attendus.mjs'], { stdio: 'pipe' }); check(true, ''); } catch (e) { check(false, `check-attendus : ${(e as { stderr: Buffer }).stderr}`); }
check(!!loadLevel(L) && (loadLevel(L)!.attendus.size > 100), 'attendus de 3e chargés');

// 1. Cours rattaché par le fichier : ok, avec le texte officiel et sa source
const tg001 = programmeCheck({ level: L, code: 'TG001', title: 'Classes de mots et fonctions dans la phrase', subject: 'Français' });
check(tg001.ok === true && tg001.origin === 'rattachement' && tg001.attendus.length >= 1 && !!tg001.attendus[0].source?.url, 'TG001 rattaché, source gardée');

// 2. Les attendus déclarés par le cours l'emportent ; un id inconnu bloque
const own = programmeCheck({ level: L, code: 'TG001', title: 'x', subject: 'Français', declared: ['3-FR-LANG-04'] });
check(own.ok === true && own.origin === 'cours', 'attendus déclarés par le cours');
const bad = programmeCheck({ level: L, code: 'TG001', title: 'x', subject: 'Français', declared: ['3-FR-LANG-04', '3-FR-ZZZ-99'] });
check(bad.ok === false && bad.unknown.join() === '3-FR-ZZZ-99', 'id inconnu relevé');

// 3. Hors programme (avec motif), écarté, texte non lu, non rattaché
check(programmeCheck({ level: L, code: 'TG045', title: 'x', subject: 'Mathématiques' }).short === 'hors', 'TG045 hors programme');
check(programmeCheck({ level: L, code: 'TG124', title: 'x', subject: 'SVT' }).ok === null, 'TG124 écarté : rien à rattacher');
const lv = programmeCheck({ level: L, code: null, title: 'Un cours d’anglais', subject: 'Anglais (LV1)' });
check(lv.ok === null && lv.motif === 'source non lue', 'anglais : texte non lu');
check(programmeCheck({ level: L, code: null, title: 'Cours importé', subject: 'Mathématiques' }).short === '·', 'cours sans rattachement');
check(programmeCheck({ level: 'cm1', code: null, title: 'x', subject: 'Français' }).short === '—', 'niveau sans texte officiel');

// 4. Consignes : le rédacteur reçoit les ids et le champ à remplir ; les relecteurs, les attendus à vérifier
const ref = { level: L, code: 'TG001', title: 'Classes de mots et fonctions dans la phrase', subject: 'Français' };
check(attendusForWriter(ref).includes('3-FR-LANG-04') && attendusForWriter(ref).includes('« attendus »'), 'consigne du rédacteur');
check(attendusForReview(ref).includes('important'), 'consigne des relecteurs');

// 5. Format : le champ « attendus » est accepté, un id mal formé refusé
const base = { format: 'syllig-course/1', code: 'TG001' };
check(CourseDocument.shape.attendus.safeParse(['3-MATH-NC-01']).success, 'champ attendus accepté');
check(!CourseDocument.shape.attendus.safeParse(['n’importe quoi']).success && !!base, 'id mal formé refusé');

// 6. Couverture : un attendu traité par un cours cautionné / en contrôle / prévu / aucun ; hors programme listé
const cov = coverage(L, 'Mathématiques', [
  { id: 1, code: 'TG045', title: 'Inéquations', subject: 'Mathématiques', state: 'controle' },
  { id: 2, code: null, title: 'Cours A', subject: 'Mathématiques', state: 'cautionne', declared: ['3-MATH-NC-01'] },
])!;
const row = (id: string) => cov.rows.find(r => r.attendu.id === id)!;
check(!!row('3-MATH-NC-01') && row('3-MATH-NC-01').state === 'cautionne', 'attendu couvert par un cours cautionné');
check(cov.rows.some(r => r.state === 'a_couvrir'), 'attendus à couvrir');
check(cov.hors.length === 1 && cov.hors[0].id === 1, 'TG045 dans « hors programme »');
check(cov.counts.cautionne + cov.counts.controle + cov.counts.a_rediger + cov.counts.a_couvrir + cov.counts.ecarte === cov.rows.length, 'comptes cohérents');

console.log(fail ? `unit-attendus : ${fail}/${n} échec(s)` : `unit-attendus : ${n} vérifications, toutes bonnes`);
process.exit(fail ? 1 : 0);
