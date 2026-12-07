import 'server-only';
import { sql } from './db';

// Tunnel des cours (maquette validée le 06/12/2026, RM-CRS-030) : une seule page dit, pour chaque cours d'un niveau, où il en est
// et ce qui reste à faire. Cinq étapes, dans l'ordre : feu vert (le propriétaire) → à commander → chez Claude (rédaction, deux
// relectures, correction) → à trancher (le propriétaire) → en ligne. Chaque cours est dans UNE étape, calculée ici et nulle part ailleurs.

export type Stage = 'feu-vert' | 'commander' | 'claude' | 'trancher' | 'en-ligne';
export const STAGES: { id: Stage; label: string; short: string; who: string; mine: boolean }[] = [
  { id: 'feu-vert', label: 'Feu vert', short: 'Feu vert', who: 'à retenir ou écarter · vous', mine: true },
  { id: 'commander', label: 'À commander', short: 'Commander', who: 'retenus, pas encore écrits', mine: false },
  { id: 'claude', label: 'Chez Claude', short: 'Claude', who: 'écriture et relectures en cours', mine: false },
  { id: 'trancher', label: 'À trancher', short: 'Trancher', who: 'prêts ou bloqués · vous', mine: true },
  { id: 'en-ligne', label: 'En ligne', short: 'En ligne', who: 'visibles des élèves', mine: false },
];
/** Étapes du circuit, dans l'ordre des petites barres d'une ligne. */
export const STEPS = ['Rédaction', '1re relecture', '2e relecture', 'Correction', 'Publication'] as const;

export type TunnelRow = {
  id: number; code: string | null; title: string; subject: string; chapter: string; approval: 'retenu' | 'ecarte' | 'a_decider';
  published: number | null; draft: number | null; pipe_id: string | null; pipe_status: string | null; round: number | null; max_rounds: number | null;
  claimed: boolean | null; cross_done: boolean | null; pipe_error: string | null; last_id: string | null; last_status: string | null; reports: number;
  pipe_purpose: string | null; last_purpose: string | null;   // 'schemas' = ajout de schémas sur un cours en ligne (RM-CRS-033)
  published_at: Date | null; draft_at: Date | null;   // sortie de la version en ligne ; dépôt du dernier brouillon — RM-CRS-031
  history: { v: number; pub: string; arch: string | null }[] | null;   // versions déjà sorties, de la plus récente à la plus ancienne
  stage: Stage | 'ecarte'; now: string; step: number; mine: boolean; empty: boolean;
};

export async function tunnelRows(level: string): Promise<TunnelRow[]> {
  const rows = await sql<Omit<TunnelRow, 'stage' | 'now' | 'step' | 'mine' | 'empty'>[]>`
    select c.id, c.code, c.title, s.name as subject, ch.name as chapter, a.approval,
      pv.version as published, pv.published_at,
      (select v.imported_at from course_versions v where v.course_id = c.id and v.status = 'draft' order by v.version desc limit 1) as draft_at,
      (select json_agg(json_build_object('v', v.version, 'pub', v.published_at, 'arch', v.archived_at) order by v.version desc)
        from course_versions v where v.course_id = c.id and v.published_at is not null) as history,
      (select max(v.version) from course_versions v where v.course_id = c.id and v.status = 'draft' and v.version > coalesce(pv.version, 0)) as draft,
      op.id::text as pipe_id, op.status as pipe_status, op.round, op.max_rounds, op.claimed_at > now() - interval '90 minutes' as claimed, op.error as pipe_error, op.purpose as pipe_purpose,
      case when op.status = 'verification' then exists (select 1 from course_checks k where k.version_id = op.version_id and k.kind = 'relecture_croisee'
        and k.ok is not null and k.at >= coalesce(op.review_started_at, '-infinity')) end as cross_done,
      lp.id::text as last_id, lp.status as last_status, lp.purpose as last_purpose,
      (select count(*)::int from course_reports r where r.course_id = c.id and r.status = 'ouvert') as reports
    from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join course_approval a on a.id = c.id
    left join lateral (select version, published_at from course_versions where course_id = c.id and status = 'published' limit 1) pv on true
    left join lateral (select * from course_pipelines where course_id = c.id and status in ('redaction', 'relecture', 'verification', 'correction') order by id desc limit 1) op on true
    left join lateral (select id, status, purpose from course_pipelines where course_id = c.id order by id desc limit 1) lp on true
    where s.level_code = ${level} and c.removed_at is null and ch.removed_at is null and s.removed_at is null
      and (c.id in (select id from live_courses) or a.approval = 'ecarte')
    order by s.position, ch.position, c.position, c.id`;
  return rows.map(r => ({ ...r, ...place(r) }));
}

