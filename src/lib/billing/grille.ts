// src/lib/billing/grille.ts
// =============================================================================
// GRILLE TARIFAIRE MIMMOZA — SOURCE DE VÉRITÉ UNIQUE (audit du 21/10/2026)
// =============================================================================
//
// Tout écran qui affiche un prix, un quota ou un nombre de jetons inclus lit
// CE fichier : /tarifs (page publique), /abonnement, le menu d'abonnement de
// MimmozIA, l'administration (/admin/tarifs), le catalogue de facturation
// (catalog.ts). Changer un prix = changer une ligne ici.
//
// Les codes de plan (basique / avance / pro) sont CONSERVÉS : ce sont
// ceux que comprennent le serveur (copilot-chat → normalizePlan) et
// syncPlanFromServer. Seuls les libellés commerciaux changent.
//
// 23/10/2026 : la formule « Équipe » (code proplus) est RETIRÉE de l'offre.
// Le code proplus reste accepté (comptes anciens, données admin) comme un
// alias de Pro : mêmes droits, mêmes quotas, libellé « Pro » (normaliserPlan).
//
// Tous les montants sont HORS TAXES, en euros.
//
// ⚠️ Paiement en ligne NON branché (société en cours de création) : aucun
// bouton ne doit accorder une formule payante côté navigateur. Voir
// PAIEMENT_EN_LIGNE_DISPONIBLE et CONTACT_ACCES.
// =============================================================================

import { normaliserPlan, type ModuleSpace, type PlanId } from "./planAccess.ts";
import { API_ESSAI, API_FORMULES_PAYANTES } from "../api/catalogueApi.ts";
// MC-0 (01/12/2026) : packs de jetons, prix à l'acte et mission à la carte viennent du CATALOGUE UNIQUE partagé
// avec les fonctions serveur (table sœur billing_catalogue). Chemin relatif et non alias @shared : ce fichier est
// importé par les tests Node (npm test), qui ne résolvent pas les alias de Vite.
import {
  ACTES_EUROS,
  JETON_VALEUR_EUR as JETON_VALEUR_CATALOGUE,
  MODULES_MISSION,
  PACKS_JETONS as PACKS_JETONS_CATALOGUE,
  PACKS_MISSION,
  VERSION_GRILLE,
  abonnement,
  parametre,
  sommeModulesPackHT,
  type PackJetons as PackJetonsCatalogue,
} from "../../../supabase/functions/_shared/billing/catalogue.ts";

// TARIFS-ADMIN (11/12/2026) : prix, jetons inclus et libellés des formules, abonnements Studio et remises viennent du
// catalogue unique (modifiables depuis Administration › Tarifs). Les textes des cartes en sont déduits.
const nfr = (n: number) => n.toLocaleString("fr-FR");
const jetonsInclus = (code: string) => abonnement(code).jetonsMensuels ?? 0;

/** Valeur d'un jeton, partout dans l'application. 1 jeton = 0,10 € HT (catalogue unique). */
export const JETON_VALEUR_EUR = JETON_VALEUR_CATALOGUE;

/** Version de la grille affichée (catalogue unique, table billing_catalogue_versions). */
export const VERSION_GRILLE_TARIFS = VERSION_GRILLE;

/** Prix HT d'un acte du catalogue unique (lève une erreur si le code n'existe pas : grille désynchronisée). */
function prixActe(code: string): number {
  const acte = ACTES_EUROS.find((a) => a.code === code);
  if (!acte) throw new Error(`Acte absent du catalogue : ${code}`);
  return acte.prixHT;
}

/** Libellé d'un acte du catalogue unique (modifiable depuis l'administration). */
function libelleActe(code: string): string {
  return ACTES_EUROS.find((a) => a.code === code)?.libelle ?? code;
}

/**
 * Paiement en ligne (Stripe). Désactivé par défaut : les formules payantes s'ouvrent sur demande (e-mail).
 * STRIPE-SERVICE-1 (11/12/2026) : s'active au build par VITE_PAIEMENT_EN_LIGNE=1, une fois stripe-create-checkout et
 * stripe-webhook déployés, la migration 20261211200000 appliquée et les prix synchronisés (Administration › Tarifs).
 * Hors Vite (tests Node) : toujours false.
 */
export const PAIEMENT_EN_LIGNE_DISPONIBLE: boolean =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PAIEMENT_EN_LIGNE === "1";

