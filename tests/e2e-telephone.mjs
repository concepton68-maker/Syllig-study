// L'élève sur téléphone (validé le 30/11/2026, RM-AFF-012 et RM-AFF-013) : rien de plus large que l'écran sur les pages de travail
// (le téléphone dézoomerait tout), en-tête de séance compact, clavier du téléphone dans les champs maths (jamais le clavier virtuel
// de MathLive) avec une barre d'espace qui marche, barres masquées et question visible quand le clavier est ouvert.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-telephone.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
// En-tête de séance : deux lignes de boutons tactiles de 36 px, 6 px entre elles, 8 px de marge en haut et en bas, bordure
// ≈ 94 px. Avant : 131 à 163 px (titre sur 3 lignes, matière, ligne d'outils qui débordait jusqu'à 603 px).
const HEAD_MAX = 100;

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale', settings = settings || '{"eval_requires_approval": false}'::jsonb where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const ids = Object.fromEntries((await sql`select c.code, c.id from courses c join course_versions v on v.course_id = c.id and v.status = 'published'
  where c.code in ('TG034', 'TG035', 'TG036', 'TG037', 'TG038', 'TG001')`).map(r => [r.code, r.id]));
ok(Object.keys(ids).length === 6, 'cours de 3e publiés : TG001, TG034 à TG038');
// TG034 : évaluation ; TG036 : révision due ; TG035 : exercices ; TG037 : acquis (« M'entraîner »)
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, exercises_score) values
  (${st.id}, ${ids.TG034}, now() - interval '3 days', now() - interval '3 days', 8),
  (${st.id}, ${ids.TG036}, now() - interval '3 days', now() - interval '3 days', 8),
  (${st.id}, ${ids.TG035}, now(), null, null)`;
const [v37] = await sql`select id from course_versions where course_id = ${ids.TG037} and status = 'published'`;
await sql`insert into course_progress (student_id, course_id, lesson_done_at, exercises_done_at, mastery, best_eval_score) values (${st.id}, ${ids.TG037}, now() - interval '5 days', now() - interval '5 days', 4, 16)`;
await sql`insert into eval_attempts (student_id, course_id, version_id, attempt_no, variant, status, started_at, submitted_at, answers, scores, final_score, graded_at)
  values (${st.id}, ${ids.TG037}, ${v37.id}, 1, 0, 'graded', now() - interval '1 day', now() - interval '1 day', '{}', '{}', 16, now() - interval '1 day')`;

const b = await chromium.launch();
const errs = [];
const phone = async dev => {
  const p = await (await b.newContext({ ...devices[dev] })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(`${dev} ${p.url()} : ${e.message.slice(0, 100)}`); });
  p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', 'lea'); await p.fill('input[name=password]', 'lea-test-1234');
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
  return p;
};
// éléments qui dépassent à droite de l'écran, hors de ceux rangés dans un cadre qui défile lui-même (onglets, formules larges)
// Piège au doigt (bug du 05/12/2026) : une zone « qui défile » (overflow auto + overscroll contain) qui n'a rien à faire
// défiler, à l'intérieur d'une zone qui défile : le geste commencé dessus ne fait rien bouger.
const traps = p => p.evaluate(() => [...document.querySelectorAll('body *')].filter(e => {
  const cs = getComputedStyle(e);
  if (!/(auto|scroll)/.test(cs.overflowY) || cs.overscrollBehaviorY === 'auto' || e.scrollHeight > e.clientHeight + 1 || e.clientHeight < 40) return false;
  for (let a = e.parentElement; a; a = a.parentElement) if (/(auto|scroll)/.test(getComputedStyle(a).overflowY) && a.scrollHeight > a.clientHeight + 1) return true;
  return false;
}).map(e => `${e.tagName.toLowerCase()}.${[...e.classList].slice(0, 3).join('.')}`));
// geste du doigt vers le haut au milieu de l'écran (Chromium) : de combien `main` a défilé
const swipe = async p => {
  const before = await p.evaluate(() => document.querySelector('main').scrollTop);
  const cdp = await p.context().newCDPSession(p);
  const vp = p.viewportSize();
  const x = Math.round(vp.width / 2), y = Math.round(vp.height * 0.7);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 15; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 20 }] }); await p.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(400);
  return (await p.evaluate(() => document.querySelector('main').scrollTop)) - before;
};
const overflow = p => p.evaluate(() => {
  const vw = document.documentElement.clientWidth, out = [];
  const main = document.querySelector('main');
  if (document.documentElement.scrollWidth > vw + 1) out.push(`page ${document.documentElement.scrollWidth} > ${vw}`);
  if (main && main.scrollWidth > main.clientWidth + 1) out.push(`zone de contenu ${main.scrollWidth} > ${main.clientWidth}`);
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (!r.width || r.right <= vw + 1 || (e.parentElement && e.parentElement.getBoundingClientRect().right > vw + 1)) continue;
    let inScroller = false;
    for (let a = e.parentElement; a && a !== main; a = a.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(a).overflowX) && a.getBoundingClientRect().right <= vw + 1) { inScroller = true; break; }
    }
    if (!inScroller) out.push(`${e.tagName.toLowerCase()}.${String(e.className).split(/\s+/).slice(0, 3).join('.')} → ${Math.round(r.right)} px`);
  }
  return out.slice(0, 6);
});

