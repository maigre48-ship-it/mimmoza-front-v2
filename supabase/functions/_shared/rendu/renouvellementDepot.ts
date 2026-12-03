// supabase/functions/_shared/rendu/renouvellementDepot.ts
// =============================================================================
// IMAGES-3 — URL de dépôt RENOUVELÉES À LA DEMANDE de la machine louée (contrat `mimmoza-rendu-depot-v1`).
//
// PROBLÈME. Les URL signées de TÉLÉVERSEMENT de Supabase Storage valent 2 h, durée FIXE (createSignedUploadUrl n'a pas
// d'option de durée). Une commande de 5 à 6 vues 4K (≈ 30 à 40 min par vue, plus l'attente d'une machine) dépasse :
// les dernières vues étaient refusées au dépôt (non débitées, mais jamais livrées).
//
// CHOIX : renouvellement par vue, demandé au serveur juste avant chaque dépôt. La machine reçoit, en plus des URL
// initiales, une CAPACITÉ signée (HMAC) qui ne permet QU'UNE chose : obtenir une URL fraîche pour une vue de CETTE
// commande, tant que la commande est « soumise » et que la capacité n'a pas expiré.
//   · Pourquoi pas « une URL plus longue » : impossible côté Supabase (2 h fixes).
//   · Pourquoi pas « une commande RunPod par vue » : l'attente en file RunPod n'est pas bornée non plus (une vue en
//     file depuis 2 h aurait une URL morte) ; le suivi, le règlement et l'annulation devraient gérer N références.
//   · La DURÉE de la capacité est liée au nombre de vues : 2 h (attente d'une machine + démarrage) + 1 h par vue,
//     plafonnée à 12 h. Au-delà, la vue n'est plus déposable : non livrée, non débitée (règle IMAGES-1).
//
// Sécurité : aucun secret Supabase ne quitte le serveur ; la capacité est signée avec RENDU_DEVIS_SECRET sous un
// DOMAINE distinct de celui des devis (un devis ne vaut pas capacité, et inversement) ; le chemin déposé est recalculé
// ICI (`<user>/<commande>/image-<vue>.jpg`), jamais lu de la requête ; commande réglée, annulée, d'un autre compte ou
// d'un autre exécutant → refus. La capacité n'est jamais journalisée.
// =============================================================================
import { cheminImageCommande } from './executeurs.ts';

export const CONTRAT_DEPOT = 'mimmoza-rendu-depot-v1';
const DOMAINE = 'mimmoza-rendu-depot-v1|';
export const ATTENTE_MACHINE_S = 2 * 3600;
export const PAR_VUE_S = 3600;
export const DUREE_MAX_S = 12 * 3600;

/** Durée de validité de la capacité de renouvellement, liée au nombre de vues (secondes). */
export function dureeCapaciteS(nbVues: number): number {
  const n = Math.max(1, Math.min(6, Math.floor(nbVues)));
  return Math.min(DUREE_MAX_S, ATTENTE_MACHINE_S + n * PAR_VUE_S);
}

export interface CapaciteDepot { v: 1; cid: string; uid: string; vues: string[]; exp: number }

const enc = new TextEncoder();
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_VUE = /^[a-z_]{1,40}$/;

function b64url(octets: Uint8Array): string {
  let s = '';
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function deB64url(t: string): Uint8Array<ArrayBuffer> {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));
  const o = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
