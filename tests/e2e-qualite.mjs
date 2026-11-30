// Qualité des cours (décision du propriétaire du 30/11/2026, maquette validée) : feu vert d'abord (Programmes : pastilles,
// Retenir / Écarter) ; contrôles de la machine à chaque dépôt du circuit (un corrigé numérique faux bloque la publication) ;
// seconde relecture par l'IA du serveur (faux Mistral, FAKE_AI_PORT) : un désaccord bloque, sans IA le cours attend ;
// tout est vert → publié ; « Signaler une erreur » (élève, parent) ; écran Qualité (onglets, colonnes) et dossier de preuve.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs` ; serveur avec AI_MISTRAL_BASE_URL=http://127.0.0.1:<FAKE_AI_PORT> et JOBS_TICK_MS=1000.
// Usage : BASE=… DATABASE_URL=… FAKE_AI_PORT=… node tests/e2e-qualite.mjs
import fs from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fillAnswer } from './lib-answer.mjs';
import { startFakeReviewer, configureCrossReview, settle, crossCalls, crossRules } from './lib-croisee.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const until = async (fn, ms = 20_000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise(r => setTimeout(r, 250)); } };

// ── réglages : rédaction et relecture par le connecteur Claude ; seconde relecture par un faux Mistral
const fake = startFakeReviewer();
await configureCrossReview(sql);
const setTasks = async patch => { const [{ value: v }] = await sql`select value from app_settings where key = 'ia'`; v.tasks = { ...v.tasks, ...patch };
  for (const [k, x] of Object.entries(patch)) if (x === null) delete v.tasks[k];
  await sql`update app_settings set value = ${sql.json(v)} where key = 'ia'`; };
await setTasks({ cours: { provider: 'connecteur', model: 'claude.ai' }, relecture: { provider: 'connecteur', model: 'claude.ai' } });
// jeton du connecteur (même forme que src/lib/oauth.ts : haché en SHA-256)
const [admin] = await sql`select id from users where login = 'admin@test.local'`;
const token = randomBytes(24).toString('base64url');
await sql`insert into oauth_clients (client_id, client_name, redirect_uris) values ('syllig-test-qualite', 'Claude', ${['https://claude.ai/cb']}) on conflict do nothing`;
await sql`insert into oauth_tokens (token_hash, kind, client_id, user_id, expires_at) values (${createHash('sha256').update(token).digest('hex')}, 'access', 'syllig-test-qualite', ${admin.id}, now() + interval '1 hour')`;
let rid = 0;
const call = async (name, args) => (await (await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }) })).json()).result;

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale', settings = settings || '{"eval_requires_approval": false}'::jsonb where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const sample = JSON.parse(fs.readFileSync(new URL('../content/troisieme-generale/cours/TG034.json', import.meta.url), 'utf8'));
// deux cours de maths de 3e sans contenu, dans le même chapitre
const free = await sql`select c.id, c.title, ch.name as chapter from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
  where s.level_code = 'troisieme-generale' and s.name = 'Mathématiques' and c.removed_at is null and not exists (select 1 from course_versions v where v.course_id = c.id)
  and (select count(*) from courses o where o.chapter_id = c.chapter_id and o.removed_at is null and not exists (select 1 from course_versions w where w.course_id = o.id)) >= 2
  order by ch.position, c.position limit 2`;
const [X, Y] = free;
const approval = async id => (await sql`select approval from course_approval where id = ${id}`)[0].approval;

const b = await chromium.launch();
const errs = [];
const page = async (login, pw, mobile) => {
  const p = await (await b.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(`${p.url()} : ${e.message.slice(0, 80)}`); }); p.on('dialog', d => { errs.push('fenêtre native : ' + d.message()); d.dismiss(); });
  await p.route('**/api/activity', r => r.fulfill({ status: 200, body: '{"session":"00000000-0000-0000-0000-000000000000"}' }));
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', login); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p;
};
const ad = await page('admin@test.local', 'admin-test-1234');
// message affiché après une action (la page revient avec « fait » dans l'adresse)
const done = async (p, text) => p.waitForFunction(t => document.querySelector('[data-done]')?.textContent?.includes(t), text, { timeout: 15000 });

