// supabase/functions/_shared/finance/marchand/travaux/bareme.ts
// MARCHAND-BILAN-1 : déplacé depuis src/spaces/investisseur/services/travauxPricing.config.ts.
//
// BILAN-INDICES-2 — BARÈME RÉNOVATION UNIQUE de Mimmoza (simulateur de travaux, bilan marchand ET couts-renovation-v1).
//   Valeur : T3 2026, montants HT, fourni-posé. BILAN-INDICES-3 (décision d'Albé du 08/12/2026) : actualisé sur l'IPEA
//   Insee « Résidentiel » (idbank 011779962, trimestriel) vers la dernière valeur publiée — voir IPEA_RESIDENTIEL.
//   Recalage poste par poste pour que les totaux (gamme standard, complexité 1, aléas compris, appartement 40–80 m²,
//   options du « profil de référence » de chaque niveau, PROFILS_NIVEAU ci-dessous) tombent dans les fourchettes €
//   HT/m² VALIDÉES PAR ALBÉ LE 08/12/2026 (FOURCHETTES_NIVEAU_HT_M2). Les prix unitaires restent une ESTIMATION
//   Mimmoza ; seuls les totaux par niveau sont confrontés à des références.
//   Références (rapport BILAN-INDICES-1 « RAPPORT-BAREMES-RENOVATION.md », lues en décembre 2026) :
//     - La Maison Saint-Gobain, prix d'une rénovation d'appartement, MAJ 21/01/2026 (€ TTC/m², national) ;
//     - Observatoire ARTEP (courtier, devis 2018-2026), via Batiweb 07/09/2026 et Mon Immeuble 03/09/2026
//       (médiane rénovation complète d'appartement en Île-de-France 908 € TTC/m²) ;
//     - Home Select (Paris, MAJ 02/09/2026) et prix-travaux-m2.com (Paris, MAJ 24/10/2026, € HT) ;
//     - Quelle Énergie / Effy, Hello Watt (MAJ 22/12/2025), Obat, Habitatpresto (fourchettes nationales) ;
//     - pour mémoire : DREAL/CERC Grand Est (rénovation énergétique, 06/2026), SDES/Anah (07/2026), Insee IPEA (11/2026).
//   Aucune de ces sources ne publie de prix unitaire de poste : les postes ne sont PAS sourcés un par un.
import type { LotPricing, Price3, RegionTravaux, RenovationLevel, TravauxOptionsSimple } from "./types.ts";

/** Date de valeur du barème (BILAN-INDICES-2). */
export const BAREME_TRAVAUX_DATE_VALEUR = "2026-T3";
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v5";

/**
 * BILAN-INDICES-3 — IPEA Insee : indice des prix de l'entretien-amélioration des bâtiments, RÉSIDENTIEL (logement),
 * CPF 43 hors 43.1, base 100 en 2021. Série BDM idbank 011779962, TRIMESTRIELLE (il n'existe pas de série mensuelle :
 * l'actualisation se fait au trimestre). Valeurs lues le 08/12/2026 par l'API SDMX de l'Insee
 * (https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/011779962, LAST_UPDATE 2026-11-26).
 * statut : « definitif » (OBS_STATUS A) ou « provisoire » (OBS_STATUS P, révisable par l'Insee).
 * Aucune valeur n'est estimée : un trimestre absent de la table n'est pas actualisé.
 */
