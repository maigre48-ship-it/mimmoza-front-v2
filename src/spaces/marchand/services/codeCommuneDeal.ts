// src/spaces/marchand/services/codeCommuneDeal.ts — BILAN-INDICES-4
// Code commune INSEE ENREGISTRÉ dans chaque deal (décision d'Albé du 08/12/2026). Stockage : deux champs facultatifs
// du deal dans le snapshot localStorage existant (`codeCommune`, `codeCommuneAdresse`) — les deals ne sont pas en base,
// donc AUCUNE migration. Invariant : un code n'est gardé que s'il a été obtenu pour l'adresse ACTUELLE du deal
// (`codeCommuneAdresse` = adresse géocodée) ; changer l'adresse l'invalide et relance le géocodage (Base Adresse
// Nationale, citycode, comme le Deal Center). Module PUR (aucun store importé : testable sous node --test).
import { adresseGeocodable, codeCommuneDepuisAdresse, codeCommuneStocke } from "../../investisseur/services/codeCommuneBien";

export interface ChampsAdresseDeal {
  id?: string; address?: string; zipCode?: string; city?: string;
  codeCommune?: string; codeCommuneAdresse?: string;
}

/** Adresse géocodable du deal (« adresse, CP ville »), sinon undefined. */
export function adresseDuDeal(d: ChampsAdresseDeal | null | undefined): string | undefined {
  return d ? adresseGeocodable(d) : undefined;
}

/** Code commune du deal s'il correspond à son adresse actuelle, sinon undefined. */
export function codeCommuneAJour(d: ChampsAdresseDeal | null | undefined): string | undefined {
  if (!d) return undefined;
  const code = codeCommuneStocke({ codeCommune: d.codeCommune });
  const adresse = adresseDuDeal(d);
  return code && adresse && d.codeCommuneAdresse === adresse ? code : undefined;
}

/** Champs de code commune à conserver dans le deal (vides si le code ne correspond plus à l'adresse). */
export function champsCodeCommune(d: ChampsAdresseDeal): { codeCommune?: string; codeCommuneAdresse?: string } {
  const code = codeCommuneAJour(d);
  return code ? { codeCommune: code, codeCommuneAdresse: d.codeCommuneAdresse } : {};
}

const enCours = new Set<string>();

/**
 * Assure le code commune d'un deal : déjà à jour → rien ; sinon géocodage BAN de son adresse puis `enregistrer`.
 * Un seul géocodage en vol par deal et par adresse. Retourne le code (ou undefined : pas d'adresse, échec réseau).
 */
export async function assurerCodeCommuneDeal(
  deal: ChampsAdresseDeal,
  enregistrer: (dealId: string, champs: { codeCommune: string; codeCommuneAdresse: string }) => void,
  f: typeof fetch = fetch,
): Promise<string | undefined> {
  const aJour = codeCommuneAJour(deal);
  if (aJour) return aJour;
  const adresse = adresseDuDeal(deal);
  if (!deal.id || !adresse) return undefined;
  const cle = `${deal.id}|${adresse}`;
  if (enCours.has(cle)) return undefined;
  enCours.add(cle);
  try {
    const code = await codeCommuneDepuisAdresse(adresse, f);
    if (code) enregistrer(deal.id, { codeCommune: code, codeCommuneAdresse: adresse });
    return code;
  } finally {
    enCours.delete(cle);
  }
}

/** Reprise des deals existants : géocode, l'un après l'autre, ceux dont l'adresse le permet (au plus `max`). */
export async function reprendreCodesCommuneDeals(
  deals: readonly ChampsAdresseDeal[],
  enregistrer: (dealId: string, champs: { codeCommune: string; codeCommuneAdresse: string }) => void,
  f: typeof fetch = fetch,
  max = 20,
): Promise<number> {
  let n = 0;
  for (const d of deals.filter((x) => !codeCommuneAJour(x) && adresseDuDeal(x)).slice(0, max)) {
    if (await assurerCodeCommuneDeal(d, enregistrer, f)) n++;
  }
  return n;
}
