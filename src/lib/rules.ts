import fs from 'node:fs';
import path from 'node:path';

// Référentiel des règles métier (demande du propriétaire, 29/11/2026 ; maquette validée : Administrateur › Règles, Une règle).
// Une fiche par règle, rangée dans un fichier JSON par domaine sous `referentiel/` (à la racine, copié avec l'application comme
// `content/`). Plusieurs fichiers peuvent déclarer le même domaine : ils sont fusionnés. Les numéros ne changent jamais ;
// une règle retirée reste, avec « couverture » « non » et un « écart » qui l'explique. Numéros 001 à 099 : ce référentiel ;
// 100 et plus : réservés (apprentissage ciblé, fichier à part). Garde-fou : tests/unit-regles.ts.

export const FONDEMENTS = ['loi', 'science', 'choix'] as const;
export const COUVERTURES = ['oui', 'partiel', 'non'] as const;
export type Fondement = (typeof FONDEMENTS)[number];
export type Couverture = (typeof COUVERTURES)[number];

export type Rule = {
  id: string;
  titre: string;
  enonce: string;
  fondement: Fondement;
  source: string;
  decidee: string;
  reglage: string | null;
  code: string[];
  ecrans: string[];
  test: { fichier: string; verifie: string } | null;
  liees: string[];
  couverture: Couverture;
  ecart: string | null;
  domaine: string;   // ajouté au chargement
};
export type RuleFile = { domaine: string; nom: string; regles: Omit<Rule, 'domaine'>[] };

/** Domaines, dans l'ordre des onglets. Un domaine inconnu (fichier ajouté plus tard) se place à la fin. */
export const DOMAINS: { code: string; nom: string }[] = [
  { code: 'PAR', nom: 'Parcours' },
  { code: 'EVA', nom: 'Évaluations' },
  { code: 'REV', nom: 'Révisions' },
  { code: 'COMP', nom: 'Compétences' },
  { code: 'TPS', nom: 'Temps' },
  { code: 'IA', nom: 'Bilan et IA' },
  { code: 'DON', nom: 'Données (RGPD)' },
  { code: 'CRS', nom: 'Cours et circuit' },
  { code: 'CPT', nom: 'Comptes' },
  { code: 'AFF', nom: 'Affichage' },
];
export const FONDEMENT_LABEL: Record<Fondement, string> = { loi: 'loi', science: 'science', choix: 'choix' };
export const ID_RE = /^RM-([A-Z]+)-(\d{3})$/;

export const rulesDir = (root = process.cwd()) => path.join(root, 'referentiel');

/** Fichiers bruts (nom → contenu analysé ou erreur), pour le garde-fou. */
export function readRuleFiles(dir = rulesDir()): { file: string; data?: RuleFile; error?: string }[] {
  let names: string[];
  try { names = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort(); } catch { return []; }
  return names.map(file => {
    try { return { file, data: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as RuleFile }; }
    catch (e) { return { file, error: (e as Error).message }; }
  });
}

export type Referentiel = { domains: { code: string; nom: string; rules: Rule[] }[]; rules: Rule[]; byId: Map<string, Rule> };

/** Toutes les règles, fusionnées par domaine et triées par numéro. Un fichier illisible est ignoré (le garde-fou le signale). */
export function loadRules(dir = rulesDir()): Referentiel {
  const map = new Map<string, { code: string; nom: string; rules: Rule[] }>();
  for (const f of readRuleFiles(dir)) {
    const d = f.data;
    if (!d || typeof d.domaine !== 'string' || !Array.isArray(d.regles)) continue;
    const known = DOMAINS.find(x => x.code === d.domaine);
    const dom = map.get(d.domaine) ?? { code: d.domaine, nom: known?.nom ?? d.nom ?? d.domaine, rules: [] };
    for (const r of d.regles) {
      if (!r || typeof r.id !== 'string') continue;   // fiche sans numéro : ignorée (le garde-fou la signale)
      dom.rules.push({ ...r, titre: r.titre ?? r.id, enonce: r.enonce ?? '', source: r.source ?? '', decidee: r.decidee ?? '', reglage: r.reglage ?? null,
        test: r.test?.fichier ? r.test : null, ecart: r.ecart ?? null, liees: Array.isArray(r.liees) ? r.liees : [], code: Array.isArray(r.code) ? r.code : [],
        ecrans: Array.isArray(r.ecrans) ? r.ecrans : [], domaine: d.domaine });
    }
    map.set(d.domaine, dom);
  }
  const order = (c: string) => { const i = DOMAINS.findIndex(x => x.code === c); return i < 0 ? 99 : i; };
  const domains = [...map.values()].sort((a, b) => order(a.code) - order(b.code) || a.code.localeCompare(b.code));
  for (const d of domains) d.rules.sort((a, b) => a.id.localeCompare(b.id));
  // les domaines prévus restent visibles (onglet vide) même sans fichier
  for (const k of DOMAINS) if (!map.has(k.code)) domains.splice(order(k.code), 0, { ...k, rules: [] });
  const rules = domains.flatMap(d => d.rules);
  return { domains, rules, byId: new Map(rules.map(r => [r.id, r])) };
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Recherche : numéro, titre, énoncé, source et chemins du code (accents et majuscules ignorés, tous les mots). */
export function matches(r: Rule, q: string) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([r.id, r.titre, r.enonce, r.source, ...r.code].join(' \n '));
  return words.every(w => hay.includes(w));
}

