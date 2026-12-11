// src/spaces/copilot/plans-navigateur/lecturePlanPiece.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — branchement dans la préparation des pièces jointes du chat (televersement.ts) : pour un plan
// LOURD que l'appareil sait lire, la lecture est faite ICI (Web Worker) et seul le RÉSULTAT est déposé à côté de la
// pièce jointe (`<chemin>.lecture-plan.json`, ~0,7 Mo pour une planche de 35 Mo). L'Edge import-plans-v1 le revalide
// et s'en sert au lieu de confier la planche au service moteur (qui dépend du PC de Mimmoza).
// Règle de choix (capaciteAppareil.ts) : navigateur si capable → sinon service moteur → sinon message clair.
// Toute issue autre qu'un succès laisse la voie habituelle intacte : rien n'est perdu, rien n'est bloqué.
// Voie « résultat seul » (le PDF n'est pas téléversé) : `corpsResultatSeul`, pour un appel direct d'import-plans-v1.
// =============================================================================
import { cheminLectureNavigateur, type LectureNavigateur } from '../../../../supabase/functions/_shared/plansNavigateur/contrat.ts';
import { choisirVoie, estCandidatLecture, lireAppareil, type Appareil } from './capaciteAppareil.ts';
import { lirePlanDansLeNavigateur, type IssueLecturePlan, type OptionsLecturePlan } from './lecturePlanNavigateur.ts';
import { lectureReponsesActiveSite } from './blocReponsesPlan.ts';
import { memoriserPlanDeLOnglet } from './reponsesPlan.ts';

type Obj = Record<string, unknown>;

export interface EntreePiecePlan {
  readonly fichier: Blob;
  /** Type MIME de la pièce (application/pdf, image/vnd.dxf). */
  readonly type: string;
  /** Chemin de stockage de la pièce jointe (dossier de l'utilisateur). */
  readonly chemin: string;
  /** Pages lues par l'extraction du texte (PDF), si connues. */
  readonly pages?: number | null;
  readonly signal?: AbortSignal;
  surEtape?(texte: string): void;
  /** Dépôt dans le bucket des pièces jointes (même fonction que la pièce jointe). */
  deposer(chemin: string, contenu: Blob): Promise<void>;
  readonly appareil?: Appareil;
  lire?(o: OptionsLecturePlan): Promise<IssueLecturePlan>;
  /** LECTURE-REPONSES-1 : garder le fichier dans la page pour une relecture avec réponses (défaut : interrupteur du site). */
  readonly memoriser?: boolean;
  /**
   * LECTURE-PLANS-22 : le service de calcul de Mimmoza lit-il les planches lourdes ? `false` : quand la lecture sur
   * l'appareil n'aboutit pas, le message le dit et donne les solutions (aucune promesse) ; absent : texte d'avant.
   * Valeur du site : `serviceMoteurPlansSite()` (VITE_SERVICE_MOTEUR_PLANS=actif).
   */
  readonly serviceMoteur?: boolean;
}

/** LECTURE-PLANS-22 : interrupteur du site VITE_SERVICE_MOTEUR_PLANS=actif (comparaison stricte), éteint par défaut. */
export function serviceMoteurPlansSite(env?: Readonly<Record<string, unknown>> | null): boolean {
  const e = env !== undefined ? env : (import.meta as unknown as { env?: Readonly<Record<string, unknown>> }).env;
  return e?.['VITE_SERVICE_MOTEUR_PLANS'] === 'actif';
}

/** LECTURE-PLANS-22 : planche lourde non lue sur l'appareil, sans service de calcul : ce qui se passe et quoi faire. */
export const SANS_SERVICE =
  'le serveur de Mimmoza ne peut pas la lire non plus pour l’instant (service de calcul pas encore en service). '
  + 'Rejoignez-la depuis un ordinateur avec Chrome ou Edge, ou exportez un PDF par niveau sans images (moins de 10 Mo) ou un DXF';

export interface SortiePiecePlan {
  /** Chemin du résultat déposé ; null si la voie habituelle reste. */
  readonly lecturePath: string | null;
  /** Ligne ajoutée à la pastille ; null si rien à dire. */
  readonly detail: string | null;
}

const RIEN: SortiePiecePlan = { lecturePath: null, detail: null };
const REPLI = 'le plan sera lu par le service de calcul de Mimmoza';

