// src/lib/maquette3d/convergence.ts
// =============================================================================
// CONVERGENCE-3D-1 (15/12/2026) — décision d'Albé : la MAQUETTE 3D de la visite (/maquette-3d, /visite/<id>?vue=maquette)
// devient le seul espace 3D visible ; le Studio (/studio/) reste le moteur de rendu caché (images, film, Unreal à partir
// du .glb « mimmozia.maquette-glb »).
//
// Interrupteur SITE : CONVERGENCE_3D_SITE_ACTIF. false (défaut) = comportement d'avant, à l'octet : aucun point d'entrée
// n'est rerouté. true = les boutons qui ouvraient le Studio pour CONCEVOIR ouvrent la maquette (voir CONVERGENCE-3D-1.md).
//
// Module PUR : lecture tolérante de la conception du chat (règles PLU, parcelle, programme) vers l'entrée de
// planPropose.ts (« Mimmoza dessine »). Aucune I/O, aucun import du chat (types structurels).
// =============================================================================

import type { EntreePlanPropose, PointMesure, ProgrammePlanPropose, ReglesPlanPropose, Typo } from "./planPropose.ts";
import type { BonRenduSite } from "../studio/bonsRenduMission.ts";

/** Interrupteur unique du reroutage côté site. false = rien ne change. */
export const CONVERGENCE_3D_SITE_ACTIF = true;

/** Événement : « ouvrir la maquette 3D du projet de la conversation » (écouté par MimmozIAPage quand l'interrupteur est allumé). */
export const EVENEMENT_OUVRIR_MAQUETTE_3D = "mimmoza:ouvrir-maquette-3d";
export interface DemandeOuvertureMaquette {
  /** « pro » : ouvrir directement le panneau « Images & film pro » (export .glb vers la machine de rendu). */
  readonly panneau?: "pro";
  /**
   * TOUT-EN-LIGNE-1 : proposition livrée par M07 de la mission à la carte (carte `maquette_3d` de la sortie de
   * mission_carte). Présente : la maquette est dessinée depuis CETTE entrée (parcelles, règles, programme de la mission) ;
   * absente : 3D préparée courante de la conversation, comme avant.
   */
  readonly proposition?: PropositionMission;
  /**
   * MISSION-IMAGES-1 : bons signés des rendus commandés dans la mission (M14 / M15), gardés pour la maquette ouverte et
   * présentés par « Images & film pro ». Absents : comportement d'avant.
   */
  readonly bons?: readonly BonRenduSite[];
  /** Réponse affichée sous le parcours (null : ouvert). */
  repondre: (message: string | null) => void;
  prise?: boolean;
}

/** Nom de fichier des propositions mémorisées sur l'appareil (la page /maquette-3d les présente comme telles). */
export const FICHIER_PROPOSITION = "proposition-mimmoza.json";

/** Adresse de la maquette d'un plan mémorisé sur l'appareil (planLocal). */
export function urlMaquettePlan(id: string, panneau?: "pro"): string {
  return `/maquette-3d/${encodeURIComponent(id)}${panneau ? `?panneau=${panneau}` : ""}`;
}

/** Règle telle que stockée (RegleConception du contrat, ou RegleLue de studio_preparations). */
export interface RegleBrute {
  readonly cle: string;
  readonly valeur: number | string | null;
  readonly statut?: string;
  readonly texte?: string | null;
  readonly mesure_retenue?: string;
  readonly regle_relative?: string | null;
  readonly toiture?: string;
  readonly valeurs_par_secteur?: ReadonlyArray<{ readonly egout?: number; readonly faitage?: number; readonly acrotere_terrasse?: number }>;
}

const nombre = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const m = /-?\d+(?:[.,]\d+)?/.exec(v);
    return m ? Number(m[0].replace(",", ".")) : null;
  }
  return null;
};

