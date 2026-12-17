// src/spaces/banque/depuisProjetChat.ts
// =============================================================================
// BANQUE-ESPACE-1 (17/12/2026) — passerelle « Dossier banque du chat (M17) → espace Banque ».
//
// Le chat rassemble les données d'un projet (donneesProjetDepuisConversation : parcelle, bilan du
// moteur unique, synthèse financière). Ce module les recopie dans un dossier de l'espace Banque
// (store localStorage), sous les noms de champs que lit déjà adapters/manualOperationAdapter.ts
// (`origination.coutTotal`, `chiffreAffaires`, `montantDemande`, `apportPersonnel`…) : l'analyse,
// le score et le comité de /banque partent ainsi des MÊMES montants que le dossier de financement.
//
// Aucun calcul : seulement des recopies (le crédit sollicité = encours maximal du crédit du moteur
// quand la trésorerie est transmise, sinon absent). Module PUR (testé par node --test).
// =============================================================================
import type { DonneesProjet } from "../copilot/rendu/export/donneesProjet";
import type { BanqueDossier } from "./shared/types/banque.types";

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Identifiant stable d'un dossier venu du chat (même projet → même dossier, pas de doublon). */
export function idDossierDepuisChat(cleProjet: string): string {
  const propre = cleProjet.trim().replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return `CHAT-${propre || "projet"}`;
}

/** Vrai si le projet porte de quoi ouvrir un dossier (un bilan ou une synthèse financière). */
export function projetTransmissibleBanque(d: DonneesProjet): boolean {
  return !!(d.bilan || d.syntheseFinanciere);
}

/**
 * Dossier Banque construit depuis les données du projet du chat.
 * `maintenant` : horodatage ISO (injecté pour des tests déterministes).
 */
export function dossierEspaceBanqueDepuisProjet(
  d: DonneesProjet,
  opts: { cleProjet: string; maintenant: string },
): BanqueDossier {
  const b = d.bilan;
  const programme = b?.programme ?? d.programme ?? null;
  const origination: Record<string, unknown> = { profileBanque: "promoteur", typeProjet: "promotion" };
  const poser = (cle: string, v: unknown) => {
    if (fini(v) || (typeof v === "string" && v.trim())) origination[cle] = v;
  };

  poser("nomProjet", d.titre ?? b?.titre ?? undefined);
  poser("commune", d.parcelle?.commune ?? undefined);
  poser("communeInsee", d.parcelle?.insee ?? undefined);
  poser("parcelleCadastrale", d.parcelle?.idu ?? undefined);
  poser("surfaceTerrain", d.parcelle?.surfaceM2 ?? undefined);
  poser("surfaceM2", programme?.shab_m2);
  poser("nombreLots", programme?.logements);

  if (b) {
    poser("coutTotal", b.coutTotal ?? undefined);
    poser("chiffreAffaires", b.caHt ?? undefined);
    poser("valeurRevente", b.caHt ?? undefined);
    poser("apportPersonnel", b.fondsPropres ?? undefined);
    poser("montantDemande", b.tresorerieOutil?.credit_max_encours_eur);
    poser("margeSurCaPct", b.margePct ?? undefined);
    poser("resultatEur", b.resultat ?? undefined);
  }

  const titre = d.titre ?? b?.titre ?? "Projet MimmozIA";
  return {
    id: idDossierDepuisChat(opts.cleProjet),
    nom: titre,
    label: titre,
    sponsor: "",
    montant: fini(origination.montantDemande) ? (origination.montantDemande as number) : 0,
    projectType: "promotion",
    statut: "BROUILLON",
    origine: "chat",
    origineBilan: b ? { etat: b.etat, source: b.source, calculeLe: b.calculeLe } : null,
    dates: { creation: opts.maintenant, derniereMaj: opts.maintenant },
    origination,
  };
}

/**
 * Réouverture d'un dossier déjà transmis : les montants du chat l'emportent (source unique),
 * les champs saisis dans l'espace Banque que le chat ne porte pas sont gardés, ainsi que
 * le statut et la date de création du dossier.
 */
export function fusionnerDossierDepuisChat(existant: BanqueDossier | null, neuf: BanqueDossier): BanqueDossier {
  if (!existant) return neuf;
  return {
    ...neuf,
    statut: existant.statut ?? neuf.statut,
    sponsor: existant.sponsor || neuf.sponsor,
    dates: { ...neuf.dates, creation: existant.dates?.creation ?? neuf.dates?.creation },
    origination: { ...(existant.origination ?? {}), ...(neuf.origination ?? {}) },
  };
}