console.log('0. Feu vert du propriétaire');
ok(await approval(X.id) === 'a_decider' && await approval((await sql`select id from courses where code = 'TG034'`)[0].id) === 'retenu', 'état initial : sans contenu « à décider », publié « retenu »');
const c0 = await call('consigne_cours', { cours_id: X.id });
ok(c0.isError && /feu vert/.test(c0.content[0].text), 'MCP : pas de consigne pour un cours « à décider », raison claire');
ok((await call('deposer_cours', { cours_id: X.id, document: sample })).isError, 'MCP : dépôt refusé');
ok((await call('deposer_partie', { cours_id: X.id, partie: 'lecon', contenu: {} })).isError, 'MCP : dépôt en parties refusé');
await ad.goto(`${BASE}/contenu`);
await ad.locator('select[aria-label="Niveau"]').selectOption('troisieme-generale');
await ad.fill('input[placeholder^="Rechercher"]', X.title);
const xrow = ad.locator(`[data-cat-row][data-title="${X.title}"]`);
ok(await xrow.locator('[data-approval="a_decider"]').count() === 1 && await xrow.locator('button:has-text("Commander")').count() === 0, 'catalogue : pastille « à décider » à la place de « Commander »');
await xrow.locator('input[data-bulk="bulk-catalogue"]').check();
await ad.click('button:has-text("Commander à Claude (1)")'); await ad.click('[data-dialog-ok]');
await ad.waitForSelector('[data-refus]');
ok((await ad.locator('[data-refus]').innerText()).includes('feu vert') && !(await sql`select 1 from course_pipelines where course_id = ${X.id}`).length, 'commande groupée refusée, avec un message clair ; rien dans le circuit');
// Programmes : la matière est retenue (ce qui y est « à décider » suit), un cours est écarté à part
await ad.goto(`${BASE}/contenu/programmes?niveau=troisieme-generale`);
const subj = ad.locator('[data-subject="Mathématiques"]');
ok((await subj.locator('summary [data-approval]').first().getAttribute('data-approval')) === 'a_decider', 'Programmes : pastille courte sur la matière');
await subj.locator(':scope > span:last-child [aria-label="Autres actions"]').click();
await subj.locator(':scope > span:last-child [role=menu] button:has-text("Retenir")').click();
await done(ad, 'retenue');
ok(await approval(X.id) === 'retenu' && await approval(Y.id) === 'retenu', 'matière retenue : ses cours « à décider » sont retenus');
await subj.locator('[data-subject-details] > summary').click();
const chap = subj.locator(`[data-chapter="${X.chapter}"]`);
await chap.locator('[data-chapter-details] > summary').click();
const yLine = chap.locator(`[data-course="${Y.title}"]`);
ok(await yLine.locator('[data-approval="retenu"]').count() === 1, 'le cours affiche « retenu » (hérité, détail en infobulle)');
await yLine.locator('[aria-label="Autres actions"]').click();
await yLine.locator('[role=menu] button:has-text("Écarter")').click(); await ad.click('[data-dialog-ok]');
await done(ad, '1 cours écarté');
ok(await approval(Y.id) === 'ecarte' && await approval(X.id) === 'retenu', 'un cours écarté à part, ses voisins restent retenus');
ok((await call('consigne_cours', { cours_id: Y.id })).isError && !(await call('consigne_cours', { cours_id: X.id })).isError, 'MCP : consigne pour le cours retenu, refus pour le cours écarté');
// un cours publié écarté disparaît pour l'élève
const [hid] = await sql`select c.id, c.title from courses c where code = 'TG035'`;
const el = await page('lea', 'lea-test-1234', true);
ok((await el.goto(`${BASE}/eleve/cours/${hid.id}`)).status() === 200, 'avant : l’élève voit le cours publié');
await sql`update courses set approval = 'retenu' where id = ${hid.id}`;
await ad.goto(`${BASE}/contenu/programmes?niveau=troisieme-generale`);
await subj.locator('[data-subject-details] > summary').click();
const hidChap = subj.locator(`[data-course="${hid.title}"]`).locator('xpath=ancestor::*[@data-chapter][1]');
await hidChap.locator('[data-chapter-details] > summary').click();
await hidChap.locator('input[data-bulk^="bulk-co-"]').first().waitFor({ state: 'attached' });
await subj.locator(`[data-course="${hid.title}"] input[type=checkbox]`).check();
await subj.locator('button:has-text("Écarter (1)")').click(); await ad.click('[data-dialog-ok]');
await until(async () => await approval(hid.id) === 'ecarte');
ok(await approval(hid.id) === 'ecarte' && (await el.goto(`${BASE}/eleve/cours/${hid.id}`)).status() === 404, 'écarté par la barre groupée : l’élève ne le voit plus');