const sansAccents = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Point de mesure de la hauteur lu dans la règle (mesure retenue, texte cité) ; null si rien n'est dit. */
export function pointDeMesure(r: RegleBrute | undefined): PointMesure | null {
  if (!r) return null;
  const v = nombre(r.valeur);
  const textes = [r.mesure_retenue, r.texte, r.regle_relative].filter((t): t is string => typeof t === "string" && !!t.trim()).map(sansAccents);
  const mot = (t: string): PointMesure | null => (/egout/.test(t) ? "egout" : /faitage/.test(t) ? "faitage" : /acrotere/.test(t) ? "acrotere" : null);
  // 1. Une valeur citée avec son point (« 7 m à l'égout ») égale à la règle.
  for (const t of textes) {
    for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s*m(?:etres?)?\b[^.;\d]{0,40}?(egout|faitage|acrotere)/g)) {
      if (v !== null && Math.abs(Number(m[1].replace(",", ".")) - v) < 0.01) return m[2] as PointMesure;
    }
  }
  // 2. Mesures par secteur : la valeur retenue correspond à l'égout / au faîtage / à l'acrotère.
  for (const s of r.valeurs_par_secteur ?? []) {
    if (v === null) break;
    if (s.egout !== undefined && Math.abs(s.egout - v) < 0.01) return "egout";
    if (s.faitage !== undefined && Math.abs(s.faitage - v) < 0.01) return "faitage";
    if (s.acrotere_terrasse !== undefined && Math.abs(s.acrotere_terrasse - v) < 0.01) return "acrotere";
  }
  // 3. Le premier mot trouvé (mesure retenue d'abord).
  for (const t of textes) { const p = mot(t); if (p) return p; }
  return null;
}

/** Recul aux limites tiré d'une formule (« H/2 min 4 m », « L ≥ H/2, minimum 3 m ») ; null si illisible. */
export function reculDeFormule(formule: string | null | undefined, hauteur: number | null): number | null {
  if (!formule) return null;
  const t = sansAccents(formule);
  const min = /(?:min(?:imum)?|>=|≥|au moins)\s*(?:de\s*)?(\d+(?:[.,]\d+)?)/.exec(t);
  const minimum = min ? Number(min[1].replace(",", ".")) : null;
  const demi = /h\s*\/\s*2/.test(t) && hauteur !== null ? hauteur / 2 : null;
  if (minimum === null && demi === null) return null;
  return Math.max(minimum ?? 0, demi ?? 0);
}

function regle(regles: readonly RegleBrute[], cle: string): RegleBrute | undefined {
  return regles.find((r) => r.cle === cle && r.statut !== "manquant");
}

/** Règles du PLU (conception du chat) → règles de la proposition. */
export function reglesDepuisConception(regles: readonly RegleBrute[]): ReglesPlanPropose {
  const n = (cle: string): number | null => nombre(regle(regles, cle)?.valeur ?? null);
  const hauteur = n("hauteur_max_m");
  const reculLim = n("recul_limites_m") ?? reculDeFormule(String(regle(regles, "recul_limites_formule")?.valeur ?? ""), hauteur);
  return {
    hauteur_max_m: hauteur,
    point_mesure: pointDeMesure(regle(regles, "hauteur_max_m")),
    niveaux_max: n("niveaux_max"),
    emprise_sol_max_pct: n("emprise_sol_max_pct"),
    recul_voie_m: n("recul_voie_m"),
    recul_limites_m: reculLim,
    pleine_terre_min_pct: n("pleine_terre_min_pct"),
    mixite_sociale_pct: n("mixite_sociale_pct"),
  };
}

/** « R+1 » → 2 niveaux ; « RDC » → 1 ; null sinon. */
export function niveauxDeGabarit(g: string | null | undefined): number | null {
  if (!g) return null;
  const t = sansAccents(g).replace(/\s+/g, "");
  const m = /r\+(\d+)/.exec(t);
  if (m) return Number(m[1]) + 1;
  return /^(rdc|plain-?pied)/.test(t) ? 1 : null;
}

/** Nombre de LLS écrit dans un libellé (« 12 logements dont 7 LLS », « 7 logements sociaux ») ; null sinon. */
export function llsDuLibelle(t: string | null | undefined): number | null {
  if (!t) return null;
  const m = /(\d+)\s*(?:lls|logements?\s+(?:locatifs?\s+)?sociaux|logements?\s+sociaux|sociaux)\b/.exec(sansAccents(t));
  return m ? Number(m[1]) : null;
}

