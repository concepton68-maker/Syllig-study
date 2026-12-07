import 'server-only';
import { sql } from './db';
import { promptContext, pickExample } from './prompt-context';
import { buildPrompt, suggestOptions, FIGURE_RULE, MATH_RULE } from './prompt-builder';
import { importCourse } from './import-course';
import { appUrl } from './mailer';
import { gate } from './quality';
import { adoptAll, pendingTasks, mission, depositReview, onDeposit, onRefused, onReviewerCorrection, openPipelineFor, ROLE, schemasRefusal, releaseTask, CLAIM_MINUTES } from './pipeline';

// Outils du connecteur Claude (MCP) : lire le catalogue et la consigne, lire un cours, déposer un cours (en entier ou en
// trois parties) → validé comme un import, puis brouillon « À relire ». Aucune donnée d'élève. Tout est consigné (mcp_log).
type Json = Record<string, unknown>;
export type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });

export const MCP_INSTRUCTIONS = `Syllig Study est une plateforme française de suivi scolaire (collège, lycée). Ce connecteur sert à rédiger, relire et corriger les cours, en circuit automatique.
Si on te demande « fais le travail en attente » : appelle travail_en_attente et suis sa méthode. Chaque tâche (rédaction, relecture, seconde relecture, correction) est confiée à un AGENT SÉPARÉ (sous-agent, contexte neuf) qui appelle mission(tache_id) et suit sa mission jusqu'au dépôt ; tu ne fais pas les tâches toi-même. Rappelle travail_en_attente après chaque agent : le circuit crée l'étape suivante (relecture après rédaction, seconde relecture par un autre agent, correction…) ; arrête-toi quand il n'y a plus rien.
Seuls les cours retenus par le propriétaire entrent dans le circuit. Ils sont publiés automatiquement quand deux relecteurs indépendants (deux agents Claude séparés, le second sans voir la première relecture) ne relèvent aucun problème bloquant ni important et que les contrôles de la machine (calculs, cohérence) passent. Aucune donnée d'élève.`;

