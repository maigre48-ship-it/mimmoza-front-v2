// supabase/functions/_shared/mission-carte/execution.ts
// =============================================================================
// CONFIG-1 — Exécution d'une mission à la carte, MODULE PAR MODULE, et règles de débit.
// -----------------------------------------------------------------------------
// Module PUR : les effets passent par deux ports injectés —
//   · `PortFacturationMission` : miroir un pour un des RPC de la migration MC-0 (écrite, NON appliquée) :
//       reserver            → mission_carte_enregistrer_devis + agent_mission_reserver (réservation du devis)
//       demarrer            → mission_module_demarrer
//       marquerVisible      → mission_module_marquer_visible (resultat_visible_le, ineffaçable)
//       terminer            → mission_module_terminer (débit au livrable, règle d'Albé, cascade des dépendants)
//       cloturer            → mission_carte_cloturer (reste de la réservation rendu)
//     `PortFacturationMemoire` (ci-dessous) applique EXACTEMENT les mêmes règles, sans base : simulation et tests ;
//   · les exécutants des modules (`Executeurs`) : fictifs dans ce lot (simulation.ts), réels au lot MC-6.
//
// Règles (testées dans execution.test.ts) :
//   R1 aucun débit avant la validation explicite : sans confirmation valide, AUCUN appel au port ;
//   R2 débit module par module : un module est débité au moment où il est livré, de son forfait figé au devis ;
//   R3 panne d'un module (ORCH-2) : aucun débit pour ce module s'il n'a rien montré (il est remboursé) ; ses dépendants
//      non démarrés sont retirés et remboursés ; l'exécution continue pour les modules indépendants ;
//   R4 règle d'Albé (MC-0) : dès que resultat_visible_le est posé, plus de remboursement (le forfait est dû, même en
//      cas de panne ou d'annulation ensuite) — préséance fixée à l'intégration 3 (§ 3) : la panne ne débite rien de
//      NOUVEAU au-delà du forfait, et ne rembourse pas ce qui a déjà été montré ;
//   R5 plafond : le total débité ne dépasse jamais le devis (excédent absorbé par Mimmoza).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { decisionModule, type DevisMission, type LigneDevis, type StatutModule } from '../billing/mission.ts';
import { MODULES_MISSION, type CodeModule } from '../billing/catalogue.ts';
import type { Bloc } from '../conversation/blocs.ts';
import { verifierValidation, type ValidationMission } from './configurateur.ts';
import { blocCouverturePartielle, blocRemboursementCouverture, cleRelance, evaluerCouverture, raisonCouverture, relanceCouvertureActive, remboursementCouvertureActif, type DecisionCouverture } from './couverture.ts';
import { CLE_SANS_AMONT, CLE_SOUS_RESERVE, m13DepuisM12aActif, modulesSousReserve, poursuiteM13SansM06, sousReserveDesSaisies, type PoursuiteSansAmont, type SousReserve } from './sans-amont.ts';

// ── Ports ────────────────────────────────────────────────────────────────────

export interface EtatLigne {
  readonly code: CodeModule;
  readonly statut: StatutModule;
  readonly prixJetons: number;
  readonly jetonsDebites: number;
  readonly jetonsRembourses: number;
  readonly resultatVisibleLe: string | null;
  readonly raison: string | null;
  readonly regle: boolean;
}

export interface BilanCloture {
  readonly lignes: readonly EtatLigne[];
  readonly totalDebite: number;
  readonly totalRembourse: number;
  readonly perteAbsorbee: number;
  readonly reserve: number;
  readonly rendu: number;
}

export interface PortFacturationMission {
  reserver(devis: DevisMission): Promise<{ ok: true } | { ok: false; raison: string }>;
  demarrer(code: CodeModule): Promise<void>;
  marquerVisible(code: CodeModule): Promise<void>;
  terminer(code: CodeModule, issue: 'livre' | 'echec' | 'annule', artefacts: readonly string[], raison?: string): Promise<EtatLigne>;
  etat(code: CodeModule): EtatLigne | undefined;
  cloturer(): Promise<BilanCloture>;
  /**
   * BANQUE-DECLENCHEMENT-1 (phase 2) — facultatif : met la MISSION en attente d'une réponse de l'utilisateur (statut
   * `attente_utilisateur` de l'agent autonome, question_en_attente, données de reprise). Les modules en attente ne sont
   * PAS démarrés : rien n'est débité ni remboursé pour eux ; la réservation reste posée. Absent : l'attente se résout en
   * panne comme avant (remboursement).
   */
  mettreEnAttente?(demande: DemandeSaisie, reprise: Readonly<Record<string, unknown>>): Promise<void>;
  /**
   * IMAGES-MISSION-1 — facultatif : livre un module réglé À L'UNITÉ (M14 : vues livrées en définition finale) en débitant
   * `jetons` (≤ forfait figé au devis) au lieu du forfait entier, et marque le résultat visible dans le même geste. Le
   * reste du forfait n'est pas débité : il revient au client avec le reste de la réservation à la clôture (règle MC-0 :
   * `jetons_debites` et `jetons_rembourses` ne sont jamais tous deux non nuls sur une ligne). Appelé SEULEMENT par la
   * tranche de fond (tranche.ts) pour un module long qui déclare `reglementPartiel` ; absent : ce module ne peut être
   * livré qu'entier (une livraison partielle est alors remboursée en entier, sans rien montrer).
   */
  terminerPartiel?(code: CodeModule, jetons: number, artefacts: readonly string[], raison: string): Promise<EtatLigne>;
  /**
   * MISSION-SUITE-1 — facultatif : démarre `code` alors que son amont `amont` n'est pas livré (en panne, pas encore
   * réglé), ses autres amonts étant livrés (`mission_module_demarrer_sans_amont`, migration À DÉCIDER). Démarré, il
   * échappe à la cascade de retrait de l'amont. Absent, ou en erreur : arrêt d'avant.
   */
  demarrerSansAmont?(code: CodeModule, amont: CodeModule): Promise<void>;
  /**
   * FACTURE-SOURCE-1 — facultatif : ouvre une RELANCE GRATUITE (7 jours) pour le livrable `cle` de ce module, réglé
   * dégradé par une source en panne (`mission_relance_couverture_ouvrir`, migration À DÉCIDER). Absent ou en erreur :
   * aucune relance gratuite (la règle de remboursement s'applique quand même).
   */
  ouvrirRelance?(code: CodeModule, cle: string, motif: string): Promise<void>;
  /**
   * FACTURE-SOURCE-1 — facultatif : livre le module SANS DÉBIT si une relance gratuite ouverte (même compte, même
   * module, même clé, non expirée, non consommée) existe, et la consomme (`mission_module_terminer_relance`). Rend null
   * si aucune relance n'est ouverte (rien n'est écrit) : l'appelant livre alors normalement (`terminer('livre')`).
   */
  terminerRelance?(code: CodeModule, cle: string, artefacts: readonly string[], raison: string): Promise<EtatLigne | null>;
}

/** BANQUE-DECLENCHEMENT-1 (phase 2) — donnée que seul l'utilisateur peut fournir (jamais inventée ni estimée). */
export interface DemandeSaisie {
  readonly code: CodeModule;
  /** Clé de la donnée attendue (ex. `prix_vente_neuf_ht_m2`). */
  readonly champ: string;
  /** Question posée, en français, telle qu'affichée dans le chat et sur la carte de la mission. */
  readonly question: string;
  /** Pourquoi la donnée manque (constat chiffré, sources consultées). */
  readonly explication: string;
}

// ── Exécutants ───────────────────────────────────────────────────────────────

