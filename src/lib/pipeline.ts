import 'server-only';
import { sql } from './db';
import { Review, SYSTEM_REVIEW } from './course-review';
import { publishVersion } from './import-course';
import { promptContext, pickExample } from './prompt-context';
import { buildPrompt, suggestOptions, FIGURE_RULE, MATH_RULE, EXCLUSION_RULE } from './prompt-builder';

// Circuit automatique des cours par Claude (maquette validée le 29/11/2026) :
// rédaction → relecture → correction → relecture… ; chaque étape par un agent séparé (contexte neuf, il ne voit que sa mission).
// Le relecteur dépose un rapport structuré ; « publiable » = aucun problème bloquant ni important (calculé ici, pas déclaré).
// Fin : publication automatique (ou « prêt à publier ») ; au bout de max_rounds relectures sans succès : « bloqué ».
// Aucune donnée d'élève : seulement le catalogue et les cours.

export type PipelineStatus = 'redaction' | 'relecture' | 'correction' | 'publie' | 'pret' | 'bloque' | 'arrete';
export const OPEN: PipelineStatus[] = ['redaction', 'relecture', 'correction'];
export const STATUS_LABEL: Record<PipelineStatus, string> = {
  redaction: 'Rédaction', relecture: 'Relecture', correction: 'Correction', publie: 'Publié', pret: 'Prêt à publier', bloque: 'Bloqué', arrete: 'Arrêté',
};
export const ROLE: Record<'redaction' | 'relecture' | 'correction', string> = { redaction: 'RÉDACTEUR', relecture: 'RELECTEUR', correction: 'CORRECTEUR' };
/** Une étape prise par un agent et restée sans dépôt plus longtemps que ça redevient libre (agent interrompu). */
const CLAIM_MINUTES = 90;

