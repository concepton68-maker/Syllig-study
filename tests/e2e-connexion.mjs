// Page de connexion (maquette du 30/11/2026) : écran partagé, « Voir » / « Masquer », « Rester connecté sur cet appareil »
// (RM-CPT-002), retour `suite` vers l'autorisation du connecteur, téléphone sans débordement, aucun dégradé.
// Prérequis : tests/reset-db.sh. Usage : BASE=… DATABASE_URL=… node tests/e2e-connexion.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');

const BASE = process.env.BASE ?? 'http://127.0.0.1:3100';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const ok = (c, m) => { if (!c) { console.error('ÉCHEC :', m); process.exit(1); } console.log('  ✓', m); };
await sql`delete from login_attempts`;

const b = await chromium.launch();
const errs = [];
const page = async (opts = { viewport: { width: 1440, height: 900 } }) => {
  const ctx = await b.newContext(opts); const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message.slice(0, 100))); p.on('dialog', d => { errs.push('fenêtre native : ' + d.message()); d.dismiss(); });
  return p;
};
const fill = async (p, l, pw) => { await p.fill('input[name=login]', l); await p.fill('input[name=password]', pw); };

console.log('1. La page');
const p = await page();
await p.goto(BASE + '/connexion');
const text = await p.locator('body').innerText();
ok(/Comprendre\.\s*S’entraîner\.\s*Progresser/.test(text), 'accroche « Comprendre. S’entraîner. Progresser. »');
ok(await p.locator('h1', { hasText: 'Connexion' }).isVisible() && await p.locator('input[name=login]').isVisible() && await p.locator('input[name=password]').isVisible(), 'titre et formulaire');
ok(await p.locator('label[for=login]').count() === 1 && await p.locator('label[for=password]').count() === 1, 'vrais libellés des champs');
ok(text.includes('Un suivi des progrès accessible aux parents.') && text.includes('Collège et lycée · Programmes officiels'), 'moitié gauche complète sur ordinateur');
ok(!/\b\d+\.\d{2}\b/.test(text) && !/version/i.test(text), 'aucun numéro de version');
ok(await p.locator('[data-remember]').isVisible() && text.includes('Rester connecté sur cet appareil'), 'case « Rester connecté sur cet appareil »');

console.log('2. Aucun dégradé');
const grads = await p.evaluate(() => [...document.querySelectorAll('*')].flatMap(e => {
  const s = getComputedStyle(e); return [s.backgroundImage, s.background, s.borderImageSource].filter(v => /gradient/i.test(v)).map(() => e.tagName + '.' + e.className);
}));
ok(grads.length === 0, 'aucun « gradient » dans les fonds calculés' + (grads.length ? ' : ' + grads.slice(0, 3).join(', ') : ''));

console.log('3. Voir / Masquer');
const pw = p.locator('input[name=password]'), tog = p.locator('[data-toggle-password]');
ok(await pw.getAttribute('type') === 'password' && (await tog.innerText()).trim() === 'Voir' && await tog.getAttribute('aria-label') === 'Afficher le mot de passe', 'mot de passe masqué au départ');
await tog.click();
ok(await pw.getAttribute('type') === 'text' && (await tog.innerText()).trim() === 'Masquer' && await tog.getAttribute('aria-pressed') === 'true', '« Voir » affiche le mot de passe');
await tog.click();
ok(await pw.getAttribute('type') === 'password', '« Masquer » le cache à nouveau');

console.log('4. Mauvais mot de passe');
await fill(p, 'lea', 'pas-le-bon');
await p.click('button[type=submit]');
await p.waitForSelector('form [role=alert]');
ok((await p.locator('form [role=alert]').innerText()).includes('Identifiant ou mot de passe incorrect.'), 'message d’erreur');
ok(new URL(p.url()).pathname === '/connexion', 'reste sur la page de connexion');

console.log('5. Durée de la session');
await fill(p, 'lea', 'lea-test-1234');
await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/connexion'));
let c = (await p.context().cookies()).find(k => k.name === 'ss_session');
ok(c && c.expires === -1 && c.httpOnly && c.sameSite === 'Lax', 'case décochée : cookie de session (sans date), httpOnly, SameSite=Lax');
let [s] = await sql`select extract(epoch from expires_at - now())::int as left from auth_sessions s join users u on u.id = s.user_id where u.login = 'lea' order by s.expires_at desc limit 1`;
ok(s.left > 11.9 * 3600 && s.left <= 12 * 3600, 'case décochée : session bornée à 12 h en base');

