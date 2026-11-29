// Apprentissage ciblé (maquette validée le 29/11/2026) : questions « à revoir », compétences mesurées, petit entraînement.
// Cours TG034 (maths, réponses numériques au clavier mathématique). Valeurs attendues calculées à la main (voir le tableau en bas).
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-apprentissage.mjs
import { createRequire } from 'node:module';
import { fillAnswer as typeAnswer } from './lib-answer.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
const txt = async (p, s) => (await p.locator(s).first().innerText()).replace(/\s+/g, ' ').trim();

const REL = 'm3-relatifs-operations';
const [st] = await sql`select id from students limit 1`;
await sql`update students set level_code = 'troisieme-generale' where id = ${st.id}`;
await sql`update student_years set level_code = 'troisieme-generale' where student_id = ${st.id}`;
const [c] = await sql`select c.id, c.title, v.id as version_id, v.document as doc from courses c join course_versions v on v.course_id = c.id and v.status = 'published' where c.code = 'TG034'`;
const doc = c.doc;
const exQ = id => doc.exercises.items.find(q => q.id === id);
const good = q => q.type === 'numeric' ? String(q.answer).replace('.', ',') : q.type === 'short' ? q.answer[0] : String(q.answer);
await sql`insert into course_progress (student_id, course_id, lesson_done_at) values (${st.id}, ${c.id}, now() - interval '1 day')`;
// une séance d'il y a 70 jours (hors des 60 jours des compétences), toutes les réponses fausses : toutes les questions de la banque
// y sont « déjà vues » sauf ex7, ex10 et cp:0:0, que l'entretien prendra donc (les moins récemment vues)
const oldKeys = [...doc.exercises.items.map(q => `ex:${q.id}`).filter(k => k !== 'ex:ex7' && k !== 'ex:ex10'),
  ...doc.lesson.parts.flatMap((p, i) => (p.checkpoint?.variants ?? []).map((_, j) => `cp:${i}:${j}`)).filter(k => k !== 'cp:0:0')];
const [old] = await sql`insert into review_sessions (student_id, questions, created_at, finished_at)
  values (${st.id}, ${sql.json(oldKeys.map(key => ({ course_id: c.id, version_id: c.version_id, key })))}, now() - interval '70 days', now() - interval '70 days') returning id`;
for (const [idx, key] of oldKeys.entries()) await sql`insert into review_items (session_id, idx, student_id, course_id, key, answer, correct, answered_at)
  values (${old.id}, ${idx}, ${st.id}, ${c.id}, ${key}, 'zzz', false, now() - interval '70 days')`;

