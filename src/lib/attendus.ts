// Programme officiel (RM-CRS-028) : attendus recopiés mot pour mot des textes officiels (content/<niveau>/attendus.json,
// vérifiés par scripts/check-attendus.mjs) et rattachement de chaque cours (content/<niveau>/rattachement.json, ou champ
// « attendus » du cours rédigé, qui l'emporte). Le contrôle « Programme » est une preuve de la machine : chaque attendu
// déclaré existe bien dans le texte officiel du niveau, avec sa référence. Que le cours traite vraiment ces attendus est
// vérifié par les deux relecteurs (consigne `attendusForReview`).
import fs from 'node:fs';
import path from 'node:path';

export type Source = { id: string; titre: string; reference: string; url: string; lu_le: string; page_bo?: string };
export type Attendu = { id: string; matiere: string; theme: string; texte: string; ou: string; source: Source | null; ecarte: string | null };
type Rattachement = { attendus?: string[]; motif?: string; ecarte?: boolean };
type Level = {
  attendus: Map<string, Attendu>;
  statut: Map<string, { statut: string; note: string | null }>;   // par matière
  cours: Map<string, Rattachement>;                                  // clé : code du cours, ou « titre:<titre> »
  methode: string | null;
};

const CONTENT = () => path.join(process.cwd(), 'content');
const cache = new Map<string, { at: number; level: Level | null }>();
const readJson = (f: string) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

export function loadLevel(levelCode: string): Level | null {
  const hit = cache.get(levelCode);
  if (hit && Date.now() - hit.at < 60_000) return hit.level;
  const a = readJson(path.join(CONTENT(), levelCode, 'attendus.json'));
  let level: Level | null = null;
  if (a && Array.isArray(a.matieres)) {
    const r = readJson(path.join(CONTENT(), levelCode, 'rattachement.json')) ?? {};
    const sources = new Map<string, Source>((a.sources ?? []).map((s: Source) => [s.id, s]));
    const ecartes: Record<string, string> = r.attendus_ecartes ?? {};
    level = { attendus: new Map(), statut: new Map(), cours: new Map(Object.entries(r.cours ?? {})), methode: r.methode ?? null };
    for (const m of a.matieres) {
      level.statut.set(m.matiere, { statut: m.statut, note: m.note ?? null });
      for (const x of m.attendus ?? []) level.attendus.set(x.id, { id: x.id, matiere: m.matiere, theme: x.theme, texte: x.texte, ou: x.ou, source: sources.get(x.source) ?? null, ecarte: ecartes[x.id] ?? null });
    }
  }
  cache.set(levelCode, { at: Date.now(), level });
  return level;
}

export type CourseRef = { level: string; code: string | null; title: string; subject: string; declared?: unknown };
export type ProgrammeCheck = {
  ok: boolean | null;           // true : rattaché à des attendus existants ; false : hors programme ou attendu inconnu ; null : pas de texte lu / écarté
  short: string;                // cellule de la liste
  detail: string;               // infobulle
  attendus: Attendu[];
  unknown: string[];            // ids déclarés introuvables dans le texte officiel du niveau : bloque la publication
  motif: string | null;
  origin: 'cours' | 'rattachement' | null;
};

function mapping(l: Level, c: CourseRef): Rattachement | undefined {
  return (c.code ? l.cours.get(c.code) : undefined) ?? l.cours.get(`titre:${c.title}`);
}

