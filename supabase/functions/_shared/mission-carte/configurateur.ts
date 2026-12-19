// supabase/functions/_shared/mission-carte/configurateur.ts
// =============================================================================
// CONFIG-1 — Configurateur de mission à la carte dans le chat (MISSION-A-LA-CARTE § 1.5, § 3.2, § 5.6 ; décisions § 8).
// -----------------------------------------------------------------------------
// Module PUR (aucune E/S, aucune horloge implicite), partagé par :
//   · le composant du chat `ConfigurateurMission.tsx` (cases à cocher, dépendances, total) ;
//   · l'outil de l'agent `mission_carte` (copilot-chat/agent/mission-carte.ts), derrière l'interrupteur
//     COPILOT_MISSION_CARTE=actif (ÉTEINT par défaut).
// Les prix viennent UNIQUEMENT du catalogue validé (`_shared/billing/catalogue.ts`, grille 2026-12-a) et le total
// UNIQUEMENT de `calculerDevisMission` (`_shared/billing/mission.ts`) : jamais du modèle, jamais du navigateur.
// =============================================================================

import {
  CODES_MODULES, MODULES_MISSION, PACKS_MISSION, VERSION_GRILLE, empreinteCatalogue, eurDepuisJetons, jetonsDepuisEur,
  moduleMission, packMission, prixModuleHT,
  type CodeModule, type CodePackMission, type GrilleMission, type GroupeModule, type ModuleMission,
} from '../billing/catalogue.ts';
import { calculerDevisMission, type DevisMission, type EtatProjetModule } from '../billing/mission.ts';
// MISSION-M07-1 (interrupteur COPILOT_MISSION_M07, éteint par défaut) : grille candidate 2026-12-c-m07 (M07 ouvert, prix inchangés).
import { grilleDeVersion } from '../billing/grille-m07.ts';
// FILM-L5-1 (interrupteur serveur COPILOT_MISSION_FILM, éteint par défaut) : grille candidate 2026-12-f (M07 + M15 ouverts).
import { CODE_M15, grilleFilmDeVersion } from '../billing/grille-film.ts';
// IMAGES-MISSION-1 (interrupteur serveur COPILOT_MISSION_IMAGES, éteint par défaut) : grille candidate 2026-12-g (M07 + M14).
import { CODE_M14, grilleImagesDeVersion } from '../billing/grille-images.ts';
import {
  CLE_VERSION_ATELIER_M07, RE_CLE_VERSION_ATELIER, RE_EMPREINTE_SCENARIO, encoderAction, lireAction,
  type ActionUtilisateur, type BlocConfigurateurMission, type ModuleImpossible,
} from '../conversation/blocs.ts';

// ── Interrupteur ─────────────────────────────────────────────────────────────

/** Secret de l'Edge Function. SEULE la valeur exacte « actif » allume le configurateur ; tout le reste l'éteint. */
export const INTERRUPTEUR_MISSION_CARTE = 'COPILOT_MISSION_CARTE';
export function missionCarteActive(lire: (cle: string) => string | undefined): boolean {
  return lire(INTERRUPTEUR_MISSION_CARTE) === 'actif';
}

// ── Catalogue lu par le configurateur ────────────────────────────────────────

export const PACK_PAR_DEFAUT: CodePackMission = 'faisabilite';
export const LIBELLES_GROUPE: Readonly<Record<GroupeModule, string>> = {
  terrain: 'Terrain', conception: 'Conception', economie: 'Économie', visuels: 'Visuels', documents: 'Documents',
};
export const ORDRE_GROUPES: readonly GroupeModule[] = ['terrain', 'conception', 'economie', 'visuels', 'documents'];

export const estCodeModule = (c: unknown): c is CodeModule => typeof c === 'string' && (CODES_MODULES as readonly string[]).includes(c);
const rang = (c: string) => (CODES_MODULES as readonly string[]).indexOf(c);
const trier = (codes: Iterable<CodeModule>): CodeModule[] => [...new Set(codes)].sort((a, b) => rang(a) - rang(b));

/**
 * MISSION-M07-1 : module lu dans une grille donnée (grille candidate) ; sans grille, le catalogue actif (comportement
 * d'avant, à l'identique). Toutes les fonctions ci-dessous prennent cette grille en DERNIER paramètre facultatif.
 */
const moduleDe = (code: string, grille?: GrilleMission): ModuleMission | undefined =>
  grille ? grille.modules.find((m) => m.code === code) : moduleMission(code);

/**
 * MISSION-M07-1 : grille du bloc (version + empreinte envoyées par le serveur). 2026-12-c-m07 si le bloc la désigne
 * exactement, sinon la grille active. Le navigateur n'a pas l'interrupteur : c'est le SERVEUR qui choisit la grille du
 * bloc et qui refuse, à la validation, une grille qu'il n'a pas ouverte.
 * FILM-L5-1 : 2026-12-f (M07 + M15 ouverts, prix inchangés) si le bloc la désigne exactement (version ET empreinte) ;
 * tout autre bloc garde la grille d'avant, à l'identique.
 */