for (const dev of ['iPhone 13', 'Pixel 7']) {
  console.log(`1. ${dev} : aucune page plus large que l'écran`);
  const p = await phone(dev);
  const pages = [
    ['accueil', '/eleve'],
    ['leçon avec schémas (TG038)', `/eleve/cours/${ids.TG038}/lecon?debut=1`],
    ['leçon avec formules (TG034)', `/eleve/cours/${ids.TG034}/lecon?debut=1`],
    ['leçon avec tableaux (TG001)', `/eleve/cours/${ids.TG001}/lecon`],
    ['exercices de maths (TG035)', `/eleve/cours/${ids.TG035}/exercices`],
  ];
  for (const [name, url] of pages) {
    await p.goto(BASE + url); await p.waitForTimeout(900);
    const o = await overflow(p); ok(o.length === 0, `${name} : rien ne dépasse${o.length ? ' — ' + o.join(' ; ') : ''}`);
    const t = await traps(p); ok(t.length === 0, `${name} : le doigt fait défiler partout${t.length ? ' — piège : ' + t.join(' ; ') : ''}`);
  }
  await p.click('[data-scratch-open]');
  ok((await overflow(p)).length === 0, 'brouillon ouvert (écrire) : rien ne dépasse');
  await p.click('[data-scratch-draw]');
  ok((await overflow(p)).length === 0, 'brouillon ouvert (dessiner) : rien ne dépasse');
  await p.goto(`${BASE}/eleve/cours/${ids.TG034}/evaluation`);
  // revenir en arrière avant l'évaluation (06/12/2026) : deux petits boutons, jamais pleine largeur sur téléphone
  const back = await p.locator('[data-step-back-nav] a').evaluateAll(as => as.map(a => { const r = a.getBoundingClientRect(); return { t: a.textContent, h: r.height, w: r.width, vw: innerWidth }; }));
  if (await p.locator('[role=timer]').count()) ok(back.length === 0, 'évaluation commencée : pas de retour en arrière');
  else ok(back.length === 2 && back.every(b => b.h <= 44 && b.w < b.vw * 0.6), `avant l’évaluation : « Relire la leçon » et « Refaire des exercices », petits boutons (${back.map(b => Math.round(b.w) + '×' + Math.round(b.h)).join(', ')})`);
  if (await p.locator('button:has-text("Commencer")').count()) { await p.click('[data-eval-start]'); await p.click('[data-dialog-ok]'); await p.waitForSelector('[role=timer]'); }
  await p.waitForTimeout(900);
  let o = await overflow(p); ok(o.length === 0, `évaluation (TG034) : rien ne dépasse${o.length ? ' — ' + o.join(' ; ') : ''}`);
  const t = await traps(p); ok(t.length === 0, `évaluation (TG034) : le doigt fait défiler partout${t.length ? ' — piège : ' + t.join(' ; ') : ''}`);
  if (dev === 'Pixel 7') { const d = await swipe(p); ok(d > 100, `évaluation : un geste du doigt sur une question fait défiler (${Math.round(d)} px)`); }
  // pendant une évaluation, révision et entraînement renvoient vers elle (RM-EVA-017) : on la retire pour les mesurer
  await sql`delete from eval_attempts where status = 'in_progress'`;
  await p.goto(BASE + '/eleve/revision'); await p.waitForTimeout(900);
  o = await overflow(p); ok(o.length === 0, `révision du jour : rien ne dépasse${o.length ? ' — ' + o.join(' ; ') : ''}`);
  await p.goto(`${BASE}/eleve/cours/${ids.TG037}/entrainement`); await p.waitForTimeout(900);
  o = await overflow(p); ok(o.length === 0, `« M’entraîner » : rien ne dépasse${o.length ? ' — ' + o.join(' ; ') : ''}`);
  await p.context().close();
}

