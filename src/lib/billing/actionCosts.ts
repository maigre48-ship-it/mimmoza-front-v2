// src/lib/billing/actionCosts.ts
// Source de verite FRONT des couts en jetons par action IA.
// Sert a : afficher les prix + piloter spendCredits cote client.
//
// ATTENTION SYNCHRO : le Copilot debite cote serveur via CREDIT_COST
// dans supabase/functions/copilot-chat/index.ts. Si tu changes
// copilot_quick ou copilot_advanced ici, change AUSSI CREDIT_COST la-bas.
// Les deux doivent toujours correspondre, sinon affichage != debit reel.
//
// Valeur d'un jeton : 0,10 € HT partout (src/lib/billing/grille.ts →
// JETON_VALEUR_EUR, identique a JETON_VALUE_EUR de pricingPolicy.ts et du
// copilot-chat). Les couts ci-dessous sont en JETONS, jamais en euros.

import { ACTES_JETONS } from "../../../supabase/functions/_shared/billing/catalogue.ts";

// MC-0 (01/12/2026) : ces valeurs sont désormais dans le catalogue unique (ACTES_JETONS, table billing_catalogue,
// genre acte_jetons) ; la liste ci-dessous en garde la documentation et un test vérifie l'égalité
// (src/lib/billing/grilleCatalogue.test.ts).
type ActionCostsDocumentes = {
  copilot_quick:      5,
  copilot_advanced:   15,
  analyse_rapide:     10,
  facade_low:         10,
  facade_medium:      20,
  facade_high:        40,
  scan_opportunites:  5,    // lecture portal_snapshots + scoring (data deja en base)
  refresh_veille:     30,   // ingestion Stream Estate (~0,50 â‚¬ reel, marge ~x2)
  rendu_ia:           15,   // rendu IA avant/apres (aligne facade ; cout API a confirmer au branchement)

  // Tarifs debites cote SERVEUR (supabase/functions/_shared/billing/featureBilling.ts).
  // Ils figurent ici pour que l'interface puisse les AFFICHER : sans cela,
  // l'utilisateur etait debite sans avoir jamais vu le prix.
  // ⚠️ Doivent rester identiques a TARIFS dans featureBilling.ts.
  // LOT F5 (17/11/2026) : rehab_analyse_plan (3) et rehab_transcription (5) RETIRES — la lecture de plan se fait
  // dans le Studio (calcul local, gratuit) ; les deux fonctions serveur repondent 410 sans debiter.
  export_rapport_ia:  10,   // Anthropic sonnet, jusqu'a 8 600 tokens (~0,25 € reel)
};

/** Coûts en jetons des actions IA : catalogue unique ; le type ci-dessus refuse à la compilation tout écart. */
// TARIFS-ADMIN (11/12/2026) : les prix sont modifiables depuis l'administration ; le type garde la liste des CODES.
export const ACTION_COSTS: Readonly<Record<keyof ActionCostsDocumentes, number>> = ACTES_JETONS;

export type ActionCostKey = keyof typeof ACTION_COSTS;

/** Cout en jetons d'une facade selon la qualite choisie. */
export function facadeCost(quality: "low" | "medium" | "high"): number {
  return ACTION_COSTS[`facade_${quality}` as ActionCostKey];
}

/** Cout total d'un scan Opportunites, avec ou sans rafraichissement Stream Estate. */
export function opportunityScanCost(withIngest: boolean): number {
  return ACTION_COSTS.scan_opportunites + (withIngest ? ACTION_COSTS.refresh_veille : 0);
}