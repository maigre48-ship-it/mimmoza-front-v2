// src/spaces/copilot/agent/conception/ouvertureAtelier.ts
// MISSION-UX-1 (D-FPA-2) — réponse du panneau de l'agent à l'événement « Ouvrir l'Atelier 3D » du configurateur
// (rendu/ouvrirAtelier.ts). Une conception déjà chargée dans l'Atelier → l'Atelier est remontré (bouton « Enregistrer
// cette version » dans son bilan vivant) ; sinon → panneau de l'agent, onglet « Conception » (choix de la conception à
// ouvrir), comme la consigne écrite « panneau Missions, onglet Conception ». Pur.
export type GesteAtelier = 'montrer_atelier' | 'onglet_conception';

export const gesteOuvertureAtelier = (etat: { demandeAtelier: unknown }): GesteAtelier =>
  (etat.demandeAtelier ? 'montrer_atelier' : 'onglet_conception');
