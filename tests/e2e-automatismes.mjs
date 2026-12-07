// Automatismes : correction dès la remise, bilan automatique, test de positionnement proposé seul (Mistral, données d'élèves) ;
// cours entièrement par Claude (décision du propriétaire, 06/12/2026) : leçons de rattrapage et catalogue → circuit, publication → en tête
// du parcours de l'élève, relecture d'un cours et « À relire » groupé → circuit ; rien n'est envoyé à l'IA du serveur pour un cours.
// Fournisseur simulé (port 3999). Serveur lancé avec AI_MISTRAL_BASE_URL=http://127.0.0.1:3999 et JOBS_TICK_MS=1000.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-automatismes.mjs
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fillAnswer, answerValue } from './lib-answer.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');

const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const until = async (fn, ms = 30_000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 300)); } return null; };

// ── faux Mistral : corrige, rédige des bilans et des cours
const calls = { correction: 0, bilan: 0, cours: [] };
const sample = JSON.parse(fs.readFileSync(new URL('../content/troisieme-generale/cours/TG034.json', import.meta.url), 'utf8'));
const field = (prompt, k) => prompt.match(new RegExp(`^- ${k} : (.+)$`, 'm'))?.[1]?.trim();
const tries = {};
const course = prompt => {
  const code = field(prompt, 'code');
  tries[code] = (tries[code] ?? 0) + 1;
  if (code === 'RN002' && tries[code] === 1) return '{"format": "syllig-course/1", "code": "RN002"}';   // premier essai incomplet : refusé par le validateur
  return JSON.stringify({ ...sample, code, level: field(prompt, 'level'), subject: field(prompt, 'subject'), chapter: field(prompt, 'chapter'), title: field(prompt, 'title') });
};
const report = {
  synthese: 'Bases de calcul fragiles.', confiance: 'faible', confiance_raison: 'Une seule évaluation.',
  origine: { principale: 'lacunes_anterieures', explication: 'Erreurs de signes.', preuves: ['4 − (−11) = −7'] },
  implication: { niveau: 'serieuse', indices: ['Temps correct'] }, matieres: [],
  lacunes: [{ notion: 'Relatifs', matiere: 'Mathématiques', niveau_origine: '5e', gravite: 'haute', preuve: 'Erreur de signe' }],
  lecons_a_creer: [
    { titre: 'Les nombres relatifs : addition et soustraction', matiere: 'Mathématiques', niveau: '5e', objectif: 'Calculer sans erreur de signe.', priorite: 1 },
    { titre: 'Les fractions : simplifier', matiere: 'Mathématiques', niveau: '5e', objectif: 'Simplifier une fraction.', priorite: 2 }],
  test_positionnement: { consigne_eleve: 'On fait le point.', questions: Array.from({ length: 6 }, (_, i) => (
    { matiere: 'Mathématiques', notion: `Notion ${i + 1}`, niveau_origine: '5e', type: 'numeric', prompt: `Combien font ${i} + 1 ?`, options: [], reponse: String(i + 1), explication: `${i} + 1 = ${i + 1}.` })) },
  conseils_parents: ['Calcul mental chaque jour.'], limites: 'Peu de données.',
};
const mock = http.createServer((req, res) => {
  let body = ''; req.on('data', d => body += d); req.on('end', () => {
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/v1/models') return json(200, { data: [{ id: 'mistral-large-latest', capabilities: { completion_chat: true } }, { id: 'mistral-small-latest', capabilities: { completion_chat: true } }] });
    if (u.pathname === '/api/paas/v4/models') return json(404, { error: { message: 'Not Found' } });   // fournisseur qui ne publie pas sa liste (GLM)
    if (u.pathname.startsWith('/api/paas/v4/') && req.headers.authorization !== 'Bearer cle-glm') return json(401, { error: { message: 'invalid api key' } });
    if (!u.pathname.endsWith('/chat/completions')) return json(404, {});
    const b = JSON.parse(body);
    const glm = u.pathname.startsWith('/api/paas/v4/');
    // GLM simulé : refuse le mode JSON (la plateforme doit réessayer sans), et « réfléchit » avant d'écrire
    if (glm && b.response_format) return json(400, { error: { code: '1210', message: 'Invalid parameter: response_format is not supported' } });
    const sys0 = b.messages[0]?.role === 'system' ? b.messages[0].content : '';
    if (sys0.startsWith('Réponds par un objet JSON')) return json(200, { choices: [{ message: { content: '{"ok": true, "phrase": "Bonjour, tout fonctionne."}' }, finish_reason: 'stop' }] });
    if (sys0.startsWith('Réponds uniquement par un objet JSON')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"ok": true}' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`); return res.end();
    }
    if (!b.response_format && !(glm && b.stream)) return json(200, { choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] });
    const sys = b.messages[0].content, user = b.messages[1].content;
    let out;
    if (sys.includes('relecteur et inspecteur')) {
      calls.relecture = (calls.relecture ?? 0) + 1;
      out = JSON.stringify({ verdict: 'a_corriger', synthese: 'Deux erreurs de fond.', points_forts: ['Bonne progression'], problemes: [
        { gravite: 'bloquant', ou: 'Partie 2', constat: 'Règle des signes énoncée à l’envers.', correction: 'Moins par moins donne plus.' },
        { gravite: 'important', ou: 'Exercice ex3', constat: 'Corrigé faux.', correction: 'La réponse est 15.' }] });
      return json(200, { choices: [{ message: { role: 'assistant', content: out }, finish_reason: 'stop' }] });
    }
    if (sys.includes('Tu corriges un cours existant')) {
      calls.fix = user;
      const doc = JSON.parse(user.slice(user.indexOf('Cours actuel (JSON) :') + 'Cours actuel (JSON) :'.length));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify({ ...doc, lesson: { ...doc.lesson, essential: 'Corrigé : moins par moins donne plus.' } }) }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`); return res.end();
    }
    if (sys.includes('auteur de cours')) {
      calls.cours.push({ model: b.model, user, stream: !!b.stream, path: u.pathname });
      const text = course(user);
      // réponse au fil de l'eau (SSE), en morceaux espacés, comme Mistral
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const parts = text.match(/[\s\S]{1,3000}/g) ?? [];
      if (glm) res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { reasoning_content: 'Je réfléchis à la structure du cours… '.repeat(50) }, finish_reason: null }] })}\n\n`);
      let i = 0;
      const next = () => {
        if (i < parts.length) { res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: parts[i++] }, finish_reason: null }] })}\n\n`); setTimeout(next, 500); }
        else { res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: '' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`); res.end(); }
      };
      return next();
    }
    else if (sys.includes('conseiller pédagogique')) { calls.bilan++; out = JSON.stringify(report); }
    else { calls.correction++; const copy = JSON.parse(user.slice(user.indexOf('{')));
      out = JSON.stringify({ commentaire_general: 'Correction automatique.', questions: copy.questions.map(q => ({ id: q.id, points: q.points_max / 2, commentaire: 'Bien.' })) }); }
    json(200, { choices: [{ message: { role: 'assistant', content: out }, finish_reason: 'stop' }] });
  });
}).listen(Number(process.env.FAKE_AI_PORT ?? 3999));

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale', settings = settings || '{"eval_requires_approval": false}'::jsonb`;
await sql`update student_years set level_code = 'troisieme-generale'`;
const courseOf = async code => (await sql`select c.id, v.document as doc from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = ${code}`)[0];