/** Programme de la conception (ProgrammeConception du contrat) → programme de la proposition. */
export function programmeDepuisConception(p: {
  readonly nb_logements?: number | null;
  readonly typologies?: Partial<Record<string, number>> | null;
  readonly gabarit?: string | null;
  readonly libelle?: string | null;
} | null | undefined): ProgrammePlanPropose {
  const typ: Partial<Record<Typo, number>> = {};
  for (const k of ["T1", "T2", "T3", "T4", "T5"] as const) {
    const v = nombre(p?.typologies?.[k]);
    if (v && v > 0) typ[k] = Math.round(v);
  }
  return {
    nb_logements: nombre(p?.nb_logements ?? null),
    typologies: Object.keys(typ).length ? typ : null,
    niveaux: niveauxDeGabarit(p?.gabarit),
    nb_lls: llsDuLibelle(p?.libelle) ?? llsDuLibelle(p?.gabarit),
  };
}

/** Conception du chat (agent_conceptions : parcelle, règles, programme) → entrée de « Mimmoza dessine ». */
export function entreeDepuisConception(c: {
  readonly parcelle: { readonly idu?: string; readonly geometrie: unknown } | null;
  readonly regles: readonly RegleBrute[];
  readonly programme: Parameters<typeof programmeDepuisConception>[0];
  readonly commune?: string | null;
  readonly idu?: string | null;
}): EntreePlanPropose {
  const idu = c.idu ?? c.parcelle?.idu ?? null;
  return {
    parcelle: c.parcelle?.geometrie ?? null,
    titre: `Proposition Mimmoza — ${[c.commune, idu ? `parcelle ${idu}` : null].filter(Boolean).join(", ") || "projet"}`,
    regles: reglesDepuisConception(c.regles),
    programme: programmeDepuisConception(c.programme),
  };
}

/** 3D préparée par Mimmo (studio_preparations relue : PreparationStockee) → entrée de « Mimmoza dessine ». */
export function entreeDepuisPreparation(p: {
  readonly idu: string;
  readonly commune: string | null;
  readonly geometrie: unknown;
  readonly regles: readonly RegleBrute[];
  readonly programme?: { readonly logements: number | null; readonly libelle: string | null; readonly composantes?: ReadonlyArray<{ readonly nombre: number; readonly public: string | null; readonly niveaux: number | null; readonly unite: string }> } | undefined;
  readonly gabaritNiveaux: number | null;
}): EntreePlanPropose {
  const comp = (p.programme?.composantes ?? []).filter((x) => x.unite === "logements");
  const social = comp.filter((x) => x.public === "social").reduce((s, x) => s + x.nombre, 0);
  const niveauxComp = comp.map((x) => x.niveaux).filter((x): x is number => typeof x === "number" && x >= 1);
  return {
    parcelle: p.geometrie,
    titre: `Proposition Mimmoza — ${[p.commune, `parcelle ${p.idu}`].filter(Boolean).join(", ")}`,
    regles: reglesDepuisConception(p.regles),
    programme: {
      nb_logements: p.programme?.logements ?? (comp.length ? comp.reduce((s, x) => s + x.nombre, 0) : null),
      typologies: null,
      niveaux: p.gabaritNiveaux ?? (niveauxComp.length ? Math.max(...niveauxComp) : null),
      nb_lls: llsDuLibelle(p.programme?.libelle) ?? (social || null),
    },
  };
}

// ── TOUT-EN-LIGNE-1 : maquette proposée par M07 de la mission à la carte ─────────────────────────────────────

/** Entrée de « Mimmoza dessine » livrée par M07 (serveur : copilot-chat/agent/mission-m07-maquette.ts, version m07-maquette/1). */
export interface PropositionMission {
  readonly version: "m07-maquette/1";
  readonly titre: string;
  readonly parcelles: readonly string[];
  readonly commune: string | null;
  readonly code_insee: string | null;
  /** Contours du cadastre (Feature Polygon / MultiPolygon, WGS84), un par parcelle. */
  readonly parcelles_geo: readonly unknown[];
  readonly regles: ReglesPlanPropose;
  readonly programme: ProgrammePlanPropose;
  readonly sources: readonly string[];
}

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nombreOuNul = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const POINTS: readonly PointMesure[] = ["egout", "faitage", "acrotere"];

/** MAQUETTE-PROGRAMME-1 : typologies transmises par M07 (entiers > 0, T1 à T5) ; null si absentes ou illisibles (comme avant). */
function typologiesLues(v: unknown): Partial<Record<Typo, number>> | null {
  if (!estObjet(v)) return null;
  const t: Partial<Record<Typo, number>> = {};
  for (const k of ["T1", "T2", "T3", "T4", "T5"] as const) {
    const n = v[k];
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 200) return null;
    if (n > 0) t[k] = n;
  }
  return Object.keys(t).length ? t : null;
}

