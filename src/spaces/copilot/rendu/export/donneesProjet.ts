// src/spaces/copilot/rendu/export/donneesProjet.ts
// =============================================================================
// DOSSIER-BANQUE-1 — Données d'un projet DÉJÀ produites par Mimmoza dans la conversation, rassemblées pour le dossier
// banque et la brochure. Aucune nouvelle donnée, aucun calcul : on relit les sorties d'outils et les blocs validés.
//   · urbanisme : sortie de `synthese_urbanisme` (parcelle, bloc « contraintes réglementaires » construit par le code)
//                 ou bloc `contraintes_reglementaires` d'un message ;
//   · marché    : bloc `etude_marche` (sortie de `get_dvf_comparables` adaptée par adaptateurs/marche.ts, ou bloc) ;
//   · bilan     : sortie du moteur de bilan unique en mode programme (`calculer_bilan_financier`, BILAN-2), complète ou
//                 partielle ; à défaut, bloc `synthese_financiere` (ex. `projet_bilan`). BANQUE-MOTEUR-FRONT-1 : les champs
//                 BANQUE-MOTEUR-1 (`data.tresorerie`, `data.postes_a_chiffrer`, `data.appels_fonds_vefa`,
//                 `affichage.tresorerie_mensuelle`) sont relus quand ils sont présents, ignorés sinon ;
//   · visuels   : images des blocs `galerie_images` et `galerie_variantes` (fichiers réels du projet) ;
//   · proximité : sortie de `get_equipements_proches` (BPE INSEE), seulement si la recherche est centrée sur la parcelle
//                 ou un point (BROCHURE-2 ; une recherche au centre de la commune ne décrit pas le terrain).
// La donnée la plus RÉCENTE de chaque nature l'emporte (ordre des messages). Module PUR (testé par node --test).
// =============================================================================
import type {
  BlocContraintesReglementaires, BlocEtudeMarche, BlocSyntheseFinanciere, ImageProjet,
} from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { validerBloc } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { extraireRendus, type MessageSource } from '../extraction.ts';
import { etudeMarcheDepuisDvf } from '../adaptateurs/marche.ts';

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Hypothèse du bilan programme (`hypotheses_detail`). */
export interface HypotheseBilan { readonly cle: string; readonly libelle: string; readonly valeur: number | string; readonly unite: string; readonly provenance: string; readonly source: string }
/** Défaut du moteur appliqué (`hypotheses_moteur_par_defaut`). */
export interface DefautMoteur { readonly libelle: string; readonly valeur: number | string | null; readonly unite: string; readonly source: string }
export interface ProgrammeBilan {
  readonly sdp_m2: number; readonly ratio_shab_sdp: number; readonly shab_m2: number; readonly logements: number; readonly surface_moyenne_logement_m2: number;
  readonly logements_lls: number; readonly shab_lls_m2: number; readonly logements_libres: number; readonly shab_libre_m2: number;
}
export interface ScenarioBilan { readonly label: string; readonly recettes_eur: number; readonly cout_total_eur: number; readonly resultat_eur: number; readonly marge_sur_ca_pct: number; readonly ecart_resultat_base_eur: number }

