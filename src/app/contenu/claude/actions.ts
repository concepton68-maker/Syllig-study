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

// Commander de nouveau ce qui est fait ou arrêté : même travail, remis dans la file de Claude (doublon en attente ignoré)
export async function reorderAction(form: FormData) {
  await requireUser('admin');
  const ids = form.getAll('ids').map(Number).filter(Number.isInteger);
  if (ids.length) await sql`insert into jobs (kind, payload, dedupe)
    select kind, payload, dedupe from jobs where id in ${sql(ids)} and status in ('fait', 'echec') and kind in ('cours', 'relecture', 'cours_corrige')
    on conflict (dedupe) where dedupe is not null and status in ('en_attente', 'en_cours') do nothing`;
  revalidatePath('/contenu/claude'); revalidatePath('/contenu', 'layout');
}

// Retirer de la liste les commandes terminées (faites ou arrêtées) ; les cours et leurs brouillons ne changent pas
export async function removeOrdersAction(form: FormData) {
  await requireUser('admin');
  const ids = form.getAll('ids').map(Number).filter(Number.isInteger);
  if (ids.length) await sql`delete from jobs where id in ${sql(ids)} and status in ('fait', 'echec') and kind in ('cours', 'relecture', 'cours_corrige')`;
  revalidatePath('/contenu/claude');
}