async function cle(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 16) throw new Error('Secret absent ou trop court');
  return await crypto.subtle.importKey('raw', enc.encode(DOMAINE + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signerCapacite(c: CapaciteDepot, secret: string): Promise<string> {
  const corps = b64url(enc.encode(JSON.stringify(c)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await cle(secret), enc.encode(corps)));
  return `${corps}.${b64url(sig)}`;
}

export async function lireCapacite(jeton: unknown, secret: string, maintenant: number): Promise<CapaciteDepot | 'expiree' | null> {
  if (typeof jeton !== 'string' || jeton.length > 2000) return null;
  const [corps, sig, reste] = jeton.split('.');
  if (!corps || !sig || reste !== undefined) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', await cle(secret), deB64url(sig), enc.encode(corps))) return null;
    const c = JSON.parse(new TextDecoder().decode(deB64url(corps))) as CapaciteDepot;
    if (c?.v !== 1 || !RE_UUID.test(c.cid) || !RE_UUID.test(c.uid) || !Array.isArray(c.vues) || typeof c.exp !== 'number') return null;
    return maintenant > c.exp ? 'expiree' : c;
  } catch { return null; }
}

/** Ce que l'exécutant RunPod joint à la commande : où demander, et la capacité. */
export interface RenouvellementDepot { contrat: typeof CONTRAT_DEPOT; url: string; jeton: string; expire_le: string }
export type PreparerRenouvellement = (t: { commandeId: string; userId: string }, vues: readonly string[]) => Promise<RenouvellementDepot>;

/**
 * `urlFonction` : adresse publique de la fonction `commande-image-depot-v1` (`<SUPABASE_URL>/functions/v1/…`).
 * `horloge` injectée (tests).
 */
export function preparerRenouvellement(urlFonction: string, secret: string, horloge: () => number = Date.now): PreparerRenouvellement {
  return async (t, vues) => {
    const exp = horloge() + dureeCapaciteS(vues.length) * 1000;
    const jeton = await signerCapacite({ v: 1, cid: t.commandeId, uid: t.userId, vues: [...vues], exp }, secret);
    return { contrat: CONTRAT_DEPOT, url: urlFonction, jeton, expire_le: new Date(exp).toISOString() };
  };
}

// ── Côté fonction : délivrer une URL fraîche ────────────────────────────────────

export interface CommandePourDepot { user_id: string; executeur: string; statut: string; vues: unknown }
export interface DependancesDepot {
  secret: string;
  maintenant: number;
  lireCommande(id: string): Promise<CommandePourDepot | null>;
  /** URL signée de téléversement (2 h, Supabase) pour ce chemin du bucket studio-rendus. */
  creerUrl(chemin: string): Promise<string>;
}
export interface ReponseDepot { statutHttp: number; corps: Record<string, unknown> }

const non = (s: number, code: string, message: string): ReponseDepot => ({ statutHttp: s, corps: { ok: false, code, message } });

export async function renouvelerDepot(corps: Record<string, unknown>, d: DependancesDepot): Promise<ReponseDepot> {
  if (corps['contrat'] !== CONTRAT_DEPOT) return non(400, 'contrat', 'Contrat inattendu.');
  const cid = corps['commande_id'];
  const vue = corps['vue'];
  if (typeof cid !== 'string' || !RE_UUID.test(cid) || typeof vue !== 'string' || !RE_VUE.test(vue)) return non(400, 'invalide', 'Demande invalide.');
  const c = await lireCapacite(corps['jeton'], d.secret, d.maintenant);
  if (c === null) return non(403, 'refuse', 'Capacité de dépôt invalide.');
  if (c === 'expiree') return non(403, 'expiree', 'Capacité de dépôt expirée.');
  if (c.cid.toLowerCase() !== cid.toLowerCase() || !c.vues.includes(vue)) return non(403, 'refuse', 'Capacité de dépôt invalide.');
  const ligne = await d.lireCommande(c.cid);
  if (!ligne || ligne.user_id !== c.uid || ligne.executeur !== 'runpod') return non(403, 'refuse', 'Capacité de dépôt invalide.');
  if (ligne.statut !== 'soumise') return non(409, 'commande_close', 'Commande déjà réglée ou annulée : plus aucun dépôt.');
  if (!Array.isArray(ligne.vues) || !ligne.vues.includes(vue)) return non(403, 'refuse', 'Vue non commandée.');
  const chemin = cheminImageCommande(c.uid, c.cid, vue);
  const url = await d.creerUrl(chemin);
  return { statutHttp: 200, corps: { ok: true, contrat: CONTRAT_DEPOT, vue, chemin, url } };
}
