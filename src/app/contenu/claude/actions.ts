'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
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

// Circuit automatique : arrêter, relancer (nouvelle relecture), réglages
const pipeIds = (form: FormData) => form.getAll('ids').map(Number).filter(Number.isInteger);
export async function stopCircuitAction(form: FormData) {
  await requireUser('admin');
  await (await import('@/lib/pipeline')).stopPipelines(pipeIds(form));
  revalidatePath('/contenu', 'layout');
}
export async function relaunchCircuitAction(form: FormData) {
  const u = await requireUser('admin');
  await (await import('@/lib/pipeline')).relaunchPipelines(pipeIds(form), u.id);
  revalidatePath('/contenu', 'layout');
}
export async function saveCircuitAction(form: FormData) {
  const u = await requireUser('admin');
  const n = Number(form.get('max_rounds'));
  await (await import('@/lib/pipeline')).saveCircuitSettings({ max_rounds: [2, 3, 4].includes(n) ? n : 3, auto_publish: form.get('auto_publish') !== '0' }, u.id);
  revalidatePath('/contenu', 'layout');
  redirect('/contenu/tunnel/reglages?enregistre=1');
}
// Revenir à la version publiée d'avant
export async function restorePreviousAction(form: FormData) {
  await requireUser('admin');
  const id = Number(form.get('course'));
  if (Number.isInteger(id)) await (await import('@/lib/pipeline')).restorePrevious(id);
  revalidatePath('/contenu', 'layout'); revalidatePath('/eleve', 'layout');
}