export function grilleDuBloc(b: Pick<BlocConfigurateurMission, 'versionGrille' | 'empreinteCatalogue'>): GrilleMission {
  // IMAGES-MISSION-1 : 2026-12-g reconnue de même (version ET empreinte) ; tout autre bloc : résultat d'avant, identique.
  return grilleFilmDeVersion(b.versionGrille, b.empreinteCatalogue, true) ?? grilleImagesDeVersion(b.versionGrille, b.empreinteCatalogue, true)
    ?? grilleDeVersion(b.versionGrille, b.empreinteCatalogue, true);
}

// ── IMAGES-MISSION-1 : vues de M14 choisies au devis ─────────────────────────

/** Vues au plus par mission (une image du worker : 6 vues au plus, MAX_VUES_PAR_IMAGE). */
export const VUES_IMAGES_DEVIS_MAX = 6;
const RE_VUE = /^[a-z][a-z_]{1,39}$/;

/**
 * Le choix des vues est-il OBLIGATOIRE pour cette sélection ? Oui quand M14 est coché ET que le bloc propose des vues (le
 * serveur ne les envoie que si COPILOT_MISSION_IMAGES est allumé et M14 vendable).
 */
export function vuesImagesRequises(selection: readonly string[], b: Pick<BlocConfigurateurMission, 'vuesImages'>): boolean {
  return selection.includes(CODE_M14) && !!b.vuesImages?.length;
}
/** Vues cochées au départ : celles du bloc qui font partie de la liste proposée (ordre de la liste). */
export function vuesImagesParDefaut(b: Pick<BlocConfigurateurMission, 'vuesImages' | 'vuesImagesDefaut'>): string[] {
  const l = b.vuesImages ?? [];
  const d = b.vuesImagesDefaut ?? [];
  return l.filter((v) => d.includes(v.id)).map((v) => v.id).slice(0, VUES_IMAGES_DEVIS_MAX);
}
/** Liste de vues bien formée (identifiants du catalogue, 1 à 6, sans doublon) ou undefined. */
export function vuesImagesNettes(v: unknown): string[] | undefined {
  const l = Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(',').map((x) => x.trim()) : null;
  if (!l || l.length < 1 || l.length > VUES_IMAGES_DEVIS_MAX || l.some((x) => typeof x !== 'string' || !RE_VUE.test(x)) || new Set(l).size !== l.length) return undefined;
  return l as string[];
}
/**
 * Quantités du devis portées par la validation : M14 × (nombre de vues choisies) quand M14 est coché avec des vues ;
 * undefined sinon (devis d'avant : quantité 1, appel identique).
 */
export function quantitesDeValidation(v: Pick<ValidationMission, 'selection' | 'vuesImages'>): Partial<Record<CodeModule, number>> | undefined {
  const vues = vuesImagesNettes(v.vuesImages);
  return vues && v.selection.includes(CODE_M14) ? { [CODE_M14]: vues.length } : undefined;
}

/**
 * FILM-L5-1 — le choix du scénario du film est-il OBLIGATOIRE pour cette sélection ? Oui quand M15 est coché ET que le
 * bloc propose des scénarios (le serveur ne les envoie que si COPILOT_MISSION_FILM est allumé et M15 vendable).
 */
export function scenarioFilmRequis(selection: readonly string[], b: Pick<BlocConfigurateurMission, 'scenariosFilm'>): boolean {
  return selection.includes(CODE_M15) && !!b.scenariosFilm?.length;
}
/** Scénario proposé par défaut : celui que désigne le bloc s'il fait partie de la liste, sinon le premier ; null sans liste. */
export function scenarioFilmParDefaut(b: Pick<BlocConfigurateurMission, 'scenariosFilm' | 'scenarioFilmDefaut'>): string | null {
  const l = b.scenariosFilm ?? [];
  return l.find((s) => s.empreinte === b.scenarioFilmDefaut)?.empreinte ?? l[0]?.empreinte ?? null;
}
/** Empreinte de scénario bien formée (« sf1-xxxxxxxx ») ou undefined. */
export function empreinteScenarioNette(v: unknown): string | undefined {
  return typeof v === 'string' && RE_EMPREINTE_SCENARIO.test(v) ? v : undefined;
}

/**
 * FILM-PONT-ATELIER-1 (D-FM-2) — le choix de la VERSION DE L'ATELIER 3D à filmer est-il OBLIGATOIRE pour cette sélection ?
 * Oui quand M15 est coché ET que le bloc propose des versions (le serveur ne les envoie qu'interrupteur COPILOT_MISSION_FILM
 * allumé, M15 vendable et au moins une version enregistrée).
 */
