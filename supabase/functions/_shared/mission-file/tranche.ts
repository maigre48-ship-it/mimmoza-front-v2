// supabase/functions/_shared/mission-file/tranche.ts
// =============================================================================
// PARCOURS-ASYNC-1 — Exécution d'une mission à la carte EN TÂCHE DE FOND, par TRANCHES.
// -----------------------------------------------------------------------------
// Une tranche = une invocation de fonction Edge bornée dans le temps (lancement depuis le chat, puis la route interne
// planifiée chaque minute). Elle réutilise le moteur existant (`_shared/mission-carte/execution.ts` : mêmes règles de
// débit R1–R5, même port de facturation, mêmes exécutants) avec l'option `fond` :
//   · échéance de la tranche atteinte → les modules restants sont « à suivre » (pas de clôture, rien de remboursé) ;
//   · module LONG (service moteur) : le travail est déposé dans la file, le module reste « en cours » et la tranche
//     rend la main ; la tranche suivante relit l'état du travail (en file / en cours / fini / échec) ;
//   · question à l'utilisateur (préalable → SaisieRequise) : mécanisme existant (mission `attente_utilisateur`) ;
//   · point de reprise (point.ts) écrit : au démarrage de chaque exécution (tentative), à chaque partie montrée, et
//     AVANT que le livrable soit marqué visible puis débité.
//
// Reprise après coupure (fonction tuée en plein module) — jamais de double débit :
//   · module coupé APRÈS le calcul et AVANT le débit : le résultat sauvé est livré tel quel (pas de nouveau calcul) ;
//     `mission_module_terminer` est idempotent (regle_le) : un second appel ne débite rien ;
//   · module coupé pendant le calcul : il est relancé (mission_module_demarrer est idempotent sur « en_cours ») ; au
//     bout de `tentativesMax` exécutions coupées, il est arrêté en PANNE : remboursé s'il n'avait rien montré, dû sinon
//     (règle d'Albé, appliquée par la base) ;
//   · module déjà livré en base : jamais relancé ; ses données sont relues dans le point de reprise.
// Module PUR : base, file du moteur et horloge sont injectées (tests hors réseau : tranche.test.ts).
// =============================================================================

import type { CodeModule } from '../billing/catalogue.ts';
import type { Bloc } from '../conversation/blocs.ts';
import type { LigneDevis } from '../billing/mission.ts';
import type { ValidationMission } from '../mission-carte/configurateur.ts';
import {
  PanneModule, TravailEnFile, executerMission, reprendreMission,
  type ContexteExecution, type Executeur, type Executeurs, type PortFacturationMission, type Prealable, type RapportExecution, type ResultatModule,
} from '../mission-carte/execution.ts';
import { PHRASE_DEPEND_DU_PC } from '../moteur/fileMoteur.ts';
import { CLE_SANS_AMONT, CLE_SOUS_RESERVE, type PoursuiteSansAmont } from '../mission-carte/sans-amont.ts';
import { ajouterEmission, blocsLivres, bornerPoint, noter, suivi, type PointMission } from './point.ts';

// ── Durées (fonction Edge, doc Supabase « Limits » lue le 09/12/2026 : horloge murale 150 s (Free) / 400 s (Pro),
//    délai d'inactivité de la requête 150 s, CPU 2 s par worker) ───────────────────────────────────────────────
/** Budget d'une tranche lancée depuis le chat (le tour du modèle tourne aussi dans la même requête). */
export const BUDGET_TRANCHE_CHAT_MS = 45_000;
/** Budget d'une tranche de la route planifiée (+ un module de 40 s au plus démarré juste avant : ≤ 100 s < 150 s). */
export const BUDGET_TRANCHE_FOND_MS = 60_000;
export const DELAI_MODULE_FOND_MS = 40_000;
/** Exécutions coupées tolérées pour un même module avant de l'arrêter en panne. */
export const TENTATIVES_MAX = 2;
/** Attente maximale d'un travail resté « en file » (moteur jamais allumé) avant d'arrêter le module (remboursé). */
export const ATTENTE_MOTEUR_MAX_MS = 24 * 3600_000;

// ── Modules longs (file du service moteur) ───────────────────────────────────