/** Sortie du bilan programme (`calculer_bilan_financier`, BILAN-2) : champs relus, tous facultatifs sauf l'état. */
export interface BilanProjet {
  /** `complet` : bilan calculé ; `partiel` : données manquantes (aucun montant) ; `bloquant` : LLS sans prix. */
  readonly etat: 'complet' | 'partiel';
  readonly titre: string | null;
  readonly source: string | null;
  readonly calculeLe: string | null;
  readonly programme: ProgrammeBilan | null;
  readonly recettes: readonly { readonly libelle: string; readonly tva_pct: number | null; readonly montant_ht_eur: number; readonly montant_ttc_eur: number | null; readonly formule: string }[];
  readonly postes: readonly { readonly label: string; readonly montant_eur: number; readonly formule: string }[];
  readonly totauxSections: Readonly<Record<string, number>>;
  readonly caHt: number | null;
  readonly caTtc: number | null;
  readonly tvaCollectee: number | null;
  readonly coutTotal: number | null;
  readonly resultat: number | null;
  readonly margePct: number | null;
  readonly seuilCaHt: number | null;
  readonly prixEquilibreM2Ht: number | null;
  readonly prixEquilibreLibreM2: number | null;
  readonly fondsPropres: number | null;
  readonly margeCiblePct: number | null;
  readonly scenarios: readonly ScenarioBilan[];
  readonly hypotheses: readonly HypotheseBilan[];
  readonly defautsMoteur: readonly DefautMoteur[];
  readonly reserves: readonly string[];
  readonly manques: readonly string[];
  readonly question: string | null;
  /** BANQUE-TRESORERIE-1 : données d'entrée de l'outil (`chiffres_entree`), pour rejouer la trésorerie du moteur. */
  readonly chiffresEntree?: Readonly<Record<string, unknown>> | null;
  /**
   * BANQUE-MOTEUR-FRONT-1 — champs de la sortie BANQUE-MOTEUR-1, présents SEULEMENT quand la sortie les porte (clés
   * absentes sinon : objet identique à avant). `tresorerieOutil` : `data.tresorerie` (indicateurs compacts du moteur) ;
   * `tresorerieMensuelleOutil` : `affichage.tresorerie_mensuelle` (mois du moteur au centime, hors `data`) ;
   * `postesAChiffrer` : `data.postes_a_chiffrer` ; `appelsFondsVefa` : `data.appels_fonds_vefa`. Champ illisible = absent.
   */
  readonly tresorerieOutil?: TresorerieOutil;
  readonly tresorerieMensuelleOutil?: TresorerieMensuelleOutil;
  readonly postesAChiffrer?: readonly PosteAChiffrerOutil[];
  readonly appelsFondsVefa?: AppelsFondsVefaOutil;
  /**
   * BANQUE-COHERENCE-1 — bilan PARTIEL seulement (pré-dossier) : provenance de chaque hypothèse lue dans les textes
   * `data.hypotheses` (« Libellé : valeur — donnée utilisateur » ou « … — [H] … »), clé = libellé. La sortie partielle ne
   * porte pas `hypotheses_detail` : sans ce champ, la SDP saisie était sourcée « calcul Mimmoza ». Absent : inchangé.
   */
  readonly provenancesTexte?: Readonly<Record<string, 'utilisateur' | 'defaut'>>;
}

/** BANQUE-COHERENCE-1 : « Libellé : valeur — source » → provenance (donnée utilisateur / [H]) ; autres sources ignorées. Pure. */
export function provenancesDepuisTextes(v: unknown): Record<string, 'utilisateur' | 'defaut'> {
  const out: Record<string, 'utilisateur' | 'defaut'> = {};
  for (const x of Array.isArray(v) ? v : []) {
    if (typeof x !== 'string') continue;
    const i = x.indexOf(' : '), j = x.indexOf(' — ', i + 3);
    if (i <= 0 || j < 0) continue;
    const libelle = x.slice(0, i).trim(), source = x.slice(j + 3).trim();
    if (/^donnée (de l’)?utilisateur\b/.test(source)) out[libelle] = 'utilisateur';
    else if (/^\[H\]/.test(source)) out[libelle] = 'defaut';
  }
  return out;
}

/* ───────────── BANQUE-MOTEUR-FRONT-1 : sortie BANQUE-MOTEUR-1 (types locaux, lecture stricte) ───────────── */