export async function lirePlanPourPiece(e: EntreePiecePlan): Promise<SortiePiecePlan> {
  const format = estCandidatLecture({ type: e.type, octets: e.fichier.size, pages: e.pages ?? null });
  if (!format) return RIEN;
  const appareil = e.appareil ?? lireAppareil();
  const pre = choisirVoie({ format, octets: e.fichier.size, pages: e.pages ?? null, appareil });
  if (pre.voie === 'serveur') return RIEN;
  if (pre.voie === 'impossible') return { lecturePath: null, detail: pre.raison };
  const sansService = e.serviceMoteur === false;
  if (pre.voie === 'service-moteur') {
    return { lecturePath: null, detail: sansService ? `Planche lourde non lue sur cet appareil (${pre.raison}) : ${SANS_SERVICE}.` : `Planche lourde : ${REPLI} (${pre.raison}).` };
  }
  const nom = e.chemin.split('/').pop()?.replace(/^\d{8}-\d{6}-/, '') ?? 'plan';
  e.surEtape?.(`Lecture du plan « ${nom} » sur cet appareil…`);
  let octets: Uint8Array;
  const repli = sansService ? SANS_SERVICE : REPLI;
  try { octets = new Uint8Array(await e.fichier.arrayBuffer()); } catch { return { lecturePath: null, detail: `Lecture sur cet appareil impossible : ${repli}.` }; }
  const issue = await (e.lire ?? lirePlanDansLeNavigateur)({
    chemin: e.chemin, octets, appareil, estimationS: pre.estimationS,
    ...(e.signal ? { signal: e.signal } : {}),
    surProgression: (part, texte) => e.surEtape?.(`Plan « ${nom} » : ${texte.includes('%') ? texte : `${texte} (${Math.round(part * 100)} %)`}`),
  });
  if (!issue.ok) {
    if (issue.motif === 'autre-voie' && issue.voie?.voie === 'serveur') return RIEN;
    if (issue.motif === 'annule') return { lecturePath: null, detail: `Lecture sur cet appareil annulée : ${repli}.` };
    return { lecturePath: null, detail: `${issue.message.replace(/\.$/, '')} : ${repli}.` };
  }
  const json = JSON.stringify(issue.lecture);
  const cible = cheminLectureNavigateur(e.chemin);
  try {
    e.surEtape?.(`Envoi du plan lu « ${nom} » (${Math.max(1, Math.round(json.length / 1024))} Ko)…`);
    await e.deposer(cible, new Blob([json], { type: 'application/json' }));
  } catch {
    return { lecturePath: null, detail: `Plan lu sur cet appareil mais résultat non envoyé : ${repli}.` };
  }
  // LECTURE-REPONSES-1 : fichier gardé dans la page pour le relire avec les réponses de la carte (interrupteur du site).
  if (e.memoriser ?? lectureReponsesActiveSite()) memoriserPlanDeLOnglet(e.chemin, { fichier: e.fichier, deposer: e.deposer });
  return { lecturePath: cible, detail: `Plan lu sur cet appareil en ${Math.max(1, Math.round(issue.lecture.lecteur.dureeMs / 1000))} s (seul le résultat, ${Math.max(1, Math.round(json.length / 1024))} Ko, est envoyé à Mimmoza)` };
}

/**
 * Voie « RÉSULTAT SEUL » : corps d'un appel direct de l'Edge import-plans-v1 quand le PDF n'est PAS téléversé. Le chemin
 * reste celui que la pièce aurait eu (dossier de l'utilisateur) : le serveur y vérifie le nom et le format, refait
 * tout ce qui découle du plan et ne télécharge rien.
 */
export function corpsResultatSeul(lecture: LectureNavigateur, o: { conversationId?: string | null; adresse?: string | null; enregistrer?: boolean } = {}): Obj {
  return {
    pieces_jointes: [lecture.chemin],
    ...(Object.keys(lecture.options.reponses).length ? { reponses: lecture.options.reponses } : {}),
    ...(o.adresse ? { adresse: o.adresse } : {}),
    ...(o.enregistrer === false ? { enregistrer: false } : {}),
    ...(o.conversationId ? { conversation_id: o.conversationId } : {}),
    lecture_navigateur: lecture,
  };
}
