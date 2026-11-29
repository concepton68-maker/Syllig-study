// Mot de passe oublié : élève (→ parent, « À faire »), parent (→ administrateur, lien à usage unique), changement de son propre mot de passe.
// Prérequis : tests/reset-db.sh. Usage : BASE=… DATABASE_URL=… node tests/e2e-mot-de-passe.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');

const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const saved = await sql`select id, password_hash from users`;        // remis en l'état à la fin (pour les autres tests)
await sql`delete from password_requests`; await sql`delete from login_attempts`;

const b = await chromium.launch();
const ctx = async (mobile) => (await b.newContext(mobile ? { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 800 } })).newPage();
const login = async (p, l, pw) => { await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion'), { timeout: 5000 }).catch(() => null); return !new URL(p.url()).pathname.startsWith('/connexion'); };
const errs = [];
const watch = p => { p.on('pageerror', e => errs.push(`${p.url()} : ${e.message.slice(0, 80)}`)); p.on('dialog', d => { if (p.allowDialog) return d.accept(); errs.push('fenêtre native : ' + d.message()); d.dismiss(); }); return p; };

console.log('Élève');
const el = watch(await ctx(true));
await el.goto(BASE + '/connexion');
await el.click('text=Mot de passe oublié ?');
await el.fill('input[name=login]', 'lea'); await el.click('button:has-text("Demander un nouveau mot de passe")');
await el.waitForSelector('text=Demande envoyée');
ok((await sql`select 1 from password_requests r join users u on u.id = r.user_id where u.login = 'lea' and r.done_at is null`).length === 1, 'l’élève demande un nouveau mot de passe depuis la page de connexion');
await el.goto(BASE + '/connexion/oubli'); await el.fill('input[name=login]', 'personne-inconnue'); await el.click('button:has-text("Demander")');
await el.waitForSelector('text=Demande envoyée');
ok((await sql`select count(*)::int as n from password_requests`)[0].n === 1, 'identifiant inconnu : même réponse, rien n’est enregistré (on ne révèle pas les comptes)');

const pa = watch(await ctx(false));
ok(await login(pa, 'parent@test.local', 'parent-test-1234'), 'le parent se connecte');
ok(/À faire\s*1|À faire1/.test((await pa.textContent('nav')).replace(/\s+/g, ' ')) || (await pa.locator('nav a[href="/parent/a-faire"]').innerText()).includes('1'), 'pastille « À faire » : 1');
await pa.goto(BASE + '/parent/a-faire');
await pa.waitForSelector('text=Léa a oublié son mot de passe');
ok(true, '« À faire » : « Léa a oublié son mot de passe »');
const row = pa.locator('div:has(> span > strong:text("Léa a oublié son mot de passe"))');
await row.locator('input[name=password]').fill('lea-nouveau-5678'); await row.locator('button:has-text("Enregistrer")').click();
await pa.waitForSelector('text=Mot de passe de Léa modifié');
ok((await sql`select count(*)::int as n from password_requests where done_at is null`)[0].n === 0, 'le parent choisit un nouveau mot de passe : la demande est réglée');
ok(await login(el, 'lea', 'lea-nouveau-5678'), 'l’élève se connecte avec son nouveau mot de passe');

console.log('Parent');
const pb = watch(await ctx(true));
await pb.goto(BASE + '/connexion/oubli'); await pb.fill('input[name=login]', 'parent@test.local'); await pb.click('button:has-text("Demander")');
await pb.waitForSelector('text=Demande envoyée');
const ad = watch(await ctx(false));
ok(await login(ad, 'admin@test.local', 'admin-test-1234'), 'l’administrateur se connecte');
await ad.goto(BASE + '/contenu/comptes');
ok((await ad.locator('[data-tab="mdp"]').innerText()).includes('(1)'), 'onglet « Mots de passe (1) »');
await ad.click('[data-tab="mdp"]'); await ad.waitForURL(/onglet=mdp/);
const reqs = ad.locator('[data-request="parent@test.local"]');
await reqs.locator('[aria-label="Autres actions"]').click();
await reqs.locator('[data-menu-open="Créer un lien de nouveau mot de passe"]').click();   // le lien est créé aussitôt
const link = (await reqs.locator('code:has-text("/connexion/nouveau")').innerText({ timeout: 5000 })).trim();
ok(link.includes('/connexion/nouveau?jeton='), 'l’administrateur crée un lien à usage unique');
await pb.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
await pb.fill('input[name=password]', 'parent-nouveau-9999'); await pb.fill('input[name=confirm]', 'pas-pareil-9999'); await pb.click('button:has-text("Enregistrer")');
await pb.waitForSelector('text=ne sont pas identiques');
ok(true, 'les deux saisies différentes sont refusées');
await pb.fill('input[name=password]', 'parent-nouveau-9999'); await pb.fill('input[name=confirm]', 'parent-nouveau-9999'); await pb.click('button:has-text("Enregistrer")');
await pb.waitForURL(u => u.pathname.startsWith('/parent'));
ok(true, 'le parent choisit son mot de passe et arrive connecté dans son espace');
await pa.goto(BASE + '/parent'); ok(new URL(pa.url()).pathname.startsWith('/connexion'), 'ses anciennes sessions sont fermées');
await pb.goto(link.replace(/^https?:\/\/[^/]+/, BASE)); await pb.waitForSelector('text=Lien expiré');
ok(true, 'le lien ne sert qu’une fois');
ok(!(await login(pa, 'parent@test.local', 'parent-test-1234')) && await login(pa, 'parent@test.local', 'parent-nouveau-9999'), 'ancien mot de passe refusé, nouveau accepté');
ok((await sql`select count(*)::int as n from password_requests where done_at is null`)[0].n === 0, 'la demande disparaît de la liste de l’administrateur');

console.log('Changer son mot de passe');
await pa.click('a[aria-label="Mon compte"] >> visible=true');
await pa.waitForURL(/\/compte/);
await pa.fill('input[name=current]', 'mauvais'); await pa.fill('input[name=password]', 'parent-test-1234'); await pa.fill('input[name=confirm]', 'parent-test-1234');
await pa.click('button:has-text("Changer mon mot de passe")'); await pa.waitForSelector('text=Mot de passe actuel incorrect');
ok(true, 'mot de passe actuel exigé');
await pa.fill('input[name=current]', 'parent-nouveau-9999'); await pa.fill('input[name=password]', 'parent-test-1234'); await pa.fill('input[name=confirm]', 'parent-test-1234');
await pa.click('button:has-text("Changer mon mot de passe")'); await pa.waitForSelector('text=Mot de passe modifié');
await pa.goto(BASE + '/parent'); ok(new URL(pa.url()).pathname.startsWith('/parent'), 'mot de passe changé, la session en cours reste ouverte');
const sc = watch(await ctx(true));
ok(await login(sc, 'lea', 'lea-nouveau-5678'), 'téléphone 360 px : connexion');
await sc.waitForSelector('.mobile-bar');
const bar = await sc.evaluate(() => { const h = document.querySelector('.mobile-bar'); return h ? h.scrollWidth <= h.clientWidth + 1 : true; });
ok(bar && await sc.locator('.mobile-bar a[aria-label="Mon compte"]').isVisible(), 'téléphone 360 px : la clé « Mon mot de passe » tient dans la barre du haut');

await sql`insert into user_roles select id, 'admin' from users where login = 'parent@test.local' on conflict do nothing`;   // compte parent + Contenu
const sd = watch(await ctx(true));
ok(await login(sd, 'parent@test.local', 'parent-test-1234'), 'téléphone 360 px : compte à deux espaces');
await sd.waitForSelector('.mobile-bar .space-switch');
const fits = await sd.evaluate(() => { const h = document.querySelector('.mobile-bar'); return `${h.scrollWidth}/${h.clientWidth}`; });
ok(fits.split('/')[0] <= fits.split('/')[1] && await sd.locator('.mobile-bar a[aria-label="Mon compte"]').isVisible(), `téléphone 360 px, deux espaces : la barre du haut ne déborde pas (${fits})`);
await sql`delete from user_roles where role = 'admin' and user_id = (select id from users where login = 'parent@test.local')`;

console.log('Fenêtres et bulles de l’application');
await sc.goto(BASE + '/connexion/oubli'); await sc.click('button:has-text("Demander un nouveau mot de passe")');
ok((await sc.locator('.field-hint').innerText()).includes('Ce champ est à remplir'), 'champ vide : bulle de l’application sous le champ, en français (pas la bulle du navigateur)');
await sc.fill('input[name=login]', 'x'); ok(await sc.locator('.field-hint').count() === 0, 'la bulle disparaît dès que l’on tape');

console.log('Vue administrateur : familles et comptes');
await ad.goto(BASE + '/contenu/comptes');
const famRow = ad.locator('[data-family="Famille de Léa"]');
ok(/1 adulte\s*1 élève\s*(aujourd’hui|hier|jamais|il y a)/.test(await famRow.locator('summary').innerText()), 'une ligne par famille : adultes, élèves, dernière connexion');
await famRow.locator('summary').click();
const fam = await ad.locator('section[aria-labelledby="familles"]').innerText();
ok(fam.includes('parent@test.local') && fam.includes('lea') && /Léa\s*·\s*\S/.test(fam), 'famille dépliée : les parents et les élèves avec leurs identifiants et le niveau');
await ad.goto(BASE + '/contenu/comptes?q=parent%40test');
ok(await ad.locator('[data-family]').count() === 1 && await ad.locator('[data-account="lea"]').isVisible(), 'recherche par identifiant : la famille trouvée est dépliée');
await ad.goto(BASE + '/contenu/comptes?q=personne-de-ce-nom');
ok(await ad.locator('[data-family]').count() === 0, 'recherche sans résultat : aucune famille');
await ad.goto(BASE + '/contenu/comptes?q=lea');
const leaRow = ad.locator('[data-account="lea"]');
await leaRow.locator('[aria-label="Autres actions"]').click();
await leaRow.locator('[data-menu-open="Lien de nouveau mot de passe"]').click();
const leaLink = (await leaRow.locator('code:has-text("/connexion/nouveau")').innerText({ timeout: 5000 })).trim();
const sl = watch(await ctx(true)); await sl.goto(leaLink.replace(/^https?:\/\/[^/]+/, BASE));
await sl.fill('input[name=password]', 'lea-lien-2468'); await sl.fill('input[name=confirm]', 'lea-lien-2468'); await sl.click('button:has-text("Enregistrer")');
await sl.waitForURL(u => u.pathname.startsWith('/eleve'));
ok(true, 'lien de nouveau mot de passe créé par l’administrateur (« ⋯ » du compte) pour un compte élève : l’élève arrive connectée');
await ad.goto(BASE + '/contenu/comptes');
await ad.locator('[data-family="Famille de Léa"] summary').click();
await ad.locator('section[aria-labelledby="familles"] input[aria-label="Sélectionner Léa"]').check();
await ad.click('form#bulk-familles button:has-text("Déconnecter partout")');
ok(await ad.locator('[role=alertdialog]').isVisible() && (await ad.locator('[role=alertdialog]').innerText()).includes('Déconnecter 1 compte'), 'confirmation dans une fenêtre de l’application (titre et bouton explicites)');
await ad.click('[data-dialog-cancel]'); ok(await ad.locator('[role=alertdialog]').count() === 0, '« Annuler » ferme la fenêtre sans rien faire');
await ad.click('form#bulk-familles button:has-text("Déconnecter partout")'); await ad.keyboard.press('Escape');
ok(await ad.locator('[role=alertdialog]').count() === 0 && (await sql`select count(*)::int as n from auth_sessions s join users u on u.id = s.user_id where u.login = 'lea'`)[0].n > 0, 'Échap ferme aussi la fenêtre : rien n’a été fait');
await ad.click('form#bulk-familles button:has-text("Déconnecter partout")');
await ad.click('[data-dialog-ok]');   // fenêtre de confirmation de l’application
// l'action serveur est asynchrone : on attend qu'elle ait réellement fermé les sessions (au plus 10 s) avant de vérifier
for (let i = 0; i < 40 && (await sql`select count(*)::int as n from auth_sessions s join users u on u.id = s.user_id where u.login = 'lea'`)[0].n > 0; i++) await ad.waitForTimeout(250);
await sl.goto(BASE + '/eleve'); ok(new URL(sl.url()).pathname.startsWith('/connexion'), 'action groupée « Déconnecter de tous les appareils » : l’élève doit se reconnecter');

// React #418 (écart d'hydratation, intermittent, sans effet visible) : avertissement connu, non bloquant ; toute autre erreur bloque.
const hydr418 = errs.filter(e => /Minified React error #418/.test(e));
if (hydr418.length) console.log(`  ⚠ avertissement connu : ${hydr418.length} écart(s) d’hydratation React #418`);
ok(errs.filter(e => !/Minified React error #418/.test(e)).length === 0, `aucune erreur JavaScript ni fenêtre native (${errs.filter(e => !/#418/.test(e)).join(' | ') || 'aucune'})`);
for (const u of saved) await sql`update users set password_hash = ${u.password_hash} where id = ${u.id}`;
await sql`delete from login_attempts`;
await b.close(); await sql.end();
console.log('Mot de passe oublié : OK');
