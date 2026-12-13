// src/lib/studio/suiviRenduLong.ts
// =============================================================================
// IMAGES-FILM-1 (12/12/2026) — SUIVI D'UN RENDU LONG (film ≈ 2 h 30, images, visite) dit en clair au client, dans la
// carte de suivi du chat et dans le rapport de mission : « en file / en cours / terminé / en panne », position dans la
// file quand elle est connue, état de la machine de rendu (signal de vie : « hors ligne depuis N »), relance possible.
//
// Avant ce lot (AUDIT-MODULES-3 § 3.5, ESSAI-FILM-L0 § 4) : la carte du chat ne lit pas le signal de vie de la machine
// (seul le bandeau de l'Espace 3D le lit) : PC éteint, elle dit « peut-être éteinte » après 10 min, sans certitude ;
// en échec, elle renvoie à « demander à Mimmo de relancer » sans bouton ; il n'y a pas d'e-mail (la carte EST la
// notification).
//
// Rien n'est inventé : l'état vient de `studio_jobs` (lu sous l'identité du client), la machine du signal de vie
// (rpc `studio_machine_etat`, VIS-60 ; absente : état DÉDUIT, dit comme tel), la position de la dernière réponse de
// l'outil `studio_etat_rendu` (datée comme telle). Les boutons envoient un MESSAGE à Mimmo (compté comme un message
// ordinaire, c'est dit) : aucun rendu n'est lancé sans passer par le chat, aucune facturation n'est modifiée.
// Interrupteur du site : SUIVI_RENDU_LONG_SITE_ACTIF, ÉTEINT par défaut (allumage d'essai local :
// `VITE_SUIVI_RENDU_ESSAI_LOCAL=1` avec le serveur de développement de Vite, jamais dans un `vite build`).
// Pur : aucun réseau, aucune horloge.
// =============================================================================
import { dureeLisible, vueMachineRendu, type SignalMachine, type VueMachineRendu } from './etatMachineRendu.ts';

export const SUIVI_RENDU_LONG_SITE_ACTIF = false;

export interface EnvEssaiSuivi {
  readonly DEV?: unknown;
  readonly PROD?: unknown;
  readonly VITE_SUIVI_RENDU_ESSAI_LOCAL?: unknown;
}

function envVite(): EnvEssaiSuivi | undefined {
  try {
    return (import.meta as unknown as { env?: EnvEssaiSuivi }).env;
  } catch {
    return undefined;
  }
}

/** Suivi long affiché : constante du code (production) OU essai local en développement (jamais en production). */
export function suiviRenduLongSiteActif(env: EnvEssaiSuivi | undefined = envVite()): boolean {
  return SUIVI_RENDU_LONG_SITE_ACTIF || (!!env && env.DEV === true && env.PROD !== true && env.VITE_SUIVI_RENDU_ESSAI_LOCAL === '1');
}

/** Les quatre états dits au client (+ annulé, + lecture en cours). */
export type EtatSuiviLong = 'lecture' | 'en_file' | 'en_cours' | 'termine' | 'en_panne' | 'annule';

export const LIBELLES_ETAT_SUIVI: Record<EtatSuiviLong, string> = {
  lecture: 'Lecture du suivi', en_file: 'En file', en_cours: 'En cours', termine: 'Terminé', en_panne: 'En panne', annule: 'Annulé',
};

/** Travail suivi (champs lus de `studio_jobs`). */
export interface TravailSuiviLong {
  readonly type: string;
  readonly statut: string;
  readonly cree_le: string;
  readonly demarre_le?: string | null;
  readonly maj_le?: string | null;
  readonly termine_le?: string | null;
  readonly options?: unknown;
}

/** Bouton de la carte : envoie `message` à Mimmo (un message ordinaire du chat). */
export interface ActionSuivi {
  readonly code: 'relancer' | 'verifier';
  readonly libelle: string;
  readonly message: string;
}