export interface TriOutil { readonly valeur_pct: number | null; readonly motif: string | null }
/** `data.tresorerie` : montants à l'euro, TRI à 0,01 point (tresorerieCompacte de BANQUE-MOTEUR-1). */
export interface TresorerieOutil {
  readonly base: string | null;
  /** Dernier rang de mois du calcul (indicateur `dureeOperationMois` du moteur : N, soit N + 1 mois de trésorerie). */
  readonly duree_operation_mois: number;
  readonly besoin_max_tresorerie_eur: number;
  readonly credit_max_encours_eur: number;
  readonly fonds_propres_apportes_eur: number;
  readonly tirages_credit_cumules_eur: number;
  readonly frais_financiers_eur: number;
  readonly interets_eur: number;
  readonly tri_operation: TriOutil;
  readonly tri_fonds_propres: TriOutil;
}
export const CLES_MOIS_OUTIL = [
  'mois', 'encaissements', 'decaissementsOperation', 'fluxOperation', 'cumulOperation', 'fraisFinanciers', 'interets', 'apportFondsPropres',
  'tirageCredit', 'remboursementCredit', 'encoursCredit', 'distributionFondsPropres', 'tresorerieFinDeMois', 'ventesCumuleesPct', 'avancementTravauxPct',
] as const;
export const CLES_NATURES_OUTIL = ['foncier', 'travaux', 'honoraires', 'taxes', 'commercial', 'structure'] as const;
/** Un mois de `affichage.tresorerie_mensuelle` (mêmes champs que MoisTresorerie du moteur, au centime). */
export type MoisTresorerieOutil = { readonly [K in (typeof CLES_MOIS_OUTIL)[number]]: number } & {
  readonly date: string | null;
  readonly decaissementsParNature: Readonly<Record<(typeof CLES_NATURES_OUTIL)[number], number>> | null;
};
export interface TresorerieMensuelleOutil { readonly mois: readonly MoisTresorerieOutil[] }
export interface PosteAChiffrerOutil { readonly cle: string; readonly libelle: string; readonly motif: string }
export interface ControleVefaOutil { readonly jalon: 'fondations' | 'hors_eau' | 'achevement'; readonly plafond_pct: number; readonly part_max_pct: number | null; readonly tenu: boolean | null }
export interface AppelsFondsVefaOutil {
  readonly mode: 'avancement' | 'jalons';
  readonly jalons_indisponibles: string | null;
  readonly jalons_pct_duree_travaux: { readonly fondations: number; readonly hors_eau: number; readonly provenance: 'utilisateur' | 'reglage' } | null;
  readonly controles: readonly ControleVefaOutil[];
  readonly part_avant_fondations_max_pct: number | null;
  readonly plafonds_tenus: boolean | null;
  readonly reference: string;
}

const triOutil = (v: unknown): TriOutil | null => (estObj(v) && (v.valeur_pct === null || fini(v.valeur_pct)) ? { valeur_pct: v.valeur_pct as number | null, motif: txt(v.motif) } : null);

/** `data.tresorerie` → TresorerieOutil ; null si absent ou illisible (un seul champ manquant suffit). Pure. */
export function tresorerieOutilDepuis(v: unknown): TresorerieOutil | null {
  if (!estObj(v)) return null;
  const cles = ['duree_operation_mois', 'besoin_max_tresorerie_eur', 'credit_max_encours_eur', 'fonds_propres_apportes_eur', 'tirages_credit_cumules_eur', 'frais_financiers_eur', 'interets_eur'] as const;
  if (!cles.every((k) => fini(v[k]))) return null;
  const triO = triOutil(v.tri_operation), triF = triOutil(v.tri_fonds_propres);
  if (!triO || !triF) return null;
  return {
    base: txt(v.base), duree_operation_mois: v.duree_operation_mois as number, besoin_max_tresorerie_eur: v.besoin_max_tresorerie_eur as number,
    credit_max_encours_eur: v.credit_max_encours_eur as number, fonds_propres_apportes_eur: v.fonds_propres_apportes_eur as number,
    tirages_credit_cumules_eur: v.tirages_credit_cumules_eur as number, frais_financiers_eur: v.frais_financiers_eur as number, interets_eur: v.interets_eur as number,
    tri_operation: triO, tri_fonds_propres: triF,
  };
}