export interface EtatTravail {
  readonly statut: 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'annule';
  readonly progression?: number | null;
  readonly etape?: string | null;
  readonly erreur?: string | null;
  readonly resultat?: Readonly<Record<string, unknown>> | null;
  /** FILM-MISSION-1 : dernière nouvelle du travail (`maj_le` de la file) ; lue seulement par un module à délais propres. */
  readonly majLe?: string | null;
}

/**
 * FILM-MISSION-1 (L4) — délais PROPRES à un module long. Absents (cas du moteur, M07) : règle d'avant, inchangée
 * (24 h « en file » au plus, `attenteMoteurMaxMs` ; aucun plafond « en cours »).
 */
export interface DelaisModuleLong {
  /** Délai TOTAL depuis le dépôt, en file OU en cours : au-delà, le module est arrêté (remboursé s'il n'a rien montré). */
  readonly livraisonMaxMs: number;
  /** Travail « en cours » sans nouvelles (`majLe`) depuis plus longtemps : poste coupé sans redémarrage → arrêté. */
  readonly silenceMaxMs: number;
  /** Nom du service dans les messages (« la machine de rendu »). */
  readonly service: string;
  /** Phrase dite pendant l'attente (aucun délai garanti). */
  readonly phraseAttente: string;
}

/**
 * IMAGES-MISSION-1 — règlement À L'UNITÉ d'un module long livré en partie (M14 : seules les vues livrées en définition
 * finale sont débitées). `jetons` < forfait figé au devis ; `raison` dit ce qui est débité et ce qui ne l'est pas.
 */
export interface ReglementPartiel { readonly jetons: number; readonly raison: string }

/** Exécutant d'un module LONG : dépose un travail (idempotent par `cle`), relit son état, transforme son résultat. */
export interface ExecuteurLong {
  enfiler(c: ContexteExecution, cle: string): Promise<{ travailId: string }>;
  lire(travailId: string): Promise<EtatTravail | null>;
  finaliser(resultat: Readonly<Record<string, unknown>>, c: ContexteExecution): Promise<ResultatModule>;
  /** FILM-MISSION-1 : délais propres au module (absents : règle d'avant). */
  readonly delais?: DelaisModuleLong;
  /** FILM-MISSION-1 : retire le travail de la file quand le module est arrêté par un délai (best effort ; rend true si retiré). */
  abandonner?(travailId: string, raison: string): Promise<boolean>;
  /**
   * SECOND-BILAN-RECALC-1 — facultatif (absent : rien ne change). Appelé en fin de tranche pour un module LONG déjà
   * LIVRÉ, tant que le point de reprise ne porte pas sa marque `recalcul` : complément à montrer quand un module amont
   * qu'il n'attendait pas est livré APRÈS lui (M13 livré après M07). Rend null s'il n'y a rien à recalculer. Ne touche
   * jamais à la facturation (aucun démarrage, aucun débit, aucun remboursement).
   */
  recalculer?(r: { readonly resultat: ResultatModule; readonly travailId: string | null; readonly livres: ReadonlyMap<CodeModule, ResultatModule> }): Promise<ComplementRecalcule | null>;
  /**
   * IMAGES-MISSION-1 — règlement à l'unité (pur, relu sur le résultat SAUVÉ) : null = forfait entier (code d'avant) ;
   * sinon le module est livré par `PortFacturationMission.terminerPartiel` au montant dit. Absent : règle d'avant.
   */
  reglementPartiel?(resultat: ResultatModule, ligne: LigneDevis): ReglementPartiel | null;
}

/**
 * PARCOURS-INTEGRATION-6 — levée par `enfiler` quand le module ne peut pas encore déposer son travail parce qu'un module
 * amont n'a pas produit ce qu'il rend (M14 / M15 sur « Maquette produite par M07 (à venir) », M07 pas encore livré). Le
 * module reste « en cours », RIEN n'est déposé, la mission est « à suivre » ; au-delà de `attenteMaxMs` (délai PROPRE au
 * module) depuis la première attente, il est arrêté en panne motivée → remboursé (rien montré). Module à délais propres
 * seulement (`delais`) ; ailleurs : erreur ordinaire (panne), comme avant.
 */
export class AttenteAmont extends Error {
  readonly attenteMaxMs: number;
  // Pas de propriété de paramètre : ce module est aussi chargé par les tests du site (Node, types effacés seulement).
  constructor(libelle: string, attenteMaxMs: number) { super(libelle); this.name = 'AttenteAmont'; this.attenteMaxMs = attenteMaxMs; }
}