/** Contrôle « Programme officiel » d'un cours (pur, à partir des fichiers officiels). */
export function programmeCheck(c: CourseRef): ProgrammeCheck {
  const none = (short: string, detail: string, motif: string | null = null): ProgrammeCheck => ({ ok: null, short, detail, attendus: [], unknown: [], motif, origin: null });
  const l = loadLevel(c.level);
  if (!l) return none('—', 'Aucun texte officiel recopié pour ce niveau.');
  const own = Array.isArray(c.declared) ? (c.declared as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const r = mapping(l, c);
  if (!own.length && r?.ecarte) return none('—', 'Cours écarté par le propriétaire : rien à rattacher.');
  const ids = own.length ? own : r?.attendus ?? [];
  const origin = own.length ? 'cours' as const : r ? 'rattachement' as const : null;
  const found = ids.map(id => l.attendus.get(id)).filter((x): x is Attendu => !!x);
  const unknown = ids.filter(id => !l.attendus.has(id));
  if (unknown.length) return { ok: false, short: `${unknown.length} ✗`, detail: `Attendu${unknown.length > 1 ? 's' : ''} introuvable${unknown.length > 1 ? 's' : ''} dans le texte officiel du niveau : ${unknown.join(', ')}`, attendus: found, unknown, motif: null, origin };
  if (found.length) return { ok: true, short: String(found.length), detail: `Rattaché à ${found.length} attendu${found.length > 1 ? 's' : ''} officiel${found.length > 1 ? 's' : ''} : ${found.map(a => a.id).join(', ')}`, attendus: found, unknown, motif: null, origin };
  const st = l.statut.get(c.subject);
  if (r?.motif && /^hors programme/.test(r.motif)) return { ok: false, short: 'hors', detail: r.motif.charAt(0).toUpperCase() + r.motif.slice(1), attendus: [], unknown: [], motif: r.motif, origin };
  if (!st || st.statut === 'source non lue' || r?.motif === 'source non lue') return none('s.o.', `Texte officiel de ${c.subject} pas encore recopié pour ce niveau${st?.note ? ` (${st.note.slice(0, 160)})` : ''}.`, 'source non lue');
  return none('·', 'Pas encore rattaché aux attendus du programme.');
}

/** Attendus d'une matière (consigne du rédacteur : les ids possibles). */
export function attendusOfSubject(level: string, subject: string): Attendu[] {
  const l = loadLevel(level);
  return l ? [...l.attendus.values()].filter(a => a.matiere === subject && !a.ecarte) : [];
}

const line = (a: Attendu) => `- ${a.id} : ${a.texte}`;
/** Bloc de consigne pour le rédacteur et le correcteur : attendus à traiter et champ « attendus » à remplir. */
export function attendusForWriter(c: CourseRef): string {
  const chk = programmeCheck(c);
  const all = attendusOfSubject(c.level, c.subject);
  if (!all.length) return '';
  const main = chk.attendus.length ? `Attendus du programme officiel rattachés à ce cours — à traiter tous, sans aller au-delà sauf nécessité :\n${chk.attendus.map(line).join('\n')}\n\n` : '';
  const rest = all.filter(a => !chk.attendus.some(b => b.id === a.id));
  return `**Programme officiel** (${c.subject}, texte recopié du Bulletin officiel / Éduscol). ${main}Renseigne dans le document le champ de premier niveau « attendus » : la liste des ids des attendus que le cours traite réellement (ids exacts ci-dessus${rest.length ? ' ou ci-dessous' : ''} ; un id inconnu est refusé par la machine).${rest.length ? `\nAutres attendus de la matière (pour situer le cours, ne pas les traiter sans raison) :\n${rest.map(line).join('\n')}` : ''}`;
}

/** Bloc de consigne pour les relecteurs : ce que le cours déclare traiter, à vérifier. */
export function attendusForReview(c: CourseRef): string {
  const chk = programmeCheck(c);
  if (!chk.attendus.length) return '';
  return `\n\nProgramme officiel : ce cours déclare traiter les attendus suivants (texte officiel) :\n${chk.attendus.map(line).join('\n')}\nVérifie qu'il les traite vraiment, au bon niveau : un attendu déclaré mais absent ou traité de façon fausse est un problème « important » (« ou » = programme) ; une notion hors de ces attendus et hors du niveau est « mineur » si elle est utile, « important » si elle gêne.`;
}

// ───────── Couverture du programme (écran Contenu › Qualité › Couverture) ─────────
export type CoverageCourse = { id: number; title: string; state: 'cautionne' | 'controle' | 'a_rediger' | 'a_decider' | 'ecarte' };
export type CoverageRow = { attendu: Attendu; courses: CoverageCourse[]; state: 'cautionne' | 'controle' | 'a_rediger' | 'a_couvrir' | 'ecarte' };
/** `courses` : tous les cours du niveau (un cours peut traiter un attendu d'une autre matière) ; « hors programme » : ceux de `subject`. */
export function coverage(level: string, subject: string, courses: (CoverageCourse & { code: string | null; subject: string; declared?: unknown })[]) {
  const l = loadLevel(level);
  if (!l) return null;
  const by = new Map<string, CoverageCourse[]>();
  const hors: (CoverageCourse & { motif: string })[] = [];
  for (const c of courses) {
    const chk = programmeCheck({ level, code: c.code, title: c.title, subject: c.subject, declared: c.declared });
    for (const a of chk.attendus) by.set(a.id, [...(by.get(a.id) ?? []), c]);
    if (c.subject === subject && chk.motif?.startsWith('hors programme') && c.state !== 'ecarte') hors.push({ ...c, motif: chk.motif });
  }
  const rank = { cautionne: 0, controle: 1, a_rediger: 2, a_couvrir: 3, ecarte: 4 } as const;
  const rows: CoverageRow[] = [...l.attendus.values()].filter(a => a.matiere === subject).map(a => {
    const cs = (by.get(a.id) ?? []);
    const live = cs.filter(c => c.state !== 'ecarte');
    const state: CoverageRow['state'] = a.ecarte ? 'ecarte'
      : live.some(c => c.state === 'cautionne') ? 'cautionne' : live.some(c => c.state === 'controle') ? 'controle'
      : live.length ? 'a_rediger' : 'a_couvrir';
    return { attendu: a, courses: cs, state };
  });
  const count = (s: CoverageRow['state']) => rows.filter(r => r.state === s).length;
  return { rows, hors, statut: l.statut.get(subject) ?? null, counts: { cautionne: count('cautionne'), controle: count('controle'), a_rediger: count('a_rediger'), a_couvrir: count('a_couvrir'), ecarte: count('ecarte'), hors: hors.length }, rank };
}
export const levelSubjects = (level: string) => { const l = loadLevel(level); return l ? [...l.statut.entries()].map(([matiere, s]) => ({ matiere, ...s })) : []; };