console.log('1–4. Contrôles de la machine et deux relectures, à chaque dépôt');
await ad.goto(`${BASE}/contenu`);
await ad.locator('select[aria-label="Niveau"]').selectOption('troisieme-generale');
await ad.fill('input[placeholder^="Rechercher"]', X.title);
await xrow.locator('button:has-text("Commander")').click();
await ad.waitForSelector(`[data-cat-row][data-title="${X.title}"] [data-ai-running]`);
const T = Number((await sql`select id from course_pipelines where course_id = ${X.id} and status = 'redaction'`)[0].id);
ok(T > 0, 'cours retenu : commandé, il entre dans le circuit');
await call('mission', { tache_id: T });
const wrong = JSON.parse(JSON.stringify(sample));
const wq = wrong.exercises.items.find(q => q.type === 'numeric' && /^Calcule/.test(q.prompt));
const right = wq.answer; wq.answer = right + 1;
await call('deposer_cours', { cours_id: X.id, document: wrong });
const [k1] = await sql`select ok, detail from course_checks where course_id = ${X.id} and kind = 'calculs' order by at desc limit 1`;
ok(k1.ok === false && k1.detail.failures.some(f => f.ou === `Exercices · ${wq.id}`), `calculs refaits : le corrigé faux de ${wq.id} est relevé (${k1.detail.failures[0].constat.slice(-60)})`);
const clean = { verdict: 'publiable', synthese: 'Rien à redire.', problemes: [], points_forts: ['clair'] };
await call('deposer_relecture', { tache_id: T, ...clean });
ok(await settle(sql, T) === 'correction' && !(await sql`select 1 from course_versions where course_id = ${X.id} and status = 'published'`).length, 'relecteur Claude d’accord, mais calcul faux : pas de publication, correction');
const m = (await call('mission', { tache_id: T })).content[0].text;
ok(m.includes('[Calculs (machine) · bloquant]') && m.includes(wq.id), 'mission du correcteur : le calcul faux, avec sa source');
// version juste, mais la seconde relecture n'est pas d'accord
crossRules.problems = () => [{ gravite: 'bloquant', ou: 'Partie 1', constat: 'Règle des signes mal énoncée (test)', correction: 'Moins par moins donne plus.' }];
await call('deposer_cours', { cours_id: X.id, document: sample });
await call('deposer_relecture', { tache_id: T, ...clean });
ok(await settle(sql, T) === 'correction', 'seconde relecture en désaccord : pas de publication');
const m2 = (await call('mission', { tache_id: T })).content[0].text;
ok(m2.includes('[Seconde relecture · bloquant]') && m2.includes('Règle des signes mal énoncée'), 'mission du correcteur : le problème de la seconde relecture, avec sa source');
ok(!crossCalls.some(c => c.user.includes('Rien à redire')), 'la seconde relecture ne voit jamais la première');
// tout est vert : publié
crossRules.problems = () => [];
const fixed = JSON.parse(JSON.stringify(sample)); fixed.lesson.essential = (fixed.lesson.essential ?? '') + ' ';
fixed.exercises.instructions = (fixed.exercises.instructions ?? '') + ' Relis chaque réponse.';
await call('deposer_cours', { cours_id: X.id, document: fixed });
await call('deposer_relecture', { tache_id: T, ...clean });
ok(await settle(sql, T) === 'publie' && (await sql`select 1 from course_versions where course_id = ${X.id} and status = 'published'`).length === 1, 'deux relectures sans problème et contrôles verts : publié tout seul');
await ad.goto(`${BASE}/contenu/claude/circuit/${T}`);
ok(await ad.locator('[data-step="controles"]').count() === 3 && await ad.locator('[data-step="relecture_croisee"]').count() === 3, 'circuit : contrôles et seconde relecture affichés comme étapes, à chaque tour');
// sans IA pour la seconde relecture : le cours attend, il n'est pas publié
const [{ id: Z }] = await sql`select id from courses where code = 'TG001'`;
await setTasks({ relecture_croisee: null });
await ad.goto(`${BASE}/contenu/qualite/${Z}`);
await ad.click('button:has-text("Faire corriger (circuit)")'); await ad.click('[data-dialog-ok]');
await done(ad, 'dans le circuit');
const TZ = Number((await sql`select id from course_pipelines where course_id = ${Z} order by id desc limit 1`)[0].id);
await until(async () => (await sql`select 1 from course_checks where course_id = ${Z} and kind = 'relecture_croisee'`).length);
await call('deposer_relecture', { tache_id: TZ, ...clean });
await new Promise(r => setTimeout(r, 1500));
const [pz] = await sql`select status, error from course_pipelines where id = ${TZ}`;
ok(pz.status === 'verification' && /non faite/.test(pz.error), `aucune IA pour la seconde relecture : « ${pz.error.slice(0, 70)}… », rien n’est publié`);
await setTasks({ relecture_croisee: { provider: 'mistral', model: 'mistral-large-latest' } });
await ad.goto(`${BASE}/contenu/qualite`);
ok(await settle(sql, TZ) === 'publie', 'une IA choisie : la seconde relecture repart seule, puis le circuit aboutit');

