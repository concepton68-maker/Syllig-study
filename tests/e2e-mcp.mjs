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
// tout ce qui touche aux cours est fait par Claude (décision du propriétaire, 06/12/2026) : la seconde relecture est déposée
// par un second agent (deposer_relecture sur la même tâche, qui ne montre plus la première relecture)
const status = async id => (await sql`select status from course_pipelines where id = ${id}`)[0]?.status;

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
ok(['travail_en_attente', 'mission', 'deposer_relecture', 'liste_cours', 'consigne_cours', 'deposer_partie', 'finaliser_cours', 'deposer_cours', 'lire_cours', 'liste_niveaux'].every(x => tools.includes(x)), `outils : ${tools.join(', ')}`);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const list = await call('liste_cours', { niveau: 'troisieme-generale', matiere: 'Mathématiques', statut: 'sans_contenu', limite: 5 });
const id = Number(list.content[0].text.match(/^#(\d+)/)?.[1]);
ok(id > 0, `liste des cours sans contenu (${list.content[0].text.split('\n')[0]})`);
// feu vert du propriétaire d'abord (RM-CRS-021) : un cours « à décider » n'est ni rédigé ni déposé
const notYet = await call('consigne_cours', { cours_id: id });
ok(notYet.isError && /feu vert/.test(notYet.content[0].text), 'cours « à décider » : pas de consigne, avec la raison (feu vert du propriétaire)');
ok((await call('deposer_cours', { cours_id: id, document: { x: 1 } })).isError, 'cours « à décider » : dépôt refusé');
await sql`update subjects set approval = 'retenu' where level_code = 'troisieme-generale' and name = 'Mathématiques'`;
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

console.log('4. Circuit automatique : rédaction → relecture → seconde relecture → correction → … → publication, un agent par étape');
await ad.goto(`${BASE}/contenu/ia`);
const f = ad.locator('form[data-assign]');
ok((await ad.locator('[data-task-claude]').innerText()).includes('Claude (connecteur)') && await f.locator('select[name=task_cours]').count() === 0 && await f.locator('select[name=task_relecture_croisee]').count() === 0,
  'Contenu › IA : les cours (rédaction, relecture, seconde relecture, correction, programme) toujours par Claude, sans choix');
ok(await f.locator('select[name=task_correction] option[value="connecteur"]').count() === 0, 'correction des copies (données d’élèves) : jamais le connecteur');
const free = (await call('liste_cours', { niveau: 'troisieme-generale', matiere: 'Mathématiques', statut: 'sans_contenu', limite: 5 })).content[0].text.split('\n').map(l => Number(l.match(/^#(\d+)/)?.[1])).filter(Boolean);
const [c1, c2, c3] = free;
const [{ t1title }] = await sql`select title as t1title from courses where id = ${c1}`;
await ad.goto(`${BASE}/contenu/catalogue`);
await ad.locator('select[aria-label="Niveau"]').selectOption('troisieme-generale');
await ad.fill('input[placeholder^="Rechercher"]', t1title);
await ad.locator(`[data-cat-row][data-title="${t1title}"] button:has-text("Commander")`).click();
await ad.waitForSelector(`[data-cat-row][data-title="${t1title}"] [data-ai-running]:has-text("Claude · rédaction")`);
ok(true, 'catalogue : « Commander », puis une pastille courte « Claude · rédaction »');
await sql`insert into jobs (kind, payload, dedupe) values ('cours', ${sql.json({ courseId: c3 })}, ${'cours:' + c3})`;
const wait = (await call('travail_en_attente', {})).content[0].text;
const task = c => Number(wait.match(new RegExp(`tâche (\\d+) · \\S+ · cours #${c} `))?.[1]);
ok(task(c1) && wait.includes('RÉDACTEUR') && wait.includes('AGENT SÉPARÉ'), 'travail en attente : la rédaction, avec la méthode (un agent séparé par tâche)');
ok(task(id) && new RegExp(`tâche \\d+ · RELECTEUR · cours #${id} `).test(wait), 'le brouillon déjà écrit (pas publié) est repris tout seul à la relecture');
ok(task(c3) && (await sql`select status from jobs where payload->>'courseId' = ${String(c3)}`)[0].status === 'echec', 'une ancienne commande est reprise dans le circuit');
ok((await call('liste_niveaux', {})).content[0].text.startsWith('TRAVAIL EN ATTENTE'), 'rappel en tête de liste_niveaux');
const T1 = task(c1);
const m1 = await call('mission', { tache_id: T1 });
ok(m1.content[0].text.startsWith('Tu es l\'agent RÉDACTEUR') && /JSON/.test(m1.content[0].text), 'mission du rédacteur : rôle, consigne, dépôt');
const bad2 = await call('deposer_cours', { cours_id: c1, document: { ...lecon } });
ok(bad2.isError && (await sql`select error from course_pipelines where id = ${T1}`)[0].error.includes('refusé'), 'dépôt refusé : noté dans le circuit, l’agent corrige');
const d1 = await call('deposer_cours', { cours_id: c1, document: sample });
ok(d1.content[0].text.includes('relecture par un autre agent'), 'dépôt accepté : le cours passe à la relecture');
{ const lu = (await call('lire_cours', { cours_id: c1 })).content[0].text;   // le correcteur relit son dépôt : lecture seule (06/12/2026)
  ok(lu.startsWith('Lecture seule') && (await sql`select claimed_at from course_pipelines where id = ${T1}`)[0].claimed_at === null, 'lire_cours pendant la relecture : lecture seule, la relecture n’est pas prise par le correcteur'); }
const m2 = await call('mission', { tache_id: T1 });
ok(m2.content[0].text.startsWith('Tu es l\'agent RELECTEUR') && m2.content[0].text.includes('relecture 1/3') && m2.content[0].text.includes('"lesson"'), 'mission du relecteur : le cours seul, d’un œil neuf');
const prob = { gravite: 'bloquant', ou: 'exercice ex1', constat: 'Corrigé faux de test', correction: 'Mettre la bonne réponse' };
ok((await call('deposer_relecture', { tache_id: T1, verdict: 'publiable', synthese: 'x' })).isError, 'rapport incomplet : refusé, avec la forme attendue');
const r1 = await call('deposer_relecture', { tache_id: T1, verdict: 'publiable', synthese: 'Un corrigé faux.', problemes: [prob], points_forts: [] });
ok(!r1.isError && r1.content[0].text.includes('AUTRE agent') && await status(T1) === 'verification', 'première relecture déposée : la seconde est à faire par un autre agent');
ok(new RegExp(`tâche ${T1} · SECOND RELECTEUR · cours #${c1} `).test((await call('travail_en_attente', {})).content[0].text), 'travail en attente : « SECOND RELECTEUR »');
const mx = (await call('mission', { tache_id: T1 })).content[0].text;
ok(mx.startsWith('Tu es l\'agent SECOND RELECTEUR') && !mx.includes('Corrigé faux de test') && mx.includes('"lesson"'), 'mission du second relecteur : le cours seul, sans la première relecture');
const x1 = await call('deposer_relecture', { tache_id: T1, verdict: 'publiable', synthese: 'Rien à redire.', problemes: [], points_forts: [] });
const [p1] = await sql`select status, round from course_pipelines where id = ${T1}`;
ok(!x1.isError && p1.status === 'correction' && p1.round === 2, 'un problème bloquant dans la première : le circuit passe à la correction (tour 2)');
ok((await sql`select count(*)::int as n from jobs where kind = 'relecture_croisee'`)[0].n === 0, 'aucune seconde relecture envoyée à l’IA du serveur');
const m3 = await call('mission', { tache_id: T1 });
ok(m3.content[0].text.startsWith('Tu es l\'agent CORRECTEUR') && m3.content[0].text.includes('[Relecture (Claude) · bloquant]') && m3.content[0].text.includes('Corrigé faux de test'), 'mission du correcteur : les problèmes relevés, avec leur source');
const fixed = JSON.parse(JSON.stringify(sample)); fixed.exercises.instructions += ' Relis bien chaque réponse.';
await call('deposer_cours', { cours_id: c1, document: fixed });
ok((await sql`select status from course_pipelines where id = ${T1}`)[0].status === 'relecture', 'correction déposée : nouvelle relecture (par un nouvel agent)');
const r2 = await call('deposer_relecture', { tache_id: T1, verdict: 'publiable', synthese: 'Correct.', problemes: [{ gravite: 'mineur', ou: 'partie 1', constat: 'virgule', correction: 'ajouter' }], points_forts: ['clair'] });
ok(!r2.isError && (await sql`select status from course_versions where course_id = ${c1} order by version desc limit 1`)[0].status === 'draft', 'une seule relecture : pas encore publié');
await call('deposer_relecture', { tache_id: T1, verdict: 'publiable', synthese: 'Correct aussi.', problemes: [], points_forts: [] });
const pub = await sql`select version, status from course_versions where course_id = ${c1} order by version`;
ok(!r2.isError && pub.at(-1).status === 'published' && pub.length === 2, `deux relectures et contrôles sans problème : publié tout seul (v${pub.at(-1).version})`);
const proofs = await sql`select kind, ok from course_checks where version_id = (select id from course_versions where course_id = ${c1} and status = 'published')`;
ok(['calculs', 'coherence', 'relecture_croisee'].every(k => proofs.some(p => p.kind === k && p.ok === true)), 'preuves enregistrées pour la version publiée : calculs, cohérence, seconde relecture');
ok(!(await call('travail_en_attente', {})).content[0].text.includes(`#${c1} `), 'cours terminé : il sort du travail en attente');
await ad.goto(`${BASE}/contenu/claude`);
ok(await ad.locator('[data-circuit]').count() === 0 && await ad.locator('[data-tab="circuit"]').count() === 0 && await ad.locator('[data-tunnel-link] a[href="/contenu/tunnel"]').count() === 1, 'Connecteur Claude : plus d’onglet Circuit, renvoi vers Cours (une seule porte)');
await ad.goto(`${BASE}/contenu/claude/circuit/${T1}`); await ad.waitForSelector('[data-circuit-steps]');
ok(await ad.locator('[data-step]').count() === 9 && await ad.locator('details[data-step="relecture"]').count() === 2 && await ad.locator('[data-step="relecture_croisee"]').count() === 2 && await ad.locator('[data-step="controles"]').count() === 2,
  'détail : rédaction, contrôles, seconde relecture, relecture 1, correction, contrôles, seconde relecture, relecture 2, publication');

console.log('   Blocage, arrêt, relance');
await ad.goto(`${BASE}/contenu/tunnel/reglages`);
await ad.locator('[data-circuit-settings] select[name=max_rounds]').selectOption('2');
await ad.click('[data-circuit-settings] button:has-text("Enregistrer")');
for (let i = 0; i < 40 && (await sql`select value from app_settings where key = 'circuit'`).length === 0; i++) await ad.waitForTimeout(100);
await sql`delete from course_pipelines where course_id = ${c3}`;
const T3 = Number((await sql`insert into course_pipelines (course_id, status, max_rounds) values (${c3}, 'redaction', 2) returning id`)[0].id);
await call('mission', { tache_id: T3 }); await call('deposer_cours', { cours_id: c3, document: sample });
const okReview = { verdict: 'publiable', synthese: 'ok', problemes: [], points_forts: [] };
await call('deposer_relecture', { tache_id: T3, verdict: 'a_corriger', synthese: 'x', problemes: [prob], points_forts: [] });
await call('deposer_relecture', { tache_id: T3, ...okReview });
await call('deposer_cours', { cours_id: c3, document: fixed });
await call('deposer_relecture', { tache_id: T3, verdict: 'a_corriger', synthese: 'x', problemes: [prob], points_forts: [] });
await call('deposer_relecture', { tache_id: T3, ...okReview });
ok(await status(T3) === 'bloque', 'toujours un problème au dernier tour : « Bloqué »');
const Tid = task(id);
// une seule porte (RM-AFF-020) : arrêter et relancer se font dans Cours (Chez Claude, À trancher)
const lvl = async cid => (await sql`select s.level_code from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id where c.id = ${cid}`)[0].level_code;
await ad.goto(`${BASE}/contenu/tunnel?niveau=${await lvl(id)}&etape=claude`);
await ad.locator(`input[data-bulk="bulk-tunnel"][value="${id}"]`).check();
await ad.click('form#bulk-tunnel button:has-text("Arrêter (1)")'); await ad.click('[data-dialog-ok]');
for (let i = 0; i < 40 && (await sql`select status from course_pipelines where id = ${Tid}`)[0].status !== 'arrete'; i++) await ad.waitForTimeout(100);
ok(!(await call('travail_en_attente', {})).content[0].text.includes(`#${id} `), 'arrêté : Claude ne le voit plus (et le brouillon n’est pas repris)');
await ad.goto(`${BASE}/contenu/tunnel?niveau=${await lvl(c3)}&etape=trancher`);
ok((await sql`select count(*)::int as n from course_pipelines where course_id = ${c3} and status in ('redaction', 'relecture', 'verification', 'correction')`)[0].n === 0 && await ad.locator(`input[data-bulk="bulk-tunnel"][value="${c3}"]`).count() === 1, 'bloqué : reste « À trancher » au passage de Claude, même avec un ancien brouillon (pas de relance toute seule)');
await ad.locator(`input[data-bulk="bulk-tunnel"][value="${c3}"]`).check();
await ad.click('form#bulk-tunnel button:has-text("Relancer un tour (1)")'); await ad.click('[data-dialog-ok]');
for (let i = 0; i < 40 && (await sql`select count(*)::int as n from course_pipelines where course_id = ${c3} and status = 'relecture'`)[0].n === 0; i++) await ad.waitForTimeout(100);
ok((await call('travail_en_attente', {})).content[0].text.includes(`#${c3} `), 'relancé : une nouvelle relecture repart');
console.log('   Sans deposer_relecture (ancienne liste d’outils)');
const T3b = Number((await sql`select id from course_pipelines where course_id = ${c3} and status = 'relecture'`)[0].id);
const [{ r0 }] = await sql`select round as r0 from course_pipelines where id = ${T3b}`;
const fx = JSON.parse(JSON.stringify(fixed)); fx.exercises.instructions += ' Vérifie.';
const dc = await call('deposer_cours', { cours_id: c3, document: fx });
const [pb] = await sql`select status, round from course_pipelines where id = ${T3b}`;
ok(!dc.isError && pb.status === 'relecture' && pb.round === r0 + 1 && dc.content[0].text.includes('un autre agent relira'), 'le relecteur dépose une version corrigée : un nouvel agent devra la relire');
const tt = await call('terminer_tache', { tache_id: T3b, resultat: 'Rien à corriger.' });
ok(!tt.isError && await status(T3b) === 'verification', 'terminer_tache sur une relecture sans problème : la seconde relecture reste à faire');
const tt2 = await call('terminer_tache', { tache_id: T3b, resultat: 'Rien à corriger non plus.' });
ok(!tt2.isError && await status(T3b) === 'publie', 'terminer_tache du second relecteur : publié (deux relectures et contrôles sans problème)');

console.log('   Thèmes exclus par le propriétaire');
ok((await call('consigne_cours', { cours_id: c2 })).content[0].text.includes('Thèmes exclus'), 'la consigne de rédaction contient la règle des thèmes exclus');
const [ex] = await sql`select id from courses where code = 'QG115'`;
if (ex) ok((await call('consigne_cours', { cours_id: ex.id })).isError, 'un cours écarté (éducation sexuelle) ne peut pas être rédigé');
const [emc] = await sql`select count(*)::int as n from subjects where name in ('Enseignement moral et civique', 'EMC', 'Arts plastiques', 'Éducation musicale') and active`;
ok(emc.n === 0, 'EMC, arts plastiques et éducation musicale désactivés à tous les niveaux');

console.log('5. Renouvellement et coupure');
const t2 = await (await tok({ grant_type: 'refresh_token', refresh_token: t1.refresh_token, client_id: reg.client_id })).json();
ok(t2.access_token && t2.access_token !== t1.access_token, 'jeton renouvelé');
ok((await tok({ grant_type: 'refresh_token', refresh_token: t1.refresh_token, client_id: reg.client_id })).status === 400, 'l’ancien jeton de renouvellement ne sert plus');
await ad.goto(`${BASE}/contenu/claude?onglet=relier`);
const url = await ad.locator('[data-mcp-url]').innerText();
await ad.goto(`${BASE}/contenu/claude?onglet=journal`);
ok(url.endsWith('/api/mcp') && (await ad.locator('[data-mcp-log]').innerText()).includes('a finalisé'), 'Contenu › Connecteur Claude : adresse à copier (Relier Claude) et ce que Claude a fait (Journal)');
await ad.goto(`${BASE}/contenu/claude?onglet=connexions`);
await ad.locator('[data-mcp-conns] input[data-bulk="bulk-mcp"]').first().check();
await ad.click('button:has-text("Couper l’accès (1)")'); await ad.click('[data-dialog-ok]');
for (let i = 0; i < 40 && (await sql`select count(*)::int as n from oauth_tokens where revoked_at is null`)[0].n > 0; i++) await ad.waitForTimeout(100);
ok((await rpc('tools/list', undefined, t2.access_token)).status === 401, 'accès coupé : le jeton ne fonctionne plus');
await b.close(); await sql.end(); 
console.log('OK');