/** `affichage.tresorerie_mensuelle` → mois lus ; null si absent, vide ou un seul mois illisible. Pure. */
export function tresorerieMensuelleOutilDepuis(v: unknown): TresorerieMensuelleOutil | null {
  if (!estObj(v) || !Array.isArray(v.mois) || !v.mois.length) return null;
  const mois: MoisTresorerieOutil[] = [];
  for (const [t, m] of v.mois.entries()) {
    if (!estObj(m) || !CLES_MOIS_OUTIL.every((k) => fini(m[k])) || m.mois !== t) return null;
    const n = m.decaissementsParNature;
    const natures = estObj(n) && CLES_NATURES_OUTIL.every((k) => fini(n[k])) ? Object.fromEntries(CLES_NATURES_OUTIL.map((k) => [k, n[k] as number])) as MoisTresorerieOutil['decaissementsParNature'] : null;
    mois.push({ ...Object.fromEntries(CLES_MOIS_OUTIL.map((k) => [k, m[k] as number])), date: txt(m.date), decaissementsParNature: natures } as MoisTresorerieOutil);
  }
  return { mois };
}

/** `data.postes_a_chiffrer` → liste ; null si absent ou illisible (tableau vide = aucun poste à chiffrer). Pure. */
export function postesAChiffrerDepuis(v: unknown): PosteAChiffrerOutil[] | null {
  if (!Array.isArray(v) || !v.every((x) => estObj(x) && txt(x.cle) && txt(x.libelle) && txt(x.motif))) return null;
  return v.map((x) => ({ cle: txt(x.cle)!, libelle: txt(x.libelle)!, motif: txt(x.motif)! }));
}

/** `data.appels_fonds_vefa` → contrôle du moteur ; null si absent ou illisible. Pure. */
export function appelsFondsVefaDepuis(v: unknown): AppelsFondsVefaOutil | null {
  if (!estObj(v) || (v.mode !== 'avancement' && v.mode !== 'jalons') || !Array.isArray(v.controles) || !txt(v.reference)) return null;
  if (!(v.plafonds_tenus === null || typeof v.plafonds_tenus === 'boolean')) return null;
  const controles: ControleVefaOutil[] = [];
  for (const c of v.controles) {
    if (!estObj(c) || (c.jalon !== 'fondations' && c.jalon !== 'hors_eau' && c.jalon !== 'achevement') || !fini(c.plafond_pct)) return null;
    if (!(c.part_max_pct === null || fini(c.part_max_pct)) || !(c.tenu === null || typeof c.tenu === 'boolean')) return null;
    controles.push({ jalon: c.jalon, plafond_pct: c.plafond_pct, part_max_pct: c.part_max_pct as number | null, tenu: c.tenu as boolean | null });
  }
  const j = v.jalons_pct_duree_travaux;
  const jalons = estObj(j) && fini(j.fondations) && fini(j.hors_eau) && (j.provenance === 'utilisateur' || j.provenance === 'reglage')
    ? { fondations: j.fondations, hors_eau: j.hors_eau, provenance: j.provenance as 'utilisateur' | 'reglage' } : null;
  return {
    mode: v.mode, jalons_indisponibles: txt(v.jalons_indisponibles), jalons_pct_duree_travaux: jalons, controles,
    part_avant_fondations_max_pct: fini(v.part_avant_fondations_max_pct) ? v.part_avant_fondations_max_pct : null,
    plafonds_tenus: v.plafonds_tenus as boolean | null, reference: txt(v.reference)!,
  };
}

/** Champs BANQUE-MOTEUR-1 d'une sortie complète : seulement ceux qui sont présents ET lisibles (sinon aucun champ). Pure. */
function champsMoteur1(output: Record<string, unknown>, d: Record<string, unknown>) {
  const tr = tresorerieOutilDepuis(d.tresorerie);
  const tm = estObj(output.affichage) ? tresorerieMensuelleOutilDepuis(output.affichage.tresorerie_mensuelle) : null;
  const pc = postesAChiffrerDepuis(d.postes_a_chiffrer);
  const av = appelsFondsVefaDepuis(d.appels_fonds_vefa);
  return { ...(tr ? { tresorerieOutil: tr } : {}), ...(tm ? { tresorerieMensuelleOutil: tm } : {}), ...(pc ? { postesAChiffrer: pc } : {}), ...(av ? { appelsFondsVefa: av } : {}) };
}

