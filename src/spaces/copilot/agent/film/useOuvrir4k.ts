// src/spaces/copilot/agent/film/useOuvrir4k.ts
// FILM-L5-1 — lien « Télécharger en 4K » signé AU CLIC (`urlSigneeRendu`, 1 h, nom de téléchargement film-4k.mp4) :
// l'onglet est ouvert pendant le clic (pas de blocage des fenêtres), puis dirigé vers l'URL signée. Partagé par le rapport
// de mission et la carte de suivi du chat (CarteSuiviRendu).
import { useCallback, useState } from 'react';
import { urlSigneeRendu } from '@/lib/studio/travaux';

export function useOuvrir4k(chemin: string | null): { etat4k: 'pret' | 'signature' | 'erreur'; ouvrir4k: () => void } {
  const [etat4k, setEtat] = useState<'pret' | 'signature' | 'erreur'>('pret');
  const ouvrir4k = useCallback(() => {
    if (!chemin || etat4k === 'signature') return;
    const onglet = window.open('', '_blank');
    setEtat('signature');
    urlSigneeRendu(chemin, 3600, 'film-4k.mp4').then((u) => {
      if (onglet) { onglet.opener = null; onglet.location.href = u; } else window.location.assign(u);
      setEtat('pret');
    }).catch(() => { onglet?.close(); setEtat('erreur'); });
  }, [chemin, etat4k]);
  return { etat4k, ouvrir4k };
}
