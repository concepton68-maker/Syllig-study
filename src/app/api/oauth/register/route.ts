import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { allowedRedirect, secret } from '@/lib/oauth';

// Inscription dynamique d'un client (RFC 7591) : Claude s'inscrit tout seul ; seules ses adresses de retour sont acceptées
export async function POST(req: Request) {
  let b: { redirect_uris?: unknown; client_name?: unknown };
  try { b = await req.json(); } catch { return NextResponse.json({ error: 'invalid_client_metadata' }, { status: 400 }); }
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
  if (!uris.length || uris.length > 5 || !uris.every(allowedRedirect))
    return NextResponse.json({ error: 'invalid_redirect_uri', error_description: 'Adresse de retour non autorisée (Claude seulement).' }, { status: 400 });
  const id = `syllig-${secret(12)}`;
  const name = typeof b.client_name === 'string' ? b.client_name.slice(0, 100) : 'Claude';
  await sql`insert into oauth_clients (client_id, client_name, redirect_uris) values (${id}, ${name}, ${uris})`;
  return NextResponse.json({ client_id: id, client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'], token_endpoint_auth_method: 'none', client_id_issued_at: Math.floor(Date.now() / 1000) }, { status: 201 });
}