const b = await chromium.launch();
const login = async (user, pass, vp) => {
  const p = await (await b.newContext({ viewport: vp })).newPage();
  p.errs = []; p.on('pageerror', e => { if (!/#418/.test(e.message)) p.errs.push(e.message.slice(0, 80)); }); p.on('dialog', d => { p.errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', user); await p.fill('input[name=password]', pass);
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
  return p;
};
const el = await login('lea', 'lea-test-1234', { width: 390, height: 844 });
const targets = () => sql`select item_key, skill_id, source, source_ref, step, streak, resolved_at,
  ((due_at at time zone 'Europe/Paris')::date - (now() at time zone 'Europe/Paris')::date)::int as days, (due_at at time zone 'Europe/Paris')::time = '00:00' as midnight
  from review_targets where student_id = ${st.id} order by item_key, created_at`;
const openSession = async kind => (await sql`select id, questions from review_sessions where student_id = ${st.id} and kind = ${kind} and finished_at is null order by created_at desc limit 1`)[0];
// répond à la question affichée d'une séance (juste ou faux), d'après la clé de la banque
const answerShown = async (s, right) => {
  await el.waitForSelector('[data-review-q]');
  const idx = Number(await el.locator('[data-review-q]').getAttribute('data-review-q'));
  const key = s.questions[idx].key;
  const q = key.startsWith('ex:') ? exQ(key.slice(3)) : (() => { const [, i, j] = key.split(':').map(Number); const v = doc.lesson.parts[i].checkpoint.variants[j]; return { type: 'qcm', answer: v.answer, options: v.options }; })();
  const r = typeof right === 'function' ? right(key) : right;
  if (q.type === 'qcm') await el.click(`[data-option="${r ? q.answer : (q.answer + 1) % q.options.length}"]`);
  else { await el.fill('input[aria-label="Ta réponse"]', r ? good(q) : '999'); await el.click('button:has-text("Valider")'); }
  await el.waitForSelector(`[data-review-result="${r ? 'juste' : 'faux'}"]`);
  return { idx, key };
};
const runSession = async (s, right) => { const seen = []; for (let n = 0; n < s.questions.length; n++) { seen.push(await answerShown(s, right)); await el.click('[data-review-next]'); } return seen; };

console.log('1. Exercices : ex1 et ex2 faux (nombres relatifs), le reste juste');
await el.goto(`${BASE}/eleve/cours/${c.id}/exercices`);
for (const tab of await el.locator('[role=tab]').all()) {
  await tab.click();
  for (const q of doc.exercises.items) {
    if (!await el.locator(`[aria-label="Ta réponse à ${q.id}"], input[name="${q.id}"]`).first().isVisible().catch(() => false)) continue;
    if (q.type === 'qcm') await el.locator(`input[name="${q.id}"][value="${q.answer}"]`).check();
    else await typeAnswer(el, q.id, q.id === 'ex1' ? '5' : q.id === 'ex2' ? '3' : good(q));
  }
}
await el.waitForTimeout(1200);
await el.click('text=Valider mes réponses et voir les corrigés');
if (await el.locator('button:has-text("Oui, voir les corrigés")').isVisible()) await el.click('button:has-text("Oui, voir les corrigés")');
await el.waitForSelector('text=/Compare avec le corrigé|Score :|Enregistrer mon résultat/');
if (await el.locator('text=Enregistrer mon résultat').isVisible()) await el.click('text=Enregistrer mon résultat');
await el.waitForSelector('text=Score : 8/10');
let t = await targets();
ok(t.length === 2 && t.map(x => x.item_key).join() === 'ex:ex1,ex:ex2', `2 questions « à revoir » : ex1 et ex2 (${t.map(x => x.item_key).join()})`);
ok(t.every(x => x.skill_id === REL && x.source === 'exercices' && x.streak === 0 && x.step === 0 && !x.resolved_at), 'compétence « nombres relatifs », source exercices, série 0');
ok(t.every(x => x.days === 1 && x.midnight), 'dues demain (minuit, heure de Paris)');

console.log('2. Petit entraînement proposé (2 erreurs sur la même compétence), « Plus tard » le cache jusqu’à demain');
await el.goto(`${BASE}/eleve`);
const card = await txt(el, `[data-practice="${REL}"]`);
ok(/petit entraînement · 4 min/i.test(card) && card.includes('Additionner, soustraire, multiplier et diviser des nombres relatifs') && card.includes('4 questions pour t’y remettre. Sans note.'),
  `carte : compétence, 4 questions (4 dans la banque), sans note (« ${card} »)`);
ok(await el.locator('[data-practice-start]').count() === 1 && await el.locator('[data-practice-later]').count() === 1, 'boutons « Commencer » et « Plus tard »');
ok(await el.locator('[data-review-today]').count() === 0, 'pas de révision aujourd’hui (à revoir dû demain)');
await el.click('[data-practice-later]');
await el.waitForSelector('[data-practice]', { state: 'detached' });
const [later] = await sql`select ((until at time zone 'Europe/Paris')::date - (now() at time zone 'Europe/Paris')::date)::int as d from practice_later where student_id = ${st.id} and skill_id = ${REL}`;
ok(later?.d === 1, '« Plus tard » : cachée jusqu’à demain');
await el.reload();
ok(await el.locator('[data-practice]').count() === 0, 'toujours cachée après rechargement');

console.log('3. Le lendemain : les 2 questions « à revoir » d’abord, avec leur pastille, puis 3 d’entretien');
await sql`update review_targets set due_at = now() - interval '1 minute' where student_id = ${st.id}`;
await sql`update review_schedule set due_at = now() - interval '1 minute' where student_id = ${st.id} and course_id = ${c.id}`;
await el.goto(`${BASE}/eleve`);
const today = await txt(el, '[data-review-today]');
ok(today.includes('2 questions à revoir · ratées récemment') && today.includes('3 questions d’entretien · pour ne pas oublier'), `accueil : 2 à revoir, 3 d’entretien (« ${today} »)`);
await el.click('[data-review-today] a:has-text("Commencer")'); await el.waitForURL(/\/eleve\/revision/);
const s1 = await openSession('revision');
ok(s1.questions.length === 5 && s1.questions.slice(0, 2).every(q => q.bucket === 'cible') && new Set(s1.questions.slice(0, 2).map(q => q.key)).size === 2
  && s1.questions.slice(0, 2).every(q => ['ex:ex1', 'ex:ex2'].includes(q.key)), 'séance : ex1 et ex2 en premier (« à revoir »)');
ok(s1.questions.slice(2).map(q => q.key).sort().join() === 'cp:0:0,ex:ex10,ex:ex7' && s1.questions.slice(2).every(q => q.bucket === 'entretien'), 'puis l’entretien : les 3 questions les moins récemment vues');
ok(s1.questions.every(q => /^(ex|cp):/.test(q.key)), 'aucune question d’évaluation');
const plan = await txt(el, 'section[data-review-plan]');
ok(/aujourd’hui/i.test(plan) && plan.includes('2 questions à revoir') && plan.includes('3 questions d’entretien'), `carte « Aujourd’hui » de la révision (« ${plan} »)`);
ok((await txt(el, '[data-target-pill]')).startsWith('À revoir · Additionner, soustraire'), 'pastille « À revoir · <compétence> » sur la première question');
await runSession(s1, true);
await el.waitForSelector('[data-review-done]');
ok(await el.locator('[data-next="3"]').count() === 1, 'cours 5/5 → prochaine révision dans 3 jours');
t = await targets();
ok(t.every(x => x.streak === 1 && x.step === 1 && x.days === 3 && !x.resolved_at), 'à revoir : 1 bonne réponse → encore à revoir, dans 3 jours');

console.log('4. Deux bonnes réponses de suite : plus « à revoir » ; sans cours dû, la révision ne contient que les questions à revoir');
await sql`update review_targets set due_at = now() - interval '1 minute' where student_id = ${st.id}`;
await sql`update review_sessions set created_at = created_at - interval '1 day' where id = ${s1.id}`;
await sql`update review_results set at = at - interval '1 day' where student_id = ${st.id}`;
const [sch0] = await sql`select step, due_at from review_schedule where student_id = ${st.id} and course_id = ${c.id}`;
await el.goto(`${BASE}/eleve`);
const today2 = await txt(el, '[data-review-today]');
ok(today2.includes('2 questions à revoir') && !today2.includes('entretien'), `accueil : 2 à revoir, pas d’entretien (« ${today2} »)`);
await el.goto(`${BASE}/eleve/revision`);
const s2 = await openSession('revision');
ok(s2.questions.length === 2 && s2.questions.every(q => q.bucket === 'cible' && q.sched === false), 'révision de 2 questions « à revoir », sans le calendrier du cours');
await runSession(s2, true);
await el.waitForSelector('[data-review-done]');
ok(await el.locator('[data-next="cible"]').count() === 1, 'résultat : « questions à revoir », sans date');
t = await targets();
ok(t.length === 2 && t.every(x => x.resolved_at && x.streak === 2), 'ex1 et ex2 : deux bonnes réponses de suite → plus à revoir');
const [sch1] = await sql`select step, due_at from review_schedule where student_id = ${st.id} and course_id = ${c.id}`;
ok(sch1.step === sch0.step && sch1.due_at.getTime() === sch0.due_at.getTime() && (await sql`select count(*)::int as n from review_results where student_id = ${st.id}`)[0].n === 1, 'calendrier du cours et résultats inchangés');

console.log('5. Le lendemain de « Plus tard » : le petit entraînement revient ; ex5 faux, le reste juste');
await sql`update review_sessions set created_at = created_at - interval '1 day' where id = ${s2.id}`;
await sql`update practice_later set until = now() - interval '1 minute' where student_id = ${st.id}`;
await el.goto(`${BASE}/eleve`);
ok(await el.locator(`[data-practice="${REL}"]`).count() === 1, 'carte de nouveau proposée');
await el.click('[data-practice-start]'); await el.waitForURL(/\/rattrapage\?competence=/);
const p1 = await openSession('rattrapage');
ok(p1.questions.length === 4 && p1.questions.map(q => q.key).sort().join() === 'ex:ex1,ex:ex2,ex:ex5,ex:ex8', '4 questions de la compétence (ex1, ex2, ex5, ex8), jamais l’évaluation');
ok(p1.questions.slice(0, 2).map(q => q.key).sort().join() === 'ex:ex5,ex:ex8', 'd’abord celles réussies il y a le plus longtemps (ex5, ex8 : aux exercices ; ex1, ex2 : en révision)');
await runSession(p1, key => key !== 'ex:ex5');
await el.waitForSelector('[data-training-done]');
ok((await txt(el, '[data-training-done]')).includes('3 justes sur 4') && await el.locator('[data-practice-home]').count() === 1, 'fin : 3 justes sur 4, retour à l’accueil');
t = (await targets()).filter(x => !x.resolved_at);
ok(t.length === 1 && t[0].item_key === 'ex:ex5' && t[0].source === 'rattrapage' && t[0].days === 1, 'la réponse fausse du petit entraînement rend ex5 « à revoir » (demain)');
await el.goto(`${BASE}/eleve`);
ok(await el.locator('[data-practice]').count() === 0, 'après le petit entraînement, la carte disparaît (seules les erreurs suivantes comptent)');

console.log('6. Une évaluation ratée rend « à revoir » les questions de la banque qui partagent la compétence');
// variante 0 : q1, q2 (relatifs), q6 (simplifier), q7 (somme des fractions) faux ; le reste juste ; rédigées notées au maximum
const ev = doc.evaluation.variants[0].sections.flatMap(s => s.questions);
const wrong = new Set(['q1', 'q2', 'q6', 'q7']);
const answers = {}, auto = {};
for (const q of ev) {
  if (q.type === 'open') { answers[q.id] = `Réponse rédigée (${q.id}).`; continue; }
  answers[q.id] = wrong.has(q.id) ? (q.type === 'qcm' ? String((q.answer + 1) % q.options.length) : '999') : good(q);
  auto[q.id] = wrong.has(q.id) ? 0 : q.points;
}
const [att] = await sql`insert into eval_attempts (student_id, course_id, version_id, attempt_no, variant, status, started_at, submitted_at, answers, auto_scores)
  values (${st.id}, ${c.id}, ${c.version_id}, 1, 0, 'submitted', now() - interval '30 minutes', now(), ${sql.json(answers)}, ${sql.json(auto)}) returning id`;
const pa = await login('parent@test.local', 'parent-test-1234', { width: 1280, height: 720 });
await pa.goto(`${BASE}/parent/copies/${att.id}`);
for (const q of ev.filter(q => q.type === 'open')) await pa.fill(`input[name="p_${q.id}"]`, String(q.points).replace('.', ','));
await pa.click('button:has-text("Valider la note")');
await pa.click('[data-dialog-ok]');
await pa.waitForURL(/a-faire/);
const [g] = await sql`select status, final_score::float as n from eval_attempts where id = ${att.id}`;
ok(g.status === 'graded' && g.n === 15.5, `copie notée 15,5/20 (20 − 1 − 1 − 1 − 1,5 ; ${g.n})`);
t = (await targets()).filter(x => !x.resolved_at);
const byKey = Object.fromEntries(t.map(x => [x.item_key, x]));
ok(t.map(x => x.item_key).sort().join() === 'ex:ex1,ex:ex2,ex:ex3,ex:ex4,ex:ex5,ex:ex6,ex:ex8,ex:ex9', `à revoir : ex1, ex2, ex5, ex8 (relatifs), ex3 (simplifier), ex4, ex6, ex9 (somme) (${t.map(x => x.item_key).join()})`);
ok(t.every(x => x.source === 'evaluation' && x.source_ref === att.id), 'source : la copie');
ok(byKey['ex:ex3'].skill_id === 'm3-fractions-simplifier' && byKey['ex:ex6'].skill_id === 'm3-fractions-somme' && byKey['ex:ex8'].skill_id === REL, 'compétence partagée enregistrée (ex6 : somme, pas priorités)');
ok(!t.some(x => x.item_key.startsWith('ev:') || /^ex:q/.test(x.item_key)), 'aucune question d’évaluation à revoir (elle doit rester inconnue)');
console.log('   au plus 3 questions « à revoir » par jour');
await sql`update review_targets set due_at = now() - interval '1 minute' where student_id = ${st.id} and resolved_at is null`;
await sql`update review_sessions set created_at = created_at - interval '1 day' where student_id = ${st.id} and kind = 'revision'`;
await el.goto(`${BASE}/eleve/revision`);
const s3 = await openSession('revision');
ok(s3.questions.length === 3 && s3.questions.every(q => q.bucket === 'cible'), `8 questions dues : la révision du jour en prend 3 (${s3.questions.length})`);
await sql`delete from review_sessions where id = ${s3.id}`;
await el.goto(`${BASE}/eleve`);
ok(await el.locator(`[data-practice="${REL}"]`).count() === 1, 'deux nouvelles erreurs (q1, q2) après le petit entraînement : la carte revient');

console.log('7. Compétences (parent) : valeurs calculées à la main');
// Réponses comptées (60 jours, premier essai, questions corrigées par la plateforme ; la séance d'il y a 70 jours ne compte pas) :
//  relatifs   : exercices ex1✗ ex2✗ ex5✓ ex8✓ (2/4) · révisions ex1✓ ex2✓ ex1✓ ex2✓ (4/4) · petit entr. ex5✗ ex8✓ ex1✓ ex2✓ (3/4)
//               · évaluation q1✗ q2✗ q3✓ q4✓ q5✓ (3/5)                       → 12 / 17 = 70,6 % → à revoir
//  produit    : exercices ex6 ex7 ex8 ex10 (4/4) · révision ex7 ex10 (2/2) · petit entr. ex8 (1/1) · évaluation q8 q9 (2/2) → 9 / 9 → réussie
//  priorités  : exercices ex5 ex6 (2/2) · petit entr. ex5✗ (0/1) · évaluation q5 (1/1)                  → 3 / 4 → gris
//  simplifier : exercices ex3 (1/1) · évaluation q6✗ q8 q9 (2/3)                                       → 3 / 4 → gris
//  somme      : exercices ex4 ex6 ex9 (3/3) · évaluation q7✗ (0/1)                                     → 3 / 4 → gris
//  problème   : exercices ex9 ex10 (2/2) · révision ex10 (1/1) · évaluation q11 (1/1) ; q12, q13 rédigées → 4 / 4 → gris
const expected = { [REL]: ['12 / 17', 'a_revoir', 'exercices 4 · révisions 4 · petits entraînements 4 · évaluations 5'],
  'm3-fractions-produit-quotient': ['9 / 9', 'reussie', 'exercices 4 · révisions 2 · petits entraînements 1 · évaluations 2'],
  'm3-priorites': ['3 / 4', 'peu', 'exercices 2 · petits entraînements 1 · évaluations 1'], 'm3-fractions-simplifier': ['3 / 4', 'peu', 'exercices 1 · évaluations 3'],
  'm3-fractions-somme': ['3 / 4', 'peu', 'exercices 3 · évaluations 1'], 'm3-fractions-probleme': ['4 / 4', 'peu', 'exercices 2 · révisions 1 · évaluations 1'] };
const checkSkills = async (exp, label) => {
  await pa.goto(`${BASE}/parent/bilan?onglet=competences`);
  const tabs = await pa.locator('[data-bilan-tabs] a').evaluateAll(xs => xs.map(x => x.getAttribute('data-tab')));
  if (label === 'avant') ok(tabs[0] === 'matieres' && tabs[1] === 'competences', 'onglet « Compétences » juste après « Matières »');
  ok(await pa.locator('[data-skill-subject="Mathématiques"] [data-skill]').count() === Object.keys(exp).length, `${Object.keys(exp).length} compétences en mathématiques`);
  for (const [id, [count, state, src]] of Object.entries(exp)) {
    const row = pa.locator(`[data-skill-subject="Mathématiques"] [data-skill="${id}"]`);
    const got = [await txt(row, '[data-skill-count]'), await row.getAttribute('data-state'), await row.getAttribute('data-tip')];
    ok(got[0] === count && got[1] === state && got[2].includes(src), `${id} : ${count}, ${state}, « ${src} » (${got.join(' | ')})`);
  }
};
await checkSkills(expected, 'avant');
ok((await txt(pa, `[data-skill="${REL}"] [data-skill-last]`)) === 'aujourd’hui', 'dernière fois : aujourd’hui');
const legend = await pa.locator('[data-skills-legend]').getAttribute('data-tip');
ok(legend.includes('60 derniers jours') && legend.includes('premier essai') && legend.includes('tous ses points') && legend.includes('80 %') && legend.includes('5 réponses'), 'légende : période, premier essai, tous les points, 80 %, 5 réponses');
ok(!/moyenne|score global/i.test(await txt(pa, '[data-skills]')), 'aucun score global');

console.log('8. « Faire refaire » : la copie ne compte plus (compétences, à revoir)');
await pa.goto(`${BASE}/parent/copies/${att.id}`);
await pa.click('[data-redo="possible"] summary');
await pa.click('[data-redo-form] button[type=submit]'); await pa.waitForSelector('[data-redo="demande"]');
ok((await sql`select count(*)::int as n from review_targets where source_ref = ${att.id} and resolved_at is null`)[0].n === 0, 'questions « à revoir » de cette copie retirées');
await checkSkills({ ...expected, [REL]: ['9 / 12', 'a_revoir', 'exercices 4 · révisions 4 · petits entraînements 4'], 'm3-fractions-produit-quotient': ['7 / 7', 'reussie', 'exercices 4 · révisions 2 · petits entraînements 1'],
  'm3-priorites': ['2 / 3', 'peu', 'exercices 2 · petits entraînements 1'], 'm3-fractions-simplifier': ['1 / 1', 'peu', 'exercices 1'], 'm3-fractions-somme': ['3 / 3', 'peu', 'exercices 3'], 'm3-fractions-probleme': ['3 / 3', 'peu', 'exercices 2 · révisions 1'] }, 'après');
await el.goto(`${BASE}/eleve`);
ok(await el.locator('[data-practice]').count() === 0, 'sans la copie, plus de nouvelle erreur : pas de carte');

console.log('9. Activité du parent');
await pa.goto(`${BASE}/parent/journal`);
const act = (await pa.locator('main').evaluate(e => e.textContent)).replace(/\s+/g, ' ');
ok(act.includes('petit entraînement (sans note)') && act.includes('3 justes sur 4'), 'Activité : « petit entraînement (sans note) », 3 justes sur 4');
for (const x of [el, pa]) ok(x.errs.length === 0, `aucune erreur JS ni fenêtre native (${x.errs.join(' | ')})`);
await b.close(); await sql.end();
console.log('\nApprentissage ciblé : OK');
