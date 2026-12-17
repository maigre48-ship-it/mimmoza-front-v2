// supabase/functions/mission-plans-v1/production.ts — PLANS-MOTEUR-2 (17/12/2026)
// =============================================================================
// PRODUCTION des livrables M08 (plans de principe cotés) et M12a / M12b (chiffrage par lot, DPGF) à partir de la
// PROPOSITION livrée par M07 (`m07-maquette/1`). Module PUR : aucune base, aucun réseau, aucune horloge.
//
// Même code que la vue BIM du site (src/lib/maquette3d-bim/dossierProposition.ts : planPropose → quantitatif →
// chiffrage → DPGF → planches SVG) ; ce module ajoute seulement les FICHIERS lisibles par un client :
//   · plans : un PDF vectoriel (une page par planche, échelle conservée) + les SVG de chaque niveau pour l'aperçu ;
//   · dpgf  : un classeur XLSX (DPGF détaillée, récapitulatif par lot, constats).
// Mentions portées par chaque fichier : « Plans de principe — non contractuels, à reprendre par un architecte » et
// « Chiffrage estimatif au barème, précision ±20 % ».
//
// Pourquoi une fonction Edge À PART (mission-plans-v1) et pas copilot-chat : la chaîne de la maquette pèse 174 ko une
// fois compactée, copilot-chat n'avait plus que 120 ko de marge sous 4 000 000 octets (voir PLANS-MOTEUR-2.md).
// =============================================================================

import { lirePropositionMission } from '../../../src/lib/maquette3d/convergence.ts';
import {
  dossierDepuisProposition, LOGEMENTS_MAX_DOSSIER, NIVEAUX_MAX_DOSSIER, type ChiffrageParLot, type DossierProposition,
} from '../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { LIBELLES_PROVENANCE_PRIX, LIBELLES_SOURCE_QUANTITE, LIBELLES_STATUT, type Dpgf } from '../../../src/lib/bim/dpgf.ts';
import { pdfDesPlanches } from '../_shared/fichiers/pdfPlanches.ts';
import { classeurXlsx, type Cellule } from '../_shared/fichiers/xlsxSimple.ts';

export const VERSION_PRODUCTION_PLANS = 'mission-plans/1' as const;
export const MENTION_PLANS_CLIENT = 'Plans de principe — non contractuels, à reprendre par un architecte';
export const MENTION_CHIFFRAGE_CLIENT = 'Chiffrage estimatif au barème, précision ±20 %';
export { LOGEMENTS_MAX_DOSSIER, NIVEAUX_MAX_DOSSIER };

/** Ce que le module acheté demande : M08 → plans ; M12a → chiffrage (aucun fichier) ; M12b → chiffrage + dpgf. */
export type LivrableDemande = 'plans' | 'chiffrage' | 'dpgf';
export const LIVRABLES_DEMANDABLES: readonly LivrableDemande[] = ['plans', 'chiffrage', 'dpgf'];

export type NatureFichier = 'pdf' | 'svg' | 'xlsx';
export const MIME: Readonly<Record<NatureFichier, string>> = {
  pdf: 'application/pdf', svg: 'image/svg+xml', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export interface FichierProduit {
  readonly livrable: 'plans' | 'dpgf';
  readonly nature: NatureFichier;
  /** Nom de fichier (sans dossier). */
  readonly nom: string;
  readonly libelle: string;
  readonly octets: Uint8Array;
  /** Planche SVG d'aperçu : niveau (0 = RDC) ; absent pour le PDF, le plan de masse et le classeur. */
  readonly niveau?: number;
}

export interface Production {
  readonly version: typeof VERSION_PRODUCTION_PLANS;
  readonly empreinte: string;
  readonly titre: string;
  readonly departement: string | null;
  readonly bilan: {
    readonly logements: number; readonly niveaux: number; readonly shab_m2: number; readonly sdp_approchee_m2: number;
    readonly emprise_m2: number; readonly surface_parcelle_m2: number; readonly recul_min_mesure_m: number;
  };
  /** Forme `LivrablesMoteur['chiffrage']` (Σ lots = total HT hors aléas, au centime). */
  readonly chiffrage: ChiffrageParLot;
  readonly dpgf: { readonly lignes: number; readonly lignes_a_renseigner: number; readonly complet: boolean; readonly date_valeur: string; readonly coefficient_regional: number };
  readonly planches: readonly { readonly libelle: string; readonly fichier: string; readonly format: string }[];
  readonly fichiers: readonly FichierProduit[];
  readonly constats: readonly string[];
  readonly mentions: readonly string[];
}

export type ResultatProduction = { readonly ok: true; readonly production: Production } | { readonly ok: false; readonly raison: string };

const sansExtension = (f: string) => f.replace(/\.svg$/i, '');
/**
 * Le Studio (moteur caché, décision du 15/12) n'est jamais nommé au client : la parenthèse « (le Studio suppose …) » de
 * certains constats du métré du site est retirée des textes livrés (les montants n'en dépendent pas).
 */
export const sansStudio = (t: string): string => t.replace(/\s*\(le Studio [^)]*\)/g, '').replace(/\bStudio\b/g, 'moteur 3D');
const nombre = (v: number | null): number | null => (v === null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);