// DÉCISION ALBÉ 11/12 (D-FPA-3) : UNE version de l'Atelier pour M14 et M15 dans une même mission → requise si l'un des deux
// est coché (le serveur n'envoie des versions que si l'un d'eux est vendable dans la grille du bloc).
export const MODULES_VERSION_ATELIER: readonly string[] = ['M14', CODE_M15];
export function versionAtelierRequise(selection: readonly string[], b: Pick<BlocConfigurateurMission, 'versionsAtelier'>): boolean {
  // PARCOURS-INTEGRATION-6 : seules les versions VISIBLES pour cette sélection comptent (l'entrée « M07 (à venir) » ne
  // l'est que si M07 est coché). Bloc sans cette entrée : calcul d'avant, identique.
  return MODULES_VERSION_ATELIER.some((c) => selection.includes(c)) && versionsAtelierVisibles(selection, b).length > 0;
}
export { CLE_VERSION_ATELIER_M07 };
/** Module dont la maquette devient une version de l'Atelier (PONT-M07-ATELIER-1). */
export const CODE_M07_VERSION_ATELIER = 'M07';
/**
 * PARCOURS-INTEGRATION-6 — versions proposées pour CETTE sélection : celles du bloc, sans l'entrée « Maquette produite par
 * M07 (à venir) » quand M07 n'est pas coché. Bloc sans cette entrée : la liste du bloc telle quelle. Pur.
 */
export function versionsAtelierVisibles<V extends { readonly cle: string }>(selection: readonly string[], b: { readonly versionsAtelier?: readonly V[] }): readonly V[] {
  const l = b.versionsAtelier ?? [];
  return selection.includes(CODE_M07_VERSION_ATELIER) ? l : l.filter((v) => v.cle !== CLE_VERSION_ATELIER_M07);
}
/** Version proposée par défaut : celle du bloc si elle est dans la liste, sinon la première (la plus récente), sinon null. */
export function versionAtelierParDefaut(b: Pick<BlocConfigurateurMission, 'versionsAtelier' | 'versionAtelierDefaut'>): string | null {
  const l = b.versionsAtelier ?? [];
  return l.find((v) => v.cle === b.versionAtelierDefaut)?.cle ?? l[0]?.cle ?? null;
}
export function cleVersionAtelierNette(v: unknown): string | undefined {
  // PARCOURS-INTEGRATION-6 : l'entrée « M07 (à venir) » (`va1-m07`) part aussi avec la validation ; le serveur la relit.
  return typeof v === 'string' && (RE_CLE_VERSION_ATELIER.test(v) || v === CLE_VERSION_ATELIER_M07) ? v : undefined;
}
/** Raison « impossible ici » de M15 quand le projet n'a aucune version enregistrée (≤ 200 caractères, contrat du bloc). */
export const RAISON_SANS_VERSION_ATELIER = 'aucune version enregistrée dans l’Atelier 3D pour ce projet : enregistrez d’abord une version dans l’Atelier 3D';
/** Consigne montrée sous M15 (et M14, D-PI5-2) « impossible ici » faute de version enregistrée (texte fixe, aucun lien externe). */
export const CONSIGNE_ATELIER_FILM = 'Ouvrez l’Atelier 3D (panneau Missions, onglet Conception), cliquez « Enregistrer cette version », puis demandez un nouveau devis à Mimmo.';
/** Consigne à montrer sous un module « impossible ici » (null : aucune). Pur. */
export function consigneModuleImpossible(code: string, raison: string | null): string | null {
  // PARCOURS-INTEGRATION-5B (D-PI5-2, D-FPA-3) : même consigne sous M14 (une seule version de l'Atelier pour M14 et M15).
  return MODULES_VERSION_ATELIER.includes(code) && raison === RAISON_SANS_VERSION_ATELIER ? CONSIGNE_ATELIER_FILM : null;
}

export type EtatOffreModule = 'disponible' | 'bientot' | 'impossible' | 'retire';
/** État d'un module dans CE configurateur : statut du catalogue, ou « impossible ici » (pré-vol). */
export function etatOffre(code: CodeModule, impossibles: readonly ModuleImpossible[] = [], grille?: GrilleMission): { etat: EtatOffreModule; raison: string | null } {
  const m = moduleDe(code, grille);
  if (!m || m.statutOffre === 'retire') return { etat: 'retire', raison: 'retiré de l’offre' };
  if (m.statutOffre === 'bientot') return { etat: 'bientot', raison: 'bientôt disponible' };
  const imp = impossibles.find((i) => i.code === code);
  return imp ? { etat: 'impossible', raison: imp.raison } : { etat: 'disponible', raison: null };
}
export const cochable = (code: CodeModule, impossibles: readonly ModuleImpossible[] = [], grille?: GrilleMission) => etatOffre(code, impossibles, grille).etat === 'disponible';

