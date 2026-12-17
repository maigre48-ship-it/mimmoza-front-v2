// supabase/functions/copilot-chat/agent/mission-fond.ts
// =============================================================================
// PARCOURS-INTEGRATION-1 — RACCORDEMENT de la mission à la carte EN TÂCHE DE FOND (PARCOURS-ASYNC-1) au chat.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_ASYNC=actif (ÉTEINT par défaut). Éteint : `avecMissionDeFond` rend les dépendances
// telles quelles (mission synchrone de 95 s, identique, testé), la route interne répond { eteint: true }, aucun bloc
// n'est ajouté à l'ÉTAT RÉEL DES MISSIONS et le bouton « Retenir ce bilan » n'est pas lu.
// Interrupteurs complémentaires (éteints) : COPILOT_MISSION_PONT_PROJET (état du projet + conception fille),
// COPILOT_MISSION_MOTEUR_DOSSIER (exécutant long « dossier projet », M07).
//
// SÉCURITÉ (D-PA-4) — tranches planifiées SANS jeton utilisateur :
//   · route `mission_carte_avancer` : clé de service (index.ts) ET secret interne COPILOT_MISSION_FOND_SECRET ;
//   · identité de mission lue en base et revérifiée avant chaque tranche (`_shared/mission-file/identite.ts`) ;
//   · outils : liste blanche des outils des modules ouverts (OUTILS_MISSION_CARTE_FOND), CHACUN admis en mission
//     (`outilChatAutoriseEnMission`) ; tout autre outil est refusé sans être exécuté (vérifié outil par outil par
//     mission-fond.test.ts) ; executeTool reçoit auth = null et l'identité de mission en 5e argument.
// =============================================================================

