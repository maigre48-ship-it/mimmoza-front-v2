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

import { lirePropositionMission, type PropositionMission } from '../../../src/lib/maquette3d/convergence.ts';
import {
  dossierDepuisProposition, LOGEMENTS_MAX_DOSSIER, NIVEAUX_MAX_DOSSIER, type ChiffrageParLot, type DossierProposition,
} from '../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { LIBELLES_PROVENANCE_PRIX, LIBELLES_SOURCE_QUANTITE, LIBELLES_STATUT, type Dpgf } from '../../../src/lib/bim/dpgf.ts';
import { pdfDesPlanches } from '../_shared/fichiers/pdfPlanches.ts';
import { classeurXlsx, type Cellule } from '../_shared/fichiers/xlsxSimple.ts';
// PLANS-MULTI-1 : MÊME réunion des parcelles que l'enveloppe d'urbanisme (M03, synthese_urbanisme) — pure, sans turf.
import { calculerUniteFonciere, MENTION_UF, type GeometrieUF } from '../_shared/mission-carte/unite-fonciere.ts';
// M09-M11-BIM-1 : maquette IFC (M09) et prédimensionnement de structure (M11), demandés SEULEMENT derrière leurs
// interrupteurs (logique.ts : COPILOT_MISSION_M09_IFC, COPILOT_MISSION_M11_STRUCTURE) ; non demandés : sortie d'avant.
import { ifcDepuisMaquette, NOM_FICHIER_IFC, RESERVE_IFC, type ResumeIfc } from '../../../src/lib/maquette3d-bim/ifcMaquette.ts';
import { controlerIfc } from '../../../src/lib/maquette3d-bim/ifcControle.ts';
import { predimensionner, type PredimStructure } from '../../../src/lib/maquette3d-bim/structureMaquette.ts';
import { libelleFeuille } from '../../../src/lib/maquette3d-bim/plancheSvg.ts';

export const VERSION_PRODUCTION_PLANS = 'mission-plans/1' as const;
export const MENTION_PLANS_CLIENT = 'Plans de principe — non contractuels, à reprendre par un architecte';
export const MENTION_CHIFFRAGE_CLIENT = 'Chiffrage estimatif au barème, précision ±20 %';
export { LOGEMENTS_MAX_DOSSIER, NIVEAUX_MAX_DOSSIER };

/** Ce que le module acheté demande : M08 → plans ; M12a → chiffrage (aucun fichier) ; M12b → chiffrage + dpgf. */
export type LivrableDemande = 'plans' | 'chiffrage' | 'dpgf';
export const LIVRABLES_DEMANDABLES: readonly LivrableDemande[] = ['plans', 'chiffrage', 'dpgf'];
/** M09-M11-BIM-1 : M09 → ifc (fichier IFC 4) ; M11 → structure (prédimensionnement, aucun fichier). */
export type LivrableBim = 'ifc' | 'structure';
export const LIVRABLES_BIM: readonly LivrableBim[] = ['ifc', 'structure'];

export type NatureFichier = 'pdf' | 'svg' | 'xlsx' | 'ifc';
export const MIME: Readonly<Record<NatureFichier, string>> = {
  pdf: 'application/pdf', svg: 'image/svg+xml', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  // Type accepté par le seau bim-livrables (migration bim10 : application/x-step, model/ifc).
  ifc: 'application/x-step',
};