const q = await page();
await q.goto(BASE + '/connexion'); await fill(q, 'parent@test.local', 'parent-test-1234');
await q.check('[data-remember]');
await q.click('button[type=submit]'); await q.waitForURL(u => !u.pathname.startsWith('/connexion'));
c = (await q.context().cookies()).find(k => k.name === 'ss_session');
const days = (c.expires - Date.now() / 1000) / 86400;
ok(c && c.httpOnly && days > 29.9 && days <= 30.01, `case cochée : cookie de 30 jours (${days.toFixed(2)} j)`);
[s] = await sql`select extract(epoch from expires_at - now())::int as left from auth_sessions s join users u on u.id = s.user_id where u.login = 'parent@test.local' order by s.expires_at desc limit 1`;
ok(s.left > 29.9 * 86400, 'case cochée : 30 jours en base');

console.log('6. Retour « suite » (autorisation du connecteur Claude)');
const reg = await (await fetch(`${BASE}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }) })).json();
const auth = `/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', state: 'z', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256', scope: 'cours' })}`;
const a = await page();
await a.goto(BASE + auth); await a.waitForURL(/connexion\?suite=/);
await fill(a, 'admin@test.local', 'admin-test-1234'); await a.click('button[type=submit]');
await a.waitForSelector('[data-oauth-allow]');
ok(new URL(a.url()).pathname === '/oauth/authorize', 'après connexion, retour à la page d’autorisation');
const ev = await page();
await ev.goto(BASE + '/connexion?suite=' + encodeURIComponent('https://evil.example/'));
ok(await ev.locator('input[name=suite]').count() === 0, 'une adresse de retour extérieure est ignorée');

console.log('7. Téléphone (390 px) et page « Mot de passe oublié »');
for (const path of ['/connexion', '/connexion/oubli', '/connexion/nouveau?token=x']) {
  const t = await page({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await t.goto(BASE + path);
  const m = await t.evaluate(() => {
    const over = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5) && !e.closest('[aria-hidden=true]') && !e.classList.contains('auth-dot') && !e.classList.contains('auth-blob'); });
    const inp = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox])')].map(i => ({ h: i.getBoundingClientRect().height, f: parseFloat(getComputedStyle(i).fontSize) }));
    // RM-AFF-021 : aucune zone ne défile de côté (les disques décoratifs qui dépassent sont coupés, pas défilables)
    const side = [...document.querySelectorAll('body *')].filter(e => e.scrollWidth > e.clientWidth + 1 && (st => /(auto|scroll)/.test(st.overflowX) || /(auto|scroll)/.test(st.overflowY))(getComputedStyle(e)))   // zone que le doigt peut faire défiler.map(e => e.className.toString().slice(0, 40) + ' ' + e.scrollWidth + '>' + e.clientWidth);
    // l'accroche ne laisse jamais son point final seul sur une ligne
    const h = document.querySelector('[data-headline]'), last = h?.lastElementChild;
    const dotAlone = !!last && last.getClientRects().length > 1;
    const pane = document.querySelector('.auth-side'); if (pane) pane.scrollLeft = 500;
    const shifted = pane ? pane.scrollLeft : 0;
    return { side, dotAlone, shifted, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, over: over.map(e => e.tagName + '.' + e.className).slice(0, 3), inp,
      head: !!document.querySelector('[data-headline]')?.getBoundingClientRect().height, lead: document.querySelector('.auth-lead')?.getBoundingClientRect().height ?? 0 };
  });
  ok(m.sw <= 390 && m.over.length === 0, `${path} : rien ne déborde à 390 px` + (m.over.length ? ' : ' + m.over.join(', ') : ''));
  ok(m.shifted === 0, `${path} : la zone du formulaire ne peut pas être décalée de côté`);
  ok(m.side.length === 0, `${path} : aucune zone ne défile de côté` + (m.side.length ? ' : ' + m.side.join(', ') : ''));
  ok(!m.dotAlone, `${path} : « Progresser. » reste sur une ligne`);
  ok(m.sh <= 844, `${path} : la page entière ne défile pas`);
  if (!path.includes('nouveau')) ok(m.inp.length > 0 && m.inp.every(i => i.h >= 48 && i.f >= 16), `${path} : champs d’au moins 48 px, texte en 16 px`);
  ok(m.head && m.lead === 0, `${path} : bandeau compact (accroche seule)`);
}

ok(errs.length === 0, 'aucune erreur de page ni fenêtre native' + (errs.length ? ' : ' + errs.join(' | ') : ''));
await sql`delete from login_attempts`;
await b.close(); await sql.end();
console.log('Connexion : OK');
