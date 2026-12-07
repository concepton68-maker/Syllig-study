// Tunnel des cours (maquette validée le 06/12/2026, RM-CRS-030) : une seule page dit où en est chaque cours et quoi faire.
// Feu vert → À commander → Chez Claude → À trancher → En ligne ; « À faire par vous » ; actions groupées ; fil d'un cours ; téléphone.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-tunnel.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const L = 'troisieme-generale';
const T = (etape, extra = '') => `${BASE}/contenu/tunnel?niveau=${L}&etape=${etape}${extra}`;

// cours du niveau, avec leur feu vert effectif et leur contenu
const courses = async () => sql`select c.id, c.code, a.approval, exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published') as pub,
    exists (select 1 from course_versions v where v.course_id = c.id) as any_version
  from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join course_approval a on a.id = c.id
  where s.level_code = ${L} and c.removed_at is null and c.id in (select id from live_courses) order by s.position, ch.position, c.position`;
const all = await courses();
const undecided = all.filter(c => c.approval === 'a_decider' && !c.any_version);
const online = all.filter(c => c.approval === 'retenu' && c.pub);
ok(undecided.length >= 4 && online.length >= 4, `jeu d’essai : ${undecided.length} cours à décider sans contenu, ${online.length} en ligne`);

const b = await chromium.launch();
const errs = [];
const page = async (opts = { viewport: { width: 1366, height: 900 } }) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', 'admin@test.local'); await p.fill('input[name=password]', 'admin-test-1234'); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p;
};
const ad = await page();
const count = async id => Number(await ad.locator(`[data-stage="${id}"] [data-stage-count]`).innerText());
const tick = async ids => { for (const id of ids) await ad.locator(`input[data-bulk="bulk-tunnel"][value="${id}"]`).check(); };
// une action renvoie sur le tunnel avec son message (?fait=…) : on attend le NOUVEAU message
const after = async run => { const was = new URL(ad.url()).searchParams.get('fait'); await run(); await ad.waitForURL(u => !!u.searchParams.get('fait') && u.searchParams.get('fait') !== was); };
const bulk = (label, confirm = true) => after(async () => {
  await ad.locator(`form#bulk-tunnel button:has-text("${label}")`).click();
  if (confirm) await ad.click('[data-dialog-ok]');
});

console.log('1. Une seule page : le menu y mène, cinq étapes, ce qu’il faut faire');
await ad.goto(BASE + '/contenu');
ok((await ad.locator('nav a[href="/contenu/tunnel"]').first().innerText()).includes('Cours'), 'menu du Contenu : « Cours » mène au tunnel');
ok(await ad.locator('nav[aria-label="Navigation principale"] a[href="/contenu/a-relire"]').count() === 0 && await ad.locator('nav[aria-label="Navigation principale"] a[href="/contenu/qualite"]').count() === 0,
  'plus de « À relire » ni de « Qualité » dans le menu : une seule source de vérité');
await ad.goto(T('feu-vert'));
ok(await ad.locator('[data-tunnel] [data-stage]').count() === 5, 'cinq étapes : Feu vert, À commander, Chez Claude, À trancher, En ligne');
ok(await count('feu-vert') === all.filter(c => c.approval === 'a_decider').length && await count('en-ligne') === online.length,
  'chaque étape compte ses cours (feu vert à décider, en ligne = publiés)');
ok((await ad.locator('[data-todo-item="feu-vert"]').innerText()).includes(`${await count('feu-vert')} cours à décider`) && (await ad.locator('[data-todo-item="feu-vert"] [data-todo-here]').innerText()).includes('liste ci-dessous'),
  '« À faire par vous » : N cours à décider, « ↓ liste ci-dessous » quand la liste est déjà affichée (RM-CRS-035)');
ok(await ad.locator('[data-stage="feu-vert"]').getAttribute('aria-current') === 'step', 'l’étape ouverte est marquée');

ok((await ad.locator('[data-stage-help]').innerText()).includes('« Faire écrire par Claude »'), 'chaque étape dit en une phrase ce que l’on y fait');

// infobulle d'un titre coupé par « … » : bulle entière au-dessus de la page, pas une ombre rognée dans la ligne
const t1 = ad.locator('[data-tunnel-row] a').first();
await t1.scrollIntoViewIfNeeded(); await ad.waitForTimeout(300); await t1.hover();
const tipText = await ad.locator('.tip-float').innerText().catch(() => '');
const afterDisp = await t1.evaluate(el => getComputedStyle(el, '::after').display);
ok(tipText === await t1.getAttribute('data-tip') && afterDisp === 'none', 'survol d’un titre coupé : infobulle entière au-dessus de la page, aucune ombre dans la ligne');
await ad.mouse.move(0, 0);