console.log('6. Signaler une erreur (élève, parent)');
const [tg] = await sql`select c.id, v.document as doc from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG034'`;
await sql`insert into course_progress (student_id, course_id, lesson_done_at) values (${st.id}, ${tg.id}, now()) on conflict do nothing`;
await el.goto(`${BASE}/eleve/cours/${tg.id}/exercices`);
const q0 = tg.doc.exercises.items.find(q => q.type === 'numeric');
const tabs = [...new Set(tg.doc.exercises.items.map(q => q.stars ?? 0))].sort();
await el.locator('[role=tab]').nth(tabs.indexOf(q0.stars ?? 0)).click();
await fillAnswer(el, q0.id, '1');
await el.waitForTimeout(900);
await el.click('button:has-text("Valider mes réponses et voir les corrigés")');
await el.click('button:has-text("Oui, voir les corrigés")');
const sec = el.locator(`#q-${q0.id}`);
await sec.locator('[data-report-open]').click();
await sec.locator('[data-reason="corrige_faux"]').click();
await sec.locator('textarea').fill('Je crois que le signe est faux, Zoé Durandal');
await sec.locator('[data-report-send]').click();
await sec.locator('[data-report-done]').waitFor();
const [rep] = await sql`select * from course_reports where course_id = ${tg.id} and role = 'student'`;
ok(rep && rep.place === 'exercices' && rep.question_id === q0.id && rep.reason === 'corrige_faux' && rep.version_id, 'élève : signalement enregistré (cours, version, question, raison)');
const [sub] = await sql`select id from exercise_submissions where student_id = ${st.id} and course_id = ${tg.id} order by created_at desc limit 1`;
const pa = await page('parent@test.local', 'parent-test-1234');
await pa.goto(`${BASE}/parent/revoir/exercices/${sub.id}?tout=1`);
const art = pa.locator('[data-review-q]').first();
await art.locator('[data-report-open]').click();
await art.locator('[data-reason="enonce_ambigu"]').click();
await art.locator('[data-report-send]').click();
await art.locator('[data-report-done]').waitFor();
ok((await sql`select 1 from course_reports where course_id = ${tg.id} and role = 'parent' and reason = 'enonce_ambigu'`).length === 1, 'parent (« Revoir ensemble ») : signalement enregistré');
ok((await fetch(`${BASE}/api/signalement`, { method: 'POST', body: '{}' })).status === 401, 'sans connexion : refusé');

