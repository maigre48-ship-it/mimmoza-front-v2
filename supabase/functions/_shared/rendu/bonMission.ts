// supabase/functions/_shared/rendu/bonMission.ts
// =============================================================================
// MISSION-IMAGES-1 (15/12/2026) — « BON DE RENDU » d'une mission à la carte : M14 (images) et M15 (film) exécutés À PARTIR DE
// LA MAQUETTE 3D PROPOSÉE PAR M07 (/maquette-3d), sans service moteur, sans Atelier, sans tâche de fond.
// -----------------------------------------------------------------------------
// Pourquoi un bon : la maquette de M07 est dessinée, meublée et exportée en .glb PAR LE NAVIGATEUR (planPropose.ts,
// exportGlb) ; le serveur de la mission n'a donc pas de fichier à rendre, et une mission synchrone (95 s) ne peut pas
// attendre un rendu de plusieurs minutes. La mission émet donc, pour M14 / M15, un bon SIGNÉ (HMAC, secret
// RENDU_DEVIS_SECRET, domaine séparé de celui des devis) : « ce compte a commandé, dans la mission X, n vues / le film, au
// prix figé de J jetons ». Le panneau « Images & film pro » de la maquette présente ce bon à commande-image-v1, qui en
// fait une commande ordinaire (rendu_commandes : réservation, PC d'Albé, règlement à la livraison, remboursement si rien
// n'est livré). La mission, elle, ne débite RIEN pour ces modules (ligne réglée sans résultat montré → rendue à la
// clôture) : il n'existe qu'UN débit, celui de la livraison.
//
// Règles :
//   · un bon = un compte, une mission, un module ; il ne se convertit qu'en UNE commande (clé d'idempotence tirée du
//     bon : une deuxième confirmation retrouve la première commande, jamais une deuxième réservation) ;
//   · prix = min(forfait figé au devis de la mission, prix du catalogue en vigueur) : jamais plus que ce que le client a
//     accepté, jamais plus que le catalogue ;
//   · valable 30 jours (DUREE_BON_MS) ; passé ce délai, rien n'a été débité et le bon est refusé (le client commande
//     alors au prix du catalogue, comme hors mission).
// INTERRUPTEURS (liste COPILOT_INTERRUPTEURS, ÉTEINTS par défaut ; seule la valeur exacte « actif » allume) :
//   · COPILOT_MISSION_RENDUS_MAQUETTE : M14 / M15 vendables en mission « depuis la maquette » (copilot-chat) et bons
//     acceptés (commande-image-v1). Éteint : aucun bon émis ; un bon présenté est refusé ;
//   · COPILOT_FILM_MAQUETTE_PAYANT : le film lancé depuis la maquette HORS mission passe par une commande payante
//     (M15, 149 € HT) au lieu du travail gratuit d'aujourd'hui. ÉTEINT et non allumé par ce lot (décision d'Albé).
// Module PUR (crypto Web seulement) : chargé par copilot-chat ET par commande-image-v1, testé sous Node.
// =============================================================================
import { valeurInterrupteur } from '../config/interrupteurs.ts';

export const INTERRUPTEUR_MISSION_RENDUS_MAQUETTE = 'COPILOT_MISSION_RENDUS_MAQUETTE';
export const INTERRUPTEUR_FILM_MAQUETTE_PAYANT = 'COPILOT_FILM_MAQUETTE_PAYANT';
export const rendusMaquetteActifs = (lire: (k: string) => string | undefined): boolean =>
  valeurInterrupteur(lire, INTERRUPTEUR_MISSION_RENDUS_MAQUETTE) === 'actif';
export const filmMaquettePayant = (lire: (k: string) => string | undefined): boolean =>
  valeurInterrupteur(lire, INTERRUPTEUR_FILM_MAQUETTE_PAYANT) === 'actif';

