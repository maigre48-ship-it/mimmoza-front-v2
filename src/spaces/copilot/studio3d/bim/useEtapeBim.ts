// src/spaces/copilot/studio3d/bim/useEtapeBim.ts — BIM-04 / BIM-10 : statut des étapes « BIM & coût des travaux »
// (à faire / fait / à refaire quand le modèle a changé depuis le chiffrage) et « Plans d'architecte » (Espace 3D et chat).
import { useEffect, useState } from 'react';
import { useChiffrageModele } from '../../../../lib/bim/useChiffrageModele';
import { projetIdChat } from '../projetChat';
import type { EtapeBim } from './bimChat';
import { CLE_METRE_DERNIER, empreinteModeleCourante, etapeBimParcours, etapePlans } from './parcoursBim';
import { useLivrablesBim } from './useLivrablesBim';

const stockage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

/** Empreinte du modèle courant publiée par le Studio (relue quand un autre onglet écrit le métré). */
export function useEmpreinteModele(architectureId: string | null): string | null {
  const [v, setV] = useState(() => ({ cle: architectureId, valeur: empreinteModeleCourante(stockage(), architectureId) }));
  // Modèle changé : relecture pendant le rendu (pas d'effet en cascade).
  if (v.cle !== architectureId) setV({ cle: architectureId, valeur: empreinteModeleCourante(stockage(), architectureId) });
  useEffect(() => {
    const f = (e: StorageEvent) => { if (!e.key || e.key === CLE_METRE_DERNIER) setV({ cle: architectureId, valeur: empreinteModeleCourante(stockage(), architectureId) }); };
    window.addEventListener('storage', f);
    return () => window.removeEventListener('storage', f);
  }, [architectureId]);
  return v.valeur;
}

export function useEtapeBim(conversationId: string | null, statutVolume: string | null): EtapeBim {
  const projetId = conversationId ? projetIdChat(conversationId) : null;
  const { cout, enveloppe } = useChiffrageModele(null, projetId);
  const courante = useEmpreinteModele(enveloppe?.architectureId ?? projetId);
  return etapeBimParcours(cout, statutVolume, enveloppe?.chiffrage.empreinteModele ?? null, courante);
}

export function useEtapePlans(conversationId: string | null, statutVolume: string | null): EtapeBim {
  const { liste } = useLivrablesBim(conversationId);
  return etapePlans(liste, statutVolume);
}