/** Prix d'UNE unité du module, en jetons, lu dans le catalogue (affichage ligne à ligne). */
export function prixModuleJetons(code: CodeModule, grille?: GrilleMission): number {
  const m = moduleDe(code, grille);
  return m ? jetonsDepuisEur(prixModuleHT(m, 1)) : 0;
}

/** Dépendances lisibles d'un module (une ligne sous le module). */
export function prerequis(code: CodeModule, grille?: GrilleMission): { obligatoires: CodeModule[]; substituables: { code: CodeModule; substitut: string }[]; conseillees: CodeModule[] } {
  const deps = moduleDe(code, grille)?.dependances ?? [];
  return {
    obligatoires: deps.filter((d) => d.sorte === 'obligatoire').map((d) => d.code),
    substituables: deps.filter((d) => d.sorte === 'substituable').map((d) => ({ code: d.code, substitut: d.substitut ?? '' })),
    conseillees: deps.filter((d) => d.sorte === 'conseillee').map((d) => d.code),
  };
}
export function phrasePrerequis(code: CodeModule, grille?: GrilleMission): string | null {
  const p = prerequis(code, grille);
  const lib = (c: CodeModule) => moduleDe(c, grille)?.libelle ?? c;
  const morceaux = [
    p.obligatoires.length ? `Exige : ${p.obligatoires.map(lib).join(', ')}` : '',
    p.substituables.length ? `Remplaçable : ${p.substituables.map((s) => `${lib(s.code)} (sinon ${s.substitut})`).join(', ')}` : '',
    p.conseillees.length ? `Conseillé : ${p.conseillees.map(lib).join(', ')}` : '',
  ].filter(Boolean);
  return morceaux.length ? morceaux.join(' · ') : null;
}

/** Modules d'un pack (codes), si le pack est disponible ; sinon liste vide. */
export function selectionDuPack(code: string): CodeModule[] {
  const p = packMission(code);
  if (!p || p.statutOffre !== 'disponible') return [];
  return trier(p.modules.map((l) => l.code));
}

// ── Cases à cocher et dépendances (règles 1 et 4 du § 3.2, déterministes) ─────

function amontsObligatoires(code: CodeModule, grille?: GrilleMission): CodeModule[] {
  return (moduleDe(code, grille)?.dependances ?? []).filter((d) => d.sorte === 'obligatoire').map((d) => d.code);
}
function fermetureAmont(code: CodeModule, acc = new Set<CodeModule>(), grille?: GrilleMission): Set<CodeModule> {
  for (const a of amontsObligatoires(code, grille)) if (!acc.has(a)) { acc.add(a); fermetureAmont(a, acc, grille); }
  return acc;
}

export interface Bascule {
  readonly selection: CodeModule[];
  /** Phrases d'explication (ajout d'un prérequis, retrait d'un module qui en dépendait), en français. */
  readonly messages: string[];
  /** Raison du refus (module non cochable) ; la sélection est alors inchangée. */
  readonly refus: string | null;
}

/**
 * Coche ou décoche un module. Cocher ajoute ses prérequis OBLIGATOIRES (avec leur prix, lu dans le catalogue) ; un
 * prérequis non disponible rend le module non cochable. Décocher retire aussi les modules cochés qui l'exigent.
 */
export function basculerModule(selection: readonly string[], code: string, coche: boolean, impossibles: readonly ModuleImpossible[] = [], grille?: GrilleMission): Bascule {
  const actuelle = trier(selection.filter(estCodeModule));
  if (!estCodeModule(code)) return { selection: actuelle, messages: [], refus: `Module inconnu : ${code}.` };
  const lib = (c: CodeModule) => moduleDe(c, grille)?.libelle ?? c;
  if (coche) {
    const e = etatOffre(code, impossibles, grille);
    if (e.etat !== 'disponible') return { selection: actuelle, messages: [], refus: `${lib(code)} : ${e.raison}.` };
    const amonts = [...fermetureAmont(code, undefined, grille)];
    const bloquant = amonts.find((a) => !cochable(a, impossibles, grille));
    if (bloquant) return { selection: actuelle, messages: [], refus: `${lib(code)} demande ${lib(bloquant)} (${etatOffre(bloquant, impossibles, grille).raison}).` };
    const ajoutes = trier(amonts.filter((a) => !actuelle.includes(a)));
    const messages = ajoutes.map((a) => `${lib(a)} ajouté (${prixModuleJetons(a, grille)} jetons) : ${lib(code)} en a besoin.`);
    return { selection: trier([...actuelle, code, ...ajoutes]), messages, refus: null };
  }
  const retires = actuelle.filter((c) => c !== code && fermetureAmont(c, undefined, grille).has(code));
  const messages = trier(retires).map((c) => `${lib(c)} retiré : il exige ${lib(code)}.`);
  return { selection: actuelle.filter((c) => c !== code && !retires.includes(c)), messages, refus: null };
}

// ── Devis (calcul par le CODE) ───────────────────────────────────────────────

