'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { proposeWithAi, proposeFromText, getProposal, applyProposal } from '@/lib/programme-proposal';
import { setApproval } from '@/lib/quality';
import { setActive, remove, addLevel, addSubject, addChapter, addCourse, rename, importProgramme, kindLabel, type Kind } from '@/lib/programmes';

const KINDS: Kind[] = ['level', 'subject', 'chapter', 'course'];
const kindOf = (f: FormData): Kind => { const k = String(f.get('kind')); if (!KINDS.includes(k as Kind)) throw new Error('type inconnu'); return k as Kind; };
const ids = (f: FormData) => f.getAll('ids').map(String).filter(x => /^[a-z0-9-]{1,60}$/i.test(x));
const back = (f: FormData, msg: string, err = false) => {
  revalidatePath('/contenu', 'layout'); revalidatePath('/eleve', 'layout'); revalidatePath('/parent', 'layout');
  const lvl = String(f.get('niveau') ?? '');
  redirect(`/contenu/programmes?${new URLSearchParams({ ...(lvl ? { niveau: lvl } : {}), [err ? 'erreur' : 'fait']: msg })}`);
};
const name = (f: FormData, field = 'name') => String(f.get(field) ?? '').trim().replace(/\s+/g, ' ').slice(0, 160);

export async function activateAction(f: FormData) {
  await requireUser('admin'); const k = kindOf(f);
  const n = await setActive(k, ids(f), true);
  back(f, `${n} ${kindLabel(k, n)} activé${k === 'subject' ? 'e' : ''}${n > 1 ? 's' : ''}.`);
}
export async function deactivateAction(f: FormData) {
  await requireUser('admin'); const k = kindOf(f);
  const n = await setActive(k, ids(f), false);
  back(f, `${n} ${kindLabel(k, n)} désactivé${k === 'subject' ? 'e' : ''}${n > 1 ? 's' : ''} : plus visible${n > 1 ? 's' : ''} pour les élèves.`);
}
export async function removeAction(f: FormData) {
  await requireUser('admin'); const k = kindOf(f);
  const r = await remove(k, ids(f));
  back(f, r.map(x => `${x.name} : ${x.done}${k === 'subject' && x.done !== 'retiré' ? 'e' : ''}${x.why ? ` (${x.why})` : ''}`).join(' · ') || 'Rien à supprimer.');
}
async function guarded(f: FormData, fn: () => Promise<string>) {
  await requireUser('admin');
  let msg: string;
  try { msg = await fn(); } catch (e) { return back(f, (e as Error).message, true); }
  back(f, msg);
}
export async function addLevelAction(f: FormData) {
  // un ou plusieurs niveaux cochés dans la liste
  await guarded(f, async () => {
    const codes = ids(f); if (!codes.length) throw new Error('Coche au moins un niveau.');
    const added = []; for (const c of codes) added.push(await addLevel(c));
    f.set('niveau', added[0].code);
    return added.length > 1 ? `${added.length} niveaux ajoutés : ${added.map(d => d.name).join(', ')}.` : `Niveau « ${added[0].name} » ajouté.`;
  });
}
export async function addSubjectAction(f: FormData) {
  // une ou plusieurs matières cochées dans la liste du niveau
  await guarded(f, async () => {
    const names = f.getAll('ids').map(x => String(x).trim()).filter(Boolean); if (!names.length) throw new Error('Coche au moins une matière.');
    for (const n of names) await addSubject(String(f.get('niveau')), n);
    return names.length > 1 ? `${names.length} matières ajoutées : ${names.join(', ')}.` : `Matière « ${names[0]} » ajoutée.`;
  });
}
export async function addChapterAction(f: FormData) {
  await guarded(f, async () => { const n = name(f); if (!n) throw new Error('Donne un nom au chapitre.'); await addChapter(Number(f.get('subject')), n); return `Chapitre « ${n} » ajouté.`; });
}
export async function addCourseAction(f: FormData) {
  await guarded(f, async () => { const n = name(f); if (!n) throw new Error('Donne un titre au cours.'); await addCourse(Number(f.get('chapter')), n); return `Cours « ${n} » ajouté : il apparaît dans le catalogue, à rédiger.`; });
}
export async function renameAction(f: FormData) {
  await guarded(f, async () => { const k = kindOf(f); const n = name(f); if (!n) throw new Error('Le nom ne peut pas être vide.'); const id = String(f.get('id'));
    if (!(await rename(k, id, n))) throw new Error('Élément introuvable.'); if (k === 'level') f.set('niveau', id); return `Renommé en « ${n} ».`; });
}
export async function importProgrammeAction(f: FormData) {
  await guarded(f, async () => {
    const file = f.get('file');
    if (!(file instanceof File) || !file.size) throw new Error('Choisis un fichier programme (.json).');
    const r = await importProgramme(await file.text());
    f.set('niveau', r.code);
    return `Programme « ${r.name} » importé : ${r.subjects} matière(s), ${r.chapters} chapitre(s) et ${r.courses} cours ajoutés. Ce qui existait déjà n’a pas changé.`;
  });
}