/** SECOND-BILAN-RECALC-1 : complément recalculé d'un module long livré (blocs montrés, données ajoutées, déclencheur). */
export interface ComplementRecalcule {
  readonly blocs: Bloc[];
  /** Ajoutées aux données du module (clés nouvelles seulement, jamais celles d'avant). */
  readonly donnees: Readonly<Record<string, unknown>>;
  readonly le: string;
  /** Module dont la livraison a déclenché le recalcul (M13). */
  readonly declencheur: CodeModule;
  /** Ligne du journal de la mission. */
  readonly journal: string;
}

/** Dépôt du point de reprise (agent_missions.etat.mission_file en réel ; mémoire dans les tests). */
export interface DepotPoint {
  lire(): Promise<PointMission | null>;
  ecrire(json: string, point: PointMission): Promise<void>;
}

export interface ParametresTranche {
  readonly port: PortFacturationMission;
  readonly depot: DepotPoint;
  /** Point de reprise : relu par l'appelant (`nouveauPoint` au lancement). */
  readonly point: PointMission;
  readonly executeurs: Executeurs;
  readonly longs?: Partial<Record<CodeModule, ExecuteurLong>>;
  readonly prealables?: Partial<Record<CodeModule, Prealable>>;
  readonly horloge: () => number;
  readonly budgetMs?: number;
  readonly delaiModuleMs?: number;
  readonly tentativesMax?: number;
  readonly attenteMoteurMaxMs?: number;
  /** Première tranche (depuis le chat) : validation explicite → réservation par `executerMission` (R1). */
  readonly lancement?: { readonly validation: ValidationMission };
  /** Réponses de l'utilisateur ajoutées par cette tranche (reprise après une question). */
  readonly saisies?: Readonly<Record<string, unknown>>;
  /** MISSION-FOND-2 (tests) : poursuite sans amont ; défaut = interrupteur COPILOT_MISSION_M13_SANS_M06 (comme `executerMission`). */
  readonly sansAmont?: PoursuiteSansAmont | null;
  /** M17-RESERVE-1 (tests) : défaut = interrupteurs, comme `executerMission`. */
  readonly sousReserve?: readonly CodeModule[] | null;
}

export interface ResultatTranche {
  readonly rapport: RapportExecution;
  readonly point: PointMission;
  /** Modules livrés en base (après la tranche). */
  readonly livres: ReadonlySet<CodeModule>;
}

const estLivre = (port: PortFacturationMission, code: CodeModule) => port.etat(code)?.statut === 'livre';

/** Exécutant d'un module ordinaire, enveloppé : tentatives comptées et sauvées, parties montrées sauvées, résultat sauvé rejoué. */
function envelopper(code: CodeModule, ex: Executeur | undefined, p: ParametresTranche, sauver: () => Promise<void>, max: number): Executeur | undefined {
  if (!ex) return undefined;
  return async (c) => {
    const s = suivi(p.point, code);
    if (s.resultat) { noter(p.point, [`${code} : résultat déjà calculé avant la coupure, livré sans nouveau calcul`]); return s.resultat; }
    s.tentatives += 1;
    await sauver(); // AVANT l'exécution : une coupure pendant le calcul sera comptée
    if (s.tentatives > max) throw new PanneModule(`exécution interrompue ${max} fois (coupure du serveur) : module arrêté`);
    return await ex({
      ...c,
      montrerPartiel: async (blocs) => {
        // Fond : sauvé d'abord (une écriture impossible = panne avant tout affichage = remboursé), puis marqué
        // « visible » ; l'affichage ne montre QUE les blocs des modules marqués visibles en base (etats.ts).
        ajouterEmission(p.point, { code, blocs, partiel: true });
        await sauver();
        await c.montrerPartiel(blocs);
      },
    });
  };
}

/**
 * SECOND-BILAN-RECALC-1 — fin de tranche : pour chaque module LONG livré qui sait se recalculer (`recalculer`) et dont
 * le point ne porte pas encore la marque `recalcul`, le complément est calculé, montré (une émission), ajouté aux
 * données du module, et la marque est posée ; tout est écrit par la sauvegarde de fin de tranche (une coupure avant elle :
 * la tranche suivante refait le même calcul, une seule émission). Aucune opération de facturation. Une erreur est notée
 * au journal, jamais bloquante (le module reste livré tel quel).
 */