/** Adresse de contact déjà utilisée dans les pages légales (CGU, CGV, mentions). */
export const CONTACT_ACCES = "contact@mimmoza.fr";

export const MESSAGE_PAIEMENT_INDISPONIBLE =
  "Paiement en ligne bientôt disponible — demandez l'ouverture de votre accès";

/** Lien mailto prérempli pour demander l'ouverture d'une formule. */
export function mailtoDemandeAcces(formule: string, periodicite?: "mensuel" | "annuel"): string {
  const sujet = `Ouverture de mon accès Mimmoza — formule ${formule}`;
  const corps =
    `Bonjour,\n\nJe souhaite ouvrir un accès à la formule ${formule}` +
    (periodicite ? ` (facturation ${periodicite})` : "") +
    `.\n\nAdresse e-mail de mon compte Mimmoza : \nSociété / activité : \n\nMerci.`;
  return `mailto:${CONTACT_ACCES}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
}

// ── Formules ─────────────────────────────────────────────────────────────────

export type ModulesInclus = "aucun" | "un_au_choix" | "tous";

export interface Formule {
  /** Code technique conservé (base, serveur, localStorage). */
  id: PlanId;
  /** Libellé commercial. */
  nom: string;
  accroche: string;
  /** Prix mensuel HT, sans engagement. 0 = gratuit. */
  prixMensuelHT: number;
  /** Prix mensuel HT équivalent en engagement annuel (null si sans objet). */
  prixMensuelAnnuelHT: number | null;
  utilisateurs: number;
  modules: ModulesInclus;
  /** Jetons IA inclus chaque mois (0 si aucun). */
  jetonsMensuels: number;
  /** Analyses rapides incluses par mois (null = selon jetons / illimité raisonnable). */
  analysesRapidesMois: number | null;
  /** Messages Mimmo inclus par mois (null = débit en jetons). */
  messagesMimmoMois: number | null;
  exportsPdf: boolean;
  /** Points de la carte tarifaire, dans l'ordre d'affichage. */
  points: string[];
  miseEnAvant?: boolean;
}

export const FORMULES: readonly Formule[] = [
  {
    id: "basique",
    nom: abonnement("basique").libelle,
    accroche: "Pour essayer Mimmoza",
    prixMensuelHT: abonnement("basique").prixMensuelHT,
    prixMensuelAnnuelHT: abonnement("basique").prixMensuelAnnuelHT,
    utilisateurs: 1,
    modules: "aucun",
    jetonsMensuels: jetonsInclus("basique"),
    analysesRapidesMois: 3,
    messagesMimmoMois: 10,
    exportsPdf: true,
    points: [
      "3 analyses rapides par mois",
      "Mimmo : 10 messages par mois",
      "Export PDF des analyses",
    ],
  },
  {
    id: "avance",
    nom: abonnement("avance").libelle,
    accroche: "1 métier au choix",
    prixMensuelHT: abonnement("avance").prixMensuelHT,
    prixMensuelAnnuelHT: abonnement("avance").prixMensuelAnnuelHT,
    utilisateurs: 1,
    modules: "un_au_choix",
    jetonsMensuels: jetonsInclus("avance"),
    analysesRapidesMois: 100,
    messagesMimmoMois: null,
    exportsPdf: true,
    points: [
      "1 utilisateur",
      "1 module métier au choix",
      "100 analyses rapides par mois",
      `${nfr(jetonsInclus("avance"))} jetons par mois`,
      "Exports PDF",
    ],
  },
  {
    id: "pro",
    nom: abonnement("pro").libelle,
    accroche: "Les 3 métiers",
    prixMensuelHT: abonnement("pro").prixMensuelHT,
    prixMensuelAnnuelHT: abonnement("pro").prixMensuelAnnuelHT,
    utilisateurs: 1,
    modules: "tous",
    jetonsMensuels: jetonsInclus("pro"),
    analysesRapidesMois: 300,
    messagesMimmoMois: null,
    exportsPdf: true,
    miseEnAvant: true,
    points: [
      "Les 3 modules : Promotion, Marchand de biens, Réhabilitation",
      "Veille foncière",
      "Bilan promoteur",
      "300 analyses rapides par mois",
      `${nfr(jetonsInclus("pro"))} jetons par mois`,
      "Exports PDF",
    ],
  },
];

/** Formule d'un code de plan. Un code historique (proplus) renvoie la formule Pro. */
export function formule(id: PlanId): Formule {
  const vendue = normaliserPlan(id);
  return FORMULES.find((f) => f.id === vendue) ?? FORMULES[0];
}

/** Libellé commercial d'un code de plan. */
export const NOM_FORMULE: Record<PlanId, string> = {
  basique: abonnement("basique").libelle,
  avance: abonnement("avance").libelle,
  pro: abonnement("pro").libelle,
  proplus: abonnement("pro").libelle, // ancien code « Équipe », alias de Pro
};

/** Nombre de modules métier accordés par formule (cf. planAccess.allowedModules). */
export const MODULES_PAR_FORMULE: Record<PlanId, number> = {
  basique: 0,
  avance: 1,
  pro: 3,
  proplus: 3, // alias de Pro
};

/** Jetons inclus chaque mois, par code de plan (repris par le webhook). */
export const JETONS_INCLUS_PAR_FORMULE: Record<PlanId, number> = {
  basique: jetonsInclus("basique"),
  avance: jetonsInclus("avance"),
  pro: jetonsInclus("pro"),
  proplus: jetonsInclus("pro"), // alias de Pro
};

/** Quota d'analyses rapides GRATUITES par mois, pour tout compte (serveur : consume_free_quick_analysis). */
export const ANALYSES_RAPIDES_GRATUITES_MOIS = 3;

/**
 * Analyses rapides incluses chaque mois, par formule — PLAFONDS APPLIQUÉS PAR LE SERVEUR
 * (consume_free_quick_analysis, migration 20261021_plafonds_formules.sql). Au-delà : 10 jetons.
 */
export const ANALYSES_RAPIDES_INCLUSES_PAR_FORMULE: Record<PlanId, number> = {
  basique: 3,
  avance: 100,
  pro: 300,
  proplus: 300, // alias de Pro
};

/**
 * Messages Mimmo offerts chaque mois en Découverte — plafond appliqué par copilot-chat
 * (consume_copilot_free_message). Au-delà : les jetons du compte, s'il en a.
 */
export const MESSAGES_MIMMO_DECOUVERTE_MOIS = 10;

// ── Achats à l'unité ─────────────────────────────────────────────────────────

export interface ProduitUnitaire {
  code: string;
  libelle: string;
  prixHT: number;
  detail?: string;
}

export const RAPPORT_FAISABILITE_PARCELLE: ProduitUnitaire = {
  code: "rapport_faisabilite_parcelle",
  libelle: libelleActe("rapport_faisabilite_parcelle"),
  prixHT: prixActe("rapport_faisabilite_parcelle"),
  detail: "Pack express de la mission à la carte : parcelle, PLU, risques",
};

/**
 * Analyse « particulier » à l'unité, annoncée 4,90 € sur l'accueil.
 * NON VENDUE tant que le paiement n'est pas branché : le formulaire d'accueil
 * passe par le parcours gratuit (compte gratuit, 3 analyses par mois).
 * Conservée ici pour le jour où Stripe sera en place.
 */
export const ANALYSE_PARTICULIER_UNITE: ProduitUnitaire = {
  code: "analyse_particulier_unite",
  libelle: libelleActe("analyse_particulier_unite"),
  prixHT: prixActe("analyse_particulier_unite"),
};

export type PackJetons = PackJetonsCatalogue;

/**
 * Packs de jetons — grille unique MC-0 (200 / 1 000 / 2 500 / 5 000 jetons), identique à la table credit_packs
 * après la migration 20261201120000. Avant MC-0 : 100 / 500 / 2 000 ici, 20 à 1 000 crédits en base.
 */
export const PACKS_JETONS: readonly PackJetons[] = PACKS_JETONS_CATALOGUE;

// ── Mission à la carte (MC-0) ────────────────────────────────────────────────

/** Modules et packs de la mission à la carte, pour l'affichage des tarifs (le devis : src/lib/billing/mission.ts). */
export const MISSION_A_LA_CARTE = {
  modules: MODULES_MISSION,
  packs: PACKS_MISSION.map((p) => ({ ...p, sommeModulesHT: sommeModulesPackHT(p) })),
} as const;

/**
 * Formules API payantes, telles qu'affichées sur /tarifs et /admin/tarifs.
 * Source unique : src/lib/api/catalogueApi.ts (contrat docs/api/CONTRAT_API.md).
 * Ce ne sont PAS des packs à l'unité : abonnement mensuel, crédits renouvelés
 * chaque mois, recharge prépayée réservée aux abonnés.
 */
export interface PackApi {
  code: string;
  libelle: string;
  /** Crédits inclus chaque mois. */
  credits: number;
  /** Prix mensuel HT sans engagement. */
  prixHT: number;
  /** Prix mensuel HT en facturation annuelle. */
  prixAnnuelHT: number | null;
  /** Prix HT de 1 000 crédits de recharge prépayée. */
  rechargeParMilleHT: number | null;
}

export const PACKS_API: readonly PackApi[] = API_FORMULES_PAYANTES.map((f) => ({
  code: `api_${f.id}`,
  libelle: `API ${f.nom}`,
  credits: f.credits,
  prixHT: f.prixMensuelHT,
  prixAnnuelHT: f.prixMensuelAnnuelHT,
  rechargeParMilleHT: f.rechargeParMilleHT,
}));

/** Essai API gratuit (crédits uniques). */
export const ESSAI_API = { credits: API_ESSAI.credits, jours: API_ESSAI.dureeEssaiJours ?? 30 } as const;

// ── Studio 3D (application liée) ─────────────────────────────────────────────

// Grille issue de l'audit « MimmozIA Studio — Audit et grille tarifaire » du
// 21/10/2026. Chaque prix reste bénéficiaire même si le client consomme 100 %
// de ce qui est inclus (coût complet = GPU + streaming + IA + temps de contrôle
// valorisé 60 €/h, 3 % de frais de paiement retenus). Les remises (annuel −10 %,
// abonné Pro −15 %) NE SE CUMULENT PAS : cumulées, la marge au pire cas
// de l'offre Entreprise tomberait à 23 % ; seule, la plus forte la laisse ≥ 30 %.
//
// Le Studio est vendu en SERVICE ACCOMPAGNÉ (rendus réalisés et contrôlés par
// Mimmoza) tant que les comptes clients et le rendu cloud ne sont pas en place :
// aucune souscription en libre-service, demande par e-mail.

export interface OffreStudio {
  code: string;
  libelle: string;
  /** Prix HT ; pour un abonnement, prix mensuel. */
  prixHT: number;
  /** « à partir de » (offre sur mesure). */
  aPartirDe?: boolean;
  detail?: string;
  inclus?: readonly string[];
}

export const STUDIO_3D = {
  libelle: "MimmozIA Studio 3D",
  accroche: "Maquette 3D, images, film et visite virtuelle de vos programmes",
  prixMensuelDesHT: Math.min(abonnement("studio_essentiel").prixMensuelHT, abonnement("studio_pro").prixMensuelHT, abonnement("studio_entreprise").prixMensuelHT),
  /** Remise accordée aux abonnés de ces formules de la plateforme. */
  remisePct: parametre("studio_remise_abonnes_pct"),
  formulesRemisees: ["pro"] as PlanId[],
  /** Abonnements : engagement de 12 mois. */
  engagementMois: 12,
  /** Remise maximale en cas de paiement annuel d'avance (non cumulable avec remisePct). */
  remiseAnnuellePct: parametre("studio_remise_annuelle_pct"),
  remisesCumulables: false,
  abonnements: [
    {
      code: "studio_essentiel",
      libelle: abonnement("studio_essentiel").libelle,
      prixHT: abonnement("studio_essentiel").prixMensuelHT,
      inclus: ["2 projets actifs", "Mimmo : 500 messages par mois", "5 images 4K par mois"],
    },
    {
      code: "studio_pro",
      libelle: abonnement("studio_pro").libelle,
      prixHT: abonnement("studio_pro").prixMensuelHT,
      inclus: [
        "5 projets actifs",
        "Mimmo : 1 500 messages par mois",
        "15 images 4K par mois",
        "1 film 60 s par trimestre",
        "1 visite virtuelle active, 30 h par mois",
      ],
    },
    {
      code: "studio_entreprise",
      libelle: abonnement("studio_entreprise").libelle,
      prixHT: abonnement("studio_entreprise").prixMensuelHT,
      aPartirDe: true,
      inclus: [
        "12 projets actifs",
        "Mimmo : 4 000 messages par mois",
        "40 images 4K par mois",
        "1 film 60 s par mois",
        "2 visites virtuelles actives, 100 h par mois",
      ],
    },
  ] as readonly OffreStudio[],
  aLActe: [
    { code: "image_4k", libelle: libelleActe("image_4k"), prixHT: prixActe("image_4k"), detail: "1 vue extérieure ou intérieure" },
    { code: "pack_5_images", libelle: libelleActe("pack_5_images"), prixHT: prixActe("pack_5_images"), detail: "Extérieur et intérieur" },
    { code: "film_60s", libelle: libelleActe("film_60s"), prixHT: prixActe("film_60s"), detail: "Storyboard, musique libre de droits, 1 reprise" },
    { code: "visite_6_mois", libelle: libelleActe("visite_6_mois"), prixHT: prixActe("visite_6_mois"), detail: "100 h de visite incluses" },
    {
      code: "pack_lancement",
      libelle: libelleActe("pack_lancement"),
      prixHT: prixActe("pack_lancement"),
      detail: "5 images 4K + film 60 s + visite virtuelle 6 mois",
    },
  ] as readonly OffreStudio[],
  /** Au-delà des quotas (abonnés) ou de la visite (à l'acte). */
  depassements: [
    { code: "image_sup", libelle: libelleActe("image_sup"), prixHT: prixActe("image_sup") },
    { code: "film_sup", libelle: libelleActe("film_sup"), prixHT: prixActe("film_sup") },
    { code: "visite_sup", libelle: libelleActe("visite_sup"), prixHT: prixActe("visite_sup") },
    { code: "heure_visite_abonne", libelle: libelleActe("heure_visite_abonne"), prixHT: prixActe("heure_visite_abonne") },
    { code: "heure_visite", libelle: libelleActe("heure_visite"), prixHT: prixActe("heure_visite") },
  ] as readonly OffreStudio[],
  offrePilote: {
    libelle: "Offre pilote",
    remisePct: parametre("studio_offre_pilote_pct"),
    nbClients: 3,
    /** Pack lancement remisé (grille 2026-12-c : 2 049 € à −40 % → 1 229 €) ; suit le prix et la remise publiés. */
    prixHT: Math.round(prixActe("pack_lancement") * (1 - parametre("studio_offre_pilote_pct") / 100)),
  },
} as const;

/**
 * true si un abonné de cette formule a droit à la remise Studio 3D.
 * Un code historique (proplus, ex-« Équipe ») est traité comme Pro.
 */
export function beneficieRemiseStudio(plan: PlanId): boolean {
  return STUDIO_3D.formulesRemisees.includes(normaliserPlan(plan));
}

/** Lien mailto prérempli pour une demande Studio 3D (devis, pilote, démo). */
export function mailtoDemandeStudio(offre: string): string {
  const sujet = `MimmozIA Studio 3D — ${offre}`;
  const corps =
    `Bonjour,\n\nJe souhaite échanger sur l'offre « ${offre} » de MimmozIA Studio 3D.\n\n` +
    `Société : \nProgramme concerné (adresse, nombre de logements) : \nÉchéance souhaitée : \n\nMerci.`;
  return `mailto:${CONTACT_ACCES}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
}

// ── Modules métier ───────────────────────────────────────────────────────────

export const NOM_MODULE: Record<ModuleSpace, string> = {
  promoteur: "Promotion",
  marchand: "Marchand de biens",
  rehabilitation: "Réhabilitation",
};

// ── Formatage ────────────────────────────────────────────────────────────────

export function formatEurHT(montant: number, avecDecimales = false): string {
  const decimales = avecDecimales || !Number.isInteger(montant) ? 2 : 0;
  return (
    montant.toLocaleString("fr-FR", {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    }) + " € HT"
  );
}

/** Prix affiché d'une formule : « Gratuit » ou « 49 € HT/mois ». */
export function prixFormule(f: Formule, periodicite: "mensuel" | "annuel" = "mensuel"): string {
  if (f.prixMensuelHT === 0) return "Gratuit";
  const prix = periodicite === "annuel" && f.prixMensuelAnnuelHT != null ? f.prixMensuelAnnuelHT : f.prixMensuelHT;
  return `${formatEurHT(prix)}/mois`;
}
