// Polices du prénom de l'élève (RM-AFF-015) : paquets @fontsource embarqués dans l'application, comme les autres polices
// (aucune requête vers Google, ni à la construction ni pendant l'utilisation), chargées seulement dans l'espace élève.
import '@fontsource/great-vibes/latin-400.css';
import '@fontsource/great-vibes/latin-ext-400.css';
import '@fontsource/playfair-display/latin-700-italic.css';
import '@fontsource/playfair-display/latin-ext-700-italic.css';
import '@fontsource/dancing-script/latin-700.css';
import '@fontsource/dancing-script/latin-ext-700.css';

// les familles sont exposées par des variables CSS posées sur la mise en page de l'élève
export const nameFonts = 'name-fonts';