export interface ParcelleProjet { readonly idu: string | null; readonly commune: string | null; readonly insee: string | null; readonly surfaceM2: number | null }

/** BROCHURE-2 : équipement le plus proche d'une catégorie (BPE), tel que renvoyé par l'outil. */
export interface EquipementProche { readonly categorie: string; readonly nom: string | null; readonly distanceM: number }
export interface EquipementsProjet { readonly source: string; readonly millesime: string | null; readonly rayonM: number | null; readonly plusProches: readonly EquipementProche[] }

export interface DonneesProjet {
  readonly titre: string | null;
  readonly parcelle: ParcelleProjet | null;
  readonly urbanisme: BlocContraintesReglementaires | null;
  readonly urbanismeSources: readonly { readonly nom: string; readonly date: string | null }[];
  readonly urbanismeMention: string | null;
  readonly marche: BlocEtudeMarche | null;
  readonly bilan: BilanProjet | null;
  /** Repli quand aucun bilan programme : synthèse financière d'un message (montants du moteur, sans détail). */
  readonly syntheseFinanciere: BlocSyntheseFinanciere | null;
  readonly visuels: readonly ImageProjet[];
  /** BROCHURE-2 : équipements à proximité (BPE), facultatif. */
  readonly equipements?: EquipementsProjet | null;
  /**
   * MISSION-CARTE-3 : programme théorique d'une mission à la carte (module M06, moteur unique), transmis par les modules
   * documents M17 / M18 (`projet_mission`). Sert seulement quand aucun bilan programme ne donne le sien.
   */
  readonly programme?: ProgrammeBilan | null;
  /**
   * M17-RESERVE-1 : présent SEULEMENT quand le dossier banque de la mission a été assemblé sans étude de faisabilité
   * (M06 non livré, programme déclaré par le porteur) — `reserve` est dite en tête et sur chaque document. Absent : rendu d'avant.
   */
  readonly programmeNonVerifie?: { readonly raison: string; readonly reserve: string };
}

export const PROJET_VIDE: DonneesProjet = Object.freeze({
  titre: null, parcelle: null, urbanisme: null, urbanismeSources: [], urbanismeMention: null, marche: null, bilan: null, syntheseFinanciere: null, visuels: [],
});

const tableau = <T,>(v: unknown, garde: (x: Record<string, unknown>) => boolean): T[] => (Array.isArray(v) ? v.filter((x) => estObj(x) && garde(x)) as T[] : []);