export interface ResultatModule {
  /** Blocs du chat qui montrent le résultat (validés par le contrat avant affichage). */
  readonly blocs: readonly Bloc[];
  /** Artefacts vérifiés (MC-M2 a : pas de « livré » sans artefact). */
  readonly artefacts: readonly string[];
  /** Données transmises aux modules en aval (ex. programme → bilan). */
  readonly donnees?: Readonly<Record<string, unknown>>;
}

export interface ContexteExecution {
  readonly ligne: LigneDevis;
  /** Résultats des modules déjà livrés (amonts). */
  readonly livres: ReadonlyMap<CodeModule, ResultatModule>;
  /** Montre une PARTIE du résultat avant la fin : marque le module « visible » (plus remboursable), puis émet. */
  montrerPartiel(blocs: readonly Bloc[]): Promise<void>;
  /** BANQUE-DECLENCHEMENT-1 (phase 2) : données rendues par le préalable du module (absent sans préalable). */
  readonly prealable?: Readonly<Record<string, unknown>>;
  /**
   * ORDRE-M12-M13-1 (COPILOT_MISSION_M13_DEPUIS_M12A allumé ; sinon jamais présent) : dépendances substituables cochées
   * dans le devis, réglées SANS être livrées (panne, arrêt) quand le module démarre — il reprend alors son substitut
   * (M13 : coût des travaux au barème) et le dit. Absent quand il n'y en a aucune.
   */
  readonly substituablesNonLivres?: readonly { readonly code: CodeModule; readonly raison: string }[];
}

export type Executeur = (c: ContexteExecution) => Promise<ResultatModule>;
export type Executeurs = Partial<Record<CodeModule, Executeur>>;

/** MISSION-M06-1 : clé de saisie de la question de M06 (= CHAMP_REGLES_DECLAREES de copilot-chat/agent/mission-carte-saisie.ts, testé égal). */
export const CLE_ARRET_DEPENDANTS = 'regles_m06_declarees';
/**
 * MIXITE-SUITE-1 : clé de saisie du prix payé par le bailleur social (= CHAMP_PRIX_BAILLEUR de
 * copilot-chat/agent/mission-carte-saisie.ts, testé égal ; posée seulement interrupteur COPILOT_URBA_MIXITE allumé) : même
 * arrêt des dépendants (« je ne sais pas » → M13 remboursé, M17 arrêté et remboursé au lieu d'un refus AMONT_NON_LIVRE).
 */
export const CLE_ARRET_DEPENDANTS_BAILLEUR = 'prix_bailleur_lls_ht_m2';

/**
 * ARRET-DEPENDANTS-1 — interrupteur COPILOT_MISSION_ARRET_DEPENDANTS=actif (ÉTEINT par défaut ; seule la valeur exacte
 * « actif » allume). Allumé : un module dont un amont requis est RÉGLÉ SANS ÊTRE LIVRÉ (panne de l'exécutant ou du
 * préalable, délai dépassé, panne métier, arrêt en chaîne) est arrêté et remboursé AVANT son préalable, quel que soit
 * son statut (`attente_utilisateur` compris : en REPRISE, la cascade du port / de mission_module_terminer ne retire que
 * les modules `devis` / `en_attente`). Même écriture que l'arrêt de MISSION-M06-1 (`terminer(code, 'annule')`, non
 * démarré → remboursé, idempotent côté base) : aucune migration. Éteint : rien ne change (seule la clé
 * CLE_ARRET_DEPENDANTS arrête, comme avant).
 */
export const INTERRUPTEUR_ARRET_DEPENDANTS = 'COPILOT_MISSION_ARRET_DEPENDANTS';
export function arretDependantsActif(lire?: (k: string) => string | undefined): boolean {
  const env = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env;
  const l = lire ?? ((k: string) => { try { return env?.get(k); } catch { return undefined; } });
  return valeurInterrupteur(l, INTERRUPTEUR_ARRET_DEPENDANTS) === 'actif';
}

/** ARRET-DEPENDANTS-1 — module arrêté parce qu'un amont requis n'a pas été livré (`origine` : premier module en panne de la chaîne). */
export interface ArretDependant {
  readonly code: CodeModule;
  readonly amont: CodeModule;
  readonly origine: CodeModule;
  readonly jetonsRembourses: number;
  readonly jetonsDebites: number;
}

/** Panne d'un module (outil ou fournisseur en panne, délai dépassé). */
export class PanneModule extends Error {
  constructor(message: string) { super(message); this.name = 'PanneModule'; }
}

/**
 * BANQUE-DECLENCHEMENT-1 (phase 2) — levée par un PRÉALABLE (avant tout démarrage du module) quand une donnée ne peut
 * venir que de l'utilisateur : le module et ses dépendants restent non démarrés, la mission attend sa réponse.
 */
export class SaisieRequise extends Error {
  readonly demande: DemandeSaisie;
  // Pas de propriété de paramètre : ce module est aussi chargé par les tests du site (Node, types effacés seulement).
  constructor(demande: DemandeSaisie) { super(demande.question); this.name = 'SaisieRequise'; this.demande = demande; }
}

/**
 * Préalable d'un module : exécuté AVANT `demarrer` (aucun effet de facturation). Rend des données passées à l'exécutant
 * (`ContexteExecution.prealable`) ; lève SaisieRequise pour attendre l'utilisateur, ou PanneModule.
 */
export type Prealable = (c: { readonly ligne: LigneDevis; readonly livres: ReadonlyMap<CodeModule, ResultatModule>; readonly saisies: Readonly<Record<string, unknown>> }) =>
  Promise<Readonly<Record<string, unknown>> | undefined>;

/**
 * PARCOURS-ASYNC-1 — levée par un exécutant dont le travail est CONFIÉ À UNE FILE (service moteur, worker) et pas
 * encore fini : le module reste « en cours » (démarré, rien de débité ni de remboursé), ses dépendants attendent, et la
 * mission est rendue « à suivre » (non close). Seulement en exécution de fond (`fond`) ; sinon : panne comme avant.
 */
export class TravailEnFile extends Error {
  readonly attente: AttenteFile;
  constructor(attente: AttenteFile) { super(attente.libelle); this.name = 'TravailEnFile'; this.attente = attente; }
}
/**
 * MISSION-IMAGES-1 — levée par l'exécutant d'un module RÉGLÉ HORS MISSION, À LA LIVRAISON (M14 / M15 « depuis la maquette »,
 * interrupteur COPILOT_MISSION_RENDUS_MAQUETTE) : l'exécutant ne livre pas le rendu ; il remet un BON (signé) que le site
 * convertit en commande, débitée par la commande à la livraison seulement. La mission ne débite donc RIEN pour ce module :
 * ligne terminée « annulée » SANS résultat marqué visible (règle MC-0 : remboursée, rendue à la clôture), les blocs (le
 * bouton) sont montrés, et les données du bon sont rendues dans `RapportExecution.aLaLivraison`. Jamais levée ailleurs.
 */
export class ReglementALaLivraison extends Error {
  readonly blocs: readonly Bloc[];
  readonly donnees: Readonly<Record<string, unknown>>;
  constructor(p: { raison: string; blocs: readonly Bloc[]; donnees: Readonly<Record<string, unknown>> }) {
    super(p.raison); this.name = 'ReglementALaLivraison'; this.blocs = p.blocs; this.donnees = p.donnees;
  }
}

export interface AttenteFile {
  readonly code: CodeModule;
  /** `attente_moteur` : le travail n'a pas démarré (service moteur éteint ou occupé) — affiché, jamais silencieux. */
  readonly etat: 'en_file' | 'en_cours' | 'attente_moteur';
  readonly libelle: string;
  readonly travailId?: string | null;
  readonly progression?: number | null;
}
/**
 * PARCOURS-ASYNC-1 — exécution de fond (_shared/mission-file) : point de reprise écrit AVANT que le livrable soit marqué
 * visible puis débité (une écriture impossible = panne avant tout affichage = remboursé).
 */