async function recalculsApresLivraison(p: ParametresTranche): Promise<void> {
  for (const l of p.point.devis.lignes) {
    const long = p.longs?.[l.code];
    if (!long?.recalculer || !estLivre(p.port, l.code)) continue;
    const s = p.point.modules[l.code];
    if (!s?.resultat || s.recalcul) continue;
    const livres = new Map<CodeModule, ResultatModule>();
    for (const x of p.point.devis.lignes) {
      const r = p.point.modules[x.code]?.resultat;
      if (r && estLivre(p.port, x.code)) livres.set(x.code, r);
    }
    try {
      const c = await long.recalculer({ resultat: s.resultat, travailId: s.travail?.id ?? null, livres });
      if (!c) continue;
      s.resultat = { ...s.resultat, donnees: { ...(s.resultat.donnees ?? {}), ...c.donnees } };
      s.recalcul = { le: c.le, declencheur: c.declencheur };
      p.point.emissions.push({ code: l.code, blocs: c.blocs, partiel: false });
      noter(p.point, [c.journal]);
    } catch (e) {
      noter(p.point, [`${l.code} : recalcul impossible (${(e instanceof Error ? e.message : String(e)).slice(0, 200)}) ; résultat livré inchangé`]);
    }
  }
}

const heures = (ms: number) => { const h = ms / 3600_000; return h >= 48 && Number.isInteger(h / 24) ? `${h / 24} jours` : `${Math.round(h)} h`; };

/**
 * FILM-MISSION-1 (L4) — exécutant d'un module LONG à DÉLAIS PROPRES (film : 7 jours). Mêmes étapes que
 * `executeurDeFile`, plus : (a) délai TOTAL depuis le dépôt, en file comme en cours ; (b) plafond « en cours sans
 * nouvelles » (poste coupé en plein travail et jamais redémarré) ; (c) le travail est retiré de la file quand le module
 * est arrêté. Arrêt = PanneModule MOTIVÉE → remboursé par la règle R3 s'il n'a rien montré (un module long ne montre
 * rien avant `finaliser`). Un travail TERMINÉ est toujours livré (même relu juste après l'échéance).
 */
