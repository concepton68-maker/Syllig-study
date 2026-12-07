'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';

// Actions du tunnel des cours (RM-CRS-030) : chacune porte sur les cours cochés (ids = identifiants de cours)
const courseIds = (form: FormData) => form.getAll('ids').map(Number).filter(Number.isInteger);
const back = (form: FormData, msg: Record<string, string>) => {
  const q = String(form.get('q') ?? '').trim();   // recherche sur tout le niveau gardée (RM-CRS-036)
  const p = new URLSearchParams({ niveau: String(form.get('niveau') ?? ''), etape: String(form.get('etape') ?? ''), ...(q ? { q } : {}), ...(form.get('cours') ? { cours: String(form.get('cours')) } : {}), ...msg });
  revalidatePath('/contenu', 'layout'); revalidatePath('/eleve', 'layout');
  redirect(`/contenu/tunnel?${p}`);
};

export async function retainAction(form: FormData) {
  await requireUser('admin');
  const { setApproval } = await import('@/lib/quality');
  const n = await setApproval('course', courseIds(form), 'retenu');
  back(form, { fait: `${n} cours retenu${n > 1 ? 's' : ''} : ils passent dans « À commander ».` });
}
export async function rejectAction(form: FormData) {
  await requireUser('admin');
  const { setApproval } = await import('@/lib/quality');
  const n = await setApproval('course', courseIds(form), 'ecarte');
  back(form, { fait: `${n} cours écarté${n > 1 ? 's' : ''} : ni rédigés, ni relus, invisibles des élèves.` });
}
/** Commander à Claude (À commander) ou faire relire par Claude (En ligne) : le cours entre dans le circuit. */
export async function orderAction(form: FormData) {
  const u = await requireUser('admin');
  const { startPipeline } = await import('@/lib/pipeline');
  const note = String(form.get('note') ?? '');   // précision du propriétaire (RM-CRS-034)
  let n = 0;
  for (const id of courseIds(form)) if (await startPipeline(id, u.id, note)) n++;
  back(form, { fait: `${n} cours confié${n > 1 ? 's' : ''} à Claude${note.trim() ? ', avec votre précision' : ''} : ${n > 1 ? 'ils sont' : 'il est'} dans « Chez Claude ».` });
}
export async function stopAction(form: FormData) {
  await requireUser('admin');
  const ids = courseIds(form);
  const rows = ids.length ? await sql<{ id: string }[]>`select id::text from course_pipelines where course_id in ${sql(ids)} and status in ('redaction', 'relecture', 'verification', 'correction')` : [];
  await (await import('@/lib/pipeline')).stopPipelines(rows.map(r => Number(r.id)));
  back(form, { fait: `${rows.length} circuit${rows.length > 1 ? 's' : ''} arrêté${rows.length > 1 ? 's' : ''}.` });
}
/** À trancher : un tour de plus (nouvelle relecture de la dernière version). */
export async function relaunchAction(form: FormData) {
  const u = await requireUser('admin');
  const ids = courseIds(form);
  const rows = ids.length ? await sql<{ id: string }[]>`select distinct on (course_id) id::text from course_pipelines where course_id in ${sql(ids)} order by course_id, id desc` : [];
  const n = await (await import('@/lib/pipeline')).relaunchPipelines(rows.map(r => Number(r.id)), u.id);
  back(form, { fait: `${n} cours relancé${n > 1 ? 's' : ''} pour un tour de plus.` });
}
/** À trancher : publier la version examinée. */
export async function publishAction(form: FormData) {
  await requireUser('admin');
  const n = await (await import('@/lib/pipeline')).publishFromPipelines(courseIds(form));
  back(form, { fait: `${n} cours publié${n > 1 ? 's' : ''} : ils sont en ligne.` });
}
/** En ligne › Ajouter des schémas (Claude) : circuit court, la version en ligne reste visible (RM-CRS-033). */
export async function schemasAction(form: FormData) {
  const u = await requireUser('admin');
  const { startSchemas, schemasMessage } = await import('@/lib/pipeline');
  const r = await startSchemas(courseIds(form), u.id, String(form.get('note') ?? ''));
  back(form, { [r.started ? 'fait' : 'erreur']: schemasMessage(r) });
}
/** En ligne › Ajouter « autrement » (Claude) : circuit court, la version en ligne reste visible (RM-CRS-042). */
export async function altAction(form: FormData) {
  const u = await requireUser('admin');
  const { startAutrement, schemasMessage } = await import('@/lib/pipeline');
  const r = await startAutrement(courseIds(form), u.id, String(form.get('note') ?? ''));
  back(form, { [r.started ? 'fait' : 'erreur']: schemasMessage(r, 'autrement') });
}
/** « Faire écrire par Claude » (RM-CRS-035) : retient le cours et le commande en un geste, pour les cours cochés seulement.
 *  Un cours déjà en ligne ou déjà chez Claude n'est pas touché (pour un cours en ligne : « Faire relire par Claude »). */
export async function writeAction(form: FormData) {
  const u = await requireUser('admin');
  const ids = courseIds(form);
  if (!ids.length) return back(form, { erreur: 'Cochez au moins un cours.' });
  const busy = new Set((await sql<{ id: number }[]>`select c.id from courses c where c.id in ${sql(ids)} and (
      exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published')
      or exists (select 1 from course_pipelines p where p.course_id = c.id and p.status in ('redaction', 'relecture', 'verification', 'correction')))`).map(r => r.id));
  const todo = ids.filter(id => !busy.has(id));
  const { setApproval } = await import('@/lib/quality');
  const { startPipeline } = await import('@/lib/pipeline');
  if (todo.length) await setApproval('course', todo, 'retenu');
  let n = 0;
  for (const id of todo) if (await startPipeline(id, u.id, '')) n++;
  const skip = ids.length - n;
  if (n && !String(form.get('q') ?? '').trim()) form.set('etape', 'claude');   // hors recherche : on voit où ils sont partis
  back(form, n ? { fait: `${n} cours confié${n > 1 ? 's' : ''} à Claude : ${n > 1 ? 'ils sont retenus et dans' : 'il est retenu et dans'} « Chez Claude ».${skip ? ` ${skip} laissé${skip > 1 ? 's' : ''} tel${skip > 1 ? 's' : ''} quel${skip > 1 ? 's' : ''} : déjà en ligne ou déjà chez Claude.` : ''}` }
    : { erreur: 'Rien à faire écrire : déjà en ligne (utilisez « Faire relire par Claude ») ou déjà chez Claude.' });
}
/** « Remettre à décider » (RM-CRS-035) : ni désactivé ni supprimé ; un cours déjà écrit ou chez Claude reste retenu. */
export async function undecideAction(form: FormData) {
  await requireUser('admin');
  const r = await (await import('@/lib/quality')).unretain('course', courseIds(form));
  back(form, r.n ? { fait: `${r.n} cours remis à décider.${r.kept ? ` ${r.kept} déjà écrit${r.kept > 1 ? 's' : ''} ou chez Claude, gardé${r.kept > 1 ? 's' : ''} retenu${r.kept > 1 ? 's' : ''}.` : ''}` }
    : { erreur: r.kept ? 'Déjà écrit ou chez Claude : le cours reste retenu (rien n’est retiré aux élèves).' : 'Rien à remettre à décider.' });
}
