import { redirect } from 'next/navigation';

// Une seule porte pour les cours (maquette validée le 06/12/2026, RM-AFF-020) : l'espace Contenu s'ouvre sur Cours.
export default function ContenuHome() { redirect('/contenu/tunnel'); }
