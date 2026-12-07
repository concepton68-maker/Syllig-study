// Faire écrire un seul cours, revenir sur un « Retenir », niveau gardé, une seule largeur sur grand écran
// (maquette validée le 07/12/2026, RM-CRS-035 à 037, RM-AFF-022).
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-un-cours.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const L = 'troisieme-generale';
const approval = async code => (await sql`select a.approval from courses c join course_approval a on a.id = c.id where c.code = ${code}`)[0].approval;
const pipes = async () => (await sql`select count(*)::int as n from course_pipelines`)[0].n;

const b = await chromium.launch();
const errs = [];
const page = async (login, pw, width = 1366) => {
  const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', login); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p;
};
const ad = await page('admin@test.local', 'admin-test-1234');
const done = (p, t) => p.waitForFunction(t => document.querySelector('[data-done]')?.textContent?.includes(t), t, { timeout: 15000 });

console.log('1. Niveaux en onglets, la page rouvre sur le dernier choisi (RM-CRS-037)');
await ad.goto(BASE + '/contenu/tunnel');
const tabs = ad.locator('[data-level-tab]');
ok(await tabs.count() >= 2 && /\d+$/.test((await tabs.first().innerText()).trim()), `${await tabs.count()} onglets de niveau, chacun avec son nombre de cours`);
await ad.click(`[data-level-tab="${L}"]`); await ad.waitForURL(new RegExp(`niveau=${L}`));
await ad.goto(BASE + '/contenu/tunnel');
ok(await ad.locator(`[data-level-tab="${L}"][aria-current="page"]`).count() === 1, 'rouverte sans adresse : le dernier niveau choisi (3e), pas le premier');

console.log('2. Recherche sur tout le niveau, toutes les étapes (RM-CRS-036)');
await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&etape=en-ligne`);
await ad.fill('[data-level-search]', 'fonctions lin');
await ad.waitForURL(/q=fonctions/);
await ad.waitForSelector('[data-tunnel-row="TG056"]');
ok((await ad.locator('[data-stage-title]').innerText()).includes('1 cours trouvé en') && await ad.locator('[data-tunnel-row="TG056"] [data-row-stage="feu-vert"]').count() === 1,
  'depuis « En ligne », « fonctions lin » trouve TG056 (à décider) ; la ligne dit son étape');
await ad.fill('[data-level-search]', 'calcul');
await ad.waitForURL(/q=calcul/); await ad.waitForSelector('[data-tunnel-row="TG034"]');
const stages = new Set(await ad.locator('[data-row-stage]').evaluateAll(els => els.map(e => e.getAttribute('data-row-stage'))));
ok(stages.has('en-ligne') && stages.has('feu-vert'), `« calcul » : des cours en ligne et à décider dans la même liste (${[...stages].join(', ')})`);
await ad.fill('[data-level-search]', '');
await ad.waitForURL(u => !new URL(u).searchParams.get('q'));
ok(new URL(ad.url()).searchParams.get('etape') === 'en-ligne', 'recherche effacée : retour à l’étape');

console.log('3. « Faire écrire ce cours par Claude » : ce cours seulement (RM-CRS-035)');
await sql`update courses set approval = 'retenu' where code in ('TG039', 'TG040')`;   // deux autres cours retenus, pas commandés
const p0 = await pipes();
await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&q=fonctions%20lin`);
await ad.locator('[data-tunnel-row="TG056"] a').first().click(); await ad.waitForSelector('[data-thread="TG056"]');
await ad.click('[data-write-one]'); await done(ad, '1 cours confié à Claude');
const [w] = await sql`select p.status from course_pipelines p join courses c on c.id = p.course_id where c.code = 'TG056'`;
ok(await approval('TG056') === 'retenu' && w?.status === 'redaction' && await pipes() === p0 + 1, 'TG056 retenu et chez Claude (rédaction), en un geste');
ok(!(await sql`select 1 from course_pipelines p join courses c on c.id = p.course_id where c.code in ('TG039', 'TG040')`).length, 'les autres cours retenus ne partent pas');
ok(new URL(ad.url()).searchParams.get('q') === 'fonctions lin', 'la recherche est gardée après l’action');
// menu « ⋯ » d'une ligne
await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&q=fonctions%20affines`);
const row = ad.locator('[data-tunnel-row="TG057"]');
await row.scrollIntoViewIfNeeded(); await ad.waitForTimeout(300);
await row.locator('[aria-label="Autres actions"]').click();
await ad.locator('[role=menu] button:has-text("Faire écrire par Claude"):visible').click(); await ad.click('[data-dialog-ok]');
await done(ad, '1 cours confié à Claude');
ok(await pipes() === p0 + 2 && await approval('TG057') === 'retenu', 'menu « ⋯ » de la ligne : TG057 seul part chez Claude');
// un cours en ligne n'est pas « réécrit »
await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&q=TG034`);
ok(await ad.locator('[data-write-one]').count() === 0, 'cours en ligne : pas de « Faire écrire » (on le fait relire)');

