// Planning de travail (maquette validée le 06/12/2026, RM-TPS-015 à RM-TPS-021) : réglage du parent, séance du jour de l'élève,
// barre et « Quitter » pendant la séance, Strict, alerte du parent, séances de la semaine dans l'Activité, exceptions.
// Valeurs attendues calculées à la main. Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const T = s => s.replace(/\s+/g, ' ');

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale' where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const [course] = await sql`select c.id from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG001'`;
const [now] = await sql`select extract(isodow from now() at time zone 'Europe/Paris')::int as dow,
  (extract(hour from now() at time zone 'Europe/Paris') * 60 + extract(minute from now() at time zone 'Europe/Paris'))::int as min,
  to_char(date_trunc('week', (now() at time zone 'Europe/Paris')::date) - interval '7 days', 'YYYY-MM-DD') as prev,
  to_char((now() at time zone 'Europe/Paris')::date, 'YYYY-MM-DD') as today`;
const clock = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const setPlan = async patch => sql`update students set settings = settings || ${sql.json({ plan_mode: 'planning', plan_frame: 'cadre', plan_carry: true, plan_alert: true, plan_since: now.today, ...patch })} where id = ${st.id}`;

const b = await chromium.launch();
const login = async (user, pass, vp) => {
  const p = await (await b.newContext({ viewport: vp })).newPage();
  p.errs = []; p.on('pageerror', e => { if (!/#418/.test(e.message)) p.errs.push(e.message.slice(0, 80)); });
  p.on('dialog', d => { p.errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', user); await p.fill('input[name=password]', pass);
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
  return p;
};

console.log('1. Parent : régler le planning');
const pa = await login('parent@test.local', 'parent-test-1234', { width: 1366, height: 900 });
await pa.goto(`${BASE}/parent/enfants/${st.id}?onglet=regles&partie=temps`);
await pa.click('[data-plan-mode] label:has-text("Planning")');
ok(T(await pa.locator('[data-plan-form]').innerText()).includes('Réparti tout seul : 01:00 par jour'), '3 h sur lundi, mercredi, vendredi : réparti tout seul, 1 h par jour');
await pa.fill('[data-plan-minutes="3"]', '90');
ok((await pa.locator('[data-plan-total]').innerText()).includes('03:30'), 'mercredi passé à 90 min : total 03:30 par semaine');
await pa.fill('[data-plan-start="3"]', '14:00');
await pa.click('button:has-text("Enregistrer")'); await pa.waitForSelector('text=Règles enregistrées');
const [s1] = await sql`select settings from students where id = ${st.id}`;
ok(s1.settings.plan_mode === 'planning' && s1.settings.plan_frame === 'cadre' && s1.settings.weekly_goal_minutes === 210 && s1.settings.plan_since === now.today
  && JSON.stringify(s1.settings.plan_slots) === JSON.stringify([{ dow: 1, start: '17:00', minutes: 60 }, { dow: 3, start: '14:00', minutes: 90 }, { dow: 5, start: '17:00', minutes: 60 }]),
  'enregistré : trois séances, Cadré par défaut, objectif de la semaine 210 min, mis en place aujourd’hui');

console.log('2. Élève : avant la séance, puis en Strict');
const el = await login('lea', 'lea-test-1234', { width: 390, height: 844 });
if (now.min <= 22 * 60) {
  const start = now.min + 60;
  await setPlan({ plan_slots: [{ dow: now.dow, start: clock(start), minutes: 60 }] });
  await el.goto(BASE + '/eleve');
  ok(await el.locator('[data-seance="a-venir"]').count() === 1 && T(await el.locator('[data-seance-wait]').innerText()).includes('Ça ouvre à'), 'avant l’heure : « Ta séance · aujourd’hui à … », « Ça ouvre à … »');
  await setPlan({ plan_slots: [{ dow: now.dow, start: clock(start), minutes: 60 }], plan_frame: 'strict' });
  await el.goto(`${BASE}/eleve/cours/${course.id}/lecon`); await el.waitForURL(/\/eleve\?hors=1/);
  ok(await el.locator('[data-hors]').count() === 1 && await el.locator('[data-seance-meanwhile] a[href="/eleve/revision"]').count() === 1, 'Strict : la leçon renvoie à l’accueil, « En attendant, tu peux réviser »');
} else console.log('  (après 22 h : « avant la séance » non vérifié)');

if (now.min >= 40) {
  console.log('3. Séance en retard : élève et parent');
  const start = now.min - 30;
  await setPlan({ plan_slots: [{ dow: now.dow, start: clock(start), minutes: 60 }] });
  await el.goto(BASE + '/eleve');
  ok(await el.locator('[data-seance="pas-commencee"]').count() === 1 && await el.locator('[data-seance-start]').innerText() === 'Commencer ma séance', '« C’est l’heure ! » et « Commencer ma séance »');
  await pa.goto(`${BASE}/parent`);
  ok(T(await pa.locator('[data-plan-late]').innerText()).includes(`La séance de ${clock(start)} n’a pas commencé`), 'Accueil du parent : « La séance de … n’a pas commencé »');
  await pa.goto(`${BASE}/parent/suivi`);
  ok(await pa.locator('[data-plan-today="pas-commencee"]').count() === 1, 'En direct : la séance du planning, pas commencée');

  console.log('4. Séance en cours : barre et « Quitter »');
  await sql`insert into work_sessions (student_id, course_id, kind, started_at, last_beat_at, ended_at, open_seconds, active_seconds)
    values (${st.id}, ${course.id}, 'lesson', now() - interval '25 minutes', now() - interval '5 minutes', now() - interval '5 minutes', 1200, 1200)`;
  await el.goto(BASE + '/eleve');
  ok(T(await el.locator('[data-seance-done]').innerText()).includes('20 min sur 60') && await el.locator('[data-seance-start]').innerText() === 'Continuer ma séance', 'accueil : 20 min sur 60, « Continuer ma séance »');
  await el.goto(`${BASE}/eleve/cours/${course.id}/lecon`);
  ok(T(await el.locator('[data-seance-bar]').innerText()).includes('Séance 20 / 60 min'), 'barre de la leçon : Séance 20 / 60 min');
  await el.click('[data-back-guard]');
  ok(T(await el.locator('[data-dialog]').innerText()).includes('il reste 40 min'), '« Quitter » : « Ta séance n’est pas finie : il reste 40 min »');
  await el.click('[data-dialog-cancel]');
  ok(el.url().includes('/lecon'), '« Continuer ma séance » : on reste dans la leçon');
  await pa.goto(`${BASE}/parent`);
  ok(await pa.locator('[data-plan-late]').count() === 0, 'commencée : plus d’alerte à l’Accueil');
} else console.log('  (avant 0 h 40 : séance en retard et en cours non vérifiées)');

console.log('5. Activité : les séances de la semaine passée');
await sql`delete from work_sessions where student_id = ${st.id}`;
await setPlan({ plan_slots: [{ dow: 1, start: '17:00', minutes: 60 }, { dow: 3, start: '14:00', minutes: 60 }, { dow: 5, start: '17:30', minutes: 60 }], plan_since: now.prev, weekly_goal_minutes: 180 });
const at = (days, hhmm) => sql`((${now.prev}::date + ${days}::int)::timestamp + ${hhmm}::time) at time zone 'Europe/Paris'`;
for (const [d, hhmm, min] of [[0, '17:02', 61], [2, '14:38', 35], [5, '10:12', 20]])
  await sql`insert into work_sessions (student_id, course_id, kind, started_at, last_beat_at, ended_at, open_seconds, active_seconds)
    values (${st.id}, ${course.id}, 'lesson', ${at(d, hhmm)}, ${at(d, hhmm)} + make_interval(mins => ${min}), ${at(d, hhmm)} + make_interval(mins => ${min}), ${min * 60}, ${min * 60})`;
await pa.goto(`${BASE}/parent/journal?semaine=${now.prev}`);
const rows = pa.locator('[data-seance-row]');
ok(await rows.count() === 3, 'trois séances : lundi, mercredi, vendredi');
const r = async i => T(await rows.nth(i).innerText());
ok((await r(0)).includes('17:00 – 18:00') && (await r(0)).includes('17:02') && (await r(0)).includes('01:01 / 01:00') && (await r(0)).includes('Faite'), 'lundi : prévue 17:00 – 18:00, commencée 17:02, 01:01 / 01:00, faite');
ok((await r(1)).includes('14:38') && (await r(1)).includes('(+38 min)') && (await r(1)).includes('00:35 / 01:00') && (await r(1)).includes('Arrêtée à 15:13 · 00:25 reportées'), 'mercredi : commencée 14:38 (+38 min), 00:35 / 01:00, arrêtée à 15:13, 25 min reportées');
ok((await r(2)).includes('17:30 – 18:55') && (await r(2)).includes('— / 01:25') && (await r(2)).includes('Pas faite') && !(await r(2)).includes('reportées'), 'vendredi : 1 h + 25 min reportées (17:30 – 18:55), pas faite ; dernière séance : rien ne passe à la semaine suivante');
ok((await pa.locator('[data-plan-done]').innerText()).includes('1 / 3') && (await pa.locator('[data-plan-ontime]').innerText()).includes('1 / 3'), 'séances faites 1 / 3, commencées à l’heure 1 / 3');
ok((await pa.locator('[data-plan-outside]').innerText()).includes('00:20') && (await pa.locator('[data-plan-outside-sum]').innerText()).includes('00:20'), 'hors séances : 00:20 (samedi), compté en plus');

console.log('6. Exceptions');
await pa.goto(`${BASE}/parent/enfants/${st.id}?onglet=regles&partie=temps`);
const [{ d1, d2 }] = await sql`select to_char((now() at time zone 'Europe/Paris')::date + 10, 'YYYY-MM-DD') as d1, to_char((now() at time zone 'Europe/Paris')::date + 17, 'YYYY-MM-DD') as d2`;
await pa.fill('[data-off-from]', d1); await pa.fill('[data-off-to]', d2); await pa.click('[data-off-add]');
await pa.waitForSelector('[data-off-row]');
ok(T(await pa.locator('[data-off-row]').innerText()).includes('→'), 'vacances ajoutées : une ligne « du … → au … »');
await pa.locator('[data-off-row] input[type=checkbox]').check();
await pa.click('form#bulk-off button:has-text("Retirer")');
const conf = pa.locator('[data-dialog-ok]'); await conf.waitFor({ timeout: 2000 }).then(() => conf.click()).catch(() => {});
await pa.waitForSelector('text=Aucune exception à venir.');
ok((await sql`select count(*)::int as n from plan_off where student_id = ${st.id}`)[0].n === 0, 'retirée d’un geste groupé');

console.log('7. Retour à « Objectif seul »');
await pa.click('[data-plan-mode] label:has-text("Objectif seul")');
await pa.click('button:has-text("Enregistrer")'); await pa.waitForSelector('text=Règles enregistrées');
ok((await sql`select settings->>'plan_mode' as m from students where id = ${st.id}`)[0].m === 'objectif', 'le planning est coupé : retour à l’objectif');
await el.goto(BASE + '/eleve');
ok(await el.locator('[data-seance]').count() === 0 && await el.locator('[data-goal-card]').count() === 1, 'l’élève retrouve son objectif de temps');

ok(pa.errs.length === 0 && el.errs.length === 0, 'aucune erreur de page ni fenêtre native' + (pa.errs.length + el.errs.length ? ' : ' + [...pa.errs, ...el.errs].join(' | ') : ''));
await b.close(); await sql.end();
console.log('Planning de travail : OK');