console.log('2. Feu vert : retenir, écarter');
const [a1, a2, a3] = undecided;
const fv0 = await count('feu-vert'), cmd0 = await count('commander');
await tick([a1.id, a2.id]); await bulk('Retenir sans commander', false);
ok((await ad.locator('[data-done]').innerText()).includes('2 cours retenus'), 'deux cours retenus d’un geste');
ok(await count('feu-vert') === fv0 - 2 && await count('commander') === cmd0 + 2, 'ils quittent « Feu vert » et arrivent dans « À commander »');
await ad.goto(T('feu-vert'));
await tick([a3.id]); await bulk('Écarter');
ok((await sql`select approval from courses where id = ${a3.id}`)[0].approval === 'ecarte', 'Écarter : le cours est écarté');
ok((await ad.locator('#liste ~ a[data-stage="ecarte"], [data-stage="ecarte"]').first().innerText()).includes('écarté'), 'les écartés restent accessibles en bas de la liste');

console.log('3. À commander → Chez Claude : on coche ceux à faire écrire (plus d’envoi en masse depuis « À faire »)');
ok((await ad.locator('[data-todo-item="commander"]').innerText()).includes('2 cours retenus, pas encore commandés') && await ad.locator('[data-todo-item="commander"] button, [data-todo-item="commander"] form').count() === 0,
  '« À faire » : 2 cours retenus pas encore commandés, sans bouton qui commande tout');
await ad.locator('[data-todo-item="commander"] [data-todo-go]').click(); await ad.waitForURL(/etape=commander/);
await tick([a1.id, a2.id]); await bulk('Faire écrire par Claude');
const pipes = await sql`select course_id, status from course_pipelines where course_id in ${sql([a1.id, a2.id])}`;
ok(pipes.length === 2 && pipes.every(p => p.status === 'redaction'), 'les deux cours sont dans le circuit (rédaction)');
ok(await count('claude') >= 2 && (await ad.locator('[data-done]').innerText()).includes('2 cours confiés à Claude'), 'ils passent « Chez Claude »');
const row1 = ad.locator(`[data-tunnel-row="${a1.code}"]`);
ok((await row1.locator('[data-now]').innerText()).includes('Rédaction : attend Claude'), 'chaque ligne dit où en est le cours (« Rédaction : attend Claude »)');
await row1.locator('a').first().click();
await ad.waitForSelector(`[data-thread="${a1.code}"]`);
const th = await ad.locator('[data-thread]').innerText();
ok(th.includes('Où il en est') && th.includes('Rien à faire de votre côté') && th.includes('Feu vert') && th.includes('Publication'),
  'fil du cours : feu vert, étape en cours, ce qui vient ; « rien à faire de votre côté »');

console.log('4. À trancher : publier, relancer');
// le circuit de a1 bloque après trois tours (simulé), celui de a2 finit « prêt à publier » avec une version déposée
const [{ user_id: admin }] = await sql`select user_id from user_roles where role = 'admin' limit 1`;
const [src] = await sql`select document from course_versions where course_id = ${online[0].id} and status = 'published'`;
for (const c of [a1, a2]) await sql`insert into course_versions (course_id, version, status, document, source_name, imported_by) values (${c.id}, 1, 'draft', ${sql.json({ ...src.document, code: c.code })}, 'test', ${admin})`;
await sql`update course_pipelines p set status = case when course_id = ${a1.id} then 'bloque' else 'pret' end, finished_at = now(),
  version_id = (select id from course_versions v where v.course_id = p.course_id order by version desc limit 1) where course_id in ${sql([a1.id, a2.id])}`;
await ad.goto(T('trancher'));
ok(await count('trancher') === 2 && (await ad.locator('[data-todo-item="trancher"]').innerText()).includes('Trancher 2 cours'), '« À trancher » : 2 cours, rappelés dans « À faire »');
ok((await ad.locator(`[data-tunnel-row="${a1.code}"] [data-now]`).innerText()).includes('Bloqué') && (await ad.locator(`[data-tunnel-row="${a2.code}"] [data-now]`).innerText()).includes('Prêt à publier'),
  'bloqué ou prêt : dit en clair');