console.log('4. « Remettre à décider » dans Cours : rien n’est arrêté ni retiré');
await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&etape=commander`);
for (const c of ['TG039', 'TG040']) await ad.locator(`[data-tunnel-row="${c}"] input[data-bulk="bulk-tunnel"]`).check();
await ad.locator('form#bulk-tunnel button:has-text("Remettre à décider")').click(); await ad.click('[data-dialog-ok]');
await done(ad, '2 cours remis à décider');
ok(await approval('TG039') === 'a_decider' && await approval('TG040') === 'a_decider', 'TG039 et TG040 reviennent « à décider »');
ok(await approval('TG041') === 'a_decider' && await approval('TG034') === 'retenu', 'les autres cours de la matière gardent leur état');

console.log('5. Programmes : remettre toute une matière à décider, sans désactiver ni supprimer');
await ad.goto(`${BASE}/contenu/programmes?niveau=${L}`);
const subj = ad.locator('[data-subject="Mathématiques"]');
const menu = async label => {
  await subj.locator(':scope > span:last-child [aria-label="Autres actions"]').click();
  await subj.locator(`:scope > span:last-child [role=menu] button:has-text("${label}")`).click();
};
await menu('Retenir'); await done(ad, 'retenue');
ok(await approval('TG045') === 'retenu' && await approval('TG068') === 'retenu', 'matière retenue : tous ses cours retenus (la situation du propriétaire)');
await menu('Remettre à décider'); await ad.click('[data-dialog-ok]'); await done(ad, 'remis à décider');
const kept = await sql`select c.code, a.approval from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join course_approval a on a.id = c.id
  where s.level_code = ${L} and s.name = 'Mathématiques'`;
const by = Object.fromEntries(kept.map(k => [k.code, k.approval]));
ok(by.TG045 === 'a_decider' && by.TG068 === 'a_decider', 'cours pas encore écrits : « à décider »');
ok(['TG034', 'TG035', 'TG036', 'TG037', 'TG038', 'TG056', 'TG057'].every(c => by[c] === 'retenu'), 'cours en ligne ou chez Claude : toujours retenus');
const [s] = await sql`select active, removed_at from subjects where level_code = ${L} and name = 'Mathématiques'`;
ok(s.active && !s.removed_at && !(await sql`select 1 from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id where s.level_code = ${L} and s.name = 'Mathématiques' and c.removed_at is not null`).length,
  'rien n’est désactivé ni supprimé');
ok((await sql`select status from course_pipelines p join courses c on c.id = p.course_id where c.code = 'TG056'`)[0].status === 'redaction', 'le circuit en cours n’est pas arrêté');
ok((await sql`select 1 from live_courses l join courses c on c.id = l.id where c.code = 'TG034'`).length === 1, 'les élèves voient toujours les cours en ligne');

console.log('6. Une seule largeur sur grand écran (RM-AFF-022)');
const wide = async (login, pw, url) => { const p = await page(login, pw, 1920); await p.goto(BASE + url); return p.evaluate(() => {
  const m = document.querySelector('.main-inner').getBoundingClientRect().width;
  const card = document.querySelector('.main-inner section.card, .main-inner .card'); return { m, c: card ? card.getBoundingClientRect().width : 0 }; }); };
const w1 = await wide('admin@test.local', 'admin-test-1234', '/contenu/ia');
const w2 = await wide('parent@test.local', 'parent-test-1234', '/parent');
const w3 = await wide('lea', 'lea-test-1234', '/eleve');
ok(Math.abs(w1.m - w2.m) < 2 && Math.abs(w1.m - w3.m) < 2 && w1.m > 1320, `même cadre pour contenu, parent et élève (${Math.round(w1.m)} px)`);
ok(w1.c >= w1.m - 4, `Contenu › IA ne se rétrécit plus (carte ${Math.round(w1.c)} px sur ${Math.round(w1.m)})`);

ok(errs.length === 0, `aucune erreur de page ni fenêtre du navigateur (${errs.join(' | ')})`);
await b.close(); await sql.end();
console.log('FIN : faire écrire un cours, remettre à décider, niveau gardé, largeur unique OK');
