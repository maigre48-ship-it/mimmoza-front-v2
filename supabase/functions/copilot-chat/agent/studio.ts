// supabase/functions/copilot-chat/agent/studio.ts
// =============================================================
// LOT E1 — Mimmo pilote le Studio et les rendus.
//
// Trois outils (déclarés dans outils.ts) :
//   · studio_preparer_3d  : fiche de conception (agent_conceptions : parcelle
//     cadastrale, règles PLU, programme) → volume d'étude calculé par le code
//     PUR du Dossier 3D (studio-front.ts : volumeParcelle + implantationProgramme)
//     → table studio_preparations (ouverture en un clic dans le Dossier 3D).
//     Déterministe : mêmes entrées → même volume, même empreinte, même ligne.
//   · studio_lancer_rendu : film / visite 360° / image dans la file studio_jobs,
//     en DEUX TEMPS : devis (rien n'est lancé) puis confirmation dans un tour
//     SUIVANT, portée par un jeton signé (HMAC) lié à l'utilisateur, au type, aux
//     options et à la source. Insertion avec le JWT de l'utilisateur (RLS,
//     déclencheur de protection, plafond de 2 travaux actifs).
//   · studio_etat_rendu   : statut RÉEL (colonnes de studio_jobs écrites par le
//     worker), liens du résultat (URL signées studio-rendus, page publique visite).
//
// Règles tenues ici :
//   - aucune surface, hauteur ou SDP calculée par l'IA : tout vient du moteur ;
//   - jamais « conforme » : un contrôle n'est « dans la limite » que pour une
//     règle CONFIRMÉE et CITÉE (article) ; sinon « à vérifier » ;
//   - jamais un rendu sans accord : le serveur refuse la confirmation dans la
//     même requête que le devis, et une confirmation sans devis valide ;
//   - le devis présenté est retrouvé par le serveur (copilot_tool_calls de la
//     conversation) : la confirmation n'exige pas que le modèle recopie le jeton,
//     et un devis encore valable aux mêmes paramètres est renvoyé au lieu d'en
//     créer un nouveau (sinon : nouveau devis → refus « même requête » → boucle) ;
//   - statuts affichés = colonnes réelles ; la machine de rendu (PC du fondateur)
//     n'a pas de battement de cœur au repos : son état est DÉDUIT de la file
//     (dernière activité, attente) et présenté comme tel.
//
// Aucune dépendance à index.ts : l'accès aux données passe par DepotStudio
// (implémentation Supabase en bas de fichier, mémoire dans studio.test.ts).
// =============================================================