/** Lecture SANS confiance d'une proposition (sortie d'outil) ; null si elle n'a pas la forme attendue. Pur. */
export function lirePropositionMission(v: unknown): PropositionMission | null {
  if (!estObjet(v) || v["version"] !== "m07-maquette/1" || !estObjet(v["regles"]) || !estObjet(v["programme"])) return null;
  const parcelles = Array.isArray(v["parcelles"]) ? v["parcelles"].filter((x): x is string => typeof x === "string" && /^[0-9A-Z]{14}$/.test(x)) : [];
  const geo = Array.isArray(v["parcelles_geo"]) ? v["parcelles_geo"].filter((g) => {
    const t = estObjet(g) ? (g["type"] === "Feature" && estObjet(g["geometry"]) ? g["geometry"]["type"] : g["type"]) : null;
    return t === "Polygon" || t === "MultiPolygon";
  }) : [];
  if (!parcelles.length || !geo.length) return null;
  const r = v["regles"], p = v["programme"];
  const point = POINTS.find((x) => x === r["point_mesure"]) ?? null;
  return {
    version: "m07-maquette/1",
    titre: typeof v["titre"] === "string" ? v["titre"].slice(0, 200) : "Proposition Mimmoza",
    parcelles, commune: typeof v["commune"] === "string" ? v["commune"] : null, code_insee: typeof v["code_insee"] === "string" ? v["code_insee"] : null,
    parcelles_geo: geo,
    regles: {
      hauteur_max_m: nombreOuNul(r["hauteur_max_m"]), point_mesure: point, niveaux_max: nombreOuNul(r["niveaux_max"]),
      emprise_sol_max_pct: nombreOuNul(r["emprise_sol_max_pct"]), recul_voie_m: nombreOuNul(r["recul_voie_m"]),
      recul_limites_m: nombreOuNul(r["recul_limites_m"]), pleine_terre_min_pct: nombreOuNul(r["pleine_terre_min_pct"]),
      mixite_sociale_pct: nombreOuNul(r["mixite_sociale_pct"]),
    },
    programme: {
      nb_logements: nombreOuNul(p["nb_logements"]), typologies: typologiesLues(p["typologies"]), niveaux: nombreOuNul(p["niveaux"]), nb_lls: nombreOuNul(p["nb_lls"]),
      // MAQUETTE-PROGRAMME-1 : SHAB vendue transmise par M07 (COPILOT_MAQUETTE_AU_PROGRAMME) ; absente : clé absente (sortie d'avant).
      ...(typeof p["shab_cible_m2"] === "number" && Number.isFinite(p["shab_cible_m2"]) && p["shab_cible_m2"] > 0 ? { shab_cible_m2: p["shab_cible_m2"] } : {}),
    },
    sources: Array.isArray(v["sources"]) ? v["sources"].filter((x): x is string => typeof x === "string").slice(0, 20) : [],
  };
}

/**
 * Proposition de M07 → entrée de « Mimmoza dessine ». Plusieurs parcelles : un MultiPolygon (réuni ensuite par
 * unionParcelles dans maquetteProposee.ts, comme l'assiette d'une conception). Pur.
 */
export function entreeDepuisPropositionMission(p: PropositionMission): EntreePlanPropose {
  const polygones: unknown[] = [];
  for (const g of p.parcelles_geo) {
    const geom = estObjet(g) && g["type"] === "Feature" ? g["geometry"] : g;
    if (!estObjet(geom)) continue;
    if (geom["type"] === "Polygon") polygones.push(geom["coordinates"]);
    else if (geom["type"] === "MultiPolygon" && Array.isArray(geom["coordinates"])) polygones.push(...geom["coordinates"]);
  }
  const parcelle = polygones.length === 1
    ? { type: "Feature", properties: { idus: p.parcelles }, geometry: { type: "Polygon", coordinates: polygones[0] } }
    : { type: "Feature", properties: { idus: p.parcelles }, geometry: { type: "MultiPolygon", coordinates: polygones } };
  return { parcelle, titre: p.titre, regles: p.regles, programme: p.programme };
}
