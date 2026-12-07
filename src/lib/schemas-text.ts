// « Ajouter des schémas (Claude) » (maquette validée le 06/12/2026, RM-CRS-033) : action groupée de Qualité et d'Avancement › En ligne,
// avec la fenêtre qui dit ce qui change et ce qui ne change pas, et une précision facultative.
export const SCHEMAS_ACTION = {
  label: 'Ajouter des schémas (Claude)',
  confirm: 'Ajouter des schémas à {n} ?',
  details: [
    'Claude insère des schémas là où ils aident : relier deux notions, montrer une démarche, une figure, une frise.',
    'Au plus une courte phrase pour renvoyer au schéma.',
    'Il ne change rien d’autre : texte, exercices, évaluation et barème restent tels quels.',
    'Le cours reste en ligne pendant ce temps ; la nouvelle version sort seulement si tout est vérifié.',
  ],
  note: 'ex. « un schéma qui relie fonction linéaire et proportionnalité »',
};

// « Ajouter “autrement” (Claude) » (maquette validée le 07/12/2026, RM-CRS-042) : même circuit court que les schémas.
export const ALT_ACTION = {
  label: 'Ajouter « autrement » (Claude)',
  confirm: 'Ajouter « Explique-moi autrement » à {n} ?',
  details: [
    'Claude écrit, pour chaque partie de la leçon, une seconde explication : autre angle, exemple pas à pas, mots plus simples.',
    'Il ne change rien d’autre : leçon, exercices, évaluation et barème restent tels quels.',
    'Deux relectures indépendantes de ces seules explications.',
    'Le cours reste en ligne pendant ce temps ; la nouvelle version sort seulement si tout est vérifié.',
  ],
  note: 'ex. « partie 2 : partir d’une recette de cuisine »',
};

// « Faire relire par Claude » / « Faire corriger » avec une précision (maquette validée le 06/12/2026, RM-CRS-034)
export const REVIEW_DETAILS = [
  'Deux relectures indépendantes, puis correction si besoin.',
  'Chaque point de votre précision est vérifié par les deux relecteurs ; s’il n’est pas réglé, le cours repasse en correction.',
  'Le cours reste en ligne pendant ce temps ; la nouvelle version sort seulement si tout est vérifié.',
];
export const REVIEW_NOTE = { note: 'ex. « Exercice 6 : prendre le rat au lieu du cheval »', noteLabel: 'Ce que Claude doit revoir (facultatif, pour {n})', noteMax: 1500 };