function executeurDeFileAvecDelais(code: CodeModule, long: ExecuteurLong, d: DelaisModuleLong, p: ParametresTranche, sauver: () => Promise<void>): Executeur {
  const arreter = async (travailId: string, raison: string): Promise<never> => {
    let retire = false;
    try { retire = long.abandonner ? await long.abandonner(travailId, raison) : false; } catch { retire = false; }
    throw new PanneModule(`${raison}${retire ? ' ; travail retiré de la file' : ''} : module arrêté et remboursé s’il n’a rien montré`);
  };
  return async (c) => {
    const s = suivi(p.point, code);
    if (s.resultat) return s.resultat;
    const maintenant = p.horloge();
    if (!s.travail) {
      let depot: { travailId: string };
      try {
        depot = await long.enfiler(c, `mission:${p.point.cle_mission}:${code}`);
      } catch (e) {
        // PARCOURS-INTEGRATION-6 : amont pas encore prêt (M07) → attente DITE dans la file, bornée par le délai du module.
        if (!(e instanceof AttenteAmont)) throw e;
        const depuis = s.attenteAmont?.depuis ?? new Date(maintenant).toISOString();
        const attendu = maintenant - Date.parse(depuis);
        if (Number.isFinite(attendu) && attendu > e.attenteMaxMs) {
          throw new PanneModule(`${e.message} : toujours rien après ${heures(e.attenteMaxMs)}, module arrêté et remboursé s’il n’a rien montré`);
        }
        s.attenteAmont = { depuis, libelle: e.message };
        await sauver();
        throw new TravailEnFile({ code, etat: 'en_file', libelle: e.message });
      }
      const { travailId } = depot;
      s.travail = { id: travailId, depuis: new Date(maintenant).toISOString(), etat: 'en_file', libelle: `travail déposé dans la file de la ${d.service}` };
      await sauver();
      throw new TravailEnFile({ code, etat: 'en_file', libelle: s.travail.libelle, travailId });
    }
    const t = await long.lire(s.travail.id);
    if (!t) throw new PanneModule(`travail de la ${d.service} introuvable`);
    if (t.statut === 'termine') {
      const res = await long.finaliser(t.resultat ?? {}, c);
      // IMAGES-MISSION-1 : livraison PARTIELLE sans règlement à l'unité possible ici → rien n'est montré, remboursé (R3).
      const r = long.reglementPartiel?.(res, c.ligne) ?? null;
      if (r && r.jetons < c.ligne.prix_jetons && !p.port.terminerPartiel) {
        throw new PanneModule(`livraison partielle (${r.raison}) mais règlement à l’unité indisponible sur ce serveur : rien n’est montré, module remboursé`);
      }
      return res;
    }
    if (t.statut === 'echec' || t.statut === 'annule') {
      throw new PanneModule(`la ${d.service} n’a pas pu faire ce travail : ${String(t.erreur ?? (t.statut === 'annule' ? 'travail annulé' : 'raison non transmise')).slice(0, 300)}`);
    }
    const ecoule = maintenant - Date.parse(s.travail.depuis);
    if (Number.isFinite(ecoule) && ecoule > d.livraisonMaxMs) {
      await arreter(s.travail.id, `non livré en ${heures(d.livraisonMaxMs)} (${t.statut === 'en_cours' ? 'toujours en cours' : 'jamais pris'} par la ${d.service})`);
    }
    if (t.statut === 'en_cours') {
      const nouvelles = typeof t.majLe === 'string' ? Date.parse(t.majLe) : NaN;
      if (Number.isFinite(nouvelles) && maintenant - nouvelles > d.silenceMaxMs) {
        await arreter(s.travail.id, `en cours sans nouvelles de la ${d.service} depuis plus de ${heures(d.silenceMaxMs)} (poste coupé et non redémarré ?)`);
      }
      const prog = typeof t.progression === 'number' ? t.progression : null;
      s.travail = { ...s.travail, etat: 'en_cours', progression: prog, libelle: `en cours sur la ${d.service}${prog !== null ? ` (${Math.round(prog)} %${t.etape ? ` — ${t.etape}` : ''})` : ''}` };
      await sauver();
      throw new TravailEnFile({ code, etat: 'en_cours', libelle: s.travail.libelle, travailId: s.travail.id, progression: prog });
    }
    s.travail = { ...s.travail, etat: 'attente_moteur', libelle: `en attente de la ${d.service} — ${d.phraseAttente}` };
    await sauver();
    throw new TravailEnFile({ code, etat: 'attente_moteur', libelle: s.travail.libelle, travailId: s.travail.id });
  };
}

/** Exécutant d'un module LONG : dépose le travail, puis relit son état à chaque tranche. Jamais d'attente silencieuse. */
function executeurDeFile(code: CodeModule, long: ExecuteurLong, p: ParametresTranche, sauver: () => Promise<void>): Executeur {
  // FILM-MISSION-1 (L4) : un module à délais propres (film) suit sa propre règle ; sans délais : code d'avant, inchangé.
  if (long.delais) return executeurDeFileAvecDelais(code, long, long.delais, p, sauver);
  const attenteMax = p.attenteMoteurMaxMs ?? ATTENTE_MOTEUR_MAX_MS;
  return async (c) => {
    const s = suivi(p.point, code);
    if (s.resultat) return s.resultat;
    const maintenant = p.horloge();
    if (!s.travail) {
      const { travailId } = await long.enfiler(c, `mission:${p.point.cle_mission}:${code}`);
      s.travail = { id: travailId, depuis: new Date(maintenant).toISOString(), etat: 'en_file', libelle: 'travail déposé dans la file du service moteur' };
      await sauver();
      throw new TravailEnFile({ code, etat: 'en_file', libelle: s.travail.libelle, travailId });
    }
    const t = await long.lire(s.travail.id);
    if (!t) throw new PanneModule('travail du service moteur introuvable');
    if (t.statut === 'termine') return await long.finaliser(t.resultat ?? {}, c);
    if (t.statut === 'echec' || t.statut === 'annule') {
      throw new PanneModule(`le service moteur n’a pas pu faire ce travail : ${String(t.erreur ?? (t.statut === 'annule' ? 'travail annulé' : 'raison non transmise par le moteur')).slice(0, 300)}`);
    }
    if (t.statut === 'en_cours') {
      const prog = typeof t.progression === 'number' ? t.progression : null;
      s.travail = { ...s.travail, etat: 'en_cours', progression: prog, libelle: `en cours sur le service moteur${prog !== null ? ` (${Math.round(prog)} %${t.etape ? ` — ${t.etape}` : ''})` : ''}` };
      await sauver();
      throw new TravailEnFile({ code, etat: 'en_cours', libelle: s.travail.libelle, travailId: s.travail.id, progression: prog });
    }
    // en_attente : le moteur n'a pas pris le travail.
    const attendu = maintenant - Date.parse(s.travail.depuis);
    if (Number.isFinite(attendu) && attendu > attenteMax) {
      throw new PanneModule(`le service moteur n’a pas pris ce travail en ${Math.round(attenteMax / 3600_000)} h (poste moteur éteint ?) : module arrêté`);
    }
    s.travail = { ...s.travail, etat: 'attente_moteur', libelle: `en attente du moteur — ${PHRASE_DEPEND_DU_PC}` };
    await sauver();
    throw new TravailEnFile({ code, etat: 'attente_moteur', libelle: s.travail.libelle, travailId: s.travail.id });
  };
}