export interface FichierProduit {
  readonly livrable: 'plans' | 'dpgf' | 'ifc';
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
  /** PLANS-MULTI-1 : présent SEULEMENT sur une unité foncière de plusieurs parcelles (une parcelle : champ absent). */
  readonly unite_fonciere?: { readonly parcelles: readonly string[]; readonly aire_contour_m2: number | null; readonly reserve: string };
  /** M09-M11-BIM-1 : présent SEULEMENT si `ifc` est demandé (contrôle de syntaxe passé : sinon refus, rien déposé). */
  readonly ifc?: ResumeIfc & { readonly valide: true; readonly guids: number; readonly reserve: string };
  /** M09-M11-BIM-1 : présent SEULEMENT si `structure` est demandé. */
  readonly structure?: PredimStructure;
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

// ── PLANS-MULTI-1 (18/12/2026) : unité foncière de plusieurs parcelles contiguës ──────────────────────────────────

/** Réserve portée par chaque livrable tiré d'une unité foncière (texte de reservesUnite, unite-fonciere.ts). */
export const RESERVE_PROPRIETAIRE_UF = `Une unité foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — ${MENTION_UF}.`;

export interface TerrainReuni {
  /** Contour réuni (limites communes retirées), Feature WGS84 passée au dessin à la place du MultiPolygon. */
  readonly geo: { readonly type: 'Feature'; readonly properties: { readonly idus: readonly string[] }; readonly geometry: GeometrieUF };
  readonly parcelles: readonly string[];
  readonly aire_contour_m2: number | null;
  readonly constat: string;
}

const m2Texte = (v: number) => `${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;

/**
 * Terrain d'une proposition à PLUSIEURS parcelles : union des contours du cadastre par calculerUniteFonciere — le MÊME
 * calcul que l'enveloppe d'urbanisme de M03 (synthese_urbanisme, unité « appliquée ») et que le récapitulatif de M01.
 * `terrain: null` : une seule parcelle (chemin d'avant, inchangé). Refus motivé (jamais de contour inventé) : contour
 * manquant, parcelles non contiguës (un simple coin commun ne suffit pas), contours non raccordables. Pur.
 * La zone du PLU n'est pas relue ici : copilot-chat ne demande les plans que si M03 a appliqué l'unité (même zone).
 */
export function terrainReuni(p: Pick<PropositionMission, 'parcelles' | 'parcelles_geo'>): { ok: true; terrain: TerrainReuni | null } | { ok: false; raison: string } {
  if (p.parcelles.length <= 1 && p.parcelles_geo.length <= 1) return { ok: true, terrain: null };
  const n = p.parcelles.length;
  if (p.parcelles_geo.length !== n) {
    return { ok: false, raison: `plusieurs parcelles : ${n} parcelle(s) désignée(s) mais ${p.parcelles_geo.length} contour(s) cadastral(aux) reçu(s) — le terrain ne peut pas être réuni, plans et DPGF non produits` };
  }
  const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
  // Chaque contour doit être celui d'une parcelle désignée, une fois chacune (M07 pose `properties.idu` sur chaque contour).
  const iduContour = p.parcelles_geo.map((g) => { const x = o(o(g).properties).idu; return typeof x === 'string' ? x.replace(/\s/g, '').toUpperCase() : null; });
  const designees = new Set(p.parcelles);
  if (designees.size !== n || (iduContour.every((x) => x !== null) && (new Set(iduContour).size !== n || iduContour.some((x) => !designees.has(x!))))) {
    return { ok: false, raison: 'plusieurs parcelles : les contours reçus ne correspondent pas une à une aux parcelles désignées — le terrain ne peut pas être réuni, plans et DPGF non produits' };
  }
  const entree = p.parcelles_geo.map((g, i) => {
    const f = o(g), geom = f.type === 'Feature' ? o(f.geometry) : f;
    return { idu: iduContour[i] ?? p.parcelles[i], contenance_m2: null, geometrie: (geom.type === 'Polygon' || geom.type === 'MultiPolygon' ? geom : null) as GeometrieUF | null };
  });
  const u = calculerUniteFonciere(entree);
  if (u.parcelles.length !== n) return { ok: false, raison: 'plusieurs parcelles : contours en double — le terrain ne peut pas être réuni, plans et DPGF non produits' };
  if (u.contigue === null) return { ok: false, raison: 'plusieurs parcelles : contour cadastral illisible pour au moins une parcelle — contiguïté non vérifiable, plans et DPGF non produits' };
  if (u.contigue === false) {
    return { ok: false, raison: `plusieurs parcelles NON contiguës d’après les contours du cadastre (${u.groupes.map((g) => g.join(' + ')).join(' | ')}${u.distance_min_groupes_m !== null ? `, ${String(u.distance_min_groupes_m).replace('.', ',')} m au plus près` : ''}) : pas d’unité foncière d’un seul tenant, plans et DPGF non produits` };
  }
  if (!u.geometrie) return { ok: false, raison: 'plusieurs parcelles : elles se touchent, mais leurs contours ne se raccordent pas en un contour unique — plans et DPGF non produits' };
  const parcelles = u.parcelles.map((x) => x.idu);
  const aire = u.aire_contours_m2;
  return {
    ok: true,
    terrain: {
      geo: { type: 'Feature', properties: { idus: parcelles }, geometry: u.geometrie }, parcelles, aire_contour_m2: aire,
      constat: `Terrain : unité foncière de ${parcelles.length} parcelles contiguës (${parcelles.join(' + ')}) réunies en un seul contour, limites communes retirées${aire !== null ? ` (${m2Texte(aire)} de contour)` : ''} — le même terrain que l’enveloppe d’urbanisme. ${RESERVE_PROPRIETAIRE_UF}`,
    },
  };
}

/**
 * Proposition de M07 (lue SANS confiance) → dossier + fichiers des livrables demandés. Refus motivés (jamais de valeur
 * supposée) : proposition illisible, parcelles non contiguës ou non réunissables, au-delà de 40 logements / 7 niveaux,
 * dessin impossible. PLANS-MULTI-1 : plusieurs parcelles contiguës → dessinées sur leur contour réuni (terrainReuni).
 */
export function produireLivrables(entree: {
  readonly proposition: unknown; readonly livrables: readonly (LivrableDemande | LivrableBim)[]; readonly emisLe: string;
  /** PLANS-ORIENTATION-1 : plans de niveau redressés (COPILOT_PLANS_REDRESSES=actif, lu par logique.ts) ; absent : comme avant. */
  readonly redresserPlans?: boolean;
  /** PLANCHES-FORMAT-1 : planches sur feuille ISO A (COPILOT_PLANCHES_FORMAT_ISO=actif, lu par logique.ts) ; absent : comme avant. */
  readonly formatIso?: boolean;
  /** BAREME-UNIQUE-2 (COPILOT_BAREME_ALIGNE) : quantitatif du collectif au périmètre du barème ; absent : d'avant. */
  readonly baremeAligne?: boolean;
}): ResultatProduction {
  const p = lirePropositionMission(entree.proposition);
  if (!p) return { ok: false, raison: 'proposition de maquette (M07) illisible' };
  const livrables = LIVRABLES_DEMANDABLES.filter((x) => entree.livrables.includes(x));
  const bim = LIVRABLES_BIM.filter((x) => entree.livrables.includes(x));
  if (!livrables.length && !bim.length) return { ok: false, raison: 'aucun livrable demandé' };
  if (!/^\d{4}-\d{2}-\d{2}/.test(entree.emisLe)) return { ok: false, raison: 'date d’émission illisible' };
  // PLANS-MULTI-1 : plusieurs parcelles → réunies par calculerUniteFonciere (même terrain que M03) ; une seule : inchangé.
  const t = terrainReuni(p);
  if (!t.ok) return { ok: false, raison: t.raison };
  const terrain = t.terrain;
  const r = dossierDepuisProposition(p, { emisLe: entree.emisLe, ...(terrain ? { reunir: () => terrain.geo } : {}), ...(entree.redresserPlans ? { redresserPlans: true } : {}), ...(entree.formatIso ? { formatIso: true } : {}), ...(entree.baremeAligne ? { baremeAligne: true } : {}) });
  if (!r.ok) return { ok: false, raison: r.raison };
  const d0 = r.dossier;
  const d: DossierProposition = {
    ...d0,
    chiffrage: { ...d0.chiffrage, non_chiffres: d0.chiffrage.non_chiffres.map(sansStudio) },
    constats: [...(terrain ? [terrain.constat] : []), ...d0.constats.map(sansStudio)],
  };
  const titre = p.titre.slice(0, 160);
  // M09-M11-BIM-1 : IFC de la MÊME maquette que les plans et la DPGF, contrôlé avant tout dépôt.
  let ifc: { fichier: FichierProduit; resume: NonNullable<Production['ifc']> } | null = null;
  if (bim.includes('ifc')) {
    let f: ReturnType<typeof ifcDepuisMaquette>;
    try {
      f = ifcDepuisMaquette(d.maquette, { empreinte: d.empreinte, emisLe: entree.emisLe, titre, reserves: terrain ? [RESERVE_PROPRIETAIRE_UF] : [] });
    } catch (e) {
      return { ok: false, raison: `maquette IFC non produite : ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}` };
    }
    const c = controlerIfc(f.texte, 'IFC4');
    if (!c.valide) return { ok: false, raison: `maquette IFC refusée par son contrôle de syntaxe (${c.controles_en_echec.slice(0, 3).join(' ; ')})`.slice(0, 400) };
    ifc = {
      fichier: { livrable: 'ifc', nature: 'ifc', nom: NOM_FICHIER_IFC, libelle: 'Maquette BIM (IFC 4)', octets: new TextEncoder().encode(f.texte) },
      resume: { ...f.resume, valide: true, guids: c.guids, reserve: RESERVE_IFC },
    };
  }
  // PLANCHES-FORMAT-1 : feuille ISO retenue → « A2 paysage, 1/100, 594 × 420 mm » (écrit tel quel dans le livrable M08).
  const planches = d.planches.map((x) => ({ libelle: x.libelle, fichier: sansExtension(x.fichier), format: x.feuille ? libelleFeuille(x.feuille) : `${x.largeurMm} × ${x.hauteurMm} mm` }));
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
      planches, fichiers: [...fichiersDuDossier(d, livrables, titre), ...(ifc ? [ifc.fichier] : [])], constats: d.constats,
      mentions: [MENTION_PLANS_CLIENT, MENTION_CHIFFRAGE_CLIENT, d.mention],
      ...(terrain ? { unite_fonciere: { parcelles: terrain.parcelles, aire_contour_m2: terrain.aire_contour_m2, reserve: RESERVE_PROPRIETAIRE_UF } } : {}),
      ...(ifc ? { ifc: ifc.resume } : {}),
      ...(bim.includes('structure') ? { structure: predimensionner(d.maquette) } : {}),
    },
  };
}
