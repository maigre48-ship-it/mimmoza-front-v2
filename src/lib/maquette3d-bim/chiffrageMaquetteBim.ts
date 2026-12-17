// src/lib/maquette3d-bim/chiffrageMaquetteBim.ts — MAQUETTE-BIM-1 (11/12/2026), MAQUETTE-BIM-2 (11/12/2026)
// =============================================================================
// MONTANTS des postes de la maquette, par lot (module PUR, testé par Vitest). Source des montants, DANS L'ORDRE :
//   (a) « projet »      : la DPGF du projet chiffré par le Studio (contrat `mimmoza-chiffrage`, saisies de la DPGF
//                         comprises via chiffragePourMaquette) — un lot du projet garde SON montant, ses lignes sont
//                         rattachées aux postes de la maquette par identifiant d'ouvrage (clé de prix commune) ;
//   (b) « bareme »      : sinon, le prix de la grille de référence Mimmoza (publiée par le Studio, sinon sa copie
//                         grilleReferenceStudio.ts) appliqué à la quantité mesurée sur la maquette — toujours ESTIMATION ;
//   (c) « non-chiffre » : sinon, montant vide avec sa raison (jamais 0, jamais un prix deviné).
// Calculs en centimes : le total HT est la somme exacte des lots, chaque lot la somme exacte de ses lignes chiffrées.
// versChiffrageContrat : le résultat au format du contrat, pour construireDpgf → TableauDpgf (« Voir la DPGF complète »).
// MAQUETTE-BIM-2 : barème × coefficient régional du Studio (coefficientsRegionauxStudio.ts) quand le département de la
// maquette est connu (code INSEE de la parcelle choisie), sinon « hors coefficient régional » ; partDeLigne = quantité et
// montant de l'élément cliqué seul (au prix unitaire de sa ligne).
// =============================================================================

import { LOTS, type Chiffrage, type CodeLot, type LigneChiffree, type ProvenancePrix, type SourceQuantite, type TotalLot, type Unite } from "../bim/contratChiffrage.ts";
import { chiffragePourMaquette, construireDpgf, LIBELLES_PROVENANCE_PRIX, type Dpgf, type PrixGrilleSource } from "../bim/dpgf.ts";
import type { PrixGrille } from "../bim/prixUtilisateurBim.ts";
import { GRILLE_STUDIO, GRILLE_STUDIO_DATE_VALEUR, GRILLE_STUDIO_VERSION, type PrixBareme } from "./grilleReferenceStudio.ts";
import { COULEURS_LOTS } from "./lotsCouleurs.ts";
import { coefficientRegional, normaliserDepartement, type CoefficientRegional } from "./coefficientsRegionauxStudio.ts";
import type { PosteMaquette, QuantitatifMaquette } from "./quantitatifMaquette.ts";

export const MENTION_BIM = "Estimation — à valider par un professionnel";
export type SourceMontant = "projet" | "bareme" | "non-chiffre";
export const LIBELLES_SOURCE_MONTANT: Readonly<Record<SourceMontant, string>> = {
  projet: "DPGF du projet",
  bareme: "estimation (barème)",
  "non-chiffre": "non chiffré",
};

export interface LigneBim {
  readonly id: string;
  readonly lot: CodeLot;
  /** Postes de la maquette couverts par la ligne (vide : ligne du projet sans objet dans la maquette). */
  readonly postes: readonly string[];
  readonly ouvrage: string | null;
  readonly designation: string;
  readonly unite: Unite | null;
  readonly quantite: number | null;
  readonly sourceQuantite: SourceQuantite | null;
  readonly regle: string | null;
  readonly hypotheses: readonly string[];
  /** Ligne du projet : quantité mesurée sur la maquette pour le même ouvrage (comparaison), sinon null. */
  readonly quantiteMaquette: number | null;
  readonly prixUnitaireHT: number | null;
  /** Barème : prix de la grille AVANT coefficient régional, et le coefficient appliqué (1 : hors coefficient). */
  readonly prixGrilleHT?: number | null;
  readonly coefficientRegional?: number | null;
  readonly montantHT: number | null;
  readonly source: SourceMontant;
  readonly provenancePrix: ProvenancePrix | null;
  /** Source TRAÇABLE du prix (toujours renseignée). */
  readonly sourcePrix: string;
  /** Raison d'une ligne non chiffrée. */
  readonly motif: string | null;
}

