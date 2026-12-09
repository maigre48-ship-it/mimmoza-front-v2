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
import type { ValidationMission } from '../mission-carte/configurateur.ts';
import {
  PanneModule, TravailEnFile, executerMission, reprendreMission,
  type ContexteExecution, type Executeur, type Executeurs, type PortFacturationMission, type Prealable, type RapportExecution, type ResultatModule,
} from '../mission-carte/execution.ts';
import { PHRASE_DEPEND_DU_PC } from '../moteur/fileMoteur.ts';
import { ajouterEmission, bornerPoint, noter, suivi, type PointMission } from './point.ts';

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
}

/** Exécutant d'un module LONG : dépose un travail (idempotent par `cle`), relit son état, transforme son résultat. */
export interface ExecuteurLong {
  enfiler(c: ContexteExecution, cle: string): Promise<{ travailId: string }>;
  lire(travailId: string): Promise<EtatTravail | null>;
  finaliser(resultat: Readonly<Record<string, unknown>>, c: ContexteExecution): Promise<ResultatModule>;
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

/** Exécutant d'un module LONG : dépose le travail, puis relit son état à chaque tranche. Jamais d'attente silencieuse. */
function executeurDeFile(code: CodeModule, long: ExecuteurLong, p: ParametresTranche, sauver: () => Promise<void>): Executeur {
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
  };
  const commun = {
    devis: p.point.devis, executeurs, port: p.port, maintenant: debut, horloge: p.horloge,
    delaiModuleMs: p.delaiModuleMs ?? DELAI_MODULE_FOND_MS, echeance: debut + (p.budgetMs ?? BUDGET_TRANCHE_FOND_MS),
    ...(p.prealables ? { prealables: p.prealables } : {}), saisies: p.point.saisies, fond,
  };
  let rapport: RapportExecution;
  if (p.lancement) {
    rapport = await executerMission({ ...commun, validation: p.lancement.validation });
    if (rapport.statut === 'refusee') return { rapport, point: p.point, livres: new Set() };
    reserve = true;
  } else {
    // Modules déjà livrés en base : leurs données (aval) viennent du point de reprise ; jamais relancés.
    const livres = new Map<CodeModule, ResultatModule>();
    for (const l of p.point.devis.lignes) {
      const r = p.point.modules[l.code]?.resultat;
      if (estLivre(p.port, l.code)) livres.set(l.code, r ?? { blocs: [], artefacts: [] });
    }
    rapport = await reprendreMission({ ...commun, livres });
  }
  p.point.tranches += 1;
  p.point.statut = rapport.statut === 'a_suivre' ? 'a_suivre' : rapport.statut === 'en_attente_saisie' ? 'question' : 'terminee';
  noter(p.point, [`tranche ${p.point.tranches} (${new Date(debut).toISOString()})`, ...rapport.journal]);
  await sauver();
  return { rapport, point: p.point, livres: livresBase() };
}
