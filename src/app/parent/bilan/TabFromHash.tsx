'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Anciennes ancres (#confidentialite, #test…) : ouvrent l'onglet correspondant du Bilan
const MAP: Record<string, string> = { confidentialite: 'confidentialite', test: 'tests', questionnaire: 'tests', positionnement: 'tests', 'bilan-ia-plus': 'ia', 'bilan-ia': 'ia', chiffres: 'chiffres', matieres: 'matieres', competences: 'competences', revisions: 'temps' };
export function TabFromHash() {
  const router = useRouter();
  useEffect(() => {
    const id = MAP[decodeURIComponent(location.hash.slice(1))];
    if (!id) return;
    const q = new URLSearchParams(location.search);
    if (q.get('onglet') === id) return;
    q.set('onglet', id);
    router.replace(`/parent/bilan?${q}`);
  }, [router]);
  return null;
}