/**
 * Devis d'une sélection. Seul l'état « impossible ici » est accepté de l'extérieur : il RETIRE un module, il ne baisse
 * jamais un prix (aucun « déjà fait », « réduit » ou « actualisation » venu d'un bloc : ces états ne viendront que du
 * pré-vol serveur, lot MC-3).
 */
export function devisDeSelection(selection: readonly string[], options: {
  maintenant: number; impossibles?: readonly ModuleImpossible[]; grille?: GrilleMission;
  /** IMAGES-MISSION-1 : quantité d'un module coché (M14 : nombre de vues) ; absent → quantité 1, calcul d'avant. */
  quantites?: Partial<Record<CodeModule, number>>;
  /** ORDRE-M12-M13-1 : dépendance substituable cochée = dépendance d'ordre (absent : calcul d'avant, identique). */
  ordreSubstituables?: boolean;
}): DevisMission {
  const etats: Partial<Record<CodeModule, EtatProjetModule>> = {};
  for (const i of options.impossibles ?? []) if (estCodeModule(i.code)) etats[i.code] = { etat: 'impossible', raison: i.raison };
  // MISSION-M07-1 : grille candidate → le devis porte SA version et SON empreinte ; sans grille : appel d'avant, identique.
  const g = options.grille;
  const q = options.quantites;
  return calculerDevisMission(trier(selection.filter(estCodeModule)).map((code) => (q?.[code] !== undefined ? { code, quantite: q[code] } : { code })), {
    maintenant: options.maintenant, etats, ...(options.ordreSubstituables ? { ordreSubstituables: true } : {}),
    // PARCOURS-INTEGRATION-7 (raccord TARIFS-ADMIN de main) : actes, abonnements et paramètres de la grille transmis, pour
    // que l'empreinte du devis soit celle de CETTE grille (une grille figée n'a ni abonnements ni paramètres).
    ...(g ? { catalogue: { modules: g.modules, packs: g.packs, version: g.version, actes: g.actes, abonnements: g.abonnements, parametres: g.parametres } } : {}),
  });
}

/** La grille du bloc est-elle celle du catalogue chargé ? (sinon : validation bloquée, nouveau devis à demander) */
export function grilleAJour(b: Pick<BlocConfigurateurMission, 'versionGrille' | 'empreinteCatalogue'>, grille?: GrilleMission): boolean {
  if (grille) return b.versionGrille === grille.version && b.empreinteCatalogue === empreinteCatalogue(grille);
  return b.versionGrille === VERSION_GRILLE && b.empreinteCatalogue === empreinteCatalogue();
}

export function blocConfigurateur(p: {
  missionId: string;
  titre: string;
  adresse?: string | null;
  selection?: readonly string[];
  impossibles?: readonly ModuleImpossible[];
  soldeJetons?: number | null;
  fictif?: boolean;
  statut?: 'proposition' | 'validee';
  /** MISSION-M07-1 : grille candidate (2026-12-c-m07) ; absente → grille active, bloc identique à avant. */
  grille?: GrilleMission;
}): BlocConfigurateurMission {
  const impossibles = (p.impossibles ?? []).filter((i) => estCodeModule(i.code));
  const depart = p.selection ?? selectionDuPack(PACK_PAR_DEFAUT);
  const selection = trier(depart.filter((c): c is CodeModule => estCodeModule(c) && cochable(c, impossibles, p.grille)));
  return {
    type: 'configurateur_mission',
    missionId: p.missionId,
    titre: p.titre,
    ...(p.adresse !== undefined ? { adresse: p.adresse } : {}),
    selection,
    ...(impossibles.length ? { impossibles } : {}),
    versionGrille: p.grille ? p.grille.version : VERSION_GRILLE,
    empreinteCatalogue: p.grille ? empreinteCatalogue(p.grille) : empreinteCatalogue(),
    ...(p.soldeJetons !== undefined ? { soldeJetons: p.soldeJetons } : {}),
    ...(p.fictif ? { fictif: true } : {}),
    statut: p.statut ?? 'proposition',
    resume: `Configurateur de mission : ${selection.length} module(s) coché(s) ; prix et total calculés par le catalogue Mimmoza.`,
  };
}

/** Groupes du configurateur, dans l'ordre d'affichage. */
export function modulesParGroupe(grille?: GrilleMission): { groupe: GroupeModule; libelle: string; modules: ModuleMission[] }[] {
  const modules = grille ? grille.modules : MODULES_MISSION;
  return ORDRE_GROUPES.map((g) => ({ groupe: g, libelle: LIBELLES_GROUPE[g], modules: modules.filter((m) => m.groupe === g) }))
    .filter((g) => g.modules.length > 0);
}
export const packsDisponibles = () => PACKS_MISSION.filter((p) => p.statutOffre === 'disponible');

// ── Validation explicite (action du composant → serveur) ──────────────────────

