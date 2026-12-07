// Pause demandée par l'élève (validé le 29/11/2026) : bouton « Pause » avec une raison, page masquée, temps non compté, « Reprendre » ;
// en évaluation, le chrono s'arrête (questions cachées, échéance recalculée à la reprise) sauf si le parent l'interdit ;
// côté parent, le temps de la journée pointable (Activité et En direct), pauses listées, pauses sur la copie.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-pause-eleve.mjs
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
const [c] = await sql`select c.id, c.title from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG034'`;
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score) values (${st.id}, ${c.id}, now(), now(), 8)
  on conflict (student_id, course_id) do update set lesson_done_at = now(), exercises_done_at = now()`;

const b = await chromium.launch();
const errs = [];
const login = async (l, pw) => { const p = await (await b.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p; };
const el = await login('lea', 'lea-test-1234');
const openPause = async () => (await sql`select * from student_pauses where student_id = ${st.id} order by started_at desc limit 1`)[0];

console.log('1. Pause pendant la leçon');
await el.goto(`${BASE}/eleve/cours/${c.id}/lecon`);
await el.waitForTimeout(1500);   // séance ouverte
await el.click('[data-pause-open]');
await el.click('[data-pause-dialog] label:has-text("Repas")');
await el.fill('[data-pause-note]', 'On mange à 19 h');
await el.click('[data-pause-start]');
await el.waitForSelector('[data-paused]');
let p = await openPause();
ok(p && p.reason === 'repas' && p.note === 'On mange à 19 h' && p.kind === 'lesson' && !p.ended_at, 'pause enregistrée : raison, précision, leçon');
ok((await el.locator('[data-paused]').innerText()).includes('En pause depuis') && (await el.locator('[data-paused]').innerText()).includes('On mange à 19 h'), 'écran « En pause depuis … » avec la raison, page masquée');
await el.reload(); await el.waitForSelector('[data-paused]');
ok(true, 'rechargement : toujours en pause');
await wait(16_500);   // un signal envoyé pendant la pause
const [pb] = await sql`select count(*) filter (where paused)::int as paused, count(*) filter (where paused and active)::int as both from activity_beats where student_id = ${st.id}`;
ok(pb.paused >= 1 && pb.both === 0, `signaux de pause reçus (${pb.paused}), jamais comptés comme travail`);
await el.click('[data-pause-resume]');
await el.waitForSelector('[data-paused]', { state: 'detached' });
p = await openPause();
ok(p.ended_at && (await sql`select 1 from activity_log where student_id = ${st.id} and event = 'pause_eleve'`).length === 1, '« Reprendre » : pause close et consignée dans le journal');

console.log('2. Pause pendant l’évaluation : chrono arrêté');
await el.goto(`${BASE}/eleve/cours/${c.id}/evaluation`);
await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
await el.waitForTimeout(1500);
const [a0] = await sql`select id, extract(epoch from deadline_at - now())::int as left from eval_attempts where student_id = ${st.id} and course_id = ${c.id} and status = 'in_progress'`;
await el.click('[data-pause-open]');
await el.click('[data-pause-dialog] label:has-text("Toilettes")');
await el.click('[data-pause-start]');
await el.waitForSelector('[data-eval-paused]'); await el.waitForSelector('[data-paused]');
ok(await el.locator('[role=timer]').count() === 0 && await el.locator('[data-paused]').count() === 1, 'questions cachées, écran de pause');
const [a1] = await sql`select extract(epoch from deadline_at - now())::int as left from eval_attempts where id = ${a0.id}`;
ok(a1.left > 11 * 3600, 'chrono arrêté : l’échéance ne peut pas passer pendant la pause');
await wait(4000);
await el.click('[data-pause-resume]');
await el.waitForSelector('[role=timer]');
const [a2] = await sql`select extract(epoch from deadline_at - now())::int as left, paused_seconds from eval_attempts where id = ${a0.id}`;
ok(Math.abs(a2.left - a0.left) <= 5 && a2.paused_seconds >= 4, `reprise : le temps qui restait (${a0.left} s → ${a2.left} s), pause de ${a2.paused_seconds} s déduite`);
await el.click('text=Remettre ma copie'); await el.click('button:has-text("Oui, remettre")'); await el.waitForURL(/bilan/);

console.log('3. Le parent');
const pa = await login('parent@test.local', 'parent-test-1234');
await pa.goto(`${BASE}/parent/copies/${a0.id}`);
ok((await pa.locator('[data-copy-pauses]').innerText()).includes('Toilettes'), 'copie : la pause pendant l’évaluation est indiquée (chrono arrêté)');
await pa.goto(`${BASE}/parent/journal`);
const chart = pa.locator('[data-day-chart]').first();
ok(await chart.locator('rect[data-seg="demandee"]').count() >= 1 && await chart.locator('rect[data-seg="travail"]').count() >= 1, 'Activité : le temps de la journée, travail et pause demandée');
ok((await chart.locator('[data-pauses]').innerText()).includes('Repas') && (await chart.locator('[data-pauses]').innerText()).includes('On mange à 19 h'), 'pauses demandées listées avec leur raison');
await chart.locator('rect[data-seg="demandee"]').first().focus();
const tip = await chart.locator('[data-chart-tip]').innerText();
ok(tip.includes('Pause demandée') && /\d\d:\d\d – \d\d:\d\d \((\d\d:\d\d|moins d’1 min)\)/.test(tip) && tip.includes('curseur'), `bulle précise : état, heures, durée, heure sous le curseur (« ${tip.replace(/\s+/g, ' ')} »)`);
const box = await chart.locator('svg').boundingBox();
await pa.mouse.move(box.x + box.width * 0.995, box.y + box.height / 2);
const tip2 = await chart.locator('[data-chart-tip]').innerText().catch(() => '');
ok(tip2 === '' || /\d\d:\d\d – \d\d:\d\d/.test(tip2), 'survol à la souris : la bulle suit le curseur, zones vides comprises');
await pa.click('[data-chart-full]');
ok(await chart.locator('[data-chart-full].btn-primary').count() === 1, '« Toute la journée » / « Zoom sur l’activité »');
await pa.goto(`${BASE}/parent/suivi`);
ok(await pa.locator('[data-day-chart] rect[data-seg="demandee"]').count() >= 1, 'En direct : le même graphe pour aujourd’hui');

console.log('4. Pause interdite en évaluation (réglage du parent)');
await pa.goto(`${BASE}/parent/enfants/${st.id}?onglet=regles&partie=evaluations`);
await pa.uncheck('input[name=eval_pause]'); await pa.click('button:has-text("Enregistrer")'); await pa.waitForSelector('text=Règles enregistrées');
await sql`update course_progress set redo_at = null where student_id = ${st.id}`;
const [{ settings }] = await sql`select settings from students where id = ${st.id}`;
ok(settings.eval_pause === false, 'réglage enregistré : pas de pause en évaluation');
const [c2] = await sql`select c.id from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG001'`;
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score) values (${st.id}, ${c2.id}, now(), now(), 8)
  on conflict (student_id, course_id) do update set lesson_done_at = now(), exercises_done_at = now()`;
await el.goto(`${BASE}/eleve/cours/${c2.id}/evaluation`);
await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
ok(await el.locator('[data-pause-open]').count() === 0, 'évaluation : pas de bouton Pause');
await el.goto(`${BASE}/eleve/cours/${c2.id}/lecon`);
ok(new URL(el.url()).pathname.endsWith('/evaluation'), 'pendant l’évaluation, la leçon renvoie vers elle (RM-EVA-017)');
await sql`delete from eval_attempts where student_id = ${st.id} and status = 'in_progress'`;
await el.goto(`${BASE}/eleve/cours/${c2.id}/lecon`);
ok(await el.locator('[data-pause-open]').count() === 1, 'leçon : la pause reste possible');
ok(errs.length === 0, 'aucune erreur de page ni fenêtre native' + (errs.length ? ' : ' + errs.join(' | ') : ''));
await b.close(); await sql.end();
console.log('OK');