export type Filtre = 'toutes' | Fondement | 'ecart';
export const FILTRES: { id: Filtre; label: string }[] = [
  { id: 'toutes', label: 'Toutes' }, { id: 'loi', label: 'Loi' }, { id: 'science', label: 'Science' },
  { id: 'choix', label: 'Choix du propriétaire' }, { id: 'ecart', label: 'Écart avec le code' },
];
export const hasGap = (r: Rule) => !!r.ecart?.trim();
export const keep = (r: Rule, f: Filtre) => f === 'toutes' ? true : f === 'ecart' ? hasGap(r) : r.fondement === f;

/** Numéros réservés à un autre référentiel (100 et plus) : un lien vers eux peut manquer sans erreur. */
export const isReserved = (id: string) => { const m = ID_RE.exec(id); return !!m && Number(m[2]) >= 100; };

/** Vérifications du garde-fou (tests/unit-regles.ts) : erreurs bloquantes et avertissements. */
export function checkReferentiel(root: string): { errors: string[]; warnings: string[]; count: number } {
  const errors: string[] = [], warnings: string[] = [];
  const files = readRuleFiles(rulesDir(root));
  if (!files.length) errors.push('aucun fichier dans referentiel/');
  const ids = new Map<string, string>();
  const all: (Omit<Rule, 'domaine'> & { file: string; domaine: string })[] = [];
  for (const f of files) {
    if (f.error || !f.data) { errors.push(`${f.file} : JSON illisible (${f.error})`); continue; }
    const d = f.data;
    if (typeof d.domaine !== 'string' || !/^[A-Z]+$/.test(d.domaine)) errors.push(`${f.file} : « domaine » manquant ou invalide`);
    if (typeof d.nom !== 'string' || !d.nom.trim()) errors.push(`${f.file} : « nom » manquant`);
    if (!Array.isArray(d.regles)) { errors.push(`${f.file} : « regles » doit être une liste`); continue; }
    for (const r of d.regles) all.push({ ...r, file: f.file, domaine: d.domaine });
  }
  const str = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
  for (const r of all) {
    const at = `${r.file} › ${r.id ?? '(sans numéro)'}`;
    for (const k of ['id', 'titre', 'enonce', 'source', 'decidee'] as const) if (!str(r[k])) errors.push(`${at} : « ${k} » manquant`);
    for (const k of ['reglage', 'test', 'ecart'] as const) if (!(k in r)) errors.push(`${at} : « ${k} » absent (null si sans objet)`);
    if (r.reglage !== null && r.reglage !== undefined && !str(r.reglage)) errors.push(`${at} : « reglage » vide (null si sans objet)`);
    if (r.ecart !== null && r.ecart !== undefined && !str(r.ecart)) errors.push(`${at} : « ecart » vide (null si aucun)`);
    if (!Array.isArray(r.code) || !Array.isArray(r.ecrans) || !Array.isArray(r.liees)) errors.push(`${at} : « code », « ecrans » et « liees » doivent être des listes`);
    if (!FONDEMENTS.includes(r.fondement)) errors.push(`${at} : fondement « ${r.fondement} » invalide (loi, science ou choix)`);
    if (!COUVERTURES.includes(r.couverture)) errors.push(`${at} : couverture « ${r.couverture} » invalide (oui, partiel ou non)`);
    if (r.couverture === 'non' && !str(r.ecart)) errors.push(`${at} : couverture « non » sans écart qui l'explique`);
    const m = ID_RE.exec(r.id ?? '');
    if (!m) errors.push(`${at} : numéro invalide (attendu RM-XXX-000)`);
    else if (m[1] !== r.domaine) errors.push(`${at} : préfixe ${m[1]} différent du domaine ${r.domaine}`);
    if (r.id && ids.has(r.id)) errors.push(`${at} : numéro déjà utilisé (${ids.get(r.id)})`);
    if (r.id) ids.set(r.id, r.file);
    for (const p of Array.isArray(r.code) ? r.code : []) if (!fs.existsSync(path.join(root, p))) errors.push(`${at} : code introuvable « ${p} »`);
    if (r.test) {
      if (!str(r.test.fichier) || !str(r.test.verifie)) errors.push(`${at} : « test » doit avoir « fichier » et « verifie »`);
      else if (!fs.existsSync(path.join(root, r.test.fichier))) errors.push(`${at} : test introuvable « ${r.test.fichier} »`);
    }
  }
  for (const r of all) for (const l of Array.isArray(r.liees) ? r.liees : []) {
    if (ids.has(l)) continue;
    if (isReserved(l)) warnings.push(`${r.id} : règle liée ${l} pas encore écrite (numéro réservé)`);
    else errors.push(`${r.id} : règle liée ${l} introuvable`);
  }
  return { errors, warnings, count: all.length };
}
