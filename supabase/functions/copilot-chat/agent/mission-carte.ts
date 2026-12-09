// supabase/functions/copilot-chat/agent/mission-carte.ts
// =============================================================================
// CONFIG-1 — Outil de l'agent `mission_carte` : proposer une mission à la carte DANS le chat (configurateur), lire la
// sélection (devis recalculé par le code), puis — après la validation EXPLICITE de l'utilisateur, lue dans son message —
// exécuter module par module.
//
// INTERRUPTEUR : COPILOT_MISSION_CARTE=actif (ÉTEINT par défaut). Éteint, l'outil n'est PAS dans TOOLS : ce que voit
// le modèle (golden T0.4) et le registre (registre.json) sont inchangés.
//
// Deux modes :
//   · RÉEL (MISSION-CARTE-2) : `deps.reel` fourni par index.ts quand l'interrupteur est allumé — solde de credit_accounts,
//     port Supabase (RPC MC-0, _shared/mission-carte/port-supabase.ts), exécutants branchés sur les moteurs existants
//     (agent/mission-carte-reels.ts), pré-vol des services, délai par module et durée maximale ;
//   · SIMULATION (CONFIG-1) : sans `deps.reel` — modules FICTIFS (simulation.ts), port EN MÉMOIRE ; tests et démonstration.
// =============================================================================