const LIMIT = { type: 'integer', minimum: 1, maximum: 200 };
export const TOOLS = [
  { name: 'travail_en_attente', description: 'Ce que l’administrateur a commandé dans Syllig (cours à rédiger, cours à relire), avec l’état de chaque tâche. À traiter une par une.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'mission', description: 'Mission complète d’un agent pour une tâche du circuit (rédaction, relecture ou correction) : son rôle, le cours, ce qu’il doit déposer.',
    inputSchema: { type: 'object', properties: { tache_id: { type: 'integer' } }, required: ['tache_id'] } },
  { name: 'liberer_tache', description: 'Rend une tâche du circuit que tu as prise avec mission mais que tu ne dois pas faire (par exemple relire ton propre travail) : elle redevient libre aussitôt pour un autre agent.',
    inputSchema: { type: 'object', properties: { tache_id: { type: 'integer' } }, required: ['tache_id'] } },
  { name: 'deposer_relecture', description: 'Rapport d’un agent relecteur (premier ou second). Le circuit avance tout seul : seconde relecture par un autre agent, puis, avec les contrôles de la machine, correction, publication ou blocage.',
    inputSchema: { type: 'object', properties: { tache_id: { type: 'integer' }, verdict: { type: 'string', enum: ['publiable', 'a_corriger', 'a_reecrire'] }, synthese: { type: 'string' },
      problemes: { type: 'array', items: { type: 'object', properties: { gravite: { type: 'string', enum: ['bloquant', 'important', 'mineur'] }, ou: { type: 'string' }, constat: { type: 'string' }, correction: { type: 'string' } }, required: ['gravite', 'ou', 'constat', 'correction'] } },
      points_forts: { type: 'array', items: { type: 'string' } } }, required: ['tache_id', 'verdict', 'synthese', 'problemes', 'points_forts'] } },
  { name: 'terminer_tache', description: 'Clôt une tâche de relecture sans nouvelle version (cours déjà correct), avec une phrase d’explication.',
    inputSchema: { type: 'object', properties: { tache_id: { type: 'integer' }, resultat: { type: 'string' } }, required: ['tache_id', 'resultat'] } },
  { name: 'liste_niveaux', description: 'Niveaux scolaires, leurs matières et le nombre de cours (avec ou sans contenu).', inputSchema: { type: 'object', properties: {} } },
  { name: 'liste_cours', description: 'Cours du catalogue, filtrés par niveau (code), matière et statut (sans_contenu, a_relire, publie, tous).',
    inputSchema: { type: 'object', properties: { niveau: { type: 'string', description: 'code du niveau, ex. quatrieme' }, matiere: { type: 'string' },
      statut: { type: 'string', enum: ['sans_contenu', 'a_relire', 'publie', 'tous'] }, limite: LIMIT } } },
  { name: 'consigne_cours', description: 'Consigne complète de rédaction d’un cours (programme officiel, cours voisins, format JSON, règles), avec un cours d’exemple du même niveau.',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' } }, required: ['cours_id'] } },
  { name: 'lire_cours', description: 'Lecture seule : document JSON de la dernière version d’un cours (par exemple pour vérifier son propre dépôt). N’attribue aucune tâche du circuit : pour en prendre une, mission(tache_id).',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' } }, required: ['cours_id'] } },
  { name: 'deposer_cours', description: 'Dépose un cours complet (document JSON au format de la consigne). Vérifié, puis enregistré en brouillon « À relire ».',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' }, document: { type: 'object' } }, required: ['cours_id', 'document'] } },
  { name: 'deposer_partie', description: 'Dépose une partie d’un cours long : « lecon » (tout le document sauf exercises et evaluation), « exercices » (valeur de exercises) ou « evaluation » (valeur de evaluation). Puis finaliser_cours.',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' }, partie: { type: 'string', enum: ['lecon', 'exercices', 'evaluation'] }, contenu: { type: 'object' } }, required: ['cours_id', 'partie', 'contenu'] } },
  { name: 'finaliser_cours', description: 'Assemble les trois parties déposées, vérifie le cours et l’enregistre en brouillon « À relire ».',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' } }, required: ['cours_id'] } },
];

// File des commandes (table jobs, tâches confiées au connecteur) : en attente → en cours (Claude a ouvert le cours) → fait / à corriger
const KINDS = ['cours', 'relecture', 'cours_corrige'];
const jobCourse = sql`coalesce((j.payload->>'courseId')::int, (select r.course_id from course_reviews r where r.id::text = j.payload->>'reviewId'))`;
async function markStarted(courseId: number, what: string) {
  await sql`update jobs j set status = 'en_cours', started_at = coalesce(started_at, now()), progress = ${what} where j.kind in ${sql(KINDS)}
    and j.status in ('en_attente', 'en_cours') and ${jobCourse} = ${courseId}`;
}
async function markDone(courseId: number, result: Json) {
  await sql`update jobs j set status = 'fait', finished_at = now(), progress = null, error = null, result = ${sql.json(result as never)} where j.kind in ${sql(KINDS)}
    and j.status in ('en_attente', 'en_cours') and ${jobCourse} = ${courseId}`;
}
async function markRefused(courseId: number, errors: string) {
  await sql`update jobs j set status = 'en_cours', started_at = coalesce(started_at, now()), progress = 'refusé par le validateur : Claude corrige', error = ${errors.slice(0, 1000)}
    where j.kind in ${sql(KINDS)} and j.status in ('en_attente', 'en_cours') and ${jobCourse} = ${courseId}`;
}

/** Commandes en attente, rappelées en tête des listes : visibles même si Claude n'a pas encore l'outil « travail_en_attente ». */
async function pendingNote(): Promise<string> {
  await adoptAll();
  const rows = await pendingTasks();
  if (!rows.length) return '';
  return `TRAVAIL EN ATTENTE DANS LE CIRCUIT (${rows.length}) : appelle travail_en_attente pour la méthode (un agent séparé par tâche). Chaque tâche se prend avec mission(tache_id) ; lire_cours ne fait que lire.\n\n`;
}

async function log(userId: string, tool: string, courseId: number | null, ok: boolean, detail: string) {
  await sql`insert into mcp_log (user_id, tool, course_id, ok, detail) values (${userId}, ${tool}, ${courseId}, ${ok}, ${detail.slice(0, 500)})`;
}
const courseRow = async (id: number) => (await sql<{ id: number; code: string | null; title: string; level: string; subject: string; chapter: string }[]>`
  select c.id, c.code, c.title, s.level_code as level, s.name as subject, ch.name as chapter from courses c join chapters ch on ch.id = c.chapter_id
  join subjects s on s.id = ch.subject_id where c.id = ${id} and c.id in (select id from live_courses)`)[0];

/** Vérifie et enregistre le document en brouillon ; le rattachement au catalogue vient toujours du cours choisi. */
async function store(userId: string, tool: string, id: number, doc: Json): Promise<ToolResult> {
  if (!Number.isInteger(id)) return text('« cours_id » attendu (nombre entier).', true);
  const refused = await gate(id);
  if (refused) { await log(userId, tool, id, false, refused); return text(`${refused} Dépôt refusé.`, true); }
  const c = await courseRow(id);
  if (!c) return text(`Cours ${id} introuvable.`, true);
  const open = await openPipelineFor(id);
  const ctx = await promptContext(id);
  const fixed = { ...doc, code: ctx?.code ?? c.code, level: c.level, subject: c.subject, chapter: c.chapter, title: c.title };
  // ajout de schémas (RM-CRS-033) ou d'explications « autrement » (RM-CRS-042) : tout autre changement que des schémas ajoutés est refusé avant d'enregistrer quoi que ce soit
  const onlyFigures = await schemasRefusal(id, fixed);
  if (onlyFigures) { await log(userId, tool, id, false, onlyFigures.includes('autrement') ? 'pas seulement des explications « autrement »' : 'pas seulement des schémas'); return text(onlyFigures, true); }
  const r = await importCourse(JSON.stringify(fixed), 'Rédigé par Claude (connecteur)', userId);
  if (!r.ok) { await log(userId, tool, id, false, r.errors.join(' · ')); await markRefused(id, r.errors.join(' · ')); await onRefused(id, r.errors.join(' · ')); return text(`Le validateur refuse le cours :\n- ${r.errors.join('\n- ')}\nCorrige puis redépose.`, true); }
  await sql`delete from mcp_parts where course_id = ${id}`;
  await markDone(id, { par: 'claude-connecteur', version: r.version, versionId: r.versionId });
  const next = open?.status === 'relecture' ? null : await onDeposit(id, r.versionId, r.version);
  const rc = open?.status === 'relecture' ? await onReviewerCorrection(id, r.versionId, r.version) : null;
  await log(userId, tool, id, true, `brouillon v${r.version}${r.warnings.length ? ` · ${r.warnings.length} remarque(s)` : ''}`);
  return text(`Cours « ${c.title} » enregistré en brouillon v${r.version}${next ? ` : il passe à la relecture par un autre agent (tâche ${next}). Ta mission est terminée.` : rc ? (rc.blocked ? ' : dernier tour atteint, le cours est bloqué pour l’administrateur. Ta mission est terminée.' : ` : un autre agent relira cette version corrigée (tâche ${rc.id}). Ta mission est terminée.`) : `, à relire : ${appUrl()}/contenu/cours/${r.courseId}`}${r.warnings.length ? `\nRemarques du validateur (non bloquantes) :\n- ${r.warnings.join('\n- ')}` : ''}`);
}

export async function callTool(userId: string, name: string, a: Json): Promise<ToolResult> {
  const id = Number(a.cours_id);
  switch (name) {
    case 'travail_en_attente': {
      await adoptAll();
      const rows = await pendingTasks();
      if (!rows.length) return text('Rien en attente : le circuit est vide. Fin du travail.');
      const free = rows.filter(r => !r.claimed);
      return text(`${rows.length} tâche(s) dans le circuit${free.length < rows.length ? ` (${rows.length - free.length} déjà prise(s) par un agent)` : ''} :
${rows.map(r => `- tâche ${r.id} · ${r.purpose === 'schemas' ? (r.status === 'correction' ? 'SCHÉMATISTE' : `${ROLE[r.status]} (schémas seulement)`) : r.purpose === 'autrement' ? (r.status === 'correction' ? 'EXPLICATEUR' : `${ROLE[r.status]} (explications « autrement » seulement)`) : ROLE[r.status]} · cours #${r.course_id} « ${r.title} »${r.status !== 'redaction' ? ` · tour ${r.round}/${r.max_rounds}` : ''}${r.claimed ? ` · déjà prise (libre seule à ${r.free_at})` : ''}`).join('\n')}

Méthode (obligatoire) :
1. Pour chaque tâche libre, lance un AGENT SÉPARÉ (sous-agent, contexte neuf ; au plus 3 en même temps, jamais deux sur le même cours) avec ce message : « Tu es l'agent <RÔLE> de Syllig Study. Appelle l'outil mission avec tache_id=<id> et suis-la exactement jusqu'au dépôt accepté. »
2. Ne fais pas les tâches toi-même : un rédacteur ne relit jamais son propre cours.
3. Quand un agent a fini, rappelle travail_en_attente : l'étape suivante du même cours apparaît (relecture, correction…) et doit être confiée à un NOUVEL agent.
4. Arrête-toi quand travail_en_attente dit que le circuit est vide.
Si tu ne peux pas lancer d'agents, traite les tâches une par une avec mission, en ne te fiant qu'au texte de chaque mission.
Si l'outil mission n'existe pas chez toi (liste d'outils ancienne : reconnecter le connecteur la met à jour) : rédaction = consigne_cours(cours_id) puis dépôt ; relecture ou correction : reconnecte le connecteur (lire_cours ne fait que lire, il n'attribue aucune tâche).
Un agent qui ne doit pas faire sa tâche (par exemple relire son propre travail) appelle liberer_tache(tache_id) : elle redevient libre aussitôt. Sans cela, une tâche prise et jamais déposée redevient libre seule ${CLAIM_MINUTES} minutes après avoir été prise.`);
    }
    case 'liberer_tache': {
      const r = await releaseTask(Number(a.tache_id));
      await log(userId, name, null, r, `tâche ${a.tache_id}`);
      return r ? text(`Tâche ${a.tache_id} rendue : elle est libre pour un autre agent. Ta mission est terminée.`) : text('Tâche introuvable ou déjà terminée.', true);
    }
    case 'mission': {
      const m = await mission(Number(a.tache_id));
      if ('error' in m) return text(m.error, true);
      await log(userId, name, null, true, `tâche ${a.tache_id}`);
      return { content: m.text.map(t => ({ type: 'text' as const, text: t })) };
    }
    case 'deposer_relecture': {
      const { tache_id, ...report } = a;
      const r = await depositReview(Number(tache_id), report);
      if ('error' in r) return text(String(r.error), true);
      await log(userId, name, null, true, `tâche ${tache_id} · ${String(r.done).slice(0, 200)}`);
      return text(String(r.done));
    }
    case 'terminer_tache': {
      const pipe = await sql<{ id: string }[]>`select id::text from course_pipelines where id = ${Number(a.tache_id)} and status in ('relecture', 'verification')`;
      if (pipe.length) {
        const r = await depositReview(Number(a.tache_id), { verdict: 'publiable', synthese: String(a.resultat ?? 'Rien à corriger.').slice(0, 1000), problemes: [], points_forts: [] });
        if ('error' in r) return text(String(r.error), true);
        await log(userId, name, null, true, `tâche ${a.tache_id} · rien à corriger`);
        return text(String(r.done));
      }
      const [j] = await sql<{ course_id: number | null }[]>`update jobs j set status = 'fait', finished_at = now(), progress = null, result = ${sql.json({ par: 'claude-connecteur', resultat: String(a.resultat ?? '').slice(0, 500) } as never)}
        where j.id = ${Number(a.tache_id)} and j.kind in ${sql(KINDS)} and j.status in ('en_attente', 'en_cours') returning ${jobCourse} as course_id`;
      if (!j) return text('Tâche introuvable ou déjà terminée.', true);
      await log(userId, name, j.course_id, true, String(a.resultat ?? '').slice(0, 300));
      return text('Tâche close.');
    }
    case 'liste_niveaux': {
      const rows = await sql<{ code: string; name: string; subject: string; total: number; filled: number }[]>`
        select l.code, l.name, s.name as subject, count(c.id)::int as total,
          count(c.id) filter (where exists (select 1 from course_versions v where v.course_id = c.id and v.status in ('draft', 'published')))::int as filled
        from levels l join subjects s on s.level_code = l.code and s.removed_at is null and s.active
        left join chapters ch on ch.subject_id = s.id and ch.removed_at is null left join courses c on c.chapter_id = ch.id and c.removed_at is null
        where l.removed_at is null and l.active group by l.code, l.name, l.position, s.name, s.position order by l.position, s.position`;
      return text((await pendingNote()) + (rows.map(r => `${r.code} (${r.name}) · ${r.subject} : ${r.filled}/${r.total} cours avec contenu`).join('\n') || 'Aucun niveau.'));
    }
    case 'liste_cours': {
      const st = String(a.statut ?? 'sans_contenu'), lim = Math.min(200, Math.max(1, Number(a.limite) || 50));
      const rows = await sql<{ id: number; code: string | null; title: string; level: string; subject: string; chapter: string; priority: string; published: boolean; draft: boolean; approval: string }[]>`
        select c.id, c.code, c.title, s.level_code as level, s.name as subject, ch.name as chapter, c.priority, (select approval from course_approval where id = c.id) as approval,
          exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published') as published,
          exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'draft') as draft
        from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
        where c.removed_at is null and ch.removed_at is null and s.removed_at is null and c.id in (select id from course_approval where approval <> 'ecarte')
          ${a.niveau ? sql`and s.level_code = ${String(a.niveau)}` : sql``} ${a.matiere ? sql`and s.name ilike ${'%' + String(a.matiere) + '%'}` : sql``}
        order by case c.priority when 'prioritaire' then 0 else 1 end, s.position, ch.position, c.position`;
      const f = rows.filter(r => st === 'tous' || (st === 'sans_contenu' ? !r.published && !r.draft : st === 'a_relire' ? r.draft : r.published)).slice(0, lim);
      return text((await pendingNote()) + (f.length ? f.map(r => `#${r.id} · ${r.code ?? '—'} · ${r.title} · ${r.level} › ${r.subject} › ${r.chapter}${r.priority === 'prioritaire' ? ' · prioritaire' : ''}${r.approval === 'retenu' ? '' : ' · pas encore retenu (ne pas rédiger)'} · ${r.published ? 'publié' : r.draft ? 'à relire' : 'sans contenu'}`).join('\n') : 'Aucun cours pour ces critères.'));
    }
    case 'consigne_cours': {
      const ctx = Number.isInteger(id) ? await promptContext(id) : null;
      if (!ctx) return text(`Cours ${a.cours_id} introuvable.`, true);
      const refused = await gate(id);
      if (refused) { await log(userId, name, id, false, refused); return text(`${refused} Ne le rédige pas.`, true); }
      const ex = pickExample(ctx.level.code, ctx.subject);
      await log(userId, name, id, true, ctx.title);
      await markStarted(id, 'Claude rédige');
      await sql`update course_pipelines set claimed_at = now() where course_id = ${id} and status = 'redaction'`;
      return { content: [
        { type: 'text', text: `${buildPrompt(ctx, suggestOptions(ctx).options)}\n\nRappels : ${FIGURE_RULE}\n${MATH_RULE}\n\nDépôt : deposer_cours (cours_id ${id}) ou, pour un cours long, deposer_partie ×3 puis finaliser_cours.` },
        { type: 'text', text: `Cours d’exemple (${ex.code}), à imiter pour la structure seulement :\n${ex.text}` },
      ] };
    }
    case 'lire_cours': {
      // lecture seule (06/12/2026) : n'attribue AUCUNE tâche du circuit. Avant, lire_cours donnait la mission suivante et la marquait
      // « prise » : un correcteur qui relisait son propre dépôt verrouillait la relecture qu'il devait refuser.
      const [v] = await sql<{ version: number; status: string; document: Json }[]>`select version, status, document from course_versions where course_id = ${id} and status in ('draft', 'published') order by version desc limit 1`;
      if (!v) return text('Ce cours n’a pas encore de contenu : utilise consigne_cours.', true);
      await log(userId, name, id, true, `v${v.version}`);
      return text(`Lecture seule : version ${v.version} (${v.status === 'published' ? 'publiée' : 'brouillon'}). Cette lecture ne t'attribue aucune tâche ; une tâche du circuit se prend avec mission(tache_id).\n${JSON.stringify(v.document)}`);
    }
    case 'deposer_cours': {
      if (!a.document || typeof a.document !== 'object') return text('« document » manquant.', true);
      return store(userId, name, id, a.document as Json);
    }
    case 'deposer_partie': {
      const part = String(a.partie);
      if (!['lecon', 'exercices', 'evaluation'].includes(part) || !a.contenu || typeof a.contenu !== 'object') return text('« partie » (lecon, exercices, evaluation) et « contenu » attendus.', true);
      const refusedPart = Number.isInteger(id) ? await gate(id) : `Cours ${a.cours_id} introuvable.`;
      if (refusedPart) return text(refusedPart, true);
      await sql`insert into mcp_parts (course_id, part, content, user_id) values (${id}, ${part}, ${sql.json(a.contenu as never)}, ${userId})
        on conflict (course_id, part) do update set content = excluded.content, user_id = excluded.user_id, updated_at = now()`;
      const have = (await sql<{ part: string }[]>`select part from mcp_parts where course_id = ${id}`).map(r => r.part);
      const missing = ['lecon', 'exercices', 'evaluation'].filter(p => !have.includes(p));
      await log(userId, name, id, true, part);
      return text(`Partie « ${part} » reçue.${missing.length ? ` Il manque : ${missing.join(', ')}.` : ' Les trois parties sont là : appelle finaliser_cours.'}`);
    }
    case 'finaliser_cours': {
      const parts = Object.fromEntries((await sql<{ part: string; content: Json }[]>`select part, content from mcp_parts where course_id = ${id}`).map(r => [r.part, r.content]));
      const missing = ['lecon', 'exercices', 'evaluation'].filter(p => !parts[p]);
      if (missing.length) return text(`Il manque : ${missing.join(', ')}.`, true);
      return store(userId, name, id, { ...parts.lecon, exercises: parts.exercices, evaluation: parts.evaluation });
    }
  }
  return text(`Outil inconnu : ${name}`, true);
}