/**
 * IMAGES-MISSION-1 — port de la tranche pour les modules longs réglés À L'UNITÉ : au moment de rendre le résultat visible
 * (après la sauvegarde du point, avant le débit), une livraison partielle est réglée par `terminerPartiel` (visible + débit
 * des seules unités livrées, dans le même geste) ; le `terminer('livre')` qui suit relit la ligne déjà réglée. Si ce
 * règlement échoue, RIEN n'a été rendu visible : le moteur arrête le module en panne → remboursé (R3). Tout autre module,
 * et une livraison complète, passent par le port d'origine, inchangé.
 */
function portReglementPartiel(base: PortFacturationMission, p: ParametresTranche): PortFacturationMission {
  const partiel = (code: CodeModule): (ReglementPartiel & { artefacts: readonly string[] }) | null => {
    const long = p.longs?.[code];
    const res = p.point.modules[code]?.resultat;
    const ligne = p.point.devis.lignes.find((l) => l.code === code);
    if (!long?.reglementPartiel || !res || !ligne) return null;
    const r = long.reglementPartiel(res, ligne);
    return r && r.jetons < ligne.prix_jetons ? { ...r, artefacts: res.artefacts } : null;
  };
  const reglesIci = new Set<CodeModule>();
  return {
    reserver: (d) => base.reserver(d),
    demarrer: (code) => base.demarrer(code),
    marquerVisible: async (code) => {
      const r = partiel(code);
      if (!r) return await base.marquerVisible(code);
      if (!base.terminerPartiel) throw new PanneModule('règlement à l’unité indisponible sur ce serveur');
      await base.terminerPartiel(code, r.jetons, r.artefacts, r.raison);
      reglesIci.add(code);
    },
    terminer: async (code, issue, artefacts, raison) => {
      const deja = base.etat(code);
      if (issue === 'livre' && reglesIci.has(code) && deja?.regle) return deja;
      return await base.terminer(code, issue, artefacts, raison);
    },
    etat: (code) => base.etat(code),
    cloturer: () => base.cloturer(),
    ...(base.mettreEnAttente ? { mettreEnAttente: (dm: Parameters<NonNullable<PortFacturationMission['mettreEnAttente']>>[0], rp: Readonly<Record<string, unknown>>) => base.mettreEnAttente!(dm, rp) } : {}),
    ...(base.terminerPartiel ? { terminerPartiel: (c: CodeModule, j: number, a: readonly string[], rs: string) => base.terminerPartiel!(c, j, a, rs) } : {}),
  };
}

/**
 * M17-TRANCHES-1 — port de la REPRISE quand des blocs ont été relus dans `emissions` : si la tranche pose une question
 * (`mettreEnAttente`), les données de reprise rangées en base gardent, pour ces modules, la forme d'avant (blocs vides) :
 * les blocs relus ne sont jamais écrits une seconde fois (ils restent dans `emissions`). Rien d'autre ne change ; sans
 * bloc relu ou sans `mettreEnAttente`, c'est le port d'origine, le même objet.
 */
