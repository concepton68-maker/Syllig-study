// Seconde relecture des cours (RM-CRS-024) pour les tests : faux Mistral sur FAKE_AI_PORT qui renvoie un rapport de relecture,
// et clé Mistral enregistrée directement (chiffrée comme le fait src/lib/ai.ts), fonction « relecture_croisee » attribuée à Mistral.
import http from 'node:http';
import crypto from 'node:crypto';

export const crossCalls = [];
/** problèmes à renvoyer pour un cours (selon le texte envoyé) ; par défaut : aucun. */
export const crossRules = { problems: () => [] };
export function startFakeReviewer(port = Number(process.env.FAKE_AI_PORT ?? 3999)) {
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.endsWith('/models')) return json(200, { data: [{ id: 'mistral-large-latest', capabilities: { completion_chat: true } }] });
      if (!req.url.endsWith('/chat/completions')) return json(404, {});
      const b = JSON.parse(body || '{}');
      const sys = b.messages?.[0]?.content ?? '', user = b.messages?.[1]?.content ?? '';
      if (!sys.includes('relecteur et inspecteur')) return json(200, { choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] });
      crossCalls.push({ sys, user, model: b.model });
      const problemes = crossRules.problems(user);
      const out = { verdict: problemes.some(p => p.gravite !== 'mineur') ? 'a_corriger' : 'publiable', synthese: problemes.length ? 'Seconde relecture : problèmes.' : 'Seconde relecture : rien à redire.', problemes, points_forts: ['Clair'] };
      json(200, { choices: [{ message: { role: 'assistant', content: JSON.stringify(out) }, finish_reason: 'stop' }] });
    });
  });
  srv.listen(port);
  return srv;
}
const seal = (plain, url) => {
  const key = crypto.createHash('sha256').update(`syllig-ia|${url}`).digest();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
};
/** Clé Mistral (fausse) + seconde relecture confiée à Mistral ; garde les autres réglages. */
export async function configureCrossReview(sql, url = process.env.DATABASE_URL) {
  const [r] = await sql`select value from app_settings where key = 'ia'`;
  const v = r?.value ?? { providers: {}, tasks: {}, enabled: true, allow_non_eu: false, retention_days: 365, auto_cours: false, custom: {} };
  v.providers = { ...v.providers, mistral: { key_sealed: seal('cle-de-test', url), key_hint: '…test', models: [{ id: 'mistral-large-latest', label: 'mistral-large-latest' }], checked_at: new Date().toISOString() } };
  v.tasks = { ...v.tasks, relecture_croisee: { provider: 'mistral', model: 'mistral-large-latest' } };
  v.enabled = true;
  await sql`insert into app_settings (key, value) values ('ia', ${sql.json(v)}) on conflict (key) do update set value = excluded.value, updated_at = now()`;
}
/** Attend que le circuit ait décidé (il quitte l'étape « vérification »). */
export async function settle(sql, pipelineId, ms = 30_000) {
  const t = Date.now();
  for (;;) {
    const [p] = await sql`select status from course_pipelines where id = ${pipelineId}`;
    if (p?.status !== 'verification' || Date.now() - t > ms) return p?.status;
    await new Promise(r => setTimeout(r, 250));
  }
}