await tick([a2.id]); await bulk('Publier');
ok(!!(await sql`select 1 from course_versions where course_id = ${a2.id} and status = 'published'`)[0] && (await sql`select status from course_pipelines where course_id = ${a2.id} order by id desc limit 1`)[0].status === 'publie',
  'Publier : le cours est en ligne, le circuit est clos');
await tick([a1.id]); await bulk('Relancer un tour');
ok((await sql`select status from course_pipelines where course_id = ${a1.id} order by id desc limit 1`)[0].status === 'relecture', 'Relancer un tour : nouvelle relecture par Claude');
ok(await count('trancher') === 0 && !(await ad.locator('[data-todo-item="trancher"]').count()), 'plus rien à trancher');

console.log('5. Chez Claude : arrêter');
await ad.goto(T('claude'));
await tick([a1.id]); await bulk('Arrêter');
ok((await sql`select status from course_pipelines where course_id = ${a1.id} order by id desc limit 1`)[0].status === 'arrete', 'Arrêter : le circuit s’arrête');
await ad.goto(T('commander'));
ok((await ad.locator(`[data-tunnel-row="${a1.code}"] [data-now]`).innerText()).includes('Arrêté par vous'), 'le cours arrêté revient dans « À commander », « Arrêté par vous » : il ne repart que si on le commande');

console.log('6. En ligne : signalement, faire relire');
const sig = online[1];
await sql`insert into course_reports (course_id, place, question_id, reason, role) values (${sig.id}, 'evaluation', 'q1', 'corrige_faux', 'parent')`;
await ad.goto(T('en-ligne'));
const todoSig = ad.locator('[data-todo-item="signales"]');
ok((await todoSig.innerText()).includes('1 cours avec une erreur signalée'), '« À faire » : une erreur signalée');
await todoSig.locator('a').click(); await ad.waitForURL(/signales=1/);
ok(await ad.locator('[data-tunnel-row]').count() === 1 && (await ad.locator(`[data-tunnel-row="${sig.code}"] [data-now]`).innerText()).includes('1 erreur signalée'),
  'le lien ne montre que le cours signalé');
await tick([sig.id]); await bulk('Faire relire par Claude');
ok((await sql`select status from course_pipelines where course_id = ${sig.id}`)[0]?.status === 'relecture', 'Faire relire par Claude : le cours repart dans le circuit, toujours en ligne');

console.log('6 bis. Date de sortie des cours écrits (RM-CRS-031), couverture du programme (RM-CRS-032)');
const [pv] = await sql`select published_at, archived_at from course_versions where course_id = ${a2.id} and status = 'published'`;
ok(!!pv.published_at, 'la version publiée garde sa date de mise en ligne');
await ad.goto(T('feu-vert'));
ok(await ad.locator('[data-when]').count() === 0 && await ad.locator('[data-sort-date]').count() === 0 && await ad.locator('[data-sort]').count() === 0,
  'Feu vert (rien d’écrit) : ni date ni bouton de classement');
await ad.goto(T('en-ligne'));
ok((await ad.locator('[data-sort-date]').textContent()).includes('Sorti le') && /\d/.test(await ad.locator('[data-tunnel-row] [data-when]').first().innerText()),
  'En ligne : colonne « Sorti le », une date sur chaque cours');
await ad.click('[data-sort-date]'); await ad.waitForURL(/tri=sortie/);
const shownCodes = await ad.locator('[data-tunnel-row]').evaluateAll(els => els.map(e => e.getAttribute('data-tunnel-row')));
const [latest] = await sql`select c.code from course_versions v join courses c on c.id = v.course_id where v.status = 'published' and c.code = any(${shownCodes}) order by v.published_at desc limit 1`;
ok(shownCodes[0] === latest.code, `« Sorti le » : du plus récent au plus ancien (${latest.code} en tête)`);
await ad.locator('[data-tunnel-row]').nth(1).locator('a').first().click();
ok(new URL(ad.url()).searchParams.get('tri') === 'sortie', 'ouvrir un cours garde le classement');
await ad.click('[data-sort-date]'); await ad.waitForURL(u => !new URL(u).searchParams.get('tri'));
ok(true, 'second clic : retour à l’ordre du programme');
await ad.goto(T('en-ligne', `&cours=${online[2].id}`));
ok((await ad.locator('[data-thread]').innerText()).includes('En ligne · version'), 'fil du cours : « En ligne · version … » avec sa date');
const parts = await ad.locator('[data-coverage] [data-cov-part]').evaluateAll(els => els.map(e => parseInt(e.textContent)));
const written = parseInt(await ad.locator('[data-cov-written]').innerText());
ok(parts.length === 4 && parts.reduce((a, b) => a + b, 0) === 100 && written === parts[0] + parts[1],
  `couverture sous le titre : ${written} % écrit = vérifié + en vérification, quatre parts qui font 100 %`);
