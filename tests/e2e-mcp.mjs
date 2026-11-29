// Connecteur Claude (MCP) : métadonnées OAuth, inscription (adresses de Claude seulement), autorisation par un administrateur
// (PKCE), jetons, outils (liste, consigne, dépôt en trois parties → brouillon « À relire »), refus du validateur, renouvellement,
// coupure de l'accès. Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-mcp.mjs
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

console.log('1. Découverte et inscription');
const meta = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
ok(meta.code_challenge_methods_supported?.includes('S256') && meta.registration_endpoint && meta.token_endpoint, 'métadonnées du serveur d’autorisation (PKCE S256, inscription, jetons)');
const prm = await (await fetch(`${BASE}/.well-known/oauth-protected-resource`)).json();
ok(prm.resource?.endsWith('/api/mcp') && prm.authorization_servers?.length === 1, 'métadonnées de la ressource protégée');
const anon = await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
ok(anon.status === 401 && /resource_metadata=/.test(anon.headers.get('www-authenticate') ?? ''), 'sans jeton : 401 et adresse des métadonnées');
const evil = await fetch(meta.registration_endpoint.replace(/^https?:\/\/[^/]+/, BASE), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }) });
ok(evil.status === 400, 'inscription refusée pour une adresse de retour qui n’est pas Claude');
const reg = await (await fetch(`${BASE}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [REDIRECT] }) })).json();
ok(reg.client_id?.startsWith('syllig-'), 'Claude s’inscrit (client sans secret)');

console.log('2. Autorisation par l’administrateur (PKCE)');
const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');
const authUrl = `${BASE}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: REDIRECT, state: 'xyz', code_challenge: challenge, code_challenge_method: 'S256', scope: 'cours' })}`;
const b = await chromium.launch();
const page = await (await b.newContext()).newPage();
let landed = null;
await page.route('https://claude.ai/**', r => { landed = r.request().url(); r.fulfill({ status: 200, body: 'ok' }); });
// un parent ne peut pas autoriser
await page.goto(authUrl); await page.waitForURL(/connexion\?suite=/);
await page.fill('input[name=login]', 'parent@test.local'); await page.fill('input[name=password]', 'parent-test-1234'); await page.click('button[type=submit]');
await page.waitForSelector('text=Seul un compte administrateur');
ok(true, 'un compte parent ne peut pas relier Claude');
const ad = await (await b.newContext()).newPage();
await ad.route('https://claude.ai/**', r => { landed = r.request().url(); r.fulfill({ status: 200, body: 'ok' }); });
await ad.goto(authUrl); await ad.waitForURL(/connexion\?suite=/);
await ad.fill('input[name=login]', 'admin@test.local'); await ad.fill('input[name=password]', 'admin-test-1234'); await ad.click('button[type=submit]');
await ad.waitForSelector('[data-oauth-allow]');
ok((await ad.locator('[data-oauth]').innerText()).includes('brouillon dans « À relire »'), 'après connexion, retour à la page d’autorisation, qui dit ce que Claude pourra faire');
await ad.click('[data-oauth-allow]');
for (let i = 0; i < 50 && !landed; i++) await ad.waitForTimeout(100);
const back = new URL(landed);
ok(back.searchParams.get('state') === 'xyz' && back.searchParams.get('code'), 'retour vers Claude avec le code et l’état');
const code = back.searchParams.get('code');
const tok = async body => fetch(`${BASE}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
const bad = await tok({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: REDIRECT, code_verifier: 'faux' });
ok(bad.status === 400, 'mauvais vérificateur PKCE : refusé');
const code2 = (await sql`select 1`) && code;
// le code a été consommé par la tentative ratée ? non : on refait une autorisation propre
landed = null; await ad.goto(authUrl); await ad.click('[data-oauth-allow]'); for (let i = 0; i < 50 && !landed; i++) await ad.waitForTimeout(100);
const goodCode = new URL(landed).searchParams.get('code');
const t1 = await (await tok({ grant_type: 'authorization_code', code: goodCode, client_id: reg.client_id, redirect_uri: REDIRECT, code_verifier: verifier })).json();
ok(t1.access_token && t1.refresh_token && t1.token_type === 'Bearer', 'jetons d’accès et de renouvellement');
ok((await tok({ grant_type: 'authorization_code', code: goodCode, client_id: reg.client_id, redirect_uri: REDIRECT, code_verifier: verifier })).status === 400, 'un code ne sert qu’une fois');
void code2;

