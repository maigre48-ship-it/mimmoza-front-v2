// src/lib/espacesEnPreparation.ts
//
// Espaces et pages masqués tant qu'ils ne sont pas prêts (audit du
// 21/10/2026, P1 n°10). Le code est CONSERVÉ : passer une valeur à true
// rétablit la route et l'entrée de navigation correspondantes.
//
//   particulier      — 8 pages vides (projet, favoris, quartier…)
//   assurance        — 7 pages vides
//   banque           — BANQUE-ESPACE-1 : de retour dans le build (src/spaces/banque),
//                      ouvert seulement si VITE_ESPACE_BANQUE=actif (éteint par défaut)
//   promoteurExports — /promoteur/exports, page sans contenu
//   apiDashboard     — /api/developer, alimenté par des données fictives
//                      (src/features/api/member/apiMemberMock.ts)

import { ESPACE_BANQUE_ACTIF } from "../spaces/banque/interrupteurs";

export const ESPACES_VISIBLES = {
  particulier: false,
  assurance: false,
  banque: ESPACE_BANQUE_ACTIF,
  promoteurExports: false,
  apiDashboard: false,
} as const;
