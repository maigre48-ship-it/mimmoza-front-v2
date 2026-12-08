// src/spaces/copilot/rendu/export/donneesProjet.ts
// =============================================================================
// DOSSIER-BANQUE-1 — Données d'un projet DÉJÀ produites par Mimmoza dans la conversation, rassemblées pour le dossier
// banque et la brochure. Aucune nouvelle donnée, aucun calcul : on relit les sorties d'outils et les blocs validés.
//   · urbanisme : sortie de `synthese_urbanisme` (parcelle, bloc « contraintes réglementaires » construit par le code)
//                 ou bloc `contraintes_reglementaires` d'un message ;
//   · marché    : bloc `etude_marche` (sortie de `get_dvf_comparables` adaptée par adaptateurs/marche.ts, ou bloc) ;
//   · bilan     : sortie du moteur de bilan unique en mode programme (`calculer_bilan_financier`, BILAN-2), complète ou
//                 partielle ; à défaut, bloc `synthese_financiere` (ex. `projet_bilan`) ;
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
export function projetMissionDepuisSortie(output: unknown): { parcelle: ParcelleProjet; programme: ProgrammeBilan | null } | null {
  if (!estObj(output) || output.status !== 'ok' || !estObj(output.data) || !estObj(output.data.projet_mission)) return null;
  const pm = output.data.projet_mission;
  if (pm.version !== 1 || !estObj(pm.parcelle) || !txt(pm.parcelle.idu)) return null;
  const p = pm.parcelle;
  const parcelle: ParcelleProjet = { idu: txt(p.idu), commune: txt(p.commune), insee: txt(p.insee), surfaceM2: fini(p.surfaceM2) ? p.surfaceM2 : null };
  const g = pm.programme;
  const programme = estObj(g) && CHAMPS_PROGRAMME.every((k) => fini(g[k])) && (g.sdp_m2 as number) > 0
    ? Object.fromEntries(CHAMPS_PROGRAMME.map((k) => [k, g[k]])) as unknown as ProgrammeBilan : null;
  return { parcelle, programme };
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
        const pm = projetMissionDepuisSortie(tc.output);
        if (pm) { parcelle = pm.parcelle; if (pm.programme) programmeMission = pm.programme; }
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
  };
}

/** Le projet porte-t-il assez de matière pour un dossier (au moins une des trois études) ? */
export const projetExploitable = (d: DonneesProjet): boolean => !!(d.bilan || d.urbanisme || d.marche || d.syntheseFinanciere);
