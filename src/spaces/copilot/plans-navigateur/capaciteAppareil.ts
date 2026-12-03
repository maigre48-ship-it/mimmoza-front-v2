// src/spaces/copilot/plans-navigateur/capaciteAppareil.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — OÙ LIRE UN PLAN LOURD : dans le navigateur du client quand l'appareil en est capable, sinon par
// le service moteur de Mimmoza (et, plus tard, une machine louée à la demande), sinon un message clair.
// Module PUR (testé par capaciteAppareil.test.ts) : aucune lecture de fichier, aucun réseau.
//
// Repères MESURÉS (journal CALCULS-NAVIGATEUR-1, VM Linux 2 cœurs, Node 22, même paquet et même pdf.js que le site) sur
// trois planches réelles (mesures seulement) : 6,5 à 35,8 Mo dont 1,9 à 3,9 Mo de dessin → 8 à 29 s de lecture, pic de
// mémoire du processus 0,41 à 0,53 Go, résultat de 0,01 à 0,7 Mo. Le modèle ci-dessous les SURESTIME (×1,3 à ×2) ;
// le temps d'ESSAI (`essaiCalcul`, ~0,1 s) rapporte la vitesse de l'appareil à celle de la VM ; la mémoire de
// l'appareil (`navigator.deviceMemory`, Chrome / Edge seulement, plafonnée à 8 Go par le navigateur) borne la taille.
// =============================================================================

/** Ce que le navigateur dit de l'appareil (rien n'est deviné : null = inconnu). */
export interface Appareil {
  /** `navigator.deviceMemory` (Go, arrondi par le navigateur : 0,25 à 8) ; null si non exposé (Firefox, Safari). */
  readonly memoireGo: number | null;
  /** `navigator.hardwareConcurrency` ; null si non exposé. */
  readonly coeurs: number | null;
  /** Web Worker disponible. */
  readonly worker: boolean;
}

export function lireAppareil(nav: unknown = typeof navigator !== 'undefined' ? navigator : null, avecWorker = typeof Worker !== 'undefined'): Appareil {
  const n = (nav ?? {}) as { deviceMemory?: unknown; hardwareConcurrency?: unknown };
  const memoire = typeof n.deviceMemory === 'number' && Number.isFinite(n.deviceMemory) && n.deviceMemory > 0 ? n.deviceMemory : null;
  const coeurs = typeof n.hardwareConcurrency === 'number' && Number.isFinite(n.hardwareConcurrency) && n.hardwareConcurrency > 0 ? n.hardwareConcurrency : null;
  return { memoireGo: memoire, coeurs, worker: avecWorker };
}

/* ───────────── Seuils (mêmes valeurs que le paquet importPlans et import-plans-v1) ───────────── */

/** Au-delà, un PDF part au service moteur (SEUIL_SERVICE_MOTEUR_PDF_OCTETS du paquet, SEUIL_MOTEUR_PDF de l'Edge). */
export const SEUIL_LOURD_PDF = 10 * 1024 * 1024;
/** Au-delà de ce poids de DESSIN (PDF hors images, ou DXF), idem (SEUIL_SERVICE_MOTEUR_OCTETS du paquet). */
export const SEUIL_LOURD_DESSIN = 512 * 1024;
/** Plafond absolu d'un PDF, images comprises (TAILLE_MAX_PDF du paquet). */
export const TAILLE_MAX_PDF = 150 * 1024 * 1024;
/** Plafond du DESSIN (TAILLE_MAX_PLAN du paquet). */
export const TAILLE_MAX_DESSIN = 25 * 1024 * 1024;
/** Le paquet ne lit que les 20 premières pages : au-delà, ce n'est pas une planche de plans (règlement, notice…). */
export const PAGES_MAX_PLANCHE = 20;

/** Durée sur la VM de référence (s) : socle + par Mo de fichier + par Mo de DESSIN (ajusté, prudent, sur 3 planches). */
export const SECONDES_SOCLE = 6;
export const SECONDES_PAR_MO_FICHIER = 0.3;
export const SECONDES_PAR_MO_DESSIN = 2;
/** Mémoire estimée (Mo) : socle + facteur × taille du fichier (pics mesurés 0,41 à 0,53 Go). */
export const MEMOIRE_SOCLE_MO = 380;
export const MEMOIRE_PAR_MO = 4.5;
/** Part de la mémoire de l'appareil qu'un onglet peut raisonnablement prendre. */
export const PART_MEMOIRE_ONGLET = 0.25;
/** Au-delà de cette durée estimée, on ne fait pas attendre l'utilisateur : service moteur. */
export const DUREE_MAX_NAVIGATEUR_S = 180;
/** Durée de `essaiCalcul` sur la VM de référence (ms), mesurée (journal). */
export const ESSAI_REF_MS = 100;

export type Voie =
  /** Fichier léger : l'Edge le lit en moins de 2 s, rien à faire ici. */
  | { readonly voie: 'serveur'; readonly raison: string }
  | { readonly voie: 'navigateur'; readonly raison: string; readonly estimationS: number; readonly memoireEstimeeMo: number }
  | { readonly voie: 'service-moteur'; readonly raison: string }
  | { readonly voie: 'impossible'; readonly raison: string };

export interface EntreeChoix {
  readonly format: 'pdf' | 'dxf';
  readonly octets: number;
  /** Poids du DESSIN (PDF hors images) s'il est connu ; sinon = octets. */
  readonly octetsDessin?: number | null;
  readonly pages?: number | null;
  readonly appareil: Appareil;
  /** Durée de `essaiCalcul` sur cet appareil (ms), si elle a été mesurée. */
  readonly essaiMs?: number | null;
}