await ad.goto(`${BASE}/contenu/qualite/couverture?niveau=${L}`);
const nSubj = await ad.locator('[data-cov-subject]').count();
ok(nSubj >= 3 && (await ad.locator('h1').innerText()).includes(`${written} % du programme écrit`), `Couverture : une barre par matière (${nSubj}), le total du niveau dans le titre`);

console.log('6 quater. Rubrique Cours (trois vues) et filtres à cocher');
await ad.goto(T('en-ligne'));
const side = () => ad.locator('.side-link[aria-current="page"]').first().innerText();
ok(await ad.locator('[data-cours-view]').count() === 4 && await ad.locator('[data-cours-view="avancement"][aria-current]').count() === 1, 'Avancement · Couverture du programme · Qualité · Leçons proposées en haut de la page');
await ad.click('[data-cours-view="couverture"]'); await ad.waitForSelector('[data-couverture]');
ok(new URL(ad.url()).searchParams.get('niveau') === L && (await side()).includes('Cours') && await ad.locator('[data-tunnel-level]').count() === 1,
  'Couverture : même niveau, « Cours » reste allumé dans le menu, niveau en liste comme l’Avancement');
await ad.click('[data-cours-view="qualite"]'); await ad.waitForSelector('[data-qualite]');
ok((await side()).includes('Cours') && await ad.locator('[data-cours-view="qualite"][aria-current]').count() === 1, 'Qualité : une vue de « Cours », plus une page cachée');
await ad.goto(T('en-ligne'));
const vis = () => ad.locator('[data-tunnel-row]:visible');
const n0 = await vis().count();
await ad.click('[data-facet="matiere"]');
const opts = ad.locator('[data-facet-panel="matiere"] [data-facet-option]');
const [m1, m2] = [await opts.nth(0).getAttribute('data-facet-option'), await opts.nth(1).getAttribute('data-facet-option')];
await opts.nth(0).check();
const subj = async () => [...new Set(await vis().evaluateAll(els => els.map(e => e.getAttribute('data-f-matiere'))))].sort();
ok(JSON.stringify(await subj()) === JSON.stringify([m1]) && new URL(ad.url()).searchParams.get('f_matiere') === m1 && await ad.locator('[data-filter-chips] button').count() === 1,
  `une case cochée (${m1}) : seules ses lignes, gardée dans l’adresse, rappelée en pastille`);
await opts.nth(1).check();
ok(JSON.stringify(await subj()) === JSON.stringify([m1, m2].sort()), 'deux cases dans le même critère : les deux matières (OU)');
await ad.keyboard.press('Escape');
await ad.click('[data-filter-clear]');
ok(await vis().count() === n0 && !new URL(ad.url()).searchParams.get('f_matiere'), '« Effacer » : toutes les lignes reviennent');
ok(await ad.locator('[data-filter-search]').count() === 0 && await ad.locator('[data-level-search]').count() === 1, 'une seule recherche : celle de tout le niveau');

console.log('6 ter. Grand écran');
const wide = await page({ viewport: { width: 1920, height: 1000 } });
await wide.goto(T('en-ligne'));
const mw = await wide.evaluate(() => document.querySelector('.main-inner').getBoundingClientRect().width);
ok(mw > 1320 && await wide.locator('[data-where-col]').first().isVisible(), `grand écran : la page s’élargit (${Math.round(mw)} px) et montre matière · chapitre`);

console.log('7. Téléphone');
const ph = await page({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await ph.goto(T('en-ligne'));
const w = await ph.evaluate(() => document.documentElement.scrollWidth);
ok(w <= 390, `rien ne dépasse la largeur de l’écran (${w} px)`);
const box = await ph.locator('[data-tunnel]').boundingBox();
ok(box && box.height < 110, `les cinq étapes tiennent sur une ligne (${Math.round(box?.height ?? 0)} px de haut)`);
ok(errs.length === 0, 'aucune erreur de page ni fenêtre native' + (errs.length ? ' : ' + errs.join(' | ') : ''));
await b.close(); await sql.end();
console.log('Tunnel des cours : OK');