console.log('2. En-tête de séance compact (iPhone 13)');
const el = await phone('iPhone 13');
const [{ title: t38 }] = await sql`select title from courses where id = ${ids.TG038}`;
await el.goto(`${BASE}/eleve/cours/${ids.TG038}/lecon`);
const head = await el.locator('[data-work-head]').evaluate(h => {
  const r = h.getBoundingClientRect(), t = h.querySelector('h1').getBoundingClientRect();
  const lbl = h.querySelector('.lbl');
  return { h: r.height, right: Math.max(...[...h.querySelectorAll('*')].map(x => x.getBoundingClientRect().right)), vw: document.documentElement.clientWidth,
    titleH: t.height, kicker: lbl ? getComputedStyle(lbl).display : 'none', tip: h.querySelector('[data-tip] h1')?.closest('[data-tip]')?.getAttribute('data-tip'),
    status: h.querySelector('.work-status')?.getAttribute('data-tip'), statusW: h.querySelector('.work-status')?.getBoundingClientRect().width };
});
ok(head.h <= HEAD_MAX, `un seul bloc compact : ${Math.round(head.h)} px (≤ ${HEAD_MAX})`);
ok(head.right <= head.vw + 1, `tout tient dans la largeur (${Math.round(head.right)} ≤ ${head.vw})`);
ok(head.titleH <= 30 && head.kicker === 'none', 'titre sur une ligne, matière cachée');
ok(head.tip === `${t38} · ① Leçon`, `titre entier en infobulle (« ${head.tip} »)`);
ok(head.status === 'Temps de travail compté' && head.statusW <= 24, '« Temps de travail compté » : une pastille, texte en infobulle');
ok(await el.locator('a:has-text("Quitter")').isVisible() && await el.locator('[data-skip]').isVisible() && await el.locator('[data-pause-open]').isVisible(), '« ‹ », « Pause » et « Passer cette leçon » restent à portée de doigt');

console.log('3. Champ maths : clavier du téléphone, barre d’espace');
await el.goto(`${BASE}/eleve/cours/${ids.TG035}/exercices`);
const mf = el.locator('[data-math-field]').first();
await mf.waitFor();
const qid = await mf.getAttribute('data-math-field');
await mf.tap();
await el.waitForTimeout(700);
const kb = await mf.evaluate(f => ({ policy: f.mathVirtualKeyboardPolicy, inputmode: f.shadowRoot.querySelector('[part=keyboard-sink]').getAttribute('inputmode'),
  vk: !!document.querySelector('.ML__keyboard.is-visible'), toggle: [...f.shadowRoot.querySelectorAll('[part=virtual-keyboard-toggle], [part=menu-toggle]')].some(x => getComputedStyle(x).display !== 'none') }));
ok(kb.policy === 'manual' && !kb.vk && !kb.toggle, 'clavier virtuel de MathLive : jamais ouvert, ni bouton ni menu');
ok(kb.inputmode === 'text', 'le champ ouvre le clavier du téléphone (inputmode text)');
await el.keyboard.type('3'); await el.keyboard.press('Space'); await el.keyboard.type('cm');
await el.waitForTimeout(1800);
let [sub] = await sql`select answers from exercise_submissions where student_id = ${st.id} and course_id = ${ids.TG035}`;
ok(sub.answers[qid] === '3 cm', `barre d’espace : réponse enregistrée « ${sub.answers[qid]} » (attendu « 3 cm »)`);
await mf.evaluate(f => f.setValue('')); await mf.tap();
await el.keyboard.type('12 345 + x y');
await el.waitForTimeout(1800);
[sub] = await sql`select answers from exercise_submissions where student_id = ${st.id} and course_id = ${ids.TG035}`;
ok(sub.answers[qid] === '12 345 + x y', `espaces tapées gardées, une seule à chaque fois (« ${sub.answers[qid]} »)`);
await mf.evaluate(f => f.setValue('')); await mf.tap();
await el.keyboard.type('3 cm'); await el.waitForTimeout(1800);
await el.reload(); await el.locator('[data-math-field]').first().waitFor(); await el.waitForTimeout(500);
ok(await el.locator('[data-math-field]').first().evaluate(f => f.getValue('ascii-math').includes(' ')), 'réponse rechargée : l’espace est toujours là');