import { packMission } from '../../_shared/billing/catalogue.ts';
import type { Bloc, MessageBlocs, ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import {
  PACK_PAR_DEFAUT, blocConfigurateur, devisDeSelection, lireValidation, missionCarteActive, selectionDuPack,
  type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission, type Executeurs, type PortFacturationMission } from '../../_shared/mission-carte/execution.ts';
import { MARQUE_FICTIF, executeursFictifs } from '../../_shared/mission-carte/simulation.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
import { projetMissionDuRapport } from './mission-carte-documents.ts';
// BANQUE-DECLENCHEMENT-1 : document demandé dans le message reçu (M17 / M18) → coché au configurateur avec ses prérequis.
import { documentsDuContexte, selectionDocumentMission } from './document-mission.ts';

export const OUTIL_MISSION_CARTE = 'mission_carte';

export const OUTIL_MISSION_CARTE_DEF = {
  name: OUTIL_MISSION_CARTE,
  description:
    'Mission à la carte dans le chat (pas de nouvel écran). « proposer » : affiche le configurateur (modules à cocher, ' +
    'dépendances, prix en jetons du catalogue Mimmoza, total calculé par le code) pour l’adresse donnée, pack Faisabilité ' +
    'coché par défaut. « devis » : recalcule le devis d’une liste de modules (codes M01…). « valider » : à appeler ' +
    'UNIQUEMENT quand le message de l’utilisateur porte la validation explicite du configurateur (bouton « Valider la ' +
    'mission » puis confirmation) ; le serveur relit la sélection dans ce message, recalcule le devis et exécute module ' +
    'par module. N’annonce jamais un prix ou un total qui ne vient pas de cet outil.',
  input_schema: {
    type: 'object' as const,
    properties: {
      operation: { type: 'string', enum: ['proposer', 'devis', 'valider'], description: 'proposer | devis | valider' },
      adresse: { type: 'string', description: 'Adresse du terrain donnée par l’utilisateur (proposer).' },
      pack: { type: 'string', enum: ['faisabilite', 'express'], description: 'Pack coché au départ (défaut : faisabilite).' },
      modules: { type: 'array', items: { type: 'string' }, description: 'Codes des modules (devis), ex. ["M01","M05"].' },
    },
    required: ['operation'],
  },
  available_in_modes: ['advanced', 'report'] as Array<'quick' | 'advanced' | 'report'>,
};

/** Outils ajoutés à TOOLS : AUCUN quand l'interrupteur est éteint. */
export function outilsMissionCarte(lire: (k: string) => string | undefined): typeof OUTIL_MISSION_CARTE_DEF[] {
  return missionCarteActive(lire) ? [OUTIL_MISSION_CARTE_DEF] : [];
}

const RE_MISSION = /\b(mission|dossier complet|pack|faisabilit[ée]|configurateur|devis|à la carte|a la carte)\b/i;
/** Le tour parle d'une mission à la carte, ou porte la validation du configurateur. Toujours faux si l'interrupteur est éteint. */
export function missionCartePertinente(textes: readonly string[], lire: (k: string) => string | undefined): boolean {
  if (!missionCarteActive(lire)) return false;
  return textes.some((t) => typeof t === 'string' && ((t.includes('```mimmoza-action') && lireValidation(t) !== null) || RE_MISSION.test(t)));
}

/** Consigne du tour quand le message porte la validation explicite (sinon null). */
export function consigneMissionCarte(validation: ValidationMission | null): string | null {
  if (!validation) return null;
  return `VALIDATION DE MISSION (clic « Valider la mission » puis confirmation explicite dans le configurateur, ${validation.selection.length} module(s), ` +
    `${validation.totalJetons} jetons) : appelle l’outil ${OUTIL_MISSION_CARTE} avec operation « valider », sans redemander d’accord ni de prix. ` +
    'Ne recopie aucun montant de mémoire : restitue ceux de l’outil.';
}

/** Validation explicite portée par le message reçu (posée dans le contexte du tour par index.ts). */
export const actionMissionDuMessage = (texte: string): ValidationMission | null => lireValidation(texte);

/**
 * MISSION-CARTE-2 — mode RÉEL (fourni par index.ts quand l'interrupteur est allumé) : solde lu dans credit_accounts,
 * port de facturation Supabase (RPC MC-0), exécutants branchés sur les moteurs existants, pré-vol des services.
 * Absent : SIMULATION de CONFIG-1 (données fictives, port en mémoire) — tests et démonstration seulement.
 */
export interface ModeReelMissionCarte {
  /** Identité VÉRIFIÉE (JWT du chat) ; null → refus, rien n'est lancé ni débité. */
  readonly userId: string | null;
  lireSolde(): Promise<number | null>;
  creerPort(v: ValidationMission): PortFacturationMission;
  executeurs(v: ValidationMission): Executeurs;
  /** Modules impossibles sur ce serveur (service non branché) : retirés du devis, au configurateur comme à la validation. */
  readonly impossibles: readonly ModuleImpossible[];
  /** Délai d'un module et durée maximale de la mission (horloge murale de la fonction). */
  readonly delaiModuleMs?: number;
  readonly dureeMaxMs?: number;
}

export interface DependancesMissionCarte {
  maintenant?: () => number;
  nouvelId?: () => string;
  executeurs?: Executeurs;
  port?: (soldeJetons: number) => PortFacturationMission;
  reel?: ModeReelMissionCarte;
}

/** Durées par défaut du mode réel (fonction Edge : ≈ 150 s d'horloge murale par requête, modèle compris). */
export const DELAI_MODULE_MS = 40_000;
export const DUREE_MAX_MISSION_MS = 95_000;

/** Solde FICTIF de la simulation (aucun solde réel n'est lu ni modifié dans ce lot). */
export const SOLDE_FICTIF_JETONS = 2000;

type Sortie = { status: 'ok' | 'error'; source: string; message?: string; data?: Record<string, unknown> };
const SOURCE = 'mission-carte (CONFIG-1)';

function message(blocs: Bloc[], projetId?: string | null): MessageBlocs {
  return { version: 1, ...(projetId ? { projetId } : {}), blocs };
}

export async function executerOutilMissionCarte(
  input: Record<string, unknown>,
  ctx: { projet_id?: unknown; mission_carte_action?: unknown; mission_carte_document?: unknown },
  deps: DependancesMissionCarte = {},
): Promise<Sortie> {
  const maintenant = (deps.maintenant ?? Date.now)();
  const projetId = typeof ctx.projet_id === 'string' ? ctx.projet_id : null;
  const nouvelId = deps.nouvelId ?? (() => `mc-${crypto.randomUUID()}`);
  const operation = input.operation;
  const adresseBrute = typeof input.adresse === 'string' && input.adresse.trim() ? input.adresse.trim().slice(0, 200) : null;
  if (deps.reel) return await executerReel(input, ctx, deps.reel, { maintenant, horloge: deps.maintenant ?? Date.now, projetId, nouvelId, adresseBrute });

  if (operation === 'proposer' || operation === 'devis') {
    const documents = operation === 'proposer' ? documentsDuContexte(ctx.mission_carte_document) : [];
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : documents.length ? selectionDocumentMission(documents).selection
      : selectionDuPack(typeof input.pack === 'string' && packMission(input.pack) ? input.pack : PACK_PAR_DEFAUT);
    const bloc = blocConfigurateur({
      missionId: nouvelId(),
      titre: adresseBrute ? `Votre dossier pour ${adresseBrute}` : 'Votre dossier à la carte',
      adresse: adresseBrute, selection, soldeJetons: SOLDE_FICTIF_JETONS, fictif: true,
    });
    const devis = devisDeSelection(bloc.selection, { maintenant });
    return {
      status: 'ok', source: SOURCE,
      message: 'Configurateur affiché dans le chat. Les prix et le total viennent du catalogue et du calcul du devis : ne les recalcule pas. ' +
        'Invite l’utilisateur à cocher ses modules puis à cliquer « Valider la mission » ; rien n’est débité avant sa confirmation explicite. ' +
        `SIMULATION (${MARQUE_FICTIF}) : l’exécution de ce lot produit des résultats fictifs.`,
      data: {
        kind: 'mission_carte_v1', operation, simulation: true, mission_id: bloc.missionId,
        devis: {
          total_jetons: devis.total_jetons, total_eur: devis.total_eur, economie_jetons: devis.economie_jetons,
          packs: devis.packs_appliques.map((p) => p.libelle),
          lignes: devis.lignes.map((l) => ({ code: l.code, libelle: l.libelle, prix_jetons: l.prix_jetons, origine: l.origine })),
          indisponibles: devis.indisponibles, informations: devis.informations, version_grille: devis.version_grille,
        },
        mimmoza_blocs: message([bloc], projetId),
      },
    };
  }

  if (operation === 'valider') {
    const validation = (ctx.mission_carte_action ?? null) as ValidationMission | null;
    if (!validation) {
      return {
        status: 'error', source: SOURCE,
        message: 'Aucune validation explicite dans le message de l’utilisateur : rien n’est lancé ni débité. Demande-lui de cliquer « Valider la mission » dans le configurateur, puis de confirmer.',
      };
    }
    const devis = devisDeSelection(validation.selection, { maintenant });
    const port = (deps.port ?? ((s: number) => new PortFacturationMemoire(s, () => maintenant)))(SOLDE_FICTIF_JETONS);
    const rapport = await executerMission({ devis, validation, executeurs: deps.executeurs ?? executeursFictifs(), port, maintenant });
    const blocs = blocsDuRapport(devis, rapport, { fictif: true, missionId: validation.missionId });
    if (rapport.statut === 'refusee') {
      const bloc = blocConfigurateur({ missionId: nouvelId(), titre: 'Nouveau devis', selection: validation.selection, soldeJetons: SOLDE_FICTIF_JETONS, fictif: true });
      return {
        status: 'error', source: SOURCE, message: `${rapport.raison} Aucun jeton n’est débité.`,
        data: { kind: 'mission_carte_v1', operation, simulation: true, refus: rapport.raison, mimmoza_blocs: message([...blocs, bloc], projetId) },
      };
    }
    const b = rapport.bilan!;
    return {
      status: 'ok', source: SOURCE,
      message: `SIMULATION (${MARQUE_FICTIF}) : mission exécutée module par module. Dis-le clairement : les résultats sont fictifs et aucun jeton réel n’est débité. ` +
        'Restitue uniquement les montants du récapitulatif.',
      data: {
        kind: 'mission_carte_v1', operation, simulation: true, mission_id: validation.missionId,
        total_devis_jetons: devis.total_jetons, total_debite_jetons: b.totalDebite, total_rembourse_jetons: b.totalRembourse, rendu_jetons: b.rendu,
        modules: b.lignes.map((l) => ({ code: l.code, statut: l.statut, jetons_debites: l.jetonsDebites, jetons_rembourses: l.jetonsRembourses, raison: l.raison })),
        journal: rapport.journal,
        mimmoza_blocs: message(blocs, projetId),
      },
    };
  }

  return { status: 'error', source: SOURCE, message: 'operation attendue : proposer, devis ou valider.' };
}

// ── MISSION-CARTE-2 : mode réel ─────────────────────────────────────────────

const SOURCE_REEL = 'mission-carte';

async function executerReel(
  input: Record<string, unknown>,
  ctx: { projet_id?: unknown; mission_carte_action?: unknown; mission_carte_document?: unknown },
  reel: ModeReelMissionCarte,
  o: { maintenant: number; horloge: () => number; projetId: string | null; nouvelId: () => string; adresseBrute: string | null },
): Promise<Sortie> {
  const operation = input.operation;
  if (!reel.userId) {
    return { status: 'error', source: SOURCE_REEL, message: 'Identité non vérifiée : la mission à la carte demande d’être connecté. Rien n’est lancé ni débité.' };
  }
  const impossibles = reel.impossibles;

  if (operation === 'proposer' || operation === 'devis') {
    if (operation === 'proposer' && !o.adresseBrute) {
      return { status: 'error', source: SOURCE_REEL, message: 'Il manque l’adresse du terrain : demande-la (numéro, voie, commune) avant d’afficher le configurateur. Rien n’est débité.' };
    }
    // BANQUE-DECLENCHEMENT-1 : un document demandé dans le message (M17 / M18, posé par index.ts) est coché d'office,
    // avec ses prérequis ; un module non cochable ici n'est pas ajouté et sa raison est dite au modèle.
    const documents = operation === 'proposer' ? documentsDuContexte(ctx.mission_carte_document) : [];
    const doc = documents.length ? selectionDocumentMission(documents, impossibles) : null;
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : doc ? doc.selection
      : selectionDuPack(typeof input.pack === 'string' && packMission(input.pack) ? input.pack : PACK_PAR_DEFAUT);
    const solde = await reel.lireSolde();
    const bloc = blocConfigurateur({
      missionId: o.nouvelId(),
      titre: o.adresseBrute ? `Votre dossier pour ${o.adresseBrute}` : 'Votre dossier à la carte',
      adresse: o.adresseBrute, selection, impossibles, soldeJetons: solde,
    });
    const devis = devisDeSelection(bloc.selection, { maintenant: o.maintenant, impossibles });
    return {
      status: 'ok', source: SOURCE_REEL,
      message: 'Configurateur affiché dans le chat. Les prix et le total viennent du catalogue et du calcul du devis : ne les recalcule pas. ' +
        'Invite l’utilisateur à cocher ses modules puis à cliquer « Valider la mission » ; rien n’est réservé ni débité avant sa confirmation explicite. ' +
        (impossibles.length ? `Modules indisponibles ici : ${impossibles.map((i) => `${i.code} (${i.raison})`).join(', ')}. ` : '') +
        (doc?.refus.length ? `Document demandé non disponible ici : ${doc.refus.join(' ')} ` : ''),
      data: {
        kind: 'mission_carte_v1', operation, simulation: false, mission_id: bloc.missionId, solde_jetons: solde,
        devis: {
          total_jetons: devis.total_jetons, total_eur: devis.total_eur, economie_jetons: devis.economie_jetons,
          packs: devis.packs_appliques.map((p) => p.libelle),
          lignes: devis.lignes.map((l) => ({ code: l.code, libelle: l.libelle, prix_jetons: l.prix_jetons, origine: l.origine })),
          indisponibles: devis.indisponibles, informations: devis.informations, version_grille: devis.version_grille,
        },
        mimmoza_blocs: message([bloc], o.projetId),
      },
    };
  }

  if (operation === 'valider') {
    const validation = (ctx.mission_carte_action ?? null) as ValidationMission | null;
    if (!validation) {
      return {
        status: 'error', source: SOURCE_REEL,
        message: 'Aucune validation explicite dans le message de l’utilisateur : rien n’est lancé ni débité. Demande-lui de cliquer « Valider la mission » dans le configurateur, puis de confirmer.',
      };
    }
    const devis = devisDeSelection(validation.selection, { maintenant: o.maintenant, impossibles });
    const nouveau = async (titre: string) => blocConfigurateur({
      missionId: o.nouvelId(), titre, adresse: validation.adresse ?? null, selection: validation.selection, impossibles, soldeJetons: await reel.lireSolde(),
    });
    if (!validation.adresse) {
      const bloc = await nouveau('Nouveau devis');
      return {
        status: 'error', source: SOURCE_REEL, message: 'La validation ne porte pas l’adresse du terrain : rien n’est lancé ni débité. Demande l’adresse puis affiche un nouveau configurateur.',
        data: { kind: 'mission_carte_v1', operation, simulation: false, mimmoza_blocs: message([bloc], o.projetId) },
      };
    }
    const debut = o.maintenant;
    const rapport = await executerMission({
      devis, validation, executeurs: reel.executeurs(validation), port: reel.creerPort(validation), maintenant: o.maintenant,
      delaiModuleMs: reel.delaiModuleMs ?? DELAI_MODULE_MS, echeance: debut + (reel.dureeMaxMs ?? DUREE_MAX_MISSION_MS), horloge: o.horloge,
    });
    const blocs = blocsDuRapport(devis, rapport, { fictif: false, missionId: validation.missionId });
    if (rapport.statut === 'refusee') {
      const bloc = await nouveau('Nouveau devis');
      return {
        status: 'error', source: SOURCE_REEL, message: `${rapport.raison} Aucun jeton n’est débité.`,
        data: { kind: 'mission_carte_v1', operation, simulation: false, refus: rapport.raison, mimmoza_blocs: message([...blocs, bloc], o.projetId) },
      };
    }
    const b = rapport.bilan!;
    // MISSION-CARTE-3 : parcelle et programme pour les boutons « Dossier banque » / « Brochure » du site, SEULEMENT si
    // M17 ou M18 a été livré (grille active 2026-12-a : jamais ; la sortie est alors inchangée).
    const projetMission = projetMissionDuRapport(rapport.donneesLivrees);
    return {
      status: 'ok', source: SOURCE_REEL,
      message: 'Mission exécutée module par module, résultats affichés dans le chat. Restitue uniquement les montants du récapitulatif ; ' +
        'un module remboursé n’a rien produit (dis pourquoi, sans inventer de résultat) ; ne dis jamais qu’un terrain ou un projet est « conforme ».',
      data: {
        kind: 'mission_carte_v1', operation, simulation: false, mission_id: validation.missionId,
        total_devis_jetons: devis.total_jetons, total_debite_jetons: b.totalDebite, total_rembourse_jetons: b.totalRembourse, rendu_jetons: b.rendu,
        modules: b.lignes.map((l) => ({ code: l.code, statut: l.statut, jetons_debites: l.jetonsDebites, jetons_rembourses: l.jetonsRembourses, raison: l.raison })),
        journal: rapport.journal,
        ...(projetMission ? { projet_mission: projetMission } : {}),
        mimmoza_blocs: message(blocs, o.projetId),
      },
    };
  }

  return { status: 'error', source: SOURCE_REEL, message: 'operation attendue : proposer, devis ou valider.' };
}
