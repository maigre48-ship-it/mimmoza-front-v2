// src/lib/maquette3d-bim/dossierProposition.ts — PLANS-MOTEUR-1 (17/12/2026)
// =============================================================================
// DOSSIER « PLANS + CHIFFRAGE » DE LA MAQUETTE PROPOSÉE par M07 (module PUR, sans three.js, sans DOM, sans réseau).
//
// Même chaîne que la maquette 3D du site, sans rien recopier :
//   proposition M07 (m07-maquette/1) → entreeDepuisPropositionMission → proposerPlan (planPropose.ts, le MÊME bâtiment
//   que celui que le client ouvre sur /maquette-3d) → quantifierMaquette → chiffrerMaquette (grille de référence du
//   Studio × coefficient régional du département) → DPGF (dpgfDeLaMaquette) → CSV « Excel français » (dpgfEnCsv)
//   + planches SVG cotées par niveau et plan de masse (plancheSvg.ts).
//
// Sortie `chiffrage` : EXACTEMENT la forme `LivrablesMoteur['chiffrage']` lue par M12a / M12b et par CHIFFRAGE-1
// (supabase/functions/_shared/mission-file/livrablesMoteur.ts : total HT hors aléas, corps_etat par lot, Σ lots = total
// au centime) : le bilan recalculé (COPILOT_MISSION_M13_CHIFFRAGE) n'a donc rien à changer.
//
// INTERRUPTEUR : COPILOT_MISSION_PLANS_MAQUETTE (ÉTEINT ; rien ne l'appelle tant que le branchement copilot-chat décrit
// dans docs/mon-petit-promoteur/PLANS-MOTEUR-1.md n'est pas fait et l'interrupteur allumé).
// Les meubles ne sont pas posés : ils ne changent aucun montant (mesuré : écart 0 € sur 12 à 72 logements) et coûtent
// du temps de calcul.
// =============================================================================

import { entreeDepuisPropositionMission, type PropositionMission } from "../maquette3d/convergence.ts";
import { proposerPlan, MENTION_PROPOSITION, type BilanPlanPropose, type EntreePlanPropose } from "../maquette3d/planPropose.ts";
import type { Maquette } from "../maquette3d/modele.ts";
import { HYP_VOLETS_DEFAUT, quantifierMaquette } from "./quantitatifMaquette.ts";
/** BAREME-UNIQUE-3 : début du constat des volets par défaut (relu par M12a dans copilot-chat). */
export const CONSTAT_VOLETS_DEFAUT = "Volets roulants inclus par défaut";
import { chiffrerMaquette, dpgfDeLaMaquette, empreinteTexte } from "./chiffrageMaquetteBim.ts";
import { normaliserDepartement } from "./coefficientsRegionauxStudio.ts";
import type { Dpgf } from "../bim/dpgf.ts";
import { dpgfEnCsv } from "../bim/dpgfCsv.ts";
import { planMasseSvg, plancheNiveauSvg, type PlancheSvg } from "./plancheSvg.ts";
// BAREMES-UNIQUES-1 : repère « barème au ratio » (même source que le contrôle du coût), seulement si l'appelant le demande.
import { LOTS_HORS_BAREME, repereBareme, type RepereBareme } from "../../../supabase/functions/_shared/finance/baremeUnique.ts";

export const INTERRUPTEUR_PLANS_MAQUETTE = "COPILOT_MISSION_PLANS_MAQUETTE";
export const VERSION_DOSSIER_PROPOSITION = "plans-maquette/1";
/**
 * Garde de taille : au-delà, la proposition n'est pas recalculée (le dessin de 72 logements sur 9 niveaux prend ≈ 2 s de
 * calcul, la limite de calcul d'une fonction Edge Supabase). Le module est alors en panne AVANT affichage (remboursé).
 */
export const LOGEMENTS_MAX_DOSSIER = 40;
export const NIVEAUX_MAX_DOSSIER = 7;
/** Niveau et précision du chiffrage, dits au client (barème appliqué à une maquette d'esquisse). */
export const NIVEAU_CHIFFRAGE_DOSSIER = "esquisse";
export const PRECISION_CHIFFRAGE_DOSSIER = "±20 %";

/** Forme `LivrablesMoteur['chiffrage']` (_shared/mission-file/livrablesMoteur.ts), noms de champs du serveur. */
export interface ChiffrageParLot {
  readonly niveau: string;
  readonly total_ht: number;
  readonly aleas_ht: number | null;
  readonly precision: string | null;
  readonly non_chiffres: readonly string[];
  readonly corps_etat: readonly { readonly lot: string; readonly libelle: string; readonly montant_ht: number }[];
}