export const IPEA_RESIDENTIEL = {
  idbank: "011779962",
  libelle: "Indice des prix de l'entretien-amélioration des bâtiments - Résidentiel - IPEA (CPF 43 hors 43.1) - Base 2021",
  frequence: "trimestrielle",
  url: "https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/011779962",
  luLe: "2026-12-08",
  miseAJourInsee: "2026-11-26",
  valeurs: {
    "2024-T1": { valeur: 117.1, statut: "definitif" },
    "2024-T2": { valeur: 117.2, statut: "definitif" },
    "2024-T3": { valeur: 117.3, statut: "definitif" },
    "2024-T4": { valeur: 117.4, statut: "definitif" },
    "2025-T1": { valeur: 117.9, statut: "definitif" },
    "2025-T2": { valeur: 118.5, statut: "definitif" },
    "2025-T3": { valeur: 118.5, statut: "definitif" },
    "2025-T4": { valeur: 118.8, statut: "definitif" },
    "2026-T1": { valeur: 119.9, statut: "provisoire" },
    "2026-T2": { valeur: 121.1, statut: "provisoire" },
    "2026-T3": { valeur: 121.4, statut: "provisoire" },
  } as Readonly<Record<string, { readonly valeur: number; readonly statut: "definitif" | "provisoire" }>>,
} as const;

/** Dernier trimestre IPEA publié et lu (08/12/2026). */
export const DERNIER_TRIMESTRE_IPEA = "2026-T3";

export interface ActualisationIpea {
  readonly de: string; readonly vers: string; readonly indiceDe: number; readonly indiceVers: number;
  readonly coef: number; readonly mention: string;
}

/**
 * Coefficient d'actualisation du barème (valeur BAREME_TRAVAUX_DATE_VALEUR) vers un trimestre IPEA (défaut : le
 * dernier publié). Trimestre inconnu → coefficient 1 et mention explicite (aucune valeur inventée).
 */
export function actualisationIpea(vers: string = DERNIER_TRIMESTRE_IPEA): ActualisationIpea {
  const de = BAREME_TRAVAUX_DATE_VALEUR;
  const a = IPEA_RESIDENTIEL.valeurs[de], b = IPEA_RESIDENTIEL.valeurs[vers];
  const src = `Insee, IPEA résidentiel, idbank ${IPEA_RESIDENTIEL.idbank} (API SDMX, lu le 08/12/2026)`;
  if (!a || !b) return { de, vers, indiceDe: a?.valeur ?? NaN, indiceVers: b?.valeur ?? NaN, coef: 1, mention: `IPEA ${vers} non publié ou non lu : barème non actualisé (valeur ${de}). ${src}` };
  const coef = Math.round((b.valeur / a.valeur) * 10000) / 10000;
  const prov = b.statut === "provisoire" ? ", provisoire" : "";
  const v = (x: number) => String(x).replace(".", ",");
  return {
    de, vers, indiceDe: a.valeur, indiceVers: b.valeur, coef,
    mention: vers === de
      ? `barème en valeur ${de} = dernier IPEA publié (${v(b.valeur)}${prov}) : actualisation × 1. ${src}`
      : `barème actualisé de ${de} (IPEA ${v(a.valeur)}) à ${vers} (IPEA ${v(b.valeur)}${prov}) : × ${v(coef)}. ${src}`,
  };
}

/**
 * BILAN-INDICES-3 (décision d'Albé du 08/12/2026) — forfait « pack cuisine » NEUVE COMPLÈTE selon la surface du
 * logement, gamme standard, € HT : moins de 45 m² → 7 500 ; de 45 à 80 m² → 8 500 ; au-delà de 80 m² → 9 500 (prix
 * du catalogue, inchangé). Éco et premium suivent dans le même rapport que le standard (règle de BILAN-INDICES-2,
 * arrondi à 5 € ; acceptés par Albé le 08/12/2026). Surface inconnue (0) → prix du catalogue.
 */
export const FORFAITS_CUISINE_SURFACE: ReadonlyArray<{ readonly jusquA: number; readonly prix: Readonly<Price3> }> = [
  { jusquA: 45, prix: { eco: 3555, standard: 7500, premium: 14210 } },   // surface < 45 m²
  { jusquA: 80, prix: { eco: 4025, standard: 8500, premium: 16105 } },   // 45 ≤ surface ≤ 80 m²
];
export function prixPackCuisine(surfaceM2: number): Price3 {
  const base = prixPoste("cuisine_pack")!;
  if (!(surfaceM2 > 0)) return base;
  if (surfaceM2 < 45) return FORFAITS_CUISINE_SURFACE[0].prix;
  if (surfaceM2 <= 80) return FORFAITS_CUISINE_SURFACE[1].prix;
  return base;
}

