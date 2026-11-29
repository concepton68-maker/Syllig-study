'use server';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { hash, secret } from '@/lib/oauth';

export async function decideAction(form: FormData) {
  const u = await requireUser('admin');
  const g = (k: string) => String(form.get(k) ?? '');
  const [client] = await sql<{ redirect_uris: string[] }[]>`select redirect_uris from oauth_clients where client_id = ${g('client_id')}`;
  if (!client || !client.redirect_uris.includes(g('redirect_uri')) || g('code_challenge_method') !== 'S256' || !g('code_challenge')) redirect('/contenu/ia');
  const back = new URL(g('redirect_uri'));
  if (g('state')) back.searchParams.set('state', g('state'));
  if (g('decision') !== 'oui') { back.searchParams.set('error', 'access_denied'); redirect(back.toString()); }
  const code = secret();
  await sql`insert into oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at)
    values (${hash(code)}, ${g('client_id')}, ${u.id}, ${g('redirect_uri')}, ${g('code_challenge')}, now() + interval '10 minutes')`;
  back.searchParams.set('code', code);
  redirect(back.toString());
}