/** Sortie de `calculer_bilan_financier` en mode programme → BilanProjet ; null si autre mode ou illisible. Pure. */
export function bilanDepuisSortie(output: unknown, calculeLe: string | null = null): BilanProjet | null {
  if (!estObj(output) || !estObj(output.data)) return null;
  const d = output.data;
  const statut = output.status;
  const prog = estObj(d.programme) && fini(d.programme.sdp_m2) && fini(d.programme.shab_m2) ? d.programme as unknown as ProgrammeBilan : null;
  const source = txt(output.source);
  if (statut === 'ok' && d.kind === 'chat_bilan_vente_v1' && d.mode === 'programme' && [d.recettes_eur, d.cout_total_eur, d.resultat_eur].every(fini)) {
    return {
      etat: 'complet', titre: txt(d.titre), source, calculeLe, programme: prog,
      recettes: tableau(d.recettes_detail, (x) => typeof x.libelle === 'string' && fini(x.montant_ht_eur)),
      postes: tableau(d.postes, (x) => typeof x.label === 'string' && fini(x.montant_eur)),
      totauxSections: estObj(d.totaux_sections_eur) ? Object.fromEntries(Object.entries(d.totaux_sections_eur).filter(([, v]) => fini(v))) as Record<string, number> : {},
      caHt: d.recettes_eur as number, caTtc: fini(d.recettes_ttc_eur) ? d.recettes_ttc_eur : null, tvaCollectee: fini(d.tva_collectee_eur) ? d.tva_collectee_eur : null,
      coutTotal: d.cout_total_eur as number, resultat: d.resultat_eur as number, margePct: fini(d.marge_sur_ca_pct) ? d.marge_sur_ca_pct : null,
      seuilCaHt: fini(d.seuil_equilibre_recettes_eur) ? d.seuil_equilibre_recettes_eur : null,
      prixEquilibreM2Ht: fini(d.prix_equilibre_m2_eur) ? d.prix_equilibre_m2_eur : null,
      prixEquilibreLibreM2: fini(d.prix_equilibre_libre_m2_eur) ? d.prix_equilibre_libre_m2_eur : null,
      fondsPropres: fini(d.fonds_propres_eur) ? d.fonds_propres_eur : null, margeCiblePct: fini(d.marge_cible_pct) ? d.marge_cible_pct : null,
      scenarios: tableau(d.scenarios, (x) => typeof x.label === 'string' && fini(x.resultat_eur)),
      hypotheses: tableau(d.hypotheses_detail, (x) => typeof x.libelle === 'string'),
      defautsMoteur: tableau(d.hypotheses_moteur_par_defaut, (x) => typeof x.libelle === 'string'),
      reserves: Array.isArray(d.reserves) ? d.reserves.filter((x): x is string => typeof x === 'string') : [],
      manques: [], question: txt(d.question_unique),
      chiffresEntree: estObj(d.chiffres_entree) ? d.chiffres_entree : null,
      ...champsMoteur1(output, d),
    };
  }
  // Partiel (BILAN-2) : manques et question, programme éventuel ; AUCUN montant repris.
  if (statut === 'partial' && Array.isArray(d.missing)) {
    return {
      etat: 'partiel', titre: txt(d.titre), source, calculeLe, programme: prog, recettes: [], postes: [], totauxSections: {},
      caHt: null, caTtc: null, tvaCollectee: null, coutTotal: null, resultat: null, margePct: null, seuilCaHt: null, prixEquilibreM2Ht: null,
      prixEquilibreLibreM2: null, fondsPropres: null, margeCiblePct: null, scenarios: [], hypotheses: [], defautsMoteur: [],
      reserves: Array.isArray(d.reserves) ? d.reserves.filter((x): x is string => typeof x === 'string') : [],
      manques: d.missing.filter((x): x is string => typeof x === 'string'), question: txt(d.question_unique),
      ...(Array.isArray(d.hypotheses) && d.hypotheses.length ? { provenancesTexte: provenancesDepuisTextes(d.hypotheses) } : {}),
    };
  }
  return null;
}

/**
 * BROCHURE-2 — sortie de `get_equipements_proches` → équipement le plus proche de chaque catégorie. null si erreur, vide,
 * ou recherche au centre de la commune (distances sans rapport avec le terrain). Aucune donnée ajoutée. Pure.
 */
export function equipementsDepuisSortie(output: unknown): EquipementsProjet | null {
  if (!estObj(output) || output.status !== 'ok' || !estObj(output.data)) return null;
  const d = output.data;
  if (d.empty === true || (d.precision !== 'parcelle' && d.precision !== 'point') || !estObj(d.plus_proche_par_categorie)) return null;
  const plusProches = Object.entries(d.plus_proche_par_categorie)
    .filter(([cat, v]) => cat.trim() && cat !== 'Non catégorisé' && estObj(v) && fini(v.distance_m) && v.distance_m >= 0)
    .map(([cat, v]) => ({ categorie: cat.trim(), nom: txt((v as Record<string, unknown>).nom), distanceM: (v as Record<string, unknown>).distance_m as number }));
  if (!plusProches.length) return null;
  const src = txt(d.source) ?? 'Base Permanente des Équipements (INSEE)';
  return { source: src.replace(/\s+via\s+OpenDataSoft$/i, ''), millesime: txt(d.millesime), rayonM: fini(d.rayon_m) ? d.rayon_m : null, plusProches };
}

