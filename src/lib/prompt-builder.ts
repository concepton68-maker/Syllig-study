// Générateur de consigne Claude pour un cours précis (code pur, utilisable côté navigateur).
// La consigne contient tout ce que Claude doit savoir : un seul copier-coller suffit.

export type OfficialSource = { texte: string; reference?: string; application?: string; lien?: string; contenu?: string };

export type PromptContext = {
  code: string;                // code attribué (existant ou prochain libre)
  isNewVersion: boolean;       // le cours a déjà un contenu publié
  level: { code: string; name: string };
  subject: string;
  chapter: string;
  title: string;
  priority: string;
  officialNote: string | null;
  programme?: string;          // attendus officiels à traiter et champ « attendus » (src/lib/attendus.ts, RM-CRS-028)
  sources: OfficialSource[];
  sourcesChecked: string | null;
  siblings: { title: string; code: string | null; hasContent: boolean }[];
  knownSkills: { id: string; label: string }[];
  skillPrefix: string;
  example: string;             // JSON d'un cours de référence (C001)
  exampleCode: string;
};

export type PromptOptions = {
  lessonMinutes: number;
  partsMin: number;
  partsMax: number;
  exercises: number;
  evalVariants: number;
  evalMinutes: number;
  remarks: string;
  includeExample: boolean;
};

export const DEFAULT_OPTIONS: PromptOptions = {
  lessonMinutes: 30, partsMin: 3, partsMax: 6, exercises: 10, evalVariants: 2, evalMinutes: 25, remarks: '', includeExample: true,
};

// Réglages proposés automatiquement selon le niveau, la matière et le type de cours (modifiables avant de copier la consigne)
const LEVEL_TIMES: [RegExp, { lesson: number; evalMin: number; label: string }][] = [
  [/^(sixieme|cinquieme)/, { lesson: 20, evalMin: 20, label: 'début de collège : leçons courtes' }],
  [/^quatrieme/, { lesson: 25, evalMin: 25, label: '4e' }],
  [/^troisieme/, { lesson: 30, evalMin: 25, label: '3e : format proche du brevet' }],
  [/^seconde/, { lesson: 35, evalMin: 30, label: 'lycée (Seconde)' }],
  [/^(premiere|terminale)/, { lesson: 40, evalMin: 40, label: 'cycle terminal : épreuves plus longues' }],
];
export function suggestOptions(c: PromptContext): { options: PromptOptions; reasons: string[] } {
  const o: PromptOptions = { ...DEFAULT_OPTIONS };
  const reasons: string[] = [];
  const lv = LEVEL_TIMES.find(([re]) => re.test(c.level.code))?.[1];
  if (lv) { o.lessonMinutes = lv.lesson; o.evalMinutes = lv.evalMin; reasons.push(`niveau ${c.level.name} (${lv.label}) : leçon ${lv.lesson} min, évaluation ${lv.evalMin} min`); }
  if (/fran[cç]ais|histoire|philo|lettres/i.test(c.subject)) { o.evalMinutes += 5; reasons.push(`${c.subject} : +5 min d’évaluation pour la rédaction`); }
  if (c.chapter === 'Remise à niveau') {
    o.lessonMinutes = Math.min(o.lessonMinutes, 20); o.partsMin = 2; o.partsMax = 4; o.exercises = 8; o.evalMinutes = 20;
    o.remarks = 'Leçon de remise à niveau : partir des bases, exemples très guidés et progressifs, vocabulaire simple, une seule difficulté à la fois. Exercices surtout « je repère » et « j’analyse ».';
    reasons.push('remise à niveau : leçon courte (20 min), 2 à 4 parties, 8 exercices très guidés, évaluation de 20 min');
  } else if (c.priority === 'prioritaire') {
    o.exercises = 12; reasons.push('notion prioritaire : 12 exercices pour bien l’ancrer');
  }
  return { options: o, reasons };
}

const PRIORITY: Record<string, string> = { prioritaire: 'prioritaire (notion de base à maîtriser tôt)', ensuite: 'standard', mis_de_cote: 'secondaire' };