export type CircuitSettings = { max_rounds: number; auto_publish: boolean };
export async function circuitSettings(): Promise<CircuitSettings> {
  const [r] = await sql<{ value: Partial<CircuitSettings> }[]>`select value from app_settings where key = 'circuit'`;
  const v = r?.value ?? {};
  return { max_rounds: [2, 3, 4].includes(Number(v.max_rounds)) ? Number(v.max_rounds) : 3, auto_publish: v.auto_publish !== false };
}
export async function saveCircuitSettings(s: CircuitSettings, userId: string) {
  await sql`insert into app_settings (key, value, updated_by) values ('circuit', ${sql.json(s as never)}, ${userId})
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
}

const latestVersion = async (courseId: number) => (await sql<{ id: string; version: number; status: string }[]>`
  select id, version, status from course_versions where course_id = ${courseId} and status in ('draft', 'published') order by version desc limit 1`)[0] ?? null;

async function step(pipelineId: string | number, kind: string, round: number, detail: string, ids: { version?: string | null; review?: string | null } = {}) {
  await sql`insert into pipeline_steps (pipeline_id, kind, round, version_id, review_id, detail) values (${pipelineId}, ${kind}, ${round}, ${ids.version ?? null}, ${ids.review ?? null}, ${detail.slice(0, 1000)})`;
}

/** Commande d'un cours : rédaction s'il n'a pas de contenu, sinon relecture de sa dernière version. Rien si un circuit est déjà ouvert. */
export async function startPipeline(courseId: number, userId: string | null) {
  // jamais rien pour un cours retiré, désactivé ou exclu par le propriétaire (RM-CRS-020)
  if (!(await sql`select 1 from live_courses where id = ${courseId}`).length) return null;
  const s = await circuitSettings();
  const v = await latestVersion(courseId);
  const [p] = await sql<{ id: string }[]>`insert into course_pipelines (course_id, status, max_rounds, auto_publish, version_id, created_by)
    values (${courseId}, ${v ? 'relecture' : 'redaction'}, ${s.max_rounds}, ${s.auto_publish}, ${v?.id ?? null}, ${userId})
    on conflict (course_id) where status in ('redaction', 'relecture', 'correction') do nothing returning id::text`;
  return p?.id ?? null;
}

/** Brouillons déjà écrits et pas encore publiés (plus récents que la version publiée) : le circuit les reprend à la relecture. */
export async function adoptDrafts() {
  const rows = await sql<{ course_id: number }[]>`select distinct v.course_id from course_versions v join live_courses c on c.id = v.course_id
    where v.status = 'draft' and v.version > coalesce((select max(version) from course_versions p where p.course_id = v.course_id and p.status = 'published'), 0)
      and not exists (select 1 from course_pipelines q where q.course_id = v.course_id and (q.status in ('redaction', 'relecture', 'correction') or q.version_id = v.id))`;
  for (const r of rows) await startPipeline(r.course_id, null);
  return rows.length;
}

/** Tout ce qui doit entrer dans le circuit, sans geste de l'administrateur : anciennes commandes et brouillons non publiés. */
export async function adoptAll() {
  const { connectorTasks } = await import('./ai');
  const mine = await connectorTasks();
  if (!mine.includes('cours') && !mine.includes('relecture')) return;
  await adoptConnectorJobs();
  await adoptDrafts();
}

/** Commandes faites avant le circuit (file « jobs » du connecteur) : reprises dans le circuit. */
export async function adoptConnectorJobs() {
  const { connectorTasks } = await import('./ai');
  const mine = await connectorTasks();
  const kinds = [...(mine.includes('cours') ? ['cours'] : []), ...(mine.includes('relecture') ? ['relecture'] : [])];
  if (!kinds.length) return;
  const rows = await sql<{ id: string; course_id: number; user_id: string | null }[]>`
    select id::text, (payload->>'courseId')::int as course_id, payload->>'userId' as user_id from jobs
    where kind in ${sql(kinds)} and status in ('en_attente', 'en_cours') and payload ? 'courseId'`;
  for (const r of rows) {
    await startPipeline(r.course_id, r.user_id && /^[0-9a-f-]{36}$/i.test(r.user_id) ? r.user_id : null);
    await sql`update jobs set status = 'echec', finished_at = now(), progress = null, error = 'Reprise dans le circuit automatique' where id = ${r.id}`;
  }
}

export type Task = { id: string; course_id: number; title: string; code: string | null; status: 'redaction' | 'relecture' | 'correction'; round: number; max_rounds: number; claimed: boolean };
/** Étapes à faire, une par cours (la prochaine du circuit). */
export async function pendingTasks(): Promise<Task[]> {
  return sql<Task[]>`select p.id::text, p.course_id, c.title, c.code, p.status, p.round, p.max_rounds,
      (p.claimed_at is not null and p.claimed_at > now() - make_interval(mins => ${CLAIM_MINUTES})) as claimed
    from course_pipelines p join courses c on c.id = p.course_id
    where p.status in ('redaction', 'relecture', 'correction') and p.course_id in (select id from live_courses) order by p.id`;
}

async function openPipeline(id: string | number) {
  const [p] = await sql<{ id: string; course_id: number; status: PipelineStatus; round: number; max_rounds: number; auto_publish: boolean; version_id: string | null; review_id: string | null }[]>`
    select id::text, course_id, status, round, max_rounds, auto_publish, version_id, review_id from course_pipelines where id = ${Number(id)} and status in ('redaction', 'relecture', 'correction')`;
  return p ?? null;
}
export async function openPipelineFor(courseId: number) {
  const [p] = await sql<{ id: string; status: PipelineStatus }[]>`select id::text, status from course_pipelines where course_id = ${courseId} and status in ('redaction', 'relecture', 'correction')`;
  return p ?? null;
}

const DEPOT = (id: number) => `Dépôt : deposer_cours (cours_id ${id}) avec le document complet ; s'il est long, deposer_partie ×3 (« lecon » = tout sauf exercises et evaluation, « exercices » = la valeur de exercises, « evaluation ») puis finaliser_cours. Si le validateur refuse, corrige et redépose jusqu'à ce qu'il accepte.`;

/** Mission complète d'un agent : son rôle, ce qu'il doit lire, ce qu'il doit déposer. L'étape est marquée « prise ». */
export async function mission(taskId: number): Promise<{ text: string[] } | { error: string }> {
  const p = await openPipeline(taskId);
  if (!p) return { error: 'Tâche introuvable ou terminée : rappelle travail_en_attente.' };
  const ctx = await promptContext(p.course_id);
  if (!ctx) return { error: 'Cours introuvable dans le catalogue.' };
  await sql`update course_pipelines set claimed_at = now(), updated_at = now() where id = ${p.id}`;
  if (p.status === 'redaction') {
    const ex = pickExample(ctx.level.code, ctx.subject);
    return { text: [
      `Tu es l'agent RÉDACTEUR de Syllig Study (tâche ${p.id}). Rédige le cours « ${ctx.title} » (cours_id ${p.course_id}) en suivant exactement la consigne ci-dessous. Un autre agent le relira ensuite : soigne surtout l'exactitude des règles, des exemples, des corrigés et des barèmes.\n\n${buildPrompt(ctx, suggestOptions(ctx).options)}\n\nRappels : ${FIGURE_RULE}\n${MATH_RULE}\n${EXCLUSION_RULE}\n\n${DEPOT(p.course_id)}`,
      `Cours d'exemple (${ex.code}), à imiter pour la structure seulement :\n${ex.text}`,
    ] };
  }
  const [v] = await sql<{ version: number; document: unknown }[]>`select version, document from course_versions where id = ${p.version_id}`;
  if (!v) return { error: 'Version à examiner introuvable.' };
  if (p.status === 'relecture') {
    return { text: [`Tu es l'agent RELECTEUR de Syllig Study (tâche ${p.id}, relecture ${p.round}/${p.max_rounds}). Tu n'as pas écrit ce cours : relis-le d'un œil neuf et exigeant.\n\n${SYSTEM_REVIEW}\n\nDépose ton rapport avec deposer_relecture (tache_id ${p.id}) : verdict, synthese, problemes [{ gravite, ou, constat, correction }], points_forts. Ne modifie pas le cours toi-même. Seulement si l'outil deposer_relecture n'existe pas chez toi : s'il y a un problème bloquant ou important, dépose la version corrigée complète avec deposer_cours (cours_id ${p.course_id}) — un autre agent la relira ; sinon appelle terminer_tache (tache_id ${p.id}, resultat = ta synthèse).\n\nCours « ${ctx.title} », version ${v.version} (JSON) :\n${JSON.stringify(v.document)}`] };
  }
  const [r] = await sql<{ data: Review }[]>`select data from course_reviews where id = ${p.review_id}`;
  const todo = (r?.data.problemes ?? []).filter(x => x.gravite !== 'mineur' || (r?.data.problemes.length ?? 0) <= 12);
  return { text: [`Tu es l'agent CORRECTEUR de Syllig Study (tâche ${p.id}). Un relecteur a examiné le cours « ${ctx.title} » (cours_id ${p.course_id}) et a relevé les problèmes ci-dessous. Corrige-les tous, sans rien changer d'autre : même structure, même code, même niveau, même matière, même chapitre, même titre. Un schéma manquant s'ajoute en bloc « figure ».\n\n${FIGURE_RULE}\n${MATH_RULE}\n${EXCLUSION_RULE}\n\nProblèmes à corriger :\n${todo.map((x, i) => `${i + 1}. [${x.gravite}] ${x.ou} — ${x.constat} → ${x.correction}`).join('\n')}\n\n${DEPOT(p.course_id)}\n\nCours actuel, version ${v.version} (JSON) :\n${JSON.stringify(v.document)}`] };
}

/** Un cours vient d'être accepté par le validateur : la rédaction ou la correction est faite, la relecture suit. */
export async function onDeposit(courseId: number, versionId: string, version: number) {
  const [p] = await sql<{ id: string; round: number }[]>`
    update course_pipelines set status = 'relecture', version_id = ${versionId}, claimed_at = null, error = null, updated_at = now()
    where course_id = ${courseId} and status in ('redaction', 'correction') returning id::text, round`;
  if (!p) return null;
  await step(p.id, p.round === 1 ? 'redaction' : 'correction', p.round, `v${version}`, { version: versionId });
  return p.id;
}
/** Le relecteur a déposé directement une version corrigée (client sans deposer_relecture) : un NOUVEL agent devra la relire. */
export async function onReviewerCorrection(courseId: number, versionId: string, version: number) {
  const [p] = await sql<{ id: string; round: number; max_rounds: number }[]>`select id::text, round, max_rounds from course_pipelines where course_id = ${courseId} and status = 'relecture'`;
  if (!p) return null;
  await step(p.id, 'correction', p.round, `v${version} (corrigée par le relecteur)`, { version: versionId });
  if (p.round >= p.max_rounds) {
    await sql`update course_pipelines set status = 'bloque', version_id = ${versionId}, claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
    await step(p.id, 'bloque', p.round, `après ${p.max_rounds} tours : correction non relue`, { version: versionId });
    return { id: p.id, blocked: true };
  }
  await sql`update course_pipelines set version_id = ${versionId}, round = round + 1, claimed_at = null, error = null, updated_at = now() where id = ${p.id}`;
  return { id: p.id, blocked: false };
}

/** Dépôt refusé par le validateur : noté dans le circuit (l'agent corrige et redépose). */
export async function onRefused(courseId: number, errors: string) {
  await sql`update course_pipelines set error = ${('refusé par le validateur : ' + errors).slice(0, 1000)}, updated_at = now()
    where course_id = ${courseId} and status in ('redaction', 'correction')`;
}

const isPublishable = (r: Review) => !r.problemes.some(x => x.gravite === 'bloquant' || x.gravite === 'important');

/** Rapport de l'agent relecteur : enregistré, puis le circuit avance tout seul (correction, publication ou blocage). */
export async function depositReview(taskId: number, raw: unknown, agent = 'agent relecteur (Claude)') {
  const p = await openPipeline(taskId);
  if (!p) return { error: 'Tâche introuvable ou terminée.' };
  if (p.status !== 'relecture') return { error: `Cette tâche attend une ${STATUS_LABEL[p.status].toLowerCase()}, pas une relecture.` };
  if (!p.version_id) return { error: 'Aucune version à relire.' };
  const parsed = Review.safeParse(raw);
  if (!parsed.success) return { error: `Rapport mal formé : ${parsed.error.issues.slice(0, 4).map(i => `${i.path.join('.')} : ${i.message}`).join(' ; ')}. Attendu : verdict (publiable | a_corriger | a_reecrire), synthese, problemes [{ gravite (bloquant | important | mineur), ou, constat, correction }], points_forts [].` };
  const ok = isPublishable(parsed.data);
  const data: Review = { ...parsed.data, verdict: ok ? 'publiable' : parsed.data.verdict === 'publiable' ? 'a_corriger' : parsed.data.verdict };
  const [rv] = await sql<{ id: string }[]>`insert into course_reviews (course_id, version_id, provider, model, data)
    values (${p.course_id}, ${p.version_id}, 'claude-connecteur', ${agent}, ${sql.json(data)}) returning id`;
  const n = (g: string) => data.problemes.filter(x => x.gravite === g).length;
  const summary = ok ? 'publiable' : ['bloquant', 'important', 'mineur'].filter(g => n(g)).map(g => `${n(g)} ${g}${n(g) > 1 ? 's' : ''}`).join(', ');
  await step(p.id, 'relecture', p.round, summary, { version: p.version_id, review: rv.id });
  if (ok) {
    const [v] = await sql<{ status: string; version: number }[]>`select status, version from course_versions where id = ${p.version_id}`;
    if (p.auto_publish) {
      if (v?.status === 'draft') await publishVersion(p.version_id);
      await sql`update course_pipelines set status = 'publie', review_id = ${rv.id}, claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
      await step(p.id, 'publication', p.round, v?.status === 'draft' ? `v${v.version} publiée` : `v${v?.version} déjà publiée`, { version: p.version_id });
      return { done: `Relecture enregistrée : publiable. Cours publié (v${v?.version}). Tâche terminée.` };
    }
    await sql`update course_pipelines set status = 'pret', review_id = ${rv.id}, claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
    await step(p.id, 'publication', p.round, `v${v?.version} prête`, { version: p.version_id });
    return { done: 'Relecture enregistrée : publiable. Cours prêt à publier. Tâche terminée.' };
  }
  if (p.round >= p.max_rounds) {
    await sql`update course_pipelines set status = 'bloque', review_id = ${rv.id}, claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
    await step(p.id, 'bloque', p.round, `après ${p.max_rounds} tours : ${summary}`, { review: rv.id });
    return { done: `Relecture enregistrée. Après ${p.max_rounds} tours, le cours reste bloqué : l’administrateur décidera. Tâche terminée.` };
  }
  await sql`update course_pipelines set status = 'correction', round = round + 1, review_id = ${rv.id}, claimed_at = null, updated_at = now() where id = ${p.id}`;
  return { done: `Relecture enregistrée (${summary}). Une correction (tâche ${p.id}) est maintenant à faire par un autre agent, le correcteur.` };
}