const CHAMPS_PROGRAMME = ['sdp_m2', 'ratio_shab_sdp', 'shab_m2', 'logements', 'surface_moyenne_logement_m2', 'logements_lls', 'shab_lls_m2', 'logements_libres', 'shab_libre_m2'] as const;

/**
 * MISSION-CARTE-3 — sortie de l'outil `mission_carte` → parcelle et programme de la mission (`data.projet_mission`, émis
 * SEULEMENT quand le dossier banque M17 ou la brochure M18 a été livré). null sinon ou si illisible. Pure.
 */
export function projetMissionDepuisSortie(output: unknown, calculeLe: string | null = null): { parcelle: ParcelleProjet; programme: ProgrammeBilan | null; bilan?: BilanProjet; programmeNonVerifie?: { raison: string; reserve: string } } | null {
  if (!estObj(output) || output.status !== 'ok' || !estObj(output.data) || !estObj(output.data.projet_mission)) return null;
  const pm = output.data.projet_mission;
  if (pm.version !== 1 || !estObj(pm.parcelle) || !txt(pm.parcelle.idu)) return null;
  const p = pm.parcelle;
  const parcelle: ParcelleProjet = { idu: txt(p.idu), commune: txt(p.commune), insee: txt(p.insee), surfaceM2: fini(p.surfaceM2) ? p.surfaceM2 : null };
  const g = pm.programme;
  const programme = estObj(g) && CHAMPS_PROGRAMME.every((k) => fini(g[k])) && (g.sdp_m2 as number) > 0
    ? Object.fromEntries(CHAMPS_PROGRAMME.map((k) => [k, g[k]])) as unknown as ProgrammeBilan : null;
  // PARCOURS-INTEGRATION-8 : bilan COMPLET de M13 (bilan à rebours, foncier = charge foncière admissible), relu par la même
  // fonction que la sortie de calculer_bilan_financier ; un bilan partiel ou illisible est ignoré.
  const bilan = bilanDepuisSortie(pm.bilan, calculeLe);
  // M17-RESERVE-1 : programme déclaré, non vérifié par une étude de faisabilité (absent : sortie d'avant, mêmes clés).
  const pnv = estObj(pm.programme_non_verifie) && pm.programme_non_verifie.sans_m06 === true ? pm.programme_non_verifie : null;
  const raison = pnv ? txt(pnv.raison_m06) : null, reserve = pnv ? txt(pnv.reserve) : null;
  return { parcelle, programme, ...(bilan && bilan.etat === 'complet' ? { bilan } : {}), ...(raison && reserve ? { programmeNonVerifie: { raison, reserve } } : {}) };
}

/** Message de la conversation, tel que conservé par le chat (réduit à ce qui est lu). */
export interface MessageProjet extends MessageSource {
  /** BROCHURE-2 : identifiant du message (clé locale des compléments de la brochure). */
  readonly id?: string;
  readonly createdAt?: string;
  readonly toolCalls?: readonly { readonly id: string; readonly name: string; readonly status: string; readonly output?: unknown }[];
}