export interface ExecutionDeFond {
  avantLivraison(code: CodeModule, resultat: ResultatModule): Promise<void>;
  /**
   * MISSION-FOND-2 — facultatif (absent : rien ne change). Un dépendant vient d'être démarré SANS son amont en panne
   * (MISSION-SUITE-1, M13 sans M06) : la tranche range la poursuite dans le point de reprise, pour que la tranche suivante
   * la relise (sinon M13, « à suivre », serait arrêté et remboursé à la reprise : D-MS1-6).
   */
  poursuiteSansAmont?(p: { readonly dependant: CodeModule; readonly amont: CodeModule; readonly raison: string }): Promise<void>;
  /**
   * MISSION-FOND-2 — facultatif (absent : rien ne change). Un module réglé hors mission a remis son BON (MISSION-IMAGES-1) :
   * la tranche garde ses blocs (le bouton) et ses données dans le point de reprise, pour la publication de fin de mission
   * (carte « Ouvrir la maquette 3D » avec ses bons), même s'il a été remis dans une tranche antérieure.
   */
  bonRemis?(code: CodeModule, blocs: readonly Bloc[], donnees: Readonly<Record<string, unknown>>): Promise<void>;
  /**
   * M17-RESERVE-1 — facultatif (absent : rien ne change). Des dépendants de M13 poursuivi sans M06 viennent d'être démarrés
   * SOUS RÉSERVE (M17, M13b) : la tranche range la saisie `CLE_SOUS_RESERVE` dans le point de reprise (relue ensuite).
   */
  sousReserve?(p: { readonly modules: readonly CodeModule[]; readonly amont: CodeModule; readonly origine: CodeModule; readonly raison: string }): Promise<void>;
}

// ── Moteur ───────────────────────────────────────────────────────────────────

export interface EmissionBlocs { readonly code: CodeModule; readonly blocs: readonly Bloc[]; readonly partiel: boolean }

export interface RapportExecution {
  /** `en_attente_saisie` (phase 2) : mission NON close, en attente de la réponse décrite par `saisie`. */
  readonly statut: 'refusee' | 'terminee' | 'en_attente_saisie' | 'a_suivre';
  readonly raison: string | null;
  readonly emissions: readonly EmissionBlocs[];
  readonly bilan: BilanCloture | null;
  /** Journal lisible (une ligne par événement), pour le récapitulatif du chat et les tests. */
  readonly journal: readonly string[];
  /**
   * MISSION-CARTE-3 : données transmises par les modules LIVRÉS (`ResultatModule.donnees`), par code. Lues par l'outil
   * pour les documents M17 / M18 (`projet_mission`) ; absentes si la mission est refusée.
   */
  readonly donneesLivrees?: Readonly<Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>>;
  /** Phase 2 : donnée attendue de l'utilisateur (statut `en_attente_saisie`). */
  readonly saisie?: DemandeSaisie;
  /** Phase 2 : modules non démarrés, en attente de la réponse (le module demandeur et ses dépendants). */
  readonly enAttente?: readonly CodeModule[];
  /** PARCOURS-ASYNC-1 (statut `a_suivre`) : travaux confiés à une file, pas encore finis. */
  readonly enFile?: readonly AttenteFile[];
  /** ARRET-DEPENDANTS-1 (interrupteur allumé, et seulement si au moins un arrêt) : dépendants arrêtés et remboursés. */
  readonly arretes?: readonly ArretDependant[];
  /** MISSION-IMAGES-1 : modules réglés hors mission, à la livraison (bons), par code. Absent sinon (rapport d'avant). */
  readonly aLaLivraison?: Readonly<Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>>;
  /** FACTURE-SOURCE-1 (interrupteur allumé, et seulement si un module a déclaré sa couverture) : décisions par module. */
  readonly couvertures?: readonly DecisionCouverture[];
}

export interface ParametresExecution {
  readonly devis: DevisMission;
  /** Validation explicite lue dans le message de l'utilisateur ; null = pas de validation → rien ne se passe. */
  readonly validation: ValidationMission | null;
  readonly executeurs: Executeurs;
  readonly port: PortFacturationMission;
  readonly maintenant: number;
  /**
   * MISSION-CARTE-2 — garde de durée (exécution réelle dans une fonction Edge, horloge murale ≈ 150 s) : délai d'UN
   * module (dépassé → panne : rien de montré = remboursé), et échéance globale (après elle, aucun module ne démarre ;
   * la clôture rembourse les modules non démarrés). Absents : aucune limite (simulation, tests de CONFIG-1).
   */
  readonly delaiModuleMs?: number;
  readonly echeance?: number;
  readonly horloge?: () => number;
  /** Phase 2 : préalables par module (exécutés avant `demarrer`) et réponses déjà données par l'utilisateur. */
  readonly prealables?: Partial<Record<CodeModule, Prealable>>;
  readonly saisies?: Readonly<Record<string, unknown>>;
  /** PARCOURS-ASYNC-1 : présent = tranche d'une mission de fond (échéance → « à suivre », jamais de clôture anticipée). */
  readonly fond?: ExecutionDeFond;
  /** ARRET-DEPENDANTS-1 : défaut = interrupteur COPILOT_MISSION_ARRET_DEPENDANTS (éteint). */
  readonly arretDependants?: boolean;
  /** MISSION-SUITE-1 : défaut = interrupteur COPILOT_MISSION_M13_SANS_M06 (éteint : undefined) ; null = jamais. */
  readonly sansAmont?: PoursuiteSansAmont | null;
  /** M17-RESERVE-1 : défaut = interrupteurs COPILOT_MISSION_M17_SOUS_RESERVE / _M13B_TRESORERIE (éteints : undefined) ; null = jamais. */
  readonly sousReserve?: readonly CodeModule[] | null;
  /** ORDRE-M12-M13-1 : défaut = interrupteur COPILOT_MISSION_M13_DEPUIS_M12A (éteint : exécution d'avant). */
  readonly ordreSubstituables?: boolean;
  /** FACTURE-SOURCE-1 : défaut = interrupteur COPILOT_REMBOURSEMENT_COUVERTURE (éteint : aucune règle de couverture). */
  readonly remboursementCouverture?: boolean;
  /** FACTURE-SOURCE-1 : relances gratuites ; défaut = interrupteur COPILOT_RELANCE_COUVERTURE (éteint : aucune). */
  readonly relancesCouverture?: boolean;
}

/**
 * ORDRE-M12-M13-1 — dépendances SUBSTITUABLES de `code` présentes dans le devis (ex. M12a pour M13) : dépendances
 * d'ORDRE seulement (jamais de cascade de remboursement). Pure.
 */
export function amontsDOrdreDuDevis(code: CodeModule, codesDevis: ReadonlySet<CodeModule>): CodeModule[] {
  return (MODULES_MISSION.find((m) => m.code === code)?.dependances ?? [])
    .filter((d) => d.sorte === 'substituable' && d.code !== code && codesDevis.has(d.code)).map((d) => d.code);
}

/** Délai dépassé d'un module : une panne comme une autre (aucun débit si rien n'a été montré). */
function avecDelai<T>(promesse: Promise<T>, ms: number | undefined, code: CodeModule): Promise<T> {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return promesse;
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<never>((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new PanneModule(`délai dépassé (${Math.round(ms / 1000)} s) pour ${code}`)), ms);
  });
  return Promise.race([promesse, delai]).finally(() => { if (minuteur !== undefined) clearTimeout(minuteur); });
}