/**
 * Fourchettes € HT/m² habitable par niveau et par zone, VALIDÉES PAR ALBÉ LE 08/12/2026 (valeur T3 2026, appartement
 * 40–80 m², gamme standard, aléas compris). Cibles du recalage ; servent aussi de fourchette du forfait global de
 * couts-renovation-v1.
 */
export const FOURCHETTES_NIVEAU_HT_M2: Readonly<Record<RenovationLevel, Readonly<Record<RegionTravaux, readonly [number, number]>>>> = {
  refresh:  { province: [150, 350],   idf: [200, 400],   paris: [250, 600] },
  standard: { province: [400, 750],   idf: [500, 900],   paris: [600, 1100] },
  full:     { province: [700, 1200],  idf: [800, 1400],  paris: [1000, 1800] },
  heavy:    { province: [1200, 2000], idf: [1400, 2300], paris: [1800, 3200] },
};

/** Libellés métier des niveaux (heavy = lourde, la plus chère ; full = complète sans structure). */
/**
 * BILAN-INDICES-4 — fourchette « rénovation complète » des PETITS LOGEMENTS, VALIDÉE PAR ALBÉ LE 08/12/2026 : les
 * petits logements coûtent plus cher au m² (forfaits cuisine / salle de bains répartis sur peu de m²).
 * Plafonds relevés à 1 300 (province) / 1 550 (Île-de-France) / 2 000 (Paris) € HT/m² ; planchers inchangés
 * (700 / 800 / 1 000). Les autres niveaux, et la complète à partir de 50 m², gardent FOURCHETTES_NIVEAU_HT_M2.
 * BILAN-INDICES-5 — borne « < 50 m² » validée par Albé le 08/12/2026 (au lieu de « < 45 m² ») : entre 45 et 47 m², le
 * forfait cuisine 8 500 € faisait dépasser le plafond « 45 m² et plus ». Le palier cuisine (prixPackCuisine) ne change
 * PAS : 7 500 € sous 45 m², 8 500 € de 45 à 80 m², 9 500 € au-delà.
 */
export const SEUIL_PETIT_LOGEMENT_M2 = 50;
export const FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2: Readonly<Record<RegionTravaux, readonly [number, number]>> = {
  province: [700, 1300], idf: [800, 1550], paris: [1000, 2000],
};

/** Fourchette validée applicable à un niveau, une zone et une surface (borne « < 50 m² » pour la complète, BILAN-INDICES-5). */
export function fourchetteNiveau(niveau: RenovationLevel, region: RegionTravaux, surfaceM2?: number): readonly [number, number] {
  if (niveau === "full" && typeof surfaceM2 === "number" && surfaceM2 > 0 && surfaceM2 < SEUIL_PETIT_LOGEMENT_M2) {
    return FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2[region];
  }
  return FOURCHETTES_NIVEAU_HT_M2[niveau][region];
}

export const LIBELLES_NIVEAU: Readonly<Record<RenovationLevel, string>> = {
  refresh: "rafraîchissement", standard: "rénovation partielle", full: "rénovation complète", heavy: "rénovation lourde / restructuration",
};

/**
 * Coefficients régionaux — À CONFIRMER (non sourcés, validés par Albé le 08/12/2026). Déduits de l'écart entre les
 * fourchettes Paris / Île-de-France / province ci-dessus ; province = 1.
 */
export const COEFFICIENTS_REGIONAUX_TRAVAUX: Readonly<Record<RegionTravaux, number>> = { province: 1, idf: 1.18, paris: 1.5 };
export const MENTION_COEFFICIENT_REGIONAL = "coefficient régional à confirmer (non sourcé, validé par Albé le 08/12/2026)";
/** BILAN-INDICES-3 : sortie quand le code commune est absent ou invalide. */
export const MENTION_ZONE_INCONNUE = "zone inconnue : tarif province";