export interface VueSuiviLong {
  readonly etat: EtatSuiviLong;
  readonly libelle: string;
  /** Position dans la file, datée (dernière vérification par Mimmo) ; null : inconnue. */
  readonly position: string | null;
  /** État de la machine de rendu utile au client ; null : rien d'utile à dire. */
  readonly machine: string | null;
  /** Vrai si l'état de la machine vient du signal de vie (sinon déduction). */
  readonly machineCertaine: boolean;
  /** Repère de durée (film final de 60 s seulement : mesuré) et temps écoulé ; null sinon. */
  readonly duree: string | null;
  readonly actions: readonly ActionSuivi[];
  /** Rappel affiché sous les boutons ; null sans bouton. */
  readonly noteActions: string | null;
}

/** Attente (ou silence) au-delà de laquelle « Vérifier » est proposé. */
export const SEUIL_VERIFIER_MS = 10 * 60_000;
/** Mesuré le 28/11/2026 (PLAN-ALLUMAGE § 7) : film final de 60 s rendu en 2 h 26 min 39 s, livré en 1920 × 1080. */
export const DUREE_FILM_60S_MESUREE_MS = (2 * 3600 + 26 * 60 + 39) * 1000;
export const REPERE_FILM_60S = 'Repère : le dernier film final de 60 s mesuré a demandé 2 h 26 de rendu (28/11/2026) ; sans garantie.';
export const NOTE_ACTIONS = 'Chaque bouton envoie un message à Mimmo (compté comme un message ordinaire).';
export const NOTE_PAS_DE_COURRIEL = 'Aucun e-mail n’est envoyé : cette carte et le Dossier 3D préviennent de la fin du rendu.';

const NOM: Record<string, { le: string; du: string }> = {
  film: { le: 'le film', du: 'du film' }, visite360: { le: 'la visite 360°', du: 'de la visite 360°' }, image: { le: 'l’image', du: 'de l’image' },
};
const nom = (type: string) => NOM[type] ?? { le: 'le rendu', du: 'du rendu' };
const t = (iso: string | null | undefined): number => (iso ? Date.parse(iso) : Number.NaN);
const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Phrase de position, datée ; null si la position n'est pas connue. */
export function phrasePositionFile(position: number | null | undefined): string | null {
  if (typeof position !== 'number' || !Number.isInteger(position) || position < 0) return null;
  const devant = position === 0 ? 'aucun rendu devant le vôtre' : `${position} rendu${position > 1 ? 's' : ''} devant le vôtre`;
  return `Position dans la file (dernière vérification par Mimmo) : ${devant}.`;
}

/** Phrase « machine » pour un rendu EN COURS quand la machine ne répond plus (certain) ; null sinon. */
function machinePendantRendu(v: VueMachineRendu, type: string): string | null {
  if (v.etat === 'hors_ligne' && v.certain && v.horsLigneDepuisMs !== null) {
    return `La machine de rendu ne répond plus depuis ${dureeLisible(v.horsLigneDepuisMs)} : le rendu ${nom(type).du} est peut-être interrompu. Cette carte se mettra à jour dès qu’elle reprendra.`;
  }
  if (v.etat === 'degradee' && v.certain) return `${v.titre} Le rendu ${nom(type).du} peut être ralenti ou interrompu.`;
  return null;
}

/**
 * Vue du suivi long. `travail` null : pas encore relu. `positionFile` : sortie de `studio_etat_rendu` (null : inconnue).
 * `signal` : ligne de `studio_machine_etat()` (null : rpc absente ou aucune ligne → état déduit, dit comme tel).
 */