export interface DossierProposition {
  readonly version: typeof VERSION_DOSSIER_PROPOSITION;
  /** Empreinte de la maquette dessinée (pièces, ouvertures, murs) : la même proposition donne la même empreinte. */
  readonly empreinte: string;
  readonly maquette: Maquette;
  readonly bilan: BilanPlanPropose;
  readonly departement: string | null;
  readonly chiffrage: ChiffrageParLot;
  readonly dpgf: Dpgf;
  /** DPGF au format CSV « Excel français » (UTF-8 avec BOM, « ; »). */
  readonly dpgfCsv: string;
  /** Plan de masse puis un plan par niveau (du plus bas au plus haut). */
  readonly planches: readonly PlancheSvg[];
  /** Ce qui n'a pas été compté ou dessiné, et les choix faits : tout est dit. */
  readonly constats: readonly string[];
  readonly mention: string;
  /** BAREMES-UNIQUES-1 : présent SEULEMENT avec l'option `repereBareme` (aucun appelant ne la passe encore). */
  readonly repere_bareme?: RepereBareme;
}

export type ResultatDossier = { readonly ok: true; readonly dossier: DossierProposition } | { readonly ok: false; readonly raison: string };

export interface OptionsDossier {
  /** Date de valeur et d'émission (AAAA-MM-JJ…), fournie par l'appelant : module pur, sans horloge. */
  readonly emisLe: string;
  /** Département (« 64 ») ; défaut : lu sur le code INSEE de la proposition, sinon sur l'IDU. */
  readonly departement?: string | null;
  /**
   * Réunion de plusieurs parcelles (MultiPolygon → un contour), comme parcelleReunie du site (unionParcelles, turf).
   * Absente : une proposition à plusieurs parcelles est refusée (raison dite) plutôt que dessinée sur un seul morceau.
   */
  readonly reunir?: (geo: unknown) => unknown;
  /**
   * PLANS-ORIENTATION-1 (interrupteur COPILOT_PLANS_REDRESSES, éteint : l'appelant ne passe rien) : plans de NIVEAU
   * redressés selon l'axe des façades (flèche du nord tournée), plan de masse inchangé (nord en haut). Mise en page
   * seulement : maquette, quantitatif, chiffrage, DPGF et empreinte identiques (testé). Absente : dossier d'avant.
   */
  readonly redresserPlans?: boolean;
  /**
   * PLANCHES-FORMAT-1 (interrupteur COPILOT_PLANCHES_FORMAT_ISO, éteint : l'appelant ne passe rien) : planches posées
   * sur une feuille ISO A (A3 → A2 → A1, 1/100 sinon 1/200 ; plan de masse 1/500 sinon 1/1000), écrite dans le
   * cartouche. Mise en page seulement : maquette, chiffrage, DPGF, empreinte identiques (testé). Absente : dossier d'avant.
   */
  readonly formatIso?: boolean;
  /**
   * BAREMES-UNIQUES-1 (interrupteurs COPILOT_BAREME_UNIQUE / VITE_BAREME_UNIQUE, éteints : l'appelant ne passe alors
   * RIEN) : place le chiffrage de la maquette dans la fourchette au ratio de `couts_construction_reference`, sur la même
   * base de surface (SDP approchée et SHAB du dessin). Absente : dossier identique à l'octet (testé).
   */
  readonly repereBareme?: { readonly zone?: string | null; readonly gamme?: "economique" | "standard" | "premium" | null; readonly coefIndexation?: number | null } | null;
  /**
   * BAREME-UNIQUE-2 (interrupteur COPILOT_BAREME_ALIGNE, éteint : l'appelant ne passe rien) : quantitatif d'un collectif
   * au périmètre du barème (option `baremeAligne` de quantifierMaquette). Absente : dossier identique à l'octet (testé).
   */
  readonly baremeAligne?: boolean;
}

const cents = (v: number): number => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7));

/** Département de la proposition : code INSEE, sinon les 5 premiers caractères de la première parcelle. */
export function departementDeProposition(p: Pick<PropositionMission, "code_insee" | "parcelles">): string | null {
  const insee = (p.code_insee ?? p.parcelles[0]?.slice(0, 5) ?? "").toUpperCase();
  if (!/^(\d{5}|2[AB]\d{3})$/.test(insee)) return null;
  return normaliserDepartement(insee.startsWith("97") ? insee.slice(0, 3) : insee.slice(0, 2));
}

