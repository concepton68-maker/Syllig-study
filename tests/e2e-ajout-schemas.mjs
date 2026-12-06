// « Ajouter des schémas » (maquette validée le 06/12/2026, RM-CRS-033) : colonne et critère « Schémas » dans Qualité, action groupée
// avec la fenêtre des garanties et une précision ; circuit court (schématiste → contrôle de la machine → deux relectures des schémas
// seulement → sortie automatique) ; dépôt refusé s'il touche à autre chose ; fil du cours ; « Comparer » ne montre que les ajouts ;
// relecture qui relève un problème → nouveau tour du schématiste. Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`.
// Usage : BASE=… DATABASE_URL=… node tests/e2e-ajout-schemas.mjs
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const [admin] = await sql`select id from users where login = 'admin@test.local'`;
const token = randomBytes(24).toString('base64url');
await sql`insert into oauth_clients (client_id, client_name, redirect_uris) values ('syllig-test-schemas', 'Claude', ${['https://claude.ai/cb']}) on conflict do nothing`;
await sql`insert into oauth_tokens (token_hash, kind, client_id, user_id, expires_at) values (${createHash('sha256').update(token).digest('hex')}, 'access', 'syllig-test-schemas', ${admin.id}, now() + interval '1 hour')`;
let rid = 0;
const call = async (name, args) => (await (await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }) })).json()).result;
const said = r => r.content.map(c => c.text).join('\n');

const [C] = await sql`select c.id, c.title from courses c where c.code = 'TG034'`;
const pub = async () => (await sql`select id, version, document from course_versions where course_id = ${C.id} and status = 'published'`)[0];
const v1 = await pub();
const figs = d => d.lesson.parts.reduce((n, p) => n + p.blocks.filter(b => b.type === 'figure').length, 0)
  + d.exercises.items.filter(q => q.figure).length + d.evaluation.variants.flatMap(v => v.sections.flatMap(s => s.questions)).filter(q => q.figure).length;
const n0 = figs(v1.document);
const pipe = async () => (await sql`select * from course_pipelines where course_id = ${C.id} order by id desc limit 1`)[0];
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><line x1="10" y1="90" x2="190" y2="10" stroke="#1d34a8" stroke-width="3"/><text x="20" y="20" font-size="14">droite</text></svg>';
const withFigure = () => { const d = structuredClone(v1.document); d.lesson.parts[0].blocks.splice(1, 0, { type: 'text', text: 'Le schéma ci-dessous résume la méthode.' }, { type: 'figure', svg, alt: 'Une droite', caption: 'La méthode en un dessin' }); return d; };
const review = (problemes = []) => ({ verdict: problemes.length ? 'a_corriger' : 'publiable', synthese: problemes.length ? 'Un schéma faux.' : 'Schéma exact et utile.', problemes, points_forts: ['Clair'] });

const b = await chromium.launch();
const errs = [];
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
const ad = await ctx.newPage();
ad.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 100)); }); ad.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
await ad.goto(BASE + '/connexion'); await ad.fill('input[name=login]', 'admin@test.local'); await ad.fill('input[name=password]', 'admin-test-1234'); await ad.click('button[type=submit]');
await ad.waitForURL(u => !u.pathname.startsWith('/connexion'));

console.log('1. Qualité : colonne et critère « Schémas »');
// le cours peut être dans n'importe quel onglet : on va dans le sien
for (const t of ['examiner', 'cautionne', 'signale']) { await ad.goto(`${BASE}/contenu/qualite?onglet=${t}`); if (await ad.locator(`[data-quality-row="${C.id}"]`).count()) break; }
const row = ad.locator(`[data-quality-row="${C.id}"]`);
ok(await row.count() === 1, 'TG034 dans la liste Qualité');
ok((await ad.locator('.q-head').textContent()).includes('Schémas'), 'en-tête « Schémas »');
ok((await row.locator('[data-col="fig"] [data-l]').textContent()).trim() === String(n0), `nombre de schémas de la version en ligne : ${n0}`);
ok(await row.getAttribute('data-f-schemas') === (n0 === 0 ? 'aucun' : n0 <= 2 ? '1-2' : '3+'), 'tranche du critère sur la ligne');
if (await ad.locator('[data-facet="schemas"]').count()) {
  await ad.click('[data-facet="schemas"]');
  ok(await ad.locator('[data-facet-panel="schemas"] [data-facet-option]').count() === 3, 'critère à cocher : aucun, 1 à 2, 3 et plus');
  await ad.keyboard.press('Escape');
}

