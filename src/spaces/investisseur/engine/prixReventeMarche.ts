// src/spaces/investisseur/engine/prixReventeMarche.ts
// =============================================================================
// D-MB3 (décision d'Albé du 07/12/2026) — prix de revente par défaut =
// prix au m² du MARCHÉ (DVF) × surface du bien, dans la tranche de surface de
// l'échantillon DVF (même règle que FIABILITE-CORR-1 : un prix au m² ne vaut que
// pour la tranche de surface de ses ventes). Si le prix de marché manque, ou si
// la surface du bien sort de la tranche : « non disponible », jamais une valeur
// inventée (ni le prix d'achat, ni un pourcentage des travaux).
// Module pur.
// =============================================================================

export interface PrixReventeMarche {
  /** Prix de revente total, ou null (non disponible). */
  prixEur: number | null;
  prixM2: number | null;
  surfaceM2: number | null;
  tranche: { min: number; max: number } | null;
  nbTransactions: number | null;
  /** Texte à afficher (source et tranche, ou motif d'indisponibilité). */
  libelle: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const nb = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const premier = (o: Obj, cles: string[]): number | null => {
  for (const k of cles) { const v = nb(o[k]); if (v !== null) return v; }
  return null;
};
const eur = (v: number) => `${Math.round(v).toLocaleString("fr-FR")} €`;

/** Bloc DVF d'une étude de marché (tolérant aux formes rencontrées : core.dvf, dvf, dvfData). */
export function dvfDepuisEtude(etude: unknown): Obj | null {
  const e = obj(etude);
  for (const c of [obj(e.core).dvf, e.dvf, e.dvfData, obj(e.core).dvfData]) {
    const o = obj(c);
    if (Object.keys(o).length) return o;
  }
  return null;
}

/** Prix de revente de marché du bien, ou « non disponible ». */
export function prixReventeMarche(surfaceBienM2: unknown, dvf: unknown): PrixReventeMarche {
  const surface = nb(surfaceBienM2);
  const d = obj(dvf);
  const prixM2 = premier(d, ["prix_m2_median", "prixM2Median", "medianPriceM2", "median_price_m2", "mediane"]);
  const ventes = Array.isArray(d.transactions) ? d.transactions : Array.isArray(d.items) ? d.items : Array.isArray(d.list) ? d.list : [];
  const surfaces = ventes
    .map((t) => premier(obj(t), ["surface_reelle_bati", "surfaceReelleBati", "surface", "surface_bati", "surfaceM2", "surface_m2"]))
    .filter((x): x is number => x !== null && x > 0);
  let min = premier(d, ["surfaceMin", "surface_min"]);
  let max = premier(d, ["surfaceMax", "surface_max"]);
  if ((min === null || max === null) && surfaces.length) { min = Math.min(...surfaces); max = Math.max(...surfaces); }
  const tranche = min !== null && max !== null ? { min, max } : null;
  const n = premier(d, ["nb_transactions", "nbTransactions", "transactions_count", "count"]) ?? (surfaces.length || null);
  const base = { prixM2, surfaceM2: surface, tranche, nbTransactions: n };
  if (surface === null || surface <= 0) return { ...base, prixEur: null, libelle: "Prix de revente non disponible : surface du bien inconnue." };
  if (prixM2 === null || prixM2 <= 0) return { ...base, prixEur: null, libelle: "Prix de revente non disponible : prix de marché DVF manquant (lancer l'étude de marché ou saisir le prix)." };
  if (!tranche) return { ...base, prixEur: null, libelle: "Prix de revente non disponible : tranche de surface de l'échantillon DVF inconnue." };
  if (surface < tranche.min || surface > tranche.max) {
    return { ...base, prixEur: null, libelle: `Prix de revente non disponible : ${Math.round(surface)} m² hors de la tranche de surface des ventes DVF (${Math.round(tranche.min)} à ${Math.round(tranche.max)} m²).` };
  }
  const prix = Math.round(prixM2 * surface);
  return {
    ...base,
    prixEur: prix,
    libelle: `Prix de marché DVF ${eur(prixM2)}/m² (médiane des ventes de ${Math.round(tranche.min)} à ${Math.round(tranche.max)} m²${n ? `, ${n} ventes` : ""}) × ${Math.round(surface)} m² = ${eur(prix)} — hypothèse : bien vendu rénové au prix du marché.`,
  };
}
