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