export interface LotBim {
  readonly code: CodeLot;
  readonly libelle: string;
  readonly couleur: string;
  /** « projet » si le lot vient de la DPGF du projet, « bareme » s'il a au moins une ligne estimée, sinon « non-chiffre ». */
  readonly source: SourceMontant;
  /** Somme exacte des lignes chiffrées ; null si aucune ligne n'est chiffrée. */
  readonly montantHT: number | null;
  readonly lignes: readonly LigneBim[];
  readonly lignesNonChiffrees: number;
  /** Aucun objet de la scène ne porte ce lot (équipements par logement, lignes du projet). */
  readonly sansObjet: boolean;
}

export interface ChiffrageBimMaquette {
  readonly lots: readonly LotBim[];
  readonly totalHT: number;
  /** Faux : au moins une ligne non chiffrée — total PARTIEL. */
  readonly complet: boolean;
  readonly parSource: Readonly<Record<"projet" | "bareme", number>>;
  readonly mention: string;
  /** Une phrase par source de prix utilisée (affichée sous le total). */
  readonly sources: readonly string[];
  readonly hypotheses: readonly string[];
  readonly avertissements: readonly string[];
  /** Ligne de chaque poste (id de poste → ligne). */
  readonly lignesParPoste: Readonly<Record<string, LigneBim>>;
  /** Lignes au format du contrat (projet brut + barème) pour versChiffrageContrat. */
  readonly lignesContrat: readonly LigneChiffree[];
  readonly dateValeur: string;
  readonly departement: string | null;
  readonly coefficientRegional: number;
}

export interface ProjetChiffre {
  readonly chiffrage: Chiffrage;
  /** DPGF du projet avec les saisies de l'utilisateur (dpgfAvecSaisies) ; absente : lignes du chiffrage seules. */
  readonly dpgf?: Dpgf | null;
}

export interface OptionsChiffrageBim {
  readonly projet?: ProjetChiffre | null;
  /** Grille publiée par le Studio (lireGrillePubliee(...).grille) : prioritaire sur la copie embarquée. */
  readonly grillePubliee?: { readonly grille: readonly PrixGrille[]; readonly emisLe: string | null } | null;
  /** Copie de la grille (défaut : GRILLE_STUDIO) — paramètre pour les tests. */
  readonly grille?: readonly PrixBareme[];
  /** Département de la maquette (« 64 », « 2A », « 971 ») : coefficient régional du Studio appliqué au barème. */
  readonly departement?: string | null;
}

/** Département de la maquette, lu sur la parcelle choisie (code INSEE, sinon les 5 premiers caractères de l'IDU). */
export function departementDeLaMaquette(r: { readonly parcelle?: { readonly insee?: string; readonly idu?: string } | null } | null | undefined): string | null {
  const p = r?.parcelle;
  const insee = (p?.insee ?? (p?.idu ? p.idu.slice(0, 5) : "")).toUpperCase();
  if (!/^(\d{5}|2[AB]\d{3})$/.test(insee)) return null;
  return normaliserDepartement(insee.startsWith("97") ? insee.slice(0, 3) : insee.slice(0, 2));
}

/** Coefficient régional à appliquer au barème : null si le département est absent ou inconnu de la table. */
export function coefficientDeLaMaquette(departement: string | null | undefined): CoefficientRegional | null {
  if (!departement) return null;
  const c = coefficientRegional(departement);
  return c.connu ? c : null;
}

/** Part d'une ligne portée par un élément : quantité de l'élément × prix unitaire de la ligne (null sans prix unitaire). */
export function partDeLigne(l: LigneBim, quantite: number): { readonly quantite: number; readonly montantHT: number | null } {
  return { quantite: r2(quantite), montantHT: l.montantHT !== null && l.prixUnitaireHT !== null ? r2(r2(quantite) * l.prixUnitaireHT) : null };
}