/** Secret de signature (le même que celui des devis de commande-image-v1 ; domaine HMAC distinct). */
export const SECRET_BON = 'RENDU_DEVIS_SECRET';
export const SECRET_BON_MIN = 16;
export const DUREE_BON_MS = 30 * 24 * 3600_000;
/** « Vue » portée par une commande de film dans rendu_commandes (colonne vues : 1 à 6 chaînes). */
export const VUE_FILM = 'film_60s';

export type ModuleBon = 'M14' | 'M15';
export type AmbianceBon = 'jour' | 'fin_de_journee' | 'crepuscule';
const AMBIANCES: readonly AmbianceBon[] = ['jour', 'fin_de_journee', 'crepuscule'];

export interface BonRendu {
  readonly v: 1;
  /** Compte (JWT vérifié de la mission). */
  readonly u: string;
  /** Clé de la mission (missionId du configurateur). */
  readonly m: string;
  readonly k: ModuleBon;
  /** M14 : vues choisies au devis de la mission (1 à 6) ; M15 : []. */
  readonly vues: readonly string[];
  readonly amb: AmbianceBon;
  /** Forfait figé au devis de la mission (jetons) : plafond du prix de la commande. */
  readonly j: number;
  readonly conv: string | null;
  readonly emis: number;
  readonly exp: number;
}

const DOMAINE_HMAC = 'rendu-bon-mission-v1:';
const PREFIXE = 'bon1.';
const enc = new TextEncoder();
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_VUE = /^[a-z_]{1,40}$/;

function b64url(o: Uint8Array): string {
  let s = '';
  for (const x of o) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function deB64url(t: string): Uint8Array<ArrayBuffer> {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));
  const o = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