/** Classeur de la DPGF : onglets « DPGF », « Récapitulatif par lot », « Constats ». Pur. */
export function classeurDpgf(d: Dpgf, o: { readonly titre: string; readonly constats: readonly string[]; readonly chiffrage: ChiffrageParLot }): Uint8Array {
  const g = (v: string | number | null): Cellule => ({ v, gras: true });
  const e = (v: number | null, gras = false): Cellule => ({ v: nombre(v), euros: true, gras });
  const tete: Cellule[][] = [
    [g(`DPGF — ${o.titre}`)],
    [g(MENTION_CHIFFRAGE_CLIENT)],
    [`${d.mention}. Valeur ${d.dateValeur}${d.departement ? `, département ${d.departement} (coefficient régional ×${String(d.coefficientRegional).replace('.', ',')})` : ', hors coefficient régional'}.`],
    ...(d.complet ? [] : [[`Attention : ${d.lignesARenseigner} ligne(s) à renseigner — total partiel, sous-estimé.`]]),
    [],
  ];
  const lignes: Cellule[][] = [...tete, [
    g('N°'), g('Lot'), g('Désignation'), g('Ouvrage'), g('Unité'), g('Quantité'), g('Origine de la quantité'),
    g('Prix unitaire HT (€)'), g('Origine du prix'), g('Montant HT (€)'), g('Statut'),
  ]];
  for (const lot of d.lots) {
    lignes.push([g(lot.code), g(`Lot ${lot.code} — ${lot.libelle}`)]);
    for (const x of lot.lignes) {
      lignes.push([
        x.numero, lot.code, x.designation, x.ouvrage, x.unite, nombre(x.quantite),
        x.sourceQuantite ? LIBELLES_SOURCE_QUANTITE[x.sourceQuantite] : null,
        e(x.prixUnitaireHT), x.provenancePrix ? LIBELLES_PROVENANCE_PRIX[x.provenancePrix] : null,
        e(x.montantHT), LIBELLES_STATUT[x.statut],
      ]);
    }
    lignes.push([null, g(`Sous-total lot ${lot.code}${lot.lignesARenseigner ? ` (${lot.lignesARenseigner} ligne(s) à renseigner non comptée(s))` : ''}`), null, null, null, null, null, null, null, e(lot.sousTotalHT, true)]);
  }
  const total = (lib: string, v: number) => lignes.push([null, g(lib), null, null, null, null, null, null, null, e(v, true)]);
  lignes.push([]);
  total(`Total HT${d.complet ? '' : ' (partiel)'}`, d.totalHT);
  total(`Aléas et imprévus ${String(Math.round(d.aleas.taux * 1000) / 10).replace('.', ',')} % (comptés à part dans le bilan)`, d.aleas.montantHT);
  total('Total HT avec aléas', d.totalAvecAleasHT);
  total(`TVA ${String(Math.round(d.tauxTVA * 1000) / 10).replace('.', ',')} %`, d.montantTVA);
  total('Total TTC', d.totalTTC);
  const recap: Cellule[][] = [
    [g(`Récapitulatif par lot — ${o.titre}`)], [g(MENTION_CHIFFRAGE_CLIENT)], [],
    [g('Lot'), g('Corps d’état'), g('Montant HT (€)'), g('Part')],
    ...o.chiffrage.corps_etat.map((l): Cellule[] => [l.lot, l.libelle, e(l.montant_ht), `${(Math.round((l.montant_ht / o.chiffrage.total_ht) * 1000) / 10).toFixed(1).replace('.', ',')} %`]),
    [null, g('Total travaux HT (hors aléas)'), e(o.chiffrage.total_ht, true), '100,0 %'],
  ];
  const constats: Cellule[][] = [[g('Constats, hypothèses et ouvrages non chiffrés')], [g(MENTION_CHIFFRAGE_CLIENT)], [], ...o.constats.map((c): Cellule[] => [c]),
    ...(o.chiffrage.non_chiffres.length ? [[], [g('Non chiffré')], ...o.chiffrage.non_chiffres.map((c): Cellule[] => [c])] : []),
    ...d.avertissements.map((a): Cellule[] => [`À noter : ${sansStudio(a)}`])];
  return classeurXlsx([
    { nom: 'DPGF', largeurs: [8, 6, 48, 28, 7, 11, 22, 14, 22, 15, 18], lignes },
    { nom: 'Récapitulatif par lot', largeurs: [6, 44, 16, 9], lignes: recap },
    { nom: 'Constats', largeurs: [140], lignes: constats },
  ], { titre: `DPGF — ${o.titre}` });
}

