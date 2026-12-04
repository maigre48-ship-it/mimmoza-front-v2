// src/spaces/copilot/studio3d/LigneVersionPlans.tsx — SITE-CHAINE-1 (03/12/2026)
// « Version des plans : pd1-… » là où le site montre le dossier de plans (écran Plans d'architecte) ou lance un rendu
// (feuille Film / Visite 360° / Image) ; au lancement, ce que deviendra la vérification (mêmes textes que le Studio).
import { etatVersionAvantLancement, ligneVersionPlans } from '../../../lib/studio/chaineRendus/optionsChaine';
import type { TypeTravail } from '../../../lib/studio/travauxLogique';
import { useVersionPlans } from './useVersionPlans';

export function LigneVersionPlans({ conversationId, type = null, className }: { conversationId: string | null; type?: TypeTravail | null; className?: string }) {
  const v = useVersionPlans(conversationId);
  if (!type) {
    if (!v.dossierProduit) return null;
    const ligne = ligneVersionPlans(v.version);
    return <p className={className} role="note">{ligne ? `${ligne}.` : 'Le dernier dossier de plans ne porte pas de version du projet dessiné.'}</p>;
  }
  const e = etatVersionAvantLancement(type, v.version);
  return <p className={className} role="note">{e.ligne ? `${e.ligne}. ` : ''}{e.message}</p>;
}
