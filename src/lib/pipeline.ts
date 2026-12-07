import 'server-only';
import { sql } from './db';
import { Review, SYSTEM_REVIEW } from './course-review';
import { publishVersion } from './import-course';
import { promptContext, pickExample } from './prompt-context';
import { buildPrompt, suggestOptions, FIGURE_RULE, MATH_RULE, EXCLUSION_RULE, ALT_RULE } from './prompt-builder';

// Circuit automatique des cours par Claude (maquette validée le 29/11/2026, qualité des cours le 30/11/2026) :
// feu vert du propriétaire d'abord (RM-CRS-021), puis rédaction → relecture → correction → relecture… ; chaque étape par un agent
// séparé (contexte neuf, il ne voit que sa mission). À chaque version déposée : calculs refaits par la machine et cohérence
// (src/lib/course-checks.ts), et seconde relecture indépendante par un AUTRE agent Claude (étape « relecture_croisee », depuis le
// 06/12/2026 : tout par Claude, Mistral seulement pour les données d'élèves), qui ne voit pas la première. « Publiable » = les deux relectures sans problème bloquant ni important ET aucun échec des contrôles (calculé ici).
// Fin : publication automatique (ou « prêt à publier ») ; au bout de max_rounds relectures sans succès : « bloqué ».
// Aucune donnée d'élève : seulement le catalogue, les cours et les signalements (question et raison, sans nom).

export type PipelineStatus = 'redaction' | 'relecture' | 'verification' | 'correction' | 'publie' | 'pret' | 'bloque' | 'arrete';
export const OPEN: PipelineStatus[] = ['redaction', 'relecture', 'verification', 'correction'];
export const STATUS_LABEL: Record<PipelineStatus, string> = {
  redaction: 'Rédaction', relecture: 'Relecture', verification: 'Vérification', correction: 'Correction', publie: 'Publié', pret: 'Prêt à publier', bloque: 'Bloqué', arrete: 'Arrêté',
};
const OPEN_SQL = () => sql`('redaction', 'relecture', 'verification', 'correction')`;
export const ROLE: Record<'redaction' | 'relecture' | 'relecture_croisee' | 'correction', string> = { redaction: 'RÉDACTEUR', relecture: 'RELECTEUR', relecture_croisee: 'SECOND RELECTEUR', correction: 'CORRECTEUR' };
/** Une étape prise par un agent et restée sans dépôt plus longtemps que ça redevient libre (agent interrompu). */
export const CLAIM_MINUTES = 90;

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
export const NOTE_MAX = 1500;
/** Précision du propriétaire (RM-CRS-034) : texte libre, espaces resserrés, 1 500 caractères au plus ; vide = aucune. */
export const cleanNote = (n: unknown) => String(n ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, NOTE_MAX) || null;
export async function startPipeline(courseId: number, userId: string | null, note?: string | null) {
  // jamais rien sans le feu vert du propriétaire, ni pour un cours retiré, désactivé ou exclu (RM-CRS-020, RM-CRS-021)
  if (await (await import('./quality')).gate(courseId)) return null;
  const s = await circuitSettings();
  const v = await latestVersion(courseId);
  const n = cleanNote(note);
  const [p] = await sql<{ id: string }[]>`insert into course_pipelines (course_id, status, max_rounds, auto_publish, version_id, created_by, note)
    values (${courseId}, ${v ? 'relecture' : 'redaction'}, ${s.max_rounds}, ${s.auto_publish}, ${v?.id ?? null}, ${userId}, ${n})
    on conflict (course_id) where status in ('redaction', 'relecture', 'verification', 'correction') do nothing returning id::text`;
  if (p && n) await step(p.id, 'demande', 1, `Précision : « ${n} »`, { version: v?.id ?? null });
  if (p && v) await enterReview(p.id, 1, v.id);
  return p?.id ?? null;
}

/** Une version entre en relecture : contrôles de la machine aussitôt (preuves) ; les deux relectures suivent, par deux agents Claude. */
async function enterReview(pipelineId: string | number, round: number, versionId: string, onlyFigures?: string) {
  await sql`update course_pipelines set review_started_at = now() where id = ${Number(pipelineId)}`;
  const q = await import('./quality');
  const r = await q.runMachineChecks(versionId);   // preuves gardées dans tous les cas
  // ajout de schémas : le texte est celui de la version en ligne ; le contrôle qui compte est « rien d'autre que des schémas » (RM-CRS-033)
  if (onlyFigures) await step(pipelineId, 'controles', round, onlyFigures, { version: versionId });
  else if (r) await step(pipelineId, 'controles', round, r.summary, { version: versionId });
}
/** Seconde relecture faite (résultat connu) pour la version examinée depuis le début de la relecture. */
const CROSS_DONE = () => sql`exists (select 1 from course_checks k where k.version_id = p.version_id and k.kind = 'relecture_croisee' and k.ok is not null
  and k.at >= coalesce(p.review_started_at, '-infinity'))`;

/** Brouillons déjà écrits et pas encore publiés (plus récents que la version publiée) : le circuit les reprend à la relecture. */
export async function adoptDrafts() {
  // seulement ce que le propriétaire a retenu (RM-CRS-021)
  const rows = await sql<{ course_id: number }[]>`select distinct v.course_id from course_versions v join live_courses c on c.id = v.course_id
    join course_approval a on a.id = v.course_id and a.approval = 'retenu'
    where v.status = 'draft' and v.version > coalesce((select max(version) from course_versions p where p.course_id = v.course_id and p.status = 'published'), 0)
      -- seulement le dernier brouillon : un brouillon plus ancien d'un cours « bloqué » ne doit pas le relancer tout seul
      and v.version = (select max(w.version) from course_versions w where w.course_id = v.course_id and w.status = 'draft')
      and not exists (select 1 from course_pipelines q where q.course_id = v.course_id and (q.status in ${OPEN_SQL()} or q.version_id = v.id))`;
  for (const r of rows) await startPipeline(r.course_id, null);
  return rows.length;
}