export function vueSuiviLong(o: {
  readonly travail: TravailSuiviLong | null;
  readonly positionFile?: number | null;
  readonly signal: SignalMachine | null;
  readonly maintenant: number;
}): VueSuiviLong {
  const vide = { position: null, machine: null, machineCertaine: false, duree: null, actions: [] as ActionSuivi[], noteActions: null };
  const tr = o.travail;
  if (!tr) return { ...vide, etat: 'lecture', libelle: LIBELLES_ETAT_SUIVI.lecture };
  const n = nom(tr.type);
  const machine = vueMachineRendu({
    signal: o.signal, file: [{ type: tr.type, statut: tr.statut, cree_le: tr.cree_le, demarre_le: tr.demarre_le, maj_le: tr.maj_le, termine_le: tr.termine_le }],
    derniereActiviteFile: tr.maj_le ?? tr.demarre_le ?? null, maintenant: o.maintenant,
  });
  const filmFinal60 = tr.type === 'film' && estObj(tr.options) && tr.options.duree_s === 60 && tr.options.qualite !== 'apercu';
  const verifier: ActionSuivi = { code: 'verifier', libelle: 'Vérifier où en est le rendu', message: `Où en est ${tr.type === 'film' ? 'mon film' : tr.type === 'image' ? 'mon image' : tr.type === 'visite360' ? 'ma visite 360°' : 'mon rendu'} ?` };
  const relancer: ActionSuivi = { code: 'relancer', libelle: `Relancer ${n.le}`, message: `Relance le rendu ${n.du}.` };
  const avec = (actions: ActionSuivi[]) => ({ actions, noteActions: actions.length ? NOTE_ACTIONS : null });

  switch (tr.statut) {
    case 'en_attente': {
      const attente = Number.isFinite(t(tr.cree_le)) ? Math.max(0, o.maintenant - t(tr.cree_le)) : 0;
      return {
        etat: 'en_file', libelle: LIBELLES_ETAT_SUIVI.en_file,
        position: phrasePositionFile(o.positionFile),
        machine: machine.messageClient, machineCertaine: machine.certain,
        duree: filmFinal60 ? REPERE_FILM_60S : null,
        ...avec(attente > SEUIL_VERIFIER_MS ? [verifier] : []),
      };
    }
    case 'en_cours': {
      const debut = t(tr.demarre_le);
      const ecoule = Number.isFinite(debut) ? Math.max(0, o.maintenant - debut) : null;
      const silence = Number.isFinite(t(tr.maj_le ?? tr.demarre_le)) ? Math.max(0, o.maintenant - t(tr.maj_le ?? tr.demarre_le)) : 0;
      const m = machinePendantRendu(machine, tr.type);
      const depasse = filmFinal60 && ecoule !== null && ecoule > DUREE_FILM_60S_MESUREE_MS * 1.5;
      const duree = ecoule === null ? (filmFinal60 ? REPERE_FILM_60S : null)
        : `Rendu démarré il y a ${dureeLisible(ecoule)}.${filmFinal60 ? ` ${REPERE_FILM_60S}${depasse ? ' Celui-ci est plus long que ce repère.' : ''}` : ''}`;
      return {
        etat: 'en_cours', libelle: LIBELLES_ETAT_SUIVI.en_cours, position: null,
        machine: m, machineCertaine: m !== null,
        duree,
        ...avec(m !== null || silence > SEUIL_VERIFIER_MS ? [verifier] : []),
      };
    }
    case 'termine':
      return { ...vide, etat: 'termine', libelle: LIBELLES_ETAT_SUIVI.termine };
    case 'echec':
      return { ...vide, etat: 'en_panne', libelle: LIBELLES_ETAT_SUIVI.en_panne, ...avec([relancer]) };
    case 'annule':
      return { ...vide, etat: 'annule', libelle: LIBELLES_ETAT_SUIVI.annule, ...avec([relancer]) };
    default:
      return { ...vide, etat: 'lecture', libelle: LIBELLES_ETAT_SUIVI.lecture };
  }
}

/**
 * Ligne « machine de rendu » d'un module de mission EN ATTENTE (film M15, images M14 du rapport de mission) : dite
 * seulement si elle est CERTAINE (signal de vie) et utile (hors ligne, indisponible) ; null sinon — aucune déduction ici.
 * `rpc studio_machine_etat` absente : null.
 */
export function ligneMachineMission(signal: SignalMachine | null, maintenant: number, quoi: 'film' | 'image'): string | null {
  if (!signal) return null;
  const v = vueMachineRendu({ signal, file: [{ type: quoi, statut: 'en_attente', cree_le: new Date(maintenant).toISOString() }], maintenant });
  if (!v.certain || (v.etat !== 'hors_ligne' && v.etat !== 'degradee')) return null;
  return `${v.titre} Le rendu reprendra automatiquement à son retour, sans rien relancer.`;
}