/** Fichiers des livrables demandés, à partir d'un dossier déjà calculé. Pur. */
export function fichiersDuDossier(d: DossierProposition, livrables: readonly LivrableDemande[], titre: string): FichierProduit[] {
  const f: FichierProduit[] = [];
  if (livrables.includes('plans')) {
    const pdf = pdfDesPlanches(d.planches.map((p) => ({ svg: p.svg, titre: p.libelle })), { titre: `${titre} — plans de principe`, bandeau: MENTION_PLANS_CLIENT });
    f.push({ livrable: 'plans', nature: 'pdf', nom: 'plans-de-principe.pdf', libelle: `Plans de principe cotés (${d.planches.length} planche${d.planches.length > 1 ? 's' : ''})`, octets: pdf.octets });
    const enc = new TextEncoder();
    for (const p of d.planches) {
      f.push({ livrable: 'plans', nature: 'svg', nom: p.fichier, libelle: p.libelle, octets: enc.encode(p.svg), ...(p.libelle === 'Plan de masse' ? {} : { niveau: p.niveau }) });
    }
  }
  if (livrables.includes('dpgf')) {
    f.push({ livrable: 'dpgf', nature: 'xlsx', nom: 'dpgf.xlsx', libelle: 'DPGF détaillée (classeur Excel)', octets: classeurDpgf(d.dpgf, { titre, constats: d.constats, chiffrage: d.chiffrage }) });
  }
  return f;
}

/**
 * Proposition de M07 (lue SANS confiance) → dossier + fichiers des livrables demandés. Refus motivés (jamais de valeur
 * supposée) : proposition illisible, plusieurs parcelles, au-delà de 40 logements / 7 niveaux, dessin impossible.
 */
export function produireLivrables(entree: { readonly proposition: unknown; readonly livrables: readonly LivrableDemande[]; readonly emisLe: string }): ResultatProduction {
  const p = lirePropositionMission(entree.proposition);
  if (!p) return { ok: false, raison: 'proposition de maquette (M07) illisible' };
  const livrables = LIVRABLES_DEMANDABLES.filter((x) => entree.livrables.includes(x));
  if (!livrables.length) return { ok: false, raison: 'aucun livrable demandé' };
  if (!/^\d{4}-\d{2}-\d{2}/.test(entree.emisLe)) return { ok: false, raison: 'date d’émission illisible' };
  // Pas de réunion des parcelles côté serveur (turf non chargé ici, décision D6 de PLANS-MOTEUR-1) : refus motivé.
  const r = dossierDepuisProposition(p, { emisLe: entree.emisLe });
  if (!r.ok) return { ok: false, raison: r.raison };
  const d0 = r.dossier;
  const d: DossierProposition = {
    ...d0,
    chiffrage: { ...d0.chiffrage, non_chiffres: d0.chiffrage.non_chiffres.map(sansStudio) },
    constats: d0.constats.map(sansStudio),
  };
  const titre = p.titre.slice(0, 160);
  const planches = d.planches.map((x) => ({ libelle: x.libelle, fichier: sansExtension(x.fichier), format: `${x.largeurMm} × ${x.hauteurMm} mm` }));
  return {
    ok: true,
    production: {
      version: VERSION_PRODUCTION_PLANS, empreinte: d.empreinte, titre, departement: d.departement,
      bilan: {
        logements: d.bilan.logements_places, niveaux: d.bilan.niveaux, shab_m2: d.bilan.shab_m2, sdp_approchee_m2: d.bilan.sdp_approchee_m2,
        emprise_m2: d.bilan.emprise_m2, surface_parcelle_m2: d.bilan.surface_parcelle_m2, recul_min_mesure_m: d.bilan.recul_min_mesure_m,
      },
      chiffrage: d.chiffrage,
      dpgf: { lignes: d.dpgf.lignesChiffrees + d.dpgf.lignesARenseigner, lignes_a_renseigner: d.dpgf.lignesARenseigner, complet: d.dpgf.complet, date_valeur: d.dpgf.dateValeur, coefficient_regional: d.dpgf.coefficientRegional },
      planches, fichiers: fichiersDuDossier(d, livrables, titre), constats: d.constats,
      mentions: [MENTION_PLANS_CLIENT, MENTION_CHIFFRAGE_CLIENT, d.mention],
    },
  };
}
