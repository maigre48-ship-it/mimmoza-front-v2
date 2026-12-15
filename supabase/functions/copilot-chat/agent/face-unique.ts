// supabase/functions/copilot-chat/agent/face-unique.ts
// =============================================================================
// FACE-UNIQUE-1 (15/12/2026) — décision d'Albé (étude FUSION-MISSIONS-1, option C) : le configurateur `mission_carte`
// est la SEULE porte visible pour étudier UN terrain ou UNE assiette ; `proposer_mission` devient un moteur caché,
// exposé au chat pour la seule PROSPECTION (plusieurs terrains à trouver, comparer ou classer). La mission de
// CONCEPTION n'est plus proposée dans le chat : elle reste appelable quand le PARCOURS (boutons du site) ou le parcours
// « que construire + variantes » (ORCH-3, variantes du moteur 3D) la demandent.
//
// INTERRUPTEUR : COPILOT_MISSION_FACE_UNIQUE=actif (ÉTEINT par défaut) — et seulement si COPILOT_MISSION_CARTE est
// « actif » (sans configurateur, la face unique n'aurait aucune porte : elle reste inerte). Éteint : aucune fonction de
// ce module n'est appelée par index.ts, l'outil et le prompt sont ceux d'avant, à l'octet.
//
// Incidents du 15/12 (conversation Ascain, mode report) rejoués dans face-unique-1.test.ts :
//   07:09 « Fais-moi une faisabilité sur un terrain à Ascain »            → proposer_mission faisabilite (24 jetons)
//   09:09 « Je veux une mission complète sur l'assiette AI0001+AI0002… »   → proposer_mission CONCEPTION (18 jetons)
//   09:19 validation du configurateur (1 190 jetons)                        → mission_carte valider PUIS le FILET
//         `proposeMissionEnTexte` impose proposer_mission faisabilite (« Souhaitez-vous que je relance le configurateur
//         mission à la carte… ? » lu comme une proposition de mission de l'agent).
// Module PUR (aucune I/O) : index.ts l'appelle, les tests aussi.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { missionCarteActive } from '../../_shared/config/interrupteurs-figes.ts';
import { detecterIntentionMission, normaliser, type IntentionMission } from './intention-mission.ts';
import { OUTIL_PROPOSER_MISSION } from './outils.ts';
import type { OutilDef, TypeMission } from './types.ts';

export const INTERRUPTEUR_FACE_UNIQUE = 'COPILOT_MISSION_FACE_UNIQUE';
const OUTIL_CARTE = 'mission_carte';
const OUTIL_AGENT = 'proposer_mission';

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

/** Face unique allumée : COPILOT_MISSION_FACE_UNIQUE=actif ET COPILOT_MISSION_CARTE=actif. */
export function faceUniqueActive(lire: (k: string) => string | undefined = lireEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_FACE_UNIQUE) === 'actif' && missionCarteActive(lire);
}

// ── (a) proposer_mission exposé au chat : prospection seulement ───────────────

/** Types exposés au chat en face unique (énumération de l'outil). */
export const TYPES_MISSION_CHAT: readonly TypeMission[] = ['prospection_fonciere'];
/** Types admis quand le parcours (ou ORCH-3) demande une conception : appels « internes », jamais une offre du chat. */
export const TYPES_MISSION_PARCOURS: readonly TypeMission[] = ['prospection_fonciere', 'conception'];

const DESCRIPTION_PROSPECTION =
  "Propose une MISSION DE PROSPECTION en arrière-plan (agent foncier) et affiche un DEVIS à l'utilisateur : PLUSIEURS " +
  "terrains à TROUVER, comparer ou classer (« trouve-moi des terrains », « les N meilleurs terrains pour… », « compare " +
  "ces trois terrains »). JAMAIS pour étudier UN terrain ou UNE assiette de parcelles (faisabilité, mission complète, " +
  "dossier, étude, mission à la carte) : c'est `mission_carte` (configurateur, prix fixes). Au plus UN appel de cadrage " +
  "léger avant (rechercher_parcelles, get_logement_social) ; jamais plusieurs get_etude_parcelle dans le chat. Une " +
  "mission proposée seulement en texte n'affiche aucun devis : APPELLE cet outil. NE LANCE RIEN et NE DÉBITE RIEN : " +
  "l'utilisateur valide lui-même le devis. Renseigne un objectif précis et des critères complets.";

