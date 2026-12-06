// Trouver et reprendre un cours (maquette validée le 06/12/2026) : « Mes cours » de l'élève (recherche, Matière, État, tous les cours
// en ligne), page d'un cours avec ses trois étapes toujours ouvertes (leçon « conseillé d'abord »), exercices et évaluation
// accessibles sans avoir fini l'étape d'avant, et « Cours » de la fiche enfant côté parent (même recherche, actions groupées).
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-trouver-cours.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale' where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
await sql`update students set settings = settings || '{"eval_requires_approval": false}'::jsonb where id = ${st.id}`;
// un cours en ligne, pas prioritaire et pas encore commencé, cherché par un mot de son titre
const excl = sql`and not (s.id::text in (select jsonb_array_elements_text(coalesce(st.settings->'excluded_subjects', '[]'::jsonb)) from students st where st.id = ${st.id}))`;
const [target] = await sql`select c.id, c.title, s.name as subject from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
  join course_versions v on v.course_id = c.id and v.status = 'published'
  where s.level_code = 'troisieme-generale' and c.id in (select id from live_courses) and c.priority <> 'prioritaire' ${excl} order by c.id desc limit 1`;
ok(!!target, `cours visé : « ${target.title} » (${target.subject})`);
const word = target.title.split(/[\s’',:]+/).filter(w => w.length >= 6).sort((a, b) => b.length - a.length)[0];

const b = await chromium.launch();
const login = async (user, pass, ctx) => {
  const p = await (await b.newContext(ctx)).newPage();
  p.errs = []; p.on('pageerror', e => { if (!/#418/.test(e.message)) p.errs.push(e.message.slice(0, 80)); });
  p.on('dialog', d => { p.errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', user); await p.fill('input[name=password]', pass);
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
  return p;
};
const el = await login('lea', 'lea-test-1234', { ...devices['Pixel 7'] });

console.log('1. Élève › Mes cours : chercher, filtrer');
await el.goto(BASE + '/eleve/parcours'); await el.waitForSelector('[data-filter-count]');
const total = await el.locator('[data-course-item]').count();
const live = (await sql`select count(*)::int as n from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id where s.level_code = 'troisieme-generale' and c.id in (select id from live_courses) ${excl}`)[0].n;
ok(total === live, `tous les cours en ligne sont listés (${total})`);
await el.fill('[data-course-search]', word.toUpperCase());
await el.waitForTimeout(200);
const visible = el.locator('[data-course-item]:visible');
ok(await visible.count() >= 1 && await el.locator(`[data-course-item]:visible a[href="/eleve/cours/${target.id}"]`).count() === 1, `recherche « ${word.toUpperCase()} » (majuscules) : le cours est trouvé`);
ok((await el.locator('[data-filter-count]').innerText()).includes(word.toUpperCase()), 'le nombre de cours trouvés est affiché');
ok(new URL(el.url()).searchParams.get('q') === word.toUpperCase(), 'la recherche est gardée dans l’adresse (retour arrière)');
await el.selectOption('[data-filter-subject]', target.subject);
ok(await el.locator(`[data-course-item]:visible a[href="/eleve/cours/${target.id}"]`).count() === 1, 'filtre Matière : toujours là');
await el.selectOption('[data-filter-state]', 'acquis');
ok(await el.locator('[data-course-item]:visible').count() === 0, 'filtre État « Acquis » : rien (pas encore acquis)');
await el.click('[data-filter-clear]');
ok(await el.locator('[data-course-item]:visible').count() === total, '« Effacer » : toute la liste revient');
const pills = await el.locator('[data-filter-subject], [data-filter-state]').evaluateAll(xs => xs.map(x => x.getBoundingClientRect().height));
ok(pills.every(h => h <= 34), `filtres en petites pastilles (${pills.map(Math.round).join(', ')} px)`);
const wide = await el.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
ok(wide, 'rien de plus large que l’écran');

console.log('2. Ouvrir n’importe quel cours : les trois étapes toujours ouvertes');
await el.goto(`${BASE}/eleve/parcours?q=${encodeURIComponent(word)}`);
await el.locator(`a[href="/eleve/cours/${target.id}"]`).click();
await el.waitForURL(new RegExp(`/eleve/cours/${target.id}$`));
ok(await el.locator('[data-step]').count() === 3, 'trois étapes en haut');
ok((await el.locator('[data-step="lecon"]').innerText()).includes('conseillé d’abord'), 'leçon pas faite : « conseillé d’abord »');
ok(await el.locator('[data-step="lecon"]').getAttribute('aria-current') === 'step', 'la leçon est l’étape conseillée');
const box = await el.locator('[data-steps]').boundingBox();
ok(box.y < 400, `étapes visibles sans défiler au téléphone (haut à ${Math.round(box.y)} px)`);
await el.locator('[data-step="exercices"]').click();
await el.waitForURL(new RegExp(`/eleve/cours/${target.id}/exercices`));
ok(await el.locator('[data-step-back="lecon"]').first().innerText().then(t => t.includes('Lire la leçon')), 'exercices ouverts sans la leçon, lien « Lire la leçon d’abord »');
await el.goto(`${BASE}/eleve/cours/${target.id}`);
await el.locator('[data-step="evaluation"]').click();
await el.waitForURL(new RegExp(`/eleve/cours/${target.id}/evaluation`));
ok(await el.locator('button:has-text("Commencer")').count() === 1, 'évaluation ouverte sans leçon ni exercices : « Commencer » proposé');
ok(await el.locator('[data-step-back-nav]').count() === 1, 'avant de commencer : revenir à la leçon ou aux exercices');

console.log('3. « Faire refaire » : exercices d’abord, toujours exigés');
await sql`insert into course_progress (student_id, course_id, redo_at, redo_after) values (${st.id}, ${target.id}, now(), now())
  on conflict (student_id, course_id) do update set redo_at = now(), redo_after = now()`;
await el.goto(`${BASE}/eleve/cours/${target.id}/evaluation`);
ok(await el.locator('button:has-text("Commencer")').count() === 0 && (await el.locator('main').innerText()).includes('Refais d’abord une série d’exercices'), 'à refaire : l’évaluation attend une série d’exercices');
await sql`update course_progress set redo_at = null, redo_after = null where student_id = ${st.id} and course_id = ${target.id}`;

console.log('4. Accueil : les étapes du cours proposé se touchent');
await el.goto(BASE + '/eleve');
ok(await el.locator('[data-home-step]').count() === 3, 'trois étapes touchables sur l’accueil');

console.log('5. Parent › Cours de l’enfant : même recherche, actions groupées');
await sql`update course_progress set lesson_done_at = now(), mastery = 1 where student_id = ${st.id} and course_id = ${target.id}`;
const pa = await login('parent@test.local', 'parent-test-1234', { ...devices['Pixel 7'] });
await pa.goto(`${BASE}/parent/enfants/${st.id}?onglet=cours`); await pa.waitForSelector('[data-filter-count]');
ok(await pa.locator('[data-filter-state]').inputValue() === 'commences', 'ouvert sur « Commencés »');
ok(await pa.locator('[data-course-item]:visible').count() === 1, 'un seul cours commencé visible');
await pa.selectOption('[data-filter-state]', '');
await pa.fill('[data-course-search]', word);
await pa.waitForTimeout(200);
ok(await pa.locator(`[data-course-item]:visible`).count() >= 1, 'recherche : le cours est trouvé parmi tous les cours');
await pa.locator('form#bulk-cours').getByLabel('Tout sélectionner').check();
const n = await pa.locator('[data-course-item]:visible').count();
await pa.getByRole('button', { name: new RegExp(`À faire en premier \\(${n}\\)`) }).click();
await pa.waitForLoadState('networkidle'); await pa.waitForTimeout(500);
const forced = await sql`select count(*)::int as n from course_progress where student_id = ${st.id} and forced = 'now'`;
ok(forced[0].n === n, `${n} cours « À faire en premier » (seulement les lignes affichées)`);
await pa.goto(`${BASE}/parent/enfants/${st.id}?onglet=cours&etat=en-premier`); await pa.waitForSelector('[data-filter-count]');
await pa.locator('[data-course-item]:visible [aria-label="Autres actions"]').first().click();
await pa.locator('.menu-pop button:has-text("Ordre normal")').click();
await pa.waitForLoadState('networkidle'); await pa.waitForTimeout(500);
ok((await sql`select count(*)::int as n from course_progress where student_id = ${st.id} and forced = 'now'`)[0].n === n - 1, 'menu ⋯ : « Ordre normal » sur une ligne');
ok(await pa.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'parent au téléphone : rien de plus large que l’écran');

ok(el.errs.length === 0 && pa.errs.length === 0, `aucune erreur de page (${[...el.errs, ...pa.errs].join(' | ')})`);
await b.close(); await sql.end();
