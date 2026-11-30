import { Great_Vibes, Playfair_Display, Dancing_Script } from 'next/font/google';

// Polices du prénom de l'élève (RM-AFF-015) : téléchargées à la construction et servies par l'application
// (aucune requête vers Google pendant l'utilisation), chargées seulement dans l'espace élève.
const calli = Great_Vibes({ weight: '400', subsets: ['latin', 'latin-ext'], variable: '--font-name-calligraphie', display: 'swap' });
const elegant = Playfair_Display({ weight: '700', style: 'italic', subsets: ['latin', 'latin-ext'], variable: '--font-name-elegant', display: 'swap' });
const manuscrit = Dancing_Script({ weight: '700', subsets: ['latin', 'latin-ext'], variable: '--font-name-manuscrit', display: 'swap' });

export const nameFonts = `${calli.variable} ${elegant.variable} ${manuscrit.variable}`;