/** Ce que l'utilisateur a VU et CONFIRMÉ dans le bloc : le serveur le compare à son propre recalcul. */
export interface ValidationMission {
  readonly missionId: string;
  readonly selection: CodeModule[];
  readonly totalJetons: number;
  readonly versionGrille: string;
  readonly empreinteCatalogue: string;
  /**
   * MISSION-CARTE-2 : adresse du terrain affichée dans le configurateur (texte de l'utilisateur, ≤ 200 caractères).
   * Facultative ; elle ne change JAMAIS le devis (prix et total ne dépendent que de la sélection et de la grille).
   */
  readonly adresse?: string;
  /**
   * PARCOURS-MISSION-1 (PC-B, décision D-1) : prix de vente HT au m² habitable des logements neufs SAISI par
   * l'utilisateur au configurateur (facultatif, 1 000 à 50 000). Retenu par le bilan (M13) avant l'étude DVF et le repère
   * ECLN. Il ne change JAMAIS le devis.
   */
  readonly prixVenteHtM2?: number;
  /**
   * CARTE-FONCIER-1 (interrupteur serveur COPILOT_CARTE_PRIX_FONCIER, éteint par défaut ; le champ n'est montré que si le
   * bloc porte `foncier`) : prix d'acquisition du foncier en € HT SAISI (ou laissé prérempli) par l'utilisateur au
   * configurateur, facultatif. Repris par le bilan M13 comme foncier, comparé à la charge foncière admissible. Il ne change
   * JAMAIS le devis.
   */
  readonly prixAcquisitionEur?: number;
  /**
   * CARTE-PROGRAMME-1 (interrupteur serveur COPILOT_CARTE_PROGRAMME, éteint par défaut ; champs montrés seulement si le bloc
   * porte `programmeSouhaite`) : nombre de logements SOUHAITÉ (M06 coché), surface moyenne d'un logement en m² SHAB (citée
   * dans la conversation ; défaut du moteur 62 m² sinon) et marge cible en % du CA HT (M13 coché), facultatifs. M06 retient
   * le programme s'il tient dans l'enveloppe, M13 prend la marge cible. Ils ne changent JAMAIS le devis.
   */
  readonly logementsSouhaites?: number;
  readonly surfaceMoyenneM2?: number;
  readonly margeCiblePct?: number;
  /**
   * FILM-L5-1 : empreinte (« sf1-… ») du scénario du film CHOISI au configurateur, quand M15 est coché. Le serveur relit le
   * scénario complet par cette empreinte parmi ceux qu'il a proposés ; il ne change JAMAIS le devis.
   */
  readonly scenarioFilm?: string;
  /**
   * FILM-PONT-ATELIER-1 : clé (« va1-<conception>-v<n> ») de la version de l'Atelier 3D CHOISIE au configurateur, quand M15
   * est coché. Le serveur la relit parmi celles qu'il propose ; elle ne change JAMAIS le devis.
   */
  readonly versionAtelier?: string;
  /**
   * IMAGES-MISSION-1 : vues de M14 CHOISIES au configurateur (identifiants du catalogue des vues), quand M14 est coché.
   * Elles fixent la quantité de M14 au devis (une vue = une unité) ; le serveur les revérifie parmi celles qu'il propose.
   */
  readonly vuesImages?: string[];
}

/** PARCOURS-MISSION-1 : prix HT au m² saisi, entier de 1 000 à 50 000 ; undefined sinon (jamais corrigé ni estimé). */
export function prixSaisiNet(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[\s  .]/g, '').replace(',', '.')) : NaN;
  return Number.isFinite(n) && n >= 1000 && n <= 50000 ? Math.round(n) : undefined;
}

/**
 * CARTE-FONCIER-1 : prix d'acquisition du foncier en € HT, entier de 1 000 à 1 000 000 000 (espaces, points de milliers,
 * « € », « HT » et virgule décimale tolérés) ; undefined sinon (jamais corrigé ni estimé).
 */