import { encoderBlocsDansTexte, lireAction, type Bloc } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import type { ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import type { Executeurs, PortFacturationMission, Prealable, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { estUuid, type ClientMissionCarte, type PortFacturationSupabase } from '../../_shared/mission-carte/port-supabase.ts';
import { chercherReseau, type Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import {
  ROUTE_INTERNE_MISSION_FOND, avancerMissionsDeFond, lancerMissionDeFond, missionAsyncActive, reprendreMissionDeFond,
  type BilanFond, type ConstructionMission, type IssueFond,
} from '../../_shared/mission-file/fond.ts';
import {
  ENTETE_SECRET_MISSION_FOND, contexteDeMission, identiteDeMission, secretInterneValide, verifierRattachement, type IdentiteMission,
} from '../../_shared/mission-file/identite.ts';
import { CLE_POINT, lirePoint, type PointMission } from '../../_shared/mission-file/point.ts';
import type { MissionDeFond } from '../../_shared/mission-file/supabase.ts';
import type { ExecuteurLong } from '../../_shared/mission-file/tranche.ts';
import { MODULE_DOSSIER_PROJET, RETENIR_BILAN, executeurDossierProjet, moteurDossierActif, secondBilanPrixM13Actif } from '../../_shared/mission-file/dossierMoteur.ts';
import {
  assurerConceptionFille, assurerEtatProjet, ecrirePont, lirePont, modulesPontRegles, pontProjetActif, sortiesDepuisLivres,
} from '../../_shared/mission-file/pontProjet.ts';
import { outilChatAutoriseEnMission } from './outils.ts';
import { executeursReels, prealablesReels, repliEclnActif, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
// MISSION-M07-1 (interrupteur COPILOT_MISSION_M07, éteint : {}) : préalable de M07 dans la route planifiée.
import { prealablesM07 } from './mission-m07.ts';
// TOUT-EN-LIGNE-1 : M07 = maquette proposée (COPILOT_M07_MAQUETTE) → aucun travail long du service moteur pour M07.
import { m07MaquetteActive } from './mission-m07-maquette.ts';
// FILM-MISSION-1 (interrupteur COPILOT_MISSION_FILM, éteint : rien n'est ajouté) : exécutant long M15 et son préalable.
import { DELAIS_FILM, MODULE_FILM, executeurFilm, missionFilmActive } from '../../_shared/mission-file/filmMission.ts';
import { prealablesFilm } from './mission-film.ts';
// M07-FILTRAGE-1 (interrupteur COPILOT_M07_LIVRABLES_ACHETES, éteint : exécutant M07 rendu tel quel) : sortie de M07
// filtrée selon les modules achetés (M08 planches, M09 IFC, M12b DPGF détaillée).
import { acheteDansDevis, acheteSurPort, livrablesM07Filtres } from '../../_shared/mission-file/livrablesM07.ts';
// IMAGES-MISSION-1 (interrupteur COPILOT_MISSION_IMAGES, éteint : rien n'est ajouté) : exécutant long M14 et son préalable.
import { DELAIS_IMAGES, MODULE_IMAGES, executeurImages, missionImagesActive, reglementVues } from '../../_shared/mission-file/imagesMission.ts';
import { prealablesImages } from './mission-images.ts';
// MISSION-IMAGES-1 (COPILOT_MISSION_RENDUS_MAQUETTE + M07 maquette proposée ; éteint : rien ne change) : M14 / M15 = bons remis
// (exécutants synchrones, réglés à la livraison hors mission) — jamais les exécutants longs de l'Atelier en même temps.
import { bonsDuRapport, carteAvecBons, executeursRendusMaquette, rendusMaquetteMission } from './mission-rendus-maquette.ts';
// MISSION-FOND-2 : carte « Ouvrir la maquette 3D » (M07 maquette proposée) de la publication de fin de mission.
import { carteMaquetteDuRapport } from './mission-m07-maquette.ts';
// MISSION-FOND-2 (D-M02-4) : M02 lu dans la PREMIÈRE tranche (chat, droits de la session) ; dans la route planifiée, panne dite.
import { executeursM02DeFond } from './mission-m02.ts';
import type { ProduirePlans } from './mission-plans-maquette.ts';
import { SECRET_BON } from '../../_shared/rendu/bonMission.ts';
// MISSION-FOND-PROJET-1 : `projet_mission` (parcelle, programme, bilan de M13) de la publication de fin de mission.
import { projetMissionDuRapport, type ProjetMission } from './mission-carte-documents.ts';
import { lireBatiParcelle } from './mission-carte-saisie.ts';
// VARIANTE-M07-1 (interrupteur COPILOT_VARIANTE_RETENUE, éteint : rien n'est gardé, exécutant de M07 rendu tel quel) :
// variante de programme retenue dans la conversation, gardée à la validation du devis et passée à M07.
// VARIANTE-MISSION-2 (interrupteur dépendant COPILOT_VARIANTE_MISSION, éteint : exécutants rendus tels quels) : la variante
// gardée devient le programme de TOUTE la mission (M06 plafond + retenu, M13, M17, `projet_mission`, M07).
import { avecVarianteM07, avecVarianteMission, lireVarianteMission, livresAvecVariante, saisieVarianteMission, varianteMissionActif } from './variante-mission.ts';
import { varianteRetenueActif } from './variante-retenue.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

export { ROUTE_INTERNE_MISSION_FOND, missionAsyncActive };

/** Outils appelés par les exécutants des modules ouverts (M01, M03, M04, M05 ; M13 et son préalable : DVF). */
export const OUTILS_MISSION_CARTE_FOND: readonly string[] = ['get_parcelle_depuis_adresse', 'synthese_urbanisme', 'get_risks_georisques', 'get_dvf_comparables'];

/** Un outil passe-t-il dans une tranche planifiée ? Liste blanche ET garde-fou général des missions. */
export function outilAutoriseEnMissionDeFond(nom: string): boolean {
  return OUTILS_MISSION_CARTE_FOND.includes(nom) && outilChatAutoriseEnMission(nom);
}

/** executeTool d'index.ts, appelé SANS session (auth = null) avec l'identité de mission (5e argument). */
export type ExecuterEnMission = (nom: string, input: Record<string, unknown>, ctx: Record<string, unknown>, missionUserId: string) => Promise<SortieOutilChat>;

/** Appel d'outil d'une tranche planifiée : refuse tout outil hors liste, sans l'exécuter. */
export function appelerEnMission(executer: ExecuterEnMission, id: IdentiteMission): AppelerOutil {
  const ctx = contexteDeMission(id);
  return async (nom, input) => {
    if (!outilAutoriseEnMissionDeFond(nom)) {
      return { status: 'error', source: 'mission-fond', message: `Outil « ${nom} » non autorisé dans une mission de fond : rien n’est exécuté.` };
    }
    return await executer(nom, input, ctx, id.userId);
  };
}

export interface DepsRouteFond {
  readonly db: ClientMissionCarte;
  readonly lire: (k: string) => string | undefined;
  readonly executer: ExecuterEnMission;
  readonly horloge?: () => number;
  readonly chercherCadastre?: Chercher;
  /** MISSION-FOND-2 (tests) : service des plans de M08 / M12a / M12b (défaut : appel réel de mission-plans-v1). */
  readonly produirePlans?: ProduirePlans;
}

/** Exécutants d'une mission de fond (mêmes moteurs que le chat), au nom de l'identité de mission revérifiée. */
export async function construireMissionDeFond(m: MissionDeFond, d: DepsRouteFond): Promise<ConstructionMission> {
  const id = identiteDeMission(m);
  if (!(await verifierRattachement(d.db, id))) throw new Error('IDENTITE_MISSION_REFUSEE : mission introuvable chez son propriétaire');
  const appeler = appelerEnMission(d.executer, id);
  const h = d.horloge ?? Date.now;
  // MISSION-IMAGES-1 : bons de M14 / M15 (images / film de la maquette de M07), réglés à la livraison hors mission.
  if (rendusMaquetteMission(d.lire)) {
    const base = await construireMissionDeFondAvant(m, d, id, appeler, h);
    const { [MODULE_FILM]: _f, [MODULE_IMAGES]: _i, ...longs } = base.longs ?? {};
    const { [MODULE_FILM]: _pf, ...prealables } = base.prealables ?? {};
    return {
      executeurs: executeursM02DeFond({ ...base.executeurs, ...executeursRendusMaquette({ images: missionImagesActive(d.lire), film: missionFilmActive(d.lire) }, { userId: id.userId, missionId: id.cleMission, conversationId: id.conversationId, secret: d.lire(SECRET_BON) }) }, d.lire),
      prealables, ...(Object.keys(longs).length ? { longs } : {}),
    };
  }
  const c = await construireMissionDeFondAvant(m, d, id, appeler, h);
  // MISSION-FOND-2 (D-M02-4 ; COPILOT_MISSION_M02_LECTURE éteint : même objet) : M02 n'est jamais lu ici (pas de session).
  const executeurs = executeursM02DeFond(c.executeurs, d.lire);
  return executeurs === c.executeurs ? c : { ...c, executeurs };
}

/** Construction d'avant (MISSION-IMAGES-1 : extraite telle quelle). */
async function construireMissionDeFondAvant(m: MissionDeFond, d: DepsRouteFond, id: IdentiteMission, appeler: AppelerOutil, h: () => number): Promise<ConstructionMission> {
  return {
    // MISSION-FOND-2 : `lire` = celui de la route (mêmes interrupteurs que l'environnement en production ; testables).
    executeurs: avecVarianteMission(executeursReels({ appeler, adresse: m.point.adresse, lireBati: (idu) => lireBatiParcelle(d.db, idu), chercherCadastre: d.chercherCadastre ?? chercherReseau, lire: d.lire, plansMaquette: { userId: id.userId, ...(d.produirePlans ? { produire: d.produirePlans } : {}) } }), lireVarianteMission(m.point.saisies), d.lire),
    prealables: { ...prealablesReels(appeler, { repliEcln: repliEclnActif(d.lire) }), ...prealablesM07(d.lire), ...prealablesFilm(d.lire), ...prealablesImages(d.lire) },
    ...(moteurDossierActif(d.lire) || missionFilmActive(d.lire) || missionImagesActive(d.lire) ? { longs: {
      ...(moteurDossierActif(d.lire) && !m07MaquetteActive(d.lire) ? { [MODULE_DOSSIER_PROJET]: avecVarianteM07(livrablesM07Filtres(executeurDossierProjet({ db: d.db, identite: id, lire: d.lire, horloge: h }), d.lire, acheteDansDevis(m.point)), lireVarianteMission(m.point.saisies), d.lire) } : {}),
      ...(missionFilmActive(d.lire) ? { [MODULE_FILM]: executeurFilm({ db: d.db, identite: id, lire: d.lire }) } : {}),
      ...(missionImagesActive(d.lire) ? { [MODULE_IMAGES]: executeurImages({ db: d.db, identite: id }) } : {}),
    } as Partial<Record<CodeModule, ExecuteurLong>> } : {}),
  };
}

/**
 * FILM-L5-1 — AVIS AU CLIENT quand le film est réglé : la publication de fin de mission (mécanisme EXISTANT, message dans
 * la conversation de la mission) commence par « Votre film est prêt » (M15 livré) ou par le remboursement et sa raison.
 * Seulement avec `film` (COPILOT_MISSION_FILM=actif) ; sinon, ou sans M15 réglé dans la mission : titre d'avant. Pure.
 */
export function titrePublication(issue: Pick<IssueFond, 'rapport' | 'etats'>, o: { readonly film?: boolean } = {}): string {
  if (issue.rapport.statut === 'en_attente_saisie') return 'Votre mission à la carte attend une réponse pour continuer.';
  const fin = 'Votre mission à la carte est terminée : voici le récapitulatif.';
  const f = o.film ? issue.etats.find((e) => e.code === MODULE_FILM) : undefined;
  if (f?.etat === 'fait') return `Votre film est prêt : le film final (MP4) est affiché ci-dessous et dans le rapport de la mission. ${fin}`;
  if (f?.etat === 'echec') {
    const rendu = f.jetonsRembourses > 0 ? `remboursé (${f.jetonsRembourses.toLocaleString('fr-FR')} jetons)` : 'non débité';
    return `Votre film n’a pas pu être livré${f.detail ? ` (${f.detail.replace(/\s+/g, ' ').trim().slice(0, 300)})` : ''} : il vous est ${rendu}. ${fin}`;
  }
  return fin;
}

/**
 * MISSION-FOND-PROJET-1 — `projet_mission` d'une mission de fond TERMINÉE : même calcul que le chemin synchrone
 * (`projetMissionDuRapport` sur les données des modules livrés) ; null si la mission n'est pas terminée ou si ni M17 ni
 * M18 n'a été livré (rien n'est alors écrit en plus). Pure.
 */
export function projetMissionDeLIssue(issue: Pick<IssueFond, 'rapport'>): ProjetMission | null {
  return issue.rapport.statut === 'terminee' ? projetMissionDuRapport(issue.rapport.donneesLivrees) : null;
}

/**
 * MISSION-FOND-PROJET-1 — ligne `copilot_tool_calls` « mission_carte » rattachée au message publié : le site
 * (donneesProjet.ts, `projetMissionDepuisSortie`) y lit `data.projet_mission` comme pour une mission synchrone. Mêmes
 * colonnes que saveAssistantMessage (index.ts) ; aucun `mimmoza_blocs` (les blocs sont déjà dans le texte du message :
 * sinon ils s'afficheraient deux fois). Pure.
 */
export function ligneOutilProjetMission(m: Pick<MissionDeFond, 'id' | 'user_id' | 'conversation_id'>, messageId: string, pm: ProjetMission | null, maquette?: MaquetteDeLIssue | null): Record<string, unknown> {
  return {
    message_id: messageId, conversation_id: m.conversation_id, user_id: m.user_id,
    tool_name: 'mission_carte', tool_input: { operation: 'fond', mission_id: m.id },
    tool_output: {
      status: 'ok', source: 'mission-fond',
      message: 'Mission à la carte terminée en tâche de fond : récapitulatif publié dans la conversation.',
      // MISSION-FOND-2 : carte « Ouvrir la maquette 3D » (avec ses bons) en plus ; absente : données d'avant, à l'identique.
      data: { kind: 'mission_carte_v1', operation: 'fond', simulation: false, mission_id: m.id, ...(pm ? { projet_mission: pm } : {}), ...(maquette ? { maquette_3d: maquette } : {}) },
    },
    status: 'success', error: null, duration_ms: 0,
  };
}

/** MISSION-FOND-2 : carte de M07 portée par la publication (même forme que `data.maquette_3d` du chemin synchrone). */
export type MaquetteDeLIssue = NonNullable<ReturnType<typeof carteAvecBons>>;

/**
 * MISSION-FOND-2 (§ 5.2 de MISSION-ASYNC-1) — carte « Ouvrir la maquette 3D » d'une mission de fond TERMINÉE, avec les bons
 * de M14 / M15 : même calcul que le chemin synchrone (mission-carte.ts), sur les données des modules livrés et les bons
 * remis DANS TOUTES LES TRANCHES (tranche.ts les relit dans le point de reprise). null : mission non terminée, ou M07
 * « maquette proposée » non livré (rien n'est alors écrit en plus). Pure.
 */
export function maquetteDeLIssue(issue: Pick<IssueFond, 'rapport'>): MaquetteDeLIssue | null {
  return issue.rapport.statut === 'terminee' ? carteAvecBons(carteMaquetteDuRapport(issue.rapport.donneesLivrees), bonsDuRapport(issue.rapport.aLaLivraison)) : null;
}

/** Publie les blocs de fin (question ou récapitulatif) dans la conversation de la mission (propriétaire vérifié). */
export async function publierDansConversation(db: ClientMissionCarte, m: MissionDeFond, issue: IssueFond, o: { readonly film?: boolean } = {}): Promise<void> {
  if (!estUuid(m.conversation_id)) return;
  const c = await db.from('copilot_conversations').select('id').eq('id', m.conversation_id).eq('user_id', m.user_id).maybeSingle();
  if (c.error || !c.data) return;
  const titre = titrePublication(issue, o);
  const texte = `${titre}\n\n${encoderBlocsDansTexte({ version: 1, ...(estUuid(m.projet_id) ? { projetId: m.projet_id } : {}), blocs: issue.blocs as Bloc[] })}`;
  // MISSION-FOND-PROJET-1 : sans `projet_mission`, insertion strictement identique à avant (pas de `select`).
  const pm = projetMissionDeLIssue(issue);
  // MISSION-FOND-2 : carte de M07 et ses bons (sans M07 maquette livré : null, insertion d'avant).
  const maquette = maquetteDeLIssue(issue);
  const insertion = db.from('copilot_messages').insert({
    conversation_id: m.conversation_id, user_id: m.user_id, role: 'assistant',
    content: [{ type: 'text', text: texte }], mode: 'report', model: 'mission-file', credits_cost: 0,
  });
  const r = pm || maquette ? await insertion.select('id').single() : await insertion;
  if (r.error) throw new Error(`publication dans la conversation : ${r.error.message ?? 'erreur'}`);
  if (!pm && !maquette) return;
  // Jamais bloquant (comme saveAssistantMessage) : le message est publié ; une erreur ici ne doit pas le republier.
  const messageId = (r.data as { id?: unknown } | null)?.id;
  if (!estUuid(messageId)) { console.error('[mission-fond] projet_mission non écrit : identifiant du message illisible'); return; }
  try {
    const t = await db.from('copilot_tool_calls').insert(ligneOutilProjetMission(m, messageId, pm, maquette));
    if (t?.error) console.error('[mission-fond] projet_mission non écrit :', t.error.message ?? 'erreur');
  } catch (e) { console.error('[mission-fond] projet_mission non écrit :', e); }
}

/** Pont : après une tranche, dès que les modules « edge » sont réglés, état du projet puis conception fille (une fois). */
export async function pontApresTranche(m: MissionDeFond, point: PointMission, port: Pick<PortFacturationMission, 'etat'>, d: DepsRouteFond): Promise<string[]> {
  if (!pontProjetActif(d.lire)) return [];
  const codes = point.devis.lignes.map((l) => l.code);
  if (!codes.includes('M06') || !modulesPontRegles(codes, (c) => port.etat(c)?.statut)) return [];
  const id = identiteDeMission(m);
  if (!(await verifierRattachement(d.db, id))) return ['identité de mission refusée : pont non écrit'];
  const livres = new Map<CodeModule, ResultatModule>();
  for (const c of codes) { const r = point.modules[c]?.resultat; if (port.etat(c)?.statut === 'livre' && r) livres.set(c, r); }
  if (!livres.has('M06')) return [];
  // VARIANTE-M07-1 : même programme que celui que M07 envoie au moteur (variante gardée à la validation ; éteint : `livres`).
  const variante = varianteRetenueActif(d.lire) ? lireVarianteMission(point.saisies) : null;
  const sorties = sortiesDepuisLivres(variante ? livresAvecVariante(livres, variante).livres : livres);
  const notes: string[] = [];
  const e = await assurerEtatProjet({ db: d.db, identite: id, sorties, lire: d.lire, horloge: d.horloge ?? Date.now });
  notes.push(e.ok ? `état du projet : projet ${e.pont.projetId}, version ${e.pont.n}` : e.raison);
  const c = await assurerConceptionFille({ db: d.db, identite: id, sorties });
  notes.push(c.ok ? `conception ${c.conceptionId} (mission fille ${c.missionConceptionId})` : c.raison);
  return notes;
}

/** Route interne planifiée `{"interne":"mission_carte_avancer"}` (clé de service déjà vérifiée par index.ts). */
export async function routeMissionDeFond(entete: string | null, d: DepsRouteFond): Promise<{ statut: number; corps: Record<string, unknown> }> {
  if (!missionAsyncActive(d.lire)) return { statut: 200, corps: { ok: true, eteint: true } };
  if (!secretInterneValide(entete, d.lire)) return { statut: 403, corps: { ok: false, erreur: 'secret interne absent ou invalide' } };
  const bilan: BilanFond = await avancerMissionsDeFond({
    db: d.db, lire: d.lire, ...(d.horloge ? { horloge: d.horloge } : {}),
    construire: (m) => construireMissionDeFond(m, d),
    publier: (m, issue) => publierDansConversation(d.db, m, issue, { film: missionFilmActive(d.lire) }),
    apresTranche: async (m, r, port) => { await pontApresTranche(m, r.point, port, d); },
  });
  return { statut: 200, corps: { ok: true, ...bilan } };
}

export { ENTETE_SECRET_MISSION_FOND };

// ── Chat : lancement et reprise en tâche de fond ─────────────────────────────

/**
 * Ajoute le mode « tâche de fond » aux dépendances réelles du chat (interrupteur allumé seulement ; sinon rendues
 * telles quelles). Dans le chat, l'identité est le JWT vérifié ; le module long (M07) prend l'identité de la mission
 * réservée par la première tranche (propriétaire = utilisateur du JWT).
 */
export function avecMissionDeFond(deps: DependancesMissionCarte, o: {
  readonly admin: () => ClientMissionCarte; readonly lire: (k: string) => string | undefined; readonly horloge?: () => number;
  readonly conversationId?: string | null; readonly projetId?: string | null;
  /** VARIANTE-M07-1 : variante retenue dans la conversation À CE TOUR (index.ts ; null ou absente : rien n'est gardé). */
  readonly varianteRetenue?: unknown;
}): DependancesMissionCarte {
  const reel = deps.reel;
  if (!reel || !missionAsyncActive(o.lire) || !reel.userId) return deps;
  const h = o.horloge ?? Date.now;
  const userId = reel.userId;
  const longs = (port: PortFacturationMission, cle: string, saisies: Readonly<Record<string, unknown>>): Partial<Record<CodeModule, ExecuteurLong>> | undefined => {
    // FILM-MISSION-1 : M15 ajouté seulement interrupteur allumé ; éteint, la suite est le code d'avant, inchangé.
    // IMAGES-MISSION-1 : M14 ajouté seulement interrupteur allumé ; éteint, `film` est exactement la valeur d'avant.
    // MISSION-IMAGES-1 : bons de M14 / M15 (exécutants synchrones de reel.executeurs) → aucun exécutant long pour eux.
    const bons = rendusMaquetteMission(o.lire);
    const film0 = missionFilmActive(o.lire) && !bons ? longFilm(port, cle) : undefined;
    const film = missionImagesActive(o.lire) && !bons ? { ...(film0 ?? {}), ...longImages(port, cle) } : film0;
    // TOUT-EN-LIGNE-1 : M07 = maquette proposée (exécutant synchrone de executeursReels) → pas de travail du service moteur.
    if (!moteurDossierActif(o.lire) || m07MaquetteActive(o.lire)) return film;
    let ex: ExecuteurLong | null = null;
    const vrai = (): ExecuteurLong => {
      if (ex) return ex;
      const missionId = (port as Partial<PortFacturationSupabase>).missionId;
      const identite = identiteDeMission({ id: missionId ?? '', user_id: userId, conversation_id: o.conversationId ?? null, projet_id: o.projetId ?? null, point: { cle_mission: cle } as PointMission });
      ex = livrablesM07Filtres(executeurDossierProjet({ db: o.admin(), identite, lire: o.lire, horloge: h }), o.lire, acheteSurPort(port));
      return ex;
    };
    // PARCOURS-INTEGRATION-5B (D-PI5-4) : `recalculer` (SECOND-BILAN-RECALC-1) passe aussi dans l'enveloppe du chat, pour que
    // le second bilan soit recalculé lors d'une reprise faite dans le chat (réponse à la question de M13), comme dans la
    // route planifiée. Seulement COPILOT_SECOND_BILAN_PRIX_M13=actif (la condition de l'exécutant) ; éteint : enveloppe d'avant.
    const sans: Partial<Record<CodeModule, ExecuteurLong>> = { [MODULE_DOSSIER_PROJET]: { enfiler: (c, k) => vrai().enfiler(c, k), lire: (t) => vrai().lire(t), finaliser: (r, c) => vrai().finaliser(r, c), ...(secondBilanPrixM13Actif(o.lire) ? { recalculer: (r: Parameters<NonNullable<ExecuteurLong['recalculer']>>[0]) => vrai().recalculer?.(r) ?? Promise.resolve(null) } : {}) }, ...(film ?? {}) };
    // VARIANTE-M07-1 : variante gardée dans les réponses de la mission, passée à M07 (éteint ou absente : `sans`, l'objet d'avant).
    const m07 = sans[MODULE_DOSSIER_PROJET]!;
    const m07Variante = avecVarianteM07(m07, lireVarianteMission(saisies), o.lire);
    return m07Variante === m07 ? sans : { ...sans, [MODULE_DOSSIER_PROJET]: m07Variante };
  };
  /** FILM-MISSION-1 : exécutant long M15 au nom de la mission réservée (identité construite à la première utilisation). */
  const longFilm = (port: PortFacturationMission, cle: string): Partial<Record<CodeModule, ExecuteurLong>> => {
    let ex: ExecuteurLong | null = null;
    const vrai = (): ExecuteurLong => {
      if (ex) return ex;
      const missionId = (port as Partial<PortFacturationSupabase>).missionId;
      const identite = identiteDeMission({ id: missionId ?? '', user_id: userId, conversation_id: o.conversationId ?? null, projet_id: o.projetId ?? null, point: { cle_mission: cle } as PointMission });
      ex = executeurFilm({ db: o.admin(), identite, lire: o.lire });
      return ex;
    };
    return { [MODULE_FILM]: { delais: DELAIS_FILM, enfiler: (c, k) => vrai().enfiler(c, k), lire: (t) => vrai().lire(t), finaliser: (r, c) => vrai().finaliser(r, c), abandonner: (t, r) => vrai().abandonner!(t, r) } };
  };
  /** IMAGES-MISSION-1 : exécutant long M14 au nom de la mission réservée (identité construite à la première utilisation). */
  const longImages = (port: PortFacturationMission, cle: string): Partial<Record<CodeModule, ExecuteurLong>> => {
    let ex: ExecuteurLong | null = null;
    const vrai = (): ExecuteurLong => {
      if (ex) return ex;
      const missionId = (port as Partial<PortFacturationSupabase>).missionId;
      const identite = identiteDeMission({ id: missionId ?? '', user_id: userId, conversation_id: o.conversationId ?? null, projet_id: o.projetId ?? null, point: { cle_mission: cle } as PointMission });
      ex = executeurImages({ db: o.admin(), identite });
      return ex;
    };
    return { [MODULE_IMAGES]: {
      delais: DELAIS_IMAGES, reglementPartiel: reglementVues,
      enfiler: (c, k) => vrai().enfiler(c, k), lire: (t) => vrai().lire(t), finaliser: (r, c) => vrai().finaliser(r, c), abandonner: (t, r) => vrai().abandonner!(t, r),
    } };
  };
  return {
    ...deps,
    reel: {
      ...reel,
      fond: {
        async lancer(v: ValidationMission, devis: DevisMission, saisies: Readonly<Record<string, unknown>>, exterieur?: { readonly executeurs: Executeurs; readonly prealables?: Partial<Record<CodeModule, Prealable>> }) {
          const port = reel.creerPort(v) as PortFacturationSupabase;
          // MISSION-FOND-2 (D-M02-4) : exécutants et préalables des enveloppes EXTÉRIEURES (M02, bons de M14 / M15, préalables
          // de M07 / M14 / M15), passés par mission-carte.ts, comme le chemin synchrone ; absents : ceux d'avant.
          const executeursLancement = exterieur ? exterieur.executeurs : reel.executeurs(v);
          const prealablesLancement = exterieur ? exterieur.prealables : reel.prealables?.(v);
          // VARIANTE-M07-1 : variante retenue À LA VALIDATION, gardée dans les réponses de la mission (seulement
          // interrupteur allumé, M07 au devis et exécutant du moteur branché ; sinon `saisies`, le même objet).
          // VARIANTE-MISSION-2 (COPILOT_VARIANTE_MISSION) : gardée aussi dès que M06 est au devis, même sans M07 (sinon : la ligne d'avant).
          const gardee = (moteurDossierActif(o.lire) ? saisieVarianteMission(o.varianteRetenue, devis.lignes.map((x) => x.code), o.lire, MODULE_DOSSIER_PROJET) : null)
            ?? (varianteMissionActif(o.lire) ? saisieVarianteMission(o.varianteRetenue, devis.lignes.map((x) => x.code), o.lire, 'M06') : null);
          const saisiesMission = gardee ? { ...saisies, ...gardee } : saisies;
          const l = longs(port, v.missionId, saisiesMission);
          const issue = await lancerMissionDeFond({
            db: o.admin(), port, validation: v, devis, horloge: h, saisies: saisiesMission,
            construction: { executeurs: avecVarianteMission(executeursLancement, gardee ? lireVarianteMission(gardee) : null, o.lire), ...(prealablesLancement ? { prealables: prealablesLancement } : {}), ...(l ? { longs: l } : {}) },
          });
          const vg = gardee ? lireVarianteMission(gardee) : null;
          if (!vg || issue.rapport.statut === 'refusee') return issue;
          // VARIANTE-MISSION-2 : la variante est le programme de toute la mission (dit au modèle à la place de la ligne « M07 » d'avant).
          if (varianteMissionActif(o.lire)) return { ...issue, rapport: { ...issue.rapport, journal: [...issue.rapport.journal, `Programme de la mission : la variante ${vg.code} retenue dans la conversation (${vg.programme.nb_logements} logements, ${vg.programme.sdp_cible_m2} m² de SDP, ${vg.programme.shab_cible_m2} m² de SHAB) est gardée pour TOUTE la mission. Si elle correspond au terrain et au plafond calculé par M06, M06 présente le plafond ET ce programme retenu, et le bilan de M13, le dossier banque (M17) et le dossier du service moteur (M07) sont calculés sur le programme retenu ; sinon la raison est dite dans le résultat de M06 et la mission reste sur le programme calculé.${vg.logements_sociaux > 0 ? ` Les ${vg.logements_sociaux} logements sociaux exigés par cette variante ne sont PAS comptés au prix d’un bailleur (aucun prix bailleur connu) : dis-le.` : ''}`] } };
          // Dit au modèle (journal de la sortie de l'outil) : la maquette de M07 partira de la variante retenue.
          return { ...issue, rapport: { ...issue.rapport, journal: [...issue.rapport.journal, `M07 : la variante ${vg.code} retenue dans la conversation (${vg.programme.nb_logements} logements, ${vg.programme.sdp_cible_m2} m² de SDP) est gardée pour le dossier du service moteur ; elle sera appliquée si elle correspond au terrain et au programme de la mission (dit dans le résultat de M07). M06 et le bilan de M13 restent sur le programme calculé par la mission.`] } };
        },
        async reprendre(a: { port: PortFacturationMission; executeurs: Executeurs; prealables?: Partial<Record<CodeModule, Prealable>>; saisies: Readonly<Record<string, unknown>>; remplacements?: Partial<Record<CodeModule, ResultatModule>>; cle: string }) {
          const l = longs(a.port, a.cle, a.saisies);
          return await reprendreMissionDeFond({
            db: o.admin(), port: a.port as PortFacturationSupabase, saisies: a.saisies, horloge: h,
            ...(a.remplacements ? { remplacements: a.remplacements } : {}),
            construction: { executeurs: avecVarianteMission(a.executeurs, lireVarianteMission(a.saisies), o.lire), ...(a.prealables ? { prealables: a.prealables } : {}), ...(l ? { longs: l } : {}) },
          });
        },
      },
    },
  };
}

// ── ÉTAT RÉEL DES MISSIONS : avancement des missions de fond ─────────────────

/** Ligne d'avancement d'une mission de fond, lue dans son point de reprise. Pure. */
export function ligneAvancementPoint(missionId: string, p: PointMission): string {
  const etats = [...p.devis.lignes].sort((a, b) => a.ordre - b.ordre).map((l) => {
    const s = p.modules[l.code];
    const e = s?.resultat ? 'fait' : s?.travail ? (s.travail.etat === 'attente_moteur' ? 'en attente du moteur' : s.travail.etat === 'en_file' ? 'en file du moteur' : 'en cours sur le moteur') : (s?.tentatives ?? 0) > 0 ? 'en cours' : 'à venir';
    return `${l.code} ${e}`;
  });
  const statut = p.statut === 'question' ? 'en attente d’une réponse' : p.statut === 'terminee' ? 'terminée' : 'en cours en tâche de fond';
  return `- mission à la carte ${missionId} · ${statut} (${p.tranches} tranche(s)) · modules : ${etats.join(', ')}`;
}

/** Complément du bloc ÉTAT RÉEL DES MISSIONS (index.ts) : avancement réel des missions de fond. '' si rien. */
export async function etatReelMissionsDeFond(db: ClientMissionCarte, userId: string, conversationId: string, lire: (k: string) => string | undefined): Promise<string> {
  if (!missionAsyncActive(lire) || !estUuid(userId) || !estUuid(conversationId)) return '';
  const { data, error } = await db.from('agent_missions').select(`id, etat->${CLE_POINT}`)
    .eq('conversation_id', conversationId).eq('user_id', userId).eq('type', 'mission_carte')
    .in('statut', ['en_cours', 'attente_utilisateur']).order('cree_le', { ascending: false }).limit(3);
  if (error || !Array.isArray(data) || !data.length) return '';
  const lignes = (data as Array<Record<string, unknown>>).flatMap((l) => {
    const p = lirePoint({ [CLE_POINT]: l[CLE_POINT] });
    return p && estUuid(l.id) ? [ligneAvancementPoint(l.id as string, p)] : [];
  });
  if (!lignes.length) return '';
  return ['# AVANCEMENT RÉEL DES MISSIONS À LA CARTE EN TÂCHE DE FOND (point de reprise relu à l’instant — FAIT FOI)',
    ...lignes,
    'Dis cet état tel quel ; « en attente du moteur » dépend du poste moteur (aucun délai garanti) ; ne présente aucun résultat d’un module qui n’est pas « fait ».',
  ].join('\n');
}

// ── « Retenir ce bilan » (second bilan de la DPGF du moteur) ─────────────────

/** Clé de mission lue dans l'action « Retenir ce bilan » du message (null sinon). Pure. */
export function retenirBilanDuMessage(texte: string): string | null {
  const a = lireAction(texte).action;
  if (!a || a.action !== 'afficher_bilan' || a.contexte?.retenir_bilan !== RETENIR_BILAN) return null;
  const cle = a.contexte?.mission;
  return typeof cle === 'string' && cle.length > 0 && cle.length <= 120 ? cle : null;
}

/**
 * Enregistre le choix de l'utilisateur (clic « Retenir ce bilan ») dans la mission DE CET UTILISATEUR, et rend la
 * consigne du tour (null si le message ne porte pas ce clic ou si l'interrupteur est éteint).
 */
export async function retenirBilanMoteur(db: ClientMissionCarte, userId: string | null, texte: string, lire: (k: string) => string | undefined, horloge: () => number = Date.now): Promise<string | null> {
  if (!missionAsyncActive(lire) || !userId || !estUuid(userId)) return null;
  const cle = retenirBilanDuMessage(texte);
  if (!cle) return null;
  const lu = await db.from('agent_missions').select('id, user_id, conversation_id, projet_id, etat').eq('user_id', userId).eq('type', 'mission_carte')
    .eq('criteres->>cle_mission', cle).limit(1);
  const m = Array.isArray(lu.data) ? lu.data[0] as Record<string, unknown> | undefined : undefined;
  if (lu.error || !m || !estUuid(m.id) || m.user_id !== userId) {
    return 'CLIC « RETENIR CE BILAN » : aucune mission de ce compte ne porte ce second bilan. Dis-le simplement ; rien n’est modifié.';
  }
  const id: IdentiteMission = { missionId: m.id as string, userId, cleMission: cle, conversationId: estUuid(m.conversation_id) ? m.conversation_id as string : null, projetId: estUuid(m.projet_id) ? m.projet_id as string : null, origine: 'base' };
  const pont = await lirePont(db, id);
  if (!pont.secondBilan) return 'CLIC « RETENIR CE BILAN » : le second bilan (DPGF du moteur) n’existe pas encore pour cette mission. Dis-le ; le bilan de M13 reste celui de la mission.';
  await ecrirePont(db, id, { ...pont, bilanRetenu: { source: 'dpgf_moteur', travailId: pont.secondBilan.travailId, le: new Date(horloge()).toISOString() } });
  return `CLIC « RETENIR CE BILAN » ENREGISTRÉ : le bilan de référence de la mission est désormais le SECOND bilan (travaux de la DPGF du moteur ; charge foncière admissible ${String(Math.round(pont.secondBilan.chargeFonciereEur)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €). Confirme-le en une phrase, sans recalculer ni inventer de chiffre.`;
}
