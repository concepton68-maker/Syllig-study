// « Faire relire par Claude » avec une précision (maquette validée le 06/12/2026, RM-CRS-034) : zone dans le fil d'un cours
// (Avancement › En ligne) et dans le dossier de preuve (Qualité), précision commune dans la fenêtre groupée ; la précision est
// gardée dans le circuit, montrée dans le fil, donnée aux deux relecteurs (point non réglé = « important ») et au correcteur.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-precision.mjs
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
await sql`insert into oauth_clients (client_id, client_name, redirect_uris) values ('syllig-test-precision', 'Claude', ${['https://claude.ai/cb']}) on conflict do nothing`;
await sql`insert into oauth_tokens (token_hash, kind, client_id, user_id, expires_at) values (${createHash('sha256').update(token).digest('hex')}, 'access', 'syllig-test-precision', ${admin.id}, now() + interval '1 hour')`;
let rid = 0;
const call = async (name, args) => (await (await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }) })).json()).result;
const said = r => r.content.map(c => c.text).join('\n');
const pipe = async id => (await sql`select * from course_pipelines where course_id = ${id} order by id desc limit 1`)[0];

// cours de 3e en ligne et retenus
const online = await sql`select c.id, c.code, c.title from courses c join course_approval a on a.id = c.id and a.approval = 'retenu'
  join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
  where s.level_code = 'troisieme-generale' and exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published')
    and c.id in (select id from live_courses) order by c.code`;
ok(online.length >= 4, `${online.length} cours de 3e en ligne`);
const [A, B, C, D] = online;

const b = await chromium.launch();
const errs = [];
const ad = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
ad.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 100)); }); ad.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
await ad.goto(BASE + '/connexion'); await ad.fill('input[name=login]', 'admin@test.local'); await ad.fill('input[name=password]', 'admin-test-1234'); await ad.click('button[type=submit]');
await ad.waitForURL(u => !u.pathname.startsWith('/connexion'));
const done = t => ad.waitForFunction(x => document.querySelector('[data-done]')?.textContent?.includes(x), t, { timeout: 15000 });

console.log('1. Fil d’un cours en ligne : « Ce que Claude doit revoir »');
const NOTE = 'Exercice 6 : le cheval est déjà dans le tableau de la leçon ; prendre le rat.\nLeçon : écrire « pas forcément identiques ».';
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=en-ligne&cours=${A.id}`);
ok(await ad.locator('[data-thread] [data-review-note]').count() === 1, 'zone de précision dans le fil du cours');
await ad.fill('[data-thread] [data-note-field]', NOTE);
ok((await ad.locator('[data-thread] [data-review-note]').textContent()).includes(`${NOTE.length} / 1`), 'nombre de caractères affiché');
await ad.click('[data-thread] [data-review-send]');
await done('avec votre précision');
let p = await pipe(A.id);
ok(p.purpose === 'complet' && p.status === 'relecture' && p.note === NOTE, 'circuit habituel ouvert, précision gardée');
ok(new URL(ad.url()).searchParams.get('cours') === String(A.id), 'retour sur le même cours');
const st = await sql`select kind, detail from pipeline_steps where pipeline_id = ${p.id} order by id`;
ok(st[0].kind === 'demande' && st[0].detail.includes('prendre le rat'), 'étape « Relecture demandée » avec la précision');
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=claude&cours=${A.id}`);
ok((await ad.locator('[data-thread]').textContent()).includes('Relecture demandée'), 'le fil montre la demande');
ok(await ad.locator('[data-thread] [data-review-note]').count() === 0, 'pas de zone pendant le circuit');

console.log('2. Missions : relecteurs et correcteur reçoivent la précision');
const m1 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m1.includes('POINTS SIGNALÉS PAR LE PROPRIÉTAIRE') && m1.includes('prendre le rat') && m1.includes('« important »'), '1re relecture : points à vérifier un par un, non réglé = important');
await call('deposer_relecture', { tache_id: Number(p.id), verdict: 'a_corriger', synthese: 'Point non réglé.', points_forts: [],
  problemes: [{ gravite: 'important', ou: 'Exercice 6', constat: 'Le cheval est encore là.', correction: 'Prendre le rat.' }] });
const m2 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m2.includes('SECOND RELECTEUR') && m2.includes('POINTS SIGNALÉS PAR LE PROPRIÉTAIRE') && !m2.includes('Le cheval est encore là'), '2e relecture : la précision, sans la première relecture');
await call('deposer_relecture', { tache_id: Number(p.id), verdict: 'publiable', synthese: 'RAS', problemes: [], points_forts: [] });
p = await pipe(A.id);
ok(p.status === 'correction' && p.note === NOTE, 'point non réglé : correction, précision toujours là');
const m3 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m3.includes('CORRECTEUR') && m3.includes('Le propriétaire a demandé') && m3.includes('Le cheval est encore là'), 'correcteur : la précision et les points relevés');

console.log('3. En groupe : précision commune dans la fenêtre');
await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=en-ligne`);
for (const x of [B, C]) await ad.locator(`input[data-bulk="bulk-tunnel"][value="${x.id}"]`).check();
await ad.locator('form#bulk-tunnel button:has-text("Faire relire par Claude")').click();
await ad.waitForSelector('[data-dialog] [data-bulk-details]');
const dlg = await ad.locator('[data-dialog]').textContent();
ok(dlg.includes('Faire relire 2 cours par Claude') && dlg.includes('Ce que Claude doit revoir (facultatif, pour 2 cours)') && dlg.includes('reste en ligne'), 'fenêtre : garanties et zone commune');
await ad.fill('[data-dialog] [data-bulk-note]', 'Vérifier les compétences citées.');
await ad.click('[data-dialog-ok]');
await done('avec votre précision');
ok((await pipe(B.id)).note === 'Vérifier les compétences citées.' && (await pipe(C.id)).note === 'Vérifier les compétences citées.', 'la précision vaut pour les deux cours');

console.log('4. Qualité › dossier : même zone');
await ad.goto(`${BASE}/contenu/qualite/${D.id}`);
await ad.click('[data-review-panel] > summary');
await ad.fill('[data-review-panel] [data-note-field]', 'Sujet 1, question 4 : un point du barème mélange deux critères.');
await ad.click('[data-review-panel] [data-review-send]');
await done('dans le circuit');
ok((await pipe(D.id)).note?.startsWith('Sujet 1, question 4'), 'dossier : précision envoyée avec « Faire corriger »');

console.log('5. Sans précision : comme avant');
const [E] = online.slice(4);
if (E) {
  await ad.goto(`${BASE}/contenu/tunnel?niveau=troisieme-generale&etape=en-ligne&cours=${E.id}`);
  await ad.click('[data-thread] [data-review-send]');
  await ad.waitForSelector('[data-done]');
  const pe = await pipe(E.id);
  ok(pe.note === null && !(await sql`select 1 from pipeline_steps where pipeline_id = ${pe.id} and kind = 'demande'`).length && !said(await call('mission', { tache_id: Number(pe.id) })).includes('POINTS SIGNALÉS'), 'zone vide : relecture complète habituelle, sans étape ni points');
}
ok(errs.length === 0, `aucune erreur de page ${errs.join(' | ')}`);
await b.close(); await sql.end();
console.log('Précision : OK');