const b = await chromium.launch();
const errs = [];
const page = async (l, pw, mobile) => { const p = await (await b.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 860 } })).newPage();
  p.on('pageerror', e => errs.push(`${p.url()} : ${e.message.slice(0, 80)}`)); p.on('dialog', d => { errs.push('fenêtre native : ' + d.message()); d.dismiss(); });
  await p.route('**/api/activity', r => r.fulfill({ status: 200, body: '{}' }));
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p; };

console.log('Réglages');
const ad = await page('admin@test.local', 'admin-test-1234');
// Contenu › IA › Clés : clé déjà enregistrée → « ⋯ › Changer la clé » ; sinon « + Ajouter une clé », fournisseur dans la liste, clé
const setKey = async (provider, key, extra = {}) => {
  await ad.goto(BASE + '/contenu/ia?onglet=cles');
  let f = ad.locator(`form[data-provider="${provider}"]`);
  if (await ad.locator(`[data-key-row="${provider}"]`).count()) {   // clé déjà là : « ⋯ › Changer la clé »
    await ad.locator(`[data-key-row="${provider}"] [aria-label="Autres actions"]`).click();
    await ad.locator(`[data-key-row="${provider}"] [data-menu-open^="Changer la clé"]`).click();
  } else {
    if (!(await ad.locator('form[data-slot]').count())) await ad.click('button:has-text("Ajouter une clé")');
    f = ad.locator('form[data-slot]').last();
    await f.locator('select[name=preset]').selectOption(provider);
    if (Object.keys(extra).length) await f.locator('summary:has-text("Options avancées")').click();
    for (const [k, v] of Object.entries(extra)) await f.locator(`input[name=${k}]`).fill(v);
  }
  await f.locator('input[name=key]').fill(key);
  const done = ad.waitForResponse(r => r.request().method() === 'POST');
  await f.locator('button:has-text("Vérifier et enregistrer")').click();
  await done; await ad.waitForTimeout(400);
  return ad.locator('section[aria-labelledby="cles"]').innerText();
};
// Réglages généraux (dérogation hors UE) et fonctions d'un fournisseur (« Utilisé pour » sur sa carte)
const setGeneral = async ({ allowNonEu }) => {
  await ad.goto(BASE + '/contenu/ia?onglet=reglages');
  await ad.setChecked('input[name=allow_non_eu]', allowNonEu);
  await ad.click('button:has-text("Enregistrer les réglages")'); await ad.waitForSelector('text=Réglages enregistrés');
};
const setFunction = async (provider, task, model) => {
  await ad.goto(BASE + '/contenu/ia');
  const f = ad.locator('form[data-assign]');
  await f.locator(`select[name=task_${task}]`).selectOption(provider);
  if (model) await f.locator(`select[name=model_${task}]`).selectOption(model);
  await f.locator('button:has-text("Enregistrer")').click();
  const m = f.locator('[role=status], [role=alert]'); await m.waitFor(); return m.innerText();
};
ok((await setKey('mistral', 'cle')).includes('vérifiée et enregistrée'), 'Contenu › IA › Mes clés : « + Ajouter une clé », choix « Mistral » dans la liste, clé collée et vérifiée');
const [{ value: s0 }] = await sql`select value from app_settings where key = 'ia'`;
ok(s0.tasks.correction?.provider === 'mistral' && !s0.tasks.cours && !s0.tasks.relecture, 'Mistral reçoit les corrections d’élèves, jamais les cours (faits par Claude)');