const LIBELLE_LOT = new Map<string, string>(LOTS.map((l) => [l.code, l.libelle]));
const cents = (v: number): number => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7));
const r2 = (v: number): number => cents(v) / 100;
const fr = (v: number): string => String(v).replace(".", ",");

function sourcePrixProjet(prov: ProvenancePrix, c: Chiffrage): string {
  const reg = c.coefficientRegional !== 1 ? `, coefficient régional ×${fr(c.coefficientRegional)}` : "";
  const dep = c.departement ? ` (département ${c.departement})` : "";
  return `DPGF du projet — ${LIBELLES_PROVENANCE_PRIX[prov]}, valeur ${c.dateValeur}${reg}${dep}`;
}

export function chiffrerMaquette(q: QuantitatifMaquette, o: OptionsChiffrageBim = {}): ChiffrageBimMaquette {
  const avert: string[] = [];
  const grille = new Map((o.grille ?? GRILLE_STUDIO).map((g) => [g.ouvrage, g]));
  const publiee = new Map((o.grillePubliee?.grille ?? []).filter((g) => g.source).map((g) => [g.ouvrage, g]));
  const projet = o.projet ? (o.projet.dpgf ? chiffragePourMaquette(o.projet.dpgf, o.projet.chiffrage) : o.projet.chiffrage) : null;
  const lotsProjet = new Set<string>(projet ? [...projet.lots.filter((l) => l.montantHT > 0).map((l) => l.lot), ...projet.lignes.map((l) => l.lot)] : []);
  const contrat: LigneChiffree[] = [];
  const parPoste: Record<string, LigneBim> = {};
  const lots: LotBim[] = [];
  let utilisePubliee = false, utiliseCopie = false;
  const coefReg = coefficientDeLaMaquette(o.departement);
  const k = coefReg?.coefficient ?? 1;
  const libCoef = coefReg ? `coefficient régional ×${fr(k)} (département ${coefReg.departement}, ${coefReg.region}) — ${coefReg.source}` : null;

  for (const lotDef of LOTS) {
    const code = lotDef.code;
    const postes = q.postes.filter((p) => p.lot === code);
    const lignes: LigneBim[] = [];
    let source: SourceMontant = "non-chiffre";

    if (projet && lotsProjet.has(code)) {
      source = "projet";
      const lp = projet.lignes.filter((l) => l.lot === code);
      contrat.push(...lp);
      const parOuvrage = new Map<string, LigneChiffree[]>();
      for (const l of lp) parOuvrage.set(l.ouvrage, [...(parOuvrage.get(l.ouvrage) ?? []), l]);
      for (const [ouvrage, ls] of parOuvrage) {
        const couverts = postes.filter((p) => p.ouvrage === ouvrage);
        const unites = new Set(ls.map((l) => l.unite));
        const pus = new Set(ls.map((l) => l.prixUnitaireHT));
        const provs = new Set(ls.map((l) => l.provenancePrix));
        const montant = ls.reduce((s, l) => s + cents(l.montantHT), 0) / 100;
        const qMaq = couverts.length && couverts.every((p) => p.quantite !== null && p.unite === ls[0].unite) ? r2(couverts.reduce((s, p) => s + p.quantite!, 0)) : null;
        const l: LigneBim = {
          id: `projet:${code}.${ouvrage}`, lot: code, postes: couverts.map((p) => p.id), ouvrage,
          designation: ls.length > 1 ? `${ls[0].designation} (${ls.length} lignes du projet)` : ls[0].designation,
          unite: unites.size === 1 ? ls[0].unite : null,
          quantite: unites.size === 1 ? r2(ls.reduce((s, x) => s + x.quantite, 0)) : null,
          sourceQuantite: new Set(ls.map((x) => x.source)).size === 1 ? ls[0].source : null,
          regle: ls[0].regle, hypotheses: [...new Set(ls.flatMap((x) => x.hypotheses ?? []))], quantiteMaquette: qMaq,
          prixUnitaireHT: pus.size === 1 ? ls[0].prixUnitaireHT : null, montantHT: montant, source: "projet",
          provenancePrix: provs.size === 1 ? ls[0].provenancePrix : null,
          sourcePrix: [...provs].map((p) => sourcePrixProjet(p, projet)).join(" ; ") + (pus.size > 1 ? " — prix unitaires différents selon les lignes" : ""),
          motif: null,
        };
        lignes.push(l);
        for (const p of couverts) parPoste[p.id] = l;
      }
      for (const n of projet.nonChiffre.filter((x) => x.lot === code)) {
        lignes.push({ id: `projet-nc:${code}.${n.ouvrage}`, lot: code, postes: postes.filter((p) => p.ouvrage === n.ouvrage && !parPoste[p.id]).map((p) => p.id), ouvrage: n.ouvrage,
          designation: n.ouvrage, unite: null, quantite: null, sourceQuantite: null, regle: null, hypotheses: [], quantiteMaquette: null,
          prixUnitaireHT: null, montantHT: null, source: "non-chiffre", provenancePrix: null, sourcePrix: "DPGF du projet : ligne non chiffrée", motif: n.raison });
      }
      for (const p of postes.filter((x) => !parPoste[x.id])) {
        const l = ligneNonChiffree(p, "lot chiffré par la DPGF du projet, sans ligne pour cet ouvrage de la maquette : montant compris ou absent du projet, à vérifier");
        lignes.push(l);
        parPoste[p.id] = l;
      }
    } else {
      for (const p of postes) {
        let l: LigneBim;
        const pub = p.ouvrage ? publiee.get(p.ouvrage) : undefined;
        const ref = p.ouvrage ? grille.get(p.ouvrage) : undefined;
        if (p.raisonNonChiffre || !p.ouvrage) l = ligneNonChiffree(p, p.raisonNonChiffre ?? "aucun ouvrage de la grille");
        else if (p.quantite === null) l = ligneNonChiffree(p, "quantité non mesurable sur la maquette");
        else if (pub && pub.unite === p.unite) {
          utilisePubliee = true;
          l = ligneBareme(p, pub.prixHT, `Grille publiée par le Studio${o.grillePubliee?.emisLe ? ` le ${o.grillePubliee.emisLe.slice(0, 10)}` : ""} — ${pub.source}`, k, libCoef);
        } else if (ref && ref.unite === p.unite) {
          utiliseCopie = true;
          l = ligneBareme(p, ref.prixHT, ref.source, k, libCoef);
        } else l = ligneNonChiffree(p, `aucun prix de la grille Mimmoza pour « ${p.ouvrage} » en ${p.unite}`);
        lignes.push(l);
        parPoste[p.id] = l;
        if (l.montantHT !== null) contrat.push({
          id: p.id, lot: p.lot, ouvrage: p.ouvrage!, designation: p.designation, unite: p.unite, quantite: p.quantite!, source: p.sourceQuantite, regle: p.regle,
          ...(p.hypotheses.length ? { hypotheses: p.hypotheses } : {}), prixUnitaireHT: l.prixUnitaireHT!, provenancePrix: "grille-mimmoza", montantHT: l.montantHT,
        });
      }
      if (lignes.some((l) => l.montantHT !== null)) source = "bareme";
    }
    if (!lignes.length) continue;
    const chiffrees = lignes.filter((l) => l.montantHT !== null);
    const montant = chiffrees.length ? chiffrees.reduce((s, l) => s + cents(l.montantHT!), 0) / 100 : null;
    const sansObjet = postes.every((p) => !p.cibles.length);
    lots.push({ code, libelle: LIBELLE_LOT.get(code) ?? code, couleur: COULEURS_LOTS[code], source, montantHT: montant, lignes,
      lignesNonChiffrees: lignes.length - chiffrees.length, sansObjet });
  }

  const totalC = lots.reduce((s, l) => s + (l.montantHT !== null ? cents(l.montantHT) : 0), 0);
  const parSource = {
    projet: lots.filter((l) => l.source === "projet").reduce((s, l) => s + cents(l.montantHT ?? 0), 0) / 100,
    bareme: lots.filter((l) => l.source === "bareme").reduce((s, l) => s + cents(l.montantHT ?? 0), 0) / 100,
  };
  const nonChiffrees = lots.reduce((s, l) => s + l.lignesNonChiffrees, 0);
  if (nonChiffrees) avert.push(`${nonChiffrees} ligne(s) non chiffrée(s) : total PARTIEL, sous-estimé d’autant.`);
  const sources: string[] = [];
  if (projet) sources.push(`DPGF du projet (chiffrage du Studio, valeur ${projet.dateValeur}${projet.departement ? `, département ${projet.departement}` : ""}${projet.coefficientRegional !== 1 ? `, coefficient régional ×${fr(projet.coefficientRegional)}` : ""}) pour les lots ${[...lotsProjet].sort().join(", ")}.`);
  if (utilisePubliee) sources.push(`Grille de référence Mimmoza publiée par le Studio${o.grillePubliee?.emisLe ? ` le ${o.grillePubliee.emisLe.slice(0, 10)}` : ""}, appliquée aux quantités de la maquette : estimation.`);
  if (utiliseCopie) sources.push(`Grille de référence Mimmoza (${GRILLE_STUDIO_VERSION}, valeur ${GRILLE_STUDIO_DATE_VALEUR}), appliquée aux quantités de la maquette : estimation.`);
  if (utilisePubliee || utiliseCopie) sources.push(coefReg
    ? `Barème : prix France métropolitaine × ${libCoef}. € HT fourni-posé.`
    : `Barème : France métropolitaine, hors coefficient régional (${o.departement ? `département « ${o.departement} » absent de la table du Studio` : "département de la maquette non connu : aucune parcelle choisie"}), € HT fourni-posé.`);
  if (projet && !projet.lots.length) avert.push("Le chiffrage du projet ne contient aucun lot chiffré.");

  return {
    lots, totalHT: totalC / 100, complet: nonChiffrees === 0, parSource, mention: MENTION_BIM, sources,
    hypotheses: [...q.hypotheses, ...(projet ? projet.hypotheses : [])], avertissements: avert, lignesParPoste: parPoste, lignesContrat: contrat,
    dateValeur: projet?.dateValeur ?? GRILLE_STUDIO_DATE_VALEUR,
    departement: projet ? projet.departement : coefReg?.departement ?? null,
    coefficientRegional: projet ? projet.coefficientRegional : k,
  };
}

