#!/usr/bin/env node
// Vérifie les fichiers content/<niveau>/attendus.json (attendus officiels, texte copié mot pour mot).
// Usage : node scripts/check-attendus.mjs   (sort en erreur au moindre problème)
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'content');
const EXCLUES = [/enseignement moral et civique/i, /^emc$/i, /arts plastiques/i, /[ée]ducation musicale/i, /^eps$/i, /[ée]ducation physique/i];
const STATUTS = new Set(['lu', 'partiel', 'source non lue']);
const ID = /^(6|5|4|3|2nde)-[A-Z0-9]+-[A-Z0-9]+-\d{2,}$/;
const NIVEAU_ID = { sixieme: '6', cinquieme: '5', quatrieme: '4', 'troisieme-generale': '3', 'seconde-generale': '2nde', cm1: 'CM1' };

const erreurs = [];
const err = (f, m) => erreurs.push(`${f}: ${m}`);
const str = (v) => typeof v === 'string' && v.trim().length > 0;
let fichiers = 0, total = 0, rattachements = 0, cours = 0;

for (const niveau of readdirSync(contentDir).sort()) {
  const f = join(contentDir, niveau, 'attendus.json');
  if (!existsSync(f)) continue;
  fichiers++;
  const rel = `content/${niveau}/attendus.json`;
  let d;
  try { d = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { err(rel, `JSON illisible (${e.message})`); continue; }
  if (d.niveau !== niveau) err(rel, `niveau « ${d.niveau} » ≠ dossier « ${niveau} »`);
  if (!/^\d{4}-\d{4}$/.test(d.annee_scolaire ?? '')) err(rel, 'annee_scolaire absente ou mal formée (AAAA-AAAA)');
  if (!Array.isArray(d.sources)) { err(rel, 'sources doit être un tableau'); continue; }
  if (!Array.isArray(d.matieres)) { err(rel, 'matieres doit être un tableau'); continue; }

  const sources = new Map();
  for (const [i, s] of d.sources.entries()) {
    const w = `sources[${i}]`;
    if (!str(s?.id)) { err(rel, `${w} : id manquant`); continue; }
    if (sources.has(s.id)) err(rel, `${w} : id de source en double « ${s.id} »`);
    sources.set(s.id, s);
    for (const k of ['titre', 'reference']) if (!str(s[k])) err(rel, `${w} (${s.id}) : ${k} manquant`);
    if (!str(s.url) || !/^https:\/\//.test(s.url)) err(rel, `${w} (${s.id}) : url manquante ou non https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.lu_le ?? '')) err(rel, `${w} (${s.id}) : lu_le manquant (AAAA-MM-JJ)`);
  }

  const progPath = join(contentDir, niveau, 'programme.json');
  let progMatieres = null;
  if (existsSync(progPath)) {
    try { progMatieres = new Set(JSON.parse(readFileSync(progPath, 'utf8')).subjects.map((s) => s.name)); }
    catch (e) { err(rel, `programme.json illisible (${e.message})`); }
  } else err(rel, 'pas de programme.json dans ce niveau');

  const ids = new Set();
  const vues = new Set();
  const prefixe = NIVEAU_ID[niveau];
  for (const [i, m] of d.matieres.entries()) {
    const w = `matieres[${i}]`;
    if (!str(m?.matiere)) { err(rel, `${w} : matiere manquante`); continue; }
    if (vues.has(m.matiere)) err(rel, `${w} : matière « ${m.matiere} » en double`);
    vues.add(m.matiere);
    if (EXCLUES.some((r) => r.test(m.matiere))) err(rel, `${w} : matière exclue par le propriétaire « ${m.matiere} »`);
    if (progMatieres && !progMatieres.has(m.matiere)) err(rel, `${w} : « ${m.matiere} » absente de programme.json`);
    if (!STATUTS.has(m.statut)) err(rel, `${w} (${m.matiere}) : statut « ${m.statut} » (attendu : lu, partiel, source non lue)`);
    if (!Array.isArray(m.attendus)) { err(rel, `${w} (${m.matiere}) : attendus doit être un tableau`); continue; }
    if (m.statut === 'lu' && m.attendus.length === 0) err(rel, `${w} (${m.matiere}) : statut « lu » sans aucun attendu`);
    if (m.statut !== 'lu' && !str(m.note)) err(rel, `${w} (${m.matiere}) : statut « ${m.statut} » sans note expliquant ce qui manque`);
    for (const [j, a] of m.attendus.entries()) {
      const wa = `${m.matiere} › attendus[${j}]`;
      for (const k of ['id', 'theme', 'texte', 'source', 'ou']) if (!str(a?.[k])) err(rel, `${wa} : ${k} manquant`);
      if (!str(a?.id)) continue;
      if (!ID.test(a.id)) err(rel, `${wa} : id mal formé « ${a.id} »`);
      else if (prefixe && !a.id.startsWith(prefixe + '-')) err(rel, `${wa} : id « ${a.id} » ne commence pas par « ${prefixe}- »`);
      if (ids.has(a.id)) err(rel, `${wa} : id en double « ${a.id} »`);
      ids.add(a.id);
      if (str(a.source) && !sources.has(a.source)) err(rel, `${wa} (${a.id}) : source « ${a.source} » absente de sources`);
      total++;
    }
  }

  // rattachement des cours (RM-CRS-028) : chaque cours du programme une fois, ids existants du niveau
  const rp = join(contentDir, niveau, 'rattachement.json');
  if (existsSync(rp)) {
    const rrel = `content/${niveau}/rattachement.json`;
    let r;
    try { r = JSON.parse(readFileSync(rp, 'utf8')); } catch (e) { err(rrel, `JSON illisible (${e.message})`); r = null; }
    if (r) {
      rattachements++;
      if (r.niveau !== niveau) err(rrel, `niveau « ${r.niveau} » ≠ dossier`);
      const prog = JSON.parse(readFileSync(progPath, 'utf8'));
      const keys = new Set();
      for (const sj of prog.subjects) for (const ch of sj.chapters) for (const c of ch.courses) keys.add(c.code ?? `titre:${c.title}`);
      const ecartes = r.attendus_ecartes ?? {};
      for (const id of Object.keys(ecartes)) if (!ids.has(id)) err(rrel, `attendu écarté inconnu « ${id} »`);
      for (const k of keys) if (!r.cours?.[k]) err(rrel, `cours absent « ${k} »`);
      for (const [k, v] of Object.entries(r.cours ?? {})) {
        if (!keys.has(k)) err(rrel, `cours inconnu du programme « ${k} »`);
        if (v.ecarte === true) continue;
        if (!Array.isArray(v.attendus)) { err(rrel, `${k} : attendus doit être un tableau`); continue; }
        if (!v.attendus.length && !str(v.motif)) err(rrel, `${k} : ni attendu ni motif`);
        if (new Set(v.attendus).size !== v.attendus.length) err(rrel, `${k} : attendu en double`);
        for (const id of v.attendus) { if (!ids.has(id)) err(rrel, `${k} : attendu inconnu « ${id} »`); else if (ecartes[id]) err(rrel, `${k} : attendu écarté « ${id} »`); }
        if (v.attendus.length) cours++;
      }
    }
  }
}

if (fichiers === 0) err('content', 'aucun fichier attendus.json trouvé');
if (erreurs.length) {
  console.error(`check-attendus : ${erreurs.length} erreur(s)`);
  for (const e of erreurs) console.error(' - ' + e);
  process.exit(1);
}
console.log(`check-attendus : ${fichiers} fichier(s), ${total} attendus, ${rattachements} rattachement(s), ${cours} cours rattachés, aucune erreur.`);