function portSansBlocsRelus(base: PortFacturationMission, relus: ReadonlySet<CodeModule>): PortFacturationMission {
  if (!relus.size || !base.mettreEnAttente) return base;
  const sansBlocs = (livres: unknown): unknown => (livres && typeof livres === 'object' && !Array.isArray(livres)
    ? Object.fromEntries(Object.entries(livres as Record<string, unknown>).map(([code, r]) => [code, relus.has(code as CodeModule) && r && typeof r === 'object' ? { ...r, blocs: [] } : r]))
    : livres);
  return {
    reserver: (d) => base.reserver(d),
    demarrer: (code) => base.demarrer(code),
    marquerVisible: (code) => base.marquerVisible(code),
    terminer: (code, issue, artefacts, raison) => base.terminer(code, issue, artefacts, raison),
    etat: (code) => base.etat(code),
    cloturer: () => base.cloturer(),
    mettreEnAttente: (dm, rp) => base.mettreEnAttente!(dm, { ...rp, livres: sansBlocs(rp.livres) }),
    ...(base.terminerPartiel ? { terminerPartiel: (c: CodeModule, j: number, a: readonly string[], rs: string) => base.terminerPartiel!(c, j, a, rs) } : {}),
  };
}

/**
 * Une TRANCHE : lancement (réservation, R1) ou reprise, puis les modules restants jusqu'à l'échéance de la tranche.
 * Rend le rapport du moteur : `a_suivre` (à reprendre à la prochaine tranche), `en_attente_saisie` (question posée),
 * `terminee` (close, reste rendu) ou `refusee` (rien réservé).
 */