/** L'étape d'un cours, la phrase « où il en est » et la petite barre (0 à 4). */
export function place(r: Omit<TunnelRow, 'stage' | 'now' | 'step' | 'mine' | 'empty'>): Pick<TunnelRow, 'stage' | 'now' | 'step' | 'mine' | 'empty'> {
  const empty = !r.published && !r.draft;
  if (r.approval === 'ecarte') return { stage: 'ecarte', now: 'Écarté', step: -1, mine: false, empty };
  if (r.approval === 'a_decider') return { stage: 'feu-vert', now: 'À décider', step: -1, mine: true, empty };
  if (r.pipe_id) {
    const wait = r.claimed ? 'en cours' : 'attend Claude';
    const tour = (r.round ?? 1) > 1 ? ` (tour ${r.round}/${r.max_rounds})` : '';
    const err = r.pipe_error ? ' · ⚠ dépôt refusé, Claude recommence' : '';
    const s = r.pipe_status;
    if (r.pipe_purpose === 'schemas' || r.pipe_purpose === 'autrement') {
      const W = r.pipe_purpose === 'schemas' ? 'Schémas' : 'Autrement';
      const errS = r.pipe_error ? ' · ⚠ dépôt refusé, Claude recommence' : '';
      if (s === 'relecture') return { stage: 'claude', now: `${W} · 1re relecture${tour} : ${wait}`, step: 1, mine: false, empty };
      if (s === 'verification') return { stage: 'claude', now: r.cross_done ? `${W} · décision du circuit${tour}` : `${W} · 2e relecture${tour} : ${wait}`, step: 2, mine: false, empty };
      return { stage: 'claude', now: `${W}${tour} : ${wait}${errS}`, step: 3, mine: false, empty };
    }
    if (s === 'redaction') return { stage: 'claude', now: `Rédaction : ${wait}${err}`, step: 0, mine: false, empty };
    if (s === 'relecture') return { stage: 'claude', now: `1re relecture${tour} : ${wait}${err}`, step: 1, mine: false, empty };
    if (s === 'verification') return { stage: 'claude', now: r.cross_done ? `Décision du circuit${tour}` : `2e relecture${tour} : ${wait}`, step: 2, mine: false, empty };
    return { stage: 'claude', now: `Correction${tour} : ${wait}${err}`, step: 3, mine: false, empty };
  }
  if (r.last_purpose === 'schemas' && r.last_status === 'bloque') return { stage: 'trancher', now: 'Schémas bloqués : à vous (le cours reste en ligne)', step: 4, mine: true, empty };
  if (r.last_purpose === 'autrement' && r.last_status === 'bloque') return { stage: 'trancher', now: 'Explications « autrement » bloquées : à vous (le cours reste en ligne)', step: 4, mine: true, empty };
  if (r.last_purpose === 'autrement' && r.last_status === 'pret') return { stage: 'trancher', now: 'Explications « autrement » prêtes à publier : à vous', step: 4, mine: true, empty };
  if (r.last_purpose === 'schemas' && r.last_status === 'pret') return { stage: 'trancher', now: 'Schémas prêts à publier : à vous', step: 4, mine: true, empty };
  if (r.last_status === 'bloque') return { stage: 'trancher', now: 'Bloqué : les relecteurs ne sont pas d’accord', step: 4, mine: true, empty };
  if (r.last_status === 'pret') return { stage: 'trancher', now: 'Prêt à publier : à vous', step: 4, mine: true, empty };
  if (r.draft && r.last_status === 'arrete') return { stage: 'commander', now: 'Arrêté par vous : brouillon en attente', step: -1, mine: true, empty };
  if (r.draft) return { stage: 'commander', now: 'Brouillon : Claude le reprend à son prochain passage', step: 1, mine: false, empty };
  if (r.published) return { stage: 'en-ligne', now: r.reports ? `En ligne · ${r.reports} erreur${r.reports > 1 ? 's' : ''} signalée${r.reports > 1 ? 's' : ''}` : `En ligne · v${r.published}`, step: 5, mine: r.reports > 0, empty };
  return { stage: 'commander', now: r.last_status === 'arrete' ? 'Arrêté par vous : pas commandé' : 'Pas encore commandé', step: -1, mine: true, empty };
}

export type Moment = { label: string; detail: string; at: Date | null; state: 'fait' | 'en-cours' | 'a-venir' | 'alerte' };
const STEP_LABEL: Record<string, string> = { redaction: 'Rédaction', relecture: '1re relecture', relecture_croisee: '2e relecture', controles: 'Contrôles de la machine', correction: 'Correction', publication: 'Publication', bloque: 'Bloqué', refus: 'Arrêté',
  schemas_demande: 'Schémas demandés', schemas: 'Schémas déposés par Claude', schemas_refus: 'Dépôt refusé : pas seulement des schémas', demande: 'Relecture demandée',
  autrement_demande: 'Explications « autrement » demandées', autrement: 'Explications « autrement » déposées par Claude', autrement_refus: 'Dépôt refusé : pas seulement des explications « autrement »' };

