// « Faire refaire » une évaluation (validé par le propriétaire le 28/11/2026) : le parent demande de refaire une copie notée ;
// la copie reste dans l'historique mais ne compte plus (meilleure note, « acquis ») ; l'élève refait une série d'exercices,
// puis l'évaluation sur l'autre sujet à partir de la date choisie. Annulable tant que rien n'est refait.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-refaire.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale', settings = settings || '{"eval_requires_approval": false, "retry_delay_days": 3}'::jsonb where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const [c] = await sql`select c.id, c.title, v.id as vid, jsonb_array_length(v.document->'evaluation'->'variants') as nv from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG001'`;
// leçon, exercices et une évaluation notée 16/20 il y a 2 jours (cours acquis)
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score, best_eval_score, mastery)
  values (${st.id}, ${c.id}, now() - interval '3 days', now() - interval '3 days', 8, 16, 4)
  on conflict (student_id, course_id) do update set lesson_done_at = excluded.lesson_done_at, exercises_done_at = excluded.exercises_done_at, best_eval_score = 16, mastery = 4`;
await sql`insert into exercise_submissions (student_id, course_id, version_id, answers, submitted_at, checked_at, created_at)
  values (${st.id}, ${c.id}, ${c.vid}, '{}', now() - interval '3 days', now() - interval '3 days', now() - interval '3 days')`;
const [att] = await sql`insert into eval_attempts (student_id, course_id, version_id, attempt_no, variant, status, started_at, submitted_at, graded_at, final_score, scores, feedback)
  values (${st.id}, ${c.id}, ${c.vid}, 1, 0, 'graded', now() - interval '2 days 1 hour', now() - interval '2 days', now() - interval '2 days', 16, '{}', '{}') returning id`;

const b = await chromium.launch();
const errs = [];
const login = async (l, pw) => { const p = await (await b.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.route('**/api/activity', r => r.fulfill({ status: 200, body: '{}' }));
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p; };
const pa = await login('parent@test.local', 'parent-test-1234');
const el = await login('lea', 'lea-test-1234');
const prog = async () => (await sql`select mastery, best_eval_score::float as best, forced, redo_at, redo_after, redo_note from course_progress where student_id = ${st.id} and course_id = ${c.id}`)[0];

console.log('1. Le parent demande de refaire, puis annule');
// semaine de la copie (il y a 2 jours) : un lundi, c'est la semaine précédente
const [{ wk }] = await sql`select to_char((now() - interval '2 days') at time zone 'Europe/Paris', 'YYYY-MM-DD') as wk`;
await pa.goto(`${BASE}/parent/journal?semaine=${wk}`);
const row = pa.locator(`[data-course-row="${c.title}"]:has([data-redo-link])`);
await row.locator('xpath=ancestor::details[@data-day]').evaluate(d => { d.open = true; });
await row.locator('> summary').click();
await row.locator('[data-redo-link]').click(); await pa.waitForURL(/parent\/copies\//);
ok(await pa.locator('[data-redo="possible"]').count() === 1, 'Activité › cours ouvert › « Faire refaire » mène à la copie');
await pa.click('[data-redo="possible"] summary');
await pa.click('[data-redo-form] button[type=submit]'); await pa.waitForSelector('[data-redo="demande"]');
let p = await prog();
ok(p.redo_at && p.best === null && p.mastery < 4 && p.forced === 'now', `copie à refaire : ne compte plus (meilleure note vide, niveau ${p.mastery} < acquis), cours remis en tête`);
await pa.click('[data-redo="demande"] button:has-text("Annuler la demande")'); await pa.waitForSelector('[data-redo="possible"]');
p = await prog();
ok(!p.redo_at && p.best === 16 && p.mastery === 4 && p.forced === null, 'demande annulée : 16/20 et « acquis » reviennent');

console.log('2. Demande avec un mot, « dans 3 jours »');
await pa.click('[data-redo="possible"] summary');
await pa.check('[data-redo-form] input[value="delai"]');
await pa.fill('[data-redo-form] input[name=note]', 'Prends ton temps et relis-toi.');
await pa.click('[data-redo-form] button[type=submit]'); await pa.waitForSelector('[data-redo="demande"]');
p = await prog();
const days = (new Date(p.redo_after).getTime() - Date.now()) / 864e5;
ok(p.redo_note === 'Prends ton temps et relis-toi.' && days > 2.9 && days < 3.1, 'mot enregistré, nouvelle évaluation possible dans 3 jours');
ok((await pa.locator('[data-redo="demande"]').innerText()).includes('Votre mot'), 'la page de la copie dit « À refaire » et rappelle le mot');
const [log] = await sql`select data from activity_log where student_id = ${st.id} and event = 'evaluation_a_refaire' order by at desc limit 1`;
ok(log?.data?.note === 16 && log.data.quand === 'delai', 'demande consignée dans le journal (note 16, « délai habituel »)');
await pa.goto(`${BASE}/parent/journal?semaine=${wk}`);
const evCell = pa.locator(`[data-course-row="${c.title}"] [data-cell="Évaluation"]:has-text("16/20")`);
ok((await evCell.evaluate(e => e.textContent)).includes('à refaire'), 'Activité : la note 16/20 porte la mention « à refaire »');

console.log('3. L’élève');
await el.goto(`${BASE}/eleve/cours/${c.id}`);
const banner = await el.locator('[data-redo-banner]').innerText();
ok(banner.includes('Ton parent te demande de refaire ce test') && banner.includes('Prends ton temps') && banner.includes('D’abord une série d’exercices'), 'page du cours : demande du parent, son mot, exercices d’abord');
ok((await el.locator('[data-main-step]').innerText()).includes('les exercices'), 'action principale : les exercices');
await el.goto(`${BASE}/eleve/cours/${c.id}/evaluation`);
ok((await el.locator('main').innerText()).includes('Refais d’abord une série d’exercices'), 'évaluation fermée avant les exercices');
await el.goto(`${BASE}/eleve/cours/${c.id}/exercices`);
const [fresh] = await sql`select submitted_at from exercise_submissions where student_id = ${st.id} and course_id = ${c.id} order by created_at desc limit 1`;
ok(fresh.submitted_at === null, 'exercices : une nouvelle série vierge');
await sql`update exercise_submissions set submitted_at = now(), checked_at = now() where student_id = ${st.id} and course_id = ${c.id} and submitted_at is null`;
await el.goto(`${BASE}/eleve/cours/${c.id}/evaluation`);
ok((await el.locator('main').innerText()).includes('Nouvelle tentative possible à partir du'), 'exercices refaits : l’évaluation attend la date choisie');
await sql`update course_progress set redo_after = now() - interval '1 minute' where student_id = ${st.id} and course_id = ${c.id}`;
await el.goto(`${BASE}/eleve/cours/${c.id}/evaluation`);
await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
const [n] = await sql`select variant, status from eval_attempts where student_id = ${st.id} and course_id = ${c.id} and attempt_no = 2`;
ok(n && n.status === 'in_progress' && (c.nv < 2 || n.variant !== 0), 'la date venue : nouvelle évaluation, sur l’autre sujet');
await pa.goto(`${BASE}/parent/copies/${att.id}`);
ok(await pa.locator('[data-redo="demande"] button:has-text("Annuler")').count() === 0, 'l’élève a commencé : la demande ne peut plus être annulée');
// l'évaluation commencée ci-dessus fermerait les exercices des autres cours (RM-EVA-017) : on la retire
await sql`delete from eval_attempts where student_id = ${st.id} and status = 'in_progress'`;
console.log('4. Copie pas encore notée : renvoyée sans note ; temps plafonné');
const [c3] = await sql`select c.id, v.id as vid, c.title from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG034'`;
// commencée il y a 2 h, 30 min accordées, enregistrée 68 min après le début (fermeture automatique à la visite suivante)
const [att3] = await sql`insert into eval_attempts (student_id, course_id, version_id, attempt_no, variant, status, started_at, deadline_at, submitted_at, focus_losses, focus_lost_seconds, answers)
  values (${st.id}, ${c3.id}, ${c3.vid}, 1, 0, 'submitted', now() - interval '2 hours', now() - interval '90 minutes', now() - interval '52 minutes', 1, 2345, '{}') returning id`;
await pa.goto(`${BASE}/parent/copies/${att3.id}`);
const head3 = (await pa.locator('main').innerText()).replace(/\s+/g, ' ');
ok(head3.includes('Rendue à la fin du temps (00:30)') && head3.includes('page quittée 1 fois (00:39 au total)') && !head3.includes('2345 s'), 'temps plafonné au temps accordé, durée hors de la page en HH:MM');
ok(await pa.locator('[data-redo="possible"]').count() === 1 && await pa.locator('button:has-text("Valider la note")').count() === 1, 'copie à valider : « Faire refaire » proposé à côté de la note');
await pa.click('[data-redo="possible"] summary');
await pa.check('[data-redo-form] input[value="maintenant"]');   // « immédiatement » (06/12/2026)
await pa.click('[data-redo-form] button[type=submit]'); await pa.waitForSelector('[data-redo="demande"]');
const [s3] = await sql`select status, final_score from eval_attempts where id = ${att3.id}`;
ok(s3.status === 'cancelled' && s3.final_score === null && await pa.locator('button:has-text("Valider la note")').count() === 0, 'renvoyée sans note : plus rien à valider');
await pa.goto(`${BASE}/parent/a-faire`);
ok(!(await pa.locator('main').innerText()).includes(c3.title), '« À faire » : la copie n’attend plus de note');
// semaine de la copie (remise il y a 52 min : la veille si l'on est lundi juste après minuit)
const [{ wk3 }] = await sql`select to_char(submitted_at at time zone 'Europe/Paris', 'YYYY-MM-DD') as wk3 from eval_attempts where id = ${att3.id}`;
await pa.goto(`${BASE}/parent/journal?semaine=${wk3}`);
ok((await pa.locator(`[data-course-row="${c3.title}"] [data-cell="Évaluation"]`).first().evaluate(e => e.textContent)).includes('non notée'), 'Activité : « non notée », à refaire');
await el.goto(`${BASE}/eleve/cours/${c3.id}`);
ok((await el.locator('[data-redo-banner]').innerText()).includes('Ton parent te demande de refaire ce test'), 'l’élève voit la demande');
await sql`update course_progress set lesson_done_at = now() - interval '2 days', exercises_done_at = now() - interval '2 days' where student_id = ${st.id} and course_id = ${c3.id}`;
const [p3] = await sql`select redo_after from course_progress where student_id = ${st.id} and course_id = ${c3.id}`;
ok(p3.redo_after && new Date(p3.redo_after).getTime() <= Date.now(), '« immédiatement » : aucune date d’attente');
await el.goto(`${BASE}/eleve/cours/${c3.id}/evaluation`);
ok((await el.locator('main').innerText()).includes('Refais d’abord une série d’exercices'), '« immédiatement » : les exercices restent demandés d’abord');
await el.goto(`${BASE}/eleve/cours/${c3.id}/exercices`);
await sql`update exercise_submissions set submitted_at = now(), checked_at = now() where student_id = ${st.id} and course_id = ${c3.id} and submitted_at is null`;
await el.goto(`${BASE}/eleve/cours/${c3.id}/evaluation`);
ok(await el.locator('button:has-text("Commencer")').count() === 1, '« immédiatement » : exercices refaits, l’évaluation s’ouvre aussitôt');
ok(errs.length === 0, 'aucune erreur de page ni fenêtre native' + (errs.length ? ' : ' + errs.join(' | ') : ''));
await b.close(); await sql.end();
console.log('OK');