const CRITERES_PROSPECTION =
  'Critères : communes (noms et/ou codes INSEE), surface_min_m2, surface_max_m2, zonages, programme, ' +
  'budget_charge_fonciere_eur, nombre_logements_vise, nombre de terrains voulus, contraintes…';

const DESCRIPTION_PARCOURS =
  DESCRIPTION_PROSPECTION + ' Type « conception » : SEULEMENT quand le message vient du parcours (« Propose-moi une ' +
  'mission de conception (type « conception »… ») ou des variantes du moteur 3D ; jamais pour une faisabilité.';

type Proprietes = Record<string, Record<string, unknown>>;

function definition(types: readonly TypeMission[], description: string, criteres: string): OutilDef {
  const schema = OUTIL_PROPOSER_MISSION.input_schema as { type: 'object'; properties: Proprietes; required?: string[] };
  const sansRefaire = Object.fromEntries(Object.entries(schema.properties).filter(([k]) => k !== 'refaire'));
  return {
    ...OUTIL_PROPOSER_MISSION,
    description,
    input_schema: {
      ...schema,
      properties: {
        ...(types.includes('conception') ? schema.properties : sansRefaire),
        type: { type: 'string', enum: [...types] },
        criteres: { ...schema.properties.criteres, description: criteres },
      },
    },
  };
}

/** proposer_mission tel que le CHAT le voit en face unique (TOOLS, construit au démarrage). */
export const OUTIL_PROPOSER_MISSION_FACE_UNIQUE: OutilDef = definition(TYPES_MISSION_CHAT, DESCRIPTION_PROSPECTION, CRITERES_PROSPECTION);

/** proposer_mission d'un tour demandé par le PARCOURS (conception admise, faisabilité toujours absente). */
export const OUTIL_PROPOSER_MISSION_PARCOURS: OutilDef = definition(
  TYPES_MISSION_PARCOURS, DESCRIPTION_PARCOURS,
  CRITERES_PROSPECTION + ' Type « conception » : idu (parcelle, 14 caractères) ; ASSIETTE GROUPÉE de plusieurs parcelles ' +
  'contiguës → parcel_ids (liste des idu, la première = parcelle principale) ; idu peut alors être omis.',
);

/** Outils de l'agent exposés au chat : proposer_mission remplacé en face unique, liste d'avant sinon (même objet). */
export function outilsAgentChat<T extends OutilDef>(outils: T[], lire: (k: string) => string | undefined = lireEnv): T[] {
  if (!faceUniqueActive(lire)) return outils;
  return outils.map((o) => (o.name === OUTIL_AGENT ? { ...o, ...OUTIL_PROPOSER_MISSION_FACE_UNIQUE } as T : o));
}

// ── (c) une étude d'UN terrain ou d'UNE assiette → mission_carte ─────────────

