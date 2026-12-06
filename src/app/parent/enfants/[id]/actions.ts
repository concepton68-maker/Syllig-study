'use server';
import { profileFrom } from '@/lib/child-profile';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { assertParentOf } from '@/lib/access';
import { resetCourse, resetStudent, ResetRefused } from '@/lib/reset';
import { verifyLogin } from '@/lib/auth';
import { sql } from '@/lib/db';
import { isTheme } from '@/lib/settings';
import { startNewYear, correctLevel, setFollowedSubjects, LevelChangeRefused } from '@/lib/school-years';

export type ResetState = { ok?: string; error?: string } | undefined;

export async function resetCourseAction(_: ResetState, form: FormData): Promise<ResetState> {
  const u = await requireUser('parent');
  const studentId = z.string().uuid().parse(form.get('student'));
  const courseId = z.coerce.number().int().parse(form.get('course'));
  const s = await assertParentOf(u.id, studentId);
  let c;
  try { c = await resetCourse(s.id, courseId, u.id, { withSessions: form.get('sessions') === 'on' }); }
  catch (e) { if (e instanceof ResetRefused) return { error: e.message }; throw e; }
  revalidatePath('/parent', 'layout');
  revalidatePath('/eleve', 'layout');
  // le cours quitte la liste « commencés » : la confirmation s'affiche en tête de la fiche
  redirect(`/parent/enfants/${s.id}?onglet=cours&reinitialise=${courseId}&t=${c.tentatives}&p=${c.points}`);
}

export async function resetStudentAction(_: ResetState, form: FormData): Promise<ResetState> {
  const u = await requireUser('parent');
  const studentId = z.string().uuid().parse(form.get('student'));
  const s = await assertParentOf(u.id, studentId);
  if (String(form.get('confirm') ?? '').trim().toLowerCase() !== s.first_name.toLowerCase())
    return { error: `Pour confirmer, tapez exactement le prénom « ${s.first_name} ».` };
  const purge = form.get('purge') === 'on';
  if (purge && !(await verifyLogin(u.login, String(form.get('password') ?? ''))))
    return { error: 'Pour effacer aussi le journal, saisissez votre mot de passe (parent).' };
  try { await resetStudent(s.id, u.id, { purgeLog: purge }); }
  catch (e) { if (e instanceof ResetRefused) return { error: e.message }; throw e; }
  revalidatePath('/parent', 'layout');
  revalidatePath('/eleve', 'layout');
  return { ok: `Le parcours de ${s.first_name} est revenu à zéro. Les comptes, réglages et thème sont conservés.` };
}

// Réglages : seules les clés modifiées sont fusionnées (pas d'écrasement d'un changement fait ailleurs)
export async function saveRulesAction(_: ResetState, form: FormData): Promise<ResetState> {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  // Réglages rangés en parties (validé le 28/11/2026) : chaque partie n'enregistre que ses propres clés
  const part = String(form.get('part') ?? '');
  let patch: Record<string, unknown> = {};
  if (part === 'profil') patch = { ...profileFrom(form) };
  else if (part === 'theme') { const t = form.get('theme'); if (!isTheme(t)) return { error: 'Choisissez un thème.' }; patch = { theme: t }; }
  else if (part === 'evaluations') {
    const r = z.coerce.number().int().min(1).max(30).safeParse(form.get('retry'));
    if (!r.success) return { error: 'Délai : entre 1 et 30 jours.' };
    patch = { retry_delay_days: r.data, eval_requires_approval: form.get('approval') === 'on', eval_pause: form.get('eval_pause') === 'on' };
  } else if (part === 'temps') {
    // objectif par jour (minutes × jours choisis) ou par semaine ; l'objectif de la semaine est toujours enregistré (pages et message du lundi)
    const mode = form.get('goal_mode') === 'jour' ? 'jour' : 'semaine';
    const hm = (k: string) => Math.round(Number(form.get(`${k}_h`) ?? 0)) * 60 + Math.round(Number(form.get(`${k}_m`) ?? 0));
    const daily = hm('daily');
    const days = [...new Set(form.getAll('goal_days').map(Number).filter(d => Number.isInteger(d) && d >= 1 && d <= 7))].sort();
    if (mode === 'jour' && !days.length) return { error: 'Choisissez au moins un jour.' };
    if (mode === 'jour' && !(Number.isInteger(daily) && daily >= 5 && daily <= 480)) return { error: 'Temps par jour : entre 5 min et 8 h.' };
    const weekly = mode === 'jour' ? daily * days.length : hm('week');
    if (mode === 'semaine' && !(weekly >= 5 && weekly <= 2400)) return { error: 'Temps par semaine : entre 5 min et 40 h.' };
    const idle = Number(form.get('idle'));
    if (![300, 600, 900].includes(idle)) return { error: 'Valeurs invalides.' };
    patch = { weekly_goal_minutes: weekly, idle_seconds: idle, ...(mode === 'jour' ? { goal_mode: mode, daily_goal_minutes: daily, goal_days: days } : { goal_mode: mode }) };
  } else return { error: 'Partie inconnue.' };
  await sql`update students set settings = settings || ${sql.json(patch as never)} where id = ${s.id}`;
  revalidatePath('/parent', 'layout');
  revalidatePath('/eleve', 'layout');
  return { ok: 'Règles enregistrées. Elles s’appliquent tout de suite.' };
}