export async function avancerTranche(p: ParametresTranche): Promise<ResultatTranche> {
  const debut = p.horloge();
  const max = p.tentativesMax ?? TENTATIVES_MAX;
  let reserve = !p.lancement; // pas d'écriture du point avant la réservation (la mission n'existe pas encore en base)
  const livresBase = () => new Set(p.point.devis.lignes.map((l) => l.code).filter((c) => estLivre(p.port, c)));
  const sauver = async () => {
    if (!reserve) return;
    p.point.maj_le = new Date(p.horloge()).toISOString();
    await p.depot.ecrire(bornerPoint(p.point, livresBase()), p.point);
  };
  if (p.saisies) p.point.saisies = { ...p.point.saisies, ...p.saisies };

  const executeurs: Executeurs = {};
  for (const l of p.point.devis.lignes) {
    const long = p.longs?.[l.code];
    const ex = long ? executeurDeFile(l.code, long, p, sauver) : envelopper(l.code, p.executeurs[l.code], p, sauver, max);
    if (ex) executeurs[l.code] = async (c) => { reserve = true; return await ex(c); };
  }
  const fond = {
    avantLivraison: async (code: CodeModule, res: ResultatModule) => {
      reserve = true;
      const s = suivi(p.point, code);
      s.resultat = res;
      if (s.travail) s.travail = { ...s.travail, etat: 'en_cours', libelle: 'terminé par le service moteur' };
      ajouterEmission(p.point, { code, blocs: res.blocs, partiel: false });
      await sauver(); // AVANT le marquage « visible » et le débit
    },
    // MISSION-FOND-2 (D-MS1-6) : M13 démarré sans M06 → la poursuite est relue à la tranche suivante (même clé que la
    // mise en attente du mode synchrone, CLE_SANS_AMONT) ; jamais appelé interrupteur COPILOT_MISSION_M13_SANS_M06 éteint.
    poursuiteSansAmont: async (x: { readonly dependant: CodeModule; readonly amont: CodeModule; readonly raison: string }) => {
      reserve = true;
      p.point.saisies[CLE_SANS_AMONT] = { dependant: x.dependant, amont: x.amont, raison: x.raison };
      noter(p.point, [`${x.dependant} : poursuite sans ${x.amont} gardée pour les tranches suivantes`]);
      await sauver();
    },
    // M17-RESERVE-1 : M17 / M13b démarrés sous réserve derrière M13 poursuivi sans M06 → relus à la tranche suivante ;
    // jamais appelé interrupteurs COPILOT_MISSION_M17_SOUS_RESERVE et COPILOT_MISSION_M13B_TRESORERIE éteints.
    sousReserve: async (x: { readonly modules: readonly CodeModule[]; readonly amont: CodeModule; readonly origine: CodeModule; readonly raison: string }) => {
      reserve = true;
      p.point.saisies[CLE_SOUS_RESERVE] = { modules: [...x.modules], amont: x.amont, origine: x.origine, raison: x.raison };
      noter(p.point, [`${x.modules.join(', ')} : démarré(s) sous réserve, gardé(s) pour les tranches suivantes`]);
      await sauver();
    },
    // MISSION-FOND-2 (§ 5.2 de MISSION-ASYNC-1) : bon remis gardé (blocs + données) pour la publication de fin de mission ;
    // jamais appelé sans module réglé à la livraison (COPILOT_MISSION_RENDUS_MAQUETTE éteint).
    bonRemis: async (code: CodeModule, blocs: readonly Bloc[], donnees: Readonly<Record<string, unknown>>) => {
      reserve = true;
      ajouterEmission(p.point, { code, blocs, partiel: false });
      p.point.a_la_livraison = { ...(p.point.a_la_livraison ?? {}), [code]: donnees };
      await sauver();
    },
  };
  // IMAGES-MISSION-1 : port enveloppé SEULEMENT si un module long du devis se règle à l'unité ; sinon le même objet.
  const unite = p.point.devis.lignes.some((l) => !!p.longs?.[l.code]?.reglementPartiel);
  const commun = {
    devis: p.point.devis, executeurs, port: unite ? portReglementPartiel(p.port, p) : p.port, maintenant: debut, horloge: p.horloge,
    delaiModuleMs: p.delaiModuleMs ?? DELAI_MODULE_FOND_MS, echeance: debut + (p.budgetMs ?? BUDGET_TRANCHE_FOND_MS),
    ...(p.prealables ? { prealables: p.prealables } : {}), saisies: p.point.saisies, fond,
    ...(p.sansAmont !== undefined ? { sansAmont: p.sansAmont } : {}),
    ...(p.sousReserve !== undefined ? { sousReserve: p.sousReserve } : {}),
  };
  let rapport: RapportExecution;
  if (p.lancement) {
    rapport = await executerMission({ ...commun, validation: p.lancement.validation });
    if (rapport.statut === 'refusee') return { rapport, point: p.point, livres: new Set() };
    reserve = true;
  } else {
    // Modules déjà livrés en base : leurs données (aval) viennent du point de reprise ; jamais relancés.
    // M17-TRANCHES-1 : leurs BLOCS, que `bornerPoint` retire de `modules`, sont relus dans `emissions` (lecture seule,
    // le point ne grossit pas) : un module en aval d'une tranche postérieure (M17) les voit comme en un seul tenant.
    const livres = new Map<CodeModule, ResultatModule>();
    const relus = new Set<CodeModule>();
    for (const l of p.point.devis.lignes) {
      if (!estLivre(p.port, l.code)) continue;
      const r = p.point.modules[l.code]?.resultat ?? { blocs: [], artefacts: [] };
      const blocs = r.blocs.length ? r.blocs : blocsLivres(p.point, l.code);
      if (blocs.length && !r.blocs.length) relus.add(l.code);
      livres.set(l.code, relus.has(l.code) ? { ...r, blocs } : r);
    }
    rapport = await reprendreMission({ ...commun, port: portSansBlocsRelus(commun.port, relus), livres });
  }
  // MISSION-FOND-2 : bons remis dans TOUTES les tranches (point de reprise), pour la carte de M07 de la fin de mission.
  // Aucun bon : rapport d'avant (même objet).
  if (p.point.a_la_livraison && Object.keys(p.point.a_la_livraison).length) {
    rapport = { ...rapport, aLaLivraison: { ...p.point.a_la_livraison, ...(rapport.aLaLivraison ?? {}) } };
  }
  p.point.tranches += 1;
  p.point.statut = rapport.statut === 'a_suivre' ? 'a_suivre' : rapport.statut === 'en_attente_saisie' ? 'question' : 'terminee';
  noter(p.point, [`tranche ${p.point.tranches} (${new Date(debut).toISOString()})`, ...rapport.journal]);
  await recalculsApresLivraison(p);
  await sauver();
  return { rapport, point: p.point, livres: livresBase() };
}