function ligneBareme(p: PosteMaquette, prixHT: number, source: string, coef = 1, libCoef: string | null = null): LigneBim {
  const pu = r2(prixHT * coef);
  return {
    id: p.id, lot: p.lot, postes: [p.id], ouvrage: p.ouvrage, designation: p.designation, unite: p.unite, quantite: p.quantite, sourceQuantite: p.sourceQuantite,
    regle: p.regle, hypotheses: p.hypotheses, quantiteMaquette: null, prixUnitaireHT: pu, prixGrilleHT: r2(prixHT), coefficientRegional: coef, montantHT: r2(p.quantite! * pu), source: "bareme",
    provenancePrix: "grille-mimmoza",
    sourcePrix: `${source} — ${libCoef ? `prix ${fr(r2(prixHT))} € × ${libCoef}` : "hors coefficient régional"} — barème appliqué à la quantité ${p.sourceQuantite === "estime" ? "estimée" : "mesurée"} sur la maquette : estimation`,
    motif: null,
  };
}

function ligneNonChiffree(p: PosteMaquette, motif: string): LigneBim {
  return {
    id: p.id, lot: p.lot, postes: [p.id], ouvrage: p.ouvrage, designation: p.designation, unite: p.unite, quantite: p.quantite, sourceQuantite: p.quantite === null ? null : p.sourceQuantite,
    regle: p.regle, hypotheses: p.hypotheses, quantiteMaquette: null, prixUnitaireHT: null, montantHT: null, source: "non-chiffre", provenancePrix: null,
    sourcePrix: "Aucun prix (ni DPGF du projet ni barème) : non chiffré", motif,
  };
}

