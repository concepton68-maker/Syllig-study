// « Explique-moi autrement » (maquette validée le 07/12/2026, RM-CRS-041 à 043) : bouton sous la partie, seconde explication puis retour ;
// proposée d'office après deux erreurs au point de contrôle ; Activité du parent ; « ouvert, par partie » dans Contenu › Cours
// (rien conclu sous 8 lecteurs) et précision préremplie ; action groupée « Ajouter « autrement » (Claude) » : circuit court,
// dépôt refusé s'il touche à autre chose, deux relectures limitées, sortie automatique.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-autrement.mjs
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const L = 'troisieme-generale';

const [C] = await sql`select id, code, title from courses where code = 'TG034'`;
const pub = async () => (await sql`select id, version, document from course_versions where course_id = ${C.id} and status = 'published'`)[0];
const alt = n => [{ type: 'text', text: `Autrement, partie ${n} : pense à 3 pizzas coupées en quarts.` }, { type: 'list', items: ['a) On a 3 pizzas.', 'b) Chaque pizza donne 4 quarts.', 'c) 3 × 4 = 12 quarts.'] }];
const v0 = await pub();
const doc0 = structuredClone(v0.document);
doc0.lesson.parts[0].autrement = alt(1); doc0.lesson.parts[1].autrement = alt(2);
await sql`update course_versions set document = ${sql.json(doc0)} where id = ${v0.id}`;
ok(doc0.lesson.parts.length >= 3 && doc0.lesson.parts[0].checkpoint && doc0.lesson.parts[1].checkpoint, `${C.code} : ${doc0.lesson.parts.length} parties, les deux premières avec « autrement »`);

const [st] = await sql`select id, household_id from students limit 1`;
await sql`update students set level_code = ${L} where id = ${st.id}`;
await sql`update student_years set level_code = ${L} where student_id = ${st.id}`;
await sql`delete from checkpoint_answers where student_id = ${st.id} and course_id = ${C.id}`;
await sql`delete from course_progress where student_id = ${st.id} and course_id = ${C.id}`;

const b = await chromium.launch();
const errs = [];
const page = async (l, pw, opts = { viewport: { width: 1600, height: 1000 } }) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p;
};
const views = async () => sql`select part_index, trigger from lesson_alt_views where student_id = ${st.id} and course_id = ${C.id} order by id`;

