// src/lib/billing/mission.ts
// =============================================================================
// Devis de la mission à la carte, côté front (lot MC-0, 01/12/2026) — module PUR.
// -----------------------------------------------------------------------------
// Le calcul vit dans supabase/functions/_shared/billing/mission.ts, importé ici par l'alias @shared : le
// configurateur du chat et l'orchestrateur (copilot-chat) appliquent EXACTEMENT la même règle. Le devis affiché
// n'est qu'un aperçu : le serveur le recalcule et la RPC mission_carte_enregistrer_devis le revérifie contre la
// table billing_catalogue avant toute réservation.
// =============================================================================

import {
  JETON_VALEUR_EUR,
  MENTION_PROFESSIONNEL,
  MODULES_MISSION,
  PACKS_MISSION,
  eurDepuisJetons,
  type CodeModule,
  type ModuleMission,
  type PackMission,
} from "@shared/billing/catalogue.ts";
import {
  REGLE_REMBOURSEMENT,
  calculerDevisMission,
  decisionModule,
  reglerMission,
  type ChoixModule,
  type DevisMission,
  type EtatProjetModule,
  type LigneDevis,
  type OptionsDevis,
} from "@shared/billing/mission.ts";

export {
  JETON_VALEUR_EUR,
  MENTION_PROFESSIONNEL,
  MODULES_MISSION,
  PACKS_MISSION,
  REGLE_REMBOURSEMENT,
  calculerDevisMission,
  decisionModule,
  eurDepuisJetons,
  reglerMission,
};
export type { ChoixModule, CodeModule, DevisMission, EtatProjetModule, LigneDevis, ModuleMission, OptionsDevis, PackMission };

/** Modules cochables aujourd'hui (offre « disponible »), dans l'ordre du catalogue. */
export function modulesCochables(): ModuleMission[] {
  return MODULES_MISSION.filter((m) => m.statutOffre === "disponible");
}

/** Sélection d'un pack : ses modules, avec leurs quantités. */
export function selectionDuPack(code: string): ChoixModule[] {
  const pack = PACKS_MISSION.find((p) => p.code === code);
  return pack ? pack.modules.map((l) => ({ code: l.code, quantite: l.quantite })) : [];
}

/** Aperçu de devis pour l'interface : même calcul que le serveur, horodaté maintenant. */
export function apercuDevis(selection: readonly ChoixModule[], options: Omit<OptionsDevis, "maintenant"> = {}): DevisMission {
  return calculerDevisMission(selection, { ...options, maintenant: Date.now() });
}

/** « 1 190 jetons (119 € HT) » */
export function libelleMontant(jetons: number): string {
  const eur = eurDepuisJetons(jetons);
  const euros = eur.toLocaleString("fr-FR", {
    minimumFractionDigits: Number.isInteger(eur) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${jetons.toLocaleString("fr-FR")} jetons (${euros} € HT)`;
}
