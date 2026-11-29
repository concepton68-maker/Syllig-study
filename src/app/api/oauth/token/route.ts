import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { sql } from '@/lib/db';
import { hash, issueTokens } from '@/lib/oauth';

// Jetons : code d'autorisation + vérificateur PKCE, ou jeton de renouvellement (qui est remplacé à chaque usage)
const err = (e: string, d: string, status = 400) => NextResponse.json({ error: e, error_description: d }, { status, headers: { 'cache-control': 'no-store' } });
export async function POST(req: Request) {
  const ct = req.headers.get('content-type') ?? '';
  const p = ct.includes('application/json') ? new Map(Object.entries(await req.json().catch(() => ({})) as Record<string, string>)) : new Map((await req.formData()).entries() as Iterable<[string, string]>);
  const g = (k: string) => String(p.get(k) ?? '');
  if (g('grant_type') === 'authorization_code') {
    const [c] = await sql<{ client_id: string; user_id: string; redirect_uri: string; code_challenge: string }[]>`
      update oauth_codes set used_at = now() where code_hash = ${hash(g('code'))} and used_at is null and expires_at > now()
      returning client_id, user_id, redirect_uri, code_challenge`;
    if (!c) return err('invalid_grant', 'Code inconnu, expiré ou déjà utilisé.');
    if (c.client_id !== g('client_id') || c.redirect_uri !== g('redirect_uri')) return err('invalid_grant', 'Client ou adresse de retour différents.');
    const challenge = createHash('sha256').update(g('code_verifier')).digest('base64url');
    if (!g('code_verifier') || challenge !== c.code_challenge) return err('invalid_grant', 'Vérificateur PKCE incorrect.');
    return NextResponse.json(await issueTokens(c.client_id, c.user_id), { headers: { 'cache-control': 'no-store' } });
  }
  if (g('grant_type') === 'refresh_token') {
    const [t] = await sql<{ client_id: string; user_id: string }[]>`
      update oauth_tokens set revoked_at = now() where token_hash = ${hash(g('refresh_token'))} and kind = 'refresh' and revoked_at is null and expires_at > now()
      returning client_id, user_id`;
    if (!t || (g('client_id') && g('client_id') !== t.client_id)) return err('invalid_grant', 'Jeton de renouvellement invalide.');
    return NextResponse.json(await issueTokens(t.client_id, t.user_id), { headers: { 'cache-control': 'no-store' } });
  }
  return err('unsupported_grant_type', 'Type de demande non pris en charge.');
}