/** Tout ce qui doit entrer dans le circuit, sans geste de l'administrateur : anciennes commandes et brouillons non publiés. */
export async function adoptAll() {
  await (await import('./quality')).retryCrossReviews().catch(() => 0);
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
  const { gate } = await import('./quality');
  for (const r of rows) {
    const refused = await gate(r.course_id);
    if (!refused) await startPipeline(r.course_id, r.user_id && /^[0-9a-f-]{36}$/i.test(r.user_id) ? r.user_id : null);
    await sql`update jobs set status = 'echec', finished_at = now(), progress = null, error = ${refused ?? 'Reprise dans le circuit automatique'} where id = ${r.id}`;
  }
}

export type Task = { id: string; course_id: number; title: string; code: string | null; status: 'redaction' | 'relecture' | 'relecture_croisee' | 'correction'; round: number; max_rounds: number; claimed: boolean; purpose: Purpose; free_at: string | null };
export type Purpose = 'complet' | 'schemas' | 'autrement';
/** Circuits courts sur un cours en ligne : ajout de schémas (RM-CRS-033) ou d'explications « autrement » (RM-CRS-042). */
export const isShort = (x: Purpose) => x !== 'complet';
const WHAT: Record<Exclude<Purpose, 'complet'>, { added: string; worker: string }> = {
  schemas: { added: 'des schémas', worker: 'le schématiste' },
  autrement: { added: 'des explications « autrement »', worker: 'l’explicateur' },
};
/** Étapes à faire, une par cours (la prochaine du circuit) ; « vérification » sans seconde relecture = tâche du second relecteur. */
export async function pendingTasks(): Promise<Task[]> {
  return sql<Task[]>`select p.id::text, p.course_id, c.title, c.code, case when p.status = 'verification' then 'relecture_croisee' else p.status end as status, p.round, p.max_rounds, p.purpose,
      (p.claimed_at is not null and p.claimed_at > now() - make_interval(mins => ${CLAIM_MINUTES})) as claimed,
      to_char((p.claimed_at + make_interval(mins => ${CLAIM_MINUTES})) at time zone 'Europe/Paris', 'HH24:MI') as free_at
    from course_pipelines p join courses c on c.id = p.course_id
    where (p.status in ('redaction', 'relecture', 'correction') or (p.status = 'verification' and not ${CROSS_DONE()})) and p.course_id in (select id from live_courses)
      and p.course_id in (select id from course_approval where approval = 'retenu') order by p.id`;
}

/** Un agent rend la tâche qu'il ne doit pas faire (ex. relire son propre travail) : elle redevient libre aussitôt. */
export async function releaseTask(taskId: number) {
  if (!Number.isInteger(taskId)) return false;
  const r = await sql`update course_pipelines set claimed_at = null, updated_at = now() where id = ${taskId} and status in ${OPEN_SQL()} returning id`;
  return r.length > 0;
}

async function crossDone(p: { id: string }) {
  const [r] = await sql<{ done: boolean }[]>`select ${CROSS_DONE()} as done from course_pipelines p where p.id = ${Number(p.id)}`;
  return !!r?.done;
}
async function openPipeline(id: string | number) {
  const [p] = await sql<{ id: string; course_id: number; status: PipelineStatus; round: number; max_rounds: number; auto_publish: boolean; version_id: string | null; review_id: string | null; review_started_at: Date | null; purpose: Purpose; note: string | null; base_version_id: string | null }[]>`
    select id::text, course_id, status, round, max_rounds, auto_publish, version_id, review_id, review_started_at, purpose, note, base_version_id from course_pipelines where id = ${Number(id)} and status in ${OPEN_SQL()}`;
  return p ?? null;
}
export async function openPipelineFor(courseId: number) {
  const [p] = await sql<{ id: string; status: PipelineStatus; purpose: Purpose }[]>`select id::text, status, purpose from course_pipelines where course_id = ${courseId} and status in ${OPEN_SQL()}`;
  return p ?? null;
}

/** Précision du propriétaire dans la mission des relecteurs : chaque point vérifié, non réglé = « important » (RM-CRS-034). */
const ownerPoints = (note: string | null) => note ? `

POINTS SIGNALÉS PAR LE PROPRIÉTAIRE (à vérifier un par un) :
${note}
Pour chaque point : s'il n'est pas réglé dans la version que tu relis, relève-le comme un problème « important » (ou « bloquant » s'il s'agit d'une erreur de fond), avec la correction attendue. Relis aussi le reste du cours comme d'habitude.` : '';

const DEPOT = (id: number) => `Dépôt : deposer_cours (cours_id ${id}) avec le document complet ; s'il est long, deposer_partie ×3 (« lecon » = tout sauf exercises et evaluation, « exercices » = la valeur de exercises, « evaluation ») puis finaliser_cours. Si le validateur refuse, corrige et redépose jusqu'à ce qu'il accepte.`;

