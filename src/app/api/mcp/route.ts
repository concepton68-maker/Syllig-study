import { NextResponse } from 'next/server';
import { userFromBearer, metadataUrl } from '@/lib/oauth';
import { TOOLS, callTool, MCP_INSTRUCTIONS } from '@/lib/mcp-tools';

// Serveur MCP de Syllig (HTTP « streamable », sans état) : JSON-RPC 2.0 en POST, réponses JSON. Jeton OAuth obligatoire (administrateur).
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const unauthorized = () => new NextResponse(JSON.stringify({ error: 'invalid_token', error_description: 'Connexion requise (compte administrateur).' }), {
  status: 401, headers: { 'content-type': 'application/json', 'www-authenticate': `Bearer resource_metadata="${metadataUrl()}"` } });

async function handle(m: Msg, userId: string): Promise<object | null> {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id ?? null, result });
  const ko = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
  if (m.id === undefined) return null;   // notification (ex. notifications/initialized) : pas de réponse
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion ?? '');
      return ok({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'syllig-study', title: 'Syllig Study — cours', version: '1.0.0' }, instructions: MCP_INSTRUCTIONS });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = String(m.params?.name ?? '');
      if (!TOOLS.some(t => t.name === name)) return ko(-32602, `Outil inconnu : ${name}`);
      try { return ok(await callTool(userId, name, (m.params?.arguments ?? {}) as Record<string, unknown>)); }
      catch (e) { return ok({ content: [{ type: 'text', text: `Erreur : ${(e as Error).message}` }], isError: true }); }
    }
    default: return ko(-32601, `Méthode non prise en charge : ${m.method}`);
  }
}

export async function POST(req: Request) {
  const u = await userFromBearer(req.headers.get('authorization'));
  if (!u) return unauthorized();
  let body: Msg | Msg[];
  try { body = await req.json(); } catch { return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }, { status: 400 }); }
  const out = Array.isArray(body) ? (await Promise.all(body.map(m => handle(m, u.user_id)))).filter(Boolean) : await handle(body, u.user_id);
  if (!out || (Array.isArray(out) && !out.length)) return new NextResponse(null, { status: 202 });
  return NextResponse.json(out);
}
export async function GET(req: Request) {
  if (!(await userFromBearer(req.headers.get('authorization')))) return unauthorized();
  return new NextResponse('Flux serveur non proposé : utilise POST.', { status: 405, headers: { allow: 'POST' } });
}
export const DELETE = GET;