console.log('3. Outils');
let n = 0;
const rpc = async (method, params, token = t1.access_token) => {
  const r = await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) });
  return r.status === 200 ? (await r.json()) : { status: r.status };
};
const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
ok(init.result?.serverInfo?.name === 'syllig-study' && init.result.capabilities.tools, 'initialize : serveur « syllig-study », outils annoncés');
const tools = (await rpc('tools/list')).result.tools.map(t => t.name);
ok(['liste_cours', 'consigne_cours', 'deposer_partie', 'finaliser_cours', 'deposer_cours', 'lire_cours', 'liste_niveaux'].every(x => tools.includes(x)), `outils : ${tools.join(', ')}`);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const list = await call('liste_cours', { niveau: 'troisieme-generale', matiere: 'Mathématiques', statut: 'sans_contenu', limite: 5 });
const id = Number(list.content[0].text.match(/^#(\d+)/)?.[1]);
ok(id > 0, `liste des cours sans contenu (${list.content[0].text.split('\n')[0]})`);
const cons = await call('consigne_cours', { cours_id: id });
ok(cons.content.length === 2 && /JSON/.test(cons.content[0].text) && cons.content[1].text.includes('"lesson"'), 'consigne complète et cours d’exemple');
const sample = JSON.parse(fs.readFileSync(new URL('../content/troisieme-generale/cours/TG034.json', import.meta.url), 'utf8'));
const { exercises, evaluation, ...lecon } = sample;
const refused = await call('deposer_cours', { cours_id: id, document: { ...lecon, exercises } });
ok(refused.isError && /refuse/.test(refused.content[0].text), 'cours incomplet : le validateur refuse et dit pourquoi');
ok((await call('deposer_partie', { cours_id: id, partie: 'lecon', contenu: lecon })).content[0].text.includes('Il manque'), 'partie « lecon » reçue, il manque les autres');
await call('deposer_partie', { cours_id: id, partie: 'exercices', contenu: exercises });
ok((await call('deposer_partie', { cours_id: id, partie: 'evaluation', contenu: evaluation })).content[0].text.includes('finaliser_cours'), 'les trois parties sont là');
const fin = await call('finaliser_cours', { cours_id: id });
ok(!fin.isError && fin.content[0].text.includes('brouillon v1'), `finaliser : ${fin.content[0].text.split('\n')[0]}`);
const [v] = await sql`select v.status, v.source_name, v.document->>'title' as title, c.title as ctitle from course_versions v join courses c on c.id = v.course_id where v.course_id = ${id}`;
ok(v.status === 'draft' && v.source_name.includes('Claude') && v.title === v.ctitle, 'en base : brouillon « À relire », rattaché au cours choisi (titre du catalogue)');
ok((await call('lire_cours', { cours_id: id })).content[0].text.includes('brouillon'), 'lire_cours renvoie la dernière version');

console.log('4. Renouvellement et coupure');
const t2 = await (await tok({ grant_type: 'refresh_token', refresh_token: t1.refresh_token, client_id: reg.client_id })).json();
ok(t2.access_token && t2.access_token !== t1.access_token, 'jeton renouvelé');
ok((await tok({ grant_type: 'refresh_token', refresh_token: t1.refresh_token, client_id: reg.client_id })).status === 400, 'l’ancien jeton de renouvellement ne sert plus');
await ad.goto(`${BASE}/contenu/claude`);
ok((await ad.locator('[data-mcp-url]').innerText()).endsWith('/api/mcp') && (await ad.locator('[data-mcp-log]').innerText()).includes('a finalisé'), 'Contenu › Connecteur Claude : adresse à copier et ce que Claude a fait');
await ad.locator('[data-mcp-conns] input[data-bulk="bulk-mcp"]').first().check();
await ad.click('button:has-text("Couper l’accès (1)")'); await ad.click('[data-dialog-ok]');
for (let i = 0; i < 40 && (await sql`select count(*)::int as n from oauth_tokens where revoked_at is null`)[0].n > 0; i++) await ad.waitForTimeout(100);
ok((await rpc('tools/list', undefined, t2.access_token)).status === 401, 'accès coupé : le jeton ne fonctionne plus');
await b.close(); await sql.end();
console.log('OK');