const mo = (o: number) => o / 1048576;
const arrondi = (x: number) => Math.round(x * 10) / 10;

export function memoireEstimeeMo(octets: number): number { return Math.round(MEMOIRE_SOCLE_MO + MEMOIRE_PAR_MO * mo(octets)); }

/** Durée estimée (s) ; l'essai rapporte la vitesse de l'appareil à la référence (borné : ×0,25 à ×8). */
export function dureeEstimeeS(octets: number, octetsDessin: number, essaiMs: number | null | undefined, coeurs: number | null): number {
  let facteur = 1;
  if (typeof essaiMs === 'number' && essaiMs > 0) facteur = Math.min(8, Math.max(0.25, essaiMs / ESSAI_REF_MS));
  else if (coeurs !== null && coeurs <= 2) facteur = 2;
  return arrondi((SECONDES_SOCLE + SECONDES_PAR_MO_FICHIER * mo(octets) + SECONDES_PAR_MO_DESSIN * mo(octetsDessin)) * facteur);
}

/** Choix de la voie de lecture d'un plan. */
export function choisirVoie(e: EntreeChoix): Voie {
  const dessin = e.octetsDessin ?? e.octets;
  if (e.pages != null && e.pages > PAGES_MAX_PLANCHE) return { voie: 'serveur', raison: `${e.pages} pages : document plutôt qu’une planche de plans (lecture habituelle).` };
  if (e.format === 'pdf' && e.octets > TAILLE_MAX_PDF) return { voie: 'impossible', raison: `PDF de plus de ${mo(TAILLE_MAX_PDF)} Mo : envoyez un plan par niveau (une page par fichier).` };
  // Poids du dessin : connu pour un DXF (tout le fichier) ou mesuré dans le Worker pour un PDF (hors images).
  if ((e.format === 'dxf' || e.octetsDessin != null) && dessin > TAILLE_MAX_DESSIN) return { voie: 'impossible', raison: `Plus de ${mo(TAILLE_MAX_DESSIN)} Mo de dessin : envoyez un plan par niveau.` };
  const lourd = (e.format === 'pdf' && e.octets > SEUIL_LOURD_PDF) || dessin > SEUIL_LOURD_DESSIN;
  if (!lourd) return { voie: 'serveur', raison: 'plan léger : lu par le serveur en quelques secondes' };
  if (!e.appareil.worker) return { voie: 'service-moteur', raison: 'ce navigateur ne permet pas de calculer en arrière-plan' };
  const besoin = memoireEstimeeMo(e.octets);
  if (e.appareil.memoireGo !== null) {
    const budget = e.appareil.memoireGo * 1024 * PART_MEMOIRE_ONGLET;
    if (besoin > budget) return { voie: 'service-moteur', raison: `mémoire de l’appareil insuffisante (${e.appareil.memoireGo} Go annoncés, ~${besoin} Mo nécessaires)` };
  } else if (e.appareil.coeurs !== null && e.appareil.coeurs <= 2 && besoin > 500) {
    return { voie: 'service-moteur', raison: 'appareil modeste (2 cœurs, mémoire inconnue) pour une planche de cette taille' };
  }
  const s = dureeEstimeeS(e.octets, dessin, e.essaiMs, e.appareil.coeurs);
  if (s > DUREE_MAX_NAVIGATEUR_S) return { voie: 'service-moteur', raison: `lecture estimée à ${Math.round(s)} s sur cet appareil` };
  return { voie: 'navigateur', raison: `appareil capable (${e.appareil.coeurs ?? '?'} cœurs, ${e.appareil.memoireGo ?? '?'} Go annoncés)`, estimationS: s, memoireEstimeeMo: besoin };
}

/**
 * Essai de calcul (~0,1 s) : travail FIXE proche de la reconnaissance (tri de nombres, distances, tables). Rend sa durée
 * en ms ; `ESSAI_REF_MS` est sa durée sur la machine de référence.
 */
export function essaiCalcul(maintenant: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())): number {
  const t0 = maintenant();
  let graine = 12345;
  const alea = () => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return graine / 0x7fffffff; };
  const n = 120_000;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i += 1) { xs[i] = alea() * 1000; ys[i] = alea() * 1000; }
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => xs[a]! - xs[b]! || ys[a]! - ys[b]!);
  const cases = new Map<string, number>();
  let s = 0;
  for (let k = 1; k < n; k += 1) {
    const a = idx[k - 1]!, b = idx[k]!;
    s += Math.hypot(xs[b]! - xs[a]!, ys[b]! - ys[a]!);
    const c = `${Math.floor(xs[b]! / 10)}|${Math.floor(ys[b]! / 10)}`;
    cases.set(c, (cases.get(c) ?? 0) + 1);
  }
  if (!Number.isFinite(s) || cases.size === 0) throw new Error('essai incohérent');
  return Math.max(1, maintenant() - t0);
}

/** Candidat à une lecture dans le navigateur, d'après ce que la page sait déjà (type, taille, pages lues pour le texte). */
export function estCandidatLecture(e: { readonly type: string; readonly octets: number; readonly pages?: number | null }): 'pdf' | 'dxf' | null {
  if (e.type === 'application/pdf') {
    if (e.pages != null && e.pages > PAGES_MAX_PLANCHE) return null;
    return e.octets > SEUIL_LOURD_DESSIN ? 'pdf' : null;
  }
  if (e.type === 'image/vnd.dxf') return e.octets > SEUIL_LOURD_DESSIN ? 'dxf' : null;
  return null;
}

export const arrondiS = arrondi;
