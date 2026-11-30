// Le prénom de l'élève écrit joliment (maquette validée le 30/11/2026, RM-AFF-015) : à la place du carré à l'initiale dans la barre
// du haut, en grand sur l'accueil, trois écritures au choix dans « Mon espace » (calligraphie par défaut), choix gardé après
// rechargement, rien ne dépasse sur téléphone (390 px), prénom long coupé par « … » avec le prénom entier en infobulle.
// Prérequis : tests/reset-db.sh puis `node scripts/seed.mjs`. Usage : BASE=… DATABASE_URL=… node tests/e2e-prenom.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };

const [st] = await sql`select s.id, s.first_name from students s join users u on u.id = s.user_id where u.login = 'lea'`;
ok(!!st, 'élève « lea » trouvée');
const first = st.first_name;
await sql`update students set settings = settings - 'name_style' where id = ${st.id}`;

const b = await chromium.launch();
const errs = [];
const open = async (viewport) => {
  const p = await (await b.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 })).newPage();
  p.on('pageerror', e => { if (!/#418/.test(e.message)) errs.push(`${p.url()} : ${e.message.slice(0, 100)}`); });
  p.on('dialog', d => { errs.push('fenêtre native'); d.dismiss(); });
  await p.goto(BASE + '/connexion'); await p.fill('input[name=login]', 'lea'); await p.fill('input[name=password]', 'lea-test-1234');
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
  return p;
};
// barre visible selon la largeur : barre latérale (grand écran) ou barre du haut (téléphone)
const barSel = w => w >= 1024 ? '.sidebar [data-student-name="bar"]' : '.mobile-bar [data-student-name="bar"]';
const look = (p, sel) => p.$eval(sel, e => {
  const t = e.querySelector('.sname-text'), cs = getComputedStyle(t);
  return { text: t.textContent, style: e.getAttribute('data-name-style'), font: cs.fontFamily, size: parseFloat(getComputedStyle(e).fontSize),
    color: cs.color, bg: cs.backgroundImage, clip: cs.webkitBackgroundClip || cs.backgroundClip, shadow: cs.textShadow, tip: e.getAttribute('data-tip'),
    cut: t.scrollWidth > t.clientWidth + 1 };
});
const overflow = p => p.evaluate(() => {
  const vw = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > vw + 1) out.push(`page ${document.documentElement.scrollWidth} > ${vw}`);
  const bar = document.querySelector('.mobile-bar');
  if (bar) for (const e of bar.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && r.right > vw + 1) out.push(`${e.tagName}.${e.className} → ${Math.round(r.right)}`); }
  const hello = document.querySelector('[data-home-hello]');
  if (hello && hello.getBoundingClientRect().right > vw + 1) out.push('accueil : prénom trop large');
  return out;
});

// 1. Grand écran : prénom dans la barre (plus de carré à l'initiale), écriture par défaut, en grand sur l'accueil
const p = await open({ width: 1280, height: 800 });
await p.goto(BASE + '/eleve');
ok(await p.locator('.sidebar .avatar, .mobile-bar .avatar').count() === 0, 'plus de carré à l\'initiale côté élève');
let bar = await look(p, barSel(1280));
ok(bar.text === first && bar.style === 'calligraphie' && /Great Vibes/i.test(bar.font), `barre : « ${bar.text} » en calligraphie (${bar.font.split(',')[0]})`);
ok(bar.bg === 'none' && bar.shadow === 'none' && !/text/.test(bar.clip), 'une couleur pleine : ni dégradé, ni texte en dégradé, ni halo');
let hero = await look(p, '[data-student-name="hero"]');
ok(hero.text === first && hero.style === 'calligraphie' && hero.size >= 56, `accueil : prénom en grand (${hero.size} px)`);
ok(await p.locator('[data-home-hello]').getByText('Bonjour', { exact: true }).count() === 1, 'accueil : « Bonjour » au-dessus du prénom');
ok(hero.color !== bar.color, `couleur du thème sur fond clair (${hero.color}) et sur la barre sombre (${bar.color})`);

// 2. Choisir « Élégant » dans Mon espace : la police change dans la barre et sur l'accueil, et le choix tient
await p.goto(BASE + '/eleve/theme');
ok(await p.locator('[data-name-choice]').count() === 3, 'Mon espace : trois aperçus du prénom');
ok(await p.locator('[data-name-choice] [data-student-name="preview"] .sname-text').first().textContent() === first, 'les aperçus montrent son propre prénom');
ok(await p.locator('[data-name-choice="calligraphie"]').getAttribute('aria-pressed') === 'true', 'calligraphie choisie par défaut');
await p.click('[data-name-choice="elegant"]');
await p.waitForURL(/choisi=1/);
ok(await p.locator('[data-name-choice="elegant"]').getAttribute('aria-pressed') === 'true', 'un appui : « Élégant » choisi');
bar = await look(p, barSel(1280));
ok(bar.style === 'elegant' && /Playfair Display/i.test(bar.font), `barre : police changée (${bar.font.split(',')[0]})`);
ok(await p.locator(`${barSel(1280)} .sname-dot`).count() === 1, 'élégant : petit point doré');
await p.goto(BASE + '/eleve');
hero = await look(p, '[data-student-name="hero"]');
ok(hero.style === 'elegant' && /Playfair Display/i.test(hero.font), 'accueil : police changée');
await p.reload();
ok((await look(p, '[data-student-name="hero"]')).style === 'elegant' && (await look(p, barSel(1280))).style === 'elegant', 'choix gardé après rechargement');
const [{ ns }] = await sql`select settings->>'name_style' as ns from students where id = ${st.id}`;
ok(ns === 'elegant', 'enregistré dans students.settings.name_style');

// 3. Téléphone (390 px) : rien ne dépasse, prénom long coupé par « … » avec le prénom entier en infobulle
const m = await open({ width: 390, height: 844 });
for (const style of ['calligraphie', 'elegant', 'manuscrit']) {
  await sql`update students set settings = settings || ${sql.json({ name_style: style })} where id = ${st.id}`;
  await m.goto(BASE + '/eleve');
  const o = await overflow(m);
  ok(!o.length, `390 px, ${style} : rien ne dépasse${o.length ? ' — ' + o.join(' ; ') : ''}`);
  const h = await m.$eval('[data-home-hello]', e => e.getBoundingClientRect().height);
  ok(h < 130, `390 px, ${style} : accueil compact (${Math.round(h)} px)`);
}
ok(await m.locator('.mobile-bar .sname-star').count() === 1, 'manuscrit : « ✦ » après le prénom');
const long = 'Marie-Alexandrine-Joséphine';
await sql`update students set first_name = ${long} where id = ${st.id}`;
try {
  for (const style of ['calligraphie', 'elegant']) {
    await sql`update students set settings = settings || ${sql.json({ name_style: style })} where id = ${st.id}`;
    await m.goto(BASE + '/eleve');
    const lb = await look(m, barSel(390));
    ok(lb.cut && lb.tip === long, `390 px, ${style} : prénom long coupé par « … », prénom entier en infobulle`);
    const o = await overflow(m);
    ok(!o.length, `390 px, ${style} : prénom long sans débordement${o.length ? ' — ' + o.join(' ; ') : ''}`);
  }
} finally {
  await sql`update students set first_name = ${first}, settings = settings - 'name_style' where id = ${st.id}`;
}

ok(!errs.length, `aucune erreur de page ni fenêtre native${errs.length ? ' — ' + errs.join(' | ') : ''}`);
await b.close(); await sql.end();
console.log('e2e-prenom : OK');
