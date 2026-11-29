import 'server-only';
import { sql } from './db';
import { promptContext, pickExample } from './prompt-context';
import { buildPrompt, suggestOptions, FIGURE_RULE, MATH_RULE } from './prompt-builder';
import { importCourse } from './import-course';
import { appUrl } from './mailer';

// Outils du connecteur Claude (MCP) : lire le catalogue et la consigne, lire un cours, déposer un cours (en entier ou en
// trois parties) → validé comme un import, puis brouillon « À relire ». Aucune donnée d'élève. Tout est consigné (mcp_log).
type Json = Record<string, unknown>;
export type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });

export const MCP_INSTRUCTIONS = `Syllig Study est une plateforme française de suivi scolaire (collège, lycée). Ce connecteur sert à rédiger et relire les cours.
Méthode : 1) liste_cours (statut « sans_contenu ») ; 2) consigne_cours pour un cours : suis-la exactement (format JSON, barème, schémas, écriture mathématique) ; 3) dépose le cours : en entier avec deposer_cours si c'est court, sinon en trois parties avec deposer_partie (« lecon » = tout le document sauf « exercises » et « evaluation », puis « exercices » = la valeur de « exercises », puis « evaluation »), puis finaliser_cours. Si le validateur refuse, corrige la partie concernée et redépose. Les cours arrivent en brouillon « À relire » : l'administrateur les relit et les publie.
Pour relire un cours publié : lire_cours, puis dépose une version corrigée complète (même méthode).`;