/** Empreinte FNV-1a 32 bits (déterministe) d'un texte. */
export function empreinteTexte(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `fnv1a32:${h.toString(16).padStart(8, "0")}`;
}

/**
 * Le chiffrage de la maquette au format du contrat (`mimmoza-chiffrage` v1), pour construireDpgf → TableauDpgf.
 * Aléas : ceux du projet s'il y en a un, sinon 0 (DIT). TVA : celle du projet, sinon 20 % (DIT).
 */
export function versChiffrageContrat(r: ChiffrageBimMaquette, o: { readonly empreinteModele: string; readonly emisLe: string; readonly surfaceHabitable?: number | null; readonly projet?: Chiffrage | null }): Chiffrage {
  const lots: TotalLot[] = r.lots.filter((l) => (l.montantHT ?? 0) > 0).map((l) => {
    const ls = r.lignesContrat.filter((x) => x.lot === l.code);
    const tot = ls.reduce((s, x) => s + cents(x.montantHT), 0);
    const mes = ls.filter((x) => x.source === "mesure").reduce((s, x) => s + cents(x.montantHT), 0);
    return { lot: l.code, libelle: l.libelle, montantHT: tot / 100, partMesuree: tot > 0 ? Math.round((mes / tot) * 10000) / 10000 : 0, lignes: ls.length };
  });
  const totalHT = lots.reduce((s, l) => s + cents(l.montantHT), 0) / 100;
  const taux = o.projet?.aleas.taux ?? 0;
  const aleas = { taux, montantHT: r2(totalHT * taux) };
  const tva = o.projet?.tauxTVA ?? 0.2;
  const avecAleas = r2(totalHT + aleas.montantHT);
  const nonChiffre = r.lots.flatMap((l) => l.lignes.filter((x) => x.montantHT === null).map((x) => ({ lot: x.lot, ouvrage: x.ouvrage ?? x.id, raison: `ligne ${x.id} : ${x.motif ?? "non chiffré"}` })));
  const shab = o.surfaceHabitable && o.surfaceHabitable > 0 ? o.surfaceHabitable : null;
  return {
    format: "mimmoza-chiffrage", version: 1, niveau: "dpgf", empreinteModele: o.empreinteModele,
    empreinte: empreinteTexte(JSON.stringify([o.empreinteModele, r.lignesContrat.map((l) => [l.id, l.quantite, l.prixUnitaireHT])])),
    dateValeur: r.dateValeur, departement: r.departement, coefficientRegional: r.coefficientRegional,
    lignes: r.lignesContrat, lots, totalHT, aleas, totalAvecAleasHT: avecAleas, tauxTVA: tva, totalTTC: r2(avecAleas * (1 + tva)),
    ratios: { parM2SDP: null, parM2SHAB: shab ? r2(totalHT / shab) : null, parLogement: null },
    precision: o.projet?.precision ?? 0.2,
    hypotheses: [
      ...(o.projet ? [] : [
        "Chiffrage de la vue BIM de la maquette 3D : quantités mesurées sur la maquette × grille de référence Mimmoza — estimation.",
        "Aléas non appliqués (0 %) ; TVA 20 % (taux normal) indiquée pour mémoire.",
        "Précision annoncée ±20 % : appréciation Mimmoza pour une maquette de visite (niveau esquisse), non mesurée.",
      ]),
      ...r.hypotheses,
    ],
    nonChiffre, emisLe: o.emisLe,
  };
}

/** DPGF complète de la vue BIM (sources de la grille citées ligne par ligne). */
export function dpgfDeLaMaquette(r: ChiffrageBimMaquette, o: Parameters<typeof versChiffrageContrat>[1], grille: readonly PrixBareme[] = GRILLE_STUDIO): Dpgf {
  const sources: PrixGrilleSource[] = grille.map((g) => ({ ouvrage: g.ouvrage, unite: g.unite, source: g.source }));
  return construireDpgf(versChiffrageContrat(r, o), { grille: sources });
}
