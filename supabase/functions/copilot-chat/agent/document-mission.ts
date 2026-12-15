// supabase/functions/copilot-chat/agent/document-mission.ts
// =============================================================================
// BANQUE-DECLENCHEMENT-1 — Demande explicite d'un DOCUMENT de la mission à la carte (logique pure, testée).
//
// Constat de production (09/12/2026, 08:02 UTC) : « Prépare-moi un dossier banque pour <adresse> » → le chat a appelé
// get_parcelle_depuis_adresse, get_etude_parcelle puis get_etude_marche, a rédigé un « Rapport d'analyse foncière » et
// a demandé prix, apport et revenus ; il n'a JAMAIS ouvert la mission à la carte. Deux causes :
//   1. l'outil `mission_carte` n'était même pas offert au tour : `missionCartePertinente` ne reconnaît que « mission »,
//      « pack », « faisabilité », « devis », « configurateur », « à la carte », « dossier complet » — pas « dossier
//      banque », « brochure » ni « plaquette » ;
//   2. même offert (second essai, 08:05 : « Lance une mission à la carte avec le dossier banque… »), l'opération
//      « proposer » ne sait cocher qu'un pack (faisabilite | express) : M17 restait décoché.
//
// Correctif déterministe, comme les autres aiguillages du serveur (intention multi-terrains, extension, film) :
//   · detecterDocumentMission lit le message REÇU (jamais un paramètre du modèle) ;
//   · index.ts offre alors `mission_carte` seul, IMPOSE l'appel au premier tour et pose le module demandé dans le
//     contexte du tour (`mission_carte_document`) ;
//   · mission-carte.ts, opération « proposer », coche le module avec ses prérequis (selectionDocumentMission) :
//     M17 = pack Faisabilité + Dossier banque ; M18 = Brochure + ses prérequis obligatoires.
// Interrupteur COPILOT_MISSION_CARTE éteint : l'outil n'existe pas, index.ts n'appelle pas ce module → inchangé.
// La description et le schéma de l'outil ne changent pas (goldens inchangés).
// =============================================================================