// ——— Programme proposé (IA ou réponse de Claude), vérifié puis ajouté (maquette validée le 28/11/2026) ———
export async function proposeAiAction(f: FormData) {
  await requireUser('admin');
  const lvl = String(f.get('niveau') ?? '');
  let id: string;
  try { id = await proposeWithAi(lvl); } catch (e) { return back(f, (e as Error).message, true); }
  redirect(`/contenu/programmes/proposition/${id}`);
}
export async function proposeImportAction(f: FormData) {
  await requireUser('admin');
  const lvl = String(f.get('niveau') ?? '');
  const file = f.get('file');
  let id: string;
  try {
    const text = file instanceof File && file.size ? await file.text() : String(f.get('text') ?? '');
    if (!text.trim()) throw new Error('Dépose le fichier de réponse de Claude, ou colle sa réponse.');
    id = await proposeFromText(lvl, text);
  } catch (e) { return back(f, (e as Error).message, true); }
  redirect(`/contenu/programmes/proposition/${id}`);
}
export async function applyProposalAction(id: string, f: FormData) {
  await requireUser('admin');
  const pr = await getProposal(id);
  if (!pr) return back(f, 'Proposition introuvable.', true);
  f.set('niveau', pr.level_code);
  await guarded(f, async () => {
    const r = await applyProposal(id, f.getAll('k').map(String));
    return `Programme de ${r.name} ajouté : ${r.subjects} matière(s), ${r.chapters} chapitre(s) et ${r.courses} cours. Les cours sont dans le catalogue, à rédiger.`;
  });
}

// ——— Feu vert du propriétaire (RM-CRS-021) : retenir ou écarter des matières, chapitres et cours ———
async function approve(f: FormData, value: 'retenu' | 'ecarte') {
  await requireUser('admin'); const k = kindOf(f);
  if (k === 'level') return back(f, 'Le feu vert se donne par matière, chapitre ou cours.', true);
  const n = await setApproval(k, ids(f).map(Number).filter(Number.isInteger), value);
  const w = kindLabel(k, n);
  const fem = k === 'subject' ? 'e' : '';
  back(f, value === 'retenu'
    ? `${n} ${w} retenu${fem}${n > 1 ? 's' : ''} : ${k === 'course' ? 'le circuit peut les rédiger, relire et corriger' : 'ce qui y était à décider est retenu ; un élément peut encore être écarté à part'}.`
    : `${n} ${w} écarté${fem}${n > 1 ? 's' : ''} : ni rédigé${n > 1 ? 's' : ''}, ni relu${n > 1 ? 's' : ''}, ni montré${n > 1 ? 's' : ''} aux élèves.`);
}
export async function retainAction(f: FormData) { await approve(f, 'retenu'); }
export async function excludeAction(f: FormData) { await approve(f, 'ecarte'); }
/** « Remettre à décider » (RM-CRS-035) : ni désactivé ni supprimé ; un cours déjà écrit ou chez Claude reste retenu. */
export async function undecideAction(f: FormData) {
  await requireUser('admin'); const k = kindOf(f);
  if (k === 'level') return back(f, 'Le feu vert se donne par matière, chapitre ou cours.', true);
  const { unretain } = await import('@/lib/quality');
  const r = await unretain(k, ids(f).map(Number).filter(Number.isInteger));
  back(f, `${r.n} cours remis à décider${r.kept ? ` ; ${r.kept} déjà écrit${r.kept > 1 ? 's' : ''} ou chez Claude, gardé${r.kept > 1 ? 's' : ''} retenu${r.kept > 1 ? 's' : ''} (rien n’est retiré aux élèves)` : ''}. Rien n’est désactivé ni supprimé.`);
}