const LIMIT = { type: 'integer', minimum: 1, maximum: 200 };
export const TOOLS = [
  { name: 'liste_niveaux', description: 'Niveaux scolaires, leurs matières et le nombre de cours (avec ou sans contenu).', inputSchema: { type: 'object', properties: {} } },
  { name: 'liste_cours', description: 'Cours du catalogue, filtrés par niveau (code), matière et statut (sans_contenu, a_relire, publie, tous).',
    inputSchema: { type: 'object', properties: { niveau: { type: 'string', description: 'code du niveau, ex. quatrieme' }, matiere: { type: 'string' },
      statut: { type: 'string', enum: ['sans_contenu', 'a_relire', 'publie', 'tous'] }, limite: LIMIT } } },
  { name: 'consigne_cours', description: 'Consigne complète de rédaction d’un cours (programme officiel, cours voisins, format JSON, règles), avec un cours d’exemple du même niveau.',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' } }, required: ['cours_id'] } },
  { name: 'lire_cours', description: 'Document JSON de la dernière version d’un cours (pour le relire ou le corriger).',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' } }, required: ['cours_id'] } },
  { name: 'deposer_cours', description: 'Dépose un cours complet (document JSON au format de la consigne). Vérifié, puis enregistré en brouillon « À relire ».',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' }, document: { type: 'object' } }, required: ['cours_id', 'document'] } },
  { name: 'deposer_partie', description: 'Dépose une partie d’un cours long : « lecon » (tout le document sauf exercises et evaluation), « exercices » (valeur de exercises) ou « evaluation » (valeur de evaluation). Puis finaliser_cours.',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' }, partie: { type: 'string', enum: ['lecon', 'exercices', 'evaluation'] }, contenu: { type: 'object' } }, required: ['cours_id', 'partie', 'contenu'] } },
  { name: 'finaliser_cours', description: 'Assemble les trois parties déposées, vérifie le cours et l’enregistre en brouillon « À relire ».',
    inputSchema: { type: 'object', properties: { cours_id: { type: 'integer' } }, required: ['cours_id'] } },
];

async function log(userId: string, tool: string, courseId: number | null, ok: boolean, detail: string) {
  await sql`insert into mcp_log (user_id, tool, course_id, ok, detail) values (${userId}, ${tool}, ${courseId}, ${ok}, ${detail.slice(0, 500)})`;
}
const courseRow = async (id: number) => (await sql<{ id: number; code: string | null; title: string; level: string; subject: string; chapter: string }[]>`
  select c.id, c.code, c.title, s.level_code as level, s.name as subject, ch.name as chapter from courses c join chapters ch on ch.id = c.chapter_id
  join subjects s on s.id = ch.subject_id where c.id = ${id} and c.removed_at is null`)[0];

/** Vérifie et enregistre le document en brouillon ; le rattachement au catalogue vient toujours du cours choisi. */
async function store(userId: string, tool: string, id: number, doc: Json): Promise<ToolResult> {
  const c = await courseRow(id);
  if (!c) return text(`Cours ${id} introuvable.`, true);
  const ctx = await promptContext(id);
  const fixed = { ...doc, code: ctx?.code ?? c.code, level: c.level, subject: c.subject, chapter: c.chapter, title: c.title };
  const r = await importCourse(JSON.stringify(fixed), 'Rédigé par Claude (connecteur)', userId);
  if (!r.ok) { await log(userId, tool, id, false, r.errors.join(' · ')); return text(`Le validateur refuse le cours :\n- ${r.errors.join('\n- ')}\nCorrige puis redépose.`, true); }
  await sql`delete from mcp_parts where course_id = ${id}`;
  await log(userId, tool, id, true, `brouillon v${r.version}${r.warnings.length ? ` · ${r.warnings.length} remarque(s)` : ''}`);
  return text(`Cours « ${c.title} » enregistré en brouillon v${r.version}, à relire : ${appUrl()}/contenu/cours/${r.courseId}${r.warnings.length ? `\nRemarques du validateur (non bloquantes) :\n- ${r.warnings.join('\n- ')}` : ''}`);
}

export async function callTool(userId: string, name: string, a: Json): Promise<ToolResult> {
  const id = Number(a.cours_id);
  switch (name) {
    case 'liste_niveaux': {
      const rows = await sql<{ code: string; name: string; subject: string; total: number; filled: number }[]>`
        select l.code, l.name, s.name as subject, count(c.id)::int as total,
          count(c.id) filter (where exists (select 1 from course_versions v where v.course_id = c.id and v.status in ('draft', 'published')))::int as filled
        from levels l join subjects s on s.level_code = l.code and s.removed_at is null and s.active
        left join chapters ch on ch.subject_id = s.id and ch.removed_at is null left join courses c on c.chapter_id = ch.id and c.removed_at is null
        where l.removed_at is null and l.active group by l.code, l.name, l.position, s.name, s.position order by l.position, s.position`;
      return text(rows.map(r => `${r.code} (${r.name}) · ${r.subject} : ${r.filled}/${r.total} cours avec contenu`).join('\n') || 'Aucun niveau.');
    }
    case 'liste_cours': {
      const st = String(a.statut ?? 'sans_contenu'), lim = Math.min(200, Math.max(1, Number(a.limite) || 50));
      const rows = await sql<{ id: number; code: string | null; title: string; level: string; subject: string; chapter: string; priority: string; published: boolean; draft: boolean }[]>`
        select c.id, c.code, c.title, s.level_code as level, s.name as subject, ch.name as chapter, c.priority,
          exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published') as published,
          exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'draft') as draft
        from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
        where c.removed_at is null and ch.removed_at is null and s.removed_at is null
          ${a.niveau ? sql`and s.level_code = ${String(a.niveau)}` : sql``} ${a.matiere ? sql`and s.name ilike ${'%' + String(a.matiere) + '%'}` : sql``}
        order by case c.priority when 'prioritaire' then 0 else 1 end, s.position, ch.position, c.position`;
      const f = rows.filter(r => st === 'tous' || (st === 'sans_contenu' ? !r.published && !r.draft : st === 'a_relire' ? r.draft : r.published)).slice(0, lim);
      return text(f.length ? f.map(r => `#${r.id} · ${r.code ?? '—'} · ${r.title} · ${r.level} › ${r.subject} › ${r.chapter}${r.priority === 'prioritaire' ? ' · prioritaire' : ''} · ${r.published ? 'publié' : r.draft ? 'à relire' : 'sans contenu'}`).join('\n') : 'Aucun cours pour ces critères.');
    }
    case 'consigne_cours': {
      const ctx = Number.isInteger(id) ? await promptContext(id) : null;
      if (!ctx) return text(`Cours ${a.cours_id} introuvable.`, true);
      const ex = pickExample(ctx.level.code, ctx.subject);
      await log(userId, name, id, true, ctx.title);
      return { content: [
        { type: 'text', text: `${buildPrompt(ctx, suggestOptions(ctx).options)}\n\nRappels : ${FIGURE_RULE}\n${MATH_RULE}\n\nDépôt : deposer_cours (cours_id ${id}) ou, pour un cours long, deposer_partie ×3 puis finaliser_cours.` },
        { type: 'text', text: `Cours d’exemple (${ex.code}), à imiter pour la structure seulement :\n${ex.text}` },
      ] };
    }
    case 'lire_cours': {
      const [v] = await sql<{ version: number; status: string; document: Json }[]>`select version, status, document from course_versions where course_id = ${id} and status in ('draft', 'published') order by version desc limit 1`;
      if (!v) return text('Ce cours n’a pas encore de contenu : utilise consigne_cours.', true);
      await log(userId, name, id, true, `v${v.version}`);
      return text(`Version ${v.version} (${v.status === 'published' ? 'publiée' : 'brouillon à relire'}) :\n${JSON.stringify(v.document)}`);
    }
    case 'deposer_cours': {
      if (!a.document || typeof a.document !== 'object') return text('« document » manquant.', true);
      return store(userId, name, id, a.document as Json);
    }
    case 'deposer_partie': {
      const part = String(a.partie);
      if (!['lecon', 'exercices', 'evaluation'].includes(part) || !a.contenu || typeof a.contenu !== 'object') return text('« partie » (lecon, exercices, evaluation) et « contenu » attendus.', true);
      if (!(await courseRow(id))) return text(`Cours ${a.cours_id} introuvable.`, true);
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
