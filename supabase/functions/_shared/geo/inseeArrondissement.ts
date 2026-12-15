// supabase/functions/_shared/geo/inseeArrondissement.ts
// =============================================================================
// PARCOURS-INTEGRATION-1 (2 d) — code INSEE d'ARRONDISSEMENT pour Paris, Lyon et Marseille dans le chat ordinaire.
// -----------------------------------------------------------------------------
// API Carto rend le code de la VILLE (75056, 69123, 13055) ; l'IDU de la parcelle commence par le code de
// l'ARRONDISSEMENT (75105…, 69383…, 13208…), celui dont DVF (geo-dvf) et la plupart des sources ont besoin.
// INTERRUPTEUR : COPILOT_INSEE_ARRONDISSEMENT=actif (ÉTEINT par défaut : code rendu tel quel, comportement d'avant).
// Même règle que la mission (`inseeDeLaParcelle`, parcelle-cadastrale.ts) : le préfixe n'est retenu que s'il est un
// arrondissement de CETTE ville ; sinon le code reçu est rendu tel quel. Rien n'est deviné.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { inseeDeLaParcelle } from '../mission-carte/parcelle-cadastrale.ts';

export const INTERRUPTEUR_INSEE_ARRONDISSEMENT = 'COPILOT_INSEE_ARRONDISSEMENT';

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

/** Code INSEE à rendre pour une parcelle (arrondissement si l'interrupteur est allumé). Pure à `lire` près. */
export function codeInseeParcelle(code: string | null, idu: string | null, lire: (k: string) => string | undefined = lireEnv): string | null {
  if (valeurInterrupteur(lire, INTERRUPTEUR_INSEE_ARRONDISSEMENT) !== 'actif') return code;
  return inseeDeLaParcelle(code, idu);
}
