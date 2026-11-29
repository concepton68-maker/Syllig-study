// Référentiel des règles métier (maquette validée : Administrateur › Règles, Une règle) : l'administrateur voit la liste
// (nombre total, un onglet par domaine avec son nombre), change d'onglet, filtre, cherche (numéro, mot, chemin du code),
// ouvre une fiche (lignes libellé / valeur, règles liées, retour au domaine) ; un parent est refusé ; aucune fenêtre native.
// Valeurs attendues lues dans referentiel/*.json. Prérequis : tests/reset-db.sh. Usage : BASE=… node tests/e2e-regles.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'referentiel');
const rules = fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => { const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); return d.regles.map(r => ({ ...r, domaine: d.domaine })); });
const of = d => rules.filter(r => r.domaine === d);

const b = await chromium.launch();
const login = async (user, pass) => {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.errs = []; p.on('pageerror', e => { if (!/#418/.test(e.message)) p.errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { p.errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', user); await p.fill('input[name=password]', pass);
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
  return p;
};

// ── Administrateur : la liste
const ad = await login('admin@test.local', 'admin-test-1234');
await ad.goto(BASE + '/contenu');
ok(await ad.locator('a[href="/contenu/regles"]').count() > 0, 'entrée « Règles » dans la navigation de Contenu');
await ad.click('nav[aria-label="Navigation principale"] a[href="/contenu/regles"]');
await ad.waitForSelector('[data-rules-list]');
ok((await ad.locator('[data-rules-count]').innerText()).trim() === String(rules.length), `nombre total affiché : ${rules.length}`);
const tabs = await ad.locator('[data-tabs] [data-tab]').evaluateAll(as => as.map(a => ({ id: a.dataset.tab, n: a.querySelector('[data-tab-count]')?.textContent?.trim() })));
ok(tabs.length >= 10 && ['PAR', 'EVA', 'REV', 'COMP', 'TPS', 'IA', 'DON', 'CRS', 'CPT', 'AFF'].every(d => tabs.some(t => t.id === d)), 'un onglet par domaine (10)');
ok(tabs.every(t => t.n === String(of(t.id).length)), 'chaque onglet affiche son nombre de règles');
ok(await ad.locator('[data-rule]').count() === of('PAR').length, `Parcours ouvert par défaut : ${of('PAR').length} lignes`);
const first = ad.locator('[data-rule]').first();
ok((await first.locator('[data-pill]').count()) === 3 && await first.locator('code').innerText() === of('PAR').sort((a, b) => a.id.localeCompare(b.id))[0].id, 'une ligne : N°, titre, fondée sur, code, test');
ok(await ad.locator('[data-bulk-bar], input[type=checkbox][form]').count() === 0, 'aucune action groupée (consultation seule)');

// ── Un onglet
await ad.click('[data-tab="REV"]'); await ad.waitForURL(/onglet=REV/);
ok(await ad.locator('[data-rule]').count() === of('REV').length && await ad.locator('[data-rule="RM-REV-003"]').count() === 1, `onglet Révisions : ${of('REV').length} règles, dont RM-REV-003`);

// ── Filtres
await ad.click('[data-filter="science"]'); await ad.waitForURL(/filtre=science/);
const sci = of('REV').filter(r => r.fondement === 'science').length;
ok(await ad.locator('[data-rule]').count() === sci, `filtre « Science » : ${sci} règle(s) de révision`);
await ad.click('[data-filter="ecart"]'); await ad.waitForURL(/filtre=ecart/);
const gaps = rules.filter(r => r.ecart);
ok((await ad.locator('[data-rules-count]').innerText()).trim() === `${gaps.length} / ${rules.length}`, `filtre « Écart avec le code » : ${gaps.length} règles en tout`);
await ad.click('[data-filter="toutes"]'); await ad.waitForURL(u => !u.search.includes('filtre='));

// ── Recherche : un chemin du code, puis un numéro, puis un mot sans accent
await ad.fill('[data-rules-search]', 'redo.ts'); await ad.press('[data-rules-search]', 'Enter'); await ad.waitForURL(/q=redo/);
const fold = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const byCode = rules.filter(r => fold([r.id, r.titre, r.enonce, r.source, ...r.code].join(' ')).includes('redo.ts'));
ok((await ad.locator('[data-rules-count]').innerText()).trim() === `${byCode.length} / ${rules.length}` && await ad.locator('[data-rule="RM-PAR-010"]').count() === 1,
  `recherche « redo.ts » : ${byCode.length} règle(s), dont RM-PAR-010`);
await ad.fill('[data-rules-search]', 'RM-DON-003'); await ad.press('[data-rules-search]', 'Enter'); await ad.waitForURL(/q=RM-DON-003/);
ok(await ad.locator('[data-rule]').count() === 1 && /onglet=DON/.test(await ad.locator('[data-tab="DON"]').getAttribute('href')) && await ad.locator('[data-tab="DON"][aria-current="page"]').count() === 1,
  'recherche par numéro : le domaine de la règle s’ouvre, une seule ligne');
await ad.fill('[data-rules-search]', 'leitner'); await ad.press('[data-rules-search]', 'Enter'); await ad.waitForURL(/q=leitner/);
ok(await ad.locator('[data-rule="RM-REV-003"]').count() === 1, 'recherche dans les sources, accents et majuscules ignorés (« leitner »)');

// ── Une fiche
await ad.goto(BASE + '/contenu/regles?onglet=REV');
await ad.click('[data-rule="RM-REV-003"]'); await ad.waitForURL(/\/contenu\/regles\/RM-REV-003$/);
const r3 = rules.find(r => r.id === 'RM-REV-003');
ok((await ad.locator('h1').innerText()).includes(r3.titre) && await ad.locator('[data-rule-id]').innerText() === 'RM-REV-003', 'fiche : numéro et titre');
const lines = await ad.locator('[data-line]').evaluateAll(ls => ls.map(l => l.dataset.line));
ok(['enonce', 'fondement', 'decidee', 'reglage', 'ou', 'test', 'liees', 'ecart'].every(k => lines.includes(k)), 'lignes Énoncé, Fondée sur, Décidée, Réglage, Où dans l’app, Test, Liée à, Écart');
ok((await ad.locator('[data-line="fondement"]').innerText()).includes('Cepeda'), 'source scientifique citée');
ok((await ad.locator('[data-line="ou"]').innerText()).includes('src/lib/revisions.ts') && (await ad.locator('[data-line="test"]').innerText()).includes('tests/e2e-revisions.mjs'), 'code et test de la règle');
ok((await ad.locator('[data-line="ecart"]').innerText()).includes('aucun'), 'écart : « aucun »');
await ad.click('[data-line="liees"] a[href="/contenu/regles/RM-REV-002"]'); await ad.waitForURL(/RM-REV-002$/);
ok(await ad.locator('[data-rule-id]').innerText() === 'RM-REV-002' && (await ad.locator('[data-line="ecart"]').count()) === 1, 'règle liée ouverte (numéro et ligne Écart)');
await ad.click('[data-back]'); await ad.waitForURL(/onglet=REV/);
ok(await ad.locator('[data-tab="REV"][aria-current="page"]').count() === 1, 'retour au domaine de la règle');
ok((await ad.goto(BASE + '/contenu/regles/RM-XXX-999')).status() === 404, 'numéro inconnu : page introuvable');
ok(ad.errs.length === 0, `aucune erreur ni fenêtre native (${ad.errs.join(' ; ')})`);

// ── Parent : refusé
const pa = await login('parent@test.local', 'parent-test-1234');
await pa.goto(BASE + '/contenu/regles');
ok(!pa.url().includes('/contenu/regles') && await pa.locator('[data-rules-list]').count() === 0, 'un parent est refusé (renvoyé hors de Contenu)');
await pa.goto(BASE + '/contenu/regles/RM-REV-003');
ok(!pa.url().includes('/contenu/regles') && await pa.locator('[data-rule-sheet]').count() === 0, 'un parent ne lit pas une fiche');

await b.close();
console.log('Référentiel des règles : OK');