/** Proposition de M07 → entrée du dessin (parcelles réunies si besoin). */
export function entreeDuDossier(p: PropositionMission, reunir?: (geo: unknown) => unknown): { ok: true; entree: EntreePlanPropose } | { ok: false; raison: string } {
  const e = entreeDepuisPropositionMission(p);
  if (p.parcelles_geo.length > 1 || p.parcelles.length > 1) {
    if (!reunir) return { ok: false, raison: "plusieurs parcelles : leur réunion en un seul terrain n'est pas disponible ici" };
    return { ok: true, entree: { ...e, parcelle: reunir(e.parcelle) } };
  }
  return { ok: true, entree: e };
}

/** Garde de taille, AVANT tout calcul lourd (nombre de logements et de niveaux demandés). */
export function gardeTaille(e: Pick<EntreePlanPropose, "programme" | "regles">): string | null {
  const n = e.programme.nb_logements;
  if (typeof n === "number" && n > LOGEMENTS_MAX_DOSSIER) return `programme de ${n} logements : au-delà de ${LOGEMENTS_MAX_DOSSIER}, les plans et la DPGF ne sont pas encore produits automatiquement`;
  const niv = e.programme.niveaux ?? e.regles.niveaux_max;
  if (typeof niv === "number" && niv > NIVEAUX_MAX_DOSSIER) return `${niv} niveaux : au-delà de ${NIVEAUX_MAX_DOSSIER}, les plans et la DPGF ne sont pas encore produits automatiquement`;
  return null;
}

/** Totaux par lot au format du serveur, Σ lots = total au centime (contrôle de livrablesMoteur.ts : à 1 € près). */
export function chiffrageParLot(d: Dpgf, nonChiffres: readonly string[]): ChiffrageParLot {
  const corps = d.lots.filter((l) => l.sousTotalHT !== 0).map((l) => ({ lot: l.code, libelle: l.libelle, montant_ht: cents(l.sousTotalHT) / 100 }));
  const total = corps.reduce((s, l) => s + cents(l.montant_ht), 0) / 100;
  return {
    niveau: NIVEAU_CHIFFRAGE_DOSSIER, total_ht: total, aleas_ht: d.aleas.montantHT > 0 ? d.aleas.montantHT : null,
    precision: PRECISION_CHIFFRAGE_DOSSIER, non_chiffres: nonChiffres.slice(0, 40), corps_etat: corps,
  };
}