export function prixFoncierNet(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v
    : typeof v === 'string' && /\d/.test(v) && /^[\d\s  .,€]*(?:HT)?[\s  ]*€?[\s  ]*$/i.test(v.trim())
      ? Number(v.replace(/HT/gi, '').replace(/[\s  .€]/g, '').replace(',', '.')) : NaN;
  return Number.isFinite(n) && n >= 1000 && n <= 1_000_000_000 ? Math.round(n) : undefined;
}
/** CARTE-PROGRAMME-1 : lit un nombre écrit à la française (« 12 », « 62,5 », « 10 % ») ; NaN sinon. */
function nombreFr(v: unknown, suffixe: RegExp): number {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !/\d/.test(v)) return NaN;
  const t = v.trim().replace(suffixe, '').replace(/[\s  ]/g, '').replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : NaN;
}
/** CARTE-PROGRAMME-1 : nombre de logements souhaité, entier de 1 à 999 ; undefined sinon (jamais corrigé ni estimé). */
export function logementsSouhaitesNet(v: unknown): number | undefined {
  const n = nombreFr(v, /logements?$/i);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : undefined;
}
/** CARTE-PROGRAMME-1 : surface moyenne d'un logement, 20 à 200 m² SHAB (une décimale) ; undefined sinon. */
export function surfaceMoyenneNet(v: unknown): number | undefined {
  const n = nombreFr(v, /m(?:²|2)(?:\s*SHAB)?$/i);
  return Number.isFinite(n) && n >= 20 && n <= 200 ? Math.round(n * 10) / 10 : undefined;
}
/** CARTE-PROGRAMME-1 : marge cible en % du CA HT, de 0,5 à 60 (deux décimales) ; undefined sinon. */
export function margeCibleNet(v: unknown): number | undefined {
  const n = nombreFr(v, /%$/);
  return Number.isFinite(n) && n >= 0.5 && n <= 60 ? Math.round(n * 100) / 100 : undefined;
}
/** CARTE-PROGRAMME-1 : nombre décimal à la française (« 62,5 », « 10 »), format fixe. */
export const decimalFr = (n: number): string => String(n).replace('.', ',');

/** CARTE-FONCIER-1 : montant en euros écrit à la française, format fixe (« 100 000 »), indépendant de l'ICU du moteur. */
export const eurosGroupes = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Adresse lisible (≤ 200 caractères, sans saut de ligne) ou undefined. */
function adresseNette(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const a = v.replace(/\s+/g, ' ').trim().slice(0, 200);
  return a || undefined;
}

/** Projet de repli de l'action quand la conversation n'a pas encore de projet (le serveur ne s'en sert pas). */
export const PROJET_SANS_PROJET = 'mission-sans-projet';

export function actionValidation(v: ValidationMission, projetId?: string): ActionUtilisateur {
  return {
    action: 'valider_mission',
    projetId: projetId ?? PROJET_SANS_PROJET,
    objet: { type: 'mission', id: v.missionId },
    contexte: {
      selection: trier(v.selection).join(','),
      total_jetons: v.totalJetons,
      version_grille: v.versionGrille,
      empreinte_catalogue: v.empreinteCatalogue,
      confirmation: 'explicite',
      ...(adresseNette(v.adresse) ? { adresse: adresseNette(v.adresse)! } : {}),
      ...(prixSaisiNet(v.prixVenteHtM2) !== undefined ? { prix_vente_ht_m2: prixSaisiNet(v.prixVenteHtM2)! } : {}),
      ...(prixFoncierNet(v.prixAcquisitionEur) !== undefined ? { prix_acquisition_eur: prixFoncierNet(v.prixAcquisitionEur)! } : {}),
      ...(logementsSouhaitesNet(v.logementsSouhaites) !== undefined ? { logements_souhaites: logementsSouhaitesNet(v.logementsSouhaites)! } : {}),
      ...(logementsSouhaitesNet(v.logementsSouhaites) !== undefined && surfaceMoyenneNet(v.surfaceMoyenneM2) !== undefined ? { surface_moyenne_m2: surfaceMoyenneNet(v.surfaceMoyenneM2)! } : {}),
      ...(margeCibleNet(v.margeCiblePct) !== undefined ? { marge_cible_pct: margeCibleNet(v.margeCiblePct)! } : {}),
      ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film: v.scenarioFilm! } : {}),
      ...(cleVersionAtelierNette(v.versionAtelier) ? { version_atelier: v.versionAtelier! } : {}),
      ...(vuesImagesNettes(v.vuesImages) ? { vues_images: vuesImagesNettes(v.vuesImages)!.join(',') } : {}),
    },
  };
}

/** Message envoyé au chat après la confirmation explicite (libellé lisible + bloc ```mimmoza-action``` masqué). */
export function messageValidation(v: ValidationMission, projetId?: string): string {
  // Format fixe (indépendant de l'ICU du moteur) : le message est relu par le serveur et par les tests.
  const total = `${v.totalJetons} jetons (${String(eurDepuisJetons(v.totalJetons)).replace('.', ',')} € HT)`;
  const prix = prixSaisiNet(v.prixVenteHtM2);
  // CARTE-FONCIER-1 : phrase ajoutée seulement quand un prix d'acquisition part avec la validation (sinon texte d'avant).
  const foncier = prixFoncierNet(v.prixAcquisitionEur);
  // CARTE-PROGRAMME-1 : phrases ajoutées seulement quand un programme souhaité / une marge cible part avec la validation.
  const lg = logementsSouhaitesNet(v.logementsSouhaites), sm = surfaceMoyenneNet(v.surfaceMoyenneM2), mc = margeCibleNet(v.margeCiblePct);
  const programme = `${lg !== undefined ? ` Nombre de logements souhaité : ${lg}${sm !== undefined ? ` (surface moyenne ${decimalFr(sm)} m² SHAB)` : ''}.` : ''}${mc !== undefined ? ` Marge cible : ${decimalFr(mc)} % du CA HT.` : ''}`;
  return encoderAction(actionValidation(v, projetId), `Je valide la mission : ${v.selection.length} module(s), ${total}.${prix !== undefined ? ` Mon prix de vente : ${String(prix).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} € HT/m² habitable.` : ''}${foncier !== undefined ? ` Prix d’acquisition du foncier : ${eurosGroupes(foncier)} € HT.` : ''}${programme}`);
}