/** Rassemble les données du projet produites dans la conversation (jusqu'au message donné inclus). Pure. */
export function donneesProjetDepuisConversation(messages: readonly MessageProjet[]): DonneesProjet {
  let parcelle: ParcelleProjet | null = null;
  let urbanisme: BlocContraintesReglementaires | null = null;
  let urbanismeSources: { nom: string; date: string | null }[] = [];
  let urbanismeMention: string | null = null;
  let marche: BlocEtudeMarche | null = null;
  let bilan: BilanProjet | null = null;
  let synthese: BlocSyntheseFinanciere | null = null;
  let equipements: EquipementsProjet | null = null;
  let programmeMission: ProgrammeBilan | null = null;
  let programmeNonVerifie: { raison: string; reserve: string } | null = null;
  const visuels = new Map<string, ImageProjet>();
  for (const m of messages) {
    if (m.role !== 'assistant' || m.status === 'streaming') continue;
    for (const tc of m.toolCalls ?? []) {
      if (tc.status === 'running' || !estObj(tc.output)) continue;
      if (tc.name === 'synthese_urbanisme' && tc.output.status === 'ok' && estObj(tc.output.data)) {
        const d = tc.output.data;
        const p = estObj(d.parcelle) ? d.parcelle : {};
        parcelle = { idu: txt(p.idu), commune: txt(p.commune), insee: txt(p.code_insee), surfaceM2: fini(p.surface_m2) ? p.surface_m2 : null };
        const v = validerBloc(d.bloc_affichage);
        if (v.erreur === null && v.bloc.type === 'contraintes_reglementaires') urbanisme = v.bloc;
        urbanismeSources = tableau<Record<string, unknown>>(d.sources, (x) => typeof x.nom === 'string').map((x) => ({ nom: x.nom as string, date: txt(x.date) }));
        urbanismeMention = txt(d.mention);
      } else if (tc.name === 'get_dvf_comparables') {
        const b = etudeMarcheDepuisDvf({ id: tc.id, name: tc.name, status: tc.status, output: tc.output }, parcelle?.commune ?? undefined);
        if (b) marche = b;
      } else if (tc.name === 'mission_carte') {
        // MISSION-CARTE-3 : la parcelle vérifiée et le programme de la mission (dossier banque / brochure livrés).
        const pm = projetMissionDepuisSortie(tc.output, m.createdAt ?? null);
        if (pm) { parcelle = pm.parcelle; if (pm.programme) programmeMission = pm.programme; programmeNonVerifie = pm.programmeNonVerifie ?? null; }
        // PARCOURS-INTEGRATION-8 : le bilan de la mission (M13) compte comme un bilan complet (le plus récent l'emporte).
        if (pm?.bilan) bilan = pm.bilan;
      } else if (tc.name === 'get_equipements_proches') {
        const e = equipementsDepuisSortie(tc.output);
        if (e) equipements = e;
      } else if (tc.name === 'calculer_bilan_financier') {
        const b = bilanDepuisSortie(tc.output, m.createdAt ?? null);
        // Le plus récent des bilans COMPLETS l'emporte ; une demande de complément (partielle) ne remplace pas un bilan
        // complet déjà calculé, elle ne sert que s'il n'y en a pas.
        if (b && (b.etat === 'complet' || !bilan || bilan.etat !== 'complet')) bilan = b;
      }
    }
    for (const rendu of extraireRendus(m).rendus) {
      for (const b of rendu.blocs) {
        if (b.type === 'contraintes_reglementaires') urbanisme = b;
        else if (b.type === 'etude_marche') marche = b;
        else if (b.type === 'synthese_financiere') synthese = b;
        else if (b.type === 'galerie_images') for (const i of b.images) visuels.set(i.id, i);
        else if (b.type === 'galerie_variantes') for (const v of b.variantes) if (v.image) visuels.set(v.image.id, v.image);
      }
    }
  }
  const titre = bilan?.titre ?? urbanisme?.titre?.replace(/^Urbanisme\s*—\s*/, '') ?? null;
  return {
    titre, parcelle, urbanisme, urbanismeSources, urbanismeMention, marche, bilan, syntheseFinanciere: synthese, visuels: [...visuels.values()], equipements,
    ...(programmeMission ? { programme: programmeMission } : {}),
    ...(programmeNonVerifie ? { programmeNonVerifie } : {}),
  };
}

/** Le projet porte-t-il assez de matière pour un dossier (au moins une des trois études) ? */
export const projetExploitable = (d: DonneesProjet): boolean => !!(d.bilan || d.urbanisme || d.marche || d.syntheseFinanciere);