/** Dessin + chiffrage + planches à partir d'une ENTRÉE de dessin (proposition déjà convertie). Pur, déterministe. */
export function dossierDepuisEntree(e: EntreePlanPropose, o: OptionsDossier): ResultatDossier {
  const garde = gardeTaille(e);
  if (garde) return { ok: false, raison: garde };
  const r = proposerPlan(e);
  if (!r.ok) return { ok: false, raison: `la maquette proposée n'a pas pu être redessinée : ${r.erreur}` };
  if (r.bilan.niveaux > NIVEAUX_MAX_DOSSIER) return { ok: false, raison: `${r.bilan.niveaux} niveaux dessinés : au-delà de ${NIVEAUX_MAX_DOSSIER}, non produit automatiquement` };
  const maquette = r.maquette;
  const departement = o.departement ? normaliserDepartement(o.departement) : null;
  // BAREME-UNIQUE-3 (D-BU2-3) : avec `baremeAligne`, volets roulants par défaut dans un collectif proposé.
  const q = quantifierMaquette(maquette, o.baremeAligne ? { meubles: [], baremeAligne: true, voletsParDefaut: "roulants" } : { meubles: [] });
  const ch = chiffrerMaquette(q, { departement });
  const empreinte = empreinteTexte(JSON.stringify([maquette.pieces, maquette.ouvertures, maquette.murs ?? null]));
  const date = o.emisLe.slice(0, 10);
  const dpgf = dpgfDeLaMaquette(ch, { empreinteModele: empreinte, emisLe: o.emisLe, surfaceHabitable: r.bilan.shab_m2 });
  const nonChiffres = [
    ...q.nonQuantifie.map((x) => `lot ${x.lot} — ${x.objet} : ${x.raison}`),
    ...ch.lots.flatMap((l) => l.lignes.filter((x) => x.montantHT === null).map((x) => `lot ${x.lot} — ${x.designation} : ${x.motif ?? "non chiffré"}`)),
  ];
  const chiffrage = chiffrageParLot(dpgf, nonChiffres);
  if (!(chiffrage.total_ht > 0) || !chiffrage.corps_etat.length) return { ok: false, raison: "aucun ouvrage chiffré sur la maquette proposée" };
  const titre = e.titre ?? maquette.titre;
  const niveaux = [...new Set(maquette.pieces.map((p) => p.niveau))].sort((a, b) => a - b);
  const planches: PlancheSvg[] = [];
  const constats: string[] = [...r.constats.filter((c) => c !== MENTION_PROPOSITION).slice(0, 12)];
  // PLANCHES-FORMAT-1 : option absente → mêmes objets d'options qu'avant.
  const iso = o.formatIso ? { formatIso: true } : {};
  try { planches.push(planMasseSvg(maquette, { titre, date, ...iso })); } catch (err) { constats.push(err instanceof Error ? err.message : String(err)); }
  for (const n of niveaux) planches.push(plancheNiveauSvg(maquette, n, o.redresserPlans ? { titre, date, redresser: true, ...iso } : { titre, date, ...iso }));
  // (Le redressement est écrit SUR la planche, sous la flèche du nord : aucun constat ajouté, la DPGF reste identique.)
  constats.push(
    departement ? `Prix de la grille de référence Mimmoza (valeur ${ch.dateValeur}) × coefficient régional du département ${departement} (×${String(ch.coefficientRegional).replace(".", ",")}).` : `Prix de la grille de référence Mimmoza (valeur ${ch.dateValeur}) hors coefficient régional (département inconnu).`,
    "Aléas non appliqués (comptés à part dans le bilan) ; meubles et décoration hors chiffrage.",
    "Chiffrage et plans de la maquette telle que Mimmoza l'a proposée : une maquette modifiée ensuite sur /maquette-3d n'est pas reprise ici.",
  );
  // BAREME-UNIQUE-3 : dit seulement quand des volets ont été ajoutés par défaut (option `baremeAligne`, collectif).
  const voletsDefaut = q.postes.filter((p) => p.ouvrage === "volet-roulant" && p.hypotheses.includes(HYP_VOLETS_DEFAUT));
  if (voletsDefaut.length) {
    const nbV = Math.round(voletsDefaut.reduce((t, p) => t + (p.quantite ?? 0), 0));
    const mtV = ch.lots.flatMap((l) => l.lignes).filter((x) => x.ouvrage === "volet-roulant").reduce((t, x) => t + (x.montantHT ?? 0), 0);
    constats.push(`${CONSTAT_VOLETS_DEFAUT} : ${nbV} (un par fenêtre ou baie de façade), ${String(Math.round(mtV)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} € HT ; modifiables (réglages « Extérieur »).`);
  }
  // BAREMES-UNIQUES-1 : option absente → rien calculé, rien ajouté (sortie d'avant).
  const repere = o.repereBareme ? repereBareme({
    montantHT: chiffrage.total_ht,
    lotsExclusHT: chiffrage.corps_etat.filter((l) => LOTS_HORS_BAREME.includes(l.lot)).reduce((s, l) => s + l.montant_ht, 0),
    sdpM2: r.bilan.sdp_approchee_m2, shabM2: r.bilan.shab_m2,
    typologie: q.typologie.typologie, niveaux: r.bilan.niveaux,
    gamme: o.repereBareme.gamme ?? null, zone: o.repereBareme.zone ?? null, coefIndexation: o.repereBareme.coefIndexation ?? null,
    nonChiffres,
  }) : null;
  if (repere) constats.push(...repere.phrases.slice(0, 2));
  return {
    ok: true,
    dossier: {
      version: VERSION_DOSSIER_PROPOSITION, empreinte, maquette, bilan: r.bilan, departement, chiffrage, dpgf,
      dpgfCsv: dpgfEnCsv(dpgf, { nom: titre }), planches, constats, mention: MENTION_PROPOSITION,
      ...(repere ? { repere_bareme: repere } : {}),
    },
  };
}

/** Dossier d'une proposition livrée par M07 (départment lu sur la proposition sauf s'il est fourni). Pur. */
export function dossierDepuisProposition(p: PropositionMission, o: OptionsDossier): ResultatDossier {
  const e = entreeDuDossier(p, o.reunir);
  if (!e.ok) return e;
  return dossierDepuisEntree(e.entree, { ...o, departement: o.departement ?? departementDeProposition(p) });
}
