// Une seule porte pour les cours (maquette validée le 06/12/2026, RM-AFF-020) : le menu Contenu n'a plus qu'une entrée pour les cours,
// et chaque fonction des écrans retirés du menu se retrouve depuis Cours (tableau « Rien de vital ne disparaît » de la maquette).
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-une-porte.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const b = await chromium.launch();
const errs = [];
const ad = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
ad.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 100)); }); ad.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
await ad.goto(BASE + '/connexion'); await ad.fill('input[name=login]', 'admin@test.local'); await ad.fill('input[name=password]', 'admin-test-1234'); await ad.click('button[type=submit]');
await ad.waitForURL(u => !u.pathname.startsWith('/connexion'));
const nav = 'nav[aria-label="Navigation principale"]';

console.log('1. Menu : 7 entrées, l’espace s’ouvre sur Cours');
await ad.goto(BASE + '/contenu');
ok(new URL(ad.url()).pathname === '/contenu/tunnel', 'Contenu s’ouvre sur Cours');
const entries = await ad.locator(`${nav} a`).allInnerTexts();
ok(entries.length === 7, `7 entrées : ${entries.map(e => e.trim().split('\n')[0]).join(', ')}`);
for (const gone of ['/contenu', '/contenu/a-creer', '/contenu/importer']) ok(await ad.locator(`${nav} a[href="${gone}"]`).count() === 0, `plus d’entrée ${gone} dans le menu`);
for (const p of ['/contenu/a-creer', '/contenu/importer', '/contenu/catalogue', '/contenu/tunnel/reglages']) {
  await ad.goto(BASE + p);
  ok(await ad.locator(`${nav} a[href="/contenu/tunnel"][aria-current="page"]`).count() === 1, `${p} : « Cours » reste allumé dans le menu`);
}

console.log('2. Cours : quatre vues, dont « Leçons proposées »');
await ad.goto(BASE + '/contenu/tunnel');
ok((await ad.locator('[data-cours-view]').allInnerTexts()).map(t => t.split('·')[0].trim()).join(' | ') === 'Avancement | Couverture du programme | Qualité | Leçons proposées', 'vues : Avancement, Couverture, Qualité, Leçons proposées');
await ad.click('[data-cours-view="lecons"]'); await ad.waitForURL(/a-creer/);
ok(await ad.locator('[data-cours-view="lecons"][aria-current="page"]').count() === 1, 'Leçons proposées : même page, toutes ses actions, vue allumée');

console.log('3. Menu « ⋯ » de la page : réglages, import, export manuel, programme');
await ad.goto(BASE + '/contenu/tunnel?niveau=troisieme-generale');
await ad.click('button[aria-label="Autres actions sur les cours"]');
ok(await ad.locator('[data-page-menu]').count() === 3, 'menu « ⋯ » de la page : trois entrées (RM-CRS-035)');
for (const k of ['reglages', 'catalogue', 'programmes']) ok(await ad.locator(`[data-page-menu="${k}"]`).isVisible(), `menu « ⋯ » : ${k}`);
await ad.click('[data-page-menu="reglages"]'); await ad.waitForURL(/reglages/);
await ad.selectOption('[data-circuit-settings] select[name=max_rounds]', '4');
await ad.selectOption('[data-circuit-settings] select[name=auto_publish]', '0');
await ad.click('[data-circuit-settings] button[type=submit]'); await ad.waitForSelector('[data-saved]');
const [st] = await sql`select value from app_settings where key = 'circuit'`;
const v = typeof st.value === 'string' ? JSON.parse(st.value) : st.value;
ok(v.max_rounds === 4 && v.auto_publish === false, 'réglages du circuit enregistrés depuis Cours (4 tours, prêt à publier)');
await ad.goto(BASE + '/contenu/claude?onglet=circuit');
ok(new URL(ad.url()).pathname === '/contenu/tunnel/reglages', 'ancien onglet Circuit → réglages dans Cours');
await ad.goto(BASE + '/contenu/claude');
ok(await ad.locator('[data-tab]').count() === 3 && await ad.locator('[data-tab="relier"][aria-current="page"]').count() === 1 && await ad.locator('[data-tunnel-link]').count() === 1, 'Connecteur Claude : Relier, Connexions, Journal');
await ad.goto(BASE + '/contenu/importer');
ok(await ad.locator('button:has-text("Vérifier et importer")').count() === 1, 'Importer : même page, gardée');
await ad.goto(BASE + '/contenu/catalogue');
ok(await ad.locator('[data-pipeline] li').count() === 4 && await ad.locator('[data-back-cours]').count() === 1, 'Export et import manuels : le parcours par fichier est gardé, avec retour à Cours');

console.log('4. Menu « ⋯ » d’un cours : lire, preuves, préparer la consigne');
const [c] = await sql`select c.id from courses c join course_approval a on a.id = c.id and a.approval = 'retenu' join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
  where s.level_code = 'troisieme-generale' and c.id in (select id from live_courses)
  and exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published') order by c.code limit 1`;
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=en-ligne`);
const row = ad.locator(`[data-course-item]:has(input[value="${c.id}"])`);
await row.scrollIntoViewIfNeeded(); await ad.waitForTimeout(300);
await row.locator('button[aria-label="Autres actions"]').click();
ok(await ad.locator(`a[role=menuitem][href="/contenu/cours/${c.id}"]`).isVisible() && await ad.locator(`a[role=menuitem][href="/contenu/qualite/${c.id}"]`).isVisible(), 'lire le cours et ses preuves');
await ad.click(`a[role=menuitem][href="/contenu/generer/${c.id}"]`); await ad.waitForURL(/generer/);
ok((await ad.locator('main').innerText()).length > 200 && await ad.locator('a[href="/contenu/tunnel"]').count() >= 1, 'préparer la consigne : la page s’ouvre, avec retour à Cours');
await ad.click('[data-goto-import]'); await ad.waitForURL(/importer/);
ok(true, 'la page de la consigne mène à « Importer la réponse »');

console.log('5. Traces de l’ancien système : plus affichées');
const [e] = await sql`select c.id, c.title from courses c where c.id <> ${c.id} order by c.id limit 1`;
await sql`insert into jobs (kind, payload, status, error) values ('cours', ${sql.json({ courseId: e.id })}, 'echec', 'ancien échec')`;
await ad.goto(BASE + '/contenu/catalogue');
await ad.fill('input[placeholder^="Rechercher"]', e.title);
ok(!(await ad.locator(`[data-cat-row][data-title="${e.title}"]`).first().innerText()).includes('échec'), 'ancienne tâche en échec : plus affichée');
ok(await ad.locator('text=/Relu : /').count() === 0, 'anciennes relectures du serveur : plus dans la liste');
await sql`delete from jobs where error = 'ancien échec'`;

ok(errs.length === 0, `aucune erreur de page ${errs.join(' | ')}`);
await b.close(); await sql.end();
console.log('Une seule porte : OK');