import type { ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import { basculerModule, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { missionCarteActive } from '../../_shared/config/interrupteurs-figes.ts';
import { normaliser } from './intention-mission.ts';

export type CodeDocumentMission = 'M17' | 'M18';
export const CODES_DOCUMENT_MISSION: readonly CodeDocumentMission[] = ['M17', 'M18'];

export interface DemandeDocumentMission {
  /** Modules documents demandés (M17 dossier banque, M18 brochure), dans l'ordre du catalogue. */
  readonly modules: CodeDocumentMission[];
  readonly motif: string;
}

/** Clé du contexte du tour posée par index.ts (jamais persistée, jamais lue dans l'entrée du modèle). */
export const CLE_DOCUMENT_MISSION = 'mission_carte_document';

/** Nom de l'outil de la mission à la carte (= OUTIL_MISSION_CARTE de mission-carte.ts, testé ; pas d'import : cycle). */
export const OUTIL_DOCUMENT_MISSION = 'mission_carte';
/** Outils offerts au tour d'une demande de document : la mission à la carte seule (le module M01 résout l'adresse). */
export const OUTILS_DOCUMENT_MISSION: ReadonlySet<string> = new Set([OUTIL_DOCUMENT_MISSION]);

// Verbes ou tournures de DEMANDE (impératif, infinitif, « je veux », « peux-tu »…).
const RE_DEMANDE = new RegExp(
  '\\b(?:prepare|prepares|preparez|preparer|fais|faites|faire|monte|montes|montez|monter|genere|generes|generez|generer|' +
  'realise|realises|realisez|realiser|redige|rediges|redigez|rediger|constitue|constitues|constituez|constituer|' +
  'cree|crees|creez|creer|etablis|etablissez|etablir|produis|produisez|produire|lance|lances|lancez|lancer|' +
  'sors|sortez|sortir|donne|donnez|edite|editez|editer|elabore|elaborez|elaborer|construis|construisez|' +
  'il me faut|il nous faut|j\'ai besoin|nous avons besoin|besoin d\'|je veux|je voudrais|j\'aimerais|je souhaite|' +
  'nous voulons|nous voudrions|on voudrait|voudrais|peux-tu|pourrais-tu|pouvez-vous|pourriez-vous|tu peux|vous pouvez)\\b');
// Question GÉNÉRALE sur le document (« qu'est-ce qu'un dossier banque ? », « que contient… ») : pas une commande.
const RE_QUESTION_GENERALE = /^(?:qu'est[- ]ce qu|c'est quoi|que (?:contient|doit contenir|faut[- ]il|dois[- ]je|mettre)|quel(?:le)?s? (?:sont |)(?:les )?(?:pieces|documents|elements|informations)|comment (?:faire|monter|constituer|presenter|rediger|preparer|on fait)|a quoi sert|pourquoi)/;
// Refus explicite (« sans dossier banque », « pas de brochure », « ne lance pas de mission »).
const RE_REFUS = /\b(?:sans|pas de|pas d'|pas besoin d(?:e |')(?:un |une )?|aucune?|ne (?:lance|fais|prepare|monte) pas(?: de| d'| le| la| un| une)?)\s*(?:mission|dossier|brochure|plaquette)/;
// Objet M17 : dossier banque / bancaire / de financement / de prêt / de crédit / pour la banque.
const RE_DOSSIER_BANQUE = /\bdossiers? (?:de |pour (?:la |une |ma |le |mon |ta |votre )?)?(?:banque|banquier|bancaire|financement|pret|credit)s?\b|\bdossiers? (?:de )?demande de (?:pret|financement|credit)\b/;
// Objet M18 : brochure, ou plaquette commerciale hors pack d'images (VIS-16 : « pack plaquette », visuels, 3D, rendus).
const RE_BROCHURE = /\bbrochures?\b/;
const RE_PLAQUETTE = /\bplaquettes?\b/;
const RE_PLAQUETTE_IMAGES = /\bpack plaquette\b|\bvisuels?\b|\bimages?\b|\b3d\b|\brendus?\b|\bperspectives?\b/;

/**
 * Demande explicite d'un dossier banque (M17) ou d'une brochure / plaquette (M18) de la mission à la carte.
 * null pour une question qui mentionne la banque sans demander de dossier, une question générale sur le document,
 * un refus explicite, ou un message technique (validation d'un composant).
 */
export function detecterDocumentMission(message: string | null | undefined): DemandeDocumentMission | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message);
  if (!t || t.length < 8) return null;
  if (RE_REFUS.test(t) || RE_QUESTION_GENERALE.test(t)) return null;
  if (!RE_DEMANDE.test(t)) return null;
  const modules: CodeDocumentMission[] = [];
  if (RE_DOSSIER_BANQUE.test(t)) modules.push('M17');
  if (RE_BROCHURE.test(t) || (RE_PLAQUETTE.test(t) && !RE_PLAQUETTE_IMAGES.test(t))) modules.push('M18');
  if (!modules.length) return null;
  return { modules, motif: modules.map((m) => (m === 'M17' ? 'dossier banque' : 'brochure')).join(' et ') };
}

// Adresse donnée seule (réponse à « quelle adresse ? ») : numéro + type de voie, ou code postal.
const RE_ADRESSE = /\b\d{1,4}(?: ?(?:bis|ter))?,? (?:rue|avenue|av|boulevard|bd|chemin|allee|impasse|place|parc|route|quai|cours|square|villa|cite|sentier|passage|lieu[- ]dit|residence|hameau|voie|rond[- ]point|promenade|esplanade|clos)\b|\b\d{5}\b/;

/**
 * Suite d'une demande de document : le message précédent de l'utilisateur la portait, la réponse de Mimmo a demandé
 * l'adresse, et ce message donne une adresse. null sinon (le message courant est lu d'abord par detecterDocumentMission).
 */
export function suiteDocumentMission(messageUtilisateurPrecedent: string | null | undefined, texteAssistantPrecedent: string | null | undefined, message: string | null | undefined): DemandeDocumentMission | null {
  const precedente = detecterDocumentMission(messageUtilisateurPrecedent);
  if (!precedente || typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  if (!/\badresse\b/.test(normaliser(texteAssistantPrecedent ?? ''))) return null;
  const t = normaliser(message);
  if (RE_REFUS.test(t) || !RE_ADRESSE.test(t)) return null;
  return { modules: precedente.modules, motif: `${precedente.motif} (adresse donnée ensuite)` };
}

/**
 * Point d'entrée d'index.ts : demande de document de CE tour (message reçu, ou adresse donnée après la demande). null si
 * l'interrupteur COPILOT_MISSION_CARTE est éteint ou si l'outil n'est pas offert dans ce mode (quick) : rien ne change.
 */
export function demandeDocumentDuTour(p: {
  message: string;
  messageUtilisateurPrecedent: string | null;
  texteAssistantPrecedent: string;
  outilsDisponibles: readonly string[];
  lire: (cle: string) => string | undefined;
}): DemandeDocumentMission | null {
  if (!missionCarteActive(p.lire) || !p.outilsDisponibles.includes(OUTIL_DOCUMENT_MISSION)) return null;
  return detecterDocumentMission(p.message) ?? suiteDocumentMission(p.messageUtilisateurPrecedent, p.texteAssistantPrecedent, p.message);
}

/** Lit la valeur posée dans le contexte du tour (seules M17 / M18 sont acceptées). */
export function documentsDuContexte(valeur: unknown): CodeDocumentMission[] {
  const brut = Array.isArray(valeur) ? valeur : [valeur];
  return CODES_DOCUMENT_MISSION.filter((c) => brut.includes(c));
}

/**
 * Sélection de départ du configurateur pour une demande de document : M17 = pack Faisabilité + Dossier banque
 * (prérequis M13, M05, M03, M04 déjà dans le pack) ; M18 = Brochure + ses prérequis obligatoires (M06, puis M01, M03).
 * Un module non cochable (fermé, impossible ici) n'est pas ajouté : la raison est rendue dans `refus`.
 */
export function selectionDocumentMission(documents: readonly CodeDocumentMission[], impossibles: readonly ModuleImpossible[] = []): { selection: string[]; refus: string[] } {
  let selection: string[] = documents.includes('M17') ? selectionDuPack('faisabilite') : [];
  const refus: string[] = [];
  for (const code of CODES_DOCUMENT_MISSION) {
    if (!documents.includes(code)) continue;
    const b = basculerModule(selection, code, true, impossibles);
    if (b.refus) refus.push(b.refus);
    else selection = b.selection;
  }
  return { selection, refus };
}

/** Consigne du tour (partie variable du prompt : aucun golden concerné). */
export function consigneDocumentMission(d: DemandeDocumentMission): string {
  return [
    `# DEMANDE DE DOCUMENT DÉTECTÉE PAR LE SERVEUR (${d.motif})`,
    `Ce document est livré par la mission à la carte : appelle \`mission_carte\` avec operation « proposer » et l'adresse du terrain donnée par l'utilisateur (dans ce message ou plus haut dans la conversation). Le serveur coche lui-même ${d.modules.map((m) => (m === 'M17' ? 'M17 « Dossier banque »' : 'M18 « Brochure »')).join(' et ')} avec ses prérequis.`,
    '- Pas d\'étude rédigée dans ce tour, pas de question sur le prix, l\'apport ou les revenus : la mission rassemble les données et produit le document.',
    '- Si l\'adresse manque, l\'outil le dit : demande-la (numéro, voie, commune) en une phrase.',
    '- Ensuite, réponds en 2 à 4 lignes : ce que la mission va produire, le total affiché par le configurateur (jamais calculé par toi), et qu\'il faut cliquer « Valider la mission ». Ne dis jamais que la mission a démarré.',
  ].join('\n');
}