export function buildPrompt(c: PromptContext, o: PromptOptions): string {
  const lines: string[] = [];
  const p = (s = '') => lines.push(s);

  p(`Tu es auteur de cours pour Syllig Study, une plateforme française de suivi scolaire (élève de ${c.level.name}).`);
  p(`Rédige ${c.isNewVersion ? 'une **nouvelle version complète**' : 'un **cours complet**'} sur la notion ci-dessous, au format JSON \`syllig-course/1\`, en suivant exactement la structure de l'exemple fourni${o.includeExample ? ' à la fin de ce message' : ' en pièce jointe'} (${c.exampleCode}).`);
  p();
  p('## Fiche du cours (à reprendre à l\'identique dans le JSON)');
  p(`- code : ${c.code}`);
  p(`- level : ${c.level.code}`);
  p(`- subject : ${c.subject}`);
  p(`- chapter : ${c.chapter}`);
  p(`- title : ${c.title}`);
  p(`- priorité dans le parcours : ${PRIORITY[c.priority] ?? c.priority}`);
  if (c.officialNote) p(`- remarque sur le programme : ${c.officialNote}`);
  if (c.programme) { p(); p(c.programme); p(); }
  p();

  if (c.sources.length) {
    p(`## Programme officiel de référence (${c.subject})`);
    for (const s of c.sources) {
      p(`- ${s.texte}${s.reference ? ` — ${s.reference}` : ''}${s.application ? ` (${s.application})` : ''}${s.lien ? ` — ${s.lien}` : ''}`);
      if (s.contenu) p(`  Ce que dit ce texte : ${s.contenu}`);
    }
    if (c.sourcesChecked) p(`(Sources vérifiées le ${c.sourcesChecked}.) Reste strictement dans ce programme ; signale-le en tête de ta réponse si la notion demandée en sort.`);
    p();
  }

  const others = c.siblings.filter(s => s.title !== c.title);
  if (others.length) {
    p(`## Les autres cours du chapitre « ${c.chapter} » (pour ne pas les traiter ici)`);
    for (const s of others) p(`- ${s.title}${s.code ? ` (${s.code})` : ''}${s.hasContent ? ' — déjà rédigé' : ''}`);
    p('Concentre-toi sur la notion de ce cours ; tu peux renvoyer brièvement à un cours voisin, sans le refaire.');
    p();
  }

  p('## Compétences (champ « skills »)');
  if (c.knownSkills.length) {
    p(`Compétences déjà utilisées en ${c.subject} : réutilise ces identifiants EXACTS quand ils correspondent, pour que la carte de progression reste cohérente d'un cours à l'autre.`);
    for (const s of c.knownSkills) p(`- ${s.id} : ${s.label}`);
    p(`Pour une compétence nouvelle, crée un identifiant court commençant par « ${c.skillPrefix}- » (minuscules, tirets).`);
  } else {
    p(`Déclare 4 à 8 compétences propres à la notion. Identifiants courts commençant par « ${c.skillPrefix}- » (minuscules, tirets), libellés clairs (« Identifier la focalisation »).`);
  }
  p();

  p('## Exigences pédagogiques');
  p(`- Conforme au programme officiel ; vocabulaire et difficulté adaptés à un élève de ${c.level.name}.`);
  p('- **Textes et exemples originaux** : aucun extrait de manuel ni d\'œuvre sous droits. Une œuvre du domaine public peut être citée brièvement, avec sa source.');
  p(`- Leçon d'environ ${o.lessonMinutes} min, en ${o.partsMin} à ${o.partsMax} parties. Blocs possibles : text, heading, list, table, callout (retiens, definition, attention, plus, methode, essentiel), quote, formula (LaTeX, pour les maths et sciences), figure (schéma en SVG). Termine par une fiche mémo (« memo »).`);
  p(`- ${FIGURE_RULE}`);
  p(`- ${MATH_RULE}`);
  p(`- ${EXCLUSION_RULE}`);
  p(`- ${ALT_RULE}`);
  p('- Chaque partie se termine par un **point de contrôle** : 2 à 4 variantes de QCM, une seule bonne réponse, un indice (« hint ») qui renvoie à la partie sans donner la réponse, et une « explanation ».');
  p(`- Exercices : environ ${o.exercises}, en trois niveaux (« stars » 1 = je repère, 2 = j'analyse, 3 = je rédige), chacun avec un corrigé (« solution »). Préfère « qcm », « numeric » ou « short » quand une correction automatique est fiable${/math|physique|chimie|svt|ses|snt/i.test(c.subject) ? ' (calculs : « numeric » avec « tolerance » si besoin)' : ''}.`);
  p(`- Évaluation de ${o.evalMinutes} min, total **exactement 20 points**, en sections (connaissances, application/analyse, rédaction). Propose **${o.evalVariants} sujet${o.evalVariants > 1 ? 's' : ''} équivalent${o.evalVariants > 1 ? 's' : ''}** (« variants ») de même difficulté, pour permettre une nouvelle tentative.`);
  p('- Pour chaque question d\'évaluation : « points », « solution » et un barème détaillé critère par critère (« rubric ») — il sert à la correction.');
  p('- Chaque question porte « skills », « cognitive » (connaitre, appliquer, analyser, rediger) et « lesson_part » (numéro de la partie à revoir).');
  p('- Ton bienveillant, consignes claires, phrases courtes, tutoiement de l\'élève.');
  if (o.remarks.trim()) { p(); p('## Demandes particulières pour ce cours'); p(o.remarks.trim()); }
  p();
  p('## Exigences techniques');
  p('- Réponds UNIQUEMENT par le JSON complet, sans texte avant ni après, sans commentaires.');
  p('- « format » = "syllig-course/1". « code », « level », « subject », « chapter » et « title » exactement comme dans la fiche.');
  p('- Identifiants : ex1, ex2… pour les exercices ; q1, q2… pour l\'évaluation (uniques dans chaque sujet). Les textes supports ont un « id » (t1, t2…) cité dans « text_ref ».');
  p('- Index des bonnes réponses de QCM à partir de 0. Mise en forme permise dans les textes : **gras**, *italique*, retour à la ligne \\n.');
  p('- Vérifie avant de répondre : total de chaque sujet = 20 points, chaque question a un corrigé, chaque point de contrôle a au moins 2 variantes, toutes les compétences citées sont déclarées.');
  if (o.includeExample) {
    p();
    p(`## Exemple de référence (${c.exampleCode}) — structure à suivre, contenu à ne pas recopier`);
    p('```json');
    p(c.example);
    p('```');
  }
  return lines.join('\n');
}