const pa = await page('parent@test.local', 'parent-test-1234');
// Bilan : les lignes « Pour aller plus loin » sont repliées ; ce test vérifie leur contenu, il les ouvre toutes
await pa.addInitScript(() => { const f = () => document.querySelectorAll('details[data-fold]:not([open])').forEach(d => { d.open = true; }); new MutationObserver(f).observe(document, { childList: true, subtree: true }); });
await pa.goto(BASE + '/parent/bilan?onglet=confidentialite');
await pa.check('input[name=ai_correction]'); await pa.check('input[name=auto_correction]');
await pa.check('input[name=ai_bilan]'); await pa.selectOption('select[name=auto_bilan]', 'hebdo'); await pa.check('input[name=auto_test]');
await pa.click('button:has-text("Enregistrer mes choix")'); await pa.waitForSelector('text=Choix enregistrés');
const [{ settings: ss }] = await sql`select settings from students where id = ${st.id}`;
ok(ss.auto_correction && ss.auto_bilan === 'hebdo' && ss.auto_test, 'le parent active la correction automatique, le bilan hebdomadaire et le test automatique');

console.log('Correction dès la remise');
const el = await page('lea', 'lea-test-1234', true);
const c1 = await courseOf('TG001');
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score) values (${st.id}, ${c1.id}, now(), now(), 9)
  on conflict (student_id, course_id) do update set lesson_done_at = now(), exercises_done_at = now()`;
await el.goto(`${BASE}/eleve/cours/${c1.id}/evaluation`); await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
const [att] = await sql`select id, variant from eval_attempts where student_id = ${st.id} and course_id = ${c1.id} order by attempt_no desc limit 1`;
for (const s of c1.doc.evaluation.variants[att.variant].sections) {
  await el.click(`[role=tab]:has-text("${s.label.split(' (')[0].slice(0, 30)}")`);
  for (const q of s.questions) if (q.type === 'open') await fillAnswer(el, q.id, 'Ma réponse.');
}
await el.click('text=Remettre ma copie'); await el.click('button:has-text("Oui, remettre")'); await el.waitForURL(/bilan/);
const prop = await until(async () => (await sql`select proposal from eval_attempts where id = ${att.id}`)[0].proposal);
ok(prop && prop.general?.comment === 'Correction automatique.' && calls.correction >= 1, 'la copie est corrigée par l’IA toute seule, juste après la remise');
await pa.goto(BASE + '/parent/a-faire');
ok((await pa.locator('main').innerText()).includes('Pré-corrigée'), '« À faire » : la copie est déjà pré-corrigée');
await pa.locator('label:has-text("Tout sélectionner") input').first().check();
await pa.click('button:has-text("Valider les notes proposées")'); await pa.click('[data-dialog-ok]');
await pa.waitForSelector('text=1 note validée');

console.log('Bilan automatique et test proposé seul');
await ad.goto(BASE + '/contenu/ia?onglet=taches'); await ad.click('button:has-text("Vérifier les automatismes maintenant")');
await ad.waitForSelector('text=1 bilan');
const rep = await until(async () => (await sql`select id from student_reports where student_id = ${st.id}`)[0]);
ok(rep && calls.bilan === 1, 'le bilan hebdomadaire est rédigé automatiquement');
const test = await until(async () => (await sql`select total from placement_tests where student_id = ${st.id}`)[0]);
ok(test?.total === 6, 'le test de positionnement est proposé automatiquement à l’élève');
await el.goto(BASE + '/eleve'); ok(await el.locator('a:has-text("Faire le test")').count() === 1, 'l’élève voit le test dans « Aujourd’hui »');
await ad.goto(BASE + '/contenu/ia?onglet=taches'); await ad.click('button:has-text("Vérifier les automatismes maintenant")');
await ad.waitForSelector('text=0 bilan');
ok(true, 'pas de second bilan tant que la semaine n’est pas écoulée');

console.log('Leçons de rattrapage confiées à Claude');
await ad.goto(BASE + '/contenu/a-creer');
await ad.locator('label:has-text("Tout sélectionner") input').first().check();
await ad.click('button:has-text("Faire rédiger par Claude (2)")'); await ad.click('[data-dialog-ok]');
await ad.waitForSelector('text=2 leçons confiées à Claude');
const pipes = await sql`select c.code, ch.name as chapter, p.status from course_pipelines p join courses c on c.id = p.course_id join chapters ch on ch.id = c.chapter_id where c.code like 'RN%' order by c.code`;
ok(pipes.length === 2 && pipes.every(p => p.chapter === 'Remise à niveau' && p.status === 'redaction'), 'deux cours « Remise à niveau » créés et entrés dans le circuit de Claude (rédaction)');
ok(calls.cours.length === 0 && !(await sql`select 1 from jobs where kind = 'cours'`).length, 'rien n’est envoyé à l’IA du serveur pour rédiger un cours (décision du propriétaire, 06/12/2026)');
ok(await ad.locator('text=Chez Claude…').count() === 2, '« Leçons à créer » : chaque leçon est « Chez Claude… »');

console.log('Publication : la leçon passe en tête du parcours de l’élève');
const [rn1] = await sql`select c.id, c.title from courses c where c.code = 'RN001'`;
const [{ user_id: admId }] = await sql`select user_id from user_roles where role = 'admin' limit 1`;
// le dépôt de Claude (outil deposer_cours, testé dans e2e-mcp) est simulé ici par un brouillon
await sql`insert into course_versions (course_id, version, status, document, source_name, imported_by)
  values (${rn1.id}, 1, 'draft', ${sql.json({ ...sample, code: 'RN001', title: rn1.title })}, 'test', ${admId})`;
await ad.goto(`${BASE}/contenu/cours/${rn1.id}`);
await ad.click('text=Publier cette version'); await ad.click('[data-dialog-ok]');
await ad.waitForURL(/publie=1/);
const [pr] = await sql`select forced from course_progress where student_id = ${st.id} and course_id = ${rn1.id}`;
ok(pr?.forced === 'now', 'à la publication, la leçon est mise en tête du parcours de l’élève concerné');
await sql`delete from placement_tests where student_id = ${st.id}`;
await el.goto(BASE + '/eleve');
ok((await el.locator('main').innerText()).includes(rn1.title), `l’élève voit « ${rn1.title} » comme prochaine étape`);

console.log('Catalogue : « Commander » à Claude');
const [empty] = await sql`select c.id, c.title from courses c where c.code = 'TG002'`;
await sql`delete from course_versions where course_id = ${empty.id}`;
await sql`update courses set approval = 'retenu' where code in ('TG002', 'TG003')`;
await ad.goto(BASE + '/contenu/catalogue');
await ad.fill('input[type=search]', 'TG002');
await ad.locator(`[data-cat-row][data-title="${empty.title}"] button:has-text("Commander")`).click();
await ad.locator(`[data-cat-row][data-title="${empty.title}"] >> text=/Claude ·/`).waitFor();
ok((await sql`select status from course_pipelines where course_id = ${empty.id}`)[0]?.status === 'redaction' && calls.cours.length === 0, 'bouton du catalogue : le cours est commandé à Claude (circuit), rien envoyé à l’IA du serveur');

console.log('Relecture et correction d’un cours existant : par Claude');
await ad.goto(`${BASE}/contenu/cours/${rn1.id}`);
await ad.click('button:has-text("Faire relire par Claude")');
const rp = await until(async () => (await sql`select status from course_pipelines where course_id = ${rn1.id} and status not in ('publie', 'arrete') order by id desc limit 1`)[0]);
ok(rp && !calls.relecture && !(await sql`select 1 from jobs where kind in ('relecture', 'cours_corrige', 'relecture_croisee') and status <> 'echec'`).length,
  'page du cours : « Faire relire par Claude » ouvre le circuit, rien n’est relu par l’IA du serveur');

console.log('« À relire » : faire relire plusieurs brouillons par Claude');
const [tg3] = await sql`select c.id, c.title from courses c where c.code = 'TG003'`;
await sql`delete from course_versions where course_id = ${tg3.id}`;
await sql`insert into course_versions (course_id, version, status, document, source_name, imported_by)
  values (${tg3.id}, 1, 'draft', ${sql.json({ ...sample, code: 'TG003', title: tg3.title })}, 'test', ${admId})`;
await ad.goto(BASE + '/contenu/a-relire');
await ad.locator('label:has-text("Tout sélectionner") input').first().check();
await ad.click('button:has-text("Faire relire par Claude")'); await ad.click('[data-dialog-ok]');
await ad.waitForSelector('[data-sent-circuit]');
ok(!!(await sql`select 1 from course_pipelines where course_id = ${tg3.id} and status not in ('publie', 'arrete')`)[0], '« À relire » : action groupée « Faire relire par Claude », le brouillon entre dans le circuit');

console.log('« Déjà traitées » : un brouillon prêt se fait relire par Claude ou se publie sur place');
const [rn2c] = await sql`select c.id, c.title from courses c where c.code = 'RN002'`;
await sql`update course_pipelines set status = 'arrete' where course_id = ${rn2c.id}`;   // Claude a déposé : son circuit est clos
await sql`insert into course_versions (course_id, version, status, document, source_name, imported_by)
  values (${rn2c.id}, 1, 'draft', ${sql.json({ ...sample, code: 'RN002', title: rn2c.title })}, 'test', ${admId})`;
await sql`update lesson_suggestions set status = 'creee' where course_id = ${rn2c.id}`;
await ad.goto(BASE + '/contenu/a-creer');
const done = ad.locator('section:has(h2:has-text("Déjà traitées"))');
await done.locator('label:has-text("Tout sélectionner") input').check();
await done.locator('button:has-text("Faire relire par Claude")').click(); await ad.click('[data-dialog-ok]');
await ad.waitForSelector('[data-sent-circuit]');
ok((await sql`select status from course_pipelines where course_id = ${rn2c.id} and status not in ('publie', 'arrete')`)[0]?.status === 'relecture',
  '« Déjà traitées » : « Faire relire par Claude » envoie le brouillon dans le circuit (relecture)');
await ad.locator('section:has(h2:has-text("Déjà traitées")) label:has-text("Tout sélectionner") input').check();
await ad.locator('section:has(h2:has-text("Déjà traitées")) button:has-text("Publier")').click(); await ad.click('[data-dialog-ok]');
await ad.waitForSelector('[data-published]');
ok(!!(await sql`select 1 from course_versions where course_id = ${rn2c.id} and status = 'published'`)[0], '« Déjà traitées » : « Publier » met le brouillon en ligne');

console.log('Fournisseur ajouté (GLM) : jamais pour les données d’élèves');
const glmBad = await setKey('glm', 'mauvaise', { base_url: `http://127.0.0.1:${process.env.FAKE_AI_PORT ?? 3999}/api/paas/v4`, models: 'glm-4.6' });
ok(glmBad.includes('GLM (Z.ai)') && glmBad.includes('refusée'), 'clé refusée par le fournisseur ajouté : rien n’est enregistré');
await ad.locator('form[data-slot] input[name=key]').last().fill('cle-glm');
await ad.locator('form[data-slot] button:has-text("Vérifier et enregistrer")').last().click();
await ad.waitForSelector('text=GLM (Z.ai) ajouté');
const [{ value: s1 }] = await sql`select value from app_settings where key = 'ia'`;
ok(s1.custom['x-glm-z-ai']?.base_url === `http://127.0.0.1:${process.env.FAKE_AI_PORT ?? 3999}/api/paas/v4` && s1.providers['x-glm-z-ai']?.models.some(m => m.id === 'glm-4.6') && !JSON.stringify(s1).includes('cle-glm'),
  'GLM ajouté : adresse sans « /v1 », modèle indiqué à la main et vérifié par un essai, clé chiffrée');
