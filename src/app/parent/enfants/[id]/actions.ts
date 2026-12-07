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
import { isClock } from '@/lib/planning-core';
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
    patch = { retry_delay_days: r.data, eval_requires_approval: form.get('approval') === 'on', eval_pause: form.get('eval_pause') === 'on', course_rating: form.get('course_rating') === 'on' };
  } else if (part === 'temps' && form.get('plan_mode') === 'planning') {
    // planning de travail (RM-TPS-015) : une séance par jour choisi ; l'objectif de la semaine = somme des durées
    let raw: unknown;
    try { raw = JSON.parse(String(form.get('plan_slots') ?? '[]')); } catch { return { error: 'Planning illisible.' }; }
    const slots = z.array(z.object({ dow: z.number().int().min(1).max(7), start: z.string().refine(isClock), minutes: z.number().int() })).safeParse(raw);
    if (!slots.success || !slots.data.length) return { error: 'Choisissez au moins un jour, avec une heure de début.' };
    if (new Set(slots.data.map(x => x.dow)).size !== slots.data.length) return { error: 'Une seule séance par jour.' };
    if (slots.data.some(x => x.minutes < 5 || x.minutes > 480)) return { error: 'Durée d’une séance : entre 5 min et 8 h.' };
    const frame = String(form.get('plan_frame'));
    const idle = Number(form.get('idle'));
    if (!['souple', 'cadre', 'strict'].includes(frame) || ![300, 600, 900].includes(idle)) return { error: 'Valeurs invalides.' };
    const [cur] = await sql<{ since: string | null; mode: string | null }[]>`select settings->>'plan_since' as since, settings->>'plan_mode' as mode from students where id = ${s.id}`;
    const [{ today }] = await sql<{ today: string }[]>`select to_char((now() at time zone 'Europe/Paris')::date, 'YYYY-MM-DD') as today`;
    const sorted = [...slots.data].sort((a, b) => a.dow - b.dow);
    patch = { plan_mode: 'planning', plan_slots: sorted, plan_frame: frame, plan_carry: form.get('plan_carry') === '1', plan_alert: form.get('plan_alert') === 'on',
      plan_since: cur?.mode === 'planning' && cur.since ? cur.since : today, weekly_goal_minutes: sorted.reduce((n, x) => n + x.minutes, 0), idle_seconds: idle };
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
    patch = { plan_mode: 'objectif', weekly_goal_minutes: weekly, idle_seconds: idle, ...(mode === 'jour' ? { goal_mode: mode, daily_goal_minutes: daily, goal_days: days } : { goal_mode: mode }) };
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

// Planning : jours sans séance et vacances (RM-TPS-020). Un jour seul ou une période ; on retire en groupe.
export async function addPlanOffAction(form: FormData) {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const from = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(form.get('from'));
  const toRaw = String(form.get('to') ?? '');
  const to = /^\d{4}-\d{2}-\d{2}$/.test(toRaw) && toRaw >= from ? toRaw : from;
  await sql`insert into plan_off (student_id, day_from, day_to, created_by) values (${s.id}, ${from}, ${to}, ${u.id})`;
  revalidatePath('/parent', 'layout'); revalidatePath('/eleve', 'layout');
  redirect(`/parent/enfants/${s.id}?onglet=regles&partie=temps`);
}
export async function removePlanOffAction(form: FormData) {
  const u = await requireUser('parent');
  const s = await assertParentOf(u.id, z.string().uuid().parse(form.get('student')));
  const ids = form.getAll('ids').map(Number).filter(n => Number.isInteger(n) && n > 0);
  if (ids.length) await sql`delete from plan_off where student_id = ${s.id} and id in ${sql(ids)}`;
  revalidatePath('/parent', 'layout'); revalidatePath('/eleve', 'layout');
  redirect(`/parent/enfants/${s.id}?onglet=regles&partie=temps`);
}