/** Code commune INSEE exploitable (5 chiffres, ou 2A/2B + 3 chiffres) ? */
export function codeCommuneValide(codeCommune: string | null | undefined): boolean {
  return /^(\d{5}|2[AB]\d{3})$/.test(String(codeCommune ?? "").trim().toUpperCase());
}

/** Libellé de zone pour les sorties : « zone inconnue : tarif province » sans code commune exploitable. */
export function mentionZoneTravaux(codeCommune: string | null | undefined): string {
  if (!codeCommuneValide(codeCommune)) return MENTION_ZONE_INCONNUE;
  const { region, coef } = coefficientRegionalTravaux(codeCommune);
  const nom = region === "paris" ? "Paris" : region === "idf" ? "Île-de-France" : "province";
  return `zone ${nom} (code commune ${String(codeCommune).trim().toUpperCase()}, × ${String(coef).replace(".", ",")})`;
}

/** Zone depuis le code commune INSEE (5 caractères) : 75 → Paris ; 77, 78, 91–95 → Île-de-France ; sinon province. */
export function regionDepuisCodeCommune(codeCommune: string | null | undefined): RegionTravaux {
  const c = String(codeCommune ?? "").trim().toUpperCase();
  if (!/^(\d{5}|2[AB]\d{3})$/.test(c)) return "province";
  const dep = c.slice(0, 2);
  if (dep === "75") return "paris";
  if (["77", "78", "91", "92", "93", "94", "95"].includes(dep)) return "idf";
  return "province";
}

export function coefficientRegionalTravaux(codeCommune: string | null | undefined): { region: RegionTravaux; coef: number } {
  const region = regionDepuisCodeCommune(codeCommune);
  return { region, coef: COEFFICIENTS_REGIONAUX_TRAVAUX[region] };
}

const AUCUNE: TravauxOptionsSimple = {
  cuisineRefaire: "none", sdbRefaire: "none", electricite: "none", plomberie: "none", menuiseries: "none",
  isolationThermique: "none", isolationPhonique: "none", demolition: "none", gravats: "none", humiditeTraitement: "none", moe: "none",
};
/**
 * Profil de référence (options du mode simple) de chaque niveau : base du recalage et du forfait global de
 * couts-renovation-v1. Partielle = cuisine OU salle de bains + électricité partielle ; complète = tous corps d'état
 * intérieurs sans structure ; lourde = complète + cloisons (ajoutées par le niveau), menuiseries, isolation.
 * BILAN-INDICES-4 (décision d'Albé du 08/12/2026) : la complète comprend une cuisine neuve COMPLÈTE (forfait selon la
 * surface, prixPackCuisine) ; sous 50 m², sa fourchette est celle des petits logements
 * (FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2, borne « < 50 m² » validée par Albé le 08/12/2026, BILAN-INDICES-5).
 */
export const PROFILS_NIVEAU: Readonly<Record<RenovationLevel, TravauxOptionsSimple>> = {
  refresh: AUCUNE,
  standard: { ...AUCUNE, sdbRefaire: "full", electricite: "partial", plomberie: "partial", demolition: "partial", gravats: "partial" },
  full: { ...AUCUNE, cuisineRefaire: "full", sdbRefaire: "full", electricite: "full", plomberie: "full", menuiseries: "partial", demolition: "full", gravats: "full" },
  heavy: { ...AUCUNE, cuisineRefaire: "full", sdbRefaire: "full", electricite: "full", plomberie: "full", menuiseries: "full", isolationThermique: "full", isolationPhonique: "partial", demolition: "full", gravats: "full" },
};

/** Prix d'un poste par gamme (lecture du barème). */
export function prixPoste(code: string): Price3 | null {
  for (const lot of TRAVAUX_PRICING_V1.lots) for (const it of lot.items) if (it.code === code) return it.prices;
  return null;
}