/**
 * Lit la validation EXPLICITE portée par le message de l'utilisateur (serveur). null si le message n'en porte pas,
 * si l'action n'est pas `valider_mission`, ou si la confirmation explicite manque. Le modèle ne peut pas la fabriquer :
 * elle est lue dans le message reçu, pas dans les paramètres d'un outil.
 */
export function lireValidation(texteMessage: string): ValidationMission | null {
  if (typeof texteMessage !== 'string' || !texteMessage.includes('```mimmoza-action')) return null;
  const { action } = lireAction(texteMessage);
  if (!action || action.action !== 'valider_mission' || action.objet.type !== 'mission') return null;
  const c = action.contexte ?? {};
  if (c.confirmation !== 'explicite') return null;
  if (typeof c.selection !== 'string' || typeof c.total_jetons !== 'number' || typeof c.version_grille !== 'string' || typeof c.empreinte_catalogue !== 'string') return null;
  const codes = c.selection.split(',').map((x) => x.trim()).filter(Boolean);
  if (!codes.length || codes.some((x) => !estCodeModule(x))) return null;
  if (!Number.isInteger(c.total_jetons) || c.total_jetons < 0) return null;
  const adresse = adresseNette(c.adresse);
  const prix = prixSaisiNet(c.prix_vente_ht_m2);
  const foncier = prixFoncierNet(c.prix_acquisition_eur);
  const logements = logementsSouhaitesNet(c.logements_souhaites);
  const surfaceMoyenne = logements !== undefined ? surfaceMoyenneNet(c.surface_moyenne_m2) : undefined;
  const marge = margeCibleNet(c.marge_cible_pct);
  const scenario = empreinteScenarioNette(c.scenario_film);
  const versionAtelier = cleVersionAtelierNette(c.version_atelier);
  const vues = vuesImagesNettes(c.vues_images);
  return {
    missionId: action.objet.id, selection: trier(codes as CodeModule[]), totalJetons: c.total_jetons, versionGrille: c.version_grille, empreinteCatalogue: c.empreinte_catalogue,
    ...(adresse ? { adresse } : {}),
    ...(prix !== undefined ? { prixVenteHtM2: prix } : {}),
    ...(foncier !== undefined ? { prixAcquisitionEur: foncier } : {}),
    ...(logements !== undefined ? { logementsSouhaites: logements } : {}),
    ...(surfaceMoyenne !== undefined ? { surfaceMoyenneM2: surfaceMoyenne } : {}),
    ...(marge !== undefined ? { margeCiblePct: marge } : {}),
    ...(scenario ? { scenarioFilm: scenario } : {}),
    ...(versionAtelier ? { versionAtelier } : {}),
    ...(vues ? { vuesImages: vues } : {}),
  };
}

/** Le devis recalculé par le serveur est-il exactement celui que l'utilisateur a confirmé ? */
export function verifierValidation(v: ValidationMission, devis: DevisMission): { ok: true } | { ok: false; raison: string } {
  if (v.versionGrille !== devis.version_grille || v.empreinteCatalogue !== devis.empreinte_catalogue) {
    return { ok: false, raison: 'La grille de prix a changé depuis l’affichage du devis : un nouveau devis est proposé.' };
  }
  if (devis.erreurs.length) return { ok: false, raison: `Devis invalide : ${devis.erreurs.join(' ')}` };
  // MISSION-CARTE-3 : un module confirmé mais absent du devis recalculé (fermé « bientôt », retiré, impossible ici) refuse
  // TOUTE la validation : rien n'est lancé à sa place, même quand le total coïncide (module inclus à 0 jeton).
  const absents = v.selection.filter((c) => !devis.lignes.some((l) => l.code === c));
  if (absents.length) {
    return { ok: false, raison: `Module non disponible : ${absents.map((c) => moduleMission(c)?.libelle ?? c).join(', ')}. Rien n’est lancé, un nouveau devis est proposé.` };
  }
  if (!devis.lignes.length) return { ok: false, raison: 'Aucun module disponible dans la sélection.' };
  if (devis.total_jetons !== v.totalJetons) {
    return { ok: false, raison: `Le total recalculé (${devis.total_jetons} jetons) diffère du total confirmé (${v.totalJetons} jetons) : rien n’est lancé, un nouveau devis est proposé.` };
  }
  return { ok: true };
}