/** Mission complète d'un agent : son rôle, ce qu'il doit lire, ce qu'il doit déposer. L'étape est marquée « prise ». */
export async function mission(taskId: number): Promise<{ text: string[] } | { error: string }> {
  const p = await openPipeline(taskId);
  if (!p) return { error: 'Tâche introuvable ou terminée : rappelle travail_en_attente.' };
  const crossTodo = p.status === 'verification' && !(await crossDone(p));
  if (p.status === 'verification' && !crossTodo) return { error: 'Cette tâche est en vérification : rien à faire pour un agent. Rappelle travail_en_attente.' };
  const refused = await (await import('./quality')).gate(p.course_id);
  if (refused) return { error: refused };
  const ctx = await promptContext(p.course_id);
  if (!ctx) return { error: 'Cours introuvable dans le catalogue.' };
  await sql`update course_pipelines set claimed_at = now(), updated_at = now() where id = ${p.id}`;
  const q = await import('./quality');
  const [vdoc] = p.version_id ? await sql<{ document: { attendus?: unknown } }[]>`select document from course_versions where id = ${p.version_id}` : [];
  const ref = await q.courseRef(p.course_id, vdoc?.document);
  const { attendusForWriter, attendusForReview } = await import('./attendus');
  if (p.purpose === 'schemas') return schemasMission(p, ctx.title, crossTodo);
  if (p.purpose === 'autrement') return altMission(p, ctx.title, crossTodo);
  if (p.status === 'redaction') {
    const ex = pickExample(ctx.level.code, ctx.subject);
    // cours modèles de la même matière (bien compris ET bien réussis par au moins 8 élèves, RM-CRS-039) : exemples de clarté
    const [sub] = await sql<{ id: number }[]>`select ch.subject_id as id from courses c join chapters ch on ch.id = c.chapter_id where c.id = ${p.course_id}`;
    const models = sub ? await (await import('./ratings')).modelCourses(sub.id, p.course_id) : [];
    const modelsText = models.length ? `\n\nCours modèles de la même matière, jugés clairs par les élèves ET bien réussis (au moins 8 élèves) : ${models.map(m => `« ${m.title} » (cours_id ${m.id})`).join(', ')}. Lis-les avec lire_cours avant d'écrire et inspire-toi de leur façon d'expliquer (progression, exemples résolus, mots expliqués), sans en copier le contenu.` : '';
    return { text: [
      `Tu es l'agent RÉDACTEUR de Syllig Study (tâche ${p.id}). Rédige le cours « ${ctx.title} » (cours_id ${p.course_id}) en suivant exactement la consigne ci-dessous. Un autre agent le relira ensuite : soigne surtout l'exactitude des règles, des exemples, des corrigés et des barèmes.\n\n${buildPrompt(ctx, suggestOptions(ctx).options)}${p.note ? `\n\nPrécision du propriétaire, à respecter : « ${p.note} »` : ''}\n\nRappels : ${FIGURE_RULE}\n${MATH_RULE}\n${EXCLUSION_RULE}\n\n${DEPOT(p.course_id)}${modelsText}`,
      `Cours d'exemple (${ex.code}), à imiter pour la structure seulement :\n${ex.text}`,
    ] };
  }
  const [v] = await sql<{ version: number; document: unknown }[]>`select version, document from course_versions where id = ${p.version_id}`;
  if (!v) return { error: 'Version à examiner introuvable.' };
  const asked = ownerPoints(p.note);
  if (crossTodo) {
    // second relecteur : un autre agent, qui ne voit ni la première relecture ni son auteur
    const usage = await q.usageForMission(p.course_id) + (ref ? attendusForReview(ref) : '');
    return { text: [`Tu es l'agent SECOND RELECTEUR de Syllig Study (tâche ${p.id}, relecture ${p.round}/${p.max_rounds}). Tu n'as ni écrit ce cours ni vu sa première relecture : ta relecture doit être entièrement indépendante, d'un œil neuf et exigeant. Les calculs et la cohérence sont refaits à part par la machine.${asked}\n\n${SYSTEM_REVIEW}${usage}\n\nDépose ton rapport avec deposer_relecture (tache_id ${p.id}) : verdict, synthese, problemes [{ gravite, ou, constat, correction }], points_forts. Ne modifie pas le cours toi-même. Si l'outil deposer_relecture n'existe pas chez toi et que tu ne relèves aucun problème bloquant ni important : terminer_tache (tache_id ${p.id}, resultat = ta synthèse).\n\nCours « ${ctx.title} », version ${v.version} (JSON) :\n${JSON.stringify(v.document)}`] };
  }
  if (p.status === 'relecture') {
    const usage = await q.usageForMission(p.course_id) + (ref ? attendusForReview(ref) : '');
    return { text: [`Tu es l'agent RELECTEUR de Syllig Study (tâche ${p.id}, relecture ${p.round}/${p.max_rounds}). Tu n'as pas écrit ce cours : relis-le d'un œil neuf et exigeant. Les calculs et la cohérence sont refaits par la machine ; un autre agent fera une seconde relecture indépendante.${asked}\n\n${SYSTEM_REVIEW}${usage}\n\nDépose ton rapport avec deposer_relecture (tache_id ${p.id}) : verdict, synthese, problemes [{ gravite, ou, constat, correction }], points_forts. Ne modifie pas le cours toi-même. Seulement si l'outil deposer_relecture n'existe pas chez toi : s'il y a un problème bloquant ou important, dépose la version corrigée complète avec deposer_cours (cours_id ${p.course_id}) — un autre agent la relira ; sinon appelle terminer_tache (tache_id ${p.id}, resultat = ta synthèse).\n\nCours « ${ctx.title} », version ${v.version} (JSON) :\n${JSON.stringify(v.document)}`] };
  }
  // problèmes de toutes les sources, chacun avec la sienne : relecture de Claude, seconde relecture, calculs et cohérence de la machine
  const todo = await q.blockingProblems(p.version_id!, p.review_id, p.review_started_at);
  return { text: [`Tu es l'agent CORRECTEUR de Syllig Study (tâche ${p.id}). Deux relecteurs indépendants et les contrôles de la machine ont examiné le cours « ${ctx.title} » (cours_id ${p.course_id}) et relevé les problèmes ci-dessous (la source de chacun est entre crochets). Corrige-les tous, sans rien changer d'autre : même structure, même code, même niveau, même matière, même chapitre, même titre. Un schéma manquant s'ajoute en bloc « figure » ; une explication « autrement » manquante, dans le champ « autrement » de la partie. Les calculs signalés par la machine ont été refaits exactement : corrige la réponse attendue (et les réponses acceptées) ou l'énoncé.${p.note ? `\n\nLe propriétaire a demandé, pour cette relecture : « ${p.note} ». Les points qu'il a signalés et qui ne sont pas encore réglés figurent dans la liste ci-dessous.` : ''}\n\n${FIGURE_RULE}\n${ALT_RULE}\n${MATH_RULE}\n${EXCLUSION_RULE}${ref ? `\n\n${attendusForWriter(ref)}` : ''}\n\nProblèmes à corriger :\n${todo.map((x, i) => `${i + 1}. [${x.source} · ${x.gravite}] ${x.ou} — ${x.constat} → ${x.correction}`).join('\n')}\n\n${DEPOT(p.course_id)}\n\nCours actuel, version ${v.version} (JSON) :\n${JSON.stringify(v.document)}`] };
}

/** Un cours vient d'être accepté par le validateur : la rédaction ou la correction est faite, la relecture suit. */
export async function onDeposit(courseId: number, versionId: string, version: number) {
  const [p] = await sql<{ id: string; round: number; purpose: Purpose; base_version_id: string | null }[]>`
    update course_pipelines set status = 'relecture', version_id = ${versionId}, claimed_at = null, error = null, updated_at = now()
    where course_id = ${courseId} and status in ('redaction', 'correction') returning id::text, round, purpose, base_version_id`;
  if (!p) return null;
  if (p.purpose === 'schemas') {
    const r = await schemasCheck(p.base_version_id, versionId);
    await step(p.id, 'schemas', p.round, `v${version} : ${r ? addedText(r) : 'schémas ajoutés'}`, { version: versionId });
    await enterReview(p.id, p.round, versionId, r ? `Seuls des schémas${r.links ? ` (et ${r.links} phrase${r.links > 1 ? 's' : ''} de renvoi)` : ''} ont été ajoutés ; aucun autre changement` : 'Seuls des schémas ont été ajoutés');
    return p.id;
  }
  if (p.purpose === 'autrement') {
    const r = await altCheck(p.base_version_id, versionId);
    await step(p.id, 'autrement', p.round, `v${version} : ${r ? `${r.added} explication${r.added > 1 ? 's' : ''} « autrement » ajoutée${r.added > 1 ? 's' : ''}` : 'explications ajoutées'}`, { version: versionId });
    await enterReview(p.id, p.round, versionId, 'Seules des explications « autrement » ont été ajoutées ; aucun autre changement');
    return p.id;
  }
  await step(p.id, p.round === 1 ? 'redaction' : 'correction', p.round, `v${version}`, { version: versionId });
  await enterReview(p.id, p.round, versionId);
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
  await enterReview(p.id, p.round + 1, versionId);
  return { id: p.id, blocked: false };
}

/** Dépôt refusé par le validateur : noté dans le circuit (l'agent corrige et redépose). */
export async function onRefused(courseId: number, errors: string) {
  await sql`update course_pipelines set error = ${('refusé par le validateur : ' + errors).slice(0, 1000)}, updated_at = now()
    where course_id = ${courseId} and status in ('redaction', 'correction')`;
}

const isPublishable = (r: Review) => !r.problemes.some(x => x.gravite === 'bloquant' || x.gravite === 'important');

/** Rapport d'un agent relecteur (premier ou second) : enregistré ; le circuit avance tout seul dès que les deux relectures et les contrôles sont là. */
export async function depositReview(taskId: number, raw: unknown, agent = 'agent relecteur (Claude)') {
  const p = await openPipeline(taskId);
  if (!p) return { error: 'Tâche introuvable ou terminée.' };
  const cross = p.status === 'verification' && !(await crossDone(p));
  if (p.status !== 'relecture' && !cross) return { error: `Cette tâche attend une ${STATUS_LABEL[p.status].toLowerCase()}, pas une relecture.` };
  if (!p.version_id) return { error: 'Aucune version à relire.' };
  const parsed = Review.safeParse(raw);
  if (!parsed.success) return { error: `Rapport mal formé : ${parsed.error.issues.slice(0, 4).map(i => `${i.path.join('.')} : ${i.message}`).join(' ; ')}. Attendu : verdict (publiable | a_corriger | a_reecrire), synthese, problemes [{ gravite (bloquant | important | mineur), ou, constat, correction }], points_forts [].` };
  if (cross) {
    await (await import('./quality')).recordCrossReview(p.course_id, p.version_id, Number(p.id), p.round, parsed.data, 'second agent relecteur (Claude)');
    await sql`update course_pipelines set claimed_at = null, updated_at = now() where id = ${p.id}`;
    const r = await advance(Number(p.id));
    return { done: `Seconde relecture enregistrée. ${r}` };
  }
  const ok = isPublishable(parsed.data);
  const data: Review = { ...parsed.data, verdict: ok ? 'publiable' : parsed.data.verdict === 'publiable' ? 'a_corriger' : parsed.data.verdict };
  const [rv] = await sql<{ id: string }[]>`insert into course_reviews (course_id, version_id, provider, model, data)
    values (${p.course_id}, ${p.version_id}, 'claude-connecteur', ${agent}, ${sql.json(data)}) returning id`;
  await step(p.id, 'relecture', p.round, (await import('./quality')).reviewSummary(data), { version: p.version_id, review: rv.id });
  await sql`update course_pipelines set status = 'verification', review_id = ${rv.id}, claimed_at = null, updated_at = now() where id = ${p.id}`;
  const r = await advance(Number(p.id));
  return { done: `Relecture enregistrée. ${r}` };
}

/** Décision du circuit (étape « vérification ») : il faut la relecture de Claude, la seconde relecture et les contrôles de la machine
 *  sur la version examinée. Tout est vert → publication ; sinon correction (problèmes de toutes les sources) ou blocage. */
export async function advance(pipelineId: number): Promise<string> {
  const p = await openPipeline(pipelineId);
  if (!p || p.status !== 'verification' || !p.version_id) return 'Tâche terminée.';
  const q = await import('./quality');
  const k = await q.latestChecks(p.version_id, p.review_started_at);
  const cross = k.relecture_croisee;
  if (!cross || cross.ok === null) return `Première relecture faite. La seconde relecture (tâche ${p.id}) est maintenant à faire par un AUTRE agent, le second relecteur, qui ne voit pas la première.`;
  const [rv] = await sql<{ data: Review }[]>`select data from course_reviews where id = ${p.review_id}`;
  const claudeOk = !!rv && isPublishable(rv.data);
  const prog = await q.versionProgramme(p.version_id);
  const progOk = !prog?.unknown.length;
  // ajout de schémas : le texte n'a pas bougé (prouvé au dépôt) ; on vérifie seulement que la base est toujours la version en ligne
  const baseOk = !isShort(p.purpose) || !!(await sql`select 1 from course_versions where id = ${p.base_version_id} and status = 'published'`).length;
  const machineOk = isShort(p.purpose) ? baseOk : k.calculs?.ok !== false && k.coherence?.ok === true && progOk;
  const ok = claudeOk && cross.ok === true && machineOk;
  await sql`update course_pipelines set error = null where id = ${p.id}`;
  if (ok) {
    const [v] = await sql<{ status: string; version: number }[]>`select status, version from course_versions where id = ${p.version_id}`;
    if (p.auto_publish) {
      if (v?.status === 'draft') await publishVersion(p.version_id);
      await sql`update course_pipelines set status = 'publie', claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
      await step(p.id, 'publication', p.round, v?.status === 'draft' ? `v${v.version} publiée` : `v${v?.version} déjà publiée`, { version: p.version_id });
      // les signalements ouverts ont été donnés aux relecteurs : traités par cette version
      if (!isShort(p.purpose)) await sql`update course_reports set status = 'traite', handled_at = now() where course_id = ${p.course_id} and status = 'ouvert'`;
      return `Deux relectures et contrôles sans problème : cours publié (v${v?.version}). Tâche terminée.`;
    }
    await sql`update course_pipelines set status = 'pret', claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
    await step(p.id, 'publication', p.round, `v${v?.version} prête`, { version: p.version_id });
    return 'Deux relectures et contrôles sans problème : cours prêt à publier. Tâche terminée.';
  }
  const what = p.purpose === 'autrement' ? 'des explications « autrement »' : 'des schémas';
  const why = isShort(p.purpose)
    ? [!claudeOk && `relecture ${what}`, cross.ok !== true && `seconde relecture ${what}`, !baseOk && 'la version en ligne a changé entre-temps'].filter(Boolean).join(', ')
    : [!claudeOk && 'relecture', cross.ok !== true && 'seconde relecture', k.calculs?.ok === false && 'calculs', k.coherence?.ok !== true && 'cohérence', !progOk && 'programme'].filter(Boolean).join(', ');
  if (!baseOk) {
    await sql`update course_pipelines set status = 'bloque', claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
    await step(p.id, 'bloque', p.round, why, { review: p.review_id });
    return `Le cours a changé de version en ligne pendant l'ajout ${p.purpose === 'autrement' ? 'des explications « autrement »' : 'de schémas'} : bloqué, l’administrateur décidera. Tâche terminée.`;
  }
  if (p.round >= p.max_rounds) {
    await sql`update course_pipelines set status = 'bloque', claimed_at = null, finished_at = now(), updated_at = now() where id = ${p.id}`;
    await step(p.id, 'bloque', p.round, `après ${p.max_rounds} tours : ${why}`, { review: p.review_id });
    return `Après ${p.max_rounds} tours, le cours reste bloqué (${why}) : l’administrateur décidera. Tâche terminée.`;
  }
  await sql`update course_pipelines set status = 'correction', round = round + 1, claimed_at = null, updated_at = now() where id = ${p.id}`;
  return `Problèmes relevés (${why}) : une correction (tâche ${p.id}) est maintenant à faire par un autre agent, ${isShort(p.purpose) ? WHAT[p.purpose as Exclude<Purpose, 'complet'>].worker : 'le correcteur'}.`;
}

/** Actions de l'administrateur sur des circuits cochés. */
export async function stopPipelines(ids: number[]) {
  if (!ids.length) return;
  const rows = await sql<{ id: string; round: number }[]>`update course_pipelines set status = 'arrete', claimed_at = null, finished_at = now(), updated_at = now()
    where id in ${sql(ids)} and status in ${OPEN_SQL()} returning id::text, round`;
  for (const r of rows) await step(r.id, 'refus', r.round, 'Arrêté par l’administrateur');
}
/** Un tour de plus pour un circuit terminé, bloqué ou arrêté : nouvelle relecture de la dernière version. */
export async function relaunchPipelines(ids: number[], userId: string) {
  if (!ids.length) return 0;
  const rows = await sql<{ course_id: number; purpose: Purpose; note: string | null; base_version_id: string | null; version_id: string | null }[]>`
    select course_id, purpose, note, base_version_id, version_id from course_pipelines where id in ${sql(ids)} and status not in ${OPEN_SQL()}`;
  let n = 0;
  for (const r of rows) {
    if (isShort(r.purpose)) { if (await relaunchShort(r, userId, r.purpose as Exclude<Purpose, 'complet'>)) n++; }
    else if (await startPipeline(r.course_id, userId, r.note)) n++;
  }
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
    await tx`update course_versions set status = 'archived', archived_at = now() where id = ${cur.id}`;
    await tx`update course_versions set status = 'published', published_at = now(), archived_at = null where id = ${prev.id}`;   // remise en ligne datée (RM-CRS-031)
    return prev.version;
  });
}

/** Tunnel › À trancher › Publier : la version examinée du dernier circuit (prêt ou bloqué) est publiée par l'administrateur. */
export async function publishFromPipelines(courseIds: number[]) {
  if (!courseIds.length) return 0;
  const rows = await sql<{ id: string; round: number; version_id: string | null }[]>`select distinct on (course_id) id::text, round, version_id from course_pipelines
    where course_id in ${sql(courseIds)} order by course_id, id desc`;
  let n = 0;
  for (const p of rows) {
    const [cur] = await sql<{ status: string }[]>`select status from course_pipelines where id = ${Number(p.id)}`;
    if (!p.version_id || !['pret', 'bloque'].includes(cur?.status ?? '')) continue;
    const [v] = await sql<{ status: string; version: number }[]>`select status, version from course_versions where id = ${p.version_id}`;
    if (v?.status === 'draft') await publishVersion(p.version_id);
    await sql`update course_pipelines set status = 'publie', finished_at = now(), updated_at = now() where id = ${Number(p.id)}`;
    await step(p.id, 'publication', p.round, `v${v?.version} publiée par l’administrateur`, { version: p.version_id });
    n++;
  }
  return n;
}

// ───────── Ajouter des schémas (maquette validée le 06/12/2026, RM-CRS-033) ─────────
// Circuit court sur un cours EN LIGNE : un agent SCHÉMATISTE ajoute des schémas ; la machine refuse tout autre changement
// (src/lib/figure-add.ts) ; deux relecteurs indépendants ne jugent que les schémas ajoutés ; sortie automatique si tout est vert,
// sinon « À trancher ». La version en ligne reste visible des élèves pendant tout le circuit.

async function docOf(versionId: string | null) {
  if (!versionId) return null;
  const [v] = await sql<{ document: unknown; version: number }[]>`select document, version from course_versions where id = ${versionId}`;
  if (!v) return null;
  const { CourseDocument } = await import('./course-format');
  const d = CourseDocument.safeParse(v.document);
  return d.success ? { doc: d.data, version: v.version } : null;
}
async function altCheck(baseId: string | null, versionId: string) {
  const [b, n] = [await docOf(baseId), await docOf(versionId)];
  if (!b || !n) return null;
  return (await import('./alt-add')).altOnly(b.doc, n.doc);
}
async function schemasCheck(baseId: string | null, versionId: string) {
  const [b, n] = [await docOf(baseId), await docOf(versionId)];
  if (!b || !n) return null;
  return (await import('./figure-add')).figuresOnly(b.doc, n.doc);
}
function addedText(r: import('./figure-add').FigureAddResult) {
  const t = r.added.lesson + r.added.exercises + r.added.evaluation;
  const out = r.added.exercises + r.added.evaluation;
  return `${t} schéma${t > 1 ? 's' : ''} ajouté${t > 1 ? 's' : ''} : ${r.added.lesson} dans la leçon, ${out} ailleurs`;
}

export type SchemasStart = { started: number; skipped: { id: number; why: string }[] };
/** Commande groupée « Ajouter des schémas (Claude) » : seulement des cours retenus, déjà en ligne, sans circuit ouvert. */
export const startSchemas = (courseIds: number[], userId: string | null, note?: string | null) => startShort('schemas', courseIds, userId, note);
/** Commande groupée « Ajouter “autrement” (Claude) » (RM-CRS-042) : mêmes conditions que les schémas. */
export const startAutrement = (courseIds: number[], userId: string | null, note?: string | null) => startShort('autrement', courseIds, userId, note);
async function startShort(purpose: Exclude<Purpose, 'complet'>, courseIds: number[], userId: string | null, note?: string | null): Promise<SchemasStart> {
  const out: SchemasStart = { started: 0, skipped: [] };
  const { gate } = await import('./quality');
  const s = await circuitSettings();
  const clean = note?.trim().slice(0, 500) || null;
  for (const id of courseIds) {
    const refused = await gate(id);
    if (refused) { out.skipped.push({ id, why: refused }); continue; }
    const [pub] = await sql<{ id: string; version: number }[]>`select id, version from course_versions where course_id = ${id} and status = 'published'`;
    if (!pub) { out.skipped.push({ id, why: 'pas encore en ligne' }); continue; }
    const [p] = await sql<{ id: string }[]>`insert into course_pipelines (course_id, status, max_rounds, auto_publish, version_id, base_version_id, purpose, note, created_by)
      values (${id}, 'correction', ${s.max_rounds}, ${s.auto_publish}, ${pub.id}, ${pub.id}, ${purpose}, ${clean}, ${userId})
      on conflict (course_id) where status in ('redaction', 'relecture', 'verification', 'correction') do nothing returning id::text`;
    if (!p) { out.skipped.push({ id, why: 'déjà chez Claude' }); continue; }
    await step(p.id, `${purpose}_demande`, 1, `sur la version ${pub.version}${clean ? ` · précision : « ${clean} »` : ''}`, { version: pub.id });
    out.started++;
  }
  return out;
}

export function schemasMessage(r: SchemasStart, purpose: Exclude<Purpose, 'complet'> = 'schemas') {
  const why = [...new Set(r.skipped.map(x => x.why))];
  const skipped = r.skipped.length ? `${r.skipped.length} non commandé${r.skipped.length > 1 ? 's' : ''} (${why.slice(0, 2).join(' ; ')}).` : '';
  return r.started ? `${r.started} cours chez Claude pour ${WHAT[purpose].added} : ${r.started > 1 ? 'ils restent' : 'il reste'} en ligne pendant ce temps. ${skipped}`.trim() : skipped || 'Rien à commander.';
}

/** Dépôt d'un agent pendant un ajout de schémas : refusé (aucune version créée) s'il ne fait pas QUE ajouter des schémas. */
export async function schemasRefusal(courseId: number, raw: unknown): Promise<string | null> {
  const [p] = await sql<{ id: string; round: number; base_version_id: string | null; purpose: Purpose }[]>`select id::text, round, base_version_id, purpose from course_pipelines
    where course_id = ${courseId} and purpose in ('schemas', 'autrement') and status in ('correction', 'relecture')`;
  if (!p) return null;
  const { validateCourse } = await import('./course-format');
  const v = validateCourse(raw);
  if (!v.ok) return null;   // le validateur dira pourquoi
  const b = await docOf(p.base_version_id);
  if (!b) return 'Version de base introuvable : demande à l’administrateur de relancer.';
  if (p.purpose === 'autrement') {
    const a = (await import('./alt-add')).altOnly(b.doc, v.doc);
    if (a.ok) return null;
    const w = a.failures.slice(0, 6).join(' ; ');
    await sql`update course_pipelines set error = ${('refusé par la machine (pas seulement des explications « autrement ») : ' + w).slice(0, 1000)}, updated_at = now() where id = ${Number(p.id)}`;
    await step(p.id, 'autrement_refus', p.round, w);
    return `La machine refuse ce dépôt : il ne fait pas QUE ajouter des explications « autrement » à la version en ligne.\n- ${a.failures.slice(0, 12).join('\n- ')}\nRepars du cours en ligne tel quel (lire_cours ou la mission), ajoute seulement un champ « autrement » aux parties de la leçon qui n'en ont pas, puis redépose.`;
  }
  const r = (await import('./figure-add')).figuresOnly(b.doc, v.doc);
  if (r.ok) return null;
  const why = r.failures.slice(0, 6).join(' ; ');
  await sql`update course_pipelines set error = ${('refusé par la machine (pas seulement des schémas) : ' + why).slice(0, 1000)}, updated_at = now() where id = ${Number(p.id)}`;
  await step(p.id, 'schemas_refus', p.round, why);
  return `La machine refuse ce dépôt : il ne fait pas QUE ajouter des schémas à la version en ligne.\n- ${r.failures.slice(0, 12).join('\n- ')}\nRepars du cours en ligne tel quel (lire_cours ou la mission), ajoute seulement des blocs « figure » (et au plus une phrase de renvoi collée à chacun) ou un « figure » sur une question qui n'en a pas, puis redépose.`;
}

async function schemasMission(p: NonNullable<Awaited<ReturnType<typeof openPipeline>>>, title: string, crossTodo: boolean): Promise<{ text: string[] } | { error: string }> {
  const cur = await docOf(p.version_id);
  if (!cur) return { error: 'Version du cours introuvable.' };
  const json = JSON.stringify(cur.doc);
  if (p.status === 'correction') {
    const q = await import('./quality');
    const todo = p.round > 1 && p.version_id !== p.base_version_id
      ? (await q.blockingProblems(p.version_id!, p.review_id, p.review_started_at)).filter(x => x.source === 'Relecture (Claude)' || x.source === 'Seconde relecture') : [];
    return { text: [`Tu es l'agent SCHÉMATISTE de Syllig Study (tâche ${p.id}${p.round > 1 ? `, tour ${p.round}/${p.max_rounds}` : ''}). Le cours « ${title} » (cours_id ${p.course_id}) est en ligne. Ta seule mission : lui AJOUTER des schémas là où ils aident l'élève à comprendre (relier deux notions, montrer une démarche, une figure de géométrie, une frise, un montage, un graphique…).

Règles strictes — la machine compare ton dépôt à la version en ligne et refuse tout autre changement :
1. Ne modifie, ne déplace et ne retire RIEN : textes, titres, listes, points de contrôle, mémo, exercices, corrigés, évaluation, barème et durées restent identiques au caractère près.
2. Dans la leçon, insère des blocs { "type": "figure", "svg", "alt", "caption" } entre les blocs existants. Une question qui n'a pas de schéma peut recevoir un champ « figure » { svg, alt, caption } s'il aide à comprendre l'énoncé, sans jamais donner la réponse.
3. Au plus UNE phrase courte (bloc « text » de 240 caractères au plus) juste avant ou juste après un schéma ajouté, pour y renvoyer.
4. Aucun schéma décoratif. Chaque schéma est exact (mesures, angles, échelle, proportions, dates, légendes) et lisible sur un téléphone.
${p.note ? `\nPrécision du propriétaire : « ${p.note} »\n` : ''}
${FIGURE_RULE}
${MATH_RULE}
${EXCLUSION_RULE}${todo.length ? `\n\nLes deux relecteurs ont relevé ces problèmes sur tes schémas précédents (corrige-les, toujours sans toucher au reste) :\n${todo.map((x, i) => `${i + 1}. [${x.source} · ${x.gravite}] ${x.ou} — ${x.constat} → ${x.correction}`).join('\n')}` : ''}

${DEPOT(p.course_id)}

Cours ${p.round > 1 && p.version_id !== p.base_version_id ? `(ta version précédente, v${cur.version})` : `en ligne, version ${cur.version}`} (JSON) :\n${json}`] };
  }
  const r = await schemasCheck(p.base_version_id, p.version_id!);
  const list = r?.where.length ? r.where.map(w => `- ${w}`).join('\n') : '- (voir les blocs « figure » ajoutés)';
  const who = crossTodo ? `SECOND RELECTEUR de Syllig Study (tâche ${p.id}). Tu n'as ni dessiné ces schémas ni vu la première relecture : ta relecture doit être entièrement indépendante` : `RELECTEUR de Syllig Study (tâche ${p.id}). Tu n'as pas dessiné ces schémas : relis-les d'un œil neuf et exigeant ; un autre agent fera une seconde relecture indépendante`;
  return { text: [`Tu es l'agent ${who}.

RELECTURE LIMITÉE AUX SCHÉMAS : le cours « ${title} » est déjà en ligne et relu. On lui a seulement ajouté des schémas ; la machine a vérifié que rien d'autre n'a changé. Ne juge QUE les schémas ajoutés listés ci-dessous et leurs phrases de renvoi :
- exacts : mesures, angles, échelle, proportions, légendes, dates, cohérents avec le texte du cours ;
- lisibles : taille, contraste, textes lisibles sur un téléphone ;
- utiles et bien placés : ils aident à comprendre et ne donnent pas la réponse d'une question ;
- sans thème exclu.
Ne relève AUCUN problème sur le reste du cours. Un schéma faux ou trompeur est « bloquant » ; illisible, inutile ou mal placé est « important ».

Schémas ajoutés :
${list}

${EXCLUSION_RULE}

Format du rapport (le fond est ci-dessus : seuls les schémas comptent) :
${SYSTEM_REVIEW}

Dépose ton rapport avec deposer_relecture (tache_id ${p.id}) : verdict, synthese, problemes [{ gravite, ou, constat, correction }], points_forts. Ne modifie pas le cours toi-même.

Cours « ${title} », version ${cur.version} (JSON) :\n${json}`] };
}

async function altMission(p: NonNullable<Awaited<ReturnType<typeof openPipeline>>>, title: string, crossTodo: boolean): Promise<{ text: string[] } | { error: string }> {
  const cur = await docOf(p.version_id);
  if (!cur) return { error: 'Version du cours introuvable.' };
  const json = JSON.stringify(cur.doc);
  if (p.status === 'correction') {
    const q = await import('./quality');
    const todo = p.round > 1 && p.version_id !== p.base_version_id
      ? (await q.blockingProblems(p.version_id!, p.review_id, p.review_started_at)).filter(x => x.source === 'Relecture (Claude)' || x.source === 'Seconde relecture') : [];
    const missing = cur.doc.lesson.parts.map((x, i) => x.autrement?.length ? null : `- partie ${i + 1} « ${x.title} »`).filter(Boolean).join('\n');
    return { text: [`Tu es l'agent EXPLICATEUR de Syllig Study (tâche ${p.id}${p.round > 1 ? `, tour ${p.round}/${p.max_rounds}` : ''}). Le cours « ${title} » (cours_id ${p.course_id}) est en ligne. Ta seule mission : AJOUTER à chaque partie de la leçon qui n'en a pas une seconde explication « autrement », pour l'élève qui n'a pas compris la première fois.

Règles strictes — la machine compare ton dépôt à la version en ligne et refuse tout autre changement :
a) Ne modifie, ne déplace et ne retire RIEN : textes, blocs de la leçon, titres, points de contrôle, mémo, exercices, corrigés, évaluation, barème et durées restent identiques au caractère près.
b) Ajoute seulement le champ « autrement » (liste de blocs) aux parties qui n'en ont pas ; ne touche pas à celles qui en ont déjà un.
c) Chaque explication est exacte, cohérente avec la partie, vraiment différente (autre angle, exemple résolu pas à pas, mots plus simples), sans notion nouvelle et sans la réponse du point de contrôle.

Parties sans explication « autrement » :
${missing || '- (aucune : vérifie le cours)'}
${p.note ? `\nPrécision du propriétaire : « ${p.note} »\n` : ''}
${ALT_RULE}
${FIGURE_RULE}
${MATH_RULE}
${EXCLUSION_RULE}${todo.length ? `\n\nLes deux relecteurs ont relevé ces problèmes sur tes explications précédentes (corrige-les, toujours sans toucher au reste) :\n${todo.map((x, i) => `${i + 1}. [${x.source} · ${x.gravite}] ${x.ou} — ${x.constat} → ${x.correction}`).join('\n')}` : ''}

${DEPOT(p.course_id)}

Cours ${p.round > 1 && p.version_id !== p.base_version_id ? `(ta version précédente, v${cur.version})` : `en ligne, version ${cur.version}`} (JSON) :\n${json}`] };
  }
  const r = await altCheck(p.base_version_id, p.version_id!);
  const list = r?.where.length ? r.where.map(w => `- ${w}`).join('\n') : '- (voir les champs « autrement » ajoutés)';
  const who = crossTodo ? `SECOND RELECTEUR de Syllig Study (tâche ${p.id}). Tu n'as ni écrit ces explications ni vu la première relecture : ta relecture doit être entièrement indépendante` : `RELECTEUR de Syllig Study (tâche ${p.id}). Tu n'as pas écrit ces explications : relis-les d'un œil neuf et exigeant ; un autre agent fera une seconde relecture indépendante`;
  return { text: [`Tu es l'agent ${who}.

RELECTURE LIMITÉE AUX EXPLICATIONS « AUTREMENT » : le cours « ${title} » est déjà en ligne et relu. On a seulement ajouté à des parties de la leçon une seconde explication (champ « autrement ») ; la machine a vérifié que rien d'autre n'a changé. Ne juge QUE ces explications :
- exactes et cohérentes avec la partie qu'elles expliquent ;
- vraiment différentes de la partie (autre angle, exemple résolu pas à pas, mots plus simples), sans notion nouvelle ;
- sans la réponse du point de contrôle de la partie ;
- courtes, lisibles sur un téléphone, étapes notées a), b), c) ;
- sans thème exclu.
Ne relève AUCUN problème sur le reste du cours. Une explication fausse est « bloquante » ; une qui répète la partie, donne la réponse ou introduit une notion nouvelle est « importante ».

Explications ajoutées :
${list}

${EXCLUSION_RULE}

Format du rapport (le fond est ci-dessus : seules les explications « autrement » comptent) :
${SYSTEM_REVIEW}

Dépose ton rapport avec deposer_relecture (tache_id ${p.id}) : verdict, synthese, problemes [{ gravite, ou, constat, correction }], points_forts. Ne modifie pas le cours toi-même.

Cours « ${title} », version ${cur.version} (JSON) :\n${json}`] };
}

/** Relancer un ajout de schémas terminé (bloqué, arrêté…) : nouvelle relecture de la version déposée, ou nouveau dépôt si aucune. */
async function relaunchShort(r: { course_id: number; note: string | null; base_version_id: string | null; version_id: string | null }, userId: string, purpose: Exclude<Purpose, 'complet'>) {
  if (await (await import('./quality')).gate(r.course_id)) return null;
  const [pub] = await sql<{ id: string }[]>`select id from course_versions where course_id = ${r.course_id} and status = 'published'`;
  if (!pub || pub.id !== r.base_version_id) return startPipeline(r.course_id, userId);   // la base a changé : circuit habituel
  const [draft] = r.version_id && r.version_id !== r.base_version_id
    ? await sql<{ id: string }[]>`select id from course_versions where id = ${r.version_id} and status = 'draft'` : [];
  const s = await circuitSettings();
  const [p] = await sql<{ id: string }[]>`insert into course_pipelines (course_id, status, max_rounds, auto_publish, version_id, base_version_id, purpose, note, created_by)
    values (${r.course_id}, ${draft ? 'relecture' : 'correction'}, ${s.max_rounds}, ${s.auto_publish}, ${draft?.id ?? pub.id}, ${pub.id}, ${purpose}, ${r.note}, ${userId})
    on conflict (course_id) where status in ('redaction', 'relecture', 'verification', 'correction') do nothing returning id::text`;
  if (!p) return null;
  await step(p.id, `${purpose}_demande`, 1, draft ? `relancé : nouvelle relecture ${WHAT[purpose].added} déposé${purpose === 'autrement' ? 'e' : ''}s` : 'relancé', { version: draft?.id ?? pub.id });
  if (draft) await enterReview(p.id, 1, draft.id, `Seules ${purpose === 'autrement' ? 'des explications « autrement »' : 'des schémas'} ont été ajouté${purpose === 'autrement' ? 'e' : ''}s ; aucun autre changement`);
  return p.id;
}