export const TRAVAUX_PRICING_V1: { version: 1; lots: LotPricing[] } = {
  version: 1,
  lots: [
    {
      code: "prelim",
      label: "Préliminaires & finitions de chantier",
      items: [
        {
          code: "prelim_protection",
          label: "Protection chantier (sols, parties communes)",
          unit: "forfait",
          prices: { eco: 300, standard: 450, premium: 700 },
          tags: ["risque"],
          riskFlags: ["copro_validation"],
        },
        {
          code: "prelim_nettoyage",
          label: "Nettoyage fin de chantier",
          unit: "forfait",
          prices: { eco: 250, standard: 400, premium: 650 },
        },
      ],
    },

    {
      code: "demolition",
      label: "Dépose / Casse / Curage",
      items: [
        {
          code: "demol_depose_sols",
          label: "Dépose revêtements de sol (dépose + manutention)",
          unit: "m2",
          prices: { eco: 10, standard: 15, premium: 22 },
          tags: ["demolition"],
        },
        {
          code: "demol_depose_faience_sanitaires",
          label: "Dépose faïence + sanitaires (SDB/WC)",
          unit: "forfait",
          prices: { eco: 600, standard: 900, premium: 1400 },
          tags: ["demolition"],
        },
        {
          code: "demol_depose_cuisine",
          label: "Dépose cuisine (meubles + électroménager si présent)",
          unit: "forfait",
          prices: { eco: 350, standard: 600, premium: 900 },
          tags: ["demolition"],
        },
        {
          code: "demol_depose_cloisons",
          label: "Dépose cloisons non porteuses",
          unit: "m2",
          prices: { eco: 25, standard: 35, premium: 50 },
          tags: ["demolition", "risque"],
          riskFlags: ["porteur_risque", "copro_validation"],
        },
        {
          code: "demol_curage_complet",
          label: "Curage complet (appartement mis à nu)",
          unit: "m2",
          prices: { eco: 30, standard: 40, premium: 60 },
          tags: ["demolition", "risque"],
          riskFlags: ["amiante_suspect", "copro_validation"],
        },
      ],
    },

    {
      code: "gravats",
      label: "Évacuation gravats & logistique",
      items: [
        {
          code: "gravats_evacuation",
          label: "Évacuation gravats (mise en sacs + manutention)",
          unit: "m2",
          prices: { eco: 11, standard: 18, premium: 25 },
          tags: ["gravats", "risque"],
          riskFlags: ["copro_validation"],
        },
        {
          code: "gravats_benne",
          label: "Benne / évacuation externe (si nécessaire)",
          unit: "forfait",
          prices: { eco: 445, standard: 650, premium: 895 },
          tags: ["gravats"],
          riskFlags: ["copro_validation"],
        },
      ],
    },

    {
      code: "maconnerie",
      label: "Maçonnerie légère / supports / Placo",
      items: [
        {
          code: "macon_ragreage",
          label: "Ragréage sol (préparation support)",
          unit: "m2",
          prices: { eco: 14, standard: 20, premium: 30 },
          tags: ["sol"],
        },
        {
          code: "macon_reprises_supports",
          label: "Reprises supports (rebouchage, enduits localisés)",
          unit: "m2",
          prices: { eco: 8, standard: 12, premium: 18 },
          tags: ["mur"],
        },
        {
          code: "macon_cloisons_placo",
          label: "Création cloisons placo (hors peinture)",
          unit: "m2",
          prices: { eco: 55, standard: 80, premium: 120 },
          tags: ["mur"],
        },
        {
          code: "macon_doublage",
          label: "Doublage (hors isolation spécifique)",
          unit: "m2",
          prices: { eco: 30, standard: 45, premium: 70 },
          tags: ["mur"],
        },
      ],
    },

    {
      code: "isolation_thermique",
      label: "Isolation thermique",
      items: [
        {
          code: "isol_th_murs",
          label: "Isolation thermique murs (doublage isolant)",
          unit: "m2",
          prices: { eco: 55, standard: 80, premium: 120 },
          tags: ["thermique"],
        },
        {
          code: "isol_th_plafond",
          label: "Isolation thermique plafond",
          unit: "m2",
          prices: { eco: 45, standard: 70, premium: 110 },
          tags: ["thermique"],
        },
        {
          code: "isol_th_combles",
          label: "Isolation des combles (soufflage ou rouleaux)",
          unit: "m2",
          prices: { eco: 25, standard: 42, premium: 60 },
          tags: ["thermique"],
        },
        {
          code: "isol_th_sol_sous_couche",
          label: "Sous-couche isolante sol (thermique)",
          unit: "m2",
          prices: { eco: 12, standard: 18, premium: 28 },
          tags: ["thermique", "sol"],
        },
      ],
    },

    {
      code: "isolation_phonique",
      label: "Isolation phonique",
      items: [
        {
          code: "isol_ph_murs_mitoyens",
          label: "Doublage acoustique (murs mitoyens)",
          unit: "m2",
          prices: { eco: 70, standard: 110, premium: 160 },
          tags: ["phonique"],
        },
        {
          code: "isol_ph_plafond",
          label: "Plafond acoustique",
          unit: "m2",
          prices: { eco: 60, standard: 95, premium: 140 },
          tags: ["phonique"],
        },
        {
          code: "isol_ph_sous_couche",
          label: "Sous-couche acoustique sol",
          unit: "m2",
          prices: { eco: 18, standard: 28, premium: 45 },
          tags: ["phonique", "sol"],
        },
        {
          code: "isol_ph_portes_isophoniques",
          label: "Portes isophoniques (surcoût)",
          unit: "u",
          prices: { eco: 250, standard: 420, premium: 680 },
          tags: ["phonique", "menuiserie"],
        },
      ],
    },

    {
      code: "plomberie",
      label: "Plomberie",
      items: [
        {
          code: "plomb_reseau_partiel",
          label: "Plomberie (partielle) – reprises / adaptations",
          unit: "forfait",
          prices: { eco: 900, standard: 1400, premium: 2200 },
          tags: ["plomberie"],
        },
        {
          code: "plomb_reseau_complet",
          label: "Plomberie (réseau complet) – logement",
          unit: "m2",
          prices: { eco: 30, standard: 50, premium: 75 },
          tags: ["plomberie", "risque"],
          riskFlags: ["plomberie_colonne"],
        },
        {
          code: "plomb_deplacement_points_eau",
          label: "Déplacement point d’eau (arrivée + évacuation)",
          unit: "u",
          prices: { eco: 225, standard: 340, premium: 535 },
          tags: ["plomberie", "risque"],
          riskFlags: ["plomberie_colonne"],
        },
        {
          code: "plomb_chauffe_eau",
          label: "Chauffe-eau / ballon ECS (fourniture + pose)",
          unit: "u",
          prices: { eco: 650, standard: 900, premium: 1400 },
          tags: ["plomberie"],
        },
      ],
    },

    {
      code: "electricite",
      label: "Électricité",
      items: [
        {
          code: "elec_mise_aux_normes_partielle",
          label: "Électricité (partielle) – mise aux normes / ajouts",
          unit: "m2",
          prices: { eco: 20, standard: 35, premium: 50 },
          tags: ["electricite", "risque"],
          riskFlags: ["electricite_normes"],
        },
        {
          code: "elec_reseau_complet",
          label: "Électricité (réseau complet) – logement",
          unit: "m2",
          prices: { eco: 50, standard: 75, premium: 110 },
          tags: ["electricite", "risque"],
          riskFlags: ["electricite_normes"],
        },
        {
          code: "elec_tableau",
          label: "Tableau électrique (fourniture + pose)",
          unit: "u",
          prices: { eco: 580, standard: 850, premium: 1340 },
          tags: ["electricite"],
        },
        {
          code: "elec_spots",
          label: "Spots encastrés (fourniture + pose)",
          unit: "u",
          prices: { eco: 45, standard: 70, premium: 120 },
          tags: ["electricite"],
        },
        {
          code: "elec_rj45",
          label: "Prise RJ45 (fourniture + pose)",
          unit: "u",
          prices: { eco: 60, standard: 95, premium: 150 },
          tags: ["electricite"],
        },
      ],
    },

    {
      code: "ventilation_chauffage",
      label: "Ventilation / Chauffage",
      items: [
        {
          code: "vent_vmc",
          label: "VMC (simple flux / hygro B selon gamme)",
          unit: "u",
          prices: { eco: 530, standard: 900, premium: 1475 },
          tags: ["ventilation"],
        },
        {
          code: "chauff_radiateurs",
          label: "Radiateur (fourniture + pose)",
          unit: "u",
          prices: { eco: 220, standard: 380, premium: 650 },
          tags: ["chauffage"],
        },
        {
          code: "chauff_generateur",
          label: "Générateur de chauffage (PAC ou chaudière) + émetteurs",
          unit: "forfait",
          prices: { eco: 10000, standard: 15000, premium: 20000 },
          tags: ["chauffage"],
        },
        {
          code: "chauff_seche_serviette",
          label: "Sèche-serviette (fourniture + pose)",
          unit: "u",
          prices: { eco: 190, standard: 300, premium: 470 },
          tags: ["chauffage"],
        },
      ],
    },

    {
      code: "menuiseries",
      label: "Menuiseries",
      items: [
        {
          code: "menuis_portes_int",
          label: "Portes intérieures (bloc-porte + pose)",
          unit: "u",
          prices: { eco: 180, standard: 320, premium: 650 },
          tags: ["menuiserie"],
        },
        {
          code: "menuis_fenetres",
          label: "Fenêtre (fourniture + pose) – moyenne",
          unit: "u",
          prices: { eco: 450, standard: 750, premium: 1200 },
          tags: ["menuiserie"],
        },
        {
          code: "menuis_placards",
          label: "Placards / rangements (linéaire)",
          unit: "ml",
          prices: { eco: 220, standard: 420, premium: 850 },
          tags: ["menuiserie"],
        },
      ],
    },

    {
      code: "sols",
      label: "Revêtements de sols",
      items: [
        {
          code: "sol_parquet",
          label: "Parquet (fourniture + pose)",
          unit: "m2",
          prices: { eco: 45, standard: 75, premium: 130 },
          tags: ["sol"],
          variants: [
            { code: "stratifie", label: "Stratifié", prices: { eco: 35, standard: 55, premium: 85 } },
            { code: "contrecollé", label: "Contrecollé", prices: { eco: 55, standard: 85, premium: 140 } },
            { code: "massif", label: "Massif", prices: { eco: 85, standard: 135, premium: 220 } },
          ],
        },
        {
          code: "sol_stratifie",
          label: "Sol stratifié ou souple posé sur l’existant (fourniture + pose)",
          unit: "m2",
          prices: { eco: 35, standard: 55, premium: 85 },
          tags: ["sol"],
        },
        {
          code: "sol_carrelage",
          label: "Carrelage (fourniture + pose)",
          unit: "m2",
          prices: { eco: 55, standard: 85, premium: 150 },
          tags: ["sol"],
        },
        {
          code: "sol_plinthes",
          label: "Plinthes (fourniture + pose)",
          unit: "ml",
          prices: { eco: 6, standard: 9, premium: 16 },
          tags: ["sol"],
        },
      ],
    },

    {
      code: "murs_peinture",
      label: "Murs / Peinture / Faïence",
      items: [
        {
          code: "mur_peinture_simple",
          label: "Peinture (prépa simple + 2 couches)",
          unit: "m2",
          prices: { eco: 22, standard: 32, premium: 46 },
          tags: ["mur"],
        },
        {
          code: "mur_ratissage_complet",
          label: "Ratissage complet + peinture (qualité premium)",
          unit: "m2",
          prices: { eco: 35, standard: 48, premium: 68 },
          tags: ["mur"],
        },
        {
          code: "mur_faience",
          label: "Faïence (fourniture + pose)",
          unit: "m2",
          prices: { eco: 55, standard: 85, premium: 150 },
          tags: ["mur", "sdb"],
        },
      ],
    },

    {
      code: "cuisine",
      label: "Cuisine",
      items: [
        {
          code: "cuisine_pack",
          label: "Pack cuisine (meubles + plan + évier) — hors électroménager",
          unit: "forfait",
          prices: { eco: 4500, standard: 9500, premium: 18000 },
          tags: ["cuisine"],
        },
        {
          code: "cuisine_pose",
          label: "Pose cuisine (main d’œuvre)",
          unit: "forfait",
          prices: { eco: 615, standard: 1000, premium: 1690 },
          tags: ["cuisine"],
        },
      ],
    },

    {
      code: "sdb",
      label: "Salle de bain",
      items: [
        {
          code: "sdb_pack",
          label: "Pack SDB complet (douche/baignoire, meuble, robinetterie, pose)",
          unit: "forfait",
          prices: { eco: 4950, standard: 8000, premium: 14095 },
          tags: ["sdb"],
        },
        {
          code: "sdb_wc_complet",
          label: "WC complet (dépose, cuvette, réseaux, finitions)",
          unit: "forfait",
          prices: { eco: 1500, standard: 2500, premium: 3500 },
          tags: ["sdb"],
        },
        {
          code: "sdb_spec_etancheite",
          label: "Étanchéité SPEC (zones humides)",
          unit: "forfait",
          prices: { eco: 285, standard: 450, premium: 735 },
          tags: ["sdb"],
        },
      ],
    },

    {
      code: "divers",
      label: "Divers / risques",
      items: [
        {
          code: "divers_humidite",
          label: "Traitement humidité / moisissures (forfait)",
          unit: "forfait",
          prices: { eco: 450, standard: 900, premium: 1800 },
          tags: ["risque"],
        },
        {
          code: "divers_petites_reparations",
          label: "Petites réparations / aléas (forfait)",
          unit: "forfait",
          prices: { eco: 300, standard: 600, premium: 1200 },
          tags: ["risque"],
        },
      ],
    },

    {
      code: "exterieur",
      label: "Extérieurs, toiture et équipements de maison",
      items: [
        { code: "ext_cuve_fioul", label: "Neutralisation / dépose de cuve à fioul", unit: "forfait", prices: { eco: 1000, standard: 1750, premium: 2500 }, tags: ["risque"] },
        { code: "ext_assainissement", label: "Assainissement individuel", unit: "forfait", prices: { eco: 8000, standard: 11500, premium: 15000 } },
        { code: "ext_toiture", label: "Réfection de couverture (m² de toiture)", unit: "m2", prices: { eco: 120, standard: 185, premium: 250 } },
        { code: "ext_ravalement", label: "Ravalement de façade (m² de façade)", unit: "m2", prices: { eco: 50, standard: 80, premium: 110 } },
        { code: "ext_piscine", label: "Piscine (remise en état / rénovation)", unit: "forfait", prices: { eco: 8000, standard: 16500, premium: 25000 } },
        { code: "ext_amenagements", label: "Aménagements extérieurs (VRD, clôture, abords)", unit: "forfait", prices: { eco: 5000, standard: 17500, premium: 30000 } },
      ],
    },

    {
      code: "honoraires",
      label: "Honoraires (option)",
      items: [
        {
          code: "honoraires_moe_pct",
          label: "Maîtrise d’œuvre (MOE) — % du total travaux",
          unit: "pct",
          prices: { eco: 0.07, standard: 0.09, premium: 0.12 }, // 7% / 9% / 12%
          tags: ["moe"],
        },
      ],
    },
  ],
};