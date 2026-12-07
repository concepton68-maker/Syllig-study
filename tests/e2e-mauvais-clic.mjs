// Temps entre leçon, exercices et évaluation (07/12/2026, RM-EVA-015 à 018, RM-TPS-022) :
// confirmation avant le chrono, « Mauvais clic ? Arrêter » pendant la première minute, pages de travail fermées pendant l'évaluation,
// fenêtre avant de partir et bandeau « Reprendre », Activité du parent, aucune seconde perdue en changeant vite de page.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-mauvais-clic.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale', settings = settings || '{"eval_requires_approval": false}'::jsonb where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const [c] = await sql`select c.id, c.title, jsonb_array_length(v.document->'evaluation'->'variants')::int as variants
  from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG034'`;
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score) values (${st.id}, ${c.id}, now(), now(), 8)
  on conflict (student_id, course_id) do update set lesson_done_at = now(), exercises_done_at = now()`;
const attempts = () => sql`select id, attempt_no, variant, status from eval_attempts where student_id = ${st.id} and course_id = ${c.id} order by attempt_no`;

const b = await chromium.launch();
const errs = [];
const login = async (l, pw) => { const p = await (await b.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p; };
const el = await login('lea', 'lea-test-1234');
const evalUrl = `${BASE}/eleve/cours/${c.id}/evaluation`;

console.log('1. « Commencer » demande une confirmation (RM-EVA-015)');
await el.goto(evalUrl);
await el.click('[data-eval-start]');
await el.waitForSelector('[data-dialog-ok]');
const dlg = (await el.locator('[role=dialog], [role=alertdialog]').last().innerText()).replace(/\s+/g, ' ');
ok(dlg.includes('On commence ?') && dlg.includes('Le chrono part maintenant') && dlg.includes('Pas maintenant'), `fenêtre : « ${dlg.slice(0, 90)}… »`);
await el.click('[data-dialog-cancel]');
await wait(800);
ok((await attempts()).length === 0 && await el.locator('[role=timer]').count() === 0, '« Pas maintenant » : aucune tentative, aucun chrono');
await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
let at = await attempts();
ok(at.length === 1 && at[0].status === 'in_progress' && at[0].attempt_no === 1, 'confirmé : tentative 1 en cours');
const v0 = at[0].variant;

console.log('2. Pages de travail fermées pendant l’évaluation (RM-EVA-017) et bandeau (RM-EVA-018)');
for (const page of ['lecon', 'exercices']) {
  await el.goto(`${BASE}/eleve/cours/${c.id}/${page}`);
  ok(new URL(el.url()).pathname === `/eleve/cours/${c.id}/evaluation`, `${page} → renvoie vers l’évaluation`);
}
await el.goto(`${BASE}/eleve/revision`);
ok(new URL(el.url()).pathname === `/eleve/cours/${c.id}/evaluation`, 'révision du jour → renvoie vers l’évaluation');
ok(await el.locator('[data-eval-banner]').count() === 0, 'pas de bandeau sur la page de l’évaluation');
await el.goto(`${BASE}/eleve`);
await el.waitForSelector('[data-eval-banner]');
ok(/Évaluation en cours · \d+ min/.test(await el.locator('[data-eval-banner]').innerText()), `bandeau : « ${(await el.locator('[data-eval-banner]').innerText()).replace(/\s+/g, ' ')} »`);
await el.click('[data-eval-resume]'); await el.waitForSelector('[role=timer]');
ok(new URL(el.url()).pathname === `/eleve/cours/${c.id}/evaluation`, '« Reprendre » ramène à l’évaluation');

console.log('3. Partir pendant l’évaluation : fenêtre (RM-EVA-018)');
const navLink = el.locator('a[href="/eleve/parcours"]:visible').first();
await navLink.click();
await el.waitForSelector('[data-dialog-ok]');
ok((await el.locator('[role=dialog], [role=alertdialog]').last().innerText()).includes('Le chrono ne s’arrête pas'), 'fenêtre « Ton évaluation continue »');
await el.click('[data-dialog-cancel]'); await wait(500);
ok(new URL(el.url()).pathname === `/eleve/cours/${c.id}/evaluation`, '« Rester » : on reste sur l’évaluation');
await navLink.click(); await el.click('[data-dialog-ok]'); await el.waitForURL(/\/eleve\/parcours/);
ok((await attempts())[0].status === 'in_progress', '« Partir quand même » : l’évaluation continue');
await el.goto(evalUrl); await el.waitForSelector('[role=timer]');

console.log('4. « Mauvais clic ? Arrêter » (RM-EVA-016)');
ok((await el.locator('[data-eval-abort]').innerText()).includes('Mauvais clic'), 'bandeau « Mauvais clic ? » visible pendant la première minute');
await el.click('[data-eval-abort-btn]'); await el.click('[data-dialog-ok]');
await el.waitForURL(u => u.pathname === `/eleve/cours/${c.id}`);
const [ab] = await sql`select * from eval_aborts where student_id = ${st.id} and course_id = ${c.id}`;
ok((await attempts()).length === 0 && ab && ab.variant === v0 && ab.seconds >= 0 && ab.seconds <= 70, `copie retirée, arrêt gardé (${ab?.seconds} s, sujet ${v0 + 1})`);
ok((await sql`select 1 from activity_log where student_id = ${st.id} and event = 'evaluation_annulee'`).length === 1, 'arrêt inscrit au journal');
await el.goto(evalUrl);
ok(await el.locator('[data-eval-start]').count() === 1, 'aucun délai : l’évaluation peut recommencer tout de suite');
await el.goto(`${BASE}/eleve/cours/${c.id}/lecon`);
ok(new URL(el.url()).pathname.endsWith('/lecon'), 'la leçon rouvre après l’arrêt');

console.log('5. Nouvel essai : sujet suivant, et plus d’arrêt possible après une réponse');
await el.goto(evalUrl); await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
at = await attempts();
ok(at.length === 1 && at[0].attempt_no === 1 && at[0].variant === (c.variants > 1 ? (v0 + 1) % c.variants : v0), `tentative toujours n° 1, sujet ${at[0].variant + 1} (${c.variants} sujet(s))`);
const field = el.locator('[role=tabpanel] input[type=text], [role=tabpanel] textarea:not([data-scratch-text])').first();
if (await field.count()) await field.fill('42');
else await el.locator('[role=tabpanel] input[type=radio], [role=tabpanel] input[type=checkbox]').first().check();
await wait(300);
ok(await el.locator('[data-eval-abort]').count() === 0, 'réponse écrite : « Arrêter » disparaît');
await wait(1500); await el.reload(); await el.waitForSelector('[role=timer]');
ok(await el.locator('[data-eval-abort]').count() === 0, 'après rechargement non plus (réponse enregistrée)');

console.log('6. Remise : tout rouvre, bandeau parti');
await el.click('button:has-text("Remettre ma copie")'); await el.click('button:has-text("Oui, remettre")');
await el.waitForURL(/\/bilan\//);
await el.locator('a[href="/eleve"]:visible').first().click(); await el.waitForURL(u => u.pathname === '/eleve');
await wait(500);
ok(await el.locator('[data-eval-banner]').count() === 0, 'plus de bandeau après la remise (navigation dans l’application)');
await el.goto(`${BASE}/eleve/cours/${c.id}/exercices`);
ok(new URL(el.url()).pathname.endsWith('/exercices'), 'exercices rouverts');

console.log('7. Activité du parent');
const pa = await login('parent@test.local', 'parent-test-1234');
await pa.goto(BASE + '/parent/journal');
const jt = (await pa.locator('main').textContent()).replace(/\s+/g, ' ');
ok(jt.includes('arrêtée au bout de') && jt.includes('ne compte pas'), 'Activité : « évaluation arrêtée au bout de … (mauvais clic) · ne compte pas »');

console.log('8. Changer vite de page : aucune seconde perdue (RM-TPS-022)');
await sql`update work_sessions set ended_at = now() where student_id = ${st.id} and ended_at is null`;
const api = body => el.evaluate(async b => { const r = await fetch('/api/activity', { method: 'POST', body: JSON.stringify(b) }); return { status: r.status, j: await r.json() }; }, body);
const s1 = (await api({ action: 'start', kind: 'lesson', courseId: c.id })).j.session;
await wait(3200);
await api({ action: 'start', kind: 'exercises', courseId: c.id });   // la page suivante s'ouvre avant la fermeture de la précédente
const [w1] = await sql`select open_seconds, active_seconds, ended_at from work_sessions where id = ${s1}`;
ok(w1.ended_at && w1.open_seconds >= 3 && w1.active_seconds >= 3, `ancienne page close avec ses ${w1.active_seconds} s`);
const late = await api({ action: 'end', session: s1, active: true });
const [w2] = await sql`select open_seconds, active_seconds from work_sessions where id = ${s1}`;
ok(late.status === 409 && w2.active_seconds === w1.active_seconds, 'fermeture tardive : rien compté deux fois');
const [sum] = await sql`select coalesce(sum(seconds) filter (where active), 0)::int as s from activity_beats where session_id = ${s1}`;
ok(sum.s === w1.active_seconds, 'frise de la journée cohérente avec le total de la séance');

ok(errs.length === 0, `aucune erreur de page ni fenêtre du navigateur (${errs.join(' | ')})`);
await b.close(); await sql.end();
console.log('FIN : mauvais clic et temps entre étapes OK');
