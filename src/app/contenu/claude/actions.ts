'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';

// Couper l'accès de Claude : tous les jetons des connexions cochées sont révoqués (il faudra autoriser de nouveau)
export async function revokeAction(form: FormData) {
  await requireUser('admin');
  const ids = form.getAll('ids').map(String).filter(Boolean);
  if (ids.length) await sql`update oauth_tokens set revoked_at = now() where client_id in ${sql(ids)} and revoked_at is null`;
  revalidatePath('/contenu/claude');
}

// Annuler des commandes : Claude ne les voit plus dans le travail en attente
export async function cancelOrdersAction(form: FormData) {
  await requireUser('admin');
  const ids = form.getAll('ids').map(Number).filter(Number.isInteger);
  if (ids.length) await sql`update jobs set status = 'echec', finished_at = now(), progress = null, error = 'Annulée par l’administrateur'
    where id in ${sql(ids)} and status in ('en_attente', 'en_cours') and kind in ('cours', 'relecture', 'cours_corrige')`;
  revalidatePath('/contenu/claude'); revalidatePath('/contenu', 'layout');
}
