import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { sql } from './db';
import { appUrl } from './mailer';

// OAuth 2.1 minimal pour le connecteur Claude (MCP) : inscription dynamique (RFC 7591), autorisation avec PKCE (S256),
// jetons d'accès (1 h) et de renouvellement (30 jours), stockés hachés. Seul un compte administrateur peut autoriser.
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const secret = (n = 32) => randomBytes(n).toString('base64url');
export const ACCESS_S = 3600, REFRESH_DAYS = 30;

/** Adresses de retour acceptées : Claude (claude.ai, claude.com) et les applications locales (Claude Code, Claude Desktop). */
export function allowedRedirect(uri: string) {
  try {
    const u = new URL(uri);
    if (u.protocol === 'https:' && /(^|\.)claude\.(ai|com)$/.test(u.hostname)) return true;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    return false;
  } catch { return false; }
}
export const resourceUrl = () => `${appUrl()}/api/mcp`;
export const metadataUrl = () => `${appUrl()}/.well-known/oauth-protected-resource`;

export async function issueTokens(clientId: string, userId: string) {
  const access = secret(), refresh = secret();
  await sql`insert into oauth_tokens (token_hash, kind, client_id, user_id, expires_at) values
    (${hash(access)}, 'access', ${clientId}, ${userId}, now() + make_interval(secs => ${ACCESS_S})),
    (${hash(refresh)}, 'refresh', ${clientId}, ${userId}, now() + make_interval(days => ${REFRESH_DAYS}))`;
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_S, refresh_token: refresh, scope: 'cours' };
}

/** Utilisateur administrateur derrière un jeton d'accès valide, ou null. */
export async function userFromBearer(header: string | null) {
  const t = header?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!t) return null;
  const [r] = await sql<{ user_id: string; login: string }[]>`
    update oauth_tokens o set last_used_at = now() from users u
    where o.token_hash = ${hash(t)} and o.kind = 'access' and o.revoked_at is null and o.expires_at > now() and u.id = o.user_id
      and (u.role = 'admin' or exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'admin'))
    returning o.user_id, u.login`;
  return r ?? null;
}