console.log('Écran Qualité et dossier de preuve');
await ad.goto(`${BASE}/contenu/qualite?onglet=signale`);
const srow = ad.locator(`[data-quality-row="${tg.id}"]`);
ok(await srow.count() === 1 && (await srow.locator('[data-quality-status]').innerText()) === 'Signalé' && (await srow.locator('[data-col="use"] span').innerText()).includes('2'), 'onglet « Signalés » : le cours, sa colonne Usage');
ok(await ad.locator('[data-tab="examiner"]').count() === 1 && await ad.locator('[data-tab="cautionne"]').count() === 1 && await ad.locator('[data-tab="retire"]').count() === 1, 'quatre onglets');
await ad.goto(`${BASE}/contenu/qualite?onglet=cautionne`);
const crow = ad.locator(`[data-quality-row="${X.id}"]`);
ok(await crow.count() === 1 && (await crow.locator('[data-col="calc"] span').innerText()) === '✓' && (await crow.locator('[data-col="rel"] span').innerText()) === '2/2', 'onglet « Cautionnés » : le cours publié par le circuit, Calc. ✓, Relec. 2/2');
await ad.goto(`${BASE}/contenu/qualite?onglet=examiner&q=${encodeURIComponent('TG002')}`);
ok(await ad.locator('[data-quality-row]').count() === 1, 'recherche');
// Refaire les contrôles (barre groupée)
const [{ id: c2id }] = await sql`select id from courses where code = 'TG002'`;
await ad.locator(`[data-quality-row="${c2id}"] input[data-bulk="bulk-qualite"]`).check();
await ad.click('button:has-text("Refaire les contrôles (1)")');
await done(ad, 'Contrôles refaits');
ok((await sql`select count(*)::int as n from course_checks where course_id = ${c2id} and kind in ('calculs', 'coherence')`)[0].n === 2, 'Refaire les contrôles : preuves enregistrées');
// dossier du cours signalé : Faire corriger → les relecteurs reçoivent les signalements, sans texte libre ni nom
await ad.goto(`${BASE}/contenu/qualite/${tg.id}?onglet=usage`);
ok(await ad.locator('[data-report="ouvert"]').count() === 2, 'dossier › Usage : les deux signalements, une ligne chacun');
await ad.click('button:has-text("Faire corriger (circuit)")'); await ad.click('[data-dialog-ok]');
await done(ad, 'dans le circuit');
const TG = Number((await sql`select id from course_pipelines where course_id = ${tg.id} order by id desc limit 1`)[0].id);
const mr = (await call('mission', { tache_id: TG })).content[0].text;
ok(mr.includes('Signalements depuis la publication') && mr.includes(q0.id) && mr.includes('corrigé faux') && !mr.includes('Durandal') && !mr.includes('signe est faux'), 'mission du relecteur : la question et la raison, jamais le texte ni le nom');
await until(async () => crossCalls.some(c => c.user.includes('Signalements depuis la publication')));
ok(crossCalls.some(c => c.user.includes('Signalements depuis la publication')) && !crossCalls.some(c => c.user.includes('Durandal') || c.user.includes('signe est faux')), 'seconde relecture : idem, sans données personnelles');
await call('deposer_relecture', { tache_id: TG, ...clean });
ok(await settle(sql, TG) === 'publie' && !(await sql`select 1 from course_reports where course_id = ${tg.id} and status = 'ouvert'`).length, 'relu sans problème : signalements traités');
await ad.goto(`${BASE}/contenu/qualite/${X.id}?onglet=calculs`);
ok(await ad.locator('[data-calc-proof]').count() > 0 || (await ad.locator('[data-calculs]').innerText()).includes('calculs refaits'), 'dossier › Calculs : les calculs refaits par la machine');
await ad.goto(`${BASE}/contenu/qualite/${X.id}?onglet=relectures`);
ok(await ad.locator('[data-review-col]').count() === 2, 'dossier › Relectures : les deux rapports côte à côte');
await ad.goto(`${BASE}/contenu/qualite/${X.id}?onglet=historique`);
ok(await ad.locator('[data-version]').count() === 3 && await ad.locator('[data-check="calculs"]').count() >= 3, 'dossier › Historique : chaque version et ses contrôles datés');
await ad.goto(`${BASE}/contenu/qualite/${X.id}?onglet=programme`);
ok(await ad.locator('[data-programme]').count() === 1 && (await ad.locator('[data-attendu], [data-programme] .pill-xs').count()) >= 1, 'dossier › Programme officiel : rattachement affiché');
// Retirer, avec une raison
await ad.goto(`${BASE}/contenu/qualite/${X.id}`);
await ad.click('[data-retire] button:has-text("Retirer")');
await ad.click('[data-menu-open="Retirer le cours"]');
await ad.fill('input[name=reason]', 'Hors programme (test)');
await ad.locator('[data-menu-panel] button[type=submit]:has-text("Retirer")').click();
await done(ad, 'retiré');
const [xr] = await sql`select approval, approval_note from courses where id = ${X.id}`;
ok(xr.approval === 'ecarte' && xr.approval_note === 'Hors programme (test)', 'Retirer : écarté, raison gardée');
await ad.goto(`${BASE}/contenu/qualite?onglet=retire`);
ok(await ad.locator(`[data-quality-row="${X.id}"]`).count() === 1, 'onglet « Retirés »');
console.log('5. Programme officiel : rattachement et couverture');
for (const t of ['examiner', 'cautionne', 'signale']) { await ad.goto(`${BASE}/contenu/qualite?onglet=${t}&q=TG034`); if (await ad.locator('[data-quality-row]').count()) break; }
const progCell = ad.locator('[data-quality-row] [data-col="prog"] [data-l]').first();
ok((await progCell.textContent())?.trim() === '✓', 'colonne Prog. : TG034 rattaché au programme');
const [tg34] = await sql`select id from courses where code = 'TG034'`;
await ad.goto(`${BASE}/contenu/qualite/${tg34.id}?onglet=programme`);
ok(await ad.locator('[data-attendu]').count() >= 1, 'dossier : attendus officiels listés avec leur id');
await ad.goto(`${BASE}/contenu/qualite`);
await ad.click('[data-couverture-link]');
await ad.waitForSelector('[data-couverture]');
await ad.goto(`${BASE}/contenu/qualite/couverture?niveau=troisieme-generale&matiere=Math%C3%A9matiques`);
const rows = await ad.locator('[data-cov-row]').count();
const sum = (await Promise.all(['cautionne', 'controle', 'a_rediger', 'a_couvrir'].map(async k => Number(((await ad.locator(`[data-count="${k}"]`).textContent()) ?? '').replace(/\D/g, ''))))).reduce((a, b) => a + b, 0);
ok(rows > 30 && sum === rows, `couverture 3e maths : ${rows} attendus, comptes cohérents`);
const [tg45] = await sql`select id from courses where code = 'TG045'`;
ok(await ad.locator(`[data-cov-hors-row="${tg45.id}"]`).count() === 1, 'TG045 listé hors programme');
ok(await ad.locator('[data-cov-row][data-state="controle"], [data-cov-row][data-state="cautionne"]').count() >= 1, 'au moins un attendu couvert par un cours rédigé');
const [mcp] = await sql`select id from courses where code = 'TG001'`;
const cons = await call('consigne_cours', { cours_id: mcp.id });
ok(JSON.stringify(cons).includes('3-FR-LANG-04'), 'consigne : attendus officiels à traiter (ids)');
// téléphone : rien ne dépasse
const ph = await page('admin@test.local', 'admin-test-1234', true);
for (const u of ['/contenu/qualite', '/contenu/qualite/couverture?niveau=troisieme-generale', `/contenu/qualite/${tg.id}?onglet=relectures`, '/contenu/programmes?niveau=troisieme-generale']) {
  await ph.goto(BASE + u);
  const w = await ph.evaluate(() => document.documentElement.scrollWidth);
  ok(w <= 390, `téléphone : ${u} tient dans 390 px (${w})`);
}
ok(errs.length === 0, `aucune erreur JS ni fenêtre native (${errs.join(' | ')})`);
await b.close(); await sql.end(); fake.close();
console.log('\nQualité des cours : OK');