import {
  calculerVolumeProgramme, construireProjetChat, corpsAffiches, draftBrief, exigerPreparation3D, ficheStudioDepuisVolume,
  libelleNiveaux, programmeBatiDepuisTexte, rotationContrat, studioCommand,
  studioComposition, studioSegmentedVolume, volumeBatimentsStudio,
  type GeometrieParcelle, type JarvisDraft, type ProgrammeVolume, type VolumePropose,
} from './studio-front.ts';
import { controlerVolume, lireRegles, niveauxDuGabarit, reglesVolume, type ControleVolume, type RegleLue } from './studio-front.ts';
import { boitesApercu } from './studio-front.ts';
// Lot C7b : côté voie et bandes de constructibilité, d'après les parcelles voisines conservées avec la conception.
import { bandePourMoteur, bandesDeLaConception, noteBandesNonMesurees, type BandesConception } from './voisines-parcelle.ts';
import type { MesureBandes } from '../../../../src/spaces/copilot/studio3d/coteVoie.ts';
// Lot C7c : revérification géométrique de la bande principale sur le volume final (forme choisie comprise).
import { verifierBandeVolume, type BandeVolume } from '../../../../src/spaces/copilot/studio3d/bandePrincipale.ts';
// Lot C10 : ce que les règles lues établissent du recul à la voie (alignement explicite seulement).
import { implantationDesRegles } from '../../../../src/spaces/copilot/studio3d/controlesVolume.ts';
// Lot formes-batiment : formes du bâtiment (L, U, cour, redans, plots) calculées, vérifiées et comparées par le moteur.
import {
  appliquerFormeDetail, comparerFormes, evaluerSaisie, FORMES, NOMS_FORME_AILES, saisieDepuisBloc, saisieDepuisVolume,
  FORME_BLOC_LANGUE, blocForme, type Forme, type PreparationFiche, type SaisieDimensions,
} from './studio-front.ts';
import type { ResultatOutil } from './types.ts';
// INTEGRATION-7 : phrase du devis d'aperçu quand la commande d'images de commercialisation est ouverte.
import { COUT_APERCU_AVEC_COMMANDE } from './commande-image.ts';
// VIS-46 — films commandés par le chat : scénario (contrat ScenarioFilm v1) porté par le devis et le travail.
import { empreinteScenario, resumerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { lireBlocScenario, optionsFilmDepuisScenario, type BlocScenario } from '../../../../src/lib/studio/filmsChat.ts';
// VIS-57 — « Habiller le projet » (matières, déco, extérieurs) avant tout rendu, relu dans les traces de la conversation.
import { ficheAvecHabillage, habillageAvecDefauts, habillageDesTraces, ORIGINE_TRACE_HABILLAGE, phraseHabillageParDefaut, rappelHabillage, type HabillageProjet, type ThemeHabillage } from '../../../../src/lib/studio/habillageProjet.ts';
// VIS-57 — vraie cause d'un échec (au lieu de « Vérifiez la description du bâtiment »).
import { causeEchecRendu } from '../../../../src/lib/studio/causeEchecRendu.ts';
import type { DepotFilms } from './studio-films.ts';
// LOT P2 (11/11/2026) — image dans sa rue : options de fond (règles partagées avec le site et la base), couverture
// Panoramax (Licence Ouverte, instance IGN) et façades sur voie transmises à la machine de rendu.
import { CLES_FOND, fondDe, LIBELLES_FOND, validerFond, type OptionsFond } from '../../../../src/lib/studio/fondImage.ts';
// LOT G8 — durée d'une image dans une photo (voie express de la machine de rendu).
import { dureeAnnonceeImagePhoto, estFondPhoto } from '../../../../src/lib/studio/dureeRendu.ts';
import {
  contourDepuisGeometrie, phraseCouverture, verifierCouverture, type CouverturePhotoRue, type LonLat, type ResultatCouverture,
} from '../../../../src/lib/studio/couverturePhotoRue.ts';
import { facadesVoieDeLaParcelle, type FacadeVoieFiche } from './voisines-parcelle.ts';
// LOT X9 (17/11/2026) — image d'extension : photo réelle obligatoire, sinon une photo de la maison est demandée.
import { CONSIGNES_PHOTO_MAISON, estTravailExtension, imageSurPhotoReelle, photoRequiseDuResultat, TEXTES_PHOTO_REQUISE } from '../../../../src/lib/studio/photoReelle.ts';
// LOT G4 — plans de l'extension (PDF, DXF) livrés avec l'image : le modèle dit seulement s'ils sont prêts.
import { plansPourModele } from '../../../../src/lib/studio/plansExtension.ts';
// LOT P9 : volume d'étude posé au recul sur voie, règles PLU de la conception dans `charge.regles`.
import { ligneHauteurFiche, poserVolumeSurVoie } from '../../../../src/spaces/copilot/studio3d/implantationVoieVolume.ts';
import { reglesFicheDepuisReglesLues } from '../../../../src/spaces/copilot/studio3d/reglesFiche.ts';
// VIS-22 : description du bâtiment (chat : texte ou photo) -> forme / niveaux demandés au moteur, clauses du Studio.
import {
  clausesHabillageAvecDescription, commandeAvecDescription, descriptionDuMessage, LIBELLES as LIBELLES_BATIMENT, libelleNiveauxBatiment,
  nonReproduits, phraseDescription, versBrief, versForme, type DescriptionBatiment, type ValidationDescription,
} from '../../../../src/lib/studio/descriptionBatiment.ts';
import { modifierAile, modifierCorps } from '../../../../src/spaces/copilot/studio3d/ficheDimensions.ts';
// VIS-25 lot B : bâtiment DESSINÉ (modèle composé) — retrouvé par son empreinte, contraint par la 3D préparée, joint à la fiche du rendu.
import { empreinteModele, type ModeleBatiment } from '../../../../src/lib/studio/modeleBatiment.ts';
import { referenceModeleDuMessage, type ReferenceModele } from '../../../../src/lib/studio/modeleBatimentMessage.ts';
import { depotModeleSupabase, dimensionsDessin, ecartsModeleVolume, modeleContraint, modeleParEmpreinte, reservesModele, type DepotModele } from './dessin-batiment.ts';
// VIS-34 : LE PROJET EN VIGUEUR — le dessin validé est enregistré AVEC la 3D préparée de la conversation (entree / resume),
// puis relu par le parcours, la charge du Studio et la fiche du rendu (une seule source de vérité, côté serveur).
import {
  blocChoixPortee, contradictionProgramme, creerProjetEnVigueur, lignesProjet, lireProjetEnVigueur, lireResumeProjet, PORTEE_DEFAUT, rappelProjetFiche,
  resumerProjetEnVigueur, type PorteeDessin, type ProjetEnVigueur, type ResumeProjetEnVigueur,
} from '../../../../src/lib/studio/projetEnVigueur.ts';
import { validerProjet } from '../../../../src/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2.ts';
import { MENTION_REGLES_ESTIMEES, regleValide, volumeParBatiments } from '../../../../src/spaces/copilot/studio3d/volumeParcelle.ts';
// LOT X3 : projet d'extension de la conversation (maison conservée). LOT X4 site : rendu ouvert (drapeau), projet transmis
// pour tout type de rendu, toit de la maison confirmé exigé, 3D préparée seulement (jamais une version de conception).
import {
  avertissementsRenduExtension, ficheAvecProjetExtension, MESSAGE_EXTENSION_VERSION, MESSAGE_RENDU_EXTENSION_FERME, MESSAGE_TOIT_A_CONFIRMER,
  facadesChoisiesDesSorties, facadesLuesDesSorties, optionsAvecExistant, projetDesSorties, RENDU_EXTENSION_OUVERT, toitConfirme,
} from './extension.ts';
// LOT G3 — photo de la maison envoyée dans la conversation : fond de l'image de l'extension.
import { optionPhotoClient, photoProjetDesSorties, photoProjetUtilisableCommeFond, type PhotoProjet } from './photo-projet.ts';
// LOT G10b — maison neuve : image et plans de la maison du parcours (aucune 3D préparée, aucun immeuble).
import { confirmerRenduMaison, devisRenduMaison, empreinteProjetMaison, maisonDeLaConversation, MESSAGE_MAISON_SANS_3D, MESSAGE_PHOTO_REQUISE_MAISON, type OutilsStudio } from './studio-maison.ts';
// VIS-04 (18/11/2026) — brief projet (Style & tendances, programme, habillage, vues) relié au rendu, et catalogue
// commun des vues (mimmozia-studio docs/vis/COORDINATION.md). Code PUR partagé avec le front.
import { empreinteChamps, habillageDuBriefProjet, lireChampsContrat, type ChampsContratBrief } from '../../../../src/lib/studio/briefProjet.ts';
// VIS-16 : pack plaquette (vues choisies par le serveur).
import { phraseVues, vuesDuModeleRemplacables, vuesPackPlaquette } from './plaquette.ts';
import { estVueCatalogue, libelleCourtVue, MAX_VUES_PAR_IMAGE, phraseVuesDisponibles, phrasesPronosticVues, pronosticVues, VUES_DISPONIBLES, vuesARendre } from '../../../../src/lib/studio/catalogueVues.ts';
// VIS-10 (19/11/2026) — option `livraison` (livraison commerciale du worker VIS-07 / VIS-INT-2), mêmes règles que la base.
import { avecLivraisonParDefaut, validerOptionLivraison } from '../../../../src/lib/studio/livraisonCommerciale.ts';
// VIS-15 : assiette groupée (plusieurs parcelles) — parcelles demandées / couvertes par la conception.
import { idusDeLaConception, idusDeLaDemande, libelleAssiette, type AssietteFonciere } from './assiette.ts';
// VIS-32 : liste blanche des matières du catalogue extérieur par partie (module pur partagé avec le site).
// VIS-71 : phrase de la machine de rendu par le SIGNAL DE VIE (rpc studio_machine_etat, migration VIS-60) ; sans signal :
// repli sur l'état déduit de la file (etatMachine).
import { lireSignalMachine, phraseMachineSignal } from './machine-rendu.ts';
// VIS-71 : style de façade du kit VIS-65 (carte « Habiller le projet » ou phrase du chat) → habillage_batiments.details.style_facade.
import { ficheAvecStyleFacade, libelleStyleFacade, styleDuChat, styleFacadeRetenu, type StyleDate } from '../../../../src/lib/studio/styleFacade.ts';
import { ficheAvecVarianteRetenue } from '../../../../src/lib/variantes/varianteFacade.ts';
import type { SignalMachine } from '../../../../src/lib/studio/etatMachineRendu.ts';
import { LIBELLES_PARTIE_CATALOGUE, PARTIES_CATALOGUE, lireMatieresBrief, matiereAutorisee, type MatieresBrief, type PartieCatalogue } from '../../../../src/spaces/copilot/studio3d/matieresParPartie.ts';
// BRANCHEMENTS-CHAT-1 — chaîne des rendus (version des plans, plan de visite, séquence du film), interrupteur COPILOT_CHAINE_RENDUS.
import { aDesClesChaine, chaineDuTravail, NOTE_CHAINE_NON_TRANSMISE, sansOptionsChaine, type ChaineTravail } from './chaine-rendus.ts';
import type { TraceLue } from '../../../../src/lib/studio/chaineRendus/optionsChaine.ts';
// FAISA-SUITE-1 : un seul nombre de logements (F-6) ; variante retenue → programme de la 3D (F-4). Interrupteurs éteints par défaut.
import { logementsUniqueActif, nombreLogementsUnique, traceLogements, type NombreLogements } from '../../_shared/programme/nombreLogements.ts';
import { qualiteFilmPourLeChat } from '../../_shared/rendu/qualiteRenduFilm.ts';
import { conceptionAvecVarianteRetenue } from './variante-retenue.ts';

// Lot fiche-3d : déplacés dans src/spaces/copilot/studio3d/controlesVolume.ts (code pur partagé avec la fiche du chat).
export { controlerVolume, formuleRecul, lireRegles, regleCitee, type ControleVolume, type RegleLue, type Verdict } from './studio-front.ts';
// Lot formes-batiment : conversion règles de conception → règles du volume, partagée avec la fiche.
export { niveauxDuGabarit, reglesVolume } from './studio-front.ts';

export const SOURCE_STUDIO = 'MimmozIA · Studio 3D';
/**
 * Version du calcul (entre dans l'empreinte) : à incrémenter si la conversion conception → volume change.
 * `e1-studio-2` (lot C10) : pour une même conception, le volume peut changer — plafond d'emprise strict (plus
 * d'arrondi au-dessus du plafond), hauteur / niveaux / pleine terre les plus contraignants quand la bande
 * principale n'est pas appliquée, recul différencié voie / limites quand la bande l'est.
 * `e1-studio-3` (lot C11) : dans la bande principale, alignement retenu quand le recul sur voie est « non
 * réglementé » (confirmé, cité), implantation en limite séparative appliquée aux limites latérales quand la règle
 * lue la permet ; minimum de la formule de recul lu quand il suit le nombre (« H/2 et 3 mètres minimum ») ;
 * côté voie sondé par portions d'arête.
 */
export const VERSION_CALCUL = 'e1-studio-3';
export const TYPES_RENDU = ['film', 'visite360', 'image'] as const;
export type TypeRendu = typeof TYPES_RENDU[number];
/** Durée de validité d'un devis de rendu. */
export const DEVIS_VALIDITE_MS = 2 * 60 * 60_000;
/** Nombre de devis récents relus dans l'historique de la conversation. */
export const DEVIS_RELUS_MAX = 10;

/** Heure lisible en heure de Paris (« 17h47 »), jamais l'heure UTC. */
export function heureParis(ms: number): string {
  const p = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '00';
  return `${v('hour')}h${v('minute')}`;
}
/** Au-delà, un travail en attente sans activité de la machine de rendu est signalé « machine probablement hors ligne ». */
export const ATTENTE_SUSPECTE_MS = 10 * 60_000;
/** Battement du worker pendant un rendu (worker/README : progression au moins toutes les 4 min). */
export const ACTIVITE_RECENTE_MS = 15 * 60_000;
export const NOMBRE_MAX_TRAVAUX_ACTIFS = 2;
export const ORIGINE_MIMMOZA_DEFAUT = 'https://mimmoza.vercel.app';

type Obj = Record<string, unknown>;
const estObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** QUALITE-1 (typage seul) : même valeur que `'erreur' in o ? o.erreur : ''`. Fonction pour que tsc accepte la lecture là
 *  où il croit `o` déjà réduit (variable réassignée dans une fermeture, que tsc ne suit pas). */
const erreurDesOptions = (o: object): unknown => ('erreur' in o ? o.erreur : '');
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const txt = (v: unknown, max = 500): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const estUuid = (v: unknown): v is string => typeof v === 'string' && RE_UUID.test(v);
const RE_IDU = /^(2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;

// =============================================================
// 1. Conception → entrées du moteur du Dossier 3D
// =============================================================

// RegleLue, lireRegles, regleCitee, formuleRecul, libelleRegle : déplacés dans le code PUR du front
// (src/spaces/copilot/studio3d/controlesVolume.ts, via studio-front.ts) pour que la fiche « Espace 3D »
// recalcule les vérifications avec EXACTEMENT les mêmes fonctions. Réexportés plus haut (imports).

// Lot formes-batiment : CLES_VOLUME, reglesVolume et niveauxDuGabarit déplacés TELS QUELS dans
// src/spaces/copilot/studio3d/controlesVolume.ts (la fiche « Espace 3D » en a besoin pour placer les
// formes du bâtiment avec les mêmes contraintes que le moteur). Réexportés plus haut (imports).

/** Programme de conception → programme du volume (lu par programmeBati.ts, le même lecteur que le chat). */
export function programmeVolume(p: unknown): ProgrammeVolume {
  const o = estObj(p) ? p : {};
  const n = fini(o.nb_logements) && o.nb_logements >= 1 ? Math.round(o.nb_logements) : null;
  if (n === null) return { logements: null, libelle: null, origine: null };
  const bati = programmeBatiDepuisTexte(`${n} logements`);
  return bati ? { ...bati, origine: 'fiche' } : { logements: n, libelle: `${n} logements`, origine: 'fiche' };
}

export interface ParcelleLue { idu: string; geometrie: GeometrieParcelle; surface_m2: number | null; source: string }

export function lireParcelle(p: unknown, iduDefaut: string): ParcelleLue | null {
  if (!estObj(p) || !estObj(p.geometrie)) return null;
  const g = p.geometrie;
  if ((g.type !== 'Polygon' && g.type !== 'MultiPolygon') || !Array.isArray(g.coordinates) || !g.coordinates.length) return null;
  return { idu: txt(p.idu, 40) ?? iduDefaut, geometrie: g as unknown as GeometrieParcelle, surface_m2: fini(p.surface_m2) ? p.surface_m2 : null, source: txt(p.source, 200) ?? 'non précisée' };
}

// =============================================================
// 2. Contrôles du volume (jamais « conforme ») : controlerVolume est dans controlesVolume.ts (front, pur),
//    réexporté ici ; la fiche « Espace 3D » l'appelle quand l'utilisateur modifie les dimensions.
// =============================================================

// =============================================================
// 3. Préparation déterministe
// =============================================================

export interface ConceptionLue {
  id: string;
  idu: string;
  commune: string | null;
  parcelle: unknown;
  regles_plu: unknown;
  programme: unknown;
}

export interface EntreePreparation {
  parcelle: ParcelleLue;
  commune: string | null;
  regles: RegleLue[];
  programme: unknown;
  programme_volume: ProgrammeVolume;
  gabarit_niveaux: number | null;
  /** Lot C7b : bandes mesurées depuis le côté voie présumé. Absent si non mesurées (empreinte alors inchangée). */
  bandes?: MesureBandes;
  /** VIS-34 : bâtiment DESSINÉ validé = projet en vigueur de la conversation (dessin complet, empreinte, portée). Absent : le volume du moteur est le projet. */
  projet_en_vigueur?: ProjetEnVigueur;
}

export interface ResumePreparation {
  statut: VolumePropose['statut'];
  surface_parcelle_m2: number;
  batiments: number;
  formes: string[];
  niveaux: number;
  gabarit: string;
  hauteur_indicative_m: number;
  emprise_batie_m2: number;
  emprise_pct: number | null;
  sdp_estimee_m2: number;
  logements_places: number | null;
  /** FAISA-SUITE-1 (F-6) : trace du nombre (présente seulement interrupteur allumé). */
  logements_trace?: ReturnType<typeof traceLogements>;
  logements_vises: number | null;
  programme_atteint: boolean | null;
  recul_applique_m: number;
  mention_plu: string;
  hypotheses: string[];
  alertes: string[];
  regles_appliquees: string[];
  regles_non_appliquees: string[];
  controles: ControleVolume[];
  /** Lot formes-batiment : forme retenue (moteur, ou choisie dans la fiche / demandée) et comparaison du moteur. */
  forme?: ResumeForme;
  /** VIS-15 : gabarit demandé plus haut que celui retenu par la conception (« R+4 demandé, R+2 retenu car … — modifiable »). */
  gabarit_retenu?: string;
  /** VIS-15 : assiette groupée (« AI0001 + AI0002 (2 349 m²) ») quand la conception porte sur plusieurs parcelles. */
  assiette?: string;
  /** VIS-34 : description courte du projet en vigueur (dessin validé) — lue par le parcours et la carte « 3D préparée ». */
  projet_en_vigueur?: ResumeProjetEnVigueur;
}

/** Lot formes-batiment : forme du volume préparé et classement des formes par le moteur (suggestion). */
export interface ResumeForme {
  retenue: string;
  origine: 'moteur' | 'fiche' | 'demande' | 'suggestion';
  comparaison: { forme: string; libelle: string; dans_les_regles: boolean; logements: number; niveaux: number; sdp_m2: number; emprise_m2: number; facade_m: number; raison: string | null }[];
}

/** Lot formes-batiment : choix de forme transmis à la préparation (bloc de la fiche, ou paramètre `forme` de l'outil). */
export interface ChoixForme {
  saisie?: SaisieDimensions | null; forme?: Forme | 'auto' | null;
  /** VIS-22 : niveaux demandés par la description du bâtiment (jamais au-dessus de ceux du moteur ; ignorés avec `saisie`). */
  niveaux?: number | null;
  /**
   * VIS-26 lot D : plan du volume principal d'un bâtiment DESSINÉ (rectangle englobant, m). L'emprise d'UN bâtiment
   * rectangulaire le suit, plafonnée par le bâtiment placé par le moteur (ignoré avec `saisie`, des ailes ou plusieurs bâtiments).
   */
  dessin?: { largeurM: number; profondeurM: number } | null;
}

export type IssuePreparation =
  | { ok: true; entree: EntreePreparation; volume: VolumePropose; resume: ResumePreparation; empreinte: string }
  | { ok: false; raison: string };

/** JSON canonique (clés triées) : base de l'empreinte. */
export function jsonCanonique(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (estObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
}

export async function sha256Hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * FAISA-SUITE-1 (F-6, interrupteur COPILOT_LOGEMENTS_UNIQUE ; éteint : null → nombre d'avant, ⌊SDP ÷ 70 m²⌋) : nombre de
 * logements du volume par la règle UNIQUE. Programme atteint → le nombre du programme (fiche de conception ou variante
 * retenue) ; sinon ⌊SDP du volume × 0,85 ÷ 62 m²⌋, comme M06 et le moteur de bilan. Pure (lecteur passé).
 */
export function logementsDuVolume(v: Pick<VolumePropose, 'sdpM2' | 'programmeAtteint'>, programme: Pick<ProgrammeVolume, 'logements'>, lire: (k: string) => string | undefined): NombreLogements | null {
  if (!logementsUniqueActif(lire)) return null;
  return v.programmeAtteint === true && programme.logements !== null
    ? nombreLogementsUnique({ sdpM2: v.sdpM2, declare: { nombre: programme.logements, source: 'programme du projet (fiche de conception ou variante retenue), atteint par ce volume' } })
    : nombreLogementsUnique({ sdpM2: v.sdpM2 });
}

export function resumerVolume(v: VolumePropose, controles: ControleVolume[], programme: ProgrammeVolume): ResumePreparation {
  const unique = logementsDuVolume(v, programme, (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined));
  const emprise = v.kpi?.empriseTotaleM2 ?? v.emprise?.surfaceM2 ?? 0;
  const batiments = v.batiments?.length ?? (v.emprise ? 1 : 0);
  // Lot formes-batiment : un bâtiment à ailes est nommé par sa forme (« immeuble en L »…).
  const formes = v.batiments?.length ? [...new Set(v.batiments.map((b) => (b.formeAiles ? `immeuble ${NOMS_FORME_AILES[b.formeAiles]}` : b.forme)))] : v.emprise ? ['volume unique'] : [];
  return {
    statut: v.statut,
    surface_parcelle_m2: Math.round(v.surfaceParcelleM2),
    batiments, formes, niveaux: v.niveaux, gabarit: libelleNiveaux(v.niveaux),
    hauteur_indicative_m: Math.round(v.hauteurM * 10) / 10,
    emprise_batie_m2: Math.round(emprise),
    emprise_pct: v.surfaceParcelleM2 > 0 ? Math.round(emprise / v.surfaceParcelleM2 * 1000) / 10 : null,
    sdp_estimee_m2: Math.round(v.sdpM2),
    logements_places: unique ? unique.logements : v.logementsEstimes,
    ...(unique ? { logements_trace: traceLogements(unique) } : {}),
    logements_vises: programme.logements,
    programme_atteint: v.programmeAtteint,
    recul_applique_m: v.reculM,
    mention_plu: v.mentionPlu,
    hypotheses: v.hypotheses.slice(0, 12),
    alertes: v.alertes.slice(0, 8),
    regles_appliquees: v.reglesAppliquees.slice(0, 12),
    regles_non_appliquees: v.reglesNonAppliquees.slice(0, 12),
    controles,
  };
}

/** Résumé court (mission : résultat d'outil plafonné à 3 000 caractères). */
export function resumeCompact(r: ResumePreparation): Obj {
  return {
    batiments: r.batiments, formes: r.formes, gabarit: r.gabarit, hauteur_indicative_m: r.hauteur_indicative_m,
    emprise_batie_m2: r.emprise_batie_m2, emprise_pct: r.emprise_pct, sdp_estimee_m2: r.sdp_estimee_m2,
    logements_places: r.logements_places, logements_vises: r.logements_vises, programme_atteint: r.programme_atteint,
    alertes: r.alertes.slice(0, 3), controles: r.controles.map((c) => `${c.libelle} : ${c.verdict}`),
    recul_applique_m: r.recul_applique_m,
    // Lot C11 — programme NON atteint : de quoi dire POURQUOI le volume a cette taille (implantation retenue, plafonds
    // opposés), sans rien conclure — le rapport d'une mission ne doit pas juger la parcelle à la place des données.
    // Programme atteint : ces champs sont omis (le résultat d'outil d'une mission est plafonné à 3 000 caractères).
    ...(r.programme_atteint === false ? {
      implantation: (r.hypotheses[0] ?? '').slice(0, 420) || null,
      plafonds: r.controles.filter((c) => ['emprise_sol_max_pct', 'hauteur_max_m', 'niveaux_max'].includes(c.cle) && c.regle)
        .map((c) => `${c.libelle} : ${c.valeur_volume ?? '?'} pour ${c.regle}`.slice(0, 200)),
    } : {}),
  };
}

/** Fiche de conception → volume d'étude (code du Dossier 3D), contrôles et empreinte. Aucune I/O. */
/** VIS-15 : assiette enregistrée avec la conception (absente d'une conception antérieure au lot). */
export function assietteDeLaParcelle(p: unknown): AssietteFonciere | null {
  const a = estObj(p) && estObj(p.assiette) ? p.assiette : null;
  return a && Array.isArray(a.idus) && fini(a.surface_m2) ? a as unknown as AssietteFonciere : null;
}

/**
 * VIS-15 — gabarit retenu plus bas que celui demandé (Ascain, 19/11 : conception « R+2 (hauteur 7 m UC) — R+4
 * incompatible »). Phrase : « R+4 demandé, R+2 retenu car hauteur max 7 m en UC — modifiable ». Demande lue dans le
 * gabarit (autre R+N cité, plus haut) ou `programme.gabarit_demande`, à défaut le gabarit de la conception lui-même ;
 * retenu = niveaux du VOLUME préparé s'ils sont donnés (la 3D peut être plus basse que la conception : hauteur comptée
 * acrotère compris — dit « dans la 3D »), sinon le gabarit de la conception. Raison lue dans le gabarit, sinon dans
 * la règle de hauteur. null si rien n'est écarté.
 */
export function phraseGabaritRetenu(programme: unknown, regles: readonly Pick<RegleLue, 'cle' | 'valeur'>[] = [], niveauxVolume: number | null = null): string | null {
  const g = estObj(programme) && typeof programme.gabarit === 'string' ? programme.gabarit : '';
  const niveaux = (t: string) => [...t.matchAll(/\bR\s*\+\s*(\d{1,2})\b/gi)].map((m) => Number(m[1]));
  const cites = niveaux(g);
  const conception = cites[0] ?? null;
  const retenu = fini(niveauxVolume) && niveauxVolume >= 1 ? Math.round(niveauxVolume) - 1 : conception;
  if (retenu === null) return null;
  const demandeTexte = estObj(programme) && typeof programme.gabarit_demande === 'string' ? programme.gabarit_demande : '';
  const plusHauts = [...cites.slice(1), ...niveaux(demandeTexte)].filter((n) => conception === null || n > conception);
  const demande = plusHauts.length ? Math.max(...plusHauts) : conception;
  if (demande === null || demande <= retenu) return null;
  const h = /[Hh]auteur\s*(?:max(?:imale)?\s*)?(?:de\s*)?[≤<=]?\s*(\d+(?:[.,]\d+)?)\s*m\b(?:\s*(?:en\s+)?(?:zone\s+|secteur\s+)?([A-Z][A-Za-z0-9]{0,5})\b)?/.exec(g);
  const regleH = regles.find((r) => r.cle === 'hauteur_max_m' && typeof r.valeur === 'number');
  const raison = h ? `hauteur max ${h[1].replace('.', ',')} m${h[2] ? ` en ${h[2]}` : ''}`
    : regleH ? `hauteur max ${String(regleH.valeur).replace('.', ',')} m (règle du PLU)` : 'les règles du PLU retenues';
  const lib = (n: number) => (n === 0 ? 'RDC' : `R+${n}`);
  const dans3D = conception !== null && retenu < conception ? ' dans la 3D' : '';
  return `${lib(demande)} demandé, ${lib(retenu)} retenu${dans3D} car ${raison} — modifiable`;
}

export async function preparerVolume(c: ConceptionLue, choix: ChoixForme = {}): Promise<IssuePreparation> {
  const parcelle = lireParcelle(c.parcelle, c.idu);
  if (!parcelle) return { ok: false, raison: 'Le contour cadastral de la parcelle manque dans la conception : relancez l’étape « parcelle » de la mission de conception (recuperer_parcelle).' };
  const regles = lireRegles(c.regles_plu);
  const pv = programmeVolume(c.programme);
  const gabarit = niveauxDuGabarit(estObj(c.programme) ? c.programme.gabarit : null);
  // Lot C7b : règle d'emprise PAR BANDE → côté voie cherché sur le cadastre (parcelles voisines de la conception),
  // bandes mesurées à la profondeur lue dans la règle. Non mesurées : emprise prudente du lot C6, raison dite.
  const bandes: BandesConception = bandesDeLaConception(c.parcelle, regles);
  const noteBandes = noteBandesNonMesurees(bandes);
  // Lot C7c — cohérence de bout en bout : le plafond « bande principale » (45 % à Montreuil) n'est utilisé QUE
  // si les bâtiments sont réellement dans la bande principale. Le moteur reçoit la bande (côté voie, profondeur,
  // plafond en m²) ; s'il répond « non appliquée », ou si la forme choisie sort de la bande, tout est recalculé
  // avec le plafond prudent du lot C6 (taux le plus contraignant sur toute la parcelle) et la raison est notée.
  // Lot C10 : la bande porte aussi l'implantation établie par les règles LUES (recul à la voie de 0 m = alignement,
  // seulement s'il est écrit, confirmé et cité ; sinon le moteur garde son recul prudent côté voie et le dit).
  // Lot C11 : recul sur voie « non réglementé » confirmé et cité → alignement retenu ; « sur limite séparative ou
  // en retrait » confirmé et cité → implantation en limite appliquée aux limites latérales (implantationDesRegles).
  // Hors bande (calcul prudent) : rien de tout cela ne s'applique.
  const bandeMoteur = bandes.mesure ? bandePourMoteur(bandes) : null;
  const demande = bandeMoteur ? { ...bandeMoteur, implantation: implantationDesRegles(regles) } : null;
  /** Calcul prudent : règles sans bandes mesurées, implantation habituelle, raison notée. */
  const prudent = (raison: string | null) => {
    const rv = reglesVolume(regles, gabarit, null);
    if (noteBandes) rv.nonAppliquees.push(noteBandes);
    if (raison) rv.nonAppliquees.push(raison);
    const v = calculerVolumeProgramme(parcelle.geometrie, pv, rv);
    // La bande a été demandée et écartée : le volume le porte (statut et raison), pour les contrôles et la suite.
    const etat: BandeVolume | null = raison ? { statut: 'non-appliquee', raison, profondeurM: bandes.profondeurM, longueurFacadeM: null, angleVoieDeg: null, distanceMaxVoieM: null, empriseMaxM2: demande?.empriseMaxM2 ?? null } : null;
    return etat ? { ...v, bande: etat } : v;
  };
  const sansRepli = (texte: string) => texte.replace(/^Bande principale non appliquée : /u, '').replace(/\s*(?:Volume placé|Bâtiments placés) sans tenir compte de la bande\.$/u, '');
  const mesuree = bandes.mesure ? `Bande principale mesurée (${bandes.mesure.bandePrincipaleM2} m² à moins de ${String(bandes.mesure.profondeurM).replace('.', ',')} m de la voie) mais non retenue pour ce volume` : '';
  const plafondPrudent = 'plafond d’emprise prudent appliqué à toute la parcelle';
  let moteur: VolumePropose;
  let dansBande = false;
  if (bandes.mesure && demande) {
    const rv = reglesVolume(regles, gabarit, bandes.mesure, { implantationDansBande: true });
    const v = calculerVolumeProgramme(parcelle.geometrie, pv, rv, demande);
    if (v.bande?.statut === 'appliquee' && verifierBandeVolume(v).prouvee) { moteur = v; dansBande = true; }
    else moteur = prudent(`${mesuree} — ${sansRepli(v.bande?.statut === 'non-appliquee' && v.bande.raison ? v.bande.raison : 'implantation dans la bande non prouvée.')} ${plafondPrudent[0].toUpperCase()}${plafondPrudent.slice(1)}.`);
  } else if (bandes.mesure) {
    moteur = prudent(`${mesuree} — maximum d’emprise de la bande principale non calculable : ${plafondPrudent}.`);
  } else moteur = prudent(null);
  if (!moteur.emprise || moteur.niveaux < 1) {
    return { ok: false, raison: `Aucun volume ne tient sur la parcelle avec les règles connues : ${moteur.alertes[0] ?? moteur.mentionPlu ?? moteur.statut}.` };
  }
  // Lot formes-batiment : forme choisie dans la fiche (saisie relue et RÉÉVALUÉE ici) ou demandée (placée par le moteur).
  let pf: PreparationFiche = { idu: c.idu, commune: c.commune, volume: moteur, regles, programme: pv, gabaritNiveaux: gabarit };
  let f = appliquerChoixForme(pf, choix);
  // Lot C7c : une forme choisie remplace les bâtiments du moteur. Si elle n'est pas PROUVÉE dans la bande
  // principale (ou si elle échoue sur le volume en bande), on repart du calcul prudent : jamais de plafond
  // « bande principale » avec des bâtiments hors bande.
  if (dansBande && (!f.ok || f.volume !== moteur)) {
    const preuve = f.ok ? verifierBandeVolume(f.volume) : null;
    if (f.ok && preuve?.prouvee) {
      f = { ...f, volume: { ...f.volume, bande: f.volume.bande ? { ...f.volume.bande, distanceMaxVoieM: preuve.distanceMaxVoieM } : f.volume.bande } };
    } else {
      // Lot C10 : la forme est maintenant cherchée DANS la bande (formesBatiment.placerForme) ; si elle n'y tient pas, la raison du placement est reprise.
      const pourquoi = preuve?.raison ?? (!f.ok && f.raison ? f.raison.replace(/[.\s]+$/u, '') : null);
      moteur = prudent(`${mesuree} — forme choisie non contenue dans la bande principale${pourquoi ? ` (${pourquoi})` : ''} : ${plafondPrudent}.`);
      dansBande = false;
      if (!moteur.emprise || moteur.niveaux < 1) {
        return { ok: false, raison: `Aucun volume ne tient sur la parcelle avec les règles connues : ${moteur.alertes[0] ?? moteur.mentionPlu ?? moteur.statut}.` };
      }
      pf = { ...pf, volume: moteur };
      f = appliquerChoixForme(pf, choix);
    }
  }
  if (!f.ok) return { ok: false, raison: f.raison };
  let volume = f.volume;
  // Lot P9 : un seul bâtiment, hors bande, forme non saisie à la main → posé parallèle à la voie, façade au recul
  // (règle lue/estimée, sinon 4 m SUPPOSÉS), dans la parcelle. Façade sur voie absente : volume inchangé.
  if (!choix.saisie && volume.bande?.statut !== 'appliquee' && !volumeParBatiments(volume)) {
    const fv = facadesVoieDeLaParcelle(c.parcelle);
    if (fv.facades.length) volume = poserVolumeSurVoie(volume, parcelle.geometrie, fv.facades, reglesVolume(regles, gabarit, null)).volume;
  }
  const controles = controlerVolume(volume, regles, volume.logementsEstimes ?? pv.logements);
  const entree: EntreePreparation = { parcelle, commune: c.commune, regles, programme: c.programme ?? null, programme_volume: pv, gabarit_niveaux: gabarit,
    ...(bandes.mesure ? { bandes: bandes.mesure } : {}) };
  // Sans choix de forme, empreinte inchangée (mêmes lignes qu'avant ce lot) ; avec, la forme saisie y entre.
  const empreinte = await sha256Hex(jsonCanonique({ version: VERSION_CALCUL, conception_id: c.id, entree, ...(f.cle ? { forme: f.cle } : {}) }));
  const resume: ResumePreparation = { ...resumerVolume(volume, controles, pv), forme: f.resume };
  if (f.noteNiveaux) resume.alertes = [f.noteNiveaux, ...resume.alertes].slice(0, 8);
  // VIS-15 : le volume suit le gabarit RETENU par la conception (niveauxDuGabarit lit le premier R+N) ; l'écart avec la
  // demande est DIT (carte du Dossier 3D, résultat d'outil), jamais laissé en silence.
  const ecart = phraseGabaritRetenu(c.programme, regles, volume.niveaux);
  if (ecart) { resume.gabarit_retenu = ecart; resume.alertes = [ecart, ...resume.alertes.filter((a) => a !== ecart)].slice(0, 8); }
  const a = assietteDeLaParcelle(c.parcelle);
  if (a && a.idus.length > 1) resume.assiette = libelleAssiette(a);
  // SUITE-1 : assiette multi-zones → l'hypothèse de zonage retenue est dite sur la carte du Dossier 3D.
  const hz = a && typeof a.zonage?.hypothese === 'string' ? a.zonage.hypothese : null;
  if (hz) resume.alertes = [hz, ...resume.alertes.filter((x) => x !== hz)].slice(0, 8);
  return { ok: true, entree, volume, resume, empreinte };
}

/** Lot formes-batiment : applique le choix de forme au volume du moteur (code PUR de la fiche, aucune seconde implémentation). */
export function appliquerChoixForme(pf: PreparationFiche, choix: ChoixForme):
  { ok: true; volume: VolumePropose; resume: ResumeForme; cle: unknown; /** VIS-22 */ noteNiveaux?: string | null } | { ok: false; raison: string } {
  const comparees = comparerFormes(pf);
  const comparaison = comparees.map((x) => ({ forme: x.forme, libelle: x.libelle, dans_les_regles: x.dansLesRegles, logements: x.logements, niveaux: x.niveaux,
    sdp_m2: x.sdpM2, emprise_m2: x.empriseM2, facade_m: x.facadeM, raison: x.raison }));
  const base = saisieDepuisVolume(pf.volume);
  const libelle = (f: string) => FORMES.find((x) => x.valeur === f)?.libelle ?? (f === 'moteur' ? 'forme du moteur' : f);
  let saisie: SaisieDimensions | null = null;
  let origine: ResumeForme['origine'] = 'moteur';
  if (choix.saisie) { saisie = choix.saisie; origine = 'fiche'; }
  else if (choix.forme) {
    const voulue = choix.forme === 'auto' ? comparees.find((x) => x.ev)?.forme ?? null : choix.forme;
    if (!voulue) return { ok: false, raison: 'Aucune forme calculable sur cette parcelle.' };
    const r = appliquerFormeDetail(pf, base, voulue);
    if (r.raison) return { ok: false, raison: `${libelle(voulue)} : ${r.raison}` };
    saisie = r.saisie; origine = choix.forme === 'auto' ? 'suggestion' : 'demande';
  }
  // VIS-22 : niveaux demandés par la description du bâtiment. Le moteur garde la main : jamais AU-DESSUS de ce qu'il a
  // calculé (règles du terrain, gabarit du projet) ; une demande plus haute est ramenée à son maximum et DITE.
  let noteNiveaux: string | null = null;
  const demandes = !choix.saisie && typeof choix.niveaux === 'number' && Number.isFinite(choix.niveaux) && choix.niveaux >= 1 ? Math.round(choix.niveaux) : null;
  if (demandes !== null) {
    let s: SaisieDimensions = saisie ?? base;
    const plafond = Math.max(...s.corps.map((c) => c.niveaux));
    if (demandes > plafond) noteNiveaux = `Hauteur demandée (${libelleNiveauxBatiment(demandes)}) ramenée à ${libelleNiveauxBatiment(plafond)} : c’est le maximum retenu sur ce terrain (règles et gabarit du projet).`;
    const avant = JSON.stringify(s);
    s.corps.forEach((c, i) => {
      if (c.ailes) c.ailes.forEach((a, k) => { if (a.niveaux > demandes) s = modifierAile(s, i, k, 'niveaux', demandes); });
      else if (c.niveaux > demandes) s = modifierCorps(s, i, 'niveaux', demandes);
    });
    if (JSON.stringify(s) !== avant) saisie = s;
  }
  // VIS-26 lot D : bâtiment DESSINÉ — l'emprise suit le plan de son volume principal (grand côté, épaisseur), PLAFONNÉE par
  // le bâtiment que le moteur a placé (même centre, même orientation : elle reste dans la parcelle et sous l'emprise permise).
  // Un seul bâtiment rectangulaire seulement ; sinon la forme du moteur est gardée (écart dit par ecartsModeleVolume).
  const dessin = !choix.saisie && choix.dessin && Number.isFinite(choix.dessin.largeurM) && Number.isFinite(choix.dessin.profondeurM) ? choix.dessin : null;
  if (dessin) {
    let s: SaisieDimensions = saisie ?? base;
    const c0 = s.corps.length === 1 && !s.corps[0].ailes ? s.corps[0] : null;
    if (c0) {
      const bas = (x: number) => Math.floor(x * 2 + 1e-9) / 2;
      const avant = JSON.stringify(s);
      s = modifierCorps(s, 0, 'longueurM', Math.min(Math.max(dessin.largeurM, dessin.profondeurM), bas(c0.longueurM)));
      s = modifierCorps(s, 0, 'largeurM', Math.min(Math.min(dessin.largeurM, dessin.profondeurM), bas(c0.largeurM)));
      if (JSON.stringify(s) !== avant) { saisie = s; if (origine === 'moteur') origine = 'demande'; }
    }
  }
  if (!saisie) return { ok: true, volume: pf.volume, resume: { retenue: libelle(base.forme), origine, comparaison }, cle: null, noteNiveaux };
  const ev = evaluerSaisie(pf, saisie);
  const bloquante = ev.alertes.find((a) => /déborde|chevauchent/.test(a));
  if (bloquante) return { ok: false, raison: `La forme choisie ne tient pas dans la parcelle : ${bloquante}` };
  // VIS-22 : la clé d'empreinte porte aussi les niveaux demandés (forme du moteur sans bloc : maisons, résidence).
  const cle = ev.modifie ? (blocForme(saisie) ?? (demandes !== null || dessin ? { niveaux_demandes: demandes, ...(dessin ? { dessin } : {}) } : null)) : null;
  return { ok: true, volume: ev.volume, resume: { retenue: libelle(saisie.forme), origine, comparaison }, cle, noteNiveaux };
}

/**
 * Lot formes-batiment : bloc ```mimmoza-forme``` d'un message utilisateur (fiche « Espace 3D ») → saisie
 * validée. null : pas de bloc. Présent mais refusé : `ok: false` (dit à l'utilisateur, jamais deviné).
 */
export function formeDuMessage(texte: unknown): Validation<SaisieDimensions> | null {
  if (typeof texte !== 'string') return null;
  const m = new RegExp('```' + FORME_BLOC_LANGUE + '[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?```').exec(texte);
  if (!m) return null;
  let brut: unknown;
  try { brut = JSON.parse(m[1]); } catch { return { ok: false, erreur: 'Bloc de forme illisible (JSON invalide).' }; }
  const r = saisieDepuisBloc(brut);
  return r.ok ? { ok: true, valeur: r.saisie } : { ok: false, erreur: r.erreur };
}

/** Lot formes-batiment : consigne ajoutée au système quand le message porte un bloc de forme (index.ts). */
export function consigneFormeCarte(c: Validation<SaisieDimensions> | null): string {
  if (!c) return '';
  if (!c.ok) return `FORME DU BÂTIMENT : le dernier message contient un bloc de forme REFUSÉ par le serveur (${c.erreur}). Dis-le simplement ; ne devine aucune dimension.`;
  return 'FORME DU BÂTIMENT CHOISIE dans la fiche du projet (dernier message de l’utilisateur) : appelle MAINTENANT studio_preparer_3d ' +
    '(sans `forme` : le serveur lit lui-même la forme et les dimensions dans le message et les recalcule avec le moteur). ' +
    'Reprends ensuite les chiffres et les vérifications renvoyés tels quels ; ne recalcule rien de tête ; jamais « conforme ».';
}

// =============================================================
// 4. Rendus : options, devis, jeton, fiche
// =============================================================

export type Validation<T> = { ok: true; valeur: T } | { ok: false; erreur: string };
const AMBIANCES = ['jour', 'fin_de_journee', 'nuit'];
/** VIS-04 : vues DISPONIBLES du catalogue commun (avant le lot : 3/4 gauche, 3/4 droite, face). */
const VUES: readonly string[] = VUES_DISPONIBLES;

/**
 * Mêmes règles que _studio_job_options_valides (SQL) et travauxLogique.validerOptions (front). Absentes : défauts.
 * LOT P2 : une image accepte aussi `fond`, `photo_rue`, `photo_client`, `calage_client` (fondImage.ts) ;
 * `proprietaire` (utilisateur du JWT) : la photo du client doit être dans SON dossier du seau.
 */
/**
 * VIS-85 (VIS-82) — option `soleil` : soleil RÉEL au lieu du projet. « auto » (le serveur de rendu choisit un jour de
 * mai en fin d'après-midi où la façade est au soleil) ou une date et une heure réelles « AAAA-MM-JJTHH:MM » (heure
 * légale). Mêmes règles que le worker (worker/src/options.ts `lireSoleil`) : la base ne vérifie que la forme
 * (`_studio_soleil_valide`), le 30 février est refusé ICI avec un message lisible. Absente : `{ ok, valeur: null }`.
 */
export function validerSoleil(v: unknown): Validation<string | null> {
  if (v === undefined) return { ok: true, valeur: null };
  if (v === 'auto') return { ok: true, valeur: 'auto' };
  const forme = 'Soleil réel : indiquez « auto » ou une date et une heure au format AAAA-MM-JJTHH:MM (exemple : 2026-06-21T17:30).';
  if (typeof v !== 'string') return { ok: false, erreur: forme };
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return { ok: false, erreur: forme };
  const [a, mo, j, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (mo < 1 || mo > 12 || j < 1 || d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return { ok: false, erreur: `Soleil réel : le ${m[3]}/${m[2]}/${m[1]} n’existe pas au calendrier. Demandez une autre date.` };
  if (a < 1950 || a > 2100) return { ok: false, erreur: 'Soleil réel : année entre 1950 et 2100 attendue.' };
  if (h > 23 || mi > 59) return { ok: false, erreur: 'Soleil réel : heure entre 00:00 et 23:59 attendue.' };
  return { ok: true, valeur: v };
}

/** VIS-85 — « 2026-06-21T17:30 » → « 21/06/2026 à 17 h 30 » ; « auto » → date choisie par le serveur de rendu. */
export function soleilLisible(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
  return m ? `soleil réel du ${m[3]}/${m[2]}/${m[1]} à ${String(Number(m[4]))} h ${m[5]}` : 'soleil réel (jour de mai en fin d’après-midi, façade au soleil)';
}

/** VIS-85 — facteur de durée de la qualité « plaquette » (path tracing renforcé), comme le worker (image.ts). */
export const FACTEUR_DUREE_PLAQUETTE = 2.4;

export function validerOptionsRendu(type: unknown, brut: unknown, proprietaire: string | null = null): Validation<Obj> {
  if (type !== 'film' && type !== 'visite360' && type !== 'image') return { ok: false, erreur: 'Type de rendu inconnu (film, visite360 ou image).' };
  if (brut !== undefined && brut !== null && !estObj(brut)) return { ok: false, erreur: 'Options illisibles.' };
  const o = (brut ?? {}) as Obj;
  // VIS-17 : `qualite` (image) — « apercu » = rendu rapide de l'étape Aperçu du parcours ; absente ou « finale » : comme avant.
  // VIS-18b : `qualite` aussi pour le film et la visite (aperçu = essai court / panoramas 3K ; migration 20261120080000).
  // VIS-85 (VIS-82, SQL 20261128200000 appliquée) : `soleil` (film, image) et `rendu` (image : « path_tracing » = qualité plaquette).
  const permises = type === 'film' ? ['duree_s', 'ambiance', 'format', 'interieurs', 'musique', 'qualite', 'soleil'] : type === 'visite360' ? ['ambiance', 'interieurs', 'resolution', 'qualite', 'nuit'] : ['vues', 'ambiance', 'livraison', 'qualite', 'rendu', 'soleil', ...CLES_FOND];
  const inconnue = Object.keys(o).find((k) => !permises.includes(k));
  if (inconnue) return { ok: false, erreur: `Option inconnue : ${inconnue}.` };
  if (type === 'image') {
    const vues = o.vues ?? ['trois_quarts_gauche'];
    const maxVues = Math.min(MAX_VUES_PAR_IMAGE, VUES.length);
    if (!Array.isArray(vues) || vues.length < 1 || vues.length > maxVues || new Set(vues).size !== vues.length || vues.some((v) => !VUES.includes(v as string))) {
      return { ok: false, erreur: `Choisissez de 1 à ${String(maxVues)} vues : ${phraseVuesDisponibles(VUES_DISPONIBLES)}.` };
    }
    // VIS-14 (I2) : l'ambiance n'est transmise QUE si elle a été choisie ; absente, le worker applique celle du brief
    // projet (charge.renduMimmoza), sinon « jour ». (Avant : « jour » forcé ⇒ l'ambiance du brief n'était jamais appliquée.)
    const ambiance = o.ambiance;
    // VIS-03/VIS-04 : + crépuscule (preset du worker) ; la nuit reste refusée pour une image.
    if (ambiance !== undefined && ambiance !== 'jour' && ambiance !== 'fin_de_journee' && ambiance !== 'crepuscule') return { ok: false, erreur: 'Choisissez une lumière : journée, fin de journée ou crépuscule.' };
    const fond = validerFond(o, proprietaire);
    if (!fond.ok) return fond;
    // VIS-17 : aperçu rapide (1200 px, sans livraison commerciale) ; « finale » n'est pas recopiée (sortie identique à avant).
    if (o.qualite !== undefined && o.qualite !== 'finale' && o.qualite !== 'apercu') return { ok: false, erreur: 'Choisissez une définition : finale ou aperçu rapide.' };
    const apercu = o.qualite === 'apercu';
    // VIS-10 : livraison commerciale (formats, mention, ZIP) — recopiée telle que validée ; absente : défaut du worker.
    // VIS-14 (M2) : `livraison: null` (la clé elle-même) est REFUSÉE, comme par la base (le worker l'ignorerait, mais
    // la base la refuse avant lui) — omettre la clé ; « pas de livraison » = `{ active: false }`.
    let livraison: Obj | null = null;
    if (o.livraison !== undefined) {
      const l = validerOptionLivraison(o.livraison);
      if ('erreur' in l) return { ok: false, erreur: l.erreur };
      livraison = l.valeur as Obj;
    }
    // VIS-14 (I2) : image dans une PHOTO (rue ou client) — « jour » gardé par défaut comme avant (la lumière d'un
    // photomontage suit la photo, jamais l'ambiance d'un brief).
    const fondPhoto = (fond.valeur as Obj).fond === 'photo_rue' || (fond.valeur as Obj).fond === 'photo_client';
    const ambianceFinale = ambiance ?? (fondPhoto ? 'jour' : undefined);
    // VIS-85 (VIS-82) : qualité « plaquette » (path tracing renforcé, plus longue) et soleil réel — image d'étude seulement.
    if (o.rendu !== undefined && o.rendu !== 'path_tracing') return { ok: false, erreur: 'Rendu : seule la qualité « plaquette » (rendu: "path_tracing") est proposée en plus du rendu habituel ; sans elle, omettez `rendu`.' };
    const soleil = validerSoleil(o.soleil);
    if (!soleil.ok) return { ok: false, erreur: soleil.erreur };
    if (fondPhoto && (o.rendu !== undefined || soleil.valeur !== null)) return { ok: false, erreur: 'La qualité « plaquette » et le soleil réel ne valent que pour l’image d’étude : la lumière d’une image insérée dans une photo est celle de la photo.' };
    if (apercu && o.rendu !== undefined) return { ok: false, erreur: 'La qualité « plaquette » vaut pour le rendu final : pour un aperçu rapide, omettez `rendu`.' };
    return { ok: true, valeur: { vues: VUES.filter((v) => (vues as unknown[]).includes(v)), ...(ambianceFinale !== undefined ? { ambiance: ambianceFinale } : {}), ...fond.valeur, ...(livraison && !apercu ? { livraison } : {}), ...(apercu ? { qualite: 'apercu' } : {}), ...(o.rendu === 'path_tracing' ? { rendu: 'path_tracing' } : {}), ...(soleil.valeur !== null ? { soleil: soleil.valeur } : {}) } };
  }
  // VIS-18b : aperçu du film / de la visite ; « finale » (ou absente) n'est pas recopiée : sortie IDENTIQUE à avant.
  if (o.qualite !== undefined && o.qualite !== null && o.qualite !== 'finale' && o.qualite !== 'apercu') return { ok: false, erreur: 'Choisissez une définition : finale ou aperçu.' };
  const apercuFV = o.qualite === 'apercu' ? { qualite: 'apercu' } : {};
  const ambiance = o.ambiance ?? 'jour';
  if (!AMBIANCES.includes(ambiance as string)) return { ok: false, erreur: 'Choisissez une ambiance : journée, fin de journée ou nuit.' };
  const interieurs = o.interieurs ?? true;
  if (typeof interieurs !== 'boolean') return { ok: false, erreur: 'Indiquez si les intérieurs sont inclus.' };
  if (type === 'film') {
    const duree = o.duree_s ?? 60;
    if (duree !== 30 && duree !== 60 && duree !== 90) return { ok: false, erreur: 'La durée du film doit être de 30, 60 ou 90 secondes.' };
    const format = o.format ?? '16:9';
    if (format !== '16:9' && format !== '9:16') return { ok: false, erreur: 'Le format doit être paysage (16:9) ou vertical (9:16).' };
    const musique = o.musique ?? true;
    if (typeof musique !== 'boolean') return { ok: false, erreur: 'Indiquez si le film a une musique.' };
    // VIS-85 (VIS-82) : soleil réel du film (hauteur du soleil au lieu du projet, à la date et à l'heure données).
    const soleil = validerSoleil(o.soleil);
    if (!soleil.ok) return { ok: false, erreur: soleil.erreur };
    if (soleil.valeur !== null && ambiance === 'nuit') return { ok: false, erreur: 'Le soleil réel ne vaut pas pour un film de nuit : choisissez la journée ou la fin de journée, ou retirez `soleil`.' };
    return { ok: true, valeur: { duree_s: duree, ambiance, format, interieurs, musique, ...apercuFV, ...(soleil.valeur !== null ? { soleil: soleil.valeur } : {}) } };
  }
  const resolution = o.resolution ?? '6k';
  if (resolution !== '6k' && resolution !== '8k') return { ok: false, erreur: 'La qualité doit être 6K ou 8K.' };
  // VIS-77 : variante nuit aux mêmes points de vue (bascule jour / nuit dans la visite).
  const nuit = o.nuit ?? false;
  if (typeof nuit !== 'boolean') return { ok: false, erreur: 'Indiquez si la visite doit aussi être rendue de nuit.' };
  return { ok: true, valeur: { ambiance, interieurs, resolution, ...(nuit ? { nuit: true } : {}), ...apercuFV } };
}

// LOT P2 : « Image du projet » — le résultat peut être une image d'étude ou une image insérée dans une photo de rue.
const LIBELLE_TYPE: Record<TypeRendu, string> = { film: 'Film', visite360: 'Visite 360°', image: 'Image du projet' };

/** Durée annoncée : formule du front pour l'image (travauxLogique.dureeEstimeeImage) ; délais MAXIMAUX du worker sinon. */
export function dureeAnnoncee(type: TypeRendu, options: Obj, extension = false): string {
  if (type === 'image') {
    // LOT G8 — image dans une photo : durée de la voie express (estimée, chiffres mesurés), pas la formule de l'image d'étude.
    if (estFondPhoto(options.fond)) return dureeAnnonceeImagePhoto({ extension, nombreVues: Array.isArray(options.vues) ? options.vues.length : 1 });
    const n = Array.isArray(options.vues) ? Math.max(1, Math.min(MAX_VUES_PAR_IMAGE, options.vues.length)) : 1;
    const h = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`);
    // VIS-17 : aperçu rapide — même formule que le front (travauxLogique.dureeEstimeeImage, qualité « apercu »).
    if (options.qualite === 'apercu') return `environ ${h(10 + 5 * n)} à ${h(10 + 10 * n)} une fois le rendu démarré (aperçu rapide en 1200 px, pour valider le cadrage et l’habillage avant le rendu final)`;
    // VIS-14 (I1 a) : vues décentrées rendues plus grandes (image livrée ≥ 2880 px) — même table que le front
    // (travauxLogique.facteurDureeVue) : aérienne × 1,6–2,3 ; vues de rue piéton × 1–1,6 ; autres × 1.
    const vues = Array.isArray(options.vues) ? (options.vues as unknown[]).slice(0, n).map(String) : [];
    const RUE = ['trois_quarts_gauche', 'trois_quarts_droite', 'face', 'angle_rue', 'entree', 'coeur_ilot'];
    const f = (v: string): [number, number] => (v === 'aerienne' ? [1.6, 2.3] : RUE.includes(v) ? [1, 1.6] : [1, 1]);
    // VIS-85 (VIS-82) : qualité « plaquette » — path tracing renforcé, ≈ 2,4 fois plus long par vue (estimation du worker).
    if (options.rendu === 'path_tracing') {
      const k = FACTEUR_DUREE_PLAQUETTE;
      const minP = vues.length ? Math.round(17 + vues.reduce((s, v) => s + 20 * k * f(v)[0], 0)) : Math.round(17 + 20 * k * n);
      const maxP = vues.length ? Math.round(17 + vues.reduce((s, v) => s + 60 * k * f(v)[1], 0)) : Math.round(17 + 60 * k * n);
      return `environ ${h(minP)} à ${h(maxP)} une fois le rendu démarré (qualité plaquette : environ 2,4 fois plus long que le rendu habituel — préparation, aperçu de contrôle, puis 50 min à 2 h 30 par vue, jusqu’au double pour une vue décentrée ou aérienne)`;
    }
    const min = vues.length ? Math.round(17 + vues.reduce((s, v) => s + 20 * f(v)[0], 0)) : 17 + 20 * n;
    const max = vues.length ? Math.round(17 + vues.reduce((s, v) => s + 60 * f(v)[1], 0)) : 17 + 60 * n;
    return `environ ${h(min)} à ${h(max)} une fois le rendu démarré (préparation, aperçu de contrôle, puis 20 à 60 min par vue, jusqu’au double pour une vue décentrée ou aérienne rendue plus grande)`;
  }
  // VIS-18b : aperçu du film (essai court du worker, délai d'essai 1 h 30) / de la visite (panoramas 3K, rendu rapide).
  if (options.qualite === 'apercu') {
    return type === 'film'
      ? 'environ 30 min à 1 h 30 une fois le rendu démarré (préparation de la maquette, puis film court de contrôle en basse définition : 1,5 s par plan, sans musique)'
      : 'environ 30 min à 2 h une fois le rendu démarré (préparation de la maquette, puis panoramas en basse définition 3K)';
  }
  return type === 'film'
    ? 'plusieurs heures possibles une fois le rendu démarré (aucune estimation fiable ; arrêt automatique au-delà de 12 h de rendu, 18 h au total)'
    : 'plusieurs heures possibles une fois le rendu démarré (aucune estimation fiable ; arrêt automatique au-delà de 6 h de rendu, 18 h au total)';
}

export function resumeOptions(type: TypeRendu, o: Obj): string {
  const amb: Record<string, string> = { jour: 'en journée', fin_de_journee: 'fin de journée', nuit: 'de nuit', crepuscule: 'au crépuscule' };
  if (type === 'image') {
    const fond = fondDe(o);
    // VIS-14 (I2) : sans ambiance choisie, celle du brief projet (worker), sinon la journée.
    return `${(o.vues as string[]).map((v) => (estVueCatalogue(v) ? libelleCourtVue(v) : v)).join(', ')} · ${o.ambiance !== undefined ? amb[String(o.ambiance)] : 'lumière du brief projet (sinon en journée)'}` +
      (fond !== 'etude' ? ` · fond : ${LIBELLES_FOND[fond].toLowerCase()}` : '') + (o.calage_client ? ' · placement ajusté' : '') + (o.qualite === 'apercu' ? ' · aperçu rapide' : '') +
      (o.rendu === 'path_tracing' ? ' · qualité plaquette (plus longue)' : '') + (typeof o.soleil === 'string' ? ` · ${soleilLisible(o.soleil)}` : '');
  }
  // VIS-18b : « · aperçu » en fin de résumé (film / visite) ; finale : résumé inchangé.
  const ap = o.qualite === 'apercu';
  if (type === 'film') return [`${String(o.duree_s)} s`, amb[String(o.ambiance)], o.format === '9:16' ? 'vertical' : 'paysage', o.interieurs ? 'intérieurs' : null, o.musique ? 'musique' : null, ap ? 'aperçu (film court basse définition, sans musique)' : null, typeof o.soleil === 'string' ? `${soleilLisible(o.soleil)} (hauteur du soleil)` : null].filter(Boolean).join(' · ');
  return [amb[String(o.ambiance)], ap ? 'aperçu 3K' : String(o.resolution).toUpperCase(), o.interieurs ? 'intérieurs' : null].filter(Boolean).join(' · ');
}

// ── Brief d'habillage (E1-brief) ───────────────────────────────────────────
// Avant le PREMIER devis d'un rendu de 3D préparée, Mimmo pose UNE question groupée (style, façade,
// balcons, attique, rez-de-chaussée, ambiance). Le brief validé entre dans le jeton de devis et dans
// la commande de création transmise au Studio (`commandeArchitecture`), seule entrée que le Studio
// interprète quand une commande existe (preparationMimmoza.ts : le `brief` texte y est informatif).
// Chaque valeur ci-dessous a été vérifiée sur le lecteur du Studio (parseArchitectureRequest, nl.ts) :
// une valeur sans effet est DITE sans effet, jamais promise.

export const BRIEF_STYLES = ['contemporain', 'haussmannien', 'art_deco'] as const;
export const BRIEF_FACADES = ['enduit_clair', 'enduit_blanc', 'brique', 'pierre', 'beton', 'bardage_bois', 'verre'] as const;
export const BRIEF_OUVERTURES = ['fenetres_verticales', 'baies_vitrees', 'fenetres_horizontales'] as const;
export const BRIEF_BALCONS = ['balcons', 'balcons_filants', 'loggias', 'aucun'] as const;
export const BRIEF_RDC = ['logements', 'commerces', 'hall'] as const;
export const BRIEF_AMBIANCES = ['jour', 'fin_de_journee', 'nuit'] as const;
// Lot brief-unifié (06/11/2026) — détails du brief, tous vérifiés sur le Studio (CHOIX.md du lot) :
//   - toiture : clause de création lue par `roofOf` / `lireMatieresDeCreation` (nl.ts) → flat-green +
//     toiture-vegetalisee, gable 35° + tuile-rouge / ardoise / zinc ; décor Unreal R1 (image_photo.toiture_decor) ;
//   - teinte : matériau distinct du Studio (LEGACY_TO_ARCHVIZ) — brique claire, béton blanc, bois brûlé (noirci) ;
//   - garde-corps, menuiseries, soubassement : posés par le worker APRÈS la création (`habillage_batiments.details`,
//     worker/src/batimentsScene.ts::habillerDetails), le lecteur de phrases du Studio ne sachant pas les lire.
// Non proposés (montrés « bientôt » par le front) : volets / brise-soleil (non dessinés par le Studio),
// entrée porche / renfoncée / auvent (scène refusée, mesuré le 06/11), enduit ocre (absent du catalogue).
export const BRIEF_TOITURES = ['terrasse', 'vegetalisee', 'deux_pans_tuiles', 'deux_pans_ardoise', 'deux_pans_zinc'] as const;
export const BRIEF_TEINTES = ['naturelle', 'claire', 'foncee'] as const;
export const BRIEF_GARDE_CORPS = ['metal', 'verre', 'plein'] as const;
export const BRIEF_MENUISERIES = ['gris', 'anthracite', 'blanc', 'bronze'] as const;
export const BRIEF_SOUBASSEMENTS = ['aucun', 'pierre', 'beton', 'brique'] as const;
/** Teintes réellement distinctes dans le Studio, par matière (une seule = pas de choix). */
export const TEINTES_PAR_FACADE: Record<typeof BRIEF_FACADES[number], readonly typeof BRIEF_TEINTES[number][]> = {
  enduit_clair: ['naturelle'], enduit_blanc: ['naturelle'], brique: ['naturelle', 'claire'], pierre: ['naturelle'],
  beton: ['naturelle', 'claire'], bardage_bois: ['naturelle', 'foncee'], verre: ['naturelle'],
};
/** Toits à deux pans (35°, au-dessus du dernier niveau) : pas d'attique avec eux. */
export const toitEnPente = (t: string): boolean => t.startsWith('deux_pans_');
const CHAMPS_BRIEF = ['style', 'facade', 'ouvertures', 'balcons', 'attique', 'rdc', 'ambiance', 'toiture', 'teinte', 'garde_corps', 'menuiseries', 'soubassement'] as const;
type ChampBrief = typeof CHAMPS_BRIEF[number];
/**
 * Longueur maximale des précisions libres. VIS-04 : le Studio les INTERPRÈTE (couleurs, matières, menuiseries,
 * garde-corps, ambiance, saison — src/core/brief/depuisProjetMimmoza.ts) et rend le reste « non appliqué ».
 */
export const BRIEF_PRECISIONS_MAX = 100;

export interface BriefRendu {
  style: typeof BRIEF_STYLES[number];
  facade: typeof BRIEF_FACADES[number];
  ouvertures: typeof BRIEF_OUVERTURES[number];
  balcons: typeof BRIEF_BALCONS[number];
  attique: boolean;
  rdc: typeof BRIEF_RDC[number];
  ambiance: typeof BRIEF_AMBIANCES[number];
  toiture: typeof BRIEF_TOITURES[number];
  teinte: typeof BRIEF_TEINTES[number];
  garde_corps: typeof BRIEF_GARDE_CORPS[number];
  menuiseries: typeof BRIEF_MENUISERIES[number];
  soubassement: typeof BRIEF_SOUBASSEMENTS[number];
  precisions: string | null;
  /** Champs pris par défaut (non précisés par l'utilisateur ou « à toi de choisir »), dans l'ordre de CHAMPS_BRIEF. */
  defauts: ChampBrief[];
  /**
   * VIS-32 — matières EXACTES du catalogue extérieur choisies à l'étape 4 (« Toutes les matières »), par partie : `refStudio`
   * de la liste blanche (matieresParPartie.ts). Absent : rien de plus que les valeurs fermées. Les valeurs fermées restent
   * le REPLI (machine de rendu d'avant VIS-32, référence non trouvée dans le Studio).
   */
  matieres?: MatieresBrief;
  /** VIS-32 — matières reçues mais ignorées (hors liste blanche, partie impossible ici) : DITES, jamais tues. Pas dans le jeton. */
  matieresIgnorees?: string[];
}

/** Valeurs par défaut : immeuble de logements collectifs en zone urbaine (aucune hypothèse PLU). */
export const BRIEF_DEFAUT: Omit<BriefRendu, 'precisions' | 'defauts'> = {
  style: 'contemporain', facade: 'enduit_clair', ouvertures: 'fenetres_verticales', balcons: 'balcons',
  attique: false, rdc: 'logements', ambiance: 'jour',
  toiture: 'terrasse', teinte: 'naturelle', garde_corps: 'metal', menuiseries: 'gris', soubassement: 'aucun',
};

const LIB_BRIEF = {
  style: { contemporain: 'contemporain', haussmannien: 'haussmannien', art_deco: 'Art déco' },
  facade: { enduit_clair: 'enduit clair (beige)', enduit_blanc: 'enduit blanc', brique: 'brique', pierre: 'pierre claire', beton: 'béton brut', bardage_bois: 'bardage bois', verre: 'verre (façade vitrée)' },
  ouvertures: { fenetres_verticales: 'fenêtres verticales', baies_vitrees: 'baies vitrées', fenetres_horizontales: 'fenêtres horizontales (bandeaux)' },
  balcons: { balcons: 'balcons', balcons_filants: 'balcons filants', loggias: 'loggias', aucun: 'aucun balcon' },
  rdc: { logements: 'logements', commerces: 'commerces', hall: 'hall d’entrée' },
  ambiance: { jour: 'lumière de journée', fin_de_journee: 'fin de journée', nuit: 'nuit' },
  toiture: { terrasse: 'toit-terrasse', vegetalisee: 'toiture végétalisée', deux_pans_tuiles: 'toit à deux pans en tuiles', deux_pans_ardoise: 'toit à deux pans en ardoise', deux_pans_zinc: 'toit à deux pans en zinc' },
  garde_corps: { metal: 'garde-corps métal', verre: 'garde-corps en verre', plein: 'garde-corps pleins' },
  menuiseries: { gris: 'menuiseries alu gris', anthracite: 'menuiseries anthracite', blanc: 'menuiseries blanches', bronze: 'menuiseries bronze' },
  soubassement: { aucun: 'sans soubassement', pierre: 'soubassement en pierre', beton: 'soubassement en béton', brique: 'soubassement en brique' },
} as const;

/** Façade et teinte → libellé (« brique claire », « béton blanc », « bardage bois noirci »). */
function libelleFacade(b: Pick<BriefRendu, 'facade' | 'teinte'>): string {
  if (b.facade === 'brique' && b.teinte === 'claire') return 'brique claire';
  if (b.facade === 'beton' && b.teinte === 'claire') return 'béton blanc';
  if (b.facade === 'bardage_bois' && b.teinte === 'foncee') return 'bardage bois noirci';
  return LIB_BRIEF.facade[b.facade];
}

/** Clauses ajoutées à la commande du Studio — formulations vérifiées sur parseArchitectureRequest. */
const CLAUSE_FACADE: Record<BriefRendu['facade'], string> = {
  enduit_clair: 'façade en enduit', enduit_blanc: 'façade en enduit blanc', brique: 'façade en brique', pierre: 'façade en pierre',
  beton: 'façade en béton', bardage_bois: 'façade en bardage bois', verre: 'façade en verre',
};
/** Teinte : formulations vérifiées sur le lexique du Studio (intentionMaterielle.ts LEXIQUE_MATIERES, essai du 06/11). */
function clauseFacade(b: Pick<BriefRendu, 'facade' | 'teinte'>): string {
  if (b.facade === 'brique' && b.teinte === 'claire') return 'façade en brique claire';
  if (b.facade === 'beton' && b.teinte === 'claire') return 'façade en béton blanc';
  if (b.facade === 'bardage_bois' && b.teinte === 'foncee') return 'façade en bois brûlé';
  return CLAUSE_FACADE[b.facade];
}
/** Toiture : `roofOf` (nl.ts) → flat-green / gable 35° ; la matière suit le rôle « toiture » (lireMatieresDeCreation). */
const CLAUSE_TOITURE: Record<BriefRendu['toiture'], string | null> = {
  terrasse: null, vegetalisee: 'toiture végétalisée', deux_pans_tuiles: 'toiture à deux pans en tuiles',
  deux_pans_ardoise: 'toiture à deux pans en ardoise', deux_pans_zinc: 'toiture à deux pans en zinc',
};
const CLAUSE_OUVERTURES: Record<BriefRendu['ouvertures'], string> = {
  fenetres_verticales: 'fenêtres verticales', baies_vitrees: 'baies vitrées', fenetres_horizontales: 'fenêtres horizontales',
};

/** Question groupée renvoyée par la garde (un seul message, une ligne par point, valeur proposée). */
export function questionBrief(type: TypeRendu): string {
  const amb = type === 'image' ? 'journée ou fin de journée' : 'journée, fin de journée ou nuit';
  return [
    'Avant d’établir le devis, quelques choix pour habiller le bâtiment (je propose une valeur pour chacun) :',
    '- Style architectural : contemporain (haussmannien et Art déco : pas encore disponibles dans le Studio)',
    '- Façade et matériaux : enduit clair, fenêtres verticales (ou enduit blanc, brique, pierre, béton, bardage bois, verre ; baies vitrées, fenêtres en bandeaux)',
    '- Balcons / loggias : balcons (ou balcons filants, loggias, aucun)',
    '- Attique : non (oui = un niveau en retrait AU-DESSUS du volume d’étude)',
    '- Rez-de-chaussée : logements (ou commerces, hall d’entrée)',
    `- Ambiance : journée (${amb})`,
    '- Détails (facultatif) : toit-terrasse (ou toiture végétalisée, toit à deux pans en tuiles, ardoise ou zinc) ; teinte (brique rouge ou claire, béton brut ou blanc, bois brun ou noirci) ; garde-corps métal (ou verre, plein) ; menuiseries alu gris (ou anthracite, blanc, bronze) ; sans soubassement (ou pierre, béton, brique)',
    'Répondez point par point, ou « à toi de choisir » et je prends ces valeurs.',
  ].join('\n');
}

const ENUMS_BRIEF: Record<ChampBrief, readonly (string | boolean)[]> = {
  style: BRIEF_STYLES, facade: BRIEF_FACADES, ouvertures: BRIEF_OUVERTURES, balcons: BRIEF_BALCONS,
  attique: [false, true], rdc: BRIEF_RDC, ambiance: BRIEF_AMBIANCES,
  toiture: BRIEF_TOITURES, teinte: BRIEF_TEINTES, garde_corps: BRIEF_GARDE_CORPS, menuiseries: BRIEF_MENUISERIES, soubassement: BRIEF_SOUBASSEMENTS,
};

/**
 * Brief fourni par le modèle → brief normalisé. Champs absents : valeur par défaut (listée dans `defauts`).
 * Un objet vide n'est accepté qu'avec `a_toi_de_choisir: true`. Valeurs fermées ; texte libre borné.
 */
export function validerBrief(brut: unknown): Validation<BriefRendu> {
  if (!estObj(brut)) return { ok: false, erreur: 'Brief illisible : objet attendu (style, facade, ouvertures, balcons, attique, rdc, ambiance, toiture, teinte, garde_corps, menuiseries, soubassement, precisions, a_toi_de_choisir).' };
  const permises = [...CHAMPS_BRIEF, 'precisions', 'a_toi_de_choisir', 'matieres'];
  const inconnue = Object.keys(brut).find((k) => !permises.includes(k));
  if (inconnue) return { ok: false, erreur: `Champ de brief inconnu : ${inconnue}.` };
  if (brut.a_toi_de_choisir !== undefined && typeof brut.a_toi_de_choisir !== 'boolean') return { ok: false, erreur: 'a_toi_de_choisir doit être un booléen.' };
  const fournis = CHAMPS_BRIEF.filter((c) => brut[c] !== undefined && brut[c] !== null);
  // VIS-32 : matières du catalogue (liste blanche) — jamais un refus : une référence inconnue est ignorée et dite.
  const lues = lireMatieresBrief(brut.matieres);
  if (!fournis.length && brut.a_toi_de_choisir !== true && !Object.keys(lues.matieres).length) return { ok: false, erreur: 'Brief vide : donnez au moins un choix, ou a_toi_de_choisir: true si l’utilisateur laisse Mimmo choisir.' };
  const b: Obj = { ...BRIEF_DEFAUT };
  for (const c of fournis) {
    const v = brut[c];
    if (c === 'attique') {
      if (typeof v !== 'boolean') return { ok: false, erreur: 'attique doit être true ou false.' };
    } else if (typeof v !== 'string' || !ENUMS_BRIEF[c].includes(v)) {
      return { ok: false, erreur: `Valeur refusée pour ${c} : ${ENUMS_BRIEF[c].join(', ')}.` };
    }
    b[c] = v;
  }
  // Lot brief-unifié : combinaisons que le Studio ne rend pas (jamais devinées : refusées et dites).
  if (!(TEINTES_PAR_FACADE[b.facade as BriefRendu['facade']] as readonly unknown[]).includes(b.teinte)) {
    if (fournis.includes('teinte')) return { ok: false, erreur: `teinte « ${String(b.teinte)} » indisponible pour la façade ${String(b.facade)} (teintes : ${TEINTES_PAR_FACADE[b.facade as BriefRendu['facade']].join(', ')}).` };
    b.teinte = 'naturelle';
  }
  if (b.attique === true && toitEnPente(String(b.toiture))) {
    if (fournis.includes('attique') && fournis.includes('toiture')) return { ok: false, erreur: 'Un toit à deux pans ne se combine pas avec un attique : choisissez l’un ou l’autre.' };
    if (fournis.includes('toiture')) b.attique = false; else b.toiture = 'terrasse';
  }
  if (b.rdc === 'commerces' && b.soubassement !== 'aucun') {
    if (fournis.includes('soubassement') && fournis.includes('rdc')) return { ok: false, erreur: 'Pas de soubassement avec des commerces en rez-de-chaussée (il couperait les vitrines).' };
    if (fournis.includes('soubassement')) b.rdc = 'logements'; else b.soubassement = 'aucun';
  }
  let precisions: string | null = null;
  if (brut.precisions !== undefined && brut.precisions !== null) {
    if (typeof brut.precisions !== 'string') return { ok: false, erreur: 'precisions doit être un texte court.' };
    const t = Array.from(brut.precisions, (ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim();
    if (t.length > BRIEF_PRECISIONS_MAX) return { ok: false, erreur: `precisions : ${BRIEF_PRECISIONS_MAX} caractères au plus.` };
    precisions = t || null;
  }
  const { matieres, ignorees } = matieresCoherentes(lues.matieres, b as Omit<BriefRendu, 'precisions' | 'defauts'>);
  ignorees.unshift(...lues.ignorees);
  return { ok: true, valeur: {
    ...(b as Omit<BriefRendu, 'precisions' | 'defauts'>), precisions, defauts: CHAMPS_BRIEF.filter((c) => !fournis.includes(c)),
    ...(Object.keys(matieres).length ? { matieres } : {}), ...(ignorees.length ? { matieresIgnorees: ignorees } : {}),
  } };
}

/**
 * VIS-32 — matières du catalogue compatibles avec les valeurs fermées du brief (mêmes règles que la carte du site) :
 * pas de garde-corps sans balcon, pas de soubassement sous des vitrines, couverture accordée à la forme du toit
 * (tuile / ardoise / zinc / cuivre → deux pans ; végétalisée → toiture végétalisée ; membrane → toit-terrasse).
 */
function matieresCoherentes(m: MatieresBrief, b: Omit<BriefRendu, 'precisions' | 'defauts'>): { matieres: MatieresBrief; ignorees: string[] } {
  const matieres: MatieresBrief = {};
  const ignorees: string[] = [];
  for (const p of PARTIES_CATALOGUE) {
    const ref = m[p];
    if (!ref) continue;
    const nom = matiereAutorisee(p, ref)?.nom ?? ref;
    let raison: string | null = null;
    if (p === 'garde_corps' && b.balcons === 'aucun') raison = 'sans balcon, pas de garde-corps';
    if (p === 'soubassement' && (b.rdc === 'commerces' || b.soubassement === 'aucun')) raison = b.rdc === 'commerces' ? 'pas de soubassement avec des vitrines' : 'aucun soubassement demandé';
    if (p === 'toiture') {
      const pente = /tuile|ardoise|zinc|cuivre/.test(ref);
      if (pente && !toitEnPente(b.toiture)) raison = 'couverture d’un toit à deux pans, toit choisi plat';
      else if (/vegetal/.test(ref) && b.toiture !== 'vegetalisee') raison = 'toiture végétalisée non choisie';
      else if (/membrane/.test(ref) && b.toiture !== 'terrasse') raison = 'membrane d’un toit-terrasse, autre toit choisi';
    }
    if (raison) ignorees.push(`${LIBELLES_PARTIE_CATALOGUE[p]} « ${nom} » ignorée (${raison})`);
    else matieres[p] = ref;
  }
  return { matieres, ignorees };
}

/** VIS-32 — clés courtes des parties dans le jeton de devis (forme « 3: »). */
const CLE_PARTIE_JETON: Record<PartieCatalogue, string> = { facade: 'f', soubassement: 's', menuiseries: 'm', garde_corps: 'g', toiture: 't' };


/**
 * Forme compacte du brief dans le jeton de devis (le jeton doit rester lisible dans les 900 premiers
 * caractères du rappel des résultats). Lot brief-unifié : forme « 2: » — un caractère base 36 par champ
 * (rang dans sa liste fermée, 12 champs), « . », champs pris par défaut (masque hexadécimal), puis « . » et
 * les précisions s'il y en a. Ex. « 2:010000000000.fff » … L'ancienne forme (7 chiffres, devis émis avant
 * ce lot, valables 2 h) reste relue : les 5 nouveaux champs y prennent leur valeur par défaut.
 */
export function encoderBrief(b: BriefRendu): string {
  const rangs = CHAMPS_BRIEF.map((c) => ENUMS_BRIEF[c].indexOf(b[c]).toString(36)).join('');
  const masque = CHAMPS_BRIEF.reduce((m, c, i) => (b.defauts.includes(c) ? m | (1 << i) : m), 0).toString(16);
  // VIS-32 : avec des matières du catalogue, forme « 3: » = forme « 2: » + « . » + « f=av-…,t=pm-… » (parties dans l'ordre).
  // Sans matière : forme « 2: » inchangée (devis identiques à ceux d'avant le lot). Le prix ne dépend pas des matières.
  const mat = b.matieres ? PARTIES_CATALOGUE.filter((p) => b.matieres![p]).map((p) => `${CLE_PARTIE_JETON[p]}=${b.matieres![p]}`).join(',') : '';
  if (mat) return `3:${rangs}.${masque}.${mat}${b.precisions ? `.${b.precisions}` : ''}`;
  return `2:${rangs}.${masque}${b.precisions ? `.${b.precisions}` : ''}`;
}

/** Relit le brief compact d'un jeton signé (forme « 2: » ou ancienne) ; null si absent ou d'une forme inattendue. */
export function briefDuJeton(b: unknown): BriefRendu | null {
  if (typeof b !== 'string') return null;
  // VIS-32 : forme « 3: » (matières du catalogue) relue en « 2: » + matières.
  const m3 = /^3:([0-9a-z]{12})\.([0-9a-f]{1,3})\.([fsmgt]=[a-z0-9-]{1,63}(?:,[fsmgt]=[a-z0-9-]{1,63}){0,4})(?:\.([\s\S]+))?$/.exec(b);
  const m2 = m3 ? [m3[0], m3[1], m3[2], m3[4]] as const : /^2:([0-9a-z]{12})\.([0-9a-f]{1,3})(?:\.([\s\S]+))?$/.exec(b);
  const m1 = m2 ? null : /^(\d{7})\.([0-9a-f]{1,2})(?:\.([\s\S]+))?$/.exec(b);
  const m = m2 ?? m1;
  if (!m) return null;
  const champs = m2 ? CHAMPS_BRIEF : CHAMPS_BRIEF.slice(0, 7);
  const brut: Obj = {};
  if (m3) {
    const parCle = Object.fromEntries(PARTIES_CATALOGUE.map((p) => [CLE_PARTIE_JETON[p], p]));
    brut.matieres = Object.fromEntries(m3[3].split(',').map((x) => [parCle[x[0]], x.slice(2)]));
  }
  for (const [i, c] of champs.entries()) {
    const v = ENUMS_BRIEF[c][parseInt(m[1][i], 36)];
    if (v === undefined) return null;
    brut[c] = v;
  }
  if (m[3] !== undefined) brut.precisions = m[3];
  const v = validerBrief(brut);
  if (!v.ok) return null;
  const masque = parseInt(m[2], 16) | (m1 ? 0xf80 : 0);
  return { ...v.valeur, defauts: CHAMPS_BRIEF.filter((_, i) => (masque & (1 << i)) !== 0) };
}

/** Clauses de la commande de création du Studio. `plusieurs` : composition de bâtiments nommés. */
export function clausesBrief(b: BriefRendu, plusieurs = false): string[] {
  return [
    clauseFacade(b),
    // Façade vitrée : le Studio pose déjà de grandes baies ; une ouverture nommée les remplacerait.
    b.facade === 'verre' ? null : CLAUSE_OUVERTURES[b.ouvertures],
    // archAddBalconies et archSetStylePack visent le PREMIER bâtiment de la scène (commands.ts,
    // targetBuildingId) : jamais répétés pour une composition, ils s'empileraient sur le bâtiment A.
    plusieurs ? null : b.balcons === 'balcons' ? 'avec balcons' : b.balcons === 'balcons_filants' ? 'avec balcons filants' : b.balcons === 'loggias' ? 'avec loggias' : null,
    // Jamais « sans attique » : le lecteur du Studio voit le mot « attique » et en crée un.
    b.attique ? 'avec attique' : null,
    b.rdc === 'commerces' ? 'commerces en rez-de-chaussée' : null,
    // Lot brief-unifié : toiture (terrasse = dessin par défaut du Studio, aucune clause).
    CLAUSE_TOITURE[b.toiture],
    // E1-rendu : JAMAIS de clause de style. Les packs haussmannien et Art déco du Studio sont au stade
    // « manifest » (registry.ts) : archSetStylePack est BLOQUÉ et, dans une commande de création, le
    // Studio ne crée RIEN et attend un « oui » (mesuré par submitPrompt sur le vrai magasin, 05/11) —
    // impossible pour un rendu sans personne devant l'écran. Le devis le dit (reservesBrief).
  ].filter((c): c is string => !!c);
}

/**
 * E1-rendu — habillage d'un projet À PLUSIEURS BÂTIMENTS (`batiments` du contrat v2). Le worker du
 * Studio construit alors chaque bâtiment depuis le contrat et retire `commandeArchitecture` (seul
 * porteur du brief jusqu'ici) : l'habillage voyage donc à part, dans `fiche.habillage_batiments`,
 * déjà traduit pour le Studio (worker/src/fiche.ts::lireHabillage, worker/src/batimentsScene.ts) :
 *   - `clauses` : ajoutées à la commande de création de CHAQUE bâtiment (façade, ouvertures,
 *     attique, commerces en rez) ;
 *   - `balcons` : posés par le worker sur chaque bâtiment, identifiant explicite (jamais dans la
 *     phrase : `archAddBalconies` viserait le premier bâtiment de la scène).
 * Pas de style : voir clausesBrief (packs non disponibles dans le Studio).
 */
export function habillageBatiments(b: BriefRendu): { clauses: string[]; balcons: 'individual' | 'running' | 'loggia' | null; details?: DetailsHabillage } {
  const details = detailsHabillage(b);
  return {
    // Sans balcons ni style (`plusieurs`) : seulement ce que le Studio lit dans la demande de création
    // du bâtiment (materials, windowType, attic, programType/retailArea, roofType d'archCreateBuilding, nl.ts).
    clauses: clausesBrief(b, true),
    balcons: b.balcons === 'balcons' ? 'individual' : b.balcons === 'balcons_filants' ? 'running' : b.balcons === 'loggias' ? 'loggia' : null,
    ...(details ? { details } : {}),
  };
}

/** Détails posés par le worker après la création (valeurs du Studio ; worker/src/fiche.ts::lireDetails, listes fermées). */
export interface DetailsHabillage {
  gardeCorps?: 'metal' | 'glass' | 'solid';
  menuiseries?: 'av-aluminium-noir' | 'av-aluminium-blanc' | 'av-aluminium-bronze';
  soubassement?: 'pierre-claire-contemp' | 'beton-brut' | 'brique-rouge';
  /**
   * VIS-32 — matières EXACTES du catalogue (refStudio de la liste blanche), par partie : la machine de rendu
   * (worker/src/batimentsScene.ts::habillerDetails) les pose À LA PLACE de la matière de la valeur fermée.
   */
  matieres?: MatieresBrief;
  /** VIS-32 — parties dont la matière est « avec réserve » au catalogue (la machine de rendu le dit dans ses avertissements). */
  matieresAvecReserve?: PartieCatalogue[];
}

/**
 * Lot brief-unifié — détails du brief traduits pour le Studio ; null s'il n'y a rien à poser.
 * Garde-corps : TOUJOURS envoyé quand il y a des balcons (même « métal ») : pour un bâtiment seul, le lecteur
 * du Studio rendait des garde-corps vitrés dès que la phrase contenait « vitrées » (baies vitrées).
 */
export function detailsHabillage(b: BriefRendu): DetailsHabillage | null {
  const d: DetailsHabillage = {};
  if (b.balcons !== 'aucun') d.gardeCorps = ({ metal: 'metal', verre: 'glass', plein: 'solid' } as const)[b.garde_corps];
  if (b.menuiseries !== 'gris') d.menuiseries = ({ anthracite: 'av-aluminium-noir', blanc: 'av-aluminium-blanc', bronze: 'av-aluminium-bronze' } as const)[b.menuiseries];
  if (b.soubassement !== 'aucun') d.soubassement = ({ pierre: 'pierre-claire-contemp', beton: 'beton-brut', brique: 'brique-rouge' } as const)[b.soubassement];
  // VIS-32 : matières exactes (déjà passées par la liste blanche dans validerBrief / briefDuJeton).
  if (b.matieres && Object.keys(b.matieres).length) {
    d.matieres = { ...b.matieres };
    const reserve = PARTIES_CATALOGUE.filter((p) => b.matieres![p] && matiereAutorisee(p, b.matieres![p])?.rendu === 'reserve');
    if (reserve.length) d.matieresAvecReserve = reserve;
  }
  return Object.keys(d).length ? d : null;
}

/** « Crée un immeuble R+4 de 30 m sur 14 m. » + brief → « Crée un immeuble R+4 de 30 m sur 14 m, façade en brique, … . » */
export function commandeAvecBrief(commande: string | null, b: BriefRendu | null, plusieurs = false): string | null {
  if (!commande || !b) return commande;
  const clauses = clausesBrief(b, plusieurs);
  return clauses.length ? `${commande.trim().replace(/\.+$/, '')}, ${clauses.join(', ')}.` : commande;
}

/** VIS-32 — « matières du catalogue (rendues telles quelles) : façade « Pierre de taille » (avec réserve), … » ; null sans matière. */
export function phraseMatieresBrief(b: Pick<BriefRendu, 'matieres'>): string | null {
  const m = b.matieres;
  if (!m) return null;
  const morceaux = PARTIES_CATALOGUE.filter((p) => m[p]).map((p) => {
    const a = matiereAutorisee(p, m[p]);
    return `${LIBELLES_PARTIE_CATALOGUE[p]} « ${a?.nom ?? m[p]} »${a?.rendu === 'reserve' ? ' (avec réserve)' : ''}`;
  });
  return morceaux.length ? `matières du catalogue (rendues telles quelles) : ${morceaux.join(', ')}` : null;
}

/** Ligne lisible du brief (devis, brief texte transmis au Studio). */
export function libelleBrief(b: BriefRendu): string {
  const d = (c: ChampBrief) => (b.defauts.includes(c) ? ' (par défaut)' : '');
  return [
    `style ${LIB_BRIEF.style[b.style]}${d('style')}`,
    `façade ${libelleFacade(b)}${d('facade')}`,
    `${LIB_BRIEF.ouvertures[b.ouvertures]}${d('ouvertures')}`,
    `${LIB_BRIEF.balcons[b.balcons]}${d('balcons')}`,
    `${b.attique ? 'avec attique' : 'sans attique'}${d('attique')}`,
    `rez-de-chaussée : ${LIB_BRIEF.rdc[b.rdc]}${d('rdc')}`,
    `${LIB_BRIEF.ambiance[b.ambiance]}${d('ambiance')}`,
    // Lot brief-unifié : les détails ne sont écrits que s'ils changent le dessin par défaut du Studio.
    b.toiture !== 'terrasse' ? `${LIB_BRIEF.toiture[b.toiture]}${d('toiture')}` : null,
    b.balcons !== 'aucun' && b.garde_corps !== 'metal' ? `${LIB_BRIEF.garde_corps[b.garde_corps]}${d('garde_corps')}` : null,
    b.menuiseries !== 'gris' ? `${LIB_BRIEF.menuiseries[b.menuiseries]}${d('menuiseries')}` : null,
    b.soubassement !== 'aucun' ? `${LIB_BRIEF.soubassement[b.soubassement]}${d('soubassement')}` : null,
    // VIS-32 : matières exactes du catalogue (rendues telles quelles) et matières ignorées (dites).
    phraseMatieresBrief(b),
    b.matieresIgnorees?.length ? `matières du catalogue ignorées : ${b.matieresIgnorees.join(' ; ')}` : null,
  ].filter((x): x is string => !!x).join(' · ') + (b.precisions ? ` · précisions : « ${b.precisions} »` : '');
}

/**
 * Ce que le Studio ne prend PAS (ou pas entièrement) en compte : dit dans le devis, jamais promis.
 * `plusieurs` : composition de bâtiments nommés (A à H, une commande par bâtiment) ; `batiments` :
 * nombre de bâtiments du contrat v2 (≥ 2 : chacun reçoit l'habillage, E1-rendu).
 */
export function reservesBrief(b: BriefRendu, source: 'version' | 'preparation', plusieurs = false, batiments = 0, briefProjet = true): string[] {
  if (source === 'version') {
    return ['Habillage : la version enregistrée dans l’Atelier 3D est rendue TELLE QUELLE ; style, façade, balcons, attique et rez-de-chaussée du brief ne la modifient pas (seule l’ambiance de lumière s’applique).'];
  }
  const r: string[] = [];
  if (batiments >= 2) r.push(`Ensemble de ${String(batiments)} bâtiments : l’habillage (façade, ouvertures, balcons ou loggias, attique, rez-de-chaussée, toiture, garde-corps, menuiseries, soubassement) est appliqué à chacun des ${String(batiments)} bâtiments, sans changer leur position, leurs dimensions ni leurs niveaux.`);
  if (b.style === 'contemporain') r.push('Style contemporain : pas de jeu de style dédié dans le Studio, c’est son dessin par défaut (seuls façade, ouvertures, balcons, attique et rez-de-chaussée le personnalisent).');
  else r.push(`Style ${LIB_BRIEF.style[b.style]} : prévu dans le Studio mais pas encore disponible (aucun décor régional) — NON appliqué : le bâtiment est rendu dans le dessin contemporain par défaut, avec la façade, les ouvertures, les balcons, l’attique et le rez-de-chaussée demandés.`);
  if (plusieurs && b.balcons !== 'aucun') r.push('Ensemble de plusieurs bâtiments : balcons non pris en compte par le Studio pour l’instant (il les poserait sur le seul premier bâtiment).');
  if (b.facade === 'verre' && b.ouvertures !== 'fenetres_verticales') r.push('Façade vitrée : le Studio pose de grandes baies, le choix d’ouvertures n’est pas appliqué.');
  if (b.rdc === 'hall') r.push('Rez-de-chaussée « hall d’entrée » : non pris en compte par le Studio pour l’instant (il dessine son entrée par défaut, rez-de-chaussée traité comme les étages).');
  if (b.rdc === 'commerces') r.push('Commerces en rez-de-chaussée : le Studio transforme le rez en surface commerciale avec vitrines ; le nombre de logements du volume d’étude n’est pas recalculé.');
  if (b.attique) r.push(`Attique : le Studio l’ajoute AU-DESSUS des niveaux du volume d’étude (retrait de 2 m)${batiments >= 2 ? ', sur chaque bâtiment' : ''} — la hauteur totale dépasse celle du volume calculé, à vérifier au regard du PLU.`);
  if (toitEnPente(b.toiture)) r.push(`Toit à deux pans (pente de 35°) : le Studio l’ajoute AU-DESSUS du dernier niveau (≈ 5,9 m au faîtage pour 16 m de profondeur)${batiments >= 2 ? ', sur chaque bâtiment' : ''} — la hauteur totale dépasse celle du volume calculé, à vérifier au regard du PLU.`);
  if (b.soubassement !== 'aucun') r.push('Soubassement : bandeau de 60 cm au pied des façades (matière demandée), interrompu devant les portes.');
  if (b.facade === 'brique' && b.teinte === 'claire' && !b.matieres?.facade) r.push('Brique claire : matière dessinée par le Studio (sans texture photographique, contrairement à la brique rouge).');
  // VIS-32 : matières exactes « avec réserve » et matières ignorées — dites dans le devis.
  const reserve = PARTIES_CATALOGUE.filter((p) => b.matieres?.[p] && matiereAutorisee(p, b.matieres[p])?.rendu === 'reserve');
  if (reserve.length) r.push(`Matières du catalogue avec réserve : ${reserve.map((p) => { const a = matiereAutorisee(p, b.matieres![p])!; return `${LIBELLES_PARTIE_CATALOGUE[p]} « ${a.nom} » (${a.noteRendu.replace(/\.$/, '')})`; }).join(' ; ')}.`);
  if (b.matieresIgnorees?.length) r.push(`Matières du catalogue non retenues : ${b.matieresIgnorees.join(' ; ')} — la valeur choisie dans la carte est rendue à la place.`);
  // VIS-04 : précisions interprétées par le Studio ; ce qu'il ne comprend pas est listé dans le résultat (jamais ignoré).
  // VIS-14 (B1) : SEULEMENT avec un brief projet enregistré (worker : sans brief, non interprétées — comportement
  // d'avant VIS-04) ; les négations (« pas de… », « sans… », « éviter… ») ne sont jamais appliquées.
  if (b.precisions && briefProjet) r.push('Précisions libres : interprétées par le Studio (couleurs, matières, menuiseries, garde-corps, lumière, saison ; une négation — « pas de… », « sans… », « éviter… » — n’est jamais appliquée) ; ce qui n’est pas compris sera listé « non appliqué » dans le résultat.');
  else if (b.precisions) r.push('Précisions libres : transmises au Studio à titre informatif, non interprétées (aucun brief projet enregistré dans Style & tendances).');
  return r;
}

// ── Brief créatif (carte du chat) ─────────────────────────────────────────
// La carte « Brief créatif » du chat (src/spaces/copilot/studio3d/CarteBriefCreatif.tsx) remplace
// la question texte. « Valider le brief » envoie un message utilisateur qui contient, après une ligne
// lisible, un bloc ```mimmoza-brief``` (JSON). index.ts le relit dans le message REÇU (jamais dans
// une sortie du modèle) et le passe à l'outil (`EnvStudio.briefCarte`) : le brief arrive structuré,
// sans reformulation par le modèle, et repasse par validerBrief (listes fermées ci-dessus).

/** Langue du bloc de code qui porte le brief dans le message utilisateur (même valeur côté front : briefCreatif.ts). */
export const BRIEF_BLOC_LANGUE = 'mimmoza-brief';
/** Version du bloc. */
export const BRIEF_BLOC_VERSION = 1;
/** Messages utilisateur relus pour retrouver le dernier brief choisi (fiche ou carte). */
export const BRIEF_MESSAGES_RELUS = 20;

/**
 * Lot fiche-3d — dernier brief VALIDE envoyé dans la conversation (bloc d'un message utilisateur,
 * carte ou fiche), avec son heure ; null sinon. Les blocs refusés sont ignorés (jamais devinés).
 */
export async function briefDuFil(depot: DepotStudio, userId: string, conversationId: string): Promise<{ brief: BriefRendu; ms: number } | null> {
  if (!depot.briefsMessages) return null;
  let lignes: { texte: string; cree_le: string }[] = [];
  try { lignes = await depot.briefsMessages(userId, conversationId); } catch { return null; }
  for (const l of lignes) {
    const v = briefDuMessage(l.texte);
    const ms = Date.parse(l.cree_le);
    // LOT X9 : un bloc « photo de ma maison » n'a pas de brief : il ne compte pas comme habillage choisi.
    if (v?.ok && v.valeur.brief && Number.isFinite(ms)) return { brief: v.valeur.brief, ms };
  }
  return null;
}

/**
 * VIS-22 : description du bâtiment EN VIGUEUR dans la conversation. Le message « Reproduire en 3D » porte la description
 * ET son habillage (bloc de brief) ; elle ne vaut que si ce message est le DERNIER habillage envoyé : un habillage
 * choisi plus tard dans l'Espace 3D la remplace (sinon le toit ou le style de la description contrediraient ce choix).
 */
export async function descriptionDuFil(depot: DepotStudio, userId: string, conversationId: string): Promise<{ description: DescriptionBatiment; ms: number } | null> {
  if (!depot.briefsMessages) return null;
  let lignes: { texte: string; cree_le: string }[] = [];
  try { lignes = await depot.briefsMessages(userId, conversationId); } catch { return null; }
  for (const l of lignes) {
    const v = briefDuMessage(l.texte);
    const ms = Date.parse(l.cree_le);
    if (!(v?.ok && v.valeur.brief && Number.isFinite(ms))) continue;
    const d = descriptionDuMessage(l.texte);
    return d?.ok ? { description: d.valeur, ms } : null;
  }
  return null;
}

/** VIS-25 lot B : vue « dépôt du modèle » d'un dépôt Studio (ancien dépôt sans lecture → aucun modèle). */
export function depotModeleDe(d: DepotStudio): DepotModele {
  return { sortiesModele: (u, c) => (d.sortiesModele ? d.sortiesModele(u, c) : Promise.resolve([])) };
}

/**
 * VIS-25 lot B : bâtiment DESSINÉ en vigueur dans la conversation — même règle que descriptionDuFil : le DERNIER message
 * d'habillage, s'il porte la référence d'un modèle (bouton « Reproduire en 3D » de la carte du modèle composé), et ce
 * modèle retrouvé par son empreinte dans les résultats d'outils de la conversation. null sinon (jamais deviné).
 */
export async function modeleDuFil(depot: DepotStudio, userId: string, conversationId: string): Promise<{ modele: ModeleBatiment; empreinte: string } | null> {
  if (!depot.briefsMessages) return null;
  let lignes: { texte: string; cree_le: string }[] = [];
  try { lignes = await depot.briefsMessages(userId, conversationId); } catch { return null; }
  for (const l of lignes) {
    const v = briefDuMessage(l.texte);
    if (!(v?.ok && v.valeur.brief)) continue;
    const ref = referenceModeleDuMessage(l.texte);
    if (!ref?.ok) return null;
    const m = await modeleParEmpreinte(depotModeleDe(depot), userId, conversationId, ref.empreinte);
    return m ? { modele: m, empreinte: ref.empreinte } : null;
  }
  return null;
}

/**
 * VIS-50 — DESSIN VALIDÉ DE LA CONVERSATION retrouvé dans ses MESSAGES (même règle que le repli client
 * `chargeVoirEn3D.ts::modeleDeLaConversation` → `modeleCourant` : le DERNIER message d'habillage, s'il porte la référence
 * d'un dessin, et ce dessin retrouvé par son empreinte dans les résultats d'outils de la conversation).
 *  - `{ modele, empreinte }` : dessin retrouvé ;
 *  - `{ introuvable: empreinte }` : un dessin a été validé (référence dans le message) mais son modèle n'est plus lisible ;
 *  - null : aucun dessin validé (ou dernier habillage sans dessin : la règle VIS-25 le fait sortir du projet).
 * Sert aux conversations dont le dessin a été validé AVANT VIS-34 (rien d'enregistré dans `studio_preparations`).
 */
export async function dessinDuFil(depot: DepotStudio, userId: string, conversationId: string): Promise<{ modele: ModeleBatiment; empreinte: string } | { introuvable: string } | null> {
  if (!depot.briefsMessages) return null;
  let lignes: { texte: string; cree_le: string }[] = [];
  try { lignes = await depot.briefsMessages(userId, conversationId); } catch { return null; }
  for (const l of lignes) {
    const v = briefDuMessage(l.texte);
    if (!(v?.ok && v.valeur.brief)) continue;
    const ref = referenceModeleDuMessage(l.texte);
    if (!ref?.ok) return null;
    const m = await modeleParEmpreinte(depotModeleDe(depot), userId, conversationId, ref.empreinte);
    return m ? { modele: m, empreinte: ref.empreinte } : { introuvable: ref.empreinte };
  }
  return null;
}

/** VIS-50 — phrase du devis quand le dessin vient des messages (et non de la 3D préparée enregistrée). */
export const NOTE_DESSIN_DU_FIL = 'Bâtiment dessiné dans cette conversation (validé avant l’enregistrement du projet en vigueur) : retrouvé dans les messages et joint au rendu — il remplace le projet préparé ; il est désormais enregistré avec la 3D préparée.';
/** VIS-50 — un dessin a été validé mais son modèle est illisible : le rendu le DIT en tête (jamais un autre bâtiment en silence). */
export const NOTE_DESSIN_INTROUVABLE = 'Vous avez validé un bâtiment dessiné dans cette conversation, mais ce dessin n’est plus lisible : le rendu montrera la 3D préparée, PAS votre dessin. Cliquez à nouveau « Reproduire en 3D » sous la carte du dessin, puis relancez.';

/**
 * VIS-50 — le dessin retrouvé dans les messages est ENREGISTRÉ avec la 3D préparée (comme VIS-34 à la validation) : une
 * ligne PROPRE (clé = sha256 { base, projet }), même volume, `entree.projet_en_vigueur` + `resume.projet_en_vigueur`. La
 * suite (rendus, parcours, Studio) lit alors la source qui fait foi. Portée « projet » (défaut VIS-34), non choisie :
 * la question de portée reste à poser par `studio_preparer_3d`. Erreur → null (jamais bloquant).
 */
export async function persisterDessinDuFil(env: Pick<EnvStudio, 'depot' | 'conversationId' | 'mission'>, userId: string, prep: PreparationLue, modele: ModeleBatiment): Promise<string | null> {
  if (!env.conversationId || env.mission) return null;
  if (lireProjetEnVigueur(prep.entree, env.conversationId)) return null;
  try {
    // QUALITE-1 : conversion seulement (aucun contrôle ajouté ni retiré) ; jsonb écrit par studio_preparer_3d, lu tel
    // quel comme avant ; « unknown » intermédiaire exigé par tsc, comme ailleurs dans ce fichier (l. 203, 350).
    const entree = (estObj(prep.entree) ? prep.entree : {}) as unknown as EntreePreparation;
    const resume = (estObj(prep.resume) ? prep.resume : {}) as unknown as ResumePreparation;
    const contradiction = contradictionProgramme(modele, entree.programme_volume as { logements?: number | null; libelle?: string | null } | null);
    const projet = creerProjetEnVigueur(modele, { portee: PORTEE_DEFAUT, porteeChoisie: false, questionPosee: false, contradiction, conversationId: env.conversationId });
    const bats = fini((resume as { batiments?: unknown }).batiments) ? (resume as { batiments: number }).batiments : 1;
    const empreinte = await sha256Hex(jsonCanonique({ base: prep.empreinte, projet: {
      empreinte: projet.empreinte, portee: projet.portee, choisie: false, question: false, contradiction, conversation: env.conversationId,
    } }));
    return await env.depot.enregistrerPreparation(userId, {
      conception_id: prep.conception_id, conversation_id: env.conversationId, idu: prep.idu, empreinte,
      entree: { ...entree, projet_en_vigueur: projet }, volume: prep.volume,
      resume: { ...resume, projet_en_vigueur: resumerProjetEnVigueur(projet, { batimentsPrepares: bats, batimentsMoteur: bats }) },
      origine: 'chat', version_calcul: VERSION_CALCUL,
    });
  } catch { return null; }
}

/** VIS-25 lot B : réserves du devis quand un bâtiment dessiné est rendu (ou ne peut pas l'être tel quel). */
export function reservesModeleDevis(m: ModeleBatiment, plusieurs: boolean): string[] {
  return plusieurs
    ? ['Bâtiment dessiné dans le chat : non construit tel quel — ce projet compte plusieurs bâtiments ; seul son habillage est appliqué à chacun.']
    : reservesModele(m);
}

/** VIS-22 : réserves du devis pour un bâtiment décrit (texte ou photo) : ce qui est repris, ce qui ne l'est pas encore. */
export function reservesDescription(d: DescriptionBatiment, plusieurs = false): string[] {
  const r: string[] = [];
  if (d.origine === 'photo') r.push('Bâtiment décrit d’après une photo : elle sert de référence de style, le rendu s’en inspire — ce n’est ni un relevé ni une copie exacte.');
  if (plusieurs && (d.style === 'basque' || d.style === 'normand')) r.push(`Style ${d.style} (colombages, volets, lucarnes) : appliqué seulement à un bâtiment seul — non appliqué ici (plusieurs bâtiments ou bâtiment à ailes).`);
  const non = nonReproduits(d);
  if (non.length) r.push(`Bâtiment décrit — pas encore reproduit dans le rendu : ${non.join(' ; ')}.`);
  return r;
}

/** VIS-22 : la description ne s'applique au rendu que si l'habillage retenu est bien le sien (toiture et façade). */
export function descriptionPourBrief(d: DescriptionBatiment | null | undefined, b: BriefRendu | null): DescriptionBatiment | null {
  if (!d || !b) return null;
  const sien = versBrief(d);
  return sien.toiture === b.toiture && sien.facade === b.facade && sien.teinte === b.teinte ? d : null;
}

export interface BriefCarte {
  /** LOT X9 : null pour le bloc « photo de ma maison » (image d'extension : fond seul, aucun habillage). */
  brief: BriefRendu | null;
  type: TypeRendu | null;
  /**
   * LOT P2 — fond choisi dans la carte « Fond de l'image » sous le devis d'une image (bloc `fond`, relu ici dans le
   * message REÇU, jamais fourni par le modèle) : options de fond normalisées. Le dossier de la photo est revérifié
   * avec l'utilisateur du JWT dans lancerRendu.
   */
  fond?: OptionsFond;
  /** VIS-04 — champs du contrat issus du brief projet de l'étude (relus ici, revalidés par le contrat v2). */
  projet?: ChampsContratBrief;
  /** VIS-04 — vues cochées par l'utilisateur (image seulement ; identifiants du catalogue commun). */
  vues?: string[];
}

/**
 * Bloc de brief d'un message utilisateur → brief validé. null : pas de bloc (cas normal).
 * Bloc présent mais illisible ou hors listes : `ok: false` (dit à l'utilisateur, jamais deviné).
 */
export function briefDuMessage(texte: unknown): Validation<BriefCarte> | null {
  if (typeof texte !== 'string') return null;
  const m = new RegExp('```' + BRIEF_BLOC_LANGUE + '[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?```').exec(texte);
  if (!m) return null;
  let brut: unknown;
  try { brut = JSON.parse(m[1]); } catch { return { ok: false, erreur: 'Bloc de brief illisible (JSON invalide).' }; }
  if (!estObj(brut) || brut.v !== BRIEF_BLOC_VERSION) return { ok: false, erreur: 'Bloc de brief d’une version inconnue.' };
  const inconnue = Object.keys(brut).find((k) => !['v', 'type', 'brief', 'fond', 'projet', 'vues'].includes(k));
  if (inconnue) return { ok: false, erreur: `Bloc de brief : champ inconnu ${inconnue}.` };
  // VIS-04 — brief projet (structure lue ici ; le contrat v2 le revalide entièrement à la construction de la fiche).
  let projet: ChampsContratBrief | null = null;
  if (brut.projet !== undefined) {
    projet = lireChampsContrat(brut.projet);
    if (!projet) return { ok: false, erreur: 'Bloc de brief : brief du projet illisible.' };
  }
  // VIS-04 — vues cochées (image seulement) : identifiants du catalogue, sans doublon.
  let vues: string[] | null = null;
  if (brut.vues !== undefined) {
    if (brut.type !== 'image') return { ok: false, erreur: 'Bloc de brief : les vues ne se choisissent que pour une image.' };
    if (!Array.isArray(brut.vues) || !brut.vues.length || brut.vues.length > 15 || brut.vues.some((v) => !estVueCatalogue(v)) || new Set(brut.vues).size !== brut.vues.length) {
      return { ok: false, erreur: 'Bloc de brief : vues illisibles (identifiants du catalogue attendus).' };
    }
    vues = brut.vues as string[];
  }
  if (brut.type !== undefined && !(TYPES_RENDU as readonly unknown[]).includes(brut.type)) return { ok: false, erreur: 'Bloc de brief : type de rendu inconnu.' };
  // LOT X9 — bloc SANS brief : seulement « image » + fond (photo de la maison pour une extension).
  const sansBrief = brut.brief === undefined && brut.type === 'image' && brut.fond !== undefined;
  const v: Validation<BriefRendu> | null = sansBrief ? null : validerBrief(brut.brief);
  if (v && !v.ok) return { ok: false, erreur: v.erreur };
  // LOT P2 : fond de l'image (carte sous le devis). Seulement pour une image ; mêmes règles que la base.
  let fond: OptionsFond | undefined;
  if (brut.fond !== undefined) {
    if (brut.type !== 'image') return { ok: false, erreur: 'Bloc de brief : un fond ne se choisit que pour une image.' };
    if (!estObj(brut.fond) || Object.keys(brut.fond).some((k) => !(CLES_FOND as readonly string[]).includes(k))) return { ok: false, erreur: 'Bloc de brief : fond illisible.' };
    const f = validerFond(brut.fond);
    if (!f.ok) return { ok: false, erreur: f.erreur };
    fond = f.valeur;
  }
  return { ok: true, valeur: { brief: v ? v.valeur : null, type: (brut.type as TypeRendu | undefined) ?? null, ...(fond ? { fond } : {}), ...(projet ? { projet } : {}), ...(vues ? { vues } : {}) } };
}

/**
 * VIS-04 — dernier brief projet envoyé dans la conversation (bloc d'un message utilisateur), avec son heure ;
 * `empreinte` : celle d'un devis à retrouver (confirmation). null si aucun.
 */
export async function projetDuFil(depot: DepotStudio, userId: string, conversationId: string, empreinte: string | null = null): Promise<{ projet: ChampsContratBrief; ms: number } | null> {
  if (!depot.briefsMessages) return null;
  let lignes: { texte: string; cree_le: string }[] = [];
  try { lignes = await depot.briefsMessages(userId, conversationId); } catch { return null; }
  for (const l of lignes) {
    const v = briefDuMessage(l.texte);
    const ms = Date.parse(l.cree_le);
    if (v?.ok && v.valeur.projet && Number.isFinite(ms) && (empreinte === null || empreinteChamps(v.valeur.projet) === empreinte)) return { projet: v.valeur.projet, ms };
  }
  return null;
}

/** VIS-04 — résumé lisible du brief projet pour le devis (aucune valeur inventée). */
export function resumeBriefProjetDevis(c: ChampsContratBrief): string {
  const b = c.brief;
  const typos = c.programme?.typologies ?? [];
  const nb = typos.reduce((s, t) => s + t.nombre, 0);
  return [
    b?.gamme ? `gamme ${b.gamme}` : null,
    b?.directionStyle?.titre ? `direction « ${b.directionStyle.titre} »` : null,
    b?.cible ? `cible : ${b.cible}` : null,
    nb ? `${String(nb)} logements visés (${typos.filter((t) => t.nombre > 0).map((t) => `${t.type} × ${String(t.nombre)}`).join(', ')})` : null,
    // VIS-14 (M1) : chaînage sûr (un brief partiel sans `materiaux` / `palette` ne fait plus tomber le devis).
    b?.materiaux?.length ? `matériaux : ${b.materiaux.slice(0, 5).map((m) => m.libelle).join(', ')}` : null,
    b?.palette?.length ? `palette : ${b.palette.slice(0, 4).map((p) => `${p.nom} ${p.hex}`).join(', ')}` : null,
    c.rendu?.saison ? `saison : ${c.rendu.saison}` : null,
  ].filter(Boolean).join(' · ') || 'brief du projet transmis';
}

/** Consigne ajoutée au système quand le message de l'utilisateur porte un bloc de brief (index.ts). */
export function consigneBriefCarte(c: Validation<BriefCarte> | null): string {
  if (!c) return '';
  if (!c.ok) {
    return `BRIEF CRÉATIF : le dernier message contient un bloc de brief REFUSÉ par le serveur (${c.erreur}). ` +
      'Dis-le simplement et propose de refaire les choix dans l’Espace 3D (section habillage) ; ne devine aucune valeur.';
  }
  // Lot fiche-3d : brief choisi dans la fiche « Espace 3D » (bloc SANS type de rendu) — aucun rendu demandé.
  if (!c.valeur.type && c.valeur.brief) {
    return 'HABILLAGE CHOISI dans la fiche du projet (Espace 3D ; dernier message de l’utilisateur) : ' + libelleBrief(c.valeur.brief) + '. ' +
      'Il est enregistré dans la conversation : le serveur le reprendra lui-même au prochain rendu (inutile de le recopier). ' +
      'N’appelle PAS studio_lancer_rendu et ne propose aucun devis, sauf si ce même message demande un rendu ; ' +
      'réponds en une phrase courte qui confirme l’habillage, sans reposer de question d’habillage.';
  }
  // LOT X9 — photo de la maison envoyée (image d'extension) : nouveau devis avec cette photo.
  if (c.valeur.fond && !c.valeur.brief) {
    return 'PHOTO DE LA MAISON ENVOYÉE par l’utilisateur (dernier message, avec son accord) pour l’image de l’extension. ' +
      'Rappelle IMMÉDIATEMENT studio_lancer_rendu (type « image ») pour établir le devis : la photo est lue dans le message (ne recopie ni chemin ni options) ; ' +
      'présente le devis en une ou deux phrases et attends l’accord. Ne promets aucune image : elle n’est montrée que si l’extension est placée avec précision dans la photo.';
  }
  if (c.valeur.vues && c.valeur.type === 'image' && !c.valeur.fond) {
    return `VUES DE L’IMAGE CHOISIES sous le devis (dernier message de l’utilisateur) : ${c.valeur.vues.map((v) => (estVueCatalogue(v) ? libelleCourtVue(v) : v)).join(', ')}. ` +
      'Rappelle IMMÉDIATEMENT studio_lancer_rendu (type « image ») pour établir le NOUVEAU devis : le serveur lit lui-même les vues, ' +
      'l’habillage et le brief du projet dans le message (ne recopie pas les options) ; présente le devis et attends l’accord.';
  }
  if (c.valeur.fond) {
    return `FOND DE L’IMAGE CHOISI sous le devis (dernier message de l’utilisateur) : ${LIBELLES_FOND[fondDe(c.valeur.fond)]}. ` +
      'Rappelle IMMÉDIATEMENT studio_lancer_rendu (type « image ») pour établir le NOUVEAU devis : le serveur lit lui-même le fond et l’habillage ' +
      'dans le message (ne recopie ni chemin de photo ni options) ; présente le devis et attends l’accord.';
  }
  if (!c.valeur.brief) return '';
  return 'BRIEF CRÉATIF VALIDÉ dans l’Espace 3D (section habillage ; dernier message de l’utilisateur) : ' + libelleBrief(c.valeur.brief) + '. ' +
    `Rappelle IMMÉDIATEMENT studio_lancer_rendu${c.valeur.type ? ` (type « ${c.valeur.type} »)` : ''} pour établir le devis : ` +
    'le serveur lit ce brief lui-même dans le message (inutile de le recopier dans `brief`, ne le reformule pas) ; ' +
    'ne repose aucune question d’habillage.';
}

/** Corps de bâtiment de l'aperçu (mètres locaux, x vers l'est, y vers le nord ; angle du grand côté depuis l'est). */
export interface CorpsApercu { cx: number; cy: number; l: number; p: number; a: number; n: number; /** Lot formes-batiment : côtés accolés d'une aile. */ int?: number[] }
const FORMES_AILES: readonly string[] = ['l', 'u', 'cour', 'redans'];
export interface ApercuVolume { corps: CorpsApercu[]; contour: [number, number][] | null }
/** Points du contour de parcelle transmis au plus (aperçu seulement). */
export const APERCU_CONTOUR_MAX = 48;
/** Corps transmis au plus (même plafond que le Studio pour les bâtiments v2). */
export const APERCU_CORPS_MAX = 12;

/**
 * Aperçu du volume préparé pour la carte « Brief créatif » : les MÊMES corps que la vue 3D du
 * Dossier 3D (corpsAffiches), arrondis au décimètre, et le contour de la parcelle (allégé).
 * Aucune donnée inventée : null si le volume n'a pas d'emprise.
 */
export function apercuVolume(volume: unknown): ApercuVolume | null {
  if (!estObj(volume)) return null;
  let corps: ReturnType<typeof corpsAffiches>;
  try { corps = corpsAffiches(volume as unknown as VolumePropose); } catch { return null; }
  const r1 = (x: number) => Math.round(x * 10) / 10;
  // Lot formes-batiment : un bâtiment à ailes (L, U, cour, redans) → une boîte par aile (boitesApercu, même code que la fiche).
  const ailesLisibles = (c: (typeof corps)[number]) => Array.isArray(c.ailes) && c.ailes.length >= 2 && FORMES_AILES.includes(c.formeAiles as string)
    && c.ailes.every((a) => estObj(a) && fini(a.du) && fini(a.dv) && fini(a.lu) && fini(a.lv) && fini(a.niveaux) && a.lu > 0 && a.lv > 0);
  const liste = corps
    .filter((c) => fini(c.centre?.x) && fini(c.centre?.y) && fini(c.largeurM) && fini(c.profondeurM) && fini(c.angleDeg) && fini(c.niveaux) && c.largeurM > 0 && c.profondeurM > 0)
    .flatMap((c) => boitesApercu({ centre: c.centre, angleDeg: c.angleDeg, largeurM: c.largeurM, profondeurM: c.profondeurM, niveaux: c.niveaux,
      ...(ailesLisibles(c) ? { ailes: c.ailes, formeAiles: c.formeAiles } : {}) }))
    .slice(0, APERCU_CORPS_MAX);
  if (!liste.length) return null;
  const brut = Array.isArray(volume.contour) ? (volume.contour as unknown[]).filter((q): q is { x: number; y: number } => estObj(q) && fini(q.x) && fini(q.y)) : [];
  const pas = Math.max(1, Math.ceil(brut.length / APERCU_CONTOUR_MAX));
  const contour = brut.length >= 3 ? brut.filter((_, i) => i % pas === 0).slice(0, APERCU_CONTOUR_MAX).map((q) => [r1(q.x), r1(q.y)] as [number, number]) : null;
  return { corps: liste, contour: contour && contour.length >= 3 ? contour : null };
}

/** Ce que la carte doit savoir des limites du Studio pour CE projet (aucune promesse au-delà). */
export interface LimitesBrief {
  /** Nombre de bâtiments du volume préparé (≥ 2 : l'habillage est appliqué à chacun). */
  batiments: number;
  /** Faux pour une composition de bâtiments nommés A à H : le Studio ne poserait les balcons que sur le premier. */
  balcons: boolean;
  /**
   * Lot brief-formes : vrai si un bâtiment a des ailes (en L, en U, cour fermée, redans). Le Studio couvre
   * alors chaque aile d'un toit à deux pans SÉPARÉ (pas de noue, pignons à la jonction des ailes, faîtages
   * de hauteurs différentes sur une cour — mesuré le 06/11 sur AE0414) : le toit à deux pans n'est pas proposé.
   */
  ailes: boolean;
}

/** Lot brief-formes : un des bâtiments du contrat v2 a-t-il au moins deux ailes ? PUR. */
export function batimentsAAiles(charge: unknown): boolean {
  const bats = estObj(charge) && Array.isArray(charge.batiments) ? charge.batiments : [];
  return bats.some((b) => estObj(b) && Array.isArray(b.ailes) && b.ailes.length >= 2);
}

/** Lot brief-formes : raison du refus du toit à deux pans pour un bâtiment à ailes (même phrase que la carte). */
export const RAISON_PENTE_AILES = 'Toit à deux pans : pas encore disponible pour un bâtiment à ailes (en L, en U, cour fermée, redans) — le Studio couvrirait chaque aile d’un toit séparé, sans noue entre les ailes.';

function limitesPreparation(p: PreparationLue, conversationId: string, origine: string): LimitesBrief {
  const f = ficheDepuisPreparation(p, conversationId, new Date(0).toISOString(), crypto.randomUUID(), origine, null);
  if (!f.ok) return { batiments: 1, balcons: true, ailes: false };
  const charge = f.valeur.charge as { compositionArchitecture?: unknown[]; batiments?: unknown[] };
  const nb = charge.batiments?.length ?? 0;
  return { batiments: Math.max(1, nb), balcons: (charge.compositionArchitecture?.length ?? 0) < 2, ailes: batimentsAAiles(charge) };
}

/** Statistiques GLOBALES et anonymes de la file (aucune donnée d'un autre utilisateur n'est renvoyée). */
export interface StatsFile {
  attente: number;
  plusAncienneAttente: string | null;
  enCours: number;
  /** Dernière écriture du worker (progression d'un rendu en cours ou dernière fin), ISO. */
  derniereActivite: string | null;
}

export type EtatMachine = 'occupee' | 'active_recemment' | 'silencieuse' | 'inconnue';

/** VIS-57 — la plus récente de deux dates ISO lisibles ; null si aucune ne l'est. PUR. */
export function plusRecente(a: string | null, b: string | null): string | null {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (!Number.isFinite(ta)) return Number.isFinite(tb) ? b : null;
  if (!Number.isFinite(tb)) return a;
  return ta >= tb ? a : b;
}

/** État DÉDUIT de la machine de rendu (pas de battement de cœur au repos) — formulé comme une déduction. */
/** VIS-71 — style de façade du projet : le plus récent du thème Matières (traces) et du chat (messages) ; null : aucun. */
export async function styleFacadeDuProjet(depot: DepotStudio, userId: string, conversationId: string, traces: unknown[] | null): Promise<StyleDate | null> {
  const carte = traces ? habillageDesTraces(traces).styleFacade ?? null : null;
  let chat: StyleDate | null = null;
  if (depot.messagesUtilisateur) { try { chat = styleDuChat(await depot.messagesUtilisateur(userId, conversationId)); } catch { chat = null; } }
  return styleFacadeRetenu(carte, chat);
}

/** VIS-71 — phrase de la machine : signal de vie s'il existe, sinon état déduit de la file (jamais d'erreur). */
export async function phraseMachine(depot: Pick<DepotStudio, 'signalMachine'>, stats: StatsFile | null, maintenant: number): Promise<string> {
  let signal: SignalMachine | null = null;
  if (depot.signalMachine) { try { signal = await depot.signalMachine(); } catch { signal = null; } }
  return phraseMachineSignal(signal, maintenant) ?? etatMachine(stats, maintenant).phrase;
}

export function etatMachine(s: StatsFile | null, maintenant: number): { etat: EtatMachine; phrase: string } {
  if (!s) return { etat: 'inconnue', phrase: 'État de la machine de rendu inconnu (file illisible) : le rendu démarrera quand elle prendra le travail.' };
  // VIS-57 — une date absente, illisible ou dans le futur (horloges décalées) n'est JAMAIS convertie en durée : « inconnue ».
  const depuis = (iso: string | null) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) && t <= maintenant + 60_000 ? Math.max(0, maintenant - t) : Number.POSITIVE_INFINITY; };
  const activite = depuis(s.derniereActivite);
  const attente = depuis(s.plusAncienneAttente);
  const duree = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : ms < 172_800_000 ? `${Math.round(ms / 3_600_000)} h` : `${Math.round(ms / 86_400_000)} jours`);
  // Ce que mesure la date : le dernier rendu traité (ou en cours), PAS l'arrêt de la machine (aucun signal au repos).
  const dernierTraite = Number.isFinite(activite) ? `dernier rendu traité ou en cours il y a ${duree(activite)}` : 'aucun rendu traité connu';
  if (s.enCours > 0 && activite <= ACTIVITE_RECENTE_MS) {
    return { etat: 'occupee', phrase: `La machine de rendu est en ligne et occupée (${s.enCours} rendu en cours, ${s.attente} en attente) : un seul rendu à la fois.` };
  }
  if (s.attente > 0 && attente > ATTENTE_SUSPECTE_MS && activite > ATTENTE_SUSPECTE_MS) {
    return { etat: 'silencieuse', phrase: `La machine de rendu ne prend pas les rendus (${s.attente} rendu(s) en attente depuis ${duree(attente)} ; ${dernierTraite}) : elle est probablement éteinte, depuis une durée inconnue (elle n’envoie aucun signal au repos). Le rendu restera EN ATTENTE jusqu’à sa reprise.` };
  }
  if (activite <= ACTIVITE_RECENTE_MS) return { etat: 'active_recemment', phrase: `La machine de rendu a été active il y a ${duree(activite)}.` };
  return { etat: 'inconnue', phrase: `La machine de rendu peut être éteinte ou simplement au repos : elle n’envoie aucun signal quand elle attend (${dernierTraite} — ce n’est pas la durée d’un arrêt). Le rendu démarre dès qu’elle prend le travail.` };
}

// ── Jeton de devis (HMAC-SHA256) ───────────────────────────────────────────

export interface ChargeJeton {
  v: 1;
  id: string;
  u: string;
  t: TypeRendu;
  o: Obj;
  s: { genre: 'version'; conception_id: string; n: number; modele_ref: string } | { genre: 'preparation'; preparation_id: string }
    // LOT G10b — maison neuve du parcours (empreinte du projet : le devis décrit CETTE maison).
    | { genre: 'maison'; idu: string; empreinte: string };
  c: string;
  iat: number;
  exp: number;
  rq: string;
  /** Brief d'habillage validé, forme compacte (encoderBrief) ; absent des devis antérieurs à E1-brief. */
  b?: string;
  /** FINITIONS 18/11 — devis des PLANS SEULS (aucune image) : la fiche du travail portera `plans_seuls: true`. */
  ps?: true;
  /** VIS-04 — empreinte du brief projet du devis (retrouvé dans le fil à la confirmation) ; absent sans brief projet. */
  bp?: string;
  /** VIS-25 lot B — empreinte du bâtiment DESSINÉ du devis (retrouvé dans la conversation à la confirmation). */
  mb?: string;
  /**
   * VIS-46 — empreinte du SCÉNARIO de film du devis (« sf1-… ») : le scénario lui-même n'est pas dans le jeton (taille) ; il
   * est relu à la confirmation (message reçu, sinon blocs ```mimmoza-scenario``` et propositions de la conversation).
   */
  sf?: string;
}

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function cleHmac(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey('raw', new TextEncoder().encode(`studio-devis-v1:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signerJeton(charge: ChargeJeton, secret: string): Promise<string> {
  const corps = b64u(new TextEncoder().encode(jsonCanonique(charge)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await cleHmac(secret), new TextEncoder().encode(corps)));
  return `${corps}.${b64u(sig)}`;
}

export async function lireJeton(jeton: unknown, secret: string): Promise<ChargeJeton | null> {
  if (typeof jeton !== 'string' || jeton.length > 4000) return null;
  const [corps, sig] = jeton.split('.');
  if (!corps || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await cleHmac(secret), deB64u(sig), new TextEncoder().encode(corps));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(deB64u(corps))) as ChargeJeton;
    return c && c.v === 1 && typeof c.id === 'string' && typeof c.u === 'string' ? c : null;
  } catch { return null; }
}

// ── Fiche du travail ───────────────────────────────────────────────────────

export interface PreparationLue {
  id: string;
  conception_id: string | null;
  conversation_id: string | null;
  idu: string;
  empreinte: string;
  entree: unknown;
  volume: unknown;
  resume: unknown;
  cree_le?: string | null;
}

/** Pose du volume unique : même conversion que confirmationRapide.implantationDepuisVolume (rotationContrat). */
export function poseDepuisVolume(v: Pick<VolumePropose, 'emprise'>): { lon: number; lat: number; orientationDeg: number; entryOffsetM: number } | null {
  const e = v.emprise;
  if (!e || !fini(e.centreWgs84.lon) || !fini(e.centreWgs84.lat) || !fini(e.angleDeg)) return null;
  // Lot P9 : orientation de la LONGUEUR (le Studio prend le plus grand côté de « 11 m x 16 m »).
  const axe = e.profondeurM > e.largeurM + 1e-9 ? e.angleDeg + 90 : e.angleDeg;
  return { lon: e.centreWgs84.lon, lat: e.centreWgs84.lat, orientationDeg: rotationContrat(axe), entryOffsetM: 0 };
}

export function titreRendu(draft: JarvisDraft): string {
  const parties = [draft.programme, draft.localisation].map((v) => v?.trim()).filter((v): v is string => Boolean(v));
  const t = (parties.length ? parties.join(' — ') : draft.objectif?.trim() || 'Projet Mimmoza').replace(/\s+/g, ' ');
  return t.length > 120 ? `${t.slice(0, 119)}…` : t;
}

/**
 * Fiche `studio_jobs` d'une 3D préparée : le projet v2 que « Voir en 3D » construirait (même code :
 * ficheStudioDepuisVolume, volumeBatimentsStudio, construireProjetChat), sans relief (le worker le
 * signale : terrain supposé plat) ni pièces jointes.
 */
export function ficheDepuisPreparation(p: PreparationLue, conversationId: string, horodatage: string, sessionId: string, origine: string, brief: BriefRendu | null = null, facadesVoie: readonly FacadeVoieFiche[] | null = null,
  options: {
    /** Lot P9 : façades recopiées dans `charge.site` (contrat photo-rue §2) ; sinon seulement pour poser le volume. */ facadesDansSite?: boolean;
    /** VIS-04 : champs du brief projet (même passage que FilmVisitePanel : construireProjetChat) ; absent → fiche inchangée. */
    briefProjet?: ChampsContratBrief | null;
    /**
     * VIS-22 : description du bâtiment en vigueur (descriptionDuFil). Appliquée seulement si `brief` est bien son habillage
     * (descriptionPourBrief) : toiture remplacée (quatre pans, monopente, mansarde), style basque / normand et ses éléments
     * ajoutés à la commande d'UN bâtiment ; pour plusieurs bâtiments, seule la toiture. Absente → fiche inchangée.
     */
    description?: DescriptionBatiment | null;
    /**
     * VIS-25 lot B : bâtiment DESSINÉ (modèle composé) en vigueur. Joint à la fiche (`modele_batiment`) seulement avec sa
     * description (même habillage) et pour UN bâtiment : la machine de rendu le construit alors À PARTIR DU MODÈLE, ramené
     * à la hauteur retenue par le moteur sur ce terrain (modeleContraint). Plusieurs bâtiments : non joint (dit au devis).
     */
    modele?: ModeleBatiment | null;
    /**
     * VIS-50 : dessin validé retrouvé dans les MESSAGES de la conversation (`dessinDuFil`), pour une 3D préparée sans projet
     * en vigueur enregistré (dessin validé avant VIS-34). Joint comme le projet en vigueur : portée « projet », même avec
     * plusieurs bâtiments préparés, sans condition d'habillage (le dessin REMPLACE le projet préparé, VIS-35).
     */
    dessinConversation?: ModeleBatiment | null;
    /** VIS-50 : empreinte d'un dessin validé mais illisible → `fiche.dessin_attendu` (avertissement en tête du rendu, VIS-35). */
    dessinIntrouvable?: string | null;
  } = {}): Validation<Obj> {
  const decrit = descriptionPourBrief(options.description, brief);
  // VIS-34 : projet en vigueur ENREGISTRÉ avec cette 3D préparée (dessin validé de la conversation) — le serveur le joint
  // lui-même à la fiche, quel que soit l'appelant ; `options.modele` (chemin VIS-25) ne sert plus que de repli.
  // VIS-50 : à défaut, le dessin validé retrouvé dans les messages de la conversation (même règle que le repli client).
  const projetVigueur = lireProjetEnVigueur(p.entree, conversationId)
    ?? (options.dessinConversation ? creerProjetEnVigueur(options.dessinConversation, { portee: PORTEE_DEFAUT, conversationId }) : null);
  // Composition ou plusieurs bâtiments : ni style ni éléments (le Studio les poserait sur le premier bâtiment seulement).
  const decritSansStyle: DescriptionBatiment | null = decrit ? { ...decrit, style: 'contemporain' } : null;
  const entree = (estObj(p.entree) ? p.entree : {}) as Partial<EntreePreparation>;
  const v0 = p.volume as VolumePropose;
  const parcelle = lireParcelle(entree.parcelle, p.idu);
  if (!parcelle || !estObj(p.volume) || !v0.emprise) return { ok: false, erreur: 'La 3D préparée est illisible : relancez la préparation.' };
  const reglesLues: RegleLue[] = Array.isArray(entree.regles) ? entree.regles : [];
  const rv = reglesVolume(reglesLues, entree.gabarit_niveaux ?? null, null);
  // Lot P9 : préparation antérieure au lot (sans `poseVoie`) → posée ici ; une préparation récente est rendue telle quelle.
  const vPose = facadesVoie && facadesVoie.length && !v0.poseVoie ? poserVolumeSurVoie(v0, parcelle.geometrie, facadesVoie, rv).volume : v0;
  // Lot P9 : mention d'une préparation antérieure au lot recalculée avec la règle du moteur (règles toutes estimées → dit).
  const valides = rv.regles.filter(regleValide);
  const v = valides.length && valides.every((r) => r.statut === 'estimee') && vPose.mentionPlu !== MENTION_REGLES_ESTIMEES ? { ...vPose, mentionPlu: MENTION_REGLES_ESTIMEES } : vPose;
  const draft = ficheStudioDepuisVolume(v, { adresse: entree.commune ?? null, reference: p.idu, programme: entree.programme_volume, base: null });
  if (!draft) return { ok: false, erreur: 'Aucun volume à transmettre.' };
  try { exigerPreparation3D(draft); } catch (e) { return { ok: false, erreur: e instanceof Error ? e.message : 'Fiche 3D incomplète.' }; }
  let vb: ReturnType<typeof volumeBatimentsStudio> = null;
  try { vb = volumeBatimentsStudio(v, draft); } catch (e) { return { ok: false, erreur: e instanceof Error ? e.message : 'Trop de bâtiments pour le Studio.' }; }
  const insee = /^\d{5}|^2[AB]\d{3}/.test(p.idu) ? p.idu.slice(0, 5) : null;
  // E1-brief : le brief habille la commande de création (seule entrée interprétée par le Studio
  // quand une commande existe) ; le texte `brief` le reprend à titre informatif.
  const composition = studioComposition(draft)?.map((c) => ({ ...c, commande: commandeAvecDescription(commandeAvecBrief(c.commande, brief, true), decritSansStyle, true) ?? c.commande })) ?? null;
  // Lot P9 : comment la hauteur est comptée (acrotère compris, décision de prudence) et où le volume est posé.
  // VIS-15 : assiette groupée → UNE entrée `parcelles` dont la géométrie est l'UNION (la pose unique du contrat exige une
  // seule parcelle) ; la liste des parcelles et la surface voyagent dans le brief.
  const assietteFiche = assietteDeLaParcelle(entree.parcelle);
  const lignesP9 = [ligneHauteurFiche(v, rv), ...(v.poseVoie ? [v.poseVoie.message] : []),
    ...(assietteFiche && assietteFiche.idus.length > 1 ? [`assiette groupée : ${libelleAssiette(assietteFiche)}`] : [])].join('\n');
  const texteBrief = `${brief ? `${draftBrief(draft)}\nhabillage demandé : ${libelleBrief(brief)}` : draftBrief(draft)}${decrit ? `\nbâtiment décrit : ${phraseDescription(decrit)}` : ''}\n${lignesP9}`;
  const construit = construireProjetChat({
    conversationId, etudeId: null, sessionId, origine, retourUrl: null, revision: 0, horodatage,
    parcelles: [{ id: p.idu, feature: { type: 'Feature', properties: { id: p.idu, ...(insee ? { code_insee: insee } : {}) }, geometry: parcelle.geometrie } }],
    communeInsee: insee, adresse: entree.commune ?? null, pointAdresse: null, relief: null,
    implantation: vb ? null : poseDepuisVolume(v),
    brief: texteBrief, commandeArchitecture: composition ? null : commandeAvecDescription(commandeAvecBrief(studioCommand(draft), brief), decrit, true),
    compositionArchitecture: composition, volumeAiles: studioSegmentedVolume(draft),
    batiments: vb?.batiments ?? null, programmeVolume: vb,
    briefProjet: options.briefProjet ?? null,
  });
  if (!construit.ok) return { ok: false, erreur: `Projet Studio refusé par le contrat v2 : ${construit.erreur}` };
  // E1-rendu : plusieurs bâtiments → la commande est retirée par le worker ; l'habillage voyage à part.
  const multi = (vb?.batiments.length ?? 0) > 0;
  // LOT P2 — contrat CONTRAT-PHOTO-RUE.md §2 : `charge.site.facadesVoie` (côté voie déduit du cadastre) ; ABSENT si
  // non identifié (jamais une façade devinée). Ajouté après la validation du contrat v2 (clé lue par la machine de rendu).
  // Lot P9 : règles PLU de la conception dans `charge.regles` (source + statut lue / estimée), validées par le contrat v2.
  const regles = reglesFicheDepuisReglesLues(reglesLues);
  let projet = construit.projet;
  if (regles.length) {
    const lu = validerProjet({ ...construit.projet, regles });
    if (!lu.ok) return { ok: false, erreur: `Règles PLU refusées par le contrat v2 : ${'erreur' in lu ? lu.erreur : 'raison inconnue'}` };
    projet = lu.projet;
  }
  const charge = facadesVoie && facadesVoie.length && options.facadesDansSite !== false
    ? { ...projet, site: { ...projet.site, facadesVoie: facadesVoie.map((f) => ({ ...f, debut: [...f.debut], fin: [...f.fin] })) } }
    : projet;
  return { ok: true, valeur: {
    // VIS-34 : le titre du rendu est celui du PROJET EN VIGUEUR (le dessin), jamais « 12 logements » d'un programme remplacé.
    version: 1, charge, draft, titre: projetVigueur && projetVigueur.portee === 'projet' ? `${projetVigueur.nom}${entree.commune ? ` — ${entree.commune}` : ''}`.slice(0, 120) : titreRendu(draft),
    conversation_id: conversationId, origine: 'mimmo', preparation_id: p.id,
    ...(brief ? { brief_rendu: brief } : {}),
    ...(brief && multi ? { habillage_batiments: (() => { const h = habillageBatiments(brief); return { ...h, clauses: clausesHabillageAvecDescription(h.clauses, decrit) }; })() } : {}),
    // VIS-22 : la description voyage aussi telle quelle (la machine de rendu journalise ce qui n'est pas encore reproduit).
    ...(decrit ? { description_batiment: decrit } : {}),
    // VIS-25 lot B : le bâtiment DESSINÉ (un bâtiment seul, chemin commande) : la machine de rendu le construit à partir du modèle.
    // VIS-34 : source ENREGISTRÉE d'abord (dessin de la préparation, avec sa PORTÉE : 'projet' = il remplace tout, 'batiment' =
    // un seul bâtiment — appliquée par la machine de rendu, VIS-35), même avec plusieurs bâtiments préparés ; à défaut le
    // dessin retrouvé dans le fil (repli VIS-25 : un bâtiment seul, portée « projet »).
    ...(projetVigueur ? (() => {
      const c = modeleContraint(projetVigueur.modele, v.niveaux);
      return {
        modele_batiment: { v: 1, empreinte: projetVigueur.empreinte, modele: c.modele, portee: projetVigueur.portee, nom: projetVigueur.nom, ...(c.notes.length ? { notes: c.notes } : {}) },
        projet_en_vigueur: rappelProjetFiche(projetVigueur),
      };
    })() : decrit && options.modele && !multi && !composition ? (() => {
      const c = modeleContraint(options.modele, v.niveaux);
      return { modele_batiment: { v: 1, empreinte: empreinteModele(options.modele), modele: c.modele, portee: PORTEE_DEFAUT, ...(c.notes.length ? { notes: c.notes } : {}) } };
    })() : options.dessinIntrouvable ? { dessin_attendu: { empreinte: options.dessinIntrouvable } } : {}),
    // Lot brief-unifié : bâtiment seul ou composition nommée — clauses et balcons sont déjà dans la commande ;
    // seuls les DÉTAILS (garde-corps, menuiseries, soubassement) voyagent à part, posés par le worker (scene.mts).
    ...(brief && !multi && detailsHabillage(brief) ? { habillage_batiments: { clauses: [], balcons: null, details: detailsHabillage(brief) } } : {}),
  } };
}

// =============================================================
// 5. Accès aux données (injecté)
// =============================================================

export interface TravailLu {
  id: string;
  conversation_id: string | null;
  type: string;
  statut: string;
  progression: number;
  etape: string | null;
  resultat: unknown;
  elements_omis: unknown;
  erreur: string | null;
  cree_le: string;
  demarre_le: string | null;
  termine_le: string | null;
}

export interface DepotStudio {
  /** VIS-15 : `missionId` = conception produite par cette mission ; `idu` cherche aussi dans les assiettes groupées. */
  conception(userId: string, q: { id?: string | null; idu?: string | null; missionId?: string | null }): Promise<ConceptionLue | null>;
  derniereVersion(userId: string, conceptionId: string): Promise<{ n: number; modele_ref: string } | null>;
  /** Upsert idempotent par (user_id, empreinte) ; renvoie l'id. */
  enregistrerPreparation(userId: string, ligne: Omit<PreparationLue, 'id' | 'cree_le'> & { origine: 'chat' | 'mission'; version_calcul: string }): Promise<string>;
  preparation(userId: string, q: { id?: string | null; conceptionId?: string | null; conversationId?: string | null }): Promise<PreparationLue | null>;
  /** _studio_job_options_valides(type, options) : true / false ; null si la base n'a pas pu répondre. */
  typeRenduAutorise(type: TypeRendu, options: Obj): Promise<boolean | null>;
  statsFile(): Promise<StatsFile | null>;
  /**
   * VIS-71 — signal de vie de la machine de rendu (rpc `studio_machine_etat`, migration VIS-60) ; null : pas de signal
   * (migration non appliquée, worker pas rebranché, lecture en panne) → phrase déduite de la file. Facultatif.
   */
  signalMachine?(): Promise<SignalMachine | null>;
  /**
   * VIS-71 — derniers messages de l'utilisateur dans la conversation (texte, date), plus récents d'abord, pour y relire une
   * demande de style de façade. Facultatif ; erreur → [] (aucun style deviné).
   */
  messagesUtilisateur?(userId: string, conversationId: string): Promise<{ texte: string; cree_le: string }[]>;
  /**
   * VIS-57 — traces « Habiller le projet » de la conversation (`copilot_action_runs.params`, origine mimmoza-habillage),
   * plus récentes d'abord. null : lecture impossible (la garde ne bloque pas sur une panne). Facultatif : anciens dépôts, tests.
   */
  habillageTraces?(userId: string, conversationId: string): Promise<unknown[] | null>;
  /** VIS-57 — première ligne de la cause technique du dernier échec d'un travail (client_errors) ; null : inconnue. Facultatif. */
  causeEchec?(jobId: string): Promise<string | null>;
  travauxActifs(userId: string): Promise<number>;
  travailParDevis(userId: string, devisId: string): Promise<TravailLu | null>;
  /**
   * Jetons des devis déjà présentés dans la conversation (sorties de studio_lancer_rendu
   * enregistrées dans copilot_tool_calls), du plus récent au plus ancien. Ces lignes ne sont
   * écrites qu'en fin de requête : un devis de la requête en cours n'y figure jamais.
   * Erreur de lecture → [] (on retombe sur le jeton fourni par le modèle).
   */
  jetonsDevis(userId: string, conversationId: string): Promise<string[]>;
  /**
   * E1-brief : la question groupée du brief a-t-elle déjà été posée dans la conversation (sortie
   * `data.brief_requis` de studio_lancer_rendu dans copilot_tool_calls, requêtes précédentes) ?
   * Erreur de lecture → false (on repose la question plutôt que d'imposer des valeurs).
   */
  questionBriefPosee(userId: string, conversationId: string): Promise<boolean>;
  /**
   * Lot fiche-3d : messages UTILISATEUR récents de la conversation qui portent un bloc ```mimmoza-brief```
   * (carte « Brief créatif » ou fiche « Espace 3D »), du plus récent au plus ancien. Relus par
   * briefDuMessage : le brief choisi dans la fiche, sans rendu, est repris au rendu suivant.
   * Facultatif (anciens dépôts) ; erreur de lecture → [].
   */
  briefsMessages?(userId: string, conversationId: string): Promise<{ texte: string; cree_le: string }[]>;
  /** Insertion SOUS L'IDENTITÉ de l'utilisateur (RLS) ; lève une Error portant le message Postgres. */
  insererTravail(userId: string, ligne: { conversation_id: string; type: TypeRendu; fiche: Obj; options: Obj }): Promise<TravailLu>;
  travail(userId: string, q: { id?: string | null; conversationId?: string | null }): Promise<TravailLu | null>;
  /** Nombre de travaux en attente créés avant `creeLe` (toute la file, anonyme). */
  positionFile(creeLe: string): Promise<number | null>;
  urlSigneeRendu(chemin: string, secondes: number): Promise<string | null>;
  /**
   * LOT P2 — photos de rue sous Licence Ouverte (Panoramax, instance IGN) à 60 m au plus du contour.
   * Facultatif (dépôt de test) ; ne lève jamais (échec → `{ ok: false, raison }`, couverture « non vérifiée »).
   */
  couverturePhotoRue?(contour: LonLat[]): Promise<ResultatCouverture>;
  /**
   * LOT X3 — sorties `data` des appels du parcours « extension de maison » de la conversation (copilot_tool_calls),
   * du plus récent au plus ancien. Facultatif (dépôt de test) ; erreur de lecture → [].
   */
  sortiesExtension?(userId: string, conversationId: string): Promise<Record<string, unknown>[]>;
  /**
   * LOT G7 — options du dernier rendu d'IMAGE de la conversation (fond, photo, calage validé) : une variante d'extension
   * garde la même photo et le même placement. Facultatif (dépôt de test) ; erreur de lecture → null.
   */
  optionsDernierRenduImage?(userId: string, conversationId: string): Promise<Record<string, unknown> | null>;
  /** LOT G10b — sorties `data` du parcours « maison neuve » de la conversation (plus récent d'abord) ; erreur → []. */
  sortiesMaison?(userId: string, conversationId: string): Promise<Record<string, unknown>[]>;
  /** LOT G10b — dernier parcours de la conversation (extension ou maison neuve) ; null si aucun. */
  dernierParcours?(userId: string, conversationId: string): Promise<'extension_maison' | 'maison_neuve' | null>;
  /**
   * VIS-25 lot B — sorties des outils « dessiner » / « retoucher le bâtiment » de la conversation (copilot_tool_calls),
   * plus récentes d'abord ; le modèle y est revalidé à la lecture. Facultatif (dépôt de test) ; erreur → [].
   */
  sortiesModele?(userId: string, conversationId: string): Promise<unknown[]>;
  /**
   * BRANCHEMENTS-CHAT-1 — traces du Studio de la conversation pour UNE commande (`copilot_action_runs`, origine studio,
   * `params.commande`), plus récentes d'abord : compte rendu des plans d'architecte (version « pd1-… »), plan de visite
   * validé (PONT-VISITE-1). null : lecture impossible. Facultatif (anciens dépôts, tests).
   */
  tracesCommandeStudio?(userId: string, conversationId: string, commande: string, limite: number): Promise<TraceLue[] | null>;
}

export interface EnvStudio {
  /** Utilisateur du JWT vérifié (chat) ou de la mission ; jamais une valeur du modèle. */
  userId: string | null;
  /** INTEGRATION-7 : COPILOT_COMMANDE_IMAGES=actif (lu par index.ts) → le devis d'un aperçu d'image annonce la commande payante. */
  commandeImages?: boolean;
  depot: DepotStudio;
  /** Secret HMAC des devis ; null = rendus indisponibles. */
  secret: string | null;
  /** Identifiant de la requête HTTP en cours (un message utilisateur = une requête). */
  requete: string;
  conversationId: string | null;
  origine: string;
  /** Vrai en mission (aucun rendu possible). */
  mission?: boolean;
  /** Mission : conception déjà en mémoire (évite une relecture). */
  conception?: ConceptionLue | null;
  maintenant?: () => number;
  /**
   * Brief validé dans la carte « Brief créatif » : lu par index.ts dans le message REÇU de
   * l'utilisateur (briefDuMessage), jamais fourni par le modèle. Prioritaire sur `input.brief`.
   */
  briefCarte?: Validation<BriefCarte> | null;
  /**
   * VIS-18b — fond de l'image choisi dans l'étape 6 du parcours (instantané de l'écran, relu par index.ts avec
   * `fondDuParcours`, jamais par le modèle) : repris par le devis d'une IMAGE quand ni la carte ni la demande ne fixent
   * de fond ; revalidé avec le compte (dossier de la photo) par validerOptionsRendu, comme tout fond.
   */
  fondParcours?: OptionsFond | null;
  /**
   * Lot formes-batiment : forme choisie dans la fiche « Espace 3D » (bloc ```mimmoza-forme``` du message REÇU,
   * relu par index.ts avec formeDuMessage), jamais fournie par le modèle. Prioritaire sur `input.forme`.
   */
  formeCarte?: Validation<SaisieDimensions> | null;
  /**
   * VIS-22 : description du bâtiment validée dans la carte « Votre bâtiment » (bloc ```mimmoza-batiment``` du message REÇU,
   * relu par index.ts avec descriptionDuMessage), jamais fournie par le modèle. Donne la forme et les niveaux demandés
   * au moteur quand ni la fiche (`formeCarte`) ni la demande (`input.forme`) ne les fixent.
   */
  batimentCarte?: ValidationDescription | null;
  /**
   * VIS-25 lot B : référence (empreinte) du bâtiment DESSINÉ portée par le message du bouton « Reproduire en 3D »
   * (bloc ```mimmoza-modele-ref```, relu par index.ts), jamais fournie par le modèle.
   */
  modeleCarte?: ReferenceModele | null;
  /**
   * VIS-34 : portée choisie par l'utilisateur pour son dessin (« Ce dessin remplace tout le projet » / « Il remplace un
   * seul bâtiment »), relue par index.ts dans le message REÇU (porteeDuMessage), jamais fournie par le modèle.
   */
  porteeCarte?: PorteeDessin | null;
  /**
   * VIS-46 — bloc ```mimmoza-scenario``` du message REÇU (carte « Scénario du film », relu par index.ts avec lireBlocScenario),
   * jamais fourni par le modèle. Action « lancer » = clic « Valider et lancer le film » : accord ET prix acceptés par ce clic
   * (devis puis lancement dans le même tour, sans seconde question ; un seul travail par scénario + projet).
   */
  scenarioCarte?: { ok: true; valeur: BlocScenario } | { ok: false; erreurs: string[] } | null;
  /** VIS-46 — lecture des scénarios de la conversation (facultatif : anciens dépôts, tests). */
  depotFilms?: DepotFilms | null;
  /**
   * BRANCHEMENTS-CHAT-1 — COPILOT_CHAINE_RENDUS=actif (lu par index.ts) : version des plans, plan de visite et séquence du
   * film jointes aux travaux lancés par le chat. Absent (défaut) : lancement STRICTEMENT identique à avant.
   */
  chaineRendus?: boolean;
}

/** Identifiant stable de la requête : le même objet de contexte est passé à chaque outil d'une requête. */
const REQUETES = new WeakMap<object, string>();
export function idRequete(ctx: unknown): string {
  if (!ctx || typeof ctx !== 'object') return crypto.randomUUID();
  let id = REQUETES.get(ctx);
  if (!id) { id = crypto.randomUUID(); REQUETES.set(ctx, id); }
  return id;
}

// ── Lot choix-cliquables : la question d'habillage n'est JAMAIS posée par le modèle ─────────────
// Incident du 06/11/2026 : après studio_preparer_3d, le modèle a écrit lui-même « Façade : enduit clair,
// brique… ? Balcons : … ? » sans appeler studio_lancer_rendu — la carte « Brief créatif » (sortie
// brief_requis de l'outil) n'est donc jamais apparue.

/** Consigne ajoutée au système quand les outils Studio sont proposés au tour (index.ts). */
export const CONSIGNE_RENDU_STUDIO =
  'RENDUS STUDIO — HABILLAGE : ne pose JAMAIS toi-même la question d’habillage (façade, ouvertures, balcons ou loggias, attique, ' +
  'rez-de-chaussée, ambiance), ni en texte ni en bloc mimmoza-choix. Dès que l’utilisateur demande un rendu (film, visite 360°, image), ' +
  'appelle studio_lancer_rendu dans le même tour (après studio_preparer_3d si la 3D n’est pas encore préparée), sans `brief` sauf si ' +
  'ses choix d’habillage sont déjà écrits dans son message : c’est l’outil qui ouvre la carte « Brief créatif » dans l’Espace 3D (ou reprend l’habillage ' +
  'déjà choisi) puis le devis. Seul le TYPE de rendu peut se demander, s’il n’est pas précisé (bloc mimmoza-choix : Film, Visite 360°, Image).';

// VIS-16 : la plaquette (pack de visuels de commercialisation) est une demande de rendu image.
const RE_RENDU_TYPE = /(^|[^\p{L}])(films?|vid[ée]os?|visites?\s+(?:virtuelles?|immersives?|360|3\s?d)|360\s?°|image\s+photo|images\s+photo|photo-?r[ée]alis\p{L}*|plaquettes?|visuels?\s+de\s+commercialisation)(?![\p{L}])/iu;
const RE_RENDU_NIE = /(^|[^\p{L}])(pas|sans|aucun|aucune|ni)\s+(?:de\s+|d['’]\s*|la\s+|le\s+|l['’]\s*)?(films?|vid[ée]os?|visites?|images?|rendus?)(?![\p{L}])/iu;

/** Le message demande-t-il un rendu d'un TYPE précis (film, vidéo, visite virtuelle / 360°, image photoréaliste) ? */
export function renduTypeDemande(texte: string): boolean {
  if (!texte) return false;
  return RE_RENDU_TYPE.test(texte) && !RE_RENDU_NIE.test(texte);
}

/**
 * Garde-fou serveur (index.ts) : après une préparation 3D RÉUSSIE dans cette requête, si l'utilisateur a demandé
 * un rendu typé et que studio_lancer_rendu n'a pas encore été appelé, le tour suivant est IMPOSÉ sur cet outil
 * (tool_choice) — le modèle ne peut plus écrire la question d'habillage à sa place. Une seule fois par requête.
 * Rien n'est lancé ni chiffré par ce seul appel : sans brief, l'outil renvoie la carte « Brief créatif » ;
 * avec un brief connu, un DEVIS (le lancement exige toujours un accord dans un tour suivant).
 */
export function doitForcerLancerRendu(p: {
  texteUtilisateur: string;
  appels: readonly { name: string; status?: string }[];
  outilDisponible: boolean;
  dejaForce: boolean;
  briefCarte: boolean;
}): boolean {
  if (!p.outilDisponible || p.dejaForce || p.briefCarte) return false;
  if (!renduTypeDemande(p.texteUtilisateur)) return false;
  if (p.appels.some((a) => a.name === 'studio_lancer_rendu')) return false;
  return p.appels.some((a) => a.name === 'studio_preparer_3d' && a.status === 'success');
}

/** Les outils Studio méritent-ils d'être proposés à ce tour ? (dernier message utilisateur, dernière réponse) */
export function studioPertinent(textes: readonly string[]): boolean {
  const RE = /\b(3\s?d|studio|maquette|volume|implantation|rendu|rendus|image|images|film|vid[ée]o|visite|360|perspective|photor[ée]alist|plaquette)/i;
  return textes.some((t) => RE.test(t ?? ''));
}

// =============================================================
// 6. Exécution des outils
// =============================================================

function erreur(message: string, status: ResultatOutil['status'] = 'error'): ResultatOutil {
  return { status, source: SOURCE_STUDIO, message };
}

export async function executerOutilStudio(nom: string, input: Obj, env: EnvStudio): Promise<ResultatOutil | null> {
  if (!['studio_preparer_3d', 'studio_lancer_rendu', 'studio_etat_rendu'].includes(nom)) return null;
  if (!env.userId) return erreur("Session requise : l'utilisateur n'est pas authentifié. Ne prétends pas que l'action a été faite.");
  try {
    if (nom === 'studio_preparer_3d') return await preparer3D(input, env);
    if (env.mission) return erreur('Les rendus ne se lancent jamais depuis une mission : proposez-les dans le chat (accord explicite requis).');
    if (nom === 'studio_lancer_rendu') return await lancerRendu(input, env);
    return await etatRendu(input, env);
  } catch (e) {
    return erreur(`Service Studio indisponible : ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`);
  }
}

/** VIS-15 : action directe (sans tour de chat) du bouton « Ouvrir mon projet en 3D ». */
export const ACTION_PREPARER_3D_CONCEPTION = 'preparer_3d_conception';

/**
 * VIS-15 — prépare la 3D de la conception d'une mission (ou d'une conception désignée) SANS appel au modèle : même
 * outil, même moteur déterministe, aucun jeton. Le front relit ensuite la préparation et ouvre le Studio par le
 * parcours existant « Voir en 3D » (comme « Ouvrir la 3D préparée »).
 */
export async function preparer3DDirect(corps: Obj, env: EnvStudio): Promise<ResultatOutil> {
  const missionId = estUuid(corps.mission_id) ? corps.mission_id : null;
  const conceptionId = estUuid(corps.conception_id) ? corps.conception_id : null;
  if (!missionId && !conceptionId) return erreur('Mission ou conception à préparer non désignée.');
  const parcelles = idusDeLaDemande({ parcel_ids: Array.isArray(corps.parcel_ids) ? corps.parcel_ids : [] });
  return (await executerOutilStudio('studio_preparer_3d', {
    ...(conceptionId ? { conception_id: conceptionId } : { mission_id: missionId }),
    ...(parcelles.length ? { parcel_ids: parcelles } : {}),
  }, env)) ?? erreur('Préparation 3D indisponible.');
}

async function resoudreConception(input: Obj, env: EnvStudio): Promise<ConceptionLue | null> {
  if (env.conception) return env.conception;
  const id = estUuid(input.conception_id) ? input.conception_id : null;
  // VIS-15 : conception produite par une mission (bouton « Ouvrir mon projet en 3D »).
  if (!id && estUuid(input.mission_id)) return await env.depot.conception(env.userId!, { missionId: input.mission_id });
  // VIS-15 : parcelle principale = première parcelle demandée (idu, parcel_ids, ou « A+B » écrit dans conception_id).
  const idu = idusDemandees(input)[0] ?? null;
  return await env.depot.conception(env.userId!, { id, idu: idu && RE_IDU.test(idu) ? idu : null });
}

/** VIS-15 : parcelles désignées par l'entrée de l'outil (idu, parcel_ids, idus ; conception_id non-uuid « A+B » lu aussi). */
export function idusDemandees(input: Obj): string[] {
  return idusDeLaDemande({ ...input, ...(typeof input.conception_id === 'string' && !estUuid(input.conception_id) ? { assiette: input.conception_id } : {}) });
}

/** VIS-15 : ligne légère d'agent_conceptions (choix d'une conception par parcelle, assiettes comprises). */
export interface LigneConceptionLegere { id: string; idu: string | null; maj_le?: string | null; assiette?: unknown }

/**
 * VIS-15 : conception la plus récente (lignes déjà triées) qui couvre TOUTES les parcelles demandées ; à défaut, la plus
 * récente qui en couvre au moins une (preparer3D dira alors qu'elle ne couvre pas l'assiette). null si aucune.
 */
export function choisirConception(lignes: readonly LigneConceptionLegere[], idus: readonly string[]): string | null {
  const couvre = (l: LigneConceptionLegere) => idusDeLaConception({ idu: l.idu, parcelle: { assiette: l.assiette } });
  return lignes.find((l) => idus.every((i) => couvre(l).includes(i)))?.id
    ?? lignes.find((l) => idus.some((i) => couvre(l).includes(i)))?.id ?? null;
}

/** VIS-15 : phrase claire quand aucune conception n'existe (au lieu d'une carte technique « Aucun résultat »). */
export function messageSansConception(idus: readonly string[]): string {
  const cible = idus.length > 1 ? `l’assiette ${idus.join(' + ')}` : idus.length === 1 ? `la parcelle ${idus[0]}` : 'ce projet';
  return `PAS ENCORE DE CONCEPTION pour ${cible} : la 3D se prépare à partir d’une conception (parcelle, règles PLU, programme), ` +
    'qui n’a pas encore été faite. Dis-le en UNE phrase simple, sans parler d’outil ni d’erreur, puis propose la mission de ' +
    'conception (proposer_mission, type « conception »' + (idus.length > 1 ? `, criteres.parcel_ids = [${idus.map((i) => `"${i}"`).join(', ')}]` : '') + ').';
}

/**
 * VIS-15 : la conception trouvée ne couvre pas toutes les parcelles demandées (Ascain : conception sur AI0001 seule,
 * 66 m², pour une assiette AI0001 + AI0002) → aucune 3D, la raison est dite. null si elle les couvre.
 */
export function messageAssietteNonCouverte(c: Pick<ConceptionLue, 'idu' | 'parcelle'>, demandees: readonly string[]): string | null {
  if (demandees.length < 2) return null;
  const couvertes = idusDeLaConception(c);
  const manquantes = demandees.filter((i) => !couvertes.includes(i));
  if (!manquantes.length) return null;
  const surf = estObj(c.parcelle) && fini(c.parcelle.surface_m2) ? ` (${Math.round(c.parcelle.surface_m2).toLocaleString('fr-FR')} m²)` : '';
  return `AUCUNE 3D PRÉPARÉE : la conception enregistrée porte sur ${couvertes.join(' + ')}${surf}, pas sur l’assiette groupée ${demandees.join(' + ')} ` +
    `(manque ${manquantes.join(', ')}). Une 3D sur cette seule surface serait fausse. Dis-le en une phrase et propose une mission de conception ` +
    `sur l’assiette groupée (proposer_mission, type « conception », criteres.parcel_ids = [${demandees.map((i) => `"${i}"`).join(', ')}]).`;
}

/**
 * LOT X10 — l'extension du parcours n'a pas été PLACÉE (refus affiché) : aucune 3D ni aucun rendu (essai du 17/11 :
 * « Je lance la préparation de la maquette 3D » alors que le placement était refusé).
 */
export const MESSAGE_EXTENSION_NON_PLACEE =
  'RIEN N’A ÉTÉ LANCÉ. Cette conversation porte un projet d’EXTENSION dont le placement a été REFUSÉ (raisons affichées dans le parcours) : ' +
  'il n’y a encore rien à préparer ni à rendre. N’annonce aucune préparation, maquette ni image ; dis en une phrase que l’extension doit d’abord ' +
  'être placée (en changeant ses dimensions ou son côté, ou en indiquant le côté de la rue si c’est demandé).';

/** LOT X10 — extension placée, mais la parcelle n'a pas de dossier dans Mimmoza (aucune conception) : rien n'est préparé. */
export const MESSAGE_EXTENSION_SANS_DOSSIER =
  'RIEN N’A ÉTÉ LANCÉ. L’image d’une extension a besoin du dossier de la parcelle dans Mimmoza (contour, parcelles voisines, règles), ' +
  'qui n’existe pas encore pour cette parcelle. Dis-le en une phrase, sans parler de maquette ni de 3D, et propose de lancer l’étude de la parcelle ' +
  '(mission de conception) ; n’annonce aucune image.';

async function preparer3D(input: Obj, env: EnvStudio): Promise<ResultatOutil> {
  // LOT G10b — maison neuve du parcours : aucune 3D préparée (jamais un volume d'immeuble présenté au client).
  // 23/11 : conception d'une MISSION désignée (bouton « Ouvrir mon projet en 3D » / étape 3 « Préparer ») — la 3D demandée
  // est celle de cette conception, même si la conversation a porté plus tôt un parcours d'extension ou de maison neuve
  // (Ascain a7cca310 : extension refusée le 17/11, conception collective terminée le 23/11 → « RIEN N'A ÉTÉ LANCÉ »).
  const conceptionDesignee = estUuid(input.mission_id);
  if (!conceptionDesignee && !env.mission && env.userId && await maisonDeLaConversation(env, env.userId)) return erreur(MESSAGE_MAISON_SANS_3D, 'partial');
  // LOT X10 — conversation d'EXTENSION : la 3D préparée n'est que le SUPPORT DE PARCELLE de l'image (la machine de rendu
  // dessine la maison conservée et l'extension du parcours) ; jamais un immeuble ni des logements présentés au client.
  const ext = !conceptionDesignee && !env.mission && env.userId ? await projetExtensionConversation(env, env.userId) : null;
  if (ext && !ext.placee) return erreur(MESSAGE_EXTENSION_NON_PLACEE, 'partial');
  // LOT G3 — extension : sans parcelle désignée, d'abord le dossier de la parcelle du parcours d'extension (et non le
  // dossier le plus récent du compte).
  const iduExt = ext && !estUuid(input.conception_id) && typeof input.idu !== 'string' ? await iduExtensionConversation(env, env.userId!) : null;
  // (Sans dossier pour la parcelle du parcours : comportement antérieur inchangé.)
  const c0 = (iduExt ? await resoudreConception({ ...input, idu: iduExt }, env) : null) ?? await resoudreConception(input, env);
  if (!c0 && ext) return erreur(MESSAGE_EXTENSION_SANS_DOSSIER, 'partial');
  if (!c0) return erreur(messageSansConception(idusDemandees(input)), 'not_found');
  // FAISA-SUITE-1 (F-4, interrupteur COPILOT_VARIANTE_RETENUE ; éteint ou sans variante : `c` EST `c0`) : la variante
  // retenue (posée par le serveur) devient le programme de CE calcul ; jamais pour une extension.
  const vr = ext ? { conception: c0, note: null } : conceptionAvecVarianteRetenue(c0, input);
  const c = vr.conception;
  // VIS-15 : assiette groupée demandée mais conception sur une partie seulement → rien n'est préparé.
  { const nonCouverte = messageAssietteNonCouverte(c, idusDemandees(input)); if (nonCouverte) return erreur(nonCouverte, 'partial'); }
  // Lot formes-batiment : forme choisie dans la fiche (bloc du message, relu par index.ts) ou paramètre `forme`.
  const carte = env.formeCarte ?? null;
  if (carte && !carte.ok) return erreur(`Forme choisie dans la fiche refusée : ${carte.erreur}`, 'partial');
  const formeVoulue = typeof input.forme === 'string' && (input.forme === 'auto' || FORMES.some((f) => f.valeur === input.forme)) ? input.forme as Forme | 'auto' : null;
  // VIS-22 : description du bâtiment (carte « Votre bâtiment » de ce message, sinon celle en vigueur dans la conversation) :
  // elle DEMANDE une forme et des niveaux au moteur, qui garde la main (terrain, règles, gabarit). La fiche (`formeCarte`)
  // et une forme demandée en texte (`input.forme`) passent avant. Jamais pour une extension (aucun bâtiment neuf).
  const batiment = env.batimentCarte ?? null;
  if (batiment && !batiment.ok) return erreur(`Description du bâtiment refusée : ${batiment.erreur}`, 'partial');
  const description = ext || carte?.ok ? null : batiment?.ok ? batiment.valeur
    : env.userId && env.conversationId ? (await descriptionDuFil(env.depot, env.userId, env.conversationId))?.description ?? null : null;
  const demande = description ? versForme(description) : null;
  const formeDecrite = demande?.forme && !formeVoulue ? demande.forme : null;
  // VIS-25 lot B : bâtiment DESSINÉ (référence du message, sinon celui en vigueur dans la conversation) — jamais pour une
  // extension ni avec une forme choisie dans la fiche. Il n'est pas « préparé » ici : ses écarts avec le volume du moteur sont DITS.
  const refModele = env.modeleCarte ?? null;
  let modeleDecrit: ModeleBatiment | null = null;
  let noteModele: string | null = null;
  if (description && !ext && !carte?.ok && env.userId && env.conversationId && !env.mission) {
    if (refModele?.ok) {
      modeleDecrit = await modeleParEmpreinte(depotModeleDe(env.depot), env.userId, env.conversationId, refModele.empreinte);
      if (!modeleDecrit) noteModele = 'Le bâtiment dessiné n’a pas été retrouvé dans la conversation : seule sa description (forme, hauteur, habillage) est appliquée.';
    } else if (!batiment) modeleDecrit = (await modeleDuFil(env.depot, env.userId, env.conversationId))?.modele ?? null;
  }
  // VIS-34 — PROJET EN VIGUEUR déjà enregistré avec la dernière 3D préparée de la conversation : le dessin RESTE le projet
  // (action directe « Préparer », nouvel habillage, autre onglet…) tant qu'aucune autre forme n'est choisie (fiche, forme
  // demandée, nouvelle description). Sa portée choisie est gardée : la question n'est jamais posée deux fois.
  let projetPrecedent: ProjetEnVigueur | null = null;
  let batimentsPrecedents = 0;
  if (!ext && !env.mission && env.userId && env.conversationId) {
    try {
      const prec = await env.depot.preparation(env.userId, { conversationId: env.conversationId });
      projetPrecedent = prec ? lireProjetEnVigueur(prec.entree, env.conversationId) : null;
      const r = prec && estObj(prec.resume) ? prec.resume : null;
      batimentsPrecedents = projetPrecedent ? lireResumeProjet(r)?.batiments_moteur ?? 0 : r && fini(r.batiments) ? r.batiments : 0;
    } catch { /* lecture facultative : sans elle, portée par défaut */ }
  }
  if (!modeleDecrit && !noteModele && projetPrecedent && !carte?.ok && !formeVoulue && !batiment && !refModele) modeleDecrit = projetPrecedent.modele;
  const porteeDessin: PorteeDessin = modeleDecrit ? (env.porteeCarte ?? (projetPrecedent?.portee_choisie ? projetPrecedent.portee : PORTEE_DEFAUT)) : PORTEE_DEFAUT;
  let noteForme: string | null = null;
  // VIS-26 lot D : la 3D préparée SUIT le dessin — plan du volume principal et hauteur, plafonnés par le moteur.
  const dessin = modeleDecrit ? dimensionsDessin(modeleDecrit) : null;
  const niveauxDemandes = dessin?.niveaux ?? demande?.niveaux ?? null;
  const planDessin = dessin ? { dessin: { largeurM: dessin.largeurM, profondeurM: dessin.profondeurM } } : {};
  let p = await preparerVolume(c, carte?.ok ? { saisie: carte.valeur } : { forme: formeVoulue ?? formeDecrite, niveaux: niveauxDemandes, ...planDessin });
  if (!p.ok && dessin && !carte?.ok) {
    // Le plan du dessin ne tient pas : la forme du moteur est gardée (hauteur toujours demandée), et c'est DIT.
    const repli = await preparerVolume(c, { forme: formeVoulue ?? formeDecrite, niveaux: niveauxDemandes });
    if (repli.ok) {
      noteForme = `Plan du dessin non repris dans la 3D préparée : ${p.raison.replace(/[.\s]+$/u, '')}. Le moteur a gardé l’emprise qui tient.`;
      p = repli;
    }
  }
  if (!p.ok && formeDecrite) {
    // La forme décrite ne tient pas sur ce terrain : le moteur garde la sienne, et c'est DIT (jamais un échec muet).
    const repli = await preparerVolume(c, { forme: null, niveaux: niveauxDemandes, ...planDessin });
    if (repli.ok) {
      noteForme = `Forme demandée (${LIBELLES_BATIMENT.forme[formeDecrite].toLowerCase()}) non retenue sur ce terrain : ${p.raison.replace(/[.\s]+$/u, '')}. Le moteur a gardé la forme qui tient.`;
      p = repli;
    }
  }
  if (!p.ok) return erreur(p.raison, 'partial');
  // VIS-34 — portée « projet » (défaut) : le dessin EST le bâtiment du projet. Si le moteur avait réparti le programme en
  // plusieurs bâtiments, la 3D préparée est refaite avec UN seul bâtiment (compact, sinon en barre) qui suit le plan et la
  // hauteur du dessin : plus de « 2 plots + la maison dessinée ». Portée « batiment » : les bâtiments du moteur sont gardés.
  const batimentsMoteur = Math.max(p.resume.batiments, batimentsPrecedents);
  if (modeleDecrit && porteeDessin === 'projet' && p.resume.batiments > 1 && !carte?.ok) {
    for (const f of ['plot', 'barre'] as const) {
      const seul = await preparerVolume(c, { forme: f, niveaux: niveauxDemandes, ...planDessin });
      if (seul.ok && seul.resume.batiments === 1) { p = seul; break; }
    }
  }
  if (noteForme) p.resume.alertes = [noteForme, ...p.resume.alertes].slice(0, 8);
  const notesDescription = description ? [noteForme, ...p.resume.alertes.filter((x) => x.startsWith('Hauteur demandée'))].filter((x): x is string => !!x) : [];
  // VIS-34 — le dessin validé est ENREGISTRÉ avec la 3D préparée (entree : dessin complet + portée ; resume : description
  // courte). La ligne est propre à (calcul, dessin, portée, conversation) : elle ne passe jamais d'une conversation à l'autre.
  let projet: ProjetEnVigueur | null = null;
  let questionPortee = false;
  let contradictionADire: string | null = null;
  let empreintePrep = p.empreinte;
  let entreePrep: EntreePreparation = p.entree;
  let resumePrep: ResumePreparation = p.resume;
  if (modeleDecrit && env.conversationId && !env.mission && !ext) {
    const choisie = env.porteeCarte != null || projetPrecedent?.portee_choisie === true;
    questionPortee = !choisie && projetPrecedent?.question_posee !== true && batimentsMoteur > 1;
    const contradiction = porteeDessin === 'projet' ? contradictionProgramme(modeleDecrit, p.entree.programme_volume as { logements?: number | null; libelle?: string | null } | null) : null;
    contradictionADire = contradiction && projetPrecedent?.contradiction !== contradiction ? contradiction : null;
    projet = creerProjetEnVigueur(modeleDecrit, {
      portee: porteeDessin, porteeChoisie: choisie, questionPosee: questionPortee || projetPrecedent?.question_posee === true, contradiction, conversationId: env.conversationId,
    });
    entreePrep = { ...p.entree, projet_en_vigueur: projet };
    resumePrep = { ...p.resume, projet_en_vigueur: resumerProjetEnVigueur(projet, { batimentsPrepares: p.resume.batiments, batimentsMoteur }) };
    empreintePrep = await sha256Hex(jsonCanonique({ base: p.empreinte, projet: {
      empreinte: projet.empreinte, portee: projet.portee, choisie: projet.portee_choisie, question: projet.question_posee, contradiction, conversation: env.conversationId,
    } }));
  }
  const id = await env.depot.enregistrerPreparation(env.userId!, {
    conception_id: c.id, conversation_id: env.conversationId, idu: c.idu, empreinte: empreintePrep,
    entree: entreePrep, volume: p.volume, resume: resumePrep, origine: env.mission ? 'mission' : 'chat', version_calcul: VERSION_CALCUL,
  });
  if (ext) {
    // LOT X10 — ni volume, ni forme, ni logements : seulement ce qui sert à l'image de l'extension.
    return {
      status: 'ok', source: SOURCE_STUDIO,
      data: {
        preparation_id: id, conception_id: c.id, idu: c.idu, commune: c.commune, support_extension: true,
        role: 'support de parcelle de l’image de l’extension (maison existante conservée + extension placée dans le parcours) ; aucun bâtiment neuf',
      },
      message:
        'Support de parcelle prêt pour l’image de l’EXTENSION : la machine de rendu dessinera la maison existante (conservée) et l’extension placée dans le parcours, ' +
        'rien d’autre. N’écris AUCUN volume, aucune forme, aucun logement, aucune surface et aucun bloc ```mimmoza-3d``` ; ne parle pas d’immeuble ni de maquette. ' +
        'Si l’utilisateur a demandé l’image, appelle MAINTENANT studio_lancer_rendu avec type « image », SANS brief ; sinon propose l’image de l’extension en une phrase.',
    };
  }
  return {
    status: 'ok', source: SOURCE_STUDIO,
    data: {
      preparation_id: id, conception_id: c.id, idu: c.idu, commune: c.commune, empreinte: empreintePrep,
      calcul: 'déterministe — moteur du Dossier 3D (volumeParcelle + implantationProgramme), aucune IA',
      // FAISA-SUITE-1 (F-4) : dit quel programme a servi (variante retenue appliquée, ou refusée : autre terrain).
      ...(vr.note ? { programme_retenu: vr.note } : {}),
      // VIS-34 : le projet en vigueur (dessin validé) et sa portée, tels qu'enregistrés avec cette 3D préparée.
      ...(projet && resumePrep.projet_en_vigueur ? { projet_en_vigueur: {
        empreinte: projet.empreinte, nom: projet.nom, portee: projet.portee, portee_choisie: projet.portee_choisie,
        lignes: lignesProjet(resumePrep.projet_en_vigueur), batiments_prepares: p.resume.batiments, batiments_du_moteur: batimentsMoteur,
        question_portee: questionPortee, ...(contradictionADire ? { contradiction_programme: contradictionADire } : {}),
      } } : {}),
      // VIS-22 : description du bâtiment appliquée (forme / niveaux demandés au moteur) et ce qui n'est pas encore reproduit.
      ...(description && !env.mission ? { batiment_decrit: {
        description: phraseDescription(description), ecarts: [...notesDescription, ...(noteModele ? [noteModele] : [])],
        // VIS-25 lot B : avec un bâtiment dessiné, ce que la description VIS-22 ne savait pas reproduire l'est par le modèle.
        pas_encore_reproduit: modeleDecrit ? [] : nonReproduits(description),
        ...(modeleDecrit ? { modele: { empreinte: empreinteModele(modeleDecrit), ecarts: ecartsModeleVolume(modeleDecrit, p.volume as unknown as Parameters<typeof ecartsModeleVolume>[1], porteeDessin) } } : {}),
      } } : {}),
      // VIS-15 : écart de gabarit et assiette groupée, à dire tels quels.
      ...(p.resume.gabarit_retenu ? { gabarit_retenu: p.resume.gabarit_retenu } : {}),
      ...(p.resume.assiette ? { assiette: p.resume.assiette } : {}),
      volume: env.mission ? resumeCompact(p.resume) : resumePrep,
      // Lot formes-batiment : forme retenue et classement des formes par le moteur (suggestion, l'utilisateur choisit).
      // (Mission : résultat plafonné à 3 000 caractères → seulement la suggestion.)
      ...(p.resume.forme ? { forme_retenue: p.resume.forme.retenue, origine_forme: p.resume.forme.origine,
        ...(env.mission ? { forme_suggeree: p.resume.forme.comparaison.find((x) => !x.raison)?.libelle ?? null }
          : { formes_comparees: p.resume.forme.comparaison.slice(0, 8) }) } : {}),
      ouverture: env.mission
        ? "Enregistrée : l'utilisateur l'ouvre depuis le chat (« ouvre la 3D préparée de ma conception »)."
        : "Bouton « Ouvrir la 3D préparée » dans le Dossier 3D, à droite du chat (un clic).",
    },
    message:
      (p.resume.gabarit_retenu ? `GABARIT : écris tel quel « ${p.resume.gabarit_retenu} » (le volume suit le gabarit retenu par la conception). ` : '') +
      (p.resume.assiette ? `ASSIETTE GROUPÉE : ${p.resume.assiette}. ` : '') +
      (description && !env.mission ? 'BÂTIMENT DÉCRIT par l’utilisateur (`batiment_decrit`) : la forme et la hauteur demandées ont été soumises au moteur — dis en une phrase ce qui a été retenu, ' +
        'reprends tels quels les `ecarts` s’il y en a, et cite en une phrase ce qui n’est `pas_encore_reproduit` (jamais « copie exacte »). L’habillage décrit est enregistré : ne le redemande pas. ' : '') +
      // VIS-34 : le dessin validé est LE projet de la conversation — Mimmo parle du dessin, pose UNE fois la question de portée, dit UNE fois la contradiction.
      (projet ? `PROJET EN VIGUEUR (\`projet_en_vigueur\`) : le bâtiment dessiné « ${projet.nom} » est désormais LE projet de cette conversation — ` +
        (projet.portee === 'batiment' && p.resume.batiments > 1
          ? `il remplace UN SEUL des ${p.resume.batiments} bâtiments préparés ; les autres sont gardés. `
          : `il remplace TOUT ce qui était préparé${batimentsMoteur > 1 ? ` (les ${batimentsMoteur} bâtiments placés par le moteur ne sont plus le projet)` : ''}. `) +
        'Décris LE DESSIN (son nom, ses volumes, ses niveaux : `projet_en_vigueur.lignes`), jamais les bâtiments ni les logements du volume d’étude comme s’ils étaient le projet : ' +
        'le volume d’étude ne sert plus qu’à poser le dessin sur le terrain et à vérifier hauteur et emprise. Le parcours, le Studio et les images partent de ce dessin. ' +
        (questionPortee
          ? `QUESTION DE PORTÉE — à poser UNE seule fois, maintenant : le projet préparé comptait ${batimentsMoteur} bâtiments. Dis en une phrase que, par défaut, le dessin remplace TOUT le projet, ` +
            `demande si c’est bien ce qui est voulu, et TERMINE ta réponse par ce bloc recopié TEL QUEL (rien après) :\n${blocChoixPortee()}\n`
          : 'Ne pose AUCUNE question sur ce que le dessin remplace (c’est réglé). ') +
        (contradictionADire
          ? `CONTRADICTION AVEC LE PROGRAMME — dis-la UNE fois, telle quelle : « ${contradictionADire} » puis propose en une phrase de mettre le programme à jour ` +
            '(« Voulez-vous que je mette le programme à jour ? ») en précisant que ce n’est pas obligatoire : le Studio et les images partent déjà du dessin. ' +
            'Ne lance rien, ne propose aucun devis ni aucune mission sans sa demande explicite, et ne la redis pas ensuite. '
          : '') : '') +
      'Volume d’étude INDICATIF, calculé par le moteur (ne recalcule rien de tête, cite ces chiffres tels quels). ' +
      'Reprends chaque vérification avec son verdict : « dans la limite de la règle citée » seulement si verdict dans_la_limite, sinon « à vérifier » ou « non contrôlé » ; ' +
      'n’écris jamais « conforme ». Rien n’a été envoyé au Studio : l’utilisateur ouvre la 3D d’un clic. ' +
      // Lot C11 — mission : le message s'arrête ici. La suite ne concerne que le chat (fiche, habillage, rendu — interdit
      // en mission —, comparaison des formes non transmise en mission) et faisait dépasser le plafond du résultat d'outil.
      (env.mission ? '' :
      'Dans la fiche ```mimmoza-3d```, programme et dimensions sont ceux de CE volume (bâtiments, gabarit, SDP estimée, logements) : ' +
      'n’y écris aucun autre chiffre (le gabarit du programme est un plafond, pas le volume ; aucune SHAB n’est calculée) — la fiche du chat affiche les chiffres du moteur. ' +
      'HABILLAGE : ne pose JAMAIS toi-même la question d’habillage (façade, ouvertures, balcons ou loggias, attique, rez-de-chaussée, ambiance), ' +
      'ni en texte ni en bloc ```mimmoza-choix```. Si l’utilisateur a demandé un rendu (film, visite 360°, image), appelle MAINTENANT ' +
      'studio_lancer_rendu (sans `brief`, sauf choix d’habillage déjà donnés en texte) : l’outil ouvre la carte « Brief créatif » dans l’Espace 3D ou reprend ' +
      'l’habillage déjà choisi, puis le devis. Sinon, propose un rendu en une phrase, sans détailler l’habillage. ' +
      'FORME : `forme_retenue` est la forme de CE volume ; `formes_comparees` est le classement du moteur (dans les règles, logements, niveaux, ' +
      'façade, emprise) : présente la première comme une SUGGESTION en une phrase — l’utilisateur choisit dans la fiche (« Forme et dimensions ») ' +
      'ou te le demande (paramètre `forme`). Les formes à ailes (L, U, cour, redans) partent au Studio aile par aile.'),
  };
}

interface SourceRendu { genre: 'version'; conception_id: string; n: number; modele_ref: string }
interface SourcePrep { genre: 'preparation'; preparation: PreparationLue }

async function resoudreSource(input: Obj, env: EnvStudio): Promise<{ ok: true; source: SourceRendu | SourcePrep; conceptionId: string | null } | { ok: false; res: ResultatOutil }> {
  const voulu = input.source === 'version' || input.source === 'preparation' ? input.source : 'auto';
  const uid = env.userId!;
  let prep: PreparationLue | null = null;
  if (estUuid(input.preparation_id)) {
    prep = await env.depot.preparation(uid, { id: input.preparation_id });
    if (!prep) return { ok: false, res: erreur('3D préparée introuvable pour cet utilisateur.', 'not_found') };
  }
  const conceptionId = prep?.conception_id ?? (estUuid(input.conception_id) ? input.conception_id : null);
  const conception = conceptionId ? { id: conceptionId } : (await env.depot.conception(uid, {}));
  if (voulu !== 'preparation' && conception?.id) {
    const v = await env.depot.derniereVersion(uid, conception.id);
    if (v) return { ok: true, source: { genre: 'version', conception_id: conception.id, n: v.n, modele_ref: v.modele_ref }, conceptionId: conception.id };
    if (voulu === 'version') return { ok: false, res: erreur('Aucune version enregistrée dans l’Atelier 3D pour cette conception : enregistrez une version, ou rendez la 3D préparée (source « preparation »).', 'not_found') };
  }
  // VIS-34 : la 3D préparée DE LA CONVERSATION d'abord (elle porte le projet en vigueur : dessin validé et portée) ; avant,
  // la dernière préparation de la dernière conception du COMPTE servait, même préparée dans une autre conversation.
  if (!prep && env.conversationId) {
    try {
      const d = await env.depot.preparation(uid, { conversationId: env.conversationId });
      if (d && (!estUuid(input.conception_id) || d.conception_id === input.conception_id)) prep = d;
    } catch { /* repli : préparation de la conception */ }
  }
  prep ??= await env.depot.preparation(uid, { conceptionId: conception?.id ?? null, conversationId: conception?.id ? null : env.conversationId });
  if (!prep) return { ok: false, res: erreur('Rien à rendre : préparez d’abord la 3D de la conception (studio_preparer_3d), ou enregistrez une version dans l’Atelier 3D.', 'not_found') };
  return { ok: true, source: { genre: 'preparation', preparation: prep }, conceptionId: prep.conception_id };
}

function libelleSource(s: SourceRendu | SourcePrep): string {
  return s.genre === 'version'
    ? `version ${s.n} enregistrée dans l’Atelier 3D (le modèle exact du Studio est rendu)`
    : `3D préparée par Mimmo (volume d’étude, ${s.preparation.idu})`;
}

function avertissementsSource(s: SourceRendu | SourcePrep): string[] {
  if (s.genre === 'version') return [];
  const v = s.preparation.volume as VolumePropose | null;
  const n = v?.batiments?.length ?? 1;
  // E1-fidélité : le gabarit du programme (R+n) PLAFONNE les niveaux (reglesVolume) ; le moteur
  // commence en R+2 et ne monte que si nécessaire. Le rendu montre le volume préparé, pas le gabarit.
  const entree = (estObj(s.preparation.entree) ? s.preparation.entree : {}) as Partial<EntreePreparation>;
  const gabarit = typeof entree.gabarit_niveaux === 'number' && fini(entree.gabarit_niveaux) ? entree.gabarit_niveaux : null;
  const niveaux = v && fini(v.niveaux) ? v.niveaux : null;
  return [
    'Le relief n’est pas transmis par Mimmo : la machine de rendu calcule sur un terrain supposé plat (elle le signale dans le résultat).',
    ...(n > 1 ? [`La 3D préparée compte ${n} bâtiments : chacun est reconstruit à sa place, avec l’orientation, les dimensions et le nombre de niveaux du volume préparé.`] : []),
    ...(gabarit !== null && niveaux !== null && niveaux < gabarit
      ? [`Le gabarit du programme (${libelleNiveaux(gabarit)}) est un plafond, pas une cible : le volume préparé, et donc le rendu, est en ${libelleNiveaux(niveaux)} (${n} bâtiment${n > 1 ? 's' : ''}).`]
      : []),
  ];
}

/**
 * Dernier devis présenté dans la conversation (copilot_tool_calls) qui satisfait `filtre` :
 * jeton signé par le serveur, même utilisateur, même conversation. `nonLance` écarte les devis
 * déjà transformés en travail (pour la réutilisation d'un devis, pas pour la confirmation,
 * qui doit pouvoir répondre « déjà lancé »).
 */
async function devisDeLaConversation(
  env: EnvStudio, uid: string, filtre: (c: ChargeJeton) => boolean, nonLance = false,
): Promise<{ jeton: string; charge: ChargeJeton } | null> {
  if (!env.secret || !env.conversationId) return null;
  let jetons: string[] = [];
  try { jetons = await env.depot.jetonsDevis(uid, env.conversationId); } catch { return null; }
  for (const jeton of jetons.slice(0, DEVIS_RELUS_MAX)) {
    const c = await lireJeton(jeton, env.secret);
    if (!c || c.u !== uid || c.c !== env.conversationId || !filtre(c)) continue;
    if (nonLance && await env.depot.travailParDevis(uid, c.id)) continue;
    return { jeton, charge: c };
  }
  return null;
}

/** LOT G7 — les options demandent-elles explicitement un fond (photo de rue, photo du client, calage) ? */
function fondExplicite(o: unknown): boolean {
  return estObj(o) && (CLES_FOND as readonly string[]).some((k) => o[k] !== undefined && o[k] !== null);
}

/**
 * LOT G7 — fond d'un rendu précédent de la conversation à reprendre pour une variante : photo de rue ou photo du client,
 * avec le calage validé s'il y en a un. Une image d'étude (fond « etude ») n'est jamais reprise. Pur.
 */
export function fondDuRenduPrecedent(options: unknown): Obj | null {
  if (!estObj(options)) return null;
  const fond = fondDe(options);
  if (fond !== 'photo_client' && fond !== 'photo_rue') return null;
  const out: Obj = {};
  for (const k of CLES_FOND) if (options[k] !== undefined && options[k] !== null) out[k] = structuredClone(options[k]);
  return out;
}

/** LOT X3 : projet d'extension VALIDE de la conversation (dernier parcours terminé), ou null. Ne lève jamais. */
async function projetExtensionConversation(env: EnvStudio, uid: string): Promise<ReturnType<typeof projetDesSorties>> {
  if (!env.depot.sortiesExtension || !env.conversationId) return null;
  try {
    // 23/11 : le parcours d'extension ne vaut que s'il est le DERNIER parcours de la conversation (voir dernierParcours).
    if (env.depot.dernierParcours && (await env.depot.dernierParcours(uid, env.conversationId)) !== 'extension_maison') return null;
    return projetDesSorties(await env.depot.sortiesExtension(uid, env.conversationId));
  } catch { return null; }
}

/** LOT G3 — parcelle du parcours d'extension de la conversation (dernière sortie qui la porte) ; null sinon. */
async function iduExtensionConversation(env: EnvStudio, uid: string): Promise<string | null> {
  if (!env.depot.sortiesExtension || !env.conversationId) return null;
  try {
    for (const d of await env.depot.sortiesExtension(uid, env.conversationId)) {
      const idu = estObj(d) && estObj(d.vue) && typeof d.vue.idu === 'string' ? d.vue.idu : estObj(d) && estObj(d.etat) && typeof d.etat.idu === 'string' ? d.etat.idu : null;
      if (idu && RE_IDU.test(idu)) return idu;
    }
  } catch { /* aucune */ }
  return null;
}

/** LOT G3 — photo de la maison envoyée dans la conversation (parcours d'extension) ; null sinon. */
async function photoProjetConversation(env: EnvStudio, uid: string): Promise<PhotoProjet | null> {
  if (!env.depot.sortiesExtension || !env.conversationId) return null;
  try { return photoProjetDesSorties(await env.depot.sortiesExtension(uid, env.conversationId)); } catch { return null; }
}

// ── VIS-46 — scénario de film du devis ────────────────────────────────────

/** Avertissement DIT quand la base n'accepte pas encore `options.scenario` (migration 20261125120000 non appliquée). */
export const AVERTISSEMENT_SCENARIO_SANS_MIGRATION =
  'La base n’accepte pas encore le scénario dans les options du film (migration 20261125120000 non appliquée) : le scénario part dans la fiche ' +
  'du travail (`fiche.scenario_film`), que la machine de rendu À JOUR (VIS-47) lit ; une machine de rendu plus ancienne suivrait le découpage ' +
  'automatique avec la durée, la lumière, le format et la musique les plus proches. Dis-le clairement.';

/** Scénario d'un devis, par son empreinte : message reçu, puis blocs de la conversation, puis propositions de l'outil. */
export async function scenarioParEmpreinte(env: EnvStudio, uid: string, conversationId: string, sf: string): Promise<ScenarioFilm | null> {
  if (env.scenarioCarte?.ok && empreinteScenario(env.scenarioCarte.valeur.scenario) === sf) return env.scenarioCarte.valeur.scenario;
  if (!env.depotFilms) return null;
  for (const l of await env.depotFilms.scenariosMessages(uid, conversationId)) {
    const b = lireBlocScenario(l.texte);
    if (b?.ok && empreinteScenario(b.valeur.scenario) === sf) return b.valeur.scenario;
  }
  return null;
}

/** Dernier scénario envoyé par la carte dans la conversation (bloc d'un message utilisateur, valide) ; null sinon. */
export async function dernierScenarioDuFil(env: EnvStudio, uid: string): Promise<ScenarioFilm | null> {
  if (!env.depotFilms || !env.conversationId) return null;
  for (const l of await env.depotFilms.scenariosMessages(uid, env.conversationId)) {
    const b = lireBlocScenario(l.texte);
    if (b?.ok) return b.valeur.scenario;
  }
  return null;
}

/** Identifiant de devis STABLE (forme UUID) pour un scénario : utilisateur, conversation, scénario, projet, habillage, options. */
export async function idDevisScenario(uid: string, conversationId: string, sf: string, source: unknown, mb: string | null, brief: string | null, options: unknown, rang = 0): Promise<string> {
  const h = await sha256Hex(jsonCanonique({ uid, conversationId, sf, source, mb, brief, options, ...(rang ? { rang } : {}) }));
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function lancerRendu(input: Obj, env: EnvStudio): Promise<ResultatOutil> {
  if (!env.secret) return erreur('Rendus indisponibles : secret de devis non configuré côté serveur.', 'not_configured');
  if (!env.conversationId) return erreur('Ouvrez d’abord une conversation : le rendu est rattaché au chat.');
  const maintenant = (env.maintenant ?? Date.now)();
  const uid = env.userId!;
  // VIS-46 — « Valider et lancer le film » (bloc du message REÇU) : le clic vaut accord sur le devis affiché par la carte
  // (aucun débit : les rendus ne sont pas facturés) → devis puis lancement dans CE tour, sans seconde question.
  if (env.scenarioCarte && !env.scenarioCarte.ok) return erreur(`Le scénario de la carte n’a pas été accepté (${env.scenarioCarte.erreurs.join(' ; ')}). RIEN N’A ÉTÉ LANCÉ. Propose de corriger le scénario dans la carte.`);
  const clic = env.scenarioCarte?.ok && env.scenarioCarte.valeur.action === 'lancer' ? env.scenarioCarte.valeur : null;
  const sfClic = clic ? empreinteScenario(clic.scenario) : null;
  if (clic && input.__clic_film !== true) {
    const devis = await lancerRendu({ type: 'film', __clic_film: true }, env);
    const jetonDevis = (devis.data as Obj | undefined)?.jeton_devis;
    // Question d'habillage, refus, plafond… : rien n'est lancé, la réponse le dit (le scénario reste dans la conversation).
    if (devis.status !== 'confirmation_requise' || typeof jetonDevis !== 'string') return devis;
    const lance = await lancerRendu({ confirmer: true, type: 'film', jeton_devis: jetonDevis, __clic_film: true }, env);
    const d = devis.data as Obj;
    return { ...lance, data: { ...(lance.data ?? {}), devis: d.devis, scenario_film: d.scenario_film } };
  }

  // ── Temps 2 : confirmation ───────────────────────────────────
  if (input.confirmer === true) {
    const lu = await lireJeton(input.jeton_devis, env.secret);
    const fourni = lu && lu.u === uid ? lu : null;
    // VIS-46 : le devis du clic « Valider et lancer le film » se confirme dans le même tour (même scénario, même empreinte).
    const confirmable = (c: ChargeJeton) => c.exp >= maintenant && (c.rq !== env.requete || (sfClic !== null && c.sf === sfClic))
      && (input.type === undefined || input.type === c.t);
    // Le jeton recopié par le modèle d'abord ; sinon (absent, expiré, du même tour, autre type),
    // le dernier devis présenté dans la conversation et encore confirmable.
    let j: ChargeJeton | null = fourni && confirmable(fourni) ? fourni : null;
    j ??= (await devisDeLaConversation(env, uid, confirmable))?.charge ?? null;
    if (!j) {
      if (!fourni) return erreur('Confirmation refusée : aucun devis valable dans cette conversation. RIEN N’A ÉTÉ LANCÉ. Rappelle l’outil SANS confirmer pour établir un devis, présente-le et attends l’accord.');
      if (fourni.exp < maintenant) return erreur(`Devis expiré (validité ${DEVIS_VALIDITE_MS / 3_600_000} h). RIEN N’A ÉTÉ LANCÉ. Rappelle l’outil SANS confirmer : présente le nouveau devis ; un simple accord dans le message suivant suffira.`);
      if (fourni.rq === env.requete) {
        return erreur("Confirmation refusée : elle doit venir d'un message SUIVANT de l'utilisateur, après lecture du devis. RIEN N'A ÉTÉ LANCÉ. Présente le devis et attends sa réponse.");
      }
      return erreur('Le type demandé ne correspond pas au devis : établis un nouveau devis. RIEN N’A ÉTÉ LANCÉ.');
    }
    // LOT G10b — devis d'une maison neuve : lancement propre (fiche de LA maison du parcours).
    if (j.s.genre === 'maison') return await confirmerRenduMaison(j, env, outilsMaison());
    const deja = await env.depot.travailParDevis(uid, j.id);
    if (deja) return { status: 'ok', source: SOURCE_STUDIO, data: { deja_lance: true, ...vueTravail(deja) }, message: 'Ce devis a déjà été lancé : rien n’a été relancé.' +
        ' Le suivi puis le résultat (images, film ou lien de visite) s’affichent dans une carte du chat sous ce message : inutile de recopier les liens ou les images dans ta réponse.' +
        MESSAGE_ETAT_EN_DIRECT };
    if (j.t === 'image' && (await env.depot.typeRenduAutorise('image', j.o)) === false) {
      // LOT X3 : option `existant` refusée par une base sans la migration 20261114120000.
      if (j.o.existant !== undefined) return erreur('L’image d’une extension (maison conservée) n’est pas encore activée dans la base (migration 20261114120000_studio_image_existant non appliquée). RIEN N’A ÉTÉ LANCÉ.', 'not_configured');
      return fondPhoto(j.o) ? refusFondPhoto() : refusImage();
    }
    // LOT X4 site : le projet d'extension part avec TOUT rendu (film et visite compris), pas seulement l'image avec
    // `existant` ; sinon un film ou une visite d'extension montrerait un volume neuf.
    const ext = await projetExtensionConversation(env, uid);
    if (j.o.existant !== undefined && !ext) return erreur('Le projet d’extension de ce devis n’est plus lisible dans la conversation. RIEN N’A ÉTÉ LANCÉ.');
    if (ext) {
      if (!RENDU_EXTENSION_OUVERT) return erreur(MESSAGE_RENDU_EXTENSION_FERME, 'partial');
      if (!ext.placee) return erreur(MESSAGE_EXTENSION_NON_PLACEE, 'partial');
      if (j.s.genre === 'version') return erreur(MESSAGE_EXTENSION_VERSION, 'partial');
      if (!toitConfirme(ext.projet)) return erreur(MESSAGE_TOIT_A_CONFIRMER, 'partial');
      // Devis d'image établi AVANT le projet d'extension (sans l'option `existant`) : il ne décrivait pas ce rendu.
      if (j.t === 'image' && j.o.existant === undefined) {
        return erreur('Le projet d’extension a été enregistré après ce devis : il ne le décrit pas. RIEN N’A ÉTÉ LANCÉ. Rappelle l’outil SANS confirmer pour établir le devis de l’extension, présente-le et attends l’accord.');
      }
    }
    let fiche: Obj;
    let dessinRetrouve: ModeleBatiment | null = null;
    let prepLancee: PreparationLue | null = null;
    // BRANCHEMENTS-CHAT-1 : bâtiment dessiné du rendu (séquence du film) ; lu seulement si l'interrupteur est allumé.
    let modeleChaine: ModeleBatiment | null = null;
    if (j.s.genre === 'version') {
      fiche = { version: 1, conception: { conception_id: j.s.conception_id, n: j.s.n, modele_ref: j.s.modele_ref }, titre: `Conception — version ${j.s.n}`, conversation_id: j.c, origine: 'mimmo', ...(briefDuJeton(j.b) ? { brief_rendu: briefDuJeton(j.b) } : {}) };
    } else {
      const prep = await env.depot.preparation(uid, { id: j.s.preparation_id });
      if (!prep) return erreur('La 3D préparée du devis n’existe plus. RIEN N’A ÉTÉ LANCÉ.', 'not_found');
      // VIS-04 — le brief projet du devis (empreinte signée) est relu dans le fil ; introuvable → rien n'est lancé
      // (jamais un rendu sans la vision que le devis annonçait).
      let briefProjet: ChampsContratBrief | null = null;
      if (j.bp) {
        briefProjet = (await projetDuFil(env.depot, uid, j.c, j.bp))?.projet ?? null;
        if (!briefProjet) return erreur('Le brief du projet de ce devis n’est plus lisible dans la conversation. RIEN N’A ÉTÉ LANCÉ. Rappelle l’outil SANS confirmer pour établir un nouveau devis, présente-le et attends l’accord.');
      }
      // LOT P2 : façades sur voie (contrat §2) dans le site pour toute image ; LOT P9 : lues pour tout rendu, pour poser
      // le volume au recul sur voie (film et visite compris), recopiées dans le site seulement pour l'image.
      const facades = (await facadesVoiePreparation(env, uid, prep)).facades;
      // LOT X4 site : un projet d'extension a besoin de la limite sur rue pour TOUT rendu (moteur d'extension du worker,
      // qui la lit dans `charge.site.facadesVoie`), film et visite compris.
      const avecExtension = ext !== null;
      // VIS-25 lot B — bâtiment dessiné du devis (empreinte signée) : relu dans la conversation ; introuvable → rien n'est lancé.
      let modeleDevis: ModeleBatiment | null = null;
      if (j.mb && !avecExtension) {
        modeleDevis = await modeleParEmpreinte(depotModeleDe(env.depot), uid, j.c, j.mb);
        // VIS-34 : le dessin du devis est aussi enregistré avec la 3D préparée (source qui fait foi) : il suffit.
        if (!modeleDevis) { const pv = lireProjetEnVigueur(prep.entree, j.c); if (pv?.empreinte === j.mb) modeleDevis = pv.modele; }
        if (!modeleDevis) return erreur('Le bâtiment dessiné de ce devis n’est plus lisible dans la conversation. RIEN N’A ÉTÉ LANCÉ. Rappelle l’outil SANS confirmer pour établir un nouveau devis, présente-le et attends l’accord.');
      }
      // VIS-50 — 3D préparée SANS projet en vigueur enregistré (dessin validé avant VIS-34) : le dessin validé des MESSAGES
      // est joint (celui du devis s'il est signé, sinon le dernier) ; introuvable → `dessin_attendu` (dit en tête du rendu).
      const sansProjet = !avecExtension && !lireProjetEnVigueur(prep.entree, j.c);
      const duFil = sansProjet ? (modeleDevis ? { modele: modeleDevis, empreinte: j.mb! } : await dessinDuFil(env.depot, uid, j.c)) : null;
      dessinRetrouve = duFil && 'modele' in duFil ? duFil.modele : null;
      const f = ficheDepuisPreparation(prep, j.c, new Date(maintenant).toISOString(), crypto.randomUUID(), env.origine, briefDuJeton(j.b), facades, { facadesDansSite: j.t === 'image' || avecExtension, briefProjet,
        description: avecExtension ? null : (await descriptionDuFil(env.depot, uid, j.c))?.description ?? null, modele: modeleDevis,
        dessinConversation: dessinRetrouve, dessinIntrouvable: duFil && 'introuvable' in duFil ? duFil.introuvable : null });
      if (!f.ok) return erreur(`${f.erreur} RIEN N’A ÉTÉ LANCÉ.`);
      fiche = f.valeur;
      prepLancee = prep;
      if (env.chaineRendus && !avecExtension) modeleChaine = modeleDevis ?? dessinRetrouve ?? lireProjetEnVigueur(prep.entree, j.c)?.modele ?? null;
    }
    // LOT G6 — avec le plan de la maison lu (`existant_lu`) : repris au cartouche des plans de l'extension.
    if (ext) fiche = ficheAvecProjetExtension(fiche, ext.projet, ext.existantLu ?? null);
    fiche.devis_id = j.id;
    // VIS-57 — habillage du projet (traces de la conversation) : rappel dans `fiche.habillage_projet` et aménagement
    // extérieur PLACÉ par l'utilisateur dans `fiche.amenagement_exterieur` (posé tel quel par Unreal ; absent : jardin
    // composé automatiquement). Jamais pour une extension (la maison existante garde son jardin).
    let tracesHab: unknown[] | null = null;
    if (!ext && env.depot.habillageTraces) {
      tracesHab = await env.depot.habillageTraces(uid, j.c);
      // INTEGRATION-11 (règle d'Albé du 07/12) : thèmes non choisis délégués à Mimmo dans la fiche (même règle que le devis).
      if (tracesHab) fiche = ficheAvecHabillage(fiche, habillageAvecDefauts(habillageDesTraces(tracesHab), new Date(maintenant).toISOString()).habillage);
    }
    // VIS-71 — style de façade (kit VIS-65) : `habillage_batiments.details.style_facade`, liste blanche ; jamais pour une extension.
    if (!ext) {
      const sf = await styleFacadeDuProjet(env.depot, uid, j.c, tracesHab);
      if (sf) fiche = ficheAvecStyleFacade(fiche, sf.id);
      // VIS-85 (VIS-83) — variante de façade RETENUE dans le Studio : ses matières par zone (liste blanche) sont posées
      // dans `habillage_batiments.details.matieres` (la variante l'emporte zone par zone). Sans variante : fiche inchangée.
      if (tracesHab) fiche = ficheAvecVarianteRetenue(fiche, tracesHab);
    }
    const rappelHab = estObj(fiche.habillage_projet) && Array.isArray(fiche.habillage_projet.rappel) ? (fiche.habillage_projet.rappel as string[]) : [];
    // FINITIONS 18/11 — plans seuls : la machine de rendu saute l'image et ne produit que les plans.
    if (j.ps) fiche.plans_seuls = true;
    let optionsTravail: Obj = avecLivraisonParDefaut(j.t, j.o, { plansSeuls: !!j.ps });
    // VIS-46 — scénario du devis (empreinte signée) : relu, puis transmis dans `options.scenario` si la base l'accepte
    // (migration 20261125120000) ; TOUJOURS aussi dans `fiche.scenario_film` (le scénario lui-même : repli lu par le worker
    // VIS-47, worker/src/options.ts › lireScenarioDuTravail, et historique). Sans migration : options d'avant + AVERTISSEMENT.
    let noteScenario = '';
    if (j.sf) {
      const sc = await scenarioParEmpreinte(env, uid, j.c, j.sf);
      if (!sc) return erreur('Le scénario de film de ce devis n’est plus lisible dans la conversation. RIEN N’A ÉTÉ LANCÉ. Propose de revalider le scénario dans la carte.');
      const avec = { ...optionsTravail, scenario: sc };
      const accepte = await env.depot.typeRenduAutorise('film', avec);
      if (accepte !== false) optionsTravail = avec; else noteScenario = AVERTISSEMENT_SCENARIO_SANS_MIGRATION;
      fiche.scenario_film = sc;
    }
    // BRANCHEMENTS-CHAT-1 (interrupteur COPILOT_CHAINE_RENDUS) — version des plans, plan de visite (visite 360°), séquence du
    // film (scénario validé) jointes au travail ; plan ou séquence d'une autre version que les plans : refus AVANT insertion.
    const notesChaine: string[] = [];
    let chaine: ChaineTravail | null = null;
    if (env.chaineRendus) {
      const ch = await chaineDuTravail({ type: j.t, userId: uid, conversationId: j.c, depot: env.depot, modele: modeleChaine,
        scenario: j.sf && estObj(fiche.scenario_film) ? fiche.scenario_film as unknown as ScenarioFilm : null, empreinteScenario: j.sf ?? null });
      if (!ch.ok) return erreur(`${ch.message} RIEN N’A ÉTÉ LANCÉ.`);
      notesChaine.push(...ch.notes);
      chaine = ch.resume;
      if (Object.keys(ch.cles).length) {
        const avec = { ...optionsTravail, ...ch.cles };
        if ((await env.depot.typeRenduAutorise(j.t, avec)) !== false) optionsTravail = avec;
        else { notesChaine.push(NOTE_CHAINE_NON_TRANSMISE); chaine = null; }
      }
    }
    // Éteint : exactement l'insertion d'avant. Allumé : base qui refuse encore ces clés → un seul nouvel essai SANS elles, dit.
    const insererTravail = async (): Promise<TravailLu> => {
      try {
        return await env.depot.insererTravail(uid, { conversation_id: j.c, type: j.t, fiche, options: optionsTravail });
      } catch (e) {
        if (!(env.chaineRendus && aDesClesChaine(optionsTravail) && /Options du travail invalides/.test(e instanceof Error ? e.message : String(e)))) throw e;
        optionsTravail = sansOptionsChaine(optionsTravail); notesChaine.push(NOTE_CHAINE_NON_TRANSMISE); chaine = null;
        return await env.depot.insererTravail(uid, { conversation_id: j.c, type: j.t, fiche, options: optionsTravail });
      }
    };
    let t: TravailLu;
    try {
      // VIS-10 : image en qualité finale ⇒ livraison commerciale demandée (drapeau VUES_VIS_INT2_ACTIVES ; aperçu, plans seuls : rien).
      try {
        t = await insererTravail();
      } catch (e) {
        // VIS-46 : base qui n'a pas répondu au contrôle puis refuse la clé `scenario` → options d'avant, DIT.
        if (!(optionsTravail.scenario && /Options du travail invalides/.test(e instanceof Error ? e.message : String(e)))) throw e;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- omission volontaire : la propriété est retirée par déstructuration
        const { scenario: _s, ...sans } = optionsTravail;
        optionsTravail = sans; noteScenario = AVERTISSEMENT_SCENARIO_SANS_MIGRATION;
        t = await insererTravail();
      }
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (/déjà 2 films ou visites|studio_jobs_plafond/.test(m)) return erreur(`Vous avez déjà ${NOMBRE_MAX_TRAVAUX_ACTIFS} rendus en préparation : attendez qu’un se termine. RIEN N’A ÉTÉ LANCÉ.`);
      if (/studio_jobs_type_check/.test(m)) return refusImage();
      if (/Options du travail invalides/.test(m)) return erreur('Options refusées par la base. RIEN N’A ÉTÉ LANCÉ.');
      return erreur(`Le lancement n’a pas abouti (${m.slice(0, 200)}). RIEN N’A ÉTÉ LANCÉ.`);
    }
    // VIS-50 : le dessin retrouvé dans les messages est ENREGISTRÉ avec la 3D préparée (la suite lit la source qui fait foi).
    const dessinPersiste = dessinRetrouve && prepLancee ? (await persisterDessinDuFil({ ...env, conversationId: j.c }, uid, prepLancee, dessinRetrouve)) !== null : false;
    const machine = { phrase: await phraseMachine(env.depot, await env.depot.statsFile(), maintenant) };
    return {
      status: 'ok', source: SOURCE_STUDIO,
      data: { lance: true, ...vueTravail(t), machine: machine.phrase,
        ...(dessinRetrouve ? { dessin_du_fil: { nom: fiche.projet_en_vigueur && estObj(fiche.projet_en_vigueur) ? fiche.projet_en_vigueur.nom : null, enregistre: dessinPersiste } } : {}),
        ...(estObj(fiche.dessin_attendu) ? { avertissement_dessin: NOTE_DESSIN_INTROUVABLE } : {}), suivi: 'studio_etat_rendu (sans argument : le plus récent de la conversation)',
        ...(j.sf ? { scenario_transmis: !noteScenario, ...(noteScenario ? { avertissement_scenario: noteScenario } : {}) } : {}),
        ...(env.chaineRendus ? { chaine: { version_plans: chaine?.versionPlans ?? null, plan_visite: chaine?.planVisite ? chaine.planVisite.points.length : null, sequence_film: chaine?.sequence ?? false, notes: notesChaine } } : {}) },
      message: (estObj(fiche.dessin_attendu) ? `AVERTISSEMENT À DIRE EN PREMIER : ${NOTE_DESSIN_INTROUVABLE} ` : '') + (dessinRetrouve ? `${NOTE_DESSIN_DU_FIL} ` : '') +
        (noteScenario ? `${noteScenario} ` : '') +
        (chaine?.versionPlans ? `Version des plans transmise (${chaine.versionPlans}) : la machine de rendu compare la maquette à cette version avant tout calcul. ` : '') +
        (chaine?.planVisite ? 'Plan de visite validé dans le Studio transmis à la visite. ' : '') +
        (chaine?.sequence ? 'Séquence du film (poses de caméra calculées sur le bâtiment dessiné) transmise avec le scénario validé. ' : '') +
        (notesChaine.length ? `${notesChaine.join(' ')} ` : '') + (j.sf && !noteScenario ? 'Film lancé AVEC le scénario validé dans la carte (transmis tel quel à la machine de rendu, dans les options du film). ' : '') +
        (rappelHab.length ? `Habillage du projet transmis — rappelle-le en une ligne : ${rappelHab.join(' ; ')}. ` : '') +
        (j.ps ? 'Plans (SANS image) ENREGISTRÉS dans la file : n’annonce aucune image. ' : '') + 'Rendu ENREGISTRÉ dans la file (statut « en attente » tant que la machine de rendu ne l’a pas pris). ' +
        'Dis qu’il est enregistré ; n’annonce aucun démarrage ni délai qui ne soit pas renvoyé. Le suivi s’affiche aussi dans le Dossier 3D.' +
        ' Le suivi puis le résultat (images, film ou lien de visite) s’affichent dans une carte du chat sous ce message : inutile de recopier les liens ou les images dans ta réponse.' +
        MESSAGE_ETAT_EN_DIRECT,
    };
  }

  // ── Temps 1 : devis, AUCUNE écriture ─────────────────────────
  // FINITIONS 18/11 — « Recevoir les plans » : devis des plans seuls (extension ou maison neuve placée), sans image.
  if (input.plans_seuls === true) return await devisPlansSeuls(env, uid, maintenant);
  // Brief créatif : bloc du message de l'utilisateur, relu par le serveur (prioritaire sur le modèle).
  const carte = env.briefCarte ?? null;
  if (carte && !carte.ok) return erreur(`Le brief de la carte n’a pas été accepté (${carte.erreur}). RIEN N’A ÉTÉ LANCÉ. Propose à l’utilisateur de refaire ses choix dans la carte d’habillage de l’Espace 3D.`);
  let type = (input.type ?? (carte?.ok ? carte.valeur.type : undefined)) as TypeRendu;
  // VIS-46 — scénario du film : celui du clic (message reçu), sinon le DERNIER scénario envoyé par la carte dans la
  // conversation (le scénario « en vigueur ») pour un film demandé autrement ; ses options d'avant en découlent.
  const scenarioDevis: ScenarioFilm | null = clic ? clic.scenario : type === 'film' ? await dernierScenarioDuFil(env, uid) : null;
  const ecartsScenario: string[] = [];
  if (scenarioDevis) { type = 'film'; const o = optionsFilmDepuisScenario(scenarioDevis); ecartsScenario.push(...o.ecarts); }
  // LOT P2 : le fond choisi dans la carte (lu dans le message reçu) l'emporte sur celui du modèle.
  let optionsDemandees: unknown = type === 'image' && carte?.ok && carte.valeur.fond
    ? { ...Object.fromEntries(Object.entries(estObj(input.options) ? input.options : {}).filter(([k]) => !(CLES_FOND as readonly string[]).includes(k))), ...carte.valeur.fond }
    : scenarioDevis ? optionsFilmDepuisScenario(scenarioDevis).options : input.options;
  // VIS-18b : fond choisi dans le parcours (étape 6) — priorité : carte du devis > fond écrit dans la demande > parcours.
  // Un fond « étude » écrit par le modèle (souvent recopié d'un devis précédent) ne masque pas le choix du parcours.
  const fondDuParcoursRetenu = type === 'image' && !(carte?.ok && carte.valeur.fond) && (!fondExplicite(input.options) || fondDe(input.options as Obj) === 'etude') && env.fondParcours
    && fondDe(env.fondParcours) !== 'etude' ? env.fondParcours : null;
  if (fondDuParcoursRetenu) optionsDemandees = { ...(estObj(optionsDemandees) ? optionsDemandees : {}), ...fondDuParcoursRetenu };
  // VIS-04 — brief projet : bloc du message reçu, sinon le dernier envoyé dans la conversation (jamais du modèle).
  let briefProjet: ChampsContratBrief | null = carte?.ok && carte.valeur.projet ? carte.valeur.projet : null;
  if (!briefProjet && env.conversationId) briefProjet = (await projetDuFil(env.depot, uid, env.conversationId))?.projet ?? null;
  // VIS-04 — vues de l'image : cochées dans la carte (message reçu), sinon celles du brief projet ; seules les vues
  // DISPONIBLES partent, les vues « bientôt » demandées sont DITES dans le devis (jamais retirées en silence).
  const notesVues: string[] = [];
  // VIS-16 : plaquette demandée (`pack`, posé par index.ts d'après le message REÇU) — vues du brief projet si
  // enregistrées, sinon PACK_PLAQUETTE ; l'ancien jeu (3/4 gauche, 3/4 droite, face) écrit par le modèle est remplacé.
  const packPlaquette = type === 'image' && input.pack === 'plaquette' && !(carte?.ok && carte.valeur.vues)
    && vuesDuModeleRemplacables(estObj(optionsDemandees) ? optionsDemandees.vues : undefined);
  if (packPlaquette) {
    const o = estObj(optionsDemandees) ? optionsDemandees : {};
    // Le pack mêle vues aériennes, privatives et intérieures : images d'étude (le fond photo de rue n'en porte qu'une).
    const avecFondPhoto = estFondPhoto(o.fond);
    optionsDemandees = Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'vues' && !(CLES_FOND as readonly string[]).includes(k)));
    if (avecFondPhoto) notesVues.push('Pack plaquette : images d’étude (une vue dans une vraie photo de la rue se demande à part).');
  }
  if (type === 'image') {
    const voulues = carte?.ok && carte.valeur.vues ? carte.valeur.vues
      : !(estObj(optionsDemandees) && optionsDemandees.vues !== undefined) && briefProjet?.rendu?.vues?.length ? briefProjet.rendu.vues
      : packPlaquette ? vuesPackPlaquette() : null;
    if (voulues) {
      const r = vuesARendre(voulues);
      if (r.nonProduites.length) notesVues.push(`Vues pas encore produites par la machine de rendu (bientôt) : ${r.nonProduites.map(libelleCourtVue).join(', ')} — non incluses dans ce rendu.`);
      if (r.vues.length > MAX_VUES_PAR_IMAGE) notesVues.push(`Au plus ${String(MAX_VUES_PAR_IMAGE)} vues par image : ${r.vues.slice(MAX_VUES_PAR_IMAGE).map(libelleCourtVue).join(', ')} — non incluses (à demander dans une seconde image).`);
      if (r.vues.length) optionsDemandees = { ...(estObj(optionsDemandees) ? optionsDemandees : {}), vues: r.vues.slice(0, MAX_VUES_PAR_IMAGE) };
    }
  }
  let opts0 = validerOptionsRendu(type, optionsDemandees, uid);
  // VIS-18b : un fond du parcours illisible pour ce compte (photo d'un autre dossier…) n'empêche jamais le devis : étude.
  const sansFondParcours = (raison: string): boolean => {
    if (!fondDuParcoursRetenu) return false;
    const o = Object.fromEntries(Object.entries(estObj(optionsDemandees) ? optionsDemandees : {}).filter(([k]) => !(CLES_FOND as readonly string[]).includes(k)));
    const v = validerOptionsRendu(type, o, uid);
    if (!v.ok) return false;
    opts0 = v;
    optionsDemandees = o; // la suite (ambiance du brief, lancement) part des options SANS ce fond
    notesVues.push(`Fond choisi dans le parcours (${LIBELLES_FOND[fondDe(fondDuParcoursRetenu)].toLowerCase()}) non retenu : ${raison} — image d’étude.`);
    return true;
  };
  if (!opts0.ok && !sansFondParcours('options du fond illisibles')) return erreur(`${'erreur' in opts0 ? opts0.erreur : ''} RIEN N’A ÉTÉ LANCÉ.`);
  if (!opts0.ok) return erreur(`${'erreur' in opts0 ? opts0.erreur : ''} RIEN N’A ÉTÉ LANCÉ.`);
  // VIS-16 : ce qui sera chiffré une fois l'habillage choisi (dit dans la carte d'action du chat et au modèle).
  const prevu: PrevuRendu | null = type === 'image' && Array.isArray(opts0.valeur.vues)
    ? { vues: opts0.valeur.vues as string[], duree: dureeAnnoncee(type, opts0.valeur), pack: packPlaquette && !(briefProjet?.rendu?.vues?.length) }
    : null;
  if (type === 'image') {
    let autorise = await env.depot.typeRenduAutorise('image', opts0.valeur);
    if (autorise === false && fondPhoto(opts0.valeur) && sansFondParcours('image sur photo non ouverte pour ce compte') && opts0.ok) autorise = await env.depot.typeRenduAutorise('image', opts0.valeur);
    if (!opts0.ok) return erreur(`${erreurDesOptions(opts0)} RIEN N’A ÉTÉ LANCÉ.`);
    if (autorise === false) return fondPhoto(opts0.valeur) ? refusFondPhoto() : refusImage();
  }
  // LOT G10b — maison neuve placée dans le parcours (dernier parcours de la conversation) : devis de SON image.
  const maisonNeuve = await maisonDeLaConversation(env, uid);
  if (maisonNeuve) return await devisRenduMaison(type, input, env, maisonNeuve, carte, outilsMaison());
  // LOT X3 : un projet d'EXTENSION (maison conservée) ne se rend pas comme un bâtiment neuf.
  // LOT X4 site : rendu ouvert ; il exige le toit de la maison confirmé et part de la 3D préparée par Mimmo (une version
  // de conception ne contient pas la maison conservée) : la source automatique prend donc la 3D préparée.
  const extension = await projetExtensionConversation(env, uid);
  if (extension && !RENDU_EXTENSION_OUVERT) return erreur(MESSAGE_RENDU_EXTENSION_FERME, 'partial');
  if (extension && !extension.placee) return erreur(MESSAGE_EXTENSION_NON_PLACEE, 'partial');
  if (extension && input.source === 'version') return erreur(MESSAGE_EXTENSION_VERSION, 'partial');
  if (extension && !toitConfirme(extension.projet)) return erreur(MESSAGE_TOIT_A_CONFIRMER, 'partial');
  // LOT G3 — extension : la 3D préparée de la parcelle DU PARCOURS (jamais celle du dossier le plus récent du compte).
  let entreeSource: Obj = extension ? { ...input, source: 'preparation' } : input;
  if (extension && !estUuid(input.preparation_id) && !estUuid(input.conception_id)) {
    const iduExt = await iduExtensionConversation(env, uid);
    const cExt = iduExt ? await env.depot.conception(uid, { idu: iduExt }) : null;
    if (cExt) entreeSource = { ...entreeSource, conception_id: cExt.id };
  }
  const src = await resoudreSource(entreeSource, env);
  if (!src.ok) return src.res;
  if (type === 'image' && fondPhoto(opts0.valeur) && src.source.genre !== 'preparation' && !sansFondParcours('l’image sur photo part de la 3D préparée par Mimmo')) {
    return erreur('L’image sur une photo de rue ne se fait pour l’instant qu’à partir de la 3D préparée par Mimmo (la fiche d’une version enregistrée ne transmet pas la façade sur voie). RIEN N’A ÉTÉ LANCÉ. Propose l’image d’étude, ou la 3D préparée (source « preparation »).');
  }
  // LOT X9 — image d'EXTENSION : jamais d'image de synthèse. Photo de la rue si elle existe, photo de l'utilisateur
  // sinon ; sans l'une ni l'autre, rien n'est lancé et une photo de la maison est demandée.
  let noteFondExtension: string | null = null;
  // LOT G3 — photo de la maison envoyée dans la conversation (avec les instructions) : elle est LE fond de l'image de
  // l'extension, sauf si l'utilisateur vient de choisir un autre fond dans la carte (bloc du message reçu).
  let optsFond: Obj = opts0.valeur;
  // LOT G7 — VARIANTE d'une extension déjà rendue : la nouvelle image garde la MÊME photo et le MÊME placement (calage
  // validé compris) que l'image précédente de la conversation, sauf fond choisi explicitement (options, carte).
  let fondRepris = false;
  if (extension && type === 'image' && !fondExplicite(input.options) && !(carte?.ok && carte.valeur.fond) && env.depot.optionsDernierRenduImage) {
    let prec: Obj | null = null;
    try { prec = await env.depot.optionsDernierRenduImage(uid, env.conversationId); } catch { prec = null; }
    const repris = fondDuRenduPrecedent(prec);
    if (repris) {
      const essai: Obj = { ...Object.fromEntries(Object.entries(estObj(optionsDemandees) ? optionsDemandees : {}).filter(([k]) => !(CLES_FOND as readonly string[]).includes(k))), ...repris };
      const v = validerOptionsRendu(type, essai, uid);
      if (v.ok && await env.depot.typeRenduAutorise('image', v.valeur) !== false) {
        optionsDemandees = essai; optsFond = v.valeur; fondRepris = true;
        noteFondExtension = repris.calage_client
          ? 'Image de la variante : même photo et même placement (ajusté) que l’image précédente de l’extension.'
          : 'Image de la variante : même photo que l’image précédente de l’extension.';
      }
    }
  }
  if (extension && type === 'image' && !fondRepris && fondDe(opts0.valeur) !== 'photo_client' && !(carte?.ok && carte.valeur.fond)) {
    const photo = await photoProjetConversation(env, uid);
    // LOT G9 : accord sur l'usage de la photo jointe (ACCORD_PHOTO_JOINTE, décision d'Albé en attente ; implicite aujourd'hui).
    if (photo && photoProjetUtilisableCommeFond(photo)) {
      optionsDemandees = { ...Object.fromEntries(Object.entries(estObj(optionsDemandees) ? optionsDemandees : {}).filter(([k]) => !(CLES_FOND as readonly string[]).includes(k))), fond: 'photo_client', photo_client: optionPhotoClient(photo) };
      const v = validerOptionsRendu(type, optionsDemandees, uid);
      if ('erreur' in v) return erreur(`${v.erreur} RIEN N’A ÉTÉ LANCÉ.`);
      if (await env.depot.typeRenduAutorise('image', v.valeur) === false) return refusFondPhoto();
      optsFond = v.valeur;
      noteFondExtension = 'Image de l’extension : la photo de votre maison envoyée dans la conversation sert de fond.';
    }
  }
  if (extension && type === 'image' && src.source.genre === 'preparation') {
    const garde = await gardePhotoExtension(env, uid, src.source.preparation, optsFond);
    if ('refus' in garde) return garde.refus;
    if (garde.fond === 'photo_rue' && fondDe(optsFond) !== 'photo_rue') {
      optionsDemandees = { ...Object.fromEntries(Object.entries(estObj(optionsDemandees) ? optionsDemandees : {}).filter(([k]) => !(CLES_FOND as readonly string[]).includes(k))), fond: 'photo_rue' };
      noteFondExtension = 'Image de l’extension : seule une vraie photo est utilisée — la photo de la rue (Panoramax / IGN, Licence Ouverte) servira de fond.';
    }
  }

  // ── Brief d'habillage (E1-brief) : fourni, déjà connu dans la conversation, ou question groupée ──
  let brief: BriefRendu | null = null;
  let origineBrief: 'fourni' | 'connu' | 'defaut_impose' | null = null;
  const briefCarteLu = !!(carte?.ok && carte.valeur.brief);
  if (carte?.ok && carte.valeur.brief) {
    brief = carte.valeur.brief; origineBrief = 'fourni';
  } else if (input.brief !== undefined && input.brief !== null) {
    const v = validerBrief(input.brief);
    if (!v.ok) return erreur(`${v.erreur} RIEN N’A ÉTÉ LANCÉ.`);
    brief = v.valeur; origineBrief = 'fourni';
  } else {
    const connu = await devisDeLaConversation(env, uid, (c) => briefDuJeton(c.b) !== null);
    // Lot fiche-3d : un brief choisi dans la fiche (ou la carte) APRÈS le dernier devis l'emporte.
    const duFil = await briefDuFil(env.depot, uid, env.conversationId);
    if (duFil && (!connu || duFil.ms > connu.charge.iat)) { brief = duFil.brief; origineBrief = 'connu'; }
    else if (connu) { brief = briefDuJeton(connu.charge.b); origineBrief = 'connu'; }
  }
  // « Modifier l'habillage » demandé dans le chat : la carte s'ouvre, préremplie du brief connu.
  // LOT X4 site : un projet d'extension n'a pas d'habillage de bâtiment neuf (la machine de rendu ne dessine que la maison
  // conservée et l'extension) : ni carte, ni question d'habillage ; seule l'ambiance d'un brief fourni est reprise.
  if (input.ouvrir_brief === true && src.source.genre === 'preparation' && !briefCarteLu && !extension) {
    const p = src.source.preparation;
    return demandeBrief(type, { actuel: brief, apercu: apercuVolume(p.volume), limites: limitesPreparation(p, env.conversationId, env.origine), prevu });
  }
  if (!brief && src.source.genre === 'preparation' && !extension) {
    let posee = false;
    try { posee = await env.depot.questionBriefPosee(uid, env.conversationId); } catch { posee = false; }
    const p = src.source.preparation;
    // VIS-16 : carte pré-remplie avec l'habillage du brief projet enregistré (s'il y en a un).
    if (!posee) return demandeBrief(type, { actuel: null, apercu: apercuVolume(p.volume), limites: limitesPreparation(p, env.conversationId, env.origine), prevu, prerempli: briefPrerempli(briefProjet) });
    // Jamais la même question deux fois : déjà posée dans un message précédent → valeurs par défaut, dites.
    brief = { ...BRIEF_DEFAUT, precisions: null, defauts: [...CHAMPS_BRIEF] }; origineBrief = 'defaut_impose';
  }
  // Ambiance : une seule valeur, celle des options du rendu (lue par la machine de rendu). Le brief la
  // fournit quand les options ne la précisent pas ; sinon il prend celle des options.
  const ambianceExplicite = estObj(optionsDemandees) && optionsDemandees.ambiance !== undefined;
  let optsEntree = optionsDemandees;
  if (brief && !ambianceExplicite) {
    if (type === 'image' && brief.ambiance === 'nuit' && !brief.defauts.includes('ambiance') && origineBrief === 'fourni') {
      return erreur('L’image se rend de jour ou en fin de journée (pas de nuit) : demande lequel des deux. Ne propose aucun rendu de nuit (VIS-71 : rendu de nuit momentanément indisponible). RIEN N’A ÉTÉ LANCÉ.');
    }
    // VIS-14 (I2) : image — l'ambiance du brief d'habillage n'est transmise que si l'utilisateur l'a CHOISIE (pas une
    // valeur par défaut) ; sinon rien : le worker applique l'ambiance du brief projet, ou « jour ».
    const ambianceParDefaut = type === 'image' && brief.defauts.includes('ambiance');
    if (!(type === 'image' && brief.ambiance === 'nuit') && !ambianceParDefaut) optsEntree = { ...(estObj(optionsDemandees) ? optionsDemandees : {}), ambiance: brief.ambiance };
  }
  const opts0b = validerOptionsRendu(type, optsEntree, uid);
  if (!opts0b.ok) return erreur(opts0b.erreur);
  // LOT X3 : image d'un projet d'extension → option `existant` (refusée avec une zone à effacer).
  const avecExistant = extension && type === 'image' ? optionsAvecExistant(opts0b.valeur, extension.existant) : null;
  if (avecExistant && 'erreur' in avecExistant) return erreur(`${avecExistant.erreur} RIEN N’A ÉTÉ LANCÉ.`);
  const opts: { ok: true; valeur: Obj } = avecExistant && 'valeur' in avecExistant ? { ok: true, valeur: avecExistant.valeur } : { ok: true, valeur: opts0b.valeur };
  if (brief && opts.valeur.ambiance !== undefined && brief.ambiance !== opts.valeur.ambiance) {
    brief = { ...brief, ambiance: opts.valeur.ambiance as BriefRendu['ambiance'], defauts: ambianceExplicite ? brief.defauts.filter((c) => c !== 'ambiance') : brief.defauts };
  }
  // LOT X4 site : l'ambiance est dans les options ; le reste du brief (façade, balcons, toiture…) ne vaut que pour un
  // bâtiment neuf : il n'est ni chiffré ni présenté pour une extension.
  if (extension) { brief = null; origineBrief = null; briefProjet = null; }

  // Composition de bâtiments nommés (A à H) : balcons et style ne sont pas transmis (voir clausesBrief).
  // Bâtiments du contrat v2 (≥ 2) : l'habillage est appliqué à chacun (habillageBatiments, E1-rendu).
  let plusieurs = false;
  let nbBatiments = 0;
  let aAiles = false;
  // VIS-22 : description du bâtiment en vigueur (dernier habillage envoyé par « Reproduire en 3D »), jamais pour une extension.
  let decritDevis: DescriptionBatiment | null = null;
  // VIS-25 lot B : bâtiment dessiné en vigueur (avec sa description) ; son empreinte est signée dans le devis.
  let modeleDevis: ModeleBatiment | null = null;
  let mb: string | null = null;
  let noteDessinDevis: string | null = null;
  if (src.source.genre === 'preparation') {
    decritDevis = extension ? null : descriptionPourBrief((await descriptionDuFil(env.depot, uid, env.conversationId))?.description, brief);
    modeleDevis = decritDevis ? (await modeleDuFil(env.depot, uid, env.conversationId))?.modele ?? null : null;
    // VIS-50 : 3D préparée sans projet en vigueur enregistré → dessin validé des MESSAGES (signé dans le devis : `mb`).
    const duFilDevis = !extension && !lireProjetEnVigueur(src.source.preparation.entree, env.conversationId) ? await dessinDuFil(env.depot, uid, env.conversationId) : null;
    if (duFilDevis && 'modele' in duFilDevis) { modeleDevis = duFilDevis.modele; noteDessinDevis = NOTE_DESSIN_DU_FIL; }
    if (duFilDevis && 'introuvable' in duFilDevis) noteDessinDevis = NOTE_DESSIN_INTROUVABLE;
    const f = ficheDepuisPreparation(src.source.preparation, env.conversationId, new Date(maintenant).toISOString(), crypto.randomUUID(), env.origine, brief, null, { briefProjet, description: decritDevis, modele: modeleDevis,
      dessinConversation: duFilDevis && 'modele' in duFilDevis ? duFilDevis.modele : null, dessinIntrouvable: duFilDevis && 'introuvable' in duFilDevis ? duFilDevis.introuvable : null });
    mb = f.ok && estObj(f.valeur.modele_batiment) && typeof f.valeur.modele_batiment.empreinte === 'string' ? f.valeur.modele_batiment.empreinte : null;
    // VIS-34 : dessin enregistré avec la 3D préparée (même sans description dans le fil) → ses réserves figurent au devis.
    modeleDevis ??= lireProjetEnVigueur(src.source.preparation.entree, env.conversationId)?.modele ?? null;
    if (!f.ok) return erreur(`${f.erreur} RIEN N’A ÉTÉ LANCÉ.`);
    plusieurs = ((f.valeur.charge as { compositionArchitecture?: unknown[] }).compositionArchitecture?.length ?? 0) >= 2;
    nbBatiments = (f.valeur.charge as { batiments?: unknown[] }).batiments?.length ?? 0;
    aAiles = batimentsAAiles(f.valeur.charge);
    // Lot brief-formes : jamais de toit à deux pans promis sur un bâtiment à ailes (le Studio ne le rend pas proprement).
    if (aAiles && brief && toitEnPente(brief.toiture)) {
      const p = src.source.preparation;
      if (origineBrief === 'fourni') return erreur(`${RAISON_PENTE_AILES} RIEN N’A ÉTÉ LANCÉ. Propose un toit-terrasse ou une toiture végétalisée (carte d’habillage de l’Espace 3D).`);
      return demandeBrief(type, { actuel: brief, apercu: apercuVolume(p.volume), limites: limitesPreparation(p, env.conversationId, env.origine), prevu });
    }
  }
  // VIS-57 — « HABILLER LE PROJET » : chaque thème — matières, déco des pièces, extérieurs et végétation — est choisi
  // dans le Studio ou délégué à Mimmo (traces de la conversation).
  // INTEGRATION-11 (règle d'Albé du 07/12, l'ancien interrupteur d'habillage par défaut est retiré) : un thème NON choisi
  // vaut « Mimmo choisit » par défaut, modifiable, JAMAIS bloquant ; le devis le dit (devis.habillage_par_defaut).
  let habillageDevis: HabillageProjet | null = null;
  let tracesDevis: unknown[] | null = null;
  let habillageParDefautDevis: ThemeHabillage[] = [];
  if (!extension && env.depot.habillageTraces && env.conversationId) {
    const traces = await env.depot.habillageTraces(uid, env.conversationId);
    tracesDevis = traces;
    if (traces) {
      const d = habillageAvecDefauts(habillageDesTraces(traces), new Date(maintenant).toISOString());
      habillageDevis = d.habillage;
      habillageParDefautDevis = d.parDefaut;
    }
  }
  // VIS-71 — style de façade retenu (dit dans le devis ; posé dans la fiche au lancement).
  const styleDevis = !extension && env.conversationId ? await styleFacadeDuProjet(env.depot, uid, env.conversationId, tracesDevis) : null;
  const actifs = await env.depot.travauxActifs(uid);
  if (actifs >= NOMBRE_MAX_TRAVAUX_ACTIFS) return erreur(`Vous avez déjà ${actifs} rendus en préparation (${NOMBRE_MAX_TRAVAUX_ACTIFS} au plus) : attendez qu’un se termine.`);
  // VIS-10 — vues « sous condition » (privatifs, intérieurs) : pronostic d'après l'habillage connu, sinon « selon le projet ».
  const pronostic = type === 'image' && Array.isArray(opts.valeur.vues)
    ? pronosticVues(opts.valeur.vues as unknown[], brief ? { balcons: brief.balcons, attique: brief.attique, toiture: brief.toiture, rdc: brief.rdc } : null)
    : [];
  // LOT P2 — fond de l'image : couverture Panoramax et façade sur voie, dites dans le devis (rien n'est promis).
  const fondImage = type === 'image' && src.source.genre === 'preparation' ? await fondDuDevis(env, uid, src.source.preparation, opts.valeur, !!extension) : null;
  const stats = await env.depot.statsFile();
  const machine = { phrase: await phraseMachine(env.depot, stats, maintenant) };
  const sourceJeton: ChargeJeton['s'] = src.source.genre === 'version' ? src.source : { genre: 'preparation', preparation_id: src.source.preparation.id };
  // Un devis encore valable, aux mêmes paramètres (brief compris), a-t-il déjà été présenté dans un message précédent ?
  // Alors on le renvoie tel quel (même jeton) : l'accord donné après l'avoir lu reste confirmable.
  // VIS-04 : une version enregistrée est rendue telle quelle (le brief projet ne s'y applique pas : dit plus bas).
  const bp = briefProjet && src.source.genre === 'preparation' ? empreinteChamps(briefProjet) : null;
  const sf = scenarioDevis ? empreinteScenario(scenarioDevis) : null;
  const memeDevis = (c: ChargeJeton) => c.exp >= maintenant && c.rq !== env.requete && c.t === type
    && jsonCanonique(c.o) === jsonCanonique(opts.valeur) && jsonCanonique(c.s) === jsonCanonique(sourceJeton)
    && (c.b ?? null) === (brief ? encoderBrief(brief) : null) && (c.bp ?? null) === bp && (c.mb ?? null) === mb && (c.sf ?? null) === sf;
  const existant = await devisDeLaConversation(env, uid, memeDevis, true);
  // VIS-46 — identifiant STABLE pour un scénario : même scénario + même projet + même habillage = même devis, donc un seul
  // travail (travailParDevis répond « déjà lancé » à un second clic, même après rechargement de la page).
  // Un film de ce scénario en ÉCHEC ou ANNULÉ peut être relancé (nouvel identifiant, rang suivant) ; terminé ou en cours :
  // même identifiant → « déjà lancé », rien n'est relancé.
  let idDevis: string = crypto.randomUUID();
  if (sf) {
    for (let rang = 0; rang < 6; rang++) {
      idDevis = await idDevisScenario(uid, env.conversationId, sf, sourceJeton, mb, brief ? encoderBrief(brief) : null, opts.valeur, rang);
      const t = await env.depot.travailParDevis(uid, idDevis);
      if (!t || (t.statut !== 'echec' && t.statut !== 'annule')) break;
    }
  }
  const charge: ChargeJeton = existant?.charge ?? {
    v: 1, id: idDevis, u: uid, t: type, o: opts.valeur, s: sourceJeton, ...(sf ? { sf } : {}),
    c: env.conversationId, iat: maintenant, exp: maintenant + DEVIS_VALIDITE_MS, rq: env.requete,
    ...(brief ? { b: encoderBrief(brief) } : {}),
    ...(bp ? { bp } : {}),
    ...(mb ? { mb } : {}),
  };
  const devis = {
    rendu: `${LIBELLE_TYPE[type]} — ${resumeOptions(type, opts.valeur)}`,
    ...(scenarioDevis ? { scenario: resumerScenario(scenarioDevis) } : {}),
    source: libelleSource(src.source),
    ...(brief ? { habillage: libelleBrief(brief) } : {}),
    // VIS-57 — rappel de l'habillage du projet (choisi par l'utilisateur ou délégué à Mimmo), thème par thème.
    ...(habillageDevis ? { habillage_projet: rappelHabillage(habillageDevis) } : {}),
    // INTEGRATION-9 : thèmes pris par défaut (interrupteur allumé), dits dans le devis et modifiables.
    ...(habillageParDefautDevis.length ? { habillage_par_defaut: phraseHabillageParDefaut(habillageParDefautDevis) } : {}),
    ...(styleDevis ? { style_facade: `${libelleStyleFacade(styleDevis.id)} (${styleDevis.source === 'chat' ? 'demandé dans le chat' : 'choisi dans « Habiller le projet »'})` } : {}),
    ...(briefProjet && bp ? { brief_projet: resumeBriefProjetDevis(briefProjet) } : {}),
    jetons: 0,
    cout_jetons: env.commandeImages && type === 'image' ? COUT_APERCU_AVEC_COMMANDE
      : 'Aucun jeton débité pour ce rendu : les rendus ne sont pas facturés aujourd’hui (seul ce message du chat est compté, comme d’habitude).',
    calcul_gpu: 'Calcul sur la machine de rendu Mimmoza (carte graphique, Unreal), un rendu à la fois ; aucun service payant externe.',
    duree: dureeAnnoncee(type, opts.valeur, !!extension),
    file_attente: stats ? `${stats.attente} rendu(s) en attente, ${stats.enCours} en cours` : 'inconnue',
    machine_de_rendu: machine.phrase,
    ...(type === 'image' ? { fond: LIBELLES_FOND[fondDe(opts.valeur)] } : {}),
    avertissements: [...(noteDessinDevis ? [noteDessinDevis] : []), ...(noteFondExtension ? [noteFondExtension] : []), ...(extension ? avertissementsRenduExtension(extension.projet, type) : avertissementsSource(src.source)), ...(brief ? reservesBrief(brief, src.source.genre, plusieurs, nbBatiments, briefProjet !== null) : []), ...(decritDevis && !mb ? reservesDescription(decritDevis, plusieurs || nbBatiments > 0) : []),
      ...(modeleDevis ? reservesModeleDevis(modeleDevis, !mb) : []), ...(fondImage?.avertissements ?? []),
      ...notesVues,
      ...(scenarioDevis ? [...ecartsScenario.map((e) => `Scénario — ${e} (options de secours, utilisées seulement si la machine de rendu ne lit pas encore le scénario).`),
        ...(await env.depot.typeRenduAutorise('film', { ...opts.valeur, scenario: scenarioDevis }) === false ? [AVERTISSEMENT_SCENARIO_SANS_MIGRATION] : [])] : []),
      ...phrasesPronosticVues(pronostic),
      ...(briefProjet && bp ? ['Brief du projet (Style & tendances, programme, habillage) : transmis au Studio, qui l’applique avec ses matières de catalogue et liste dans le résultat ce qu’il n’applique pas.'] : []),
      ...(briefProjet && src.source.genre === 'version' ? ['Brief du projet : NON appliqué — la version enregistrée dans l’Atelier 3D est rendue telle quelle.'] : [])],
    valable_jusqu_a: `${heureParis(charge.exp)} (heure de Paris)`,
  };
  const noteFond = type !== 'image' ? ''
    : extension ? ' FOND DE L’IMAGE (extension) : seule une vraie photo de la maison est utilisée ; dis-le en une phrase. Ne promets aucune image : elle n’est montrée que si l’extension est placée avec précision dans la photo ; sinon Mimmoza demandera une autre photo.'
    : ' FOND DE L’IMAGE : dans le devis, écris le fond retenu et, s’il est « étude seule », propose en une phrase l’image dans la photo de la rue ' +
      '(si `fond_image.couverture.couverte` est vrai : photo Panoramax / IGN sous Licence Ouverte) ou, sinon, avec la photo de l’utilisateur prise du trottoir d’en face ' +
      '(il la dépose dans la carte « Fond de l’image » sous le devis : jamais de chemin de photo inventé). Pour la photo de la rue, rappelle l’outil avec options.fond = "photo_rue". ' +
      'Ne promets jamais une image « insérée dans la rue » : la machine de rendu ne la livre ainsi que si le placement est vérifié, sinon image d’étude avec la raison.';
  const noteBrief = !brief ? ''
    : origineBrief === 'defaut_impose'
      ? ' La question du brief a DÉJÀ été posée : les valeurs par défaut sont appliquées (ne la repose pas) ; écris-le dans le devis. Si l’utilisateur avait donné des choix, rappelle l’outil avec `brief`.'
      : brief.defauts.length
        ? ' Dans le devis, écris l’habillage tel que renvoyé : les points marqués « par défaut » ont été choisis par Mimmo (dis-le).'
        : ' Dans le devis, écris l’habillage tel que renvoyé.';
  const noteReserves = brief ? ' Reprends les avertissements d’habillage tels quels (ce que le Studio ne prend pas en compte) : ne promets rien au-delà.' : '';
  const jeton = existant?.jeton ?? await signerJeton(charge, env.secret);
  // Brief créatif : de quoi rouvrir la carte (« Modifier l'habillage ») sous le devis, APRÈS le jeton
  // (le rappel des résultats ne garde que les 900 premiers caractères).
  const carteDevis = brief && src.source.genre === 'preparation'
    ? { brief_actuel: brief, apercu: apercuVolume(src.source.preparation.volume), limites: { batiments: Math.max(1, nbBatiments), balcons: !plusieurs, ailes: aAiles } }
    : {};
  const noteCarte = briefCarteLu
    ? ' Le brief vient de la carte « Brief créatif » de l’Espace 3D, validée par l’utilisateur (lu par le serveur dans son message) : présente-le tel quel ; une ligne « Modifier l’habillage » s’affiche sous le devis.'
    : '';
  if (existant) {
    return {
      status: 'confirmation_requise', source: SOURCE_STUDIO,
      data: { jeton_devis: jeton, confirmation_requise: true, deja_presente: true, type, options: opts.valeur, devis, ...(sf && scenarioDevis ? { scenario_film: { empreinte: sf, titre: scenarioDevis.titre } } : {}), ...carteDevis, ...(fondImage ? { fond_image: fondImage.donnees } : {}), ...(pronostic.length ? { pronostic_vues: pronostic } : {}) },
      message:
        "RIEN N'A ÉTÉ LANCÉ. Ce devis a DÉJÀ été présenté à l'utilisateur dans un message précédent et reste valable " +
        `jusqu'à ${heureParis(charge.exp)} (heure de Paris). Si le DERNIER message de l'utilisateur donne son accord (« go », « oui », « vas-y », « confirme »…), ` +
        "rappelle IMMÉDIATEMENT studio_lancer_rendu avec confirmer: true, dans ce même tour, sans redemander l'accord. " +
        "Sinon, rappelle brièvement le devis et attends sa réponse. N'annonce jamais le rendu comme lancé avant un statut ok.",
    };
  }
  return {
    status: 'confirmation_requise', source: SOURCE_STUDIO,
    // jeton_devis EN PREMIER : le rappel des résultats précédents (index.ts) ne garde que les 900 premiers caractères.
    data: { jeton_devis: jeton, confirmation_requise: true, type, options: opts.valeur, devis, ...(sf && scenarioDevis ? { scenario_film: { empreinte: sf, titre: scenarioDevis.titre } } : {}), ...carteDevis, ...(fondImage ? { fond_image: fondImage.donnees } : {}), ...(pronostic.length ? { pronostic_vues: pronostic } : {}) },
    message:
      "RIEN N'A ÉTÉ LANCÉ. Ceci est un DEVIS. Présente-le (rendu, source, habillage, jetons, temps de calcul, file, état de la machine de rendu, avertissements, " +
      "heure limite en heure de Paris) et demande l'accord. Si l'utilisateur répond OUI dans son PROCHAIN message, rappelle studio_lancer_rendu avec " +
      "confirmer: true (le jeton_devis est facultatif : le serveur retrouve ce devis). Ne refais pas de devis avant de confirmer. " +
      "N'annonce jamais le rendu comme lancé avant un statut ok." + noteBrief + noteReserves + noteCarte + noteFond +
      (habillageParDefautDevis.length ? ' Habillage : les thèmes non choisis sont pris par Mimmo par défaut (devis.habillage_par_defaut) : dis-le en une ligne, en précisant que c’est modifiable dans « Habiller le projet ».' : ''),
  };
}

// ── FINITIONS 18/11 — plans seuls (sans image) ─────────────────────────────

/** Texte EXACT de la puce « Recevoir les plans » (le serveur l'oriente vers le devis des plans seuls). */
export const DEMANDE_PLANS_SEULS = 'Recevoir les plans de mon projet';

/** Le message demande-t-il les plans SANS image ? (puce, ou formulation explicite). Pur. */
export function demandePlansSeuls(texte: string): boolean {
  const t = (texte ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (t.includes(DEMANDE_PLANS_SEULS.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())) return true;
  return /\b(?:recevoir|envoie[sz]?|donne[sz]?|je veux|j'aimerais|juste|seulement|uniquement)\b.{0,30}\bplans?\b/.test(t)
    && !/\bplan (?:de financement|d'affaires|local d'urbanisme)\b/.test(t)
    && /\b(?:sans (?:l')?image|plans? (?:seuls?|uniquement)|seulement les plans|juste les plans|uniquement les plans|recevoir les plans)\b/.test(t);
}

/**
 * Devis des PLANS SEULS : projet placé de la conversation (maison neuve, sinon extension), aucune image. Options d'image
 * inchangées côté base (fond « étude », maison conservée pour une extension) ; c'est la fiche qui dira `plans_seuls`.
 */
async function devisPlansSeuls(env: EnvStudio, uid: string, maintenant: number): Promise<ResultatOutil> {
  const maison = await maisonDeLaConversation(env, uid);
  const extension = maison ? null : await projetExtensionConversation(env, uid);
  if (!maison && !extension) return erreur('RIEN N’A ÉTÉ LANCÉ. Aucun projet placé dans cette conversation : les plans se préparent une fois l’extension ou la maison placée dans le parcours.', 'partial');
  if (extension && !RENDU_EXTENSION_OUVERT) return erreur(MESSAGE_RENDU_EXTENSION_FERME, 'partial');
  if (extension && !extension.placee) return erreur(MESSAGE_EXTENSION_NON_PLACEE, 'partial');
  if (extension && !toitConfirme(extension.projet)) return erreur(MESSAGE_TOIT_A_CONFIRMER, 'partial');
  const brut: Obj = { fond: 'etude' };
  const v0 = validerOptionsRendu('image', brut, uid);
  if (!('valeur' in v0)) return erreur(`${'erreur' in v0 ? v0.erreur : 'Options refusées.'} RIEN N’A ÉTÉ LANCÉ.`);
  const avecExistant = extension ? optionsAvecExistant(v0.valeur, extension.existant) : { ok: true as const, valeur: v0.valeur };
  if ('erreur' in avecExistant) return erreur(`${avecExistant.erreur} RIEN N’A ÉTÉ LANCÉ.`);
  const options = avecExistant.valeur;
  if ((await env.depot.typeRenduAutorise('image', options)) === false) return refusImage();
  let source: ChargeJeton['s'];
  let libelle: string;
  if (maison) {
    source = { genre: 'maison', idu: maison.projet.idu, empreinte: await empreinteProjetMaison(maison.projet, { jsonCanonique, sha256Hex }) };
    libelle = `maison neuve placée dans le parcours (${maison.projet.idu})`;
  } else {
    // Même 3D préparée que pour l'image de l'extension (parcelle DU PARCOURS).
    const iduExt = await iduExtensionConversation(env, uid);
    const cExt = iduExt ? await env.depot.conception(uid, { idu: iduExt }) : null;
    const src = await resoudreSource({ source: 'preparation', ...(cExt ? { conception_id: cExt.id } : {}) }, env);
    if (!('source' in src)) return 'res' in src ? src.res : erreur('Rien à rendre. RIEN N’A ÉTÉ LANCÉ.', 'not_found');
    if (src.source.genre !== 'preparation') return erreur(MESSAGE_EXTENSION_VERSION, 'partial');
    source = { genre: 'preparation', preparation_id: src.source.preparation.id };
    libelle = libelleSource(src.source);
  }
  const actifs = await env.depot.travauxActifs(uid);
  if (actifs >= NOMBRE_MAX_TRAVAUX_ACTIFS) return erreur(`Vous avez déjà ${actifs} rendus en préparation (${NOMBRE_MAX_TRAVAUX_ACTIFS} au plus) : attendez qu’un se termine.`);
  const memeDevis = (c: ChargeJeton) => c.exp >= maintenant && c.rq !== env.requete && c.t === 'image' && c.ps === true
    && jsonCanonique(c.o) === jsonCanonique(options) && jsonCanonique(c.s) === jsonCanonique(source);
  const existant = await devisDeLaConversation(env, uid, memeDevis, true);
  const charge: ChargeJeton = existant?.charge ?? {
    v: 1, id: crypto.randomUUID(), u: uid, t: 'image', o: options, s: source, ps: true,
    c: env.conversationId!, iat: maintenant, exp: maintenant + DEVIS_VALIDITE_MS, rq: env.requete,
  };
  const stats = await env.depot.statsFile();
  const devis = {
    rendu: `Plans ${maison ? 'de la maison' : 'de l’extension'}, SANS image — PDF A3 (plan de masse coté, niveaux, façades, coupe) et fichiers DXF pour l’architecte`,
    source: libelle,
    jetons: 0,
    cout_jetons: 'Aucun jeton débité : les plans ne sont pas facturés aujourd’hui (seul ce message du chat est compté, comme d’habitude).',
    calcul_gpu: 'Calcul sur la machine de rendu Mimmoza, sans image ni rendu 3D ; aucun service payant externe.',
    duree: 'quelques minutes une fois le travail démarré — estimation, non mesurée pour ce projet',
    file_attente: stats ? `${stats.attente} rendu(s) en attente, ${stats.enCours} en cours` : 'inconnue',
    machine_de_rendu: await phraseMachine(env.depot, stats, maintenant),
    avertissements: ['Plans indicatifs, tirés du même projet que l’image : à faire valider par un professionnel avant tout dépôt.', 'Vous pourrez demander l’image ensuite : elle partira du même projet.'],
    valable_jusqu_a: `${heureParis(charge.exp)} (heure de Paris)`,
  };
  const jeton = existant?.jeton ?? await signerJeton(charge, env.secret!);
  return {
    status: 'confirmation_requise', source: SOURCE_STUDIO,
    data: { jeton_devis: jeton, confirmation_requise: true, ...(existant ? { deja_presente: true } : {}), type: 'image', plans_seuls: true, options, devis },
    message: existant
      ? "RIEN N'A ÉTÉ LANCÉ. Ce devis des PLANS a DÉJÀ été présenté et reste valable. Si le DERNIER message de l'utilisateur donne son accord, rappelle IMMÉDIATEMENT studio_lancer_rendu avec confirmer: true ; sinon rappelle brièvement le devis et attends sa réponse."
      : "RIEN N'A ÉTÉ LANCÉ. Ceci est un DEVIS pour les PLANS SEULS (aucune image). Présente-le en quelques lignes (ce qui sera livré, jetons, temps, file, état de la machine de rendu, avertissements, heure limite) et demande l'accord. " +
        "Si l'utilisateur répond OUI dans son PROCHAIN message, rappelle studio_lancer_rendu avec confirmer: true. Ne promets aucune image.",
  };
}

// ── LOT P2 (11/11/2026) — image dans sa rue ────────────────────────────────

/** LOT G10b — fonctions de ce module prêtées au rendu de maison neuve (studio-maison.ts). */
function outilsMaison(): OutilsStudio {
  return {
    validerOptionsRendu, signerJeton, devisDeLaConversation, etatMachine, heureParis, jsonCanonique, sha256Hex, vueTravail,
    resumeOptions: (t, o) => resumeOptions(t, o), messageEtatEnDirect: MESSAGE_ETAT_EN_DIRECT,
    devisValiditeMs: DEVIS_VALIDITE_MS, nombreMaxTravauxActifs: NOMBRE_MAX_TRAVAUX_ACTIFS,
  };
}

/** Les options demandent-elles une image sur photo (rue ou client) ou un calage ? */
function fondPhoto(o: unknown): boolean {
  return estObj(o) && (fondDe(o) !== 'etude' || o.calage_client !== undefined);
}

function refusFondPhoto(): ResultatOutil {
  return erreur('L’image sur une photo de rue n’est pas encore activée dans la base (migration 20261111120000_studio_image_photo_rue non appliquée). RIEN N’A ÉTÉ LANCÉ. L’image d’étude reste disponible.', 'not_configured');
}

/**
 * LOT X9 — consigne au modèle quand aucune image d'extension n'est montrée faute de vraie photo (aucun nom interne,
 * aucune image annoncée).
 */
export const MESSAGE_PHOTO_REQUISE =
  'AUCUNE IMAGE n’est montrée : une image d’extension n’est faite que sur une vraie photo de la maison, et aucune n’est exploitable. ' +
  'Dis-le en une phrase, puis demande à l’utilisateur une photo de sa maison prise depuis la rue ou depuis le jardin (de face ou de trois quarts, toute la maison avec le pied des murs et le toit, ' +
  'le côté de l’extension visible, en plein jour, sans zoom). N’annonce ni ne décris aucune image, ne propose pas d’« image d’étude », ' +
  'et n’écris aucun nom d’outil, de logiciel ou de machine.';

type GardePhoto = { fond: 'photo_rue' | 'photo_client' } | { refus: ResultatOutil };

/** LOT X9 — réponse « rien n'est lancé, envoyez une photo de votre maison » (carte avec bouton côté site). */
export function refusPhotoMaison(raison: string | null, contour: readonly LonLat[] | null): ResultatOutil {
  const r7 = (v: number) => Math.round(v * 1e7) / 1e7;
  const pas = contour ? Math.max(1, Math.ceil(contour.length / CONTOUR_FOND_MAX)) : 1;
  return {
    status: 'partial', source: SOURCE_STUDIO,
    data: {
      rien_lance: true,
      photo_maison: {
        code: 'aucune_photo', texte: TEXTES_PHOTO_REQUISE.aucune_photo, consignes: CONSIGNES_PHOTO_MAISON,
        ...(raison ? { raison } : {}),
        ...(contour ? { contour: contour.filter((_, i) => i % pas === 0).map(([lon, lat]) => [r7(lon), r7(lat)]) } : {}),
      },
    },
    message: 'RIEN N’A ÉTÉ LANCÉ. ' + MESSAGE_PHOTO_REQUISE +
      ' Le bouton « Envoyer une photo de ma maison » et les consignes s’affichent sous ta réponse : ne les recopie pas en entier.',
  };
}

/**
 * LOT X9 — fond d'une image d'EXTENSION : photo de l'utilisateur gardée ; sinon photo de la rue si la couverture
 * Panoramax (Licence Ouverte) est établie ou n'a pas pu être vérifiée (la machine de rendu cherchera, et demandera une
 * photo si elle n'en trouve pas) ; sinon (aucune photo publique) : refus, photo de la maison demandée. Sans façade sur
 * voie, aucune photo ne peut être calée : refus dit tel quel.
 */
export async function gardePhotoExtension(env: EnvStudio, uid: string, p: PreparationLue, options: Obj): Promise<GardePhoto> {
  const entree = (estObj(p.entree) ? p.entree : {}) as Partial<EntreePreparation>;
  const contour = contourDepuisGeometrie(estObj(entree.parcelle) ? entree.parcelle.geometrie : null);
  // LOT G9 : la limite sur rue reste nécessaire (la machine de rendu replace l'extension à partir d'elle), mais elle
  // est maintenant aussi reprise du parcours de la conversation (facadesVoiePreparation) quand la fiche de parcelle ne
  // l'a pas. Elle ne sert PAS à caler la photo : une photo de l'utilisateur prise depuis le JARDIN est acceptée
  // (placement guidé « Placer ma maison sur la photo », lot G2, si le placement automatique ne suffit pas).
  const voie = await facadesVoiePreparation(env, uid, p);
  if (!voie.facades.length) {
    return { refus: erreur('Le côté rue de la parcelle n’a pas été identifié : aucune photo ne peut servir de fond à l’image de l’extension pour l’instant, et aucune image de synthèse n’est faite. RIEN N’A ÉTÉ LANCÉ. Dis-le simplement, sans proposer d’autre image.', 'partial') };
  }
  const fond = fondDe(options);
  if (fond === 'photo_client') return { fond: 'photo_client' };
  if (!contour || !env.depot.couverturePhotoRue) return { fond: 'photo_rue' };
  const couv = await env.depot.couverturePhotoRue(contour).catch((): ResultatCouverture => ({ ok: false, raison: 'Couverture Panoramax non vérifiée.' }));
  if (couv.ok && !couv.couverture.couverte) return { refus: refusPhotoMaison(phraseCouverture(couv.couverture), contour) };
  return { fond: 'photo_rue' };
}

/** Points du contour transmis au plus dans le devis (plan de la carte « Fond de l'image »). */
export const CONTOUR_FOND_MAX = 48;

/**
 * Façades sur voie de la 3D préparée : relues dans la conception (parcelles voisines conservées au lot C7b).
 * Ne lève jamais : conception absente ou illisible → liste vide et raison.
 */
export async function facadesVoiePreparation(env: EnvStudio, uid: string, p: PreparationLue): Promise<{ facades: FacadeVoieFiche[]; raison: string | null }> {
  if (!p.conception_id) return { facades: [], raison: 'La 3D préparée n’est rattachée à aucune conception : parcelles voisines inconnues, façade sur voie non identifiée.' };
  let c: ConceptionLue | null = null;
  try { c = env.conception?.id === p.conception_id ? env.conception : await env.depot.conception(uid, { id: p.conception_id }); } catch { c = null; }
  if (!c) return { facades: [], raison: 'Conception de la 3D préparée introuvable : façade sur voie non identifiée.' };
  const r = facadesVoieDeLaParcelle(c.parcelle);
  if (r.facades.length || !env.depot.sortiesExtension || !env.conversationId) return r;
  // LOT G9 : la fiche de parcelle n'a pas (encore) ses voisines, mais le parcours d'extension de CETTE conversation a lu
  // la limite sur rue au cadastre (lot X10, `facades_voie_lues`, même source « cadastre-voisines ») : elle est reprise,
  // pour la garde comme pour la fiche transmise à la machine de rendu.
  try {
    const sorties = await env.depot.sortiesExtension(uid, env.conversationId);
    const l = facadesLuesDesSorties(sorties, c.idu);
    if (l) return { facades: [...l.facades], raison: null };
    // INTÉGRATION 18/11 — sinon, le côté de la rue DÉSIGNÉ par l'utilisateur dans le parcours (puces « Côté de la rue »).
    const choisies = facadesChoisiesDesSorties(sorties, c.idu);
    if (choisies) return { facades: [...choisies.facades], raison: null };
  } catch { /* lecture impossible : raison d'origine gardée */ }
  return r;
}

/** Ce que le devis d'une image dit du fond : données pour la carte et le modèle, avertissements. */
export async function fondDuDevis(env: EnvStudio, uid: string, p: PreparationLue, options: Obj, extension = false): Promise<{ donnees: Obj; avertissements: string[] }> {
  const entree = (estObj(p.entree) ? p.entree : {}) as Partial<EntreePreparation>;
  const contour = contourDepuisGeometrie(estObj(entree.parcelle) ? entree.parcelle.geometrie : null);
  const fond = fondDe(options);
  const [voie, couv] = await Promise.all([
    facadesVoiePreparation(env, uid, p),
    contour && env.depot.couverturePhotoRue ? env.depot.couverturePhotoRue(contour).catch((): ResultatCouverture => ({ ok: false, raison: 'Couverture Panoramax non vérifiée.' })) : Promise.resolve(null),
  ]);
  const couverture: CouverturePhotoRue | null = couv?.ok ? couv.couverture : null;
  const longueur = Math.round(voie.facades.reduce((s, f) => s + f.longueurM, 0) * 100) / 100;
  const avertissements: string[] = [];
  if (fond !== 'etude' && extension) {
    // LOT X9 — extension : aucune image de synthèse ; sans placement vérifié, aucune image et une photo est demandée.
    avertissements.push('L’extension est insérée dans la photo seulement si son placement est vérifié (ou validé par vous dans « Placer ma maison sur la photo ») ; sinon aucune image n’est montrée et une photo de votre maison vous est demandée.');
    if (fond === 'photo_client') {
      avertissements.push('Votre photo est conservée dans votre espace privé et n’est utilisée que pour ce rendu ; visages et plaques ne sont pas floutés.');
      // LOT G9 : photo prise depuis la rue ou depuis le jardin : le placement peut demander 4 à 6 touches.
      avertissements.push('Photo prise depuis la rue ou depuis le jardin : si le placement automatique n’est pas assez précis, « Placer ma maison sur la photo » vous fera toucher 4 à 6 angles de la maison.');
    }
  } else if (fond !== 'etude') {
    avertissements.push('Insertion dans la photo : la machine de rendu propose un placement ; l’image n’est livrée « insérée dans la rue » que si ce placement est vérifié (ou validé par vous dans l’atelier). Sinon : image d’étude, avec la raison, et « Ajuster le placement ».');
    if (!voie.facades.length) avertissements.push(`Façade sur voie non identifiée (${(voie.raison ?? 'raison inconnue').replace(/[.\s]+$/u, '')}) : la machine de rendu ne pourra pas chercher la photo de la rue ; l’image d’étude sera livrée.`);
    if (fond === 'photo_rue' && couverture && !couverture.couverte) avertissements.push(`${phraseCouverture(couverture)} L’image d’étude sera livrée ; votre photo du trottoir reste possible.`);
    if (fond === 'photo_client') avertissements.push('Votre photo est conservée dans votre espace privé et n’est utilisée que pour ce rendu ; visages et plaques ne sont pas floutés.');
  }
  const r7 = (v: number) => Math.round(v * 1e7) / 1e7;
  const pas = contour ? Math.max(1, Math.ceil(contour.length / CONTOUR_FOND_MAX)) : 1;
  return {
    donnees: {
      choisi: fond,
      couverture: couverture ?? { verifiee: false, raison: couv && !couv.ok ? couv.raison : 'Couverture Panoramax non vérifiée.' },
      ...(couverture ? { couverture_phrase: phraseCouverture(couverture) } : {}),
      facade_sur_voie: voie.facades.length ? `identifiée : ${String(longueur).replace('.', ',')} m de limite sans parcelle mitoyenne (déduite du cadastre)` : `non identifiée — ${voie.raison ?? 'raison inconnue'}`,
      ...(contour ? { contour: contour.filter((_, i) => i % pas === 0).map(([lon, lat]) => [r7(lon), r7(lat)]) } : {}),
    },
    avertissements,
  };
}

/** VIS-16 — rendu prévu une fois l'habillage choisi (vues, durée annoncée, pack plaquette). */
export interface PrevuRendu { vues: string[]; duree: string; pack: boolean }

/** VIS-16 — habillage du brief projet enregistré → brief pré-rempli (champs non lus : valeurs proposées). */
export function briefPrerempli(c: ChampsContratBrief | null): BriefRendu | null {
  const h = habillageDuBriefProjet(c);
  if (!h) return null;
  const v = validerBrief({ ...h, a_toi_de_choisir: true });
  return v.ok ? v.valeur : null;
}

/**
 * Garde E1-brief : aucun devis sans brief pour une 3D préparée. Le front affiche la carte « Brief
 * créatif » (CarteBriefCreatif) à la place de la carte d'outil ; la question texte reste le repli.
 * `actuel` : brief connu (modification) ; `apercu` : volume réel pour l'aperçu 3D de la carte.
 */
function demandeBrief(type: TypeRendu, carte: { actuel: BriefRendu | null; apercu: ApercuVolume | null; limites: LimitesBrief; prevu?: PrevuRendu | null; prerempli?: BriefRendu | null }): ResultatOutil {
  const modification = carte.actuel !== null;
  const prerempli = !modification && carte.prerempli ? carte.prerempli : null;
  const prevu = carte.prevu ?? null;
  return {
    status: 'partial', source: SOURCE_STUDIO,
    data: {
      brief_requis: true, type, carte: 'brief_creatif', ...(modification ? { modification: true, actuel: carte.actuel } : {}),
      // VIS-16 : carte pré-remplie avec le brief projet ; vues et durée prévues (carte d'action du chat).
      ...(prerempli ? { actuel: prerempli, prerempli: 'brief_projet' } : {}),
      ...(prevu ? { vues_prevues: prevu.vues, duree_prevue: prevu.duree, ...(prevu.pack ? { pack: 'plaquette' } : {}) } : {}),
      champs: {
        style: { valeurs: BRIEF_STYLES, defaut: BRIEF_DEFAUT.style },
        facade: { valeurs: BRIEF_FACADES, defaut: BRIEF_DEFAUT.facade },
        ouvertures: { valeurs: BRIEF_OUVERTURES, defaut: BRIEF_DEFAUT.ouvertures },
        balcons: { valeurs: BRIEF_BALCONS, defaut: BRIEF_DEFAUT.balcons },
        attique: { valeurs: [false, true], defaut: BRIEF_DEFAUT.attique },
        rdc: { valeurs: BRIEF_RDC, defaut: BRIEF_DEFAUT.rdc },
        ambiance: { valeurs: type === 'image' ? ['jour', 'fin_de_journee'] : BRIEF_AMBIANCES, defaut: BRIEF_DEFAUT.ambiance },
        toiture: { valeurs: BRIEF_TOITURES, defaut: BRIEF_DEFAUT.toiture },
        teinte: { valeurs: BRIEF_TEINTES, defaut: BRIEF_DEFAUT.teinte, par_facade: TEINTES_PAR_FACADE },
        garde_corps: { valeurs: BRIEF_GARDE_CORPS, defaut: BRIEF_DEFAUT.garde_corps },
        menuiseries: { valeurs: BRIEF_MENUISERIES, defaut: BRIEF_DEFAUT.menuiseries },
        soubassement: { valeurs: BRIEF_SOUBASSEMENTS, defaut: BRIEF_DEFAUT.soubassement },
        precisions: `texte libre facultatif, ${BRIEF_PRECISIONS_MAX} caractères au plus (informatif)`,
      },
      question: questionBrief(type),
      limites: carte.limites,
      ...(carte.apercu ? { apercu: carte.apercu } : {}),
    },
    message:
      (modification
        ? "RIEN N'A ÉTÉ LANCÉ. Le panneau « Espace 3D » (à droite du chat) s'ouvre sur l'habillage du projet (carte « Brief créatif »), préremplie avec l'habillage actuel : "
        : "RIEN N'A ÉTÉ LANCÉ, AUCUN DEVIS ÉTABLI : il manque le brief d'habillage. Le panneau « Espace 3D » (à droite du chat) s'ouvre de lui-même sur l'habillage du projet (carte « Brief créatif ») " +
          (prerempli ? "PRÉ-REMPLIE avec l'habillage du brief projet enregistré (dis-le) : " : ': ')) +
      (prevu ? `Visuels prévus après l'habillage${prevu.pack ? ' (pack plaquette)' : ''} : ${String(prevu.vues.length)} vue${prevu.vues.length > 1 ? 's' : ''} — ${phraseVues(prevu.vues)} ; durée ${prevu.duree}. Annonce EXACTEMENT ces vues et cette durée, aucune autre. ` : '') +
      "l'utilisateur y choisit façade, ouvertures, balcons ou loggias, attique, rez-de-chaussée, ambiance et, s'il le souhaite, les détails (toiture, teinte, garde-corps, menuiseries, soubassement), avec un aperçu de son volume. " +
      "Écris UN SEUL message court : invite-le à faire ses choix dans l'Espace 3D, section habillage (ou à répondre en texte, ou « à toi de choisir ») ; " +
      "ne recopie pas la liste des choix, ne pose aucune autre question. Quand il valide l'habillage, son message contient un bloc " +
      "« mimmoza-brief » : rappelle alors studio_lancer_rendu (même type), le serveur lit ce brief lui-même. S'il répond en texte, " +
      "rappelle studio_lancer_rendu avec `brief` : ses choix (les points non précisés prennent la valeur proposée) ; " +
      "« à toi de choisir » ou équivalent → brief: { a_toi_de_choisir: true }. Ne repose JAMAIS cette question.",
  };
}

function refusImage(): ResultatOutil {
  return erreur('Le rendu « image » n’est pas encore activé dans la base (migration du lot E0 non appliquée). RIEN N’A ÉTÉ LANCÉ. Film et visite 360° sont disponibles.', 'not_configured');
}

export function vueTravail(t: TravailLu): Obj {
  return {
    job_id: t.id, type: t.type, statut: t.statut, progression: t.progression, etape: t.etape,
    cree_le: t.cree_le, demarre_le: t.demarre_le, termine_le: t.termine_le, erreur: t.erreur,
  };
}

const LIBELLES_STATUT: Record<string, string> = {
  en_attente: 'en attente (pas encore pris par la machine de rendu)', en_cours: 'en cours de calcul', termine: 'terminé', echec: 'en échec', annule: 'annulé',
};

async function etatRendu(input: Obj, env: EnvStudio): Promise<ResultatOutil> {
  const uid = env.userId!;
  const t = await env.depot.travail(uid, estUuid(input.job_id) ? { id: input.job_id } : { conversationId: env.conversationId });
  if (!t) return erreur('Aucun rendu trouvé' + (input.job_id ? ' pour cet identifiant.' : ' dans cette conversation.'), 'not_found');
  const maintenant = (env.maintenant ?? Date.now)();
  const data: Obj = { ...vueTravail(t), statut_libelle: LIBELLES_STATUT[t.statut] ?? t.statut };
  if (t.statut === 'en_attente') {
    const [pos, stats] = await Promise.all([env.depot.positionFile(t.cree_le), env.depot.statsFile()]);
    data.position_file = pos;
    data.attente_depuis_min = Math.max(0, Math.round((maintenant - Date.parse(t.cree_le)) / 60_000));
    data.machine = await phraseMachine(env.depot, stats, maintenant);
  }
  // VIS-57 — échec : la VRAIE cause (détail technique de client_errors), jamais « vérifiez la description du bâtiment » à tort.
  if (t.statut === 'echec' && t.erreur) {
    const detail = env.depot.causeEchec ? await env.depot.causeEchec(t.id) : null;
    const c = causeEchecRendu({ erreur: t.erreur, etape: t.etape, type: t.type, detail });
    if (c.corrigee) { data.erreur = c.phrase; data.cause_echec = c.phrase; data.message_machine_remplace = true; }
  }
  const omis = Array.isArray(t.elements_omis) ? t.elements_omis.filter(estObj).map((e) => txt(e.categorie, 80)).filter(Boolean) : [];
  if (omis.length) data.elements_omis = omis;
  let phraseQualiteFilm = '';
  if (t.statut === 'termine' && estObj(t.resultat)) {
    const r = t.resultat;
    const liens: Obj = {};
    if (t.type === 'film' && typeof r.video_path === 'string') {
      liens.video = await env.depot.urlSigneeRendu(r.video_path, 3600);
      if (typeof r.poster_path === 'string') liens.affiche = await env.depot.urlSigneeRendu(r.poster_path, 3600);
    } else if (t.type === 'image' && estTravailExtension({ resultat: r }) && !imageSurPhotoReelle(r)) {
      // LOT X9 — image d'extension sans vraie photo : aucune image (même livrée par une ancienne machine), photo demandée.
      const requise = photoRequiseDuResultat(r)!;
      liens.images = [];
      data.photo_requise = { code: requise.code, texte: requise.texte, ajuster_le_placement: requise.atelier, ...(requise.nature === 'maison' ? { projet: 'maison_neuve' } : {}) };
    } else if (t.type === 'image') {
      const images = Array.isArray(r.images) ? r.images.filter(estObj) : [];
      const chemins = images.length ? images.map((i) => i.jpeg_path).filter((x): x is string => typeof x === 'string') : typeof r.image_path === 'string' ? [r.image_path] : [];
      liens.images = (await Promise.all(chemins.slice(0, 3).map((c) => env.depot.urlSigneeRendu(c, 3600)))).filter(Boolean);
    } else if (t.type === 'visite360' && typeof r.visite_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(r.visite_id)) {
      liens.visite = `${env.origine.replace(/\/+$/, '')}/visite/${encodeURIComponent(r.visite_id)}`;
    }
    data.liens = liens;
    data.liens_valables = 'URL signées valables 1 h (rappelle l’outil pour en obtenir de nouvelles) ; la visite 360° a un lien public permanent.';
    if (Array.isArray(r.avertissements)) data.avertissements = r.avertissements.filter((a) => typeof a === 'string').slice(0, 6);
    // FILM-M15-QUALITE-1 : qualité RÉELLE du film, dite seulement si la machine la déclare (`qualite_rendu`) ; jamais de
    // refus ici (chemin du chat, sans débit). Worker d'avant : rien de plus, sortie identique à avant.
    if (t.type === 'film') {
      const q = qualiteFilmPourLeChat(r);
      if (q) { data.qualite_rendu = q.qualite_rendu; if (q.definition) data.definition = q.definition; phraseQualiteFilm = q.phrase; }
    }
  }
  const plans = t.statut === 'termine' && t.type === 'image' ? plansPourModele(t.resultat) : null;
  if (plans) data.plans = plans.data;
  if (data.photo_requise) {
    return {
      status: 'ok', source: SOURCE_STUDIO, data,
      message: ((data.photo_requise as Obj).projet === 'maison_neuve'
        ? MESSAGE_PHOTO_REQUISE_MAISON + ' La carte du chat affiche la raison, les consignes et le bouton « Envoyer une photo du terrain »'
        : MESSAGE_PHOTO_REQUISE + ' La carte du chat affiche la raison, les consignes et le bouton « Envoyer une photo de ma maison »') +
        ((data.photo_requise as Obj).ajuster_le_placement ? ' ainsi que « Ajuster le placement »' : '') + ' : ne les recopie pas.' + (plans?.phrase ?? ''),
    };
  }
  return {
    status: 'ok', source: SOURCE_STUDIO, data,
    message: 'Statut lu en base (écrit par la machine de rendu) à cet instant ; n’invente ni progression ni délai.' +
      ' Le suivi puis le résultat (images, film ou lien de visite) s’affichent dans une carte du chat sous ce message : inutile de recopier les liens ou les images dans ta réponse.' +
      (plans?.phrase ?? '') + phraseQualiteFilm + MESSAGE_ETAT_EN_DIRECT,
  };
}

/**
 * LOT P2 — défaut vu le 10/11 : sous l'image livrée, le texte de Mimmo disait encore « en attente » et « machine sans
 * signe de vie depuis 4 jours ». La carte du chat, elle, suit l'état réel ; le texte écrit au moment de l'outil ne
 * bouge plus. Le modèle ne fige donc dans son texte ni le statut ni l'état de la machine.
 */
export const MESSAGE_ETAT_EN_DIRECT =
  ' La carte affiche EN DIRECT le statut, la position dans la file et l’état de la machine de rendu, et se met à jour seule : ' +
  'ne recopie dans ton texte ni le statut (« en attente », « en cours »…), ni la phrase sur la machine de rendu, ni une durée d’attente ' +
  '(ils deviendraient faux dès que le rendu avance) ; renvoie simplement vers la carte.';

// =============================================================
// 7. Implémentation Supabase
// =============================================================

// deno-lint-ignore no-explicit-any
type ClientSb = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé (aucun type généré de la base) : chaînes de requêtes libres

const COLONNES_TRAVAIL = 'id,conversation_id,type,statut,progression,etape,resultat,elements_omis,erreur,cree_le,demarre_le,termine_le';
const COLONNES_PREP = 'id,conception_id,conversation_id,idu,empreinte,entree,volume,resume,cree_le';

function lever(e: { message?: string; code?: string; details?: string } | null): void {
  if (e) throw new Error(`${e.message ?? 'erreur'}${e.code ? ` (${e.code})` : ''}${e.details ? ` ${e.details}` : ''}`);
}

/**
 * `utilisateur` : client au JWT de l'utilisateur (RLS) — lectures et écritures de SES données (chat).
 * `admin` : service_role — statistiques anonymes de la file et sonde du type « image » ; en mission
 * (pas de JWT), il sert aussi aux lectures/écritures, toujours filtrées par user_id explicite.
 */
export function depotStudioSupabase(admin: ClientSb, utilisateur: ClientSb | null): DepotStudio {
  const db = utilisateur ?? admin;
  return {
    // LOT P2 : lecture seule, API publique Panoramax (instance IGN), délai borné ; ne lève jamais.
    couverturePhotoRue: (contour) => verifierCouverture(contour, fetch),
    async conception(userId, q) {
      let r = db.from('agent_conceptions').select('id,idu,commune,parcelle,regles_plu,programme,maj_le').eq('user_id', userId).neq('statut', 'archive');
      if (q.id) r = r.eq('id', q.id);
      else if (q.missionId) r = r.eq('mission_id', q.missionId);
      else if (q.idu) {
        // VIS-15 : la parcelle peut appartenir à une assiette groupée (idu principal différent) — lecture légère, choix ici.
        const { data: legeres, error: e1 } = await db.from('agent_conceptions').select('id,idu,maj_le,assiette:parcelle->assiette')
          .eq('user_id', userId).neq('statut', 'archive').order('maj_le', { ascending: false }).limit(30);
        lever(e1);
        const id = choisirConception((legeres ?? []) as LigneConceptionLegere[], [q.idu]);
        if (!id) return null;
        r = r.eq('id', id);
      }
      const { data, error } = await r.order('maj_le', { ascending: false }).limit(1);
      lever(error);
      return (data?.[0] ?? null) as ConceptionLue | null;
    },
    async derniereVersion(userId, conceptionId) {
      const { data, error } = await db.from('agent_conception_versions').select('n,modele_ref').eq('user_id', userId).eq('conception_id', conceptionId).order('n', { ascending: false }).limit(1);
      lever(error);
      const v = data?.[0];
      return v && typeof v.modele_ref === 'string' && v.modele_ref ? { n: Number(v.n), modele_ref: v.modele_ref } : null;
    },
    async enregistrerPreparation(userId, l) {
      const { data, error } = await db.from('studio_preparations').upsert({ ...l, user_id: userId }, { onConflict: 'user_id,empreinte', ignoreDuplicates: false }).select('id').single();
      lever(error);
      return String(data.id);
    },
    async preparation(userId, q) {
      let r = db.from('studio_preparations').select(COLONNES_PREP).eq('user_id', userId);
      if (q.id) r = r.eq('id', q.id);
      else if (q.conceptionId) r = r.eq('conception_id', q.conceptionId);
      else if (q.conversationId) r = r.eq('conversation_id', q.conversationId);
      else return null;
      // VIS-34 : la préparation COURANTE est la dernière mise à jour (un même calcul repris ne change que maj_le) — même
      // règle que l'écran (preparationBase.ts) ; avant, cree_le pouvait désigner une préparation plus ancienne.
      const { data, error } = await r.order('maj_le', { ascending: false }).order('cree_le', { ascending: false }).limit(1);
      lever(error);
      return (data?.[0] ?? null) as PreparationLue | null;
    },
    async typeRenduAutorise(type, options) {
      try {
        const { data, error } = await admin.rpc('_studio_job_options_valides', { p_type: type, p_options: options });
        return error ? null : data === true;
      } catch { return null; }
    },
    async statsFile() {
      try {
        // VIS-57 — activité RÉELLE de la machine : progression d'un rendu en cours (maj_le écrit par le worker) ou fin d'un
        // rendu qu'elle a traité (termine_le). Plus `maj_le` de toute ligne : une annulation, une relance ou une
        // correction d'un AUTRE acteur la modifiait et la durée affichée était fausse.
        const [att, enc, actCours, actFin] = await Promise.all([
          admin.from('studio_jobs').select('cree_le', { count: 'exact' }).eq('statut', 'en_attente').order('cree_le', { ascending: true }).limit(1),
          admin.from('studio_jobs').select('id', { count: 'exact', head: true }).eq('statut', 'en_cours'),
          admin.from('studio_jobs').select('maj_le').eq('statut', 'en_cours').not('worker_id', 'is', null).order('maj_le', { ascending: false }).limit(1),
          admin.from('studio_jobs').select('termine_le').in('statut', ['termine', 'echec']).not('worker_id', 'is', null).not('termine_le', 'is', null).order('termine_le', { ascending: false }).limit(1),
        ]);
        if (att.error || enc.error || actCours.error || actFin.error) return null;
        return { attente: att.count ?? 0, plusAncienneAttente: att.data?.[0]?.cree_le ?? null, enCours: enc.count ?? 0,
          derniereActivite: plusRecente(actCours.data?.[0]?.maj_le ?? null, actFin.data?.[0]?.termine_le ?? null) };
      } catch { return null; }
    },
    async signalMachine() {
      return lireSignalMachine(admin as unknown as Parameters<typeof lireSignalMachine>[0]);
    },
    async habillageTraces(userId, conversationId) {
      try {
        const { data, error } = await admin.from('copilot_action_runs').select('params')
          .eq('user_id', userId).eq('conversation_id', conversationId).eq('params->>origine', ORIGINE_TRACE_HABILLAGE)
          .order('created_at', { ascending: false }).limit(30);
        if (error || !Array.isArray(data)) return null;
        return data.map((l: { params?: unknown }) => l.params);
      } catch { return null; }
    },
    async tracesCommandeStudio(userId, conversationId, commande, limite) {
      try {
        const { data, error } = await admin.from('copilot_action_runs').select('message, params, created_at')
          .eq('user_id', userId).eq('conversation_id', conversationId).eq('params->>origine', 'studio').eq('params->>commande', commande)
          .order('created_at', { ascending: false }).limit(limite);
        if (error || !Array.isArray(data)) return null;
        return data.map((l: { message?: unknown; params?: unknown; created_at?: unknown }) => ({
          message: typeof l.message === 'string' ? l.message : null,
          params: l.params && typeof l.params === 'object' && !Array.isArray(l.params) ? l.params as Record<string, unknown> : null,
          createdAt: typeof l.created_at === 'string' ? l.created_at : null,
        }));
      } catch { return null; }
    },
    async causeEchec(jobId) {
      try {
        const { data, error } = await admin.from('client_errors').select('message')
          .eq('context->>job_id', jobId).order('created_at', { ascending: false }).limit(1);
        if (error || !Array.isArray(data) || !data.length) return null;
        const m = (data[0] as { message?: unknown }).message;
        return typeof m === 'string' && m.trim() ? m : null;
      } catch { return null; }
    },
    async travauxActifs(userId) {
      const { count, error } = await db.from('studio_jobs').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('statut', ['en_attente', 'en_cours']);
      lever(error);
      return count ?? 0;
    },
    async travailParDevis(userId, devisId) {
      const { data, error } = await db.from('studio_jobs').select(COLONNES_TRAVAIL).eq('user_id', userId).eq('fiche->>devis_id', devisId).limit(1);
      lever(error);
      return (data?.[0] ?? null) as TravailLu | null;
    },
    async jetonsDevis(userId, conversationId) {
      // Lecture serveur (service) bornée à l'utilisateur ET à la conversation ; aucun jeton
      // n'est accepté sans vérification de sa signature HMAC par lireJeton.
      const { data, error } = await admin.from('copilot_tool_calls').select('tool_output')
        .eq('user_id', userId).eq('conversation_id', conversationId).eq('tool_name', 'studio_lancer_rendu')
        .order('created_at', { ascending: false }).limit(DEVIS_RELUS_MAX);
      if (error || !Array.isArray(data)) return [];
      return data.map((l) => ((l as { tool_output?: { data?: { jeton_devis?: unknown } } }).tool_output?.data?.jeton_devis))
        .filter((j): j is string => typeof j === 'string');
    },
    async questionBriefPosee(userId, conversationId) {
      const { data, error } = await admin.from('copilot_tool_calls').select('tool_output')
        .eq('user_id', userId).eq('conversation_id', conversationId).eq('tool_name', 'studio_lancer_rendu')
        .order('created_at', { ascending: false }).limit(DEVIS_RELUS_MAX);
      if (error || !Array.isArray(data)) return false;
      return data.some((l) => (l as { tool_output?: { data?: { brief_requis?: unknown } } }).tool_output?.data?.brief_requis === true);
    },
    async sortiesExtension(userId, conversationId) {
      // LOT X3 : lecture serveur bornée à l'utilisateur ET à la conversation ; le projet est revalidé (lireProjetExtension).
      const { data, error } = await admin.from('copilot_tool_calls').select('tool_output')
        .eq('user_id', userId).eq('conversation_id', conversationId).eq('tool_name', 'extension_maison')
        .order('created_at', { ascending: false }).limit(10);
      if (error || !Array.isArray(data)) return [];
      return data.flatMap((l) => {
        const o = (l as { tool_output?: { status?: unknown; data?: unknown } }).tool_output;
        return o?.status === 'ok' && estObj(o.data) ? [o.data as Record<string, unknown>] : [];
      });
    },
    async optionsDernierRenduImage(userId, conversationId) {
      // LOT G7 — lecture sous l'identité de l'utilisateur (RLS) quand elle est disponible, bornée à SA conversation.
      const { data, error } = await db.from('studio_jobs').select('options').eq('user_id', userId).eq('conversation_id', conversationId)
        .eq('type', 'image').order('cree_le', { ascending: false }).limit(1);
      if (error || !Array.isArray(data) || !data.length) return null;
      const o = (data[0] as { options?: unknown }).options;
      return estObj(o) ? o : null;
    },
    async sortiesMaison(userId, conversationId) {
      // LOT G10b : même lecture bornée que l'extension ; le projet est revalidé (lireProjetMaison).
      const { data, error } = await admin.from('copilot_tool_calls').select('tool_output')
        .eq('user_id', userId).eq('conversation_id', conversationId).eq('tool_name', 'maison_neuve')
        .order('created_at', { ascending: false }).limit(10);
      if (error || !Array.isArray(data)) return [];
      return data.flatMap((l) => {
        const o = (l as { tool_output?: { status?: unknown; data?: unknown } }).tool_output;
        return o?.status === 'ok' && estObj(o.data) ? [o.data as Record<string, unknown>] : [];
      });
    },
    async dernierParcours(userId, conversationId) {
      const { data, error } = await admin.from('copilot_tool_calls').select('tool_name,created_at')
        .eq('user_id', userId).eq('conversation_id', conversationId).in('tool_name', ['extension_maison', 'maison_neuve'])
        .order('created_at', { ascending: false }).limit(1);
      if (error || !Array.isArray(data) || !data.length) return null;
      const n = (data[0] as { tool_name?: unknown }).tool_name;
      if (n !== 'extension_maison' && n !== 'maison_neuve') return null;
      // 23/11 : une mission de CONCEPTION terminée APRÈS le dernier pas du parcours maison / extension = la conversation
      // porte désormais ce projet-là (Ascain : extension du 17/11, conception collective du 23/11) → plus de parcours actif.
      const quand = (data[0] as { created_at?: unknown }).created_at;
      if (typeof quand === 'string') {
        const m = await admin.from('agent_missions').select('id').eq('user_id', userId).eq('conversation_id', conversationId)
          .eq('type', 'conception').in('statut', ['terminee', 'budget_atteint']).gt('termine_le', quand).limit(1);
        if (!m.error && Array.isArray(m.data) && m.data.length) return null;
      }
      return n;
    },
    // VIS-25 lot B : lecture serveur bornée à l'utilisateur ET à la conversation ; le modèle est revalidé à la lecture.
    sortiesModele: depotModeleSupabase(admin).sortiesModele,
    async messagesUtilisateur(userId, conversationId) {
      // VIS-71 : lecture serveur (service) bornée à l'utilisateur ET à la conversation ; seul le texte est relu.
      const { data, error } = await admin.from('copilot_messages').select('content,created_at')
        .eq('user_id', userId).eq('conversation_id', conversationId).eq('role', 'user')
        .order('created_at', { ascending: false }).limit(BRIEF_MESSAGES_RELUS);
      if (error || !Array.isArray(data)) return [];
      return data.flatMap((l) => {
        const ligne = l as { content?: unknown; created_at?: unknown };
        const texte = Array.isArray(ligne.content)
          ? ligne.content.map((c) => (estObj(c) && c.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('\n')
          : typeof ligne.content === 'string' ? ligne.content : '';
        return texte.trim() && typeof ligne.created_at === 'string' ? [{ texte, cree_le: ligne.created_at }] : [];
      });
    },
    async briefsMessages(userId, conversationId) {
      // Lecture serveur (service) bornée à l'utilisateur ET à la conversation ; le bloc est revalidé par briefDuMessage.
      const { data, error } = await admin.from('copilot_messages').select('content,created_at')
        .eq('user_id', userId).eq('conversation_id', conversationId).eq('role', 'user')
        .order('created_at', { ascending: false }).limit(BRIEF_MESSAGES_RELUS);
      if (error || !Array.isArray(data)) return [];
      return data.flatMap((l) => {
        const ligne = l as { content?: unknown; created_at?: unknown };
        const texte = Array.isArray(ligne.content)
          ? ligne.content.map((c) => (estObj(c) && c.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('\n') : '';
        return texte.includes('```' + BRIEF_BLOC_LANGUE) && typeof ligne.created_at === 'string' ? [{ texte, cree_le: ligne.created_at }] : [];
      });
    },
    async insererTravail(userId, l) {
      if (!utilisateur) throw new Error('Insertion de travail refusée sans session utilisateur.');
      const { data, error } = await utilisateur.from('studio_jobs').insert({ ...l, user_id: userId }).select(COLONNES_TRAVAIL).single();
      lever(error);
      return data as TravailLu;
    },
    async travail(userId, q) {
      let r = db.from('studio_jobs').select(COLONNES_TRAVAIL).eq('user_id', userId);
      if (q.id) r = r.eq('id', q.id);
      else if (q.conversationId) r = r.eq('conversation_id', q.conversationId);
      else return null;
      const { data, error } = await r.order('cree_le', { ascending: false }).limit(1);
      lever(error);
      return (data?.[0] ?? null) as TravailLu | null;
    },
    async positionFile(creeLe) {
      const { count, error } = await admin.from('studio_jobs').select('id', { count: 'exact', head: true }).eq('statut', 'en_attente').lt('cree_le', creeLe);
      return error ? null : (count ?? 0);
    },
    async urlSigneeRendu(chemin, secondes) {
      const { data, error } = await db.storage.from('studio-rendus').createSignedUrl(chemin, secondes);
      return error ? null : (data?.signedUrl ?? null);
    },
  };
}