console.log('1. Élève, au téléphone : « Explique-moi autrement » sous la partie');
const el = await page('lea', 'lea-test-1234', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await el.goto(`${BASE}/eleve/cours/${C.id}/lecon`);
await el.click('button:has-text("Suivant ›")');
await el.waitForSelector('[data-alt-open]');
ok(await el.locator('[data-alt-open]').count() === 1 && (await el.locator('[data-alt-open]').innerText()).includes('Explique-moi autrement'), 'un bouton, sous la partie 1');
await el.click('[data-alt-open]');
await el.waitForSelector('[data-alt-view]');
const view = await el.locator('[data-alt-view]').innerText();
ok(view.includes('Autrement') && view.includes('pense à 3 pizzas') && await el.locator('section[aria-label="Point de contrôle"]').count() === 0, 'la seconde explication remplace la partie (une seule chose à l’écran)');
ok((await el.locator('[data-alt-close]').innerText()).includes('J’ai compris, je réessaie'), 'un bouton pour revenir : « J’ai compris, je réessaie »');
await wait(400);
ok((await views()).map(v => `${v.part_index}:${v.trigger}`).join() === '0:bouton', 'ouverture gardée : partie 1, par le bouton');
const w = await el.evaluate(() => document.documentElement.scrollWidth);
ok(w <= 390, `rien ne dépasse l’écran (${w} px)`);
await el.click('[data-alt-close]');
await el.waitForSelector('section[aria-label="Point de contrôle"]');
ok(await el.locator('[data-alt-view]').count() === 0, 'retour à la partie et à son point de contrôle');

console.log('2. Deux erreurs au point de contrôle : l’autre explication est proposée');
const cp = doc0.lesson.parts[0].checkpoint.variants;
const wrong = async n => {
  const v = cp[n % cp.length];
  const i = v.options.findIndex((_, k) => k !== v.answer);
  await el.locator('section[aria-label="Point de contrôle"] button[aria-pressed]').nth(i).click();
};
await wrong(0);
await el.waitForSelector('text=Presque !');
ok(await el.locator('[data-alt-offer]').count() === 0, '1re erreur : « Presque ! », rien de plus');
await el.click('button:has-text("Réessayer avec une autre question")');
await wrong(1);
await el.waitForSelector('[data-alt-offer]');
const offer = await el.locator('[data-alt-offer]').innerText();
ok(offer.includes('On regarde autrement ?') && await el.locator('[data-alt-offer-go]').count() === 1 && await el.locator('[data-alt-offer-retry]').count() === 1, '2e erreur : « On regarde autrement ? », un bouton principal et « Réessayer »');
await el.click('[data-alt-offer-go]');
await el.waitForSelector('[data-alt-view]'); await wait(400);
ok((await views()).map(v => `${v.part_index}:${v.trigger}`).join() === '0:bouton,0:erreurs', 'ouverture gardée : proposée après deux erreurs');
await el.click('[data-alt-close]');
await el.waitForSelector('section[aria-label="Point de contrôle"]');
const v2 = cp[2 % cp.length];
await el.locator('section[aria-label="Point de contrôle"] button[aria-pressed]').nth(v2.answer).click();
await el.waitForSelector('text=Bien vu !');
ok(true, 'nouvelle question après l’explication, réussie : la leçon continue');
ok(!(await sql`select 1 from points_ledger where student_id = ${st.id} and reason ilike '%autrement%'`).length, 'rien n’est compté contre l’élève (aucun point retiré, aucune note)');

console.log('3. Parent : Activité factuelle');
await sql`update work_sessions set open_seconds = greatest(open_seconds, 240), active_seconds = greatest(active_seconds, 180) where student_id = ${st.id} and kind = 'lesson'`;   // le test va plus vite qu'un élève : une séance sans seconde active n'est pas une activité
const pa = await page('parent@test.local', 'parent-test-1234');
await pa.goto(`${BASE}/parent/journal`);
ok(((await pa.locator('main').textContent()) ?? '').includes('autre explication ouverte (1 partie)'), 'Activité : « leçon · autre explication ouverte (1 partie) »');

console.log('4. Contenu : ouvert, par partie ; rien conclu sous 8 lecteurs');
const ad = await page('admin@test.local', 'admin-test-1234');
const panel = async () => { await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&etape=en-ligne&cours=${C.id}`); await ad.waitForSelector('[data-alt-stats]'); return ad.locator('[data-alt-stats]'); };
let pn = await panel();
ok(await pn.locator('[data-alt-part]').count() === doc0.lesson.parts.length, 'une ligne par partie');
ok((await pn.locator('[data-alt-part="1"] [data-alt-pct]').innerText()) === 'trop tôt' && await pn.locator('[data-alt-often]').count() === 0, 'partie 1 : 1 lecteur sur 1, « trop tôt » (moins de 8 lecteurs)');
ok((await pn.locator('[data-alt-part="3"]').innerText()).includes('—'), 'partie sans explication « autrement » : tiret');
const fake = [];
for (let i = 0; i < 9; i++) fake.push((await sql`insert into students (household_id, first_name, level_code) values (${st.household_id}, ${'Essai' + i}, ${L}) returning id`)[0].id);
for (const [i, sid] of fake.entries()) {
  await sql`insert into checkpoint_answers (student_id, course_id, version_id, part_index, variant, choice, correct) values (${sid}, ${C.id}, ${v0.id}, 1, 0, 0, true)`;
  if (i < 3) await sql`insert into lesson_alt_views (student_id, course_id, version_id, part_index, trigger) values (${sid}, ${C.id}, ${v0.id}, 1, 'bouton')`;
}
pn = await panel();
ok((await pn.locator('[data-alt-part="2"] [data-alt-pct]').innerText()) === '33 %' && await pn.locator('[data-alt-part="2"] [data-alt-often]').count() === 1 && (await pn.locator('[data-alt-part="2"]').innerText()).includes('estimation fragile'), 'partie 2 : 3 lecteurs sur 9 = 33 %, « souvent ouvert », « estimation fragile »');
const note = await ad.locator('[data-review-note] textarea').inputValue();
ok(note.includes('partie 2') && note.includes('33 % des lecteurs (3 sur 9)') && !note.includes('Essai') && !note.includes('Léa'), 'précision préremplie : la partie, le pourcentage, aucun prénom');
ok(!(await sql`select 1 from course_pipelines where course_id = ${C.id}`).length, 'rien n’est parti seul chez Claude');

console.log('5. « Ajouter « autrement » (Claude) » : circuit court');
const [admin] = await sql`select id from users where login = 'admin@test.local'`;
const token = randomBytes(24).toString('base64url');
await sql`insert into oauth_clients (client_id, client_name, redirect_uris) values ('syllig-test-autrement', 'Claude', ${['https://claude.ai/cb']}) on conflict do nothing`;
await sql`insert into oauth_tokens (token_hash, kind, client_id, user_id, expires_at) values (${createHash('sha256').update(token).digest('hex')}, 'access', 'syllig-test-autrement', ${admin.id}, now() + interval '1 hour')`;
let rid = 0;
const call = async (name, args) => (await (await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }) })).json()).result;
const said = r => r.content.map(c => c.text).join('\n');
const pipe = async () => (await sql`select * from course_pipelines where course_id = ${C.id} order by id desc limit 1`)[0];
const review = (problemes = []) => ({ verdict: problemes.length ? 'a_corriger' : 'publiable', synthese: 'Explications exactes et différentes.', problemes, points_forts: ['Clair'] });

await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&etape=en-ligne`);
await ad.locator(`input[data-bulk="bulk-tunnel"][value="${C.id}"]`).check();
await ad.click('button:has-text("Ajouter « autrement » (Claude) (1)")');
await ad.waitForSelector('[data-dialog] [data-bulk-details]');
const dlg = await ad.locator('[data-dialog]').textContent();
ok(dlg.includes('seconde explication') && dlg.includes('barème restent tels quels') && dlg.includes('reste en ligne'), 'la fenêtre dit ce qui change et ce qui ne change pas');
await ad.fill('[data-dialog] [data-bulk-note]', 'partir d’une recette');
await ad.click('[data-dialog-ok]');
await ad.waitForFunction(() => document.querySelector('[data-done]')?.textContent?.includes('explications « autrement »'), null, { timeout: 15000 });
let p = await pipe();
ok(p.purpose === 'autrement' && p.status === 'correction' && p.note === 'partir d’une recette' && p.base_version_id === v0.id, 'circuit court ouvert sur la version en ligne, avec la précision');

const list = said(await call('travail_en_attente', {}));
ok(new RegExp(`tâche ${p.id} · EXPLICATEUR`).test(list), 'travail_en_attente : tâche de l’EXPLICATEUR');
const m1 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m1.includes('EXPLICATEUR') && m1.includes('partir d’une recette') && m1.includes('partie 3') && !m1.includes('- partie 1 «'), 'mission : rôle, précision, seules les parties sans explication');
const full = () => { const d = structuredClone(doc0); d.lesson.parts.forEach((x, i) => { x.autrement ??= alt(i + 1); }); return d; };
const nv = (await sql`select count(*)::int n from course_versions where course_id = ${C.id}`)[0].n;
const bad = full(); bad.lesson.parts[0].autrement = [{ type: 'text', text: 'Réécrite.' }];
const r1 = await call('deposer_cours', { cours_id: C.id, document: bad });
ok(r1.isError && said(r1).includes('La machine refuse') && (await sql`select count(*)::int n from course_versions where course_id = ${C.id}`)[0].n === nv, 'dépôt qui réécrit une explication existante : refusé, aucune version créée');
ok(!(await call('deposer_cours', { cours_id: C.id, document: full() })).isError, 'dépôt des seules explications manquantes : accepté');
p = await pipe();
ok((await sql`select kind from pipeline_steps where pipeline_id = ${p.id} order by id`).map(s => s.kind).join() === 'autrement_demande,autrement_refus,autrement,controles', 'étapes : demande, refus, explications déposées, contrôle de la machine');
const m2 = said(await call('mission', { tache_id: Number(p.id) }));
ok(m2.includes('RELECTURE LIMITÉE AUX EXPLICATIONS') && m2.includes('partie 3'), 'mission du relecteur : limitée aux explications ajoutées');
await call('deposer_relecture', { tache_id: Number(p.id), ...review() });
ok(said(await call('mission', { tache_id: Number(p.id) })).includes('SECOND RELECTEUR'), 'second relecteur indépendant');
const r3 = await call('deposer_relecture', { tache_id: Number(p.id), ...review() });
ok(!r3.isError && /publié/.test(said(r3)), 'deux relectures vertes : publication');
const v1 = await pub();
ok(v1.version === v0.version + 1 && v1.document.lesson.parts.every(x => x.autrement?.length), `version ${v1.version} en ligne : une explication « autrement » pour chaque partie`);
await ad.goto(`${BASE}/contenu/tunnel?niveau=${L}&etape=en-ligne&cours=${C.id}`);
const fil = await ad.locator('[data-thread]').textContent();
ok(fil.includes('Explications « autrement » demandées') && fil.includes('Explications « autrement » déposées par Claude') && fil.includes('Publication'), 'le fil du cours montre le circuit court');
await ad.goto(`${BASE}/contenu/cours/${C.id}`);
ok(await ad.locator('[data-alt-admin]').count() === v1.document.lesson.parts.length, 'Lire le cours : chaque explication « autrement » est visible');

ok(errs.length === 0, `aucune erreur de page ni fenêtre du navigateur (${errs.join(' | ')})`);
await b.close(); await sql.end();
console.log('FIN : explique-moi autrement OK');