// Ordre du parcours : mettre un cours en avant (« maintenant ») ou en retrait (« plus tard »)
export async function setForcedAction(form: FormData) {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const courseId = z.coerce.number().int().parse(form.get('course'));
  const v = String(form.get('forced') ?? '');
  const forced = v === 'now' || v === 'later' ? v : null;
  await sql`insert into course_progress (student_id, course_id, forced) values (${s.id}, ${courseId}, ${forced})
    on conflict (student_id, course_id) do update set forced = excluded.forced, updated_at = now()`;
  revalidatePath(`/parent/enfants/${s.id}`);
  revalidatePath('/eleve', 'layout');
}

// ───────── Actions groupées ─────────
// place dans le parcours, depuis la liste « Cours » (une action par bouton de la barre groupée)
async function forcedBulk(form: FormData, v: string) { form.set('forced', v); await setForcedBulkAction(form); }
export async function forcedNowBulkAction(form: FormData) { await forcedBulk(form, 'now'); }
export async function forcedLaterBulkAction(form: FormData) { await forcedBulk(form, 'later'); }
export async function forcedNormalBulkAction(form: FormData) { await forcedBulk(form, ''); }

const idsOf = (form: FormData) => form.getAll('ids').map(Number).filter(Number.isInteger);

// Réinitialiser plusieurs cours d'un coup (chaque cours reste tracé séparément dans le journal)
export async function resetCoursesBulkAction(form: FormData) {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const withSessions = form.get('sessions') === 'on';
  let n = 0, t = 0, p = 0, refus = 0;
  for (const courseId of idsOf(form)) {
    try { const c = await resetCourse(s.id, courseId, u.id, { withSessions }); n++; t += c.tentatives; p += c.points; }
    catch (e) { if (e instanceof ResetRefused) refus++; else throw e; }
  }
  revalidatePath('/parent', 'layout');
  revalidatePath('/eleve', 'layout');
  redirect(`/parent/enfants/${s.id}?onglet=cours&groupe=${n}&t=${t}&p=${p}&refus=${refus}`);
}

// Changer la place de plusieurs cours dans le parcours
export async function setForcedBulkAction(form: FormData) {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const v = String(form.get('forced') ?? '');
  const forced = v === 'now' || v === 'later' ? v : null;
  const ids = idsOf(form);
  if (ids.length) await sql`insert into course_progress (student_id, course_id, forced)
    select ${s.id}, x, ${forced} from unnest(${ids}::int[]) as x
    on conflict (student_id, course_id) do update set forced = excluded.forced, updated_at = now()`;
  revalidatePath(`/parent/enfants/${s.id}`);
  revalidatePath('/eleve', 'layout');
}

// ───────── Scolarité : niveau, année scolaire, matières suivies ─────────
export async function changeLevelAction(_: ResetState, form: FormData): Promise<ResetState> {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const level = String(form.get('level') ?? '');
  const mode = form.get('mode') === 'correction' ? 'correction' : 'annee';
  try {
    if (mode === 'correction') await correctLevel(s.id, level, u.id);
    else await startNewYear(s.id, level, u.id, { schoolYear: String(form.get('school_year') ?? ''), note: String(form.get('note') ?? '') });
  } catch (e) { if (e instanceof LevelChangeRefused) return { error: e.message }; throw e; }
  revalidatePath('/parent', 'layout');
  revalidatePath('/eleve', 'layout');
  redirect(`/parent/enfants/${s.id}?onglet=dossier&niveau=${mode}`);
}

export async function followedSubjectsAction(_: ResetState, form: FormData): Promise<ResetState> {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const followed = form.getAll('subjects').map(Number).filter(Number.isInteger);
  if (!followed.length) return { error: 'Gardez au moins une matière.' };
  await setFollowedSubjects(s.id, s.level_code, followed);
  revalidatePath('/parent', 'layout');
  revalidatePath('/eleve', 'layout');
  return { ok: 'Matières enregistrées : le parcours de l’élève est mis à jour.' };
}