console.log('2. Commande groupée, fenêtre des garanties, précision');
await row.locator('input[data-bulk="bulk-qualite"]').check();
await ad.click('button:has-text("Ajouter des schémas (Claude) (1)")');
await ad.waitForSelector('[data-dialog] [data-bulk-details]');
const dlg = await ad.locator('[data-dialog]').textContent();
ok(dlg.includes('Ajouter des schémas à 1 cours') && dlg.includes('Au plus une courte phrase') && dlg.includes('barème restent tels quels') && dlg.includes('reste en ligne'), 'la fenêtre dit ce qui change et ce qui ne change pas');
await ad.fill('[data-dialog] [data-bulk-note]', 'un schéma de la méthode');
await ad.click('[data-dialog-ok]');
await ad.waitForFunction(() => document.querySelector('[data-done]')?.textContent?.includes('pour des schémas'), null, { timeout: 15000 });
let p = await pipe();
ok(p.purpose === 'schemas' && p.status === 'correction' && p.note === 'un schéma de la méthode' && p.base_version_id === v1.id, 'circuit court ouvert sur la version en ligne, avec la précision');
ok((await pub()).id === v1.id, 'le cours reste en ligne');

console.log('3. Mission du schématiste ; un dépôt qui touche au texte est refusé');
const list = said(await call('travail_en_attente', {}));
ok(new RegExp(`tâche ${p.id} · SCHÉMATISTE`).test(list), 'travail_en_attente : tâche du SCHÉMATISTE');
const m1 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m1.includes('SCHÉMATISTE') && m1.includes('un schéma de la méthode') && m1.includes('Ne modifie, ne déplace et ne retire RIEN'), 'mission : rôle, précision, règles strictes');
const claimed = async () => (await sql`select claimed_at from course_pipelines where id = ${p.id}`)[0].claimed_at;
ok(await claimed() !== null, 'mission : la tâche est prise');
ok(!(await call('liberer_tache', { tache_id: Number(p.id) })).isError && await claimed() === null, 'liberer_tache : la tâche redevient libre aussitôt');
const lu = said(await call('lire_cours', { cours_id: C.id }));
ok(lu.startsWith('Lecture seule') && !lu.includes('SCHÉMATISTE') && await claimed() === null, 'lire_cours : lecture seule, n’attribue aucune tâche');
const nv = (await sql`select count(*)::int n from course_versions where course_id = ${C.id}`)[0].n;
const bad = withFigure(); bad.exercises.items[0].solution += ' (réécrit)';
const r1 = await call('deposer_cours', { cours_id: C.id, document: bad });
ok(r1.isError && said(r1).includes('La machine refuse'), 'dépôt qui modifie un corrigé : refusé avec la raison');
ok((await sql`select count(*)::int n from course_versions where course_id = ${C.id}`)[0].n === nv, 'aucune version créée');
p = await pipe();
ok(p.status === 'correction' && /pas seulement des schémas/.test(p.error ?? ''), 'le circuit note le refus et attend un nouveau dépôt');

