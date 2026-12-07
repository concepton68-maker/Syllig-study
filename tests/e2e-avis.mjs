// Avis des élèves sur les cours (maquette validée le 07/12/2026, RM-CRS-038 et 039) : étoiles en fin de leçon, raisons à 3 étoiles ou moins,
// « Plus tard », réglage du parent, Activité ; côté contenu : rien conclu sous 8 élèves, « peu clair » dans « À faire », précision préremplie.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-avis.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const L = 'troisieme-generale';

const [st] = await sql`select id, household_id from students limit 1`;
await sql`update students set level_code = ${L} where id = ${st.id}`;
await sql`update student_years set level_code = ${L} where student_id = ${st.id}`;
const pub = await sql`select c.id, c.code, c.title, v.id as vid from courses c join course_versions v on v.course_id = c.id and v.status = 'published'
  join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id where s.level_code = ${L} and c.id in (select id from live_courses) order by c.code limit 3`;
const [A, B, C] = pub;
for (const c of pub) await sql`insert into course_progress (student_id, course_id, lesson_done_at) values (${st.id}, ${c.id}, now())
  on conflict (student_id, course_id) do update set lesson_done_at = now()`;

const b = await chromium.launch();
const errs = [];
const page = async (l, pw, opts = { viewport: { width: 1366, height: 900 } }) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p;
};