// Schémas dans les cours (demande du propriétaire, 28/11/2026)
/** Thèmes exclus par le propriétaire (décision du 30/11/2026, RM-CRS-020) : donnés au rédacteur, au correcteur et aux relecteurs. */
export const EXCLUSION_RULE = "**Thèmes exclus (décision du propriétaire de la plateforme)** : aucun cours, exemple, exercice ni texte n'aborde, n'évoque ni ne mentionne, ni pour ni contre : la théorie de l'évolution (Darwin, sélection naturelle, origine ou évolution de l'espèce humaine, ancêtres communs) ; l'éducation sexuelle, la sexualité, la contraception ; l'homosexualité et les orientations ou identités sexuelles ; la morale et l'instruction civique (enseignement moral et civique). **Pudeur** : textes, exemples, illustrations et extraits littéraires restent pudiques (ni scène amoureuse ou sensuelle, ni nudité, ni allusion sexuelle). Si une notion du cours touche à un thème exclu, ne la traite pas et ne la remplace par aucune affirmation : le reste du cours doit rester exact et conforme au programme.";
/** Étapes en lettres (décision du propriétaire, 07/12/2026, RM-CRS-040) : un numéro d'étape ne doit pas se confondre avec un nombre. */
export const STEPS_RULE = "**Étapes et listes ordonnées** : dans tout le cours (leçon, exemples, méthodes, corrigés), numérote les étapes par des lettres « a) », « b) », « c) », jamais « 1. », « 2. », « 3. » ni « 1) », « 2) » : un numéro d'étape suivi d'un nombre (« 1. 3 pizzas ») se confond avec le calcul. Les relecteurs signalent toute liste numérotée par des chiffres.";
/** « Explique-moi autrement » (maquette validée le 07/12/2026, RM-CRS-041) : seconde explication écrite à l'avance, relue comme le reste. */
export const ALT_RULE = "**Explique-moi autrement** : chaque partie de la leçon porte un champ « autrement » (liste de blocs, mêmes types que « blocks », 2 à 6 blocs) : une SECONDE explication de la même notion, d'une autre façon, pour l'élève qui n'a pas compris la première fois. Change d'angle : situation concrète de la vie courante ou image, exemple résolu pas à pas (étapes a), b), c)), mots plus simples ; un schéma « figure » si un dessin aide. Pas de notion nouvelle, rien qui contredise la partie, jamais la réponse du point de contrôle. Court et lisible sur un téléphone.";
export const MATH_RULE = STEPS_RULE + " **Écriture mathématique** (affichée comme en maths par la plateforme) : fraction collée à ses deux termes, sans espace autour de la barre (36/9, (3 × 4)/(5 × 4), (−3)/4) ; puissances avec ² ³ ou ^ (10^-3, x^(n+1)) ; racine √ ou √( … ) ; signes ×, ÷, − (pas « x » ni « * ») ; pour une formule plus complexe, du LaTeX entre $ … $ (ex. $\\frac{a+b}{2}$). N'écris jamais une date ou une unité avec une barre collée à un nombre ambigu (écris « km/h » ou « m·s⁻¹ »).";
export const FIGURE_RULE = "**Schémas** : dès qu'une notion se comprend mieux avec un dessin (bête à cornes, diagramme, figure de géométrie, circuit électrique, schéma de SVT, graphique, frise, carte simplifiée), ajoute un bloc « figure » : { \"type\": \"figure\", \"svg\": \"<svg viewBox=…>…</svg>\", \"alt\": \"description complète pour qui ne voit pas le schéma\", \"caption\": \"légende courte\" }. Une question d'exercice ou d'évaluation peut aussi porter une « figure » (même forme, sans « type ») quand son énoncé en a besoin. SVG autonome : viewBox, largeur utile 600 au plus, textes en français lisibles (font-family sans-serif, 14 px au moins), traits nets, fond blanc, pointes de flèche de taille fixe (marker avec markerUnits=\"userSpaceOnUse\", 10 à 12 px) qui s'arrêtent avant les cadres ; ni script, ni foreignObject, ni image ou police extérieure ; 60 000 caractères au plus. Vérifie que le dessin est juste (mesures, angles, légendes) : un schéma faux est pire que pas de schéma.";

export const SKILL_PREFIX: Record<string, string> = {
  'Français': 'fr', 'Mathématiques': 'ma', 'Histoire-Géographie': 'hg', 'LVA': 'lva', 'LVB': 'lvb', 'SES': 'ses',
  'Physique-Chimie': 'pc', 'SVT': 'svt', 'SNT': 'snt', 'EMC': 'emc', 'EPS': 'eps',
};