export async function executerMission(p: ParametresExecution): Promise<RapportExecution> {
  const journal: string[] = [];
  const refus = (raison: string): RapportExecution => ({ statut: 'refusee', raison, emissions: [], bilan: null, journal: [...journal, `refus : ${raison}`] });
  // R1 — aucune réservation, aucun débit sans validation explicite conforme au devis recalculé.
  if (!p.validation) return refus('Aucune validation explicite de l’utilisateur : rien n’est lancé, aucun jeton n’est débité.');
  const v = verifierValidation(p.validation, p.devis);
  if (!v.ok) return refus(v.raison);
  if (p.maintenant > Date.parse(p.devis.expire_le)) return refus('Devis expiré (24 h) : un nouveau devis est proposé.');
  const r = await p.port.reserver(p.devis);
  if (!r.ok) return refus(r.raison);
  journal.push(`réservation : ${p.devis.total_jetons} jetons`);

  return await executerLignes(p, journal, new Map());
}

/**
 * Phase 2 — REPRISE d'une mission en attente : le port est déjà rattaché à la mission réservée (lignes relues en base),
 * `livres` porte les résultats déjà livrés (relus dans les données de reprise), `saisies` la réponse de l'utilisateur.
 * Seuls les modules non réglés et non livrés s'exécutent, dans l'ordre du devis ; puis la mission est close (ou remise
 * en attente si une nouvelle donnée manque).
 */
export async function reprendreMission(p: Omit<ParametresExecution, 'validation'> & { readonly livres: ReadonlyMap<CodeModule, ResultatModule> }): Promise<RapportExecution> {
  const journal: string[] = [`reprise : ${[...p.livres.keys()].join(', ') || 'aucun module'} déjà livré(s)`];
  return await executerLignes({ ...p, validation: null }, journal, new Map(p.livres));
}