console.log('1. Élève, au téléphone : « Tu as compris cette leçon ? » en étoiles');
const el = await page('lea', 'lea-test-1234', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await el.goto(`${BASE}/eleve/cours/${A.id}/lecon`);
await el.waitForSelector('[data-rate]');
ok((await el.locator('[data-rate] h3').innerText()).includes('Tu as compris cette leçon ?') && await el.locator('[data-star]').count() === 5, 'une question, cinq étoiles');
ok(await el.locator('a:has-text("Faire les exercices")').count() === 0, 'une seule action à l’écran (l’ancien bouton attend)');
await el.click('[data-star="5"]');
ok(await el.locator('[data-rate-why]').count() === 0, '5 étoiles : aucune question de plus');
await el.click('[data-star="2"]');
ok(await el.locator('[data-reason]').count() === 4 && (await el.locator('[data-rate]').innerText()).includes('Un peu'), '2 étoiles : « Un peu », puis « Qu’est-ce qui était difficile ? » (4 réponses)');
await el.click('[data-reason="etapes"]');
await el.click('[data-rate-send]'); await el.waitForURL(/\/exercices/);
const [r] = await sql`select stars, reasons, version_id from course_ratings where student_id = ${st.id} and course_id = ${A.id}`;
ok(r && r.stars === 2 && r.reasons.join() === 'etapes' && r.version_id === A.vid, 'avis gardé : 2 étoiles, « il manque des étapes », version en ligne');
await el.goto(`${BASE}/eleve/cours/${A.id}/lecon`); await wait(500);
ok(await el.locator('[data-rate]').count() === 0, 'une seule fois par cours');
const w = await el.evaluate(() => document.documentElement.scrollWidth);
ok(w <= 390, `rien ne dépasse l’écran (${w} px)`);

console.log('2. « Plus tard » et réglage du parent');
await el.goto(`${BASE}/eleve/cours/${B.id}/lecon`); await el.waitForSelector('[data-rate]');
await el.click('[data-rate-later]');
ok(await el.locator('[data-rate]').count() === 0 && await el.locator('a:has-text("Faire les exercices")').count() === 1, '« Plus tard » : la suite habituelle revient');
ok(!(await sql`select 1 from course_ratings where student_id = ${st.id} and course_id = ${B.id}`).length, 'rien enregistré');
const pa = await page('parent@test.local', 'parent-test-1234');
await pa.goto(`${BASE}/parent/enfants/${st.id}?onglet=regles&partie=evaluations`);
const box = pa.locator('[data-course-rating]');
if (!(await box.count())) { const link = pa.locator('a:has-text("Évaluations")').first(); if (await link.count()) await link.click(); }
await pa.waitForSelector('[data-course-rating]');
ok(await pa.locator('[data-course-rating]').isChecked(), 'Réglages : « Demander son avis à la fin de chaque leçon », coché par défaut');
await pa.locator('[data-course-rating]').uncheck();
await pa.locator('form:has([data-course-rating]) button[type=submit]').click(); await wait(1500);
ok((await sql`select settings->>'course_rating' as v from students where id = ${st.id}`)[0].v === 'false', 'décoché et enregistré');
await el.goto(`${BASE}/eleve/cours/${C.id}/lecon`); await wait(800);
ok(await el.locator('[data-rate]').count() === 0, 'question désactivée : plus rien demandé');
await pa.goto(`${BASE}/parent/journal`);
ok(((await pa.locator('main').textContent()) ?? '').includes('notée ★★☆☆☆'), 'Activité du parent : « leçon terminée · notée ★★☆☆☆ »');

console.log('3. Contenu : rien conclu sous 8 élèves différents');
const ad = await page('admin@test.local', 'admin-test-1234', { viewport: { width: 1600, height: 1000 } });
const fake = [];
for (let i = 0; i < 7; i++) {
  const [s] = await sql`insert into students (household_id, first_name, level_code) values (${st.household_id}, ${'Essai' + i}, ${L}) returning id`;
  fake.push(s.id);
}
const rate = (sid, stars) => sql`insert into course_ratings (student_id, course_id, version_id, stars, reasons) values (${sid}, ${A.id}, ${A.vid}, ${stars}, ${['etapes']})`;
const answer = (sid, ok1) => sql`insert into exercise_submissions (student_id, course_id, version_id, auto_results, submitted_at) values (${sid}, ${A.id}, ${A.vid}, ${sql.json({ q1: ok1, q2: false })}, now())`;
await answer(st.id, false);
for (const [i, sid] of fake.slice(0, 6).entries()) { await rate(sid, 2); await answer(sid, i === 0); }
const panel = async () => { await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&etape=en-ligne&cours=${A.id}`); await ad.waitForSelector('[data-avis]'); return ad.locator('[data-avis]'); };
let av = await panel();
ok((await av.locator('[data-avis-verdict]').getAttribute('data-avis-verdict')) === 'trop_tot' && (await av.innerText()).includes('7 élèves') && (await av.innerText()).includes('Trop tôt pour conclure'),
  '7 élèves : avis affiché avec son nombre, « trop tôt pour conclure »');
ok(await ad.locator('[data-todo-item="peu-clairs"]').count() === 0 && await ad.locator(`[data-tunnel-row="${A.code}"] [data-verdict]`).count() === 0, 'rien dans « À faire », aucune pastille sur la ligne');

console.log('4. Le 8e élève : « peu clair », dans « À faire », précision préremplie');
await rate(fake[6], 1); await answer(fake[6], false);
av = await panel();
ok((await av.locator('[data-avis-verdict]').getAttribute('data-avis-verdict')) === 'peu_clair' && (await av.locator('[data-avis-avg]').innerText()).includes('1,9 / 5') && (await av.locator('[data-avis-success]').innerText()) === '6 %',
  `8 élèves, 1,9 étoile, ${await av.locator('[data-avis-success]').innerText()} de réussite au 1er essai : peu clair`);
ok((await ad.locator('[data-todo-item="peu-clairs"]').innerText()).includes('1 cours peu clair'), '« À faire » : 1 cours peu clair d’après les élèves');
const note = await ad.locator('[data-review-note] textarea').inputValue();
ok(note.includes('il manque des étapes (8)') && note.includes('exercice q2 (0 %)') && !note.includes('Essai') && !note.includes('Léa'), 'précision préremplie : raisons et questions ratées, aucun prénom');
await ad.click('[data-todo-item="peu-clairs"] a, [data-todo-item="peu-clairs"] [data-todo-go]');
await ad.waitForURL(/avis=peu_clair/);
ok(await ad.locator('[data-tunnel-row]').count() === 1 && await ad.locator(`[data-tunnel-row="${A.code}"] [data-verdict="peu_clair"]`).count() === 1, 'le lien ne montre que ce cours, pastille « Peu clair »');
ok(!(await sql`select 1 from course_pipelines where course_id = ${A.id}`).length, 'rien n’est parti seul chez Claude');
await ad.locator(`[data-tunnel-row="${A.code}"] a`).first().click(); await ad.waitForSelector('[data-review-send]');
await ad.click('[data-review-send]'); await ad.waitForURL(/fait=/);
const [pp] = await sql`select note from course_pipelines where course_id = ${A.id}`;
ok(pp && pp.note.includes('il manque des étapes'), 'un clic : relecture par Claude avec la précision');

ok(errs.length === 0, `aucune erreur de page ni fenêtre du navigateur (${errs.join(' | ')})`);
await b.close(); await sql.end();
console.log('FIN : avis des élèves OK');