/** Actions de l'administrateur sur des circuits cochés. */
export async function stopPipelines(ids: number[]) {
  if (!ids.length) return;
  const rows = await sql<{ id: string; round: number }[]>`update course_pipelines set status = 'arrete', claimed_at = null, finished_at = now(), updated_at = now()
    where id in ${sql(ids)} and status in ('redaction', 'relecture', 'correction') returning id::text, round`;
  for (const r of rows) await step(r.id, 'refus', r.round, 'Arrêté par l’administrateur');
}
/** Un tour de plus pour un circuit terminé, bloqué ou arrêté : nouvelle relecture de la dernière version. */
export async function relaunchPipelines(ids: number[], userId: string) {
  if (!ids.length) return 0;
  const rows = await sql<{ course_id: number }[]>`select course_id from course_pipelines where id in ${sql(ids)} and status not in ('redaction', 'relecture', 'correction')`;
  let n = 0;
  for (const r of rows) if (await startPipeline(r.course_id, userId)) n++;
  return n;
}

/** Revenir à la version publiée précédente (si la publication automatique ne convient pas). */
export async function restorePrevious(courseId: number) {
  return sql.begin(async tx => {
    const [cur] = await tx<{ id: string; version: number }[]>`select id, version from course_versions where course_id = ${courseId} and status = 'published' for update`;
    if (!cur) return null;
    const [prev] = await tx<{ id: string; version: number }[]>`select id, version from course_versions where course_id = ${courseId} and status = 'archived'
      and published_at is not null and version < ${cur.version} order by version desc limit 1`;
    if (!prev) return null;
    await tx`update course_versions set status = 'archived' where id = ${cur.id}`;
    await tx`update course_versions set status = 'published' where id = ${prev.id}`;
    return prev.version;
  });
}