async function cle(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < SECRET_BON_MIN) throw new Error('Secret des bons absent ou trop court');
  return await crypto.subtle.importKey('raw', enc.encode(DOMAINE_HMAC + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Forme d'un bon (pur) : null si valide, sinon la raison. */
export function defautBon(b: unknown): string | null {
  const o = b as Partial<BonRendu> | null;
  if (!o || typeof o !== 'object' || o.v !== 1) return 'bon illisible';
  if (!RE_UUID.test(String(o.u))) return 'compte du bon invalide';
  if (typeof o.m !== 'string' || !/^[A-Za-z0-9_-]{6,120}$/.test(o.m)) return 'mission du bon invalide';
  if (o.k !== 'M14' && o.k !== 'M15') return 'module du bon invalide';
  if (!Array.isArray(o.vues) || o.vues.some((x) => typeof x !== 'string' || !RE_VUE.test(x))) return 'vues du bon invalides';
  if (o.k === 'M14' && (o.vues.length < 1 || o.vues.length > 6 || new Set(o.vues).size !== o.vues.length)) return 'vues du bon invalides';
  if (o.k === 'M15' && o.vues.length !== 0) return 'vues du bon invalides';
  if (!AMBIANCES.includes(o.amb as AmbianceBon)) return 'ambiance du bon invalide';
  if (!Number.isInteger(o.j) || (o.j as number) < 1 || (o.j as number) > 1_000_000) return 'prix du bon invalide';
  if (o.conv !== null && !(typeof o.conv === 'string' && o.conv.length <= 200)) return 'conversation du bon invalide';
  if (!Number.isFinite(o.emis) || !Number.isFinite(o.exp) || (o.exp as number) <= (o.emis as number)) return 'dates du bon invalides';
  return null;
}

/** Bon d'un module de mission (pur). */
export function nouveauBon(p: { userId: string; missionId: string; module: ModuleBon; vues?: readonly string[]; ambiance?: AmbianceBon; jetons: number; conversationId?: string | null; maintenant: number }): BonRendu {
  return {
    v: 1, u: p.userId, m: p.missionId, k: p.module, vues: p.module === 'M14' ? [...(p.vues ?? [])] : [],
    amb: p.ambiance ?? 'jour', j: p.jetons, conv: p.conversationId && p.conversationId.length <= 200 ? p.conversationId : null,
    emis: p.maintenant, exp: p.maintenant + DUREE_BON_MS,
  };
}

export async function signerBon(b: BonRendu, secret: string): Promise<string> {
  const d = defautBon(b);
  if (d) throw new Error(`Bon refusé à la signature : ${d}`);
  const corps = b64url(enc.encode(JSON.stringify(b)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await cle(secret), enc.encode(corps)));
  return `${PREFIXE}${corps}.${b64url(sig)}`;
}

export type LectureBon =
  | { ok: true; bon: BonRendu }
  | { ok: false; code: 'bon_invalide' | 'bon_expire' | 'bon_autre_compte'; message: string };

/** Vérifie signature, forme, compte et échéance (pur hors crypto). */
export async function lireBon(jeton: unknown, secret: string, userId: string, maintenant: number): Promise<LectureBon> {
  const invalide: LectureBon = { ok: false, code: 'bon_invalide', message: 'Bon de la mission invalide : relancez « Images & film pro » depuis le bouton de la mission.' };
  if (typeof jeton !== 'string' || jeton.length > 4000 || !jeton.startsWith(PREFIXE)) return invalide;
  const [corps, sig, reste] = jeton.slice(PREFIXE.length).split('.');
  if (!corps || !sig || reste !== undefined) return invalide;
  try {
    if (!(await crypto.subtle.verify('HMAC', await cle(secret), deB64url(sig), enc.encode(corps)))) return invalide;
  } catch { return invalide; }
  let b: BonRendu;
  try { b = JSON.parse(new TextDecoder().decode(deB64url(corps))) as BonRendu; } catch { return invalide; }
  if (defautBon(b)) return invalide;
  if (b.u !== userId) return { ok: false, code: 'bon_autre_compte', message: 'Ce bon a été émis pour un autre compte.' };
  if (maintenant > b.exp) return { ok: false, code: 'bon_expire', message: 'Ce bon de mission a expiré (30 jours) : rien n’a été débité ; commandez depuis la maquette au prix du catalogue.' };
  return { ok: true, bon: b };
}

/** Lecture SANS vérification (site : affichage seulement ; le serveur revérifie tout). null si illisible. */
export function contenuBon(jeton: unknown): BonRendu | null {
  if (typeof jeton !== 'string' || !jeton.startsWith(PREFIXE)) return null;
  try {
    const b = JSON.parse(new TextDecoder().decode(deB64url(jeton.slice(PREFIXE.length).split('.')[0] ?? ''))) as BonRendu;
    return defautBon(b) ? null : b;
  } catch { return null; }
}

/** Clé d'idempotence de la commande issue d'un bon : UNE commande par (compte, mission, module). */
export async function cleBon(b: Pick<BonRendu, 'u' | 'm' | 'k'>): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(['bon-mission', b.u, b.m, b.k]))));
  return 'bon-' + Array.from(h.slice(0, 16), (o) => o.toString(16).padStart(2, '0')).join('');
}

/** Prix d'une commande issue d'un bon : jamais plus que le devis de la mission, jamais plus que le catalogue. */
export const prixDuBon = (forfaitBon: number, catalogue: number): number => Math.max(0, Math.min(forfaitBon, catalogue));

/**
 * Jetons dus pour k vues livrées sur n d'une commande issue d'un bon (forfait = jetons réservés) : même règle que M14 en
 * mission (`jetonsPourVuesLivrees`) — forfait si tout est livré, sinon min(catalogue de k vues, forfait × k / n). Pur.
 */
export function jetonsBonVuesLivrees(k: number, n: number, forfait: number, catalogueK: number): number {
  if (!(n > 0) || !(k > 0)) return 0;
  if (k >= n) return forfait;
  return Math.min(catalogueK, Math.floor((forfait * k) / n), forfait);
}