/** Le fil d'un cours : tout ce qui lui est arrivé, du feu vert à la mise en ligne, puis ce qui vient. */
export async function courseThread(r: TunnelRow): Promise<Moment[]> {
  const out: Moment[] = [];
  const [c] = await sql<{ approval_at: Date | null; approval_note: string | null }[]>`select approval_at, approval_note from courses where id = ${r.id}`;
  out.push(r.approval === 'a_decider'
    ? { label: 'Feu vert', detail: 'À décider : retenir ou écarter', at: null, state: 'en-cours' }
    : { label: 'Feu vert', detail: r.approval === 'ecarte' ? `Écarté${c?.approval_note ? ` : ${c.approval_note}` : ''}` : 'Retenu', at: c?.approval_at ?? null, state: r.approval === 'ecarte' ? 'alerte' : 'fait' });
  if (r.approval !== 'retenu') return out;
  const short = r.pipe_purpose === 'schemas' || r.pipe_purpose === 'autrement' ? r.pipe_purpose : r.stage === 'trancher' && (r.last_purpose === 'schemas' || r.last_purpose === 'autrement') ? r.last_purpose : null;
  const added = short === 'autrement' ? 'des explications « autrement »' : 'des schémas';
  if (r.published && short)
    out.push({ label: `En ligne · version ${r.published}`, detail: `Version visible des élèves pendant tout l’ajout ${short === 'autrement' ? 'des explications « autrement »' : 'de schémas'}`, at: r.published_at, state: 'fait' });
  const pid = r.pipe_id ?? r.last_id;
  if (pid) {
    const steps = await sql<{ kind: string; round: number; detail: string | null; at: Date }[]>`
      select kind, round, detail, at from pipeline_steps where pipeline_id = ${Number(pid)} order by at, id`;
    for (const s of steps) out.push({ label: `${STEP_LABEL[s.kind] ?? s.kind}${(s.kind === 'relecture' || s.kind === 'relecture_croisee') && s.round > 1 ? ` (tour ${s.round})` : ''}`,
      detail: s.detail ?? '', at: s.at, state: s.kind === 'bloque' || s.kind === 'refus' || s.kind === 'schemas_refus' || s.kind === 'autrement_refus' ? 'alerte' : 'fait' });
  }
  if (r.stage === 'claude' && (r.pipe_purpose === 'schemas' || r.pipe_purpose === 'autrement')) {
    out.push({ label: STEPS[r.step] === 'Correction' ? (r.pipe_purpose === 'schemas' ? 'Schémas' : 'Explications « autrement »') : `${STEPS[r.step] ?? 'En cours'} ${added}`, detail: r.now.split(' : ').slice(1).join(' : ') || r.now, at: null, state: 'en-cours' });
    if (r.step < 2) out.push({ label: `Deux relectures ${added}`, detail: r.pipe_purpose === 'schemas' ? 'Exacts, lisibles, utiles, sans thème exclu' : 'Exactes, vraiment différentes, sans la réponse, sans thème exclu', at: null, state: 'a-venir' });
    out.push({ label: 'Sortie de la nouvelle version', detail: 'Automatique si tout est vert, sinon « À trancher » ; la version en ligne reste visible des élèves', at: null, state: 'a-venir' });
  } else if (r.stage === 'claude') {
    out.push({ label: STEPS[r.step] ?? 'En cours', detail: r.now.split(' : ').slice(1).join(' : ') || r.now, at: null, state: 'en-cours' });
    if (r.step < 2) out.push({ label: '2e relecture', detail: 'Un autre agent Claude, qui ne voit pas la 1re', at: null, state: 'a-venir' });
    out.push({ label: 'Publication', detail: 'Automatique si les deux relectures et les contrôles sont verts', at: null, state: 'a-venir' });
  } else if (r.stage === 'commander') {
    out.push({ label: 'Commande', detail: r.draft ? 'Le brouillon entre dans le circuit au prochain passage de Claude' : '« Commander à Claude » pour lancer la rédaction', at: null, state: 'en-cours' });
  } else if (r.stage === 'trancher') {
    out.push({ label: 'Votre décision', detail: r.last_status === 'pret' ? 'Publier, ou relancer un tour' : 'Relancer un tour, publier quand même, ou arrêter', at: null, state: 'en-cours' });
  }
  if (r.stage === 'en-ligne' && r.published) out.push({ label: `En ligne · version ${r.published}`, detail: 'Version visible des élèves', at: r.published_at, state: 'fait' });
  if (r.stage === 'en-ligne' && r.reports) {
    out.push({ label: 'Signalements', detail: `${r.reports} erreur${r.reports > 1 ? 's' : ''} signalée${r.reports > 1 ? 's' : ''} par les familles : à regarder dans les preuves`, at: null, state: 'alerte' });
  }
  return out;
}