// touches « ← » « → » (06/12/2026) : le clavier du téléphone n'a pas de flèches, on restait coincé dans un dénominateur
const AV = '[data-math-answer] [data-math-key^="Avancer"]';
const mk = n => el.locator(`[data-math-answer] [data-math-key^="${n}"]`).first().tap();
const mf3 = el.locator('[data-math-field]').first();
await mf3.evaluate(f => f.setValue('')); await mf3.tap(); await el.waitForTimeout(400);
await el.keyboard.type('3'); await mk('Fraction'); await el.keyboard.type('4');
ok(await el.locator(AV).first().evaluate(b => b.classList.contains('btn-primary')), 'dans la fraction : la touche « → » est mise en avant');
await mk('Avancer'); await el.keyboard.type('+1'); await el.waitForTimeout(200);
ok(!(await el.locator(AV).first().evaluate(b => b.classList.contains('btn-primary'))), 'sorti de la fraction : « → » redevient normale');
await el.waitForTimeout(1800);
[sub] = await sql`select answers from exercise_submissions where student_id = ${st.id} and course_id = ${ids.TG035}`;
ok(sub.answers[qid] === '3/4+1', `fraction puis « → » puis « +1 » : « ${sub.answers[qid]} » (attendu « 3/4+1 », pas 3/(4+1))`);
await mf3.evaluate(f => f.setValue('')); await mf3.tap(); await el.waitForTimeout(400);
await el.keyboard.type('x'); await mk('Puissance'); await el.keyboard.type('2'); await mk('Avancer'); await el.keyboard.type('+'); await mk('Racine'); await el.keyboard.type('9'); await mk('Avancer'); await el.keyboard.type('-1');
await el.waitForTimeout(1800);
[sub] = await sql`select answers from exercise_submissions where student_id = ${st.id} and course_id = ${ids.TG035}`;
ok(sub.answers[qid] === 'x^2+√(9)-1' || sub.answers[qid] === 'x^2+√9-1', `puissance et racine avec « → » : « ${sub.answers[qid]} »`);

console.log('4. Clavier ouvert (écran réduit à 390 × 450, comme Android)');
await el.setViewportSize({ width: 390, height: 450 });
await el.locator('main').evaluate(m => { m.scrollTop = 0; });
const mf2 = el.locator('[data-math-field]').first();
await mf2.tap(); await el.waitForTimeout(800);
const vis = await mf2.evaluate(f => {
  const keys = f.closest('[data-math-answer]').getBoundingClientRect(), q = f.closest('section').getBoundingClientRect();
  const sticky = document.querySelector('main .sticky')?.getBoundingClientRect();
  return { kb: document.documentElement.dataset.kb, tab: getComputedStyle(document.querySelector('.tabbar')).display, bar: getComputedStyle(document.querySelector('.mobile-bar')).display,
    qTop: q.top, keysBottom: keys.bottom, h: innerHeight, stickyBottom: sticky ? sticky.bottom : 0 };
});
ok(vis.kb === '1' && vis.tab === 'none' && vis.bar === 'none', 'champ actif : barre d’onglets et barre du haut effacées');
const keysIn = await mf2.evaluate(f => { const bar = f.closest('[data-math-answer]').querySelector('.math-keys').getBoundingClientRect();
  return [...f.closest('[data-math-answer]').querySelectorAll('[data-math-key]')].map(k => k.getBoundingClientRect()).filter(r => r.left >= bar.left - 1 && r.right <= bar.right + 1 && r.width >= 36 && r.height >= 36).length; });
const nKeys = await el.locator('[data-math-answer]').first().locator('[data-math-key]').count();
ok(keysIn === nKeys && nKeys === 14, `clavier ouvert : les ${nKeys} touches maths toutes visibles (${keysIn}), au moins 36 px, rien de caché sur le côté`);
ok(vis.qTop >= vis.stickyBottom - 1 && vis.keysBottom <= vis.h, `question (haut ${Math.round(vis.qTop)} px) et champ avec ses touches (bas ${Math.round(vis.keysBottom)} px) visibles au-dessus du clavier (${vis.h} px)`);
await el.locator('main h2, main .lbl').first().evaluate(() => document.activeElement?.blur());
await el.waitForTimeout(500);
ok(!(await el.evaluate(() => document.documentElement.dataset.kb)) && await el.locator('.tabbar').isVisible(), 'champ quitté : la barre d’onglets revient');

console.log('5. Brouillon : la barre d’espace marche aussi');
await el.setViewportSize({ width: 390, height: 844 });
await el.click('[data-scratch-open]');
const ta = el.locator('[data-scratch-text]').first();
await ta.tap(); await el.keyboard.type('a b');
ok((await ta.inputValue()).endsWith('a b'), 'brouillon : « a b » tapé avec l’espace');

ok(errs.length === 0, 'aucune erreur de page ni fenêtre native' + (errs.length ? ' : ' + errs.join(' | ') : ''));
await b.close(); await sql.end();
console.log('OK');
