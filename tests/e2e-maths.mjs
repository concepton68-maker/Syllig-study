// Saisie mathématique et brouillon (maquette validée le 29/11/2026) : champ maths (fraction en tapant « / »), touches, réponse
// enregistrée « au clavier » et corrigée automatiquement ; brouillon par question (écrire avec touches et aperçu, dessiner),
// enregistré, visible du parent sur la copie et dans « Revoir ensemble ».
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-maths.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale', settings = settings || '{"eval_requires_approval": false}'::jsonb where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const [c] = await sql`select c.id, v.document as doc from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG034'`;
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score) values (${st.id}, ${c.id}, now(), now(), 8)
  on conflict (student_id, course_id) do update set lesson_done_at = now(), exercises_done_at = now()`;

const b = await chromium.launch();
const errs = [];
const login = async (l, pw) => { const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(e.message.slice(0, 100)); }); p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); await p.click('button[type=submit]');
  await p.waitForURL(u => !u.pathname.startsWith('/connexion')); return p; };
const el = await login('lea', 'lea-test-1234');

console.log('1. Évaluation : champ maths');
await el.goto(`${BASE}/eleve/cours/${c.id}/evaluation`);
await el.click('[data-eval-start]'); await el.click('[data-dialog-ok]'); await el.waitForSelector('[role=timer]');
const [att] = await sql`select id, variant from eval_attempts where student_id = ${st.id} and course_id = ${c.id} and status = 'in_progress'`;
const qs = c.doc.evaluation.variants[att.variant].sections.flatMap(s => s.questions.map(q => ({ ...q, section: s.label })));
const frac = qs.find(q => q.type === 'short' && (q.answer ?? []).some(x => /^\d+\/\d+$/.test(x)));
const num = qs.find(q => q.type === 'numeric');
ok(frac && num, `questions trouvées : fraction ${frac?.id} (${frac?.answer?.[0]}), numérique ${num?.id} (${num?.answer})`);
const goTab = async q => el.click(`[role=tab]:has-text("${q.section.split(' (')[0].slice(0, 30)}")`);
await goTab(frac);
const mf = el.locator(`[data-math-field="${frac.id}"]`);
await mf.waitFor();
ok(await el.locator('[data-math-key="Fraction"]').count() >= 1, 'champ maths et touches (fraction, puissance, √, ×…)');
const [n1, d1] = frac.answer.find(x => /^\d+\/\d+$/.test(x)).split('/');
await mf.click(); await el.keyboard.type(`${n1}/${d1}`);
await el.waitForTimeout(300);
ok(await mf.evaluate(e => e.getValue('latex')).then(v => v.includes('\\frac')), `« ${n1}/${d1} » tapé : une vraie fraction s’affiche`);
await goTab(num);
const mf2 = el.locator(`[data-math-field="${num.id}"]`);
await mf2.click(); await el.keyboard.type(String(num.answer).replace('-', '-'));
await el.waitForTimeout(1500);
const [saved] = await sql`select answers from eval_attempts where id = ${att.id}`;
ok(saved.answers[frac.id] === `${n1}/${d1}` && Number(saved.answers[num.id]) === Number(num.answer), `réponses enregistrées au clavier (« ${saved.answers[frac.id]} », « ${saved.answers[num.id]} »)`);

console.log('2. Brouillon');
await el.click(`[data-scratch-open="${num.id}"]`);
await el.fill(`[data-scratch="${num.id}"] [data-scratch-text]`, '36/9 − 5/9 = 31/9');
await el.waitForSelector(`[data-scratch="${num.id}"] [data-scratch-preview] [data-math]`);
ok(await el.locator(`[data-scratch="${num.id}"] [data-scratch-preview] [data-math]`).count() === 3, 'écrire : l’aperçu affiche les fractions comme en maths');
await el.click(`[data-scratch="${num.id}"] [data-scratch-draw]`);
const cv = await el.locator(`[data-scratch="${num.id}"] [data-scratch-canvas]`).boundingBox();
await el.mouse.move(cv.x + 40, cv.y + 40); await el.mouse.down();
for (let i = 1; i <= 10; i++) await el.mouse.move(cv.x + 40 + i * 15, cv.y + 40 + i * 6);
await el.mouse.up();
await el.waitForTimeout(1800);
const [sc] = await sql`select text, strokes from scratch_notes where attempt_id = ${att.id} and question_id = ${num.id}`;
ok(sc && sc.text.includes('31/9') && sc.strokes.length === 1 && sc.strokes[0].length >= 10, 'brouillon enregistré : texte et trait dessiné');
await el.reload(); await el.waitForSelector('[role=timer]'); await goTab(num);
ok(await el.locator(`[data-scratch="${num.id}"]`).count() === 1, 'rechargement : le brouillon est toujours là');
await el.click('text=Remettre ma copie'); await el.click('button:has-text("Oui, remettre")'); await el.waitForURL(/bilan/);
const [g] = await sql`select status, auto_scores from eval_attempts where id = ${att.id}`;
ok(g.auto_scores?.[frac.id] > 0 && g.auto_scores?.[num.id] > 0, 'réponses écrites en maths corrigées automatiquement : justes');

console.log('3. Le parent');
const pa = await login('parent@test.local', 'parent-test-1234');
await pa.goto(`${BASE}/parent/copies/${att.id}`);
ok(await pa.locator('[data-copy-scratch] svg polyline').count() === 1 && (await pa.locator('[data-copy-scratch]').innerText()).includes('36'), 'copie : le brouillon (texte en maths et dessin) à côté de la réponse');
ok(await pa.locator('[data-math]').count() > 3, 'réponses et corrigés affichés comme en maths');
await pa.goto(`${BASE}/parent/revoir/copie/${att.id}?tout=1`);
ok(await pa.locator('[data-review-scratch]').count() === 1, '« Revoir ensemble » : son brouillon');

console.log('4. Exercices');
await sql`update course_progress set exercises_done_at = null where student_id = ${st.id} and course_id = ${c.id}`;
await el.goto(`${BASE}/eleve/cours/${c.id}/exercices`);
let mfs = 0; for (const tab of await el.locator('[role=tab]').all()) { await tab.click(); await el.waitForTimeout(300); mfs += await el.locator('[data-math-field]').count(); }
ok(mfs >= 1 && await el.locator('[data-scratch-open]').count() >= 1, `exercices de maths : champ maths (${mfs}) et brouillon`);
ok(errs.length === 0, 'aucune erreur de page ni fenêtre native' + (errs.length ? ' : ' + errs.join(' | ') : ''));
await b.close(); await sql.end();
console.log('OK');