console.log('4. Bon dépôt, deux relectures des schémas, sortie automatique');
const r2 = await call('deposer_cours', { cours_id: C.id, document: withFigure() });
ok(!r2.isError, 'dépôt de schémas seuls : accepté');
p = await pipe();
const steps = async () => (await sql`select kind, detail from pipeline_steps where pipeline_id = ${p.id} order by id`).map(s => s.kind);
ok(p.status === 'relecture' && (await steps()).join(',') === 'schemas_demande,schemas_refus,schemas,controles', 'étapes : demande, refus, schémas déposés, contrôle de la machine');
const ctl = (await sql`select detail from pipeline_steps where pipeline_id = ${p.id} and kind = 'controles'`)[0].detail;
ok(/Seuls des schémas \(et 1 phrase de renvoi\)/.test(ctl), 'contrôle : seuls des schémas et une phrase de renvoi');
const m2 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m2.includes('RELECTURE LIMITÉE AUX SCHÉMAS') && m2.includes('Leçon · partie 1'), 'mission du relecteur : limitée aux schémas, avec leur place');
ok(!(await call('deposer_relecture', { tache_id: Number(p.id), ...review() })).isError, '1re relecture déposée');
const m3 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m3.includes('SECOND RELECTEUR') && m3.includes('RELECTURE LIMITÉE AUX SCHÉMAS'), 'mission du second relecteur : indépendante, limitée aux schémas');
const r3 = await call('deposer_relecture', { tache_id: Number(p.id), ...review() });
ok(!r3.isError && /publié/.test(said(r3)), 'seconde relecture : tout est vert, publication');
const v2 = await pub();
ok(v2.version === v1.version + 1 && figs(v2.document) === n0 + 1, `version ${v2.version} en ligne avec ${n0 + 1} schéma(s)`);
ok((await sql`select status, archived_at from course_versions where id = ${v1.id}`)[0].status === 'archived', 'l’ancienne version est gardée (archivée)');

console.log('5. Fil du cours et « Comparer »');
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=en-ligne&cours=${C.id}`);
const fil = await ad.locator('[data-thread]').textContent();
ok(fil.includes('Schémas demandés') && fil.includes('Schémas déposés par Claude') && fil.includes('Contrôles de la machine') && fil.includes('Publication'), 'le fil montre le circuit court');
await ad.click('[data-compare-link]');
await ad.waitForSelector('[data-figures-only]');
ok(await ad.locator('[data-compare-added]').count() === 2 && await ad.locator('[data-compare-row]').count() === 0, 'Comparer : seuls les ajouts (schéma et phrase), en vert');
ok(await ad.locator('[data-compare-added] img').count() === 1, 'le schéma est montré comme l’élève le verra');

console.log('6. Avancement › En ligne : même action ; une relecture qui relève un problème → nouveau tour');
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=en-ligne`);
await ad.locator(`input[data-bulk="bulk-tunnel"][value="${C.id}"]`).check();
await ad.click('button:has-text("Ajouter des schémas (Claude) (1)")');
await ad.waitForSelector('[data-dialog] [data-bulk-details]');
await ad.click('[data-dialog-ok]');
await ad.waitForFunction(() => document.querySelector('[data-done]')?.textContent?.includes('pour des schémas'), null, { timeout: 15000 });
p = await pipe();
ok(p.purpose === 'schemas' && p.base_version_id === v2.id && p.note === null, 'commande depuis En ligne, sans précision');
const d3 = structuredClone(v2.document); d3.exercises.items.find(q => !q.figure).figure = { svg, alt: 'Figure de l’énoncé' };
ok(!(await call('deposer_cours', { cours_id: C.id, document: d3 })).isError, 'schéma ajouté à une question : accepté');
await call('deposer_relecture', { tache_id: Number(p.id), ...review([{ gravite: 'bloquant', ou: 'Exercices', constat: 'La pente dessinée est fausse.', correction: 'Redessiner avec la bonne pente.' }]) });
await call('deposer_relecture', { tache_id: Number(p.id), ...review() });
p = await pipe();
ok(p.status === 'correction' && p.round === 2 && (await pub()).id === v2.id, 'problème relevé : nouveau tour du schématiste, la version en ligne ne change pas');
const m4 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m4.includes('SCHÉMATISTE') && m4.includes('La pente dessinée est fausse'), 'le schématiste reçoit le problème à corriger');
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=claude&cours=${C.id}`);
ok((await ad.locator('[data-where]').textContent()).includes('Schémas (tour 2/'), 'Avancement : « Schémas (tour 2/…) »');

ok(errs.length === 0, `aucune erreur de page ${errs.join(' | ')}`);
await b.close(); await sql.end();
console.log('Ajout de schémas : OK');