/** Le message vient d'un bouton du parcours qui demande une CONCEPTION (textes du site, tels qu'envoyés). */
const RE_CONCEPTION_PARCOURS = [
  // conceptionLogique.ts (messageLancerConception) : « Propose-moi une mission de conception (type « conception », … »
  /\bmission de conception \(type « ?conception ?»/,
  // parcoursTerrain.ts (messageProgrammeParcours) : « Étape 2 — Programme & conception : propose-moi ici… la mission de conception »
  /\betape 2\b[^.]{0,6}programme (?:&|et) conception\b[^.]{0,80}\bmission de conception\b/,
  // BoutonProjet3D.tsx (messageRelanceAssiette) : « Relance la mission de conception sur l'assiette groupée complète… »
  /\brelance la mission de conception\b/,
];

export function demandeConceptionDuParcours(message: string): boolean {
  const t = normaliser(message);
  return RE_CONCEPTION_PARCOURS.some((re) => re.test(t));
}

// Étude d'un terrain : faisabilité, mission complète, dossier complet, étude (du terrain), mission à la carte.
const RE_ETUDE = new RegExp([
  '\\bfaisabilites?\\b',
  '\\bmissions? complete?s?\\b',
  '\\bdossiers? complets?\\b',
  '\\betudes? completes?\\b',
  '\\bmissions? a la carte\\b',
  '\\bcomposer (?:une|ma|la) mission\\b',
  '\\bpack faisabilite\\b',
  // « une étude sur l'assiette… », « étude de ce terrain », « étude de la parcelle AI 2 »
  '\\betudes?\\b[^.?!]{0,40}\\b(?:terrains?|parcelles?|assiettes?|unites? foncieres?|foncier)\\b',
  // « une mission sur l'assiette / le terrain / la parcelle »
  '\\bmissions?\\b[^.?!]{0,20}\\b(?:sur|pour|de) (?:l\'|le |la |les |ce |cet |cette |mon |ma |mes |un |une )?(?:terrains?|parcelles?|assiettes?|unites? foncieres?)\\b',
].join('|'));

// Plusieurs terrains DISTINCTS (≠ une assiette) : chacun, plusieurs terrains, « ces 3 terrains », « 4 sites »…
const RE_PLUSIEURS_TERRAINS = /\bchacun(?:e)? des\b|\bplusieurs (?:terrains|sites|parcelles)\b|\b(?:ces|les|mes) (?:[2-9]|deux|trois|quatre|cinq|six|sept|huit|neuf|dix) (?:terrains|sites)\b|\b(?:[2-9]|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quelques) (?:terrains|sites)\b|\bmulti[- ]?(?:sites?|terrains?)\b/;
// Signes d'UNE assiette (unité foncière, parcelles réunies, références jointes « AI0001+AI0002 »).
const RE_ASSIETTE = /\bassiettes?\b|\bunites? foncieres?\b|\b(?:ensemble|regroupement|reunion) (?:de|des) parcelles\b|\bparcelles? contigues?\b|\b[a-z]{1,2}\d{4}\s*(?:\+|,|et)\s*[a-z]{0,2}\d{1,4}\b/;

/** Identifiant cadastral à 14 caractères (64065000AI0002 ; Corse 2A/2B). */
const RE_IDU = /\b(?:\d{2}|2[AB])\d{6}[0-9A-Z]{2}\d{4}\b/i;
/** Références cadastrales « AI0001 », « parcelle AI 2 », « section AI n° 12 », « parcelles AI 1 et AI 2 ». */
const RE_REF_COMPACTE = /\b[A-Z]{1,2}\d{4}\b/i;
// Lettres de section en MAJUSCULES (« parcelle de 1200 m² » n'est pas une référence).
const RE_REF_SECTION = /\b(?:[Pp]arcelles?|[Ss]ections?|[Aa]ssiettes?|[Cc]adastr\w*)\b[^.?!]{0,30}?\b[A-Z]{1,2}\s?(?:n\s?°\s?)?0*\d{1,4}\b/;
/** Adresse postale : numéro + voie. */
const RE_ADRESSE = /\b\d{1,4}(?:\s?(?:bis|ter))?,?\s+(?:rue|avenue|av\.?|boulevard|bd|chemin|route|impasse|allee|allée|place|quai|cours|lotissement|lieu-dit|square|sentier|voie)\b/i;

/** Le message DÉSIGNE un terrain précis (identifiant, références cadastrales, adresse postale). */
export function terrainDesigne(message: string): boolean {
  const brut = message ?? '';
  return RE_IDU.test(brut) || RE_REF_COMPACTE.test(brut) || RE_REF_SECTION.test(brut) || RE_ADRESSE.test(brut);
}

export interface IntentionCarte {
  readonly motif: string;
  /** Terrain désigné dans le message : mission_carte IMPOSÉE au premier tour (sinon offerte, sans proposer_mission). */
  readonly terrainDesigne: boolean;
}

/** Aiguillage du tour en face unique (remplace detecterIntentionMission seul). */
export interface AiguillageFaceUnique {
  /** Intention multi-terrains (proposer_mission imposé), type ramené à la prospection. */
  readonly mission: IntentionMission;
  /** Étude d'UN terrain ou d'UNE assiette (mission_carte), ou null. */
  readonly carte: IntentionCarte | null;
  /** Le parcours demande une conception : proposer_mission « parcours » (conception admise) à ce tour. */
  readonly conceptionParcours: boolean;
}

const RE_REFUS = /\b(sans (?:lancer (?:de |une )?)?mission|pas de mission|ne lance pas de mission|hors mission|(?:fais|faites|reponds|repondez)[- ]?(?:le|la|les|moi)? (?:ici|directement|dans le chat))\b/;
const RE_MISSION_EXISTANTE = /\b(etat|statut|avancement|resultat|ou en est|annule|annuler)\b[^.?!]{0,30}\bmission\b|\bmes missions\b/;

/**
 * Étude demandée sur UN terrain ou UNE assiette → mission_carte (null sinon : prospection, comparaison, plusieurs
 * terrains distincts, refus de mission, question sur une mission existante, conception demandée par le parcours).
 */
export function detecterIntentionCarte(message: string): IntentionCarte | null {
  const t = normaliser(message);
  if (!t || t.length < 10) return null;
  if (RE_REFUS.test(t) || RE_MISSION_EXISTANTE.test(t) || demandeConceptionDuParcours(message)) return null;
  if (!RE_ETUDE.test(t)) return null;
  const multi = detecterIntentionMission(message);
  // Prospection, recherche ou comparaison de plusieurs terrains : la mission de l'agent garde la main.
  if (multi.mission && multi.motif !== 'dossier complet multi-parcelles') return null;
  // « Dossier complet sur chacun des 4 terrains » : plusieurs terrains distincts, pas une assiette.
  if (RE_PLUSIEURS_TERRAINS.test(t) && !RE_ASSIETTE.test(t)) return null;
  return {
    motif: RE_ASSIETTE.test(t) ? 'étude d’une assiette de parcelles' : 'étude d’un terrain',
    terrainDesigne: terrainDesigne(message),
  };
}

/** Aiguillage complet du tour (face unique allumée). Pur. */
export function aiguillerFaceUnique(message: string, opts: { variantesConstruire?: boolean } = {}): AiguillageFaceUnique {
  const conceptionParcours = demandeConceptionDuParcours(message) || opts.variantesConstruire === true;
  const carte = conceptionParcours ? null : detecterIntentionCarte(message);
  const brute = detecterIntentionMission(message);
  // Une assiette (« faisabilité sur les parcelles AI 1, AI 2 et AI 3 ») ne passe plus par la mission de l'agent ;
  // une comparaison de terrains devient une prospection (type exposé au chat).
  const mission: IntentionMission = carte || !brute.mission ? { mission: false }
    : { ...brute, type: 'prospection_fonciere' };
  return { mission, carte, conceptionParcours };
}

/** Types de proposer_mission admis à l'exécution pour ce tour (garde du serveur : le modèle ne choisit pas). */
export function typesAdmisDuTour(a: Pick<AiguillageFaceUnique, 'conceptionParcours'>): readonly TypeMission[] {
  return a.conceptionParcours ? TYPES_MISSION_PARCOURS : TYPES_MISSION_CHAT;
}

/** Clé du contexte du tour : types admis pour proposer_mission (posée par index.ts, face unique allumée seulement). */
export const CLE_TYPES_MISSION_TOUR = 'face_unique_types_mission';

/** Refus d'un type non admis (proposer_mission appelé avec faisabilite, conception hors parcours…), ou null. */
export function refusTypeMission(input: Record<string, unknown>, admis: unknown): { status: 'error'; source: string; message: string } | null {
  if (!Array.isArray(admis)) return null;
  const type = String(input.type ?? '');
  if (admis.includes(type)) return null;
  return {
    status: 'error', source: 'face-unique',
    message: `Mission « ${type || '?'} » non proposée dans le chat : AUCUN devis créé, rien n’est débité. ` +
      'Une étude d’UN terrain ou d’UNE assiette (faisabilité, mission complète, dossier, étude) se compose dans le ' +
      'configurateur : appelle `mission_carte` avec operation « proposer » (idu / parcel_ids si connus, sinon l’adresse). ' +
      '`proposer_mission` ne sert qu’à la prospection (plusieurs terrains à trouver, comparer ou classer).',
  };
}

// ── Outils du tour ───────────────────────────────────────────────────────────

/**
 * Outils offerts au tour en face unique. Étude d'un terrain désigné → mission_carte SEULE (imposée au premier tour,
 * comme une demande de dossier banque) ; étude sans terrain désigné, ou validation du configurateur → les outils du
 * tour sans proposer_mission, mission_carte ajoutée ; conception du parcours → proposer_mission « parcours ».
 */
export function outilsDuTourFaceUnique<T extends { name: string }>(p: {
  outilsDuTour: readonly T[];
  disponibles: readonly T[];
  aiguillage: AiguillageFaceUnique;
  validationCarte: boolean;
}): T[] {
  const carte = p.disponibles.find((o) => o.name === OUTIL_CARTE);
  if (p.aiguillage.carte && carte) {
    if (p.aiguillage.carte.terrainDesigne) return [carte];
    return [...p.outilsDuTour.filter((o) => o.name !== OUTIL_AGENT && o.name !== OUTIL_CARTE), carte];
  }
  if (p.validationCarte) return p.outilsDuTour.filter((o) => o.name !== OUTIL_AGENT);
  if (p.aiguillage.conceptionParcours) {
    return p.outilsDuTour.map((o) => (o.name === OUTIL_AGENT ? { ...o, ...OUTIL_PROPOSER_MISSION_PARCOURS } as T : o));
  }
  return [...p.outilsDuTour];
}

/** mission_carte imposée au premier tour (étude d'un terrain DÉSIGNÉ, outil présent). */
export function carteImposee(a: AiguillageFaceUnique, outilsDuTour: readonly { name: string }[]): boolean {
  return Boolean(a.carte?.terrainDesigne) && outilsDuTour.some((o) => o.name === OUTIL_CARTE);
}

// ── (d) filet « mission proposée en texte » ──────────────────────────────────

/**
 * Le filet (proposer_mission imposé quand la réponse PROPOSE une mission en texte) est-il permis ? En face unique :
 * jamais quand mission_carte est au tour (offert ou appelé), ni quand la demande porte sur UN terrain ou UNE assiette
 * (« Souhaitez-vous que je relance le configurateur mission à la carte ? » n'est pas une mission de l'agent).
 */
export function filetMissionPermis(p: {
  outilsDuTour: readonly { name: string }[];
  appels: readonly { name: string }[];
  aiguillage: AiguillageFaceUnique;
  message: string;
}): boolean {
  if (p.aiguillage.carte || p.aiguillage.conceptionParcours) return false;
  if (p.outilsDuTour.some((o) => o.name === OUTIL_CARTE) || p.appels.some((c) => c.name === OUTIL_CARTE)) return false;
  // Un seul terrain désigné, sans intention multi-terrains : ce n'est pas une prospection.
  if (!p.aiguillage.mission.mission && terrainDesigne(p.message)) return false;
  return true;
}

// ── (e) consigne unique ──────────────────────────────────────────────────────

export const CONSIGNE_FACE_UNIQUE = [
  '# MISSIONS — UNE SEULE PORTE PAR CAS (règle du serveur)',
  '- UN terrain ou UNE assiette de parcelles (faisabilité, mission complète, dossier, étude, mission à la carte) = `mission_carte` (operation « proposer » : configurateur, prix fixes du catalogue ; idu / parcel_ids dès qu’ils sont connus).',
  '- PLUSIEURS terrains à trouver, comparer ou classer = `proposer_mission` de type « prospection_fonciere ».',
  '- Jamais les deux dans un même tour ; jamais de faisabilité ni de conception par `proposer_mission` ; ne propose pas une « autre » mission moins chère pour la même étude.',
].join('\n');

export function consigneIntentionCarte(c: IntentionCarte): string {
  return [
    `# ÉTUDE D’UN TERRAIN DÉTECTÉE PAR LE SERVEUR (${c.motif})`,
    'Cette étude se compose dans le configurateur de la mission à la carte : appelle `mission_carte` avec operation « proposer » ' +
      '(pack Faisabilité coché par défaut). Terrain : identifiants cadastraux à 14 caractères dans `idu` / `parcel_ids` s’ils sont connus, ' +
      'et la commune ou l’adresse dans `adresse` (ex. « Ascain, parcelles AI0001 et AI0002 »).',
    c.terrainDesigne
      ? '- Le terrain est désigné dans ce message : appelle l’outil maintenant, sans étude rédigée avant.'
      : '- Si le terrain n’est pas désigné (ni adresse, ni référence cadastrale, ni rien plus haut dans la conversation), pose UNE question pour l’obtenir au lieu d’appeler l’outil.',
    '- `proposer_mission` n’est pas disponible dans ce tour (ni faisabilité, ni conception).',
    '- Ensuite, 2 à 4 lignes : ce que le pack va produire, le total affiché par le configurateur (jamais calculé par toi), et qu’il faut cliquer « Valider la mission ». Ne dis jamais que la mission a démarré.',
  ].join('\n');
}

/** Consigne unique du tour : seulement si proposer_mission ou mission_carte est offert (sinon null). */
export function consigneFaceUniqueDuTour(outilsDuTour: readonly { name: string }[]): string | null {
  return outilsDuTour.some((o) => o.name === OUTIL_AGENT || o.name === OUTIL_CARTE) ? CONSIGNE_FACE_UNIQUE : null;
}