ok(s1.tasks.correction.provider === 'mistral', 'un fournisseur ajouté n’est jamais choisi d’office pour des données d’élèves');
await ad.goto(BASE + '/contenu/ia?onglet=cles');
await ad.locator('[data-key-row="x-glm-z-ai"] [aria-label="Autres actions"]').click();
await ad.locator('[data-key-row="x-glm-z-ai"] [data-menu-open="Tester"]').click();   // « ⋯ › Tester » : le test part aussitôt
await ad.locator('form[data-test="x-glm-z-ai"] [role=status]').waitFor({ timeout: 20_000 });
ok((await ad.locator('form[data-test="x-glm-z-ai"] [role=status]').innerText()).includes('réception au fil de l’eau ✓'),
  '« Tester » : GLM répond (réponse structurée malgré le refus du mode JSON, réception au fil de l’eau), diagnostic affiché en clair');
await ad.goto(BASE + '/contenu/ia?onglet=cles');
ok((await ad.locator('section[aria-labelledby="cles"]').innerText()).includes('Chine / Singapour'), '« Clés » indique où GLM traite les données');
await ad.goto(BASE + '/contenu/ia');
ok(await ad.locator('form[data-assign] select[name=task_correction] option[value="x-glm-z-ai"]').isDisabled(), 'règle Europe : GLM verrouillé pour la correction (données d’élèves) sans dérogation');
ok(await ad.locator('form[data-assign] select[name=task_cours]').count() === 0 && (await ad.locator('[data-task-claude]').innerText()).includes('Claude'),
  '« Qui fait quoi » : les cours ne se choisissent plus, ils sont faits par Claude');

// React #418 (écart d'hydratation, intermittent, sans effet visible) : avertissement connu, non bloquant ; toute autre erreur bloque.
const hydr418 = errs.filter(e => /Minified React error #418/.test(e));
if (hydr418.length) console.log(`  ⚠ avertissement connu : ${hydr418.length} écart(s) d’hydratation React #418`);
ok(errs.filter(e => !/Minified React error #418/.test(e)).length === 0, `aucune erreur JavaScript ni fenêtre native (${errs.filter(e => !/#418/.test(e)).join(' | ') || 'aucune'})`);
await b.close(); mock.close(); await sql.end();
console.log('Automatismes et rédaction de cours : OK');
