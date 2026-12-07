'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { recheck, retire, gate } from '@/lib/quality';
import { startPipeline, startSchemas, startAutrement, schemasMessage } from '@/lib/pipeline';

// Qualité des cours (maquette validée le 30/11/2026) : refaire les contrôles, faire corriger par le circuit, retirer
const ids = (f: FormData) => f.getAll('ids').map(Number).filter(Number.isInteger);
const back = (f: FormData, msg: string, err = false) => {
  revalidatePath('/contenu', 'layout'); revalidatePath('/eleve', 'layout');
  const to = String(f.get('back') ?? '');
  const base = /^\/contenu\/qualite(\/\d+)?$/.test(to.split('?')[0]) ? to : '/contenu/qualite';
  redirect(`${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams({ [err ? 'erreur' : 'fait']: msg })}`);
};
const n = (k: number, w: string) => `${k} ${w}${k > 1 ? 's' : ''}`;

export async function recheckAction(f: FormData) {
  await requireUser('admin');
  const k = await recheck(ids(f));
  back(f, k ? `Contrôles refaits pour ${n(k, 'cours')} : calculs et cohérence aussitôt, seconde relecture en cours.` : 'Rien à contrôler (cours sans contenu ou pas retenu).', !k);
}
/** Faire corriger : le circuit relit la version actuelle, avec les signalements dans la mission des relecteurs. */
export async function relaunchAction(f: FormData) {
  const u = await requireUser('admin');
  let k = 0; const refused: string[] = [];
  const note = String(f.get('note') ?? '');   // précision du propriétaire (RM-CRS-034)
  for (const id of ids(f)) {
    const why = await gate(id);
    if (why) { refused.push(why); continue; }
    if (await startPipeline(id, u.id, note)) k++;
  }
  back(f, k ? `${n(k, 'cours')} dans le circuit : relecture de la version actuelle (signalements compris), puis correction si besoin.${refused.length ? ` ${refused.length} refusé(s) : pas retenu(s).` : ''}`
    : refused[0] ?? 'Déjà dans le circuit.', !k);
}
export async function retireAction(f: FormData) {
  await requireUser('admin');
  const reason = String(f.get('reason') ?? '').trim().replace(/\s+/g, ' ').slice(0, 300);
  const k = await retire(ids(f), reason);
  back(f, `${n(k, 'cours')} retiré${k > 1 ? 's' : ''} : plus visible${k > 1 ? 's' : ''} pour les élèves, plus rien ne se rédige ni ne se relit.`);
}
/** Ajouter des schémas (Claude) : circuit court sur des cours en ligne (RM-CRS-033). */
export async function schemasAction(f: FormData) {
  const u = await requireUser('admin');
  const r = await startSchemas(ids(f), u.id, String(f.get('note') ?? ''));
  back(f, schemasMessage(r), !r.started);
}
/** Ajouter « autrement » (Claude) : circuit court sur des cours en ligne (RM-CRS-042). */
export async function altAction(f: FormData) {
  const u = await requireUser('admin');
  const r = await startAutrement(ids(f), u.id, String(f.get('note') ?? ''));
  back(f, schemasMessage(r, 'autrement'), !r.started);
}