async function executerLignes(p: ParametresExecution, journal: string[], livres: Map<CodeModule, ResultatModule>): Promise<RapportExecution> {
  const emissions: EmissionBlocs[] = [];
  const lignes = [...p.devis.lignes].sort((a, b) => a.ordre - b.ordre);
  const horloge = p.horloge ?? Date.now;
  const attente = new Set<CodeModule>();
  let demande: DemandeSaisie | null = null;
  const suite = new Set<CodeModule>(); // PARCOURS-ASYNC-1 : modules « à suivre » (file, ou tranche écoulée)
  const enFile: AttenteFile[] = [];
  const arret = p.arretDependants ?? arretDependantsActif();
  // ORDRE-M12-M13-1 (éteint : aucune dépendance d'ordre, exécution d'avant à l'identique).
  const ordreSub = p.ordreSubstituables ?? m13DepuisM12aActif();
  const codesDevis = new Set<CodeModule>(lignes.map((l) => l.code));
  const amontsOrdre = (code: CodeModule): CodeModule[] => (ordreSub ? amontsDOrdreDuDevis(code, codesDevis) : []);
  const arretes: ArretDependant[] = [];
  const aLaLivraison: Partial<Record<CodeModule, Readonly<Record<string, unknown>>>> = {};
  // FACTURE-SOURCE-1 (éteint : `couverture` false, `couvertures` reste vide, rien ne change).
  const couverture = p.remboursementCouverture ?? remboursementCouvertureActif();
  const couvertures: DecisionCouverture[] = [];
  const relances = couverture && (p.relancesCouverture ?? relanceCouvertureActive());
  const ouvrirRelance = async (code: CodeModule, artefacts: readonly string[], d: DecisionCouverture): Promise<void> => {
    if (!relances || !d.relanceJusquau || !p.port.ouvrirRelance) return;
    try { await p.port.ouvrirRelance(code, cleRelance(artefacts), raisonCouverture(d)); } catch (err) {
      journal.push(`${code} : relance gratuite non ouverte (${err instanceof Error ? err.message : 'erreur'})`);
    }
  };
  // MISSION-SUITE-1 (éteint : `poursuite` undefined, rien ne change) : dépendant démarré sans son amont en panne, avec
  // les données qui en tiennent lieu (programme souhaité) ; reprise : relu dans les saisies (CLE_SANS_AMONT).
  const poursuite = p.sansAmont === undefined ? poursuiteM13SansM06() : p.sansAmont ?? undefined;
  const sansAmont = new Map<CodeModule, { amont: CodeModule; raison: string; substitut: ResultatModule }>();
  if (poursuite) {
    const s = p.saisies?.[CLE_SANS_AMONT] as { dependant?: unknown; amont?: unknown; raison?: unknown } | undefined;
    const e = p.port.etat(poursuite.dependant);
    if (s && s.dependant === poursuite.dependant && s.amont === poursuite.amont && typeof s.raison === 'string' && e && !e.regle && e.statut === 'en_cours') {
      const d = poursuite.substitut(p.saisies ?? {}, s.raison);
      if (d) sansAmont.set(poursuite.dependant, { amont: poursuite.amont, raison: s.raison, substitut: { blocs: [], artefacts: [], donnees: d } });
    }
  }
  // M17-RESERVE-1 (éteint : `sousReserve` undefined, `reserve` reste vide, rien ne change) : dépendants de M13 démarrés sous
  // réserve juste après lui ; reprise : relus dans les saisies (CLE_SOUS_RESERVE), seulement s'ils sont encore en cours.
  const sousReserve = p.sansAmont === null ? undefined : p.sousReserve === undefined ? modulesSousReserve() : p.sousReserve ?? undefined;
  const reserve = new Map<CodeModule, SousReserve>();
  if (sousReserve?.length) {
    const s = sousReserveDesSaisies(p.saisies?.[CLE_SOUS_RESERVE]);
    for (const c of s?.modules ?? []) {
      const e = p.port.etat(c);
      if (sousReserve.includes(c) && e && !e.regle && e.statut === 'en_cours') reserve.set(c, { amont: s!.amont, origine: s!.origine, raison: s!.raison });
    }
  }
  const demarrerSousReserve = async (amont: CodeModule, origine: CodeModule, raison: string): Promise<void> => {
    if (!sousReserve?.length || !p.port.demarrerSansAmont) return;
    const demarres: CodeModule[] = [];
    for (const l of lignes) {
      if (!sousReserve.includes(l.code) || !l.depend_de.includes(amont) || l.depend_de.some((d) => d !== amont && !livres.has(d))) continue;
      const e = p.port.etat(l.code);
      if (!e || e.regle || !['devis', 'en_attente', 'attente_utilisateur'].includes(e.statut)) continue;
      try {
        await p.port.demarrerSansAmont(l.code, amont);
      } catch (err) {
        journal.push(`${l.code} : démarrage sous réserve impossible (${err instanceof Error ? err.message : 'erreur'}), arrêt d'avant`);
        continue;
      }
      reserve.set(l.code, { amont, origine, raison });
      demarres.push(l.code);
      journal.push(`${l.code} : démarré sous réserve (attend ${amont} ; programme non vérifié, ${origine} non livré)`);
    }
    if (demarres.length && p.fond?.sousReserve) {
      try { await p.fond.sousReserve({ modules: demarres, amont, origine, raison }); } catch (err) {
        journal.push(`${demarres.join(', ')} : réserve non gardée pour la tranche suivante (${err instanceof Error ? err.message : 'erreur'})`);
      }
    }
  };
  const tenterSansAmont = async (code: CodeModule, raison: string): Promise<void> => {
    if (!poursuite || code !== poursuite.amont || !p.port.demarrerSansAmont) return;
    const dep = lignes.find((l) => l.code === poursuite.dependant);
    if (!dep || !dep.depend_de.includes(code) || dep.depend_de.some((d) => d !== code && !livres.has(d))) return;
    const e = p.port.etat(dep.code);
    if (!e || e.regle || !['devis', 'en_attente', 'attente_utilisateur'].includes(e.statut)) return;
    const d = poursuite.substitut(p.saisies ?? {}, raison);
    if (!d) return;
    try {
      await p.port.demarrerSansAmont(dep.code, code);
    } catch (err) {
      journal.push(`${dep.code} : poursuite sans ${code} impossible (${err instanceof Error ? err.message : 'erreur'}), arrêt d'avant`);
      return;
    }
    sansAmont.set(dep.code, { amont: code, raison, substitut: { blocs: [], artefacts: [], donnees: d } });
    journal.push(`${dep.code} : démarré sans ${code} (programme souhaité par l’utilisateur)`);
    // M17-RESERVE-1 : dépendants de M13 démarrés à leur tour AVANT l'enregistrement de la panne (sinon retirés par la cascade).
    await demarrerSousReserve(dep.code, code, raison);
    // MISSION-FOND-2 (mission de fond seulement) : poursuite rangée dans le point de reprise (relue à la tranche suivante).
    if (p.fond?.poursuiteSansAmont) {
      try { await p.fond.poursuiteSansAmont({ dependant: dep.code, amont: code, raison }); } catch (err) {
        journal.push(`${dep.code} : poursuite sans ${code} non gardée pour la tranche suivante (${err instanceof Error ? err.message : 'erreur'})`);
      }
    }
  };
  for (const ligne of lignes) {
    const code = ligne.code;
    if (p.fond && p.echeance !== undefined && horloge() >= p.echeance && !p.port.etat(code)?.regle && !livres.has(code)) {
      suite.add(code); journal.push(`${code} : à suivre (tranche écoulée)`); continue;
    }
    if (!p.fond && p.echeance !== undefined && horloge() >= p.echeance) {
      // Échéance atteinte : rien d'autre ne démarre ; la clôture rembourse ce qui n'a pas démarré.
      journal.push(`${code} : non démarré (temps de la mission écoulé)`);
      continue;
    }
    const avant = p.port.etat(code);
    if (avant?.regle) { journal.push(`${code} : ${avant.statut} (${avant.raison ?? ''})`); continue; }
    if (livres.has(code)) continue; // reprise : déjà livré
    // M17-RESERVE-1 : module démarré sous réserve — il attend son amont (M13) ; non livré, il est arrêté et remboursé.
    const rs = reserve.get(code);
    if (rs && !livres.has(rs.amont)) {
      if (attente.has(rs.amont)) { attente.add(code); journal.push(`${code} : en attente (dépend de ${rs.amont})`); continue; }
      if (suite.has(rs.amont)) { suite.add(code); journal.push(`${code} : à suivre (dépend de ${rs.amont})`); continue; }
      const e = await p.port.terminer(code, 'annule', [], `Dépend de ${rs.amont}, arrêté : non livré`);
      journal.push(`${code} : arrêté (dépend de ${rs.amont}, non livré), ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus` : 'aucun débit, remboursé'}`);
      continue;
    }
    if (rs) journal.push(`${code} : poursuivi sous réserve (programme non vérifié, ${rs.origine} non livré)`);
    // MISSION-M06-1 : seulement quand la mission porte une réponse à la question de M06 (clé posée interrupteur
    // COPILOT_MISSION_M06_QUESTION allumé ; absente, rien ne change). Un module dont un amont requis est réglé SANS être
    // livré (M06 remboursé après « je ne sais pas ») est arrêté et remboursé AVANT son préalable : sinon M13, mis
    // « en attente » avec M06, demanderait un prix pour un programme qui n'existe pas.
    const sa = sansAmont.get(code);
    if (sa) {
      journal.push(`${code} : poursuivi sans ${sa.amont} (non livré)`);
    } else if (arret) {
      // ARRET-DEPENDANTS-1 : même règle, généralisée à toute panne d'un amont requis (voir INTERRUPTEUR_ARRET_DEPENDANTS).
      const amontKo = ligne.depend_de.find((d) => !livres.has(d) && p.port.etat(d)?.regle === true && p.port.etat(d)?.statut !== 'livre');
      if (amontKo) {
        const e = await p.port.terminer(code, 'annule', [], `Dépend de ${amontKo}, arrêté : non démarré`);
        const origine = arretes.find((a) => a.code === amontKo)?.origine ?? amontKo;
        arretes.push({ code, amont: amontKo, origine, jetonsRembourses: e.jetonsRembourses, jetonsDebites: e.jetonsDebites });
        journal.push(`${code} : arrêté (dépend de ${amontKo}${origine !== amontKo ? `, panne de ${origine}` : ''}), ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus` : 'aucun débit, remboursé'}`);
        continue;
      }
    } else if (p.saisies && (CLE_ARRET_DEPENDANTS in p.saisies || CLE_ARRET_DEPENDANTS_BAILLEUR in p.saisies)) {
      const amontKo = ligne.depend_de.find((d) => !livres.has(d) && p.port.etat(d)?.regle === true && p.port.etat(d)?.statut !== 'livre');
      if (amontKo) {
        // Non démarré : même voie que la clôture (`annule` sans démarrage) → remboursé, jamais débité.
        const e = await p.port.terminer(code, 'annule', [], `Dépend de ${amontKo}, arrêté : non démarré`);
        journal.push(`${code} : arrêté (dépend de ${amontKo}), ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus` : 'aucun débit, remboursé'}`);
        continue;
      }
    }
    // Phase 2 : un dépendant d'un module en attente attend lui aussi (non démarré, rien de débité ni de remboursé).
    // ORDRE-M12-M13-1 : une dépendance d'ordre « en attente » ou « à suivre » (M12a au service moteur) retient aussi le module.
    const ordre = amontsOrdre(code);
    const amontEnAttente = ligne.depend_de.find((d) => attente.has(d)) ?? ordre.find((d) => attente.has(d));
    if (amontEnAttente) { attente.add(code); journal.push(`${code} : en attente (dépend de ${amontEnAttente})`); continue; }
    const amontSuite = ligne.depend_de.find((d) => suite.has(d)) ?? ordre.find((d) => suite.has(d));
    if (amontSuite) { suite.add(code); journal.push(`${code} : à suivre (dépend de ${amontSuite})`); continue; }
    let donneesPrealable: Readonly<Record<string, unknown>> | undefined;
    let pannePrealable: string | null = null;
    const pre = p.prealables?.[code];
    // MISSION-SUITE-1 : le dépendant poursuivi lit les données de substitution à la place de l'amont non livré.
    const livresDe: ReadonlyMap<CodeModule, ResultatModule> = sa ? new Map([...livres, [sa.amont, sa.substitut]]) : livres;
    if (pre) {
      try {
        donneesPrealable = await avecDelai(pre({ ligne, livres: livresDe, saisies: p.saisies ?? {} }), p.delaiModuleMs, code);
      } catch (err) {
        if (err instanceof SaisieRequise && p.port.mettreEnAttente) {
          attente.add(code);
          demande = demande ?? err.demande;
          journal.push(`${code} : en attente de votre réponse (${err.demande.champ})`);
          continue;
        }
        pannePrealable = err instanceof Error ? err.message : 'panne inconnue';
      }
    }
    const ex = p.executeurs[code];
    if (!sa && !rs) await p.port.demarrer(code);
    if (pannePrealable !== null) {
      await tenterSansAmont(code, pannePrealable);
      const e = await p.port.terminer(code, 'echec', [], `Panne : ${pannePrealable}`);
      journal.push(`${code} : panne, ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus (résultat déjà montré)` : 'aucun débit, remboursé'}`);
      continue;
    }
    if (!ex) {
      const e = await p.port.terminer(code, 'echec', [], 'Exécutant non branché');
      journal.push(`${code} : ${e.statut}, ${e.raison}`);
      continue;
    }
    try {
      // ORDRE-M12-M13-1 : dépendances d'ordre réglées sans livraison (panne) → dites au module (repli sur son substitut).
      const nonLivres = ordre.filter((a) => !livresDe.has(a) && p.port.etat(a)?.regle === true)
        .map((a) => ({ code: a, raison: p.port.etat(a)?.raison ?? p.port.etat(a)?.statut ?? 'non livré' }));
      const res = await avecDelai(ex({
        ligne, livres: livresDe, ...(donneesPrealable ? { prealable: donneesPrealable } : {}), ...(nonLivres.length ? { substituablesNonLivres: nonLivres } : {}),
        montrerPartiel: async (blocs) => {
          await p.port.marquerVisible(code); // AVANT l'envoi au chat (§ 8.1)
          emissions.push({ code, blocs, partiel: true });
        },
      }), p.delaiModuleMs, code);
      if (!res.artefacts.length) throw new PanneModule('livrable sans artefact vérifié');
      // FACTURE-SOURCE-1 (interrupteur allumé, module qui déclare sa couverture ; sinon `cv` null : livraison d'avant).
      const cv = couverture ? evaluerCouverture(code, res.donnees, horloge(), relances) : null;
      if (cv?.issue === 'rembourse' && !p.port.etat(code)?.resultatVisibleLe) {
        // Couverture sous le seuil, source en panne : NON livré, jamais marqué visible → remboursé (règle MC-0 intacte) ;
        // seul l'avis de panne est montré ; ses dépendants non démarrés sont retirés (cascade du port / de la base).
        const e = await p.port.terminer(code, 'echec', [], raisonCouverture(cv));
        emissions.push({ code, blocs: [blocRemboursementCouverture(cv, ligne.libelle, e.jetonsRembourses)], partiel: false });
        couvertures.push(cv);
        if (e.jetonsRembourses > 0) await ouvrirRelance(code, res.artefacts, cv);
        journal.push(`${code} : couverture ${cv.mesures}/${cv.attendus} (${cv.sourcesEnPanne.join(', ')} injoignable), ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus` : 'aucun débit, remboursé'}`);
        continue;
      }
      const montre: ResultatModule = cv?.issue === 'partielle' || cv?.issue === 'rembourse' ? { ...res, blocs: [...res.blocs, blocCouverturePartielle(cv)] } : res;
      await p.fond?.avantLivraison(code, montre);
      await p.port.marquerVisible(code);
      emissions.push({ code, blocs: montre.blocs, partiel: false });
      let e: EtatLigne | null = null;
      if (cv && relances && p.port.terminerRelance) {
        try { e = await p.port.terminerRelance(code, cleRelance(res.artefacts), res.artefacts, `Relance gratuite après une panne de source : non débité. ${raisonCouverture(cv)}`); } catch (err) {
          journal.push(`${code} : relance gratuite non lue (${err instanceof Error ? err.message : 'erreur'}), livraison d'avant`);
        }
      }
      const gratuite = e !== null && e.statut === 'livre' && e.jetonsDebites === 0;
      if (!e) e = cv && cv.issue !== 'complete' ? await p.port.terminer(code, 'livre', res.artefacts, raisonCouverture(cv)) : await p.port.terminer(code, 'livre', res.artefacts);
      livres.set(code, montre);
      if (cv) {
        couvertures.push(gratuite ? { ...cv, relanceGratuite: true } : cv);
        if (cv.issue !== 'complete' && e.statut === 'livre') await ouvrirRelance(code, res.artefacts, cv);
      }
      journal.push(`${code} : livré, ${e.jetonsDebites} jetons débités${gratuite ? ' (relance gratuite)' : cv && cv.issue !== 'complete' ? ` (couverture partielle ${cv.mesures}/${cv.attendus})` : ''}`);
    } catch (err) {
      if (err instanceof TravailEnFile && p.fond) { suite.add(code); enFile.push(err.attente); journal.push(`${code} : ${err.attente.libelle}`); continue; }
      if (err instanceof ReglementALaLivraison) {
        // MISSION-IMAGES-1 : rien n'est marqué visible ni débité ici ; le bouton (bon) est montré ; la ligne est rendue.
        const e = await p.port.terminer(code, 'annule', [], err.message);
        emissions.push({ code, blocs: err.blocs, partiel: false });
        aLaLivraison[code] = err.donnees;
        journal.push(`${code} : réglé hors mission à la livraison (bon remis), ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus` : 'aucun débit dans la mission'}`);
        // MISSION-FOND-2 (mission de fond seulement) : bon gardé dans le point de reprise (publication de fin de mission).
        if (p.fond?.bonRemis) {
          try { await p.fond.bonRemis(code, err.blocs, err.donnees); } catch (x) {
            journal.push(`${code} : bon non gardé pour la publication de fin de mission (${x instanceof Error ? x.message : 'erreur'})`);
          }
        }
        continue;
      }
      const raison = err instanceof Error ? err.message : 'panne inconnue';
      await tenterSansAmont(code, raison);
      const e = await p.port.terminer(code, 'echec', [], `Panne : ${raison}`);
      journal.push(`${code} : panne, ${e.jetonsDebites > 0 ? `${e.jetonsDebites} jetons dus (résultat déjà montré)` : 'aucun débit, remboursé'}`);
    }
  }
  const donneesLivrees: Partial<Record<CodeModule, Readonly<Record<string, unknown>>>> = {};
  for (const [code, res] of livres) if (res.donnees) donneesLivrees[code] = res.donnees;
  const bons = { ...(Object.keys(aLaLivraison).length ? { aLaLivraison } : {}), ...(couvertures.length ? { couvertures } : {}) };
  if (attente.size && demande && p.port.mettreEnAttente) {
    // Phase 2 : mission NON close ; la réservation reste posée ; les données de reprise sont les résultats livrés.
    const enAttente = lignes.map((l) => l.code).filter((c) => attente.has(c));
    const saEnAttente = [...sansAmont].find(([c]) => attente.has(c));
    const saisiesReprise0 = saEnAttente ? { ...(p.saisies ?? {}), [CLE_SANS_AMONT]: { dependant: saEnAttente[0], amont: saEnAttente[1].amont, raison: saEnAttente[1].raison } } : p.saisies ?? {};
    // M17-RESERVE-1 : modules sous réserve gardés pour la reprise (aucun : saisies d'avant, même objet).
    const rsAttente = [...reserve].filter(([c]) => attente.has(c));
    const saisiesReprise = rsAttente.length ? { ...saisiesReprise0, [CLE_SOUS_RESERVE]: { modules: rsAttente.map(([c]) => c), amont: rsAttente[0]![1].amont, origine: rsAttente[0]![1].origine, raison: rsAttente[0]![1].raison } } : saisiesReprise0;
    await p.port.mettreEnAttente(demande, { devis: p.devis, livres: Object.fromEntries(livres), en_attente: enAttente, saisie: demande, saisies: saisiesReprise });
    const bilan = bilanProvisoire(p.devis, p.port, attente);
    journal.push(`attente : ${enAttente.join(', ')} non démarré(s), réservation conservée (${bilan.totalDebite} débités à ce stade)`);
    return { statut: 'en_attente_saisie', raison: null, emissions, bilan, journal, donneesLivrees, saisie: demande, enAttente, ...(arretes.length ? { arretes } : {}), ...bons };
  }
  if (p.fond && suite.size) {
    // PARCOURS-ASYNC-1 : mission NON close ; la tranche suivante reprendra les modules « à suivre ».
    journal.push(`à suivre : ${lignes.map((l) => l.code).filter((c) => suite.has(c)).join(', ')}`);
    return { statut: 'a_suivre', raison: null, emissions, bilan: bilanProvisoire(p.devis, p.port, attente), journal, donneesLivrees, enFile, ...(arretes.length ? { arretes } : {}), ...bons };
  }
  const bilan = await p.port.cloturer();
  journal.push(`clôture : ${bilan.totalDebite} débités, ${bilan.totalRembourse} remboursés, ${bilan.rendu} rendus sur ${bilan.reserve} réservés`);
  return { statut: 'terminee', raison: null, emissions, bilan, journal, donneesLivrees, ...(arretes.length ? { arretes } : {}), ...bons };
}

/** Phase 2 : état de la mission en attente (rien n'est rendu : la réservation reste posée jusqu'à la reprise ou à l'abandon). */
function bilanProvisoire(devis: DevisMission, port: PortFacturationMission, attente: ReadonlySet<CodeModule>): BilanCloture {
  const lignes = [...devis.lignes].sort((a, b) => a.ordre - b.ordre).map((l): EtatLigne => {
    const e = port.etat(l.code) ?? { code: l.code, statut: 'en_attente' as StatutModule, prixJetons: l.prix_jetons, jetonsDebites: 0, jetonsRembourses: 0, resultatVisibleLe: null, raison: null, regle: false };
    return attente.has(l.code) ? { ...e, statut: 'attente_utilisateur', raison: 'En attente de votre réponse : non démarré, rien n’est débité.' } : e;
  });
  return {
    lignes,
    totalDebite: lignes.reduce((s, l) => s + l.jetonsDebites, 0),
    totalRembourse: lignes.reduce((s, l) => s + l.jetonsRembourses, 0),
    perteAbsorbee: 0, reserve: devis.total_jetons, rendu: 0,
  };
}

// ── Port en mémoire (simulation et tests) : mêmes règles que les RPC SQL de MC-0 ──

export interface OperationPort { readonly op: 'reserver' | 'demarrer' | 'marquerVisible' | 'debiter' | 'rembourser' | 'cloturer'; readonly code?: CodeModule; readonly jetons?: number }

/**
 * FACTURE-SOURCE-1 — relances gratuites ouvertes, PARTAGÉES entre missions (miroir de la table
 * mission_relances_couverture : un compte, un module, une clé ; 7 jours ; consommée une fois).
 */
export class RelancesMemoire {
  readonly ouvertes = new Map<string, { expire: number; motif: string }>();
}

export class PortFacturationMemoire implements PortFacturationMission {
  /** Journal des opérations (les tests vérifient qu'aucun débit n'a lieu avant la validation, etc.). */
  readonly operations: OperationPort[] = [];
  private lignes = new Map<CodeModule, { l: LigneDevis; e: EtatLigne }>();
  private reserve = 0;
  private consomme = 0;
  private perte = 0;
  private cloturee = false;
  private solde: number;
  private horloge: () => number;
  /** `solde` : jetons disponibles ; `horloge` : pour resultat_visible_le. */
  private relances: RelancesMemoire;
  constructor(solde: number, horloge: () => number = () => Date.now(), relances?: RelancesMemoire) {
    this.solde = solde;
    this.horloge = horloge;
    this.relances = relances ?? new RelancesMemoire();
  }

  /** FACTURE-SOURCE-1 — même règle que `mission_relance_couverture_ouvrir` (migration à décider). */
  ouvrirRelance(code: CodeModule, cle: string, motif: string): Promise<void> {
    const x = this.lignes.get(code);
    if (!x) return Promise.reject(new Error('MODULE_INTROUVABLE'));
    if (!x.e.regle || (x.e.statut !== 'rembourse' && x.e.statut !== 'livre')) return Promise.reject(new Error(`MODULE_NON_REGLE ${code}`));
    this.relances.ouvertes.set(`${code}|${cle}`, { expire: this.horloge() + 7 * 86_400_000, motif });
    return Promise.resolve();
  }

  /** FACTURE-SOURCE-1 — même règle que `mission_module_terminer_relance` : livré, 0 débité, relance consommée ; null sinon. */
  terminerRelance(code: CodeModule, cle: string, artefacts: readonly string[], raison: string): Promise<EtatLigne | null> {
    const x = this.lignes.get(code);
    if (!x) return Promise.reject(new Error('MODULE_INTROUVABLE'));
    if (x.e.regle) return Promise.resolve(x.e);
    const k = `${code}|${cle}`;
    const r = this.relances.ouvertes.get(k);
    if (!r || r.expire <= this.horloge()) return Promise.resolve(null);
    if (!artefacts.length) return Promise.reject(new Error(`LIVRE_SANS_ARTEFACT ${code}`));
    if (x.e.statut !== 'en_cours' && x.e.statut !== 'attente_utilisateur') return Promise.reject(new Error(`MODULE_NON_DEMARRE ${code}`));
    this.relances.ouvertes.delete(k);
    if (!x.e.resultatVisibleLe) { this.maj(code, { resultatVisibleLe: new Date(this.horloge()).toISOString() }); this.operations.push({ op: 'marquerVisible', code }); }
    return Promise.resolve(this.maj(code, { statut: 'livre', jetonsDebites: 0, jetonsRembourses: 0, raison, regle: true }));
  }

  get soldeRestant(): number { return this.solde; }

  /** Phase 2 : dernière mise en attente (tests). */
  attente: { demande: DemandeSaisie; reprise: Readonly<Record<string, unknown>> } | null = null;
  mettreEnAttente(demande: DemandeSaisie, reprise: Readonly<Record<string, unknown>>): Promise<void> {
    if (this.cloturee) return Promise.reject(new Error('MISSION_CLOSE'));
    this.attente = { demande, reprise };
    // Phase 3 : même règle que mission_module_attendre (migration à décider) — modules non démarrés → attente_utilisateur.
    for (const c of (Array.isArray(reprise.en_attente) ? reprise.en_attente : []) as CodeModule[]) {
      const x = this.lignes.get(c);
      if (x && !x.e.regle && (x.e.statut === 'devis' || x.e.statut === 'en_attente')) x.e = { ...x.e, statut: 'attente_utilisateur', raison: demande.question };
    }
    return Promise.resolve();
  }

  reserver(devis: DevisMission): Promise<{ ok: true } | { ok: false; raison: string }> {
    if (this.reserve > 0) return Promise.resolve({ ok: false, raison: 'Mission déjà réservée.' });
    if (devis.total_jetons > this.solde) return Promise.resolve({ ok: false, raison: `Solde insuffisant : ${devis.total_jetons - this.solde} jetons manquent. Rien n’est réservé.` });
    this.reserve = devis.total_jetons;
    this.solde -= devis.total_jetons; // bloqués le temps de la mission, le reste est rendu à la clôture
    for (const l of devis.lignes) {
      this.lignes.set(l.code, { l, e: { code: l.code, statut: 'en_attente', prixJetons: l.prix_jetons, jetonsDebites: 0, jetonsRembourses: 0, resultatVisibleLe: null, raison: null, regle: false } });
    }
    this.operations.push({ op: 'reserver', jetons: devis.total_jetons });
    return Promise.resolve({ ok: true });
  }

  etat(code: CodeModule): EtatLigne | undefined { return this.lignes.get(code)?.e; }

  private maj(code: CodeModule, e: Partial<EtatLigne>): EtatLigne {
    const x = this.lignes.get(code)!;
    x.e = { ...x.e, ...e };
    return x.e;
  }

  demarrer(code: CodeModule): Promise<void> {
    const x = this.lignes.get(code);
    if (!x || this.reserve === 0) return Promise.reject(new Error('MISSION_NON_RESERVEE'));
    if (x.e.regle) return Promise.reject(new Error(`MODULE_DEJA_TERMINE ${code}`));
    const amontNonLivre = x.l.depend_de.find((a) => this.lignes.get(a)?.e.statut !== 'livre');
    if (amontNonLivre) return Promise.reject(new Error(`AMONT_NON_LIVRE ${code}`));
    this.maj(code, { statut: 'en_cours' });
    this.operations.push({ op: 'demarrer', code });
    return Promise.resolve();
  }

  /** MISSION-SUITE-1 — même règle que `mission_module_demarrer_sans_amont` (migration à décider). */
  demarrerSansAmont(code: CodeModule, amont: CodeModule): Promise<void> {
    const x = this.lignes.get(code);
    if (!x || this.reserve === 0) return Promise.reject(new Error('MISSION_NON_RESERVEE'));
    if (x.e.statut === 'en_cours') return Promise.resolve();
    if (x.e.regle || !['devis', 'en_attente', 'attente_utilisateur'].includes(x.e.statut)) return Promise.reject(new Error(`MODULE_DEJA_TERMINE ${code}`));
    if (!x.l.depend_de.includes(amont) || this.lignes.get(amont)?.e.statut === 'livre') return Promise.reject(new Error(`AMONT_INVALIDE ${code}`));
    if (x.l.depend_de.some((a) => a !== amont && this.lignes.get(a)?.e.statut !== 'livre')) return Promise.reject(new Error(`AMONT_NON_LIVRE ${code}`));
    this.maj(code, { statut: 'en_cours' });
    this.operations.push({ op: 'demarrer', code });
    return Promise.resolve();
  }

  marquerVisible(code: CodeModule): Promise<void> {
    const x = this.lignes.get(code);
    if (!x) return Promise.reject(new Error('MODULE_INTROUVABLE'));
    if (x.e.resultatVisibleLe) return Promise.resolve();
    if (x.e.jetonsRembourses > 0 || x.e.statut === 'rembourse' || x.e.statut === 'retire') return Promise.reject(new Error(`MODULE_DEJA_REMBOURSE ${code}`));
    if (x.e.statut === 'devis' || x.e.statut === 'en_attente') return Promise.reject(new Error(`MODULE_NON_DEMARRE ${code}`));
    this.maj(code, { resultatVisibleLe: new Date(this.horloge()).toISOString() });
    this.operations.push({ op: 'marquerVisible', code });
    return Promise.resolve();
  }

  private debiter(code: CodeModule, prix: number): number {
    const reste = Math.max(this.reserve - this.consomme, 0);
    const debit = this.cloturee ? 0 : Math.min(prix, reste);
    this.perte += prix - debit;
    this.consomme += debit;
    if (debit > 0) this.operations.push({ op: 'debiter', code, jetons: debit });
    return debit;
  }

  /** IMAGES-MISSION-1 — même règle que `mission_module_terminer_vues` (migration à décider) : débit ≤ forfait, visible. */
  terminerPartiel(code: CodeModule, jetons: number, artefacts: readonly string[], raison: string): Promise<EtatLigne> {
    const x = this.lignes.get(code);
    if (!x) return Promise.reject(new Error('MODULE_INTROUVABLE'));
    if (x.e.regle) return Promise.resolve(x.e);
    if (!artefacts.length) return Promise.reject(new Error(`LIVRE_SANS_ARTEFACT ${code}`));
    if (x.e.statut !== 'en_cours' && x.e.statut !== 'attente_utilisateur') return Promise.reject(new Error(`MODULE_NON_DEMARRE ${code}`));
    if (!Number.isInteger(jetons) || jetons < 1) return Promise.reject(new Error(`JETONS_INVALIDES ${code}`));
    if (!x.e.resultatVisibleLe) { this.maj(code, { resultatVisibleLe: new Date(this.horloge()).toISOString() }); this.operations.push({ op: 'marquerVisible', code }); }
    const debit = this.debiter(code, Math.min(jetons, x.l.prix_jetons));
    return Promise.resolve(this.maj(code, { statut: 'livre', jetonsDebites: debit, raison, regle: true }));
  }

  terminer(code: CodeModule, issue: 'livre' | 'echec' | 'annule', artefacts: readonly string[], raison?: string): Promise<EtatLigne> {
    const x = this.lignes.get(code);
    if (!x) return Promise.reject(new Error('MODULE_INTROUVABLE'));
    if (x.e.regle) return Promise.resolve(x.e);
    if (issue === 'livre') {
      if (!artefacts.length) return Promise.reject(new Error(`LIVRE_SANS_ARTEFACT ${code}`));
      if (x.e.statut !== 'en_cours' && x.e.statut !== 'attente_utilisateur') return Promise.reject(new Error(`MODULE_NON_DEMARRE ${code}`));
      const debit = this.debiter(code, x.l.prix_jetons);
      return Promise.resolve(this.maj(code, { statut: 'livre', jetonsDebites: debit, raison: raison ?? 'Livrable livré et vérifié.', regle: true }));
    }
    // Échec ou annulation : même décision que decisionModule (règle d'Albé) et que mission_module_terminer.
    const d = decisionModule({ code, statut: issue, resultat_visible_le: x.e.resultatVisibleLe }, true);
    const prefixe = raison ? `${raison} — ` : '';
    let e: EtatLigne;
    if (d.action === 'debiter') {
      const debit = this.debiter(code, x.l.prix_jetons);
      e = this.maj(code, { statut: issue, jetonsDebites: debit, raison: `${prefixe}${d.raison}`, regle: true });
    } else {
      this.operations.push({ op: 'rembourser', code, jetons: x.l.prix_jetons });
      e = this.maj(code, { statut: 'rembourse', jetonsRembourses: x.l.prix_jetons, raison: `${prefixe}${d.raison}`, regle: true });
    }
    // Cascade : dépendants (obligatoires, transitifs) non démarrés → retirés et remboursés.
    const file: CodeModule[] = [code];
    const vus = new Set<CodeModule>([code]);
    while (file.length) {
      const c = file.shift()!;
      for (const y of this.lignes.values()) {
        if (!y.l.depend_de.includes(c) || y.e.regle) continue;
        // MISSION-SUITE-1 : comme la base (CTE récursive), la cascade traverse un dépendant démarré sans son amont.
        if (y.e.statut === 'en_cours' && !vus.has(y.l.code)) { vus.add(y.l.code); file.push(y.l.code); }
        if (y.e.statut !== 'devis' && y.e.statut !== 'en_attente') continue;
        this.operations.push({ op: 'rembourser', code: y.l.code, jetons: y.l.prix_jetons });
        y.e = { ...y.e, statut: 'retire', jetonsRembourses: y.l.prix_jetons, raison: `Dépend de ${code}, arrêté : non démarré, remboursé.`, regle: true };
        file.push(y.l.code);
      }
    }
    return Promise.resolve(e);
  }

  async cloturer(): Promise<BilanCloture> {
    if (!this.cloturee) {
      for (const x of [...this.lignes.values()].sort((a, b) => a.l.ordre - b.l.ordre)) {
        if (!x.e.regle) await this.terminer(x.l.code, 'annule', [], 'Mission close avant la fin de ce module');
      }
      this.cloturee = true;
      this.solde += this.reserve - this.consomme; // reste rendu
      this.operations.push({ op: 'cloturer', jetons: this.consomme });
    }
    const lignes = [...this.lignes.values()].sort((a, b) => a.l.ordre - b.l.ordre).map((x) => x.e);
    return {
      lignes,
      totalDebite: this.consomme,
      totalRembourse: lignes.reduce((s, l) => s + l.jetonsRembourses, 0),
      perteAbsorbee: this.perte,
      reserve: this.reserve,
      rendu: this.reserve - this.consomme,
    };
  }
}
