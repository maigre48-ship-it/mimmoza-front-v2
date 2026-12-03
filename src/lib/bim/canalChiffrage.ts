// src/lib/bim/canalChiffrage.ts — BIM-04 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// TRANSPORT du chiffrage Studio → site, par LE MÊME CANAL que le métré (mêmes règles d'origine) :
//   • BroadcastChannel « mimmoza-metre-v2 », message { canal, type: 'chiffrage', format: 'mimmoza-chiffrage', version: 1,
//     etudeId, architectureId, chiffrage } (onglets et iframes de la même origine) ;
//   • window.postMessage, ORIGINE VÉRIFIÉE (jamais « * ») ;
//   • stockage PERSISTANT, sans expiration : `mimmoza.chiffrage.v1.etude.<etude>`, `mimmoza.chiffrage.v1.modele.<modèle>`,
//     `mimmoza.chiffrage.v1.dernier` (l'événement `storage` sert de repli entre onglets).
// À l'abonnement, le site demande au Studio de réémettre : { canal, type: 'demande-chiffrage', etudeId, architectureId }.
// Tout ce qui arrive passe par lireChiffrage (lecture sans confiance). Le choix « modèle / ratio » de l'utilisateur est
// mémorisé par étude (ou par modèle) et diffusé à la page (événement) : chat, Espace 3D et bilan disent la même chose.
// API navigateur injectables (tests node).
// C2-BIM-CHIFFRAGE-3 (additif) : la VALEUR STOCKÉE peut porter `quantitatif` (contrat `mimmoza-quantitatif` v1, lu sans
// confiance par lectureQuantitatif.ts, gardé seulement pour un chiffrage « dpgf » du même état du modèle) et `nomProjet`.
// Le message du canal reste celui de BIM-04 (inchangé côté Studio) : à sa réception, le quantitatif est repris dans le
// stockage (écrit par le Studio AVANT la diffusion), à empreinte de chiffrage égale. Sans quantitatif : comme avant.
// ─────────────────────────────────────────────────────────────────────────────

import type { Chiffrage, Quantitatif } from './contratChiffrage.ts';
import { doitRemplacerChiffrage, lireChiffrage } from './lectureChiffrage.ts';
import { lireQuantitatifDetaille } from './lectureQuantitatif.ts';

/** Même canal que le métré (bilan-promoteur/metreStudio.ts CANAL_METRE, Studio src/core/bim/canalMetre.ts). */
export const CANAL_CHIFFRAGE = 'mimmoza-metre-v2';
export const TYPE_MESSAGE_CHIFFRAGE = 'chiffrage';
export const TYPE_DEMANDE_CHIFFRAGE = 'demande-chiffrage';
export const CLE_CHIFFRAGE_PREFIXE = 'mimmoza.chiffrage.v1.';
export const CLE_CHIFFRAGE_DERNIER = `${CLE_CHIFFRAGE_PREFIXE}dernier`;
export const cleChiffrageEtude = (etudeId: string): string => `${CLE_CHIFFRAGE_PREFIXE}etude.${etudeId}`;
export const cleChiffrageModele = (architectureId: string): string => `${CLE_CHIFFRAGE_PREFIXE}modele.${architectureId}`;
export const cleModeTravaux = (cle: string): string => `mimmoza.bilan.travaux-source.v1.${cle}`;
/** Événements de la page (même onglet) : chiffrage enregistré, choix modèle / ratio changé. */
export const EVENEMENT_CHIFFRAGE = 'mimmoza:chiffrage-recu';
export const EVENEMENT_MODE_TRAVAUX = 'mimmoza:travaux-source';
const MAX_OCTETS = 3_000_000;

export interface EnveloppeChiffrage {
  readonly etudeId: string | null;
  readonly architectureId: string;
  readonly chiffrage: Chiffrage;
  /** C2-BIM-CHIFFRAGE-3 : quantitatif du même état du modèle (chiffrage « dpgf »), lu sans confiance. */
  readonly quantitatif?: Quantitatif;
  /** C2-BIM-CHIFFRAGE-3 : lignes du quantitatif reçues invalides et écartées (> 0 seulement). */
  readonly quantitatifEcartees?: number;
  /** C2-BIM-CHIFFRAGE-3 : nom du projet donné par le Studio (nom du fichier CSV). */
  readonly nomProjet?: string;
}

/** Champs additifs C2-BIM-CHIFFRAGE-3 d'une enveloppe brute (absents si invalides ou sans rapport avec le chiffrage). */
function lireComplements(o: Record<string, unknown>, chiffrage: Chiffrage): Pick<EnveloppeChiffrage, 'quantitatif' | 'quantitatifEcartees' | 'nomProjet'> {
  const out: { quantitatif?: Quantitatif; quantitatifEcartees?: number; nomProjet?: string } = {};
  if (o.quantitatif !== undefined && o.quantitatif !== null && chiffrage.niveau === 'dpgf') {
    const r = lireQuantitatifDetaille(o.quantitatif);
    if (r.ok && r.quantitatif.empreinteModele === chiffrage.empreinteModele) {
      out.quantitatif = r.quantitatif;
      if (r.ecartees.length > 0) out.quantitatifEcartees = r.ecartees.length;
    }
  }
  if (typeof o.nomProjet === 'string') {
    const n = o.nomProjet.trim();
    if (n.length > 0 && n.length <= 120) out.nomProjet = n;
  }
  return out;
}

export interface CanalLike {
  postMessage(m: unknown): void;
  addEventListener(t: 'message', f: (e: { data: unknown }) => void): void;
  removeEventListener?(t: 'message', f: (e: { data: unknown }) => void): void;
  close(): void;
}
export interface StockageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }
export interface FenetreLike {
  location: { origin: string };
  addEventListener(t: string, f: (e: any) => void): void; // eslint-disable-line @typescript-eslint/no-explicit-any
  removeEventListener(t: string, f: (e: any) => void): void; // eslint-disable-line @typescript-eslint/no-explicit-any
  dispatchEvent?(e: unknown): boolean;
}
export interface EnvChiffrage { canal: CanalLike | null; stockage: StockageLike | null; fenetre: FenetreLike | null }

export function envChiffrageParDefaut(): EnvChiffrage {
  let stockage: StockageLike | null = null;
  try { stockage = typeof localStorage === 'undefined' ? null : localStorage; } catch { stockage = null; }
  return {
    canal: typeof BroadcastChannel === 'undefined' ? null : (new BroadcastChannel(CANAL_CHIFFRAGE) as unknown as CanalLike),
    stockage,
    fenetre: typeof window === 'undefined' ? null : (window as unknown as FenetreLike),
  };
}

const ident = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 200;

/** Lit une enveloppe (message du canal ou valeur stockée) ; null si quoi que ce soit est invalide. */
export function lireEnveloppeChiffrage(v: unknown): EnveloppeChiffrage | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o.format !== undefined && o.format !== 'mimmoza-chiffrage') return null;
  if (o.version !== undefined && o.version !== 1) return null;
  if (!ident(o.architectureId)) return null;
  if (o.etudeId !== null && o.etudeId !== undefined && !ident(o.etudeId)) return null;
  const chiffrage = lireChiffrage(o.chiffrage);
  return chiffrage ? { etudeId: (o.etudeId as string | null | undefined) ?? null, architectureId: o.architectureId, chiffrage, ...lireComplements(o, chiffrage) } : null;
}

/** Message du canal → enveloppe (null : autre message, ou chiffrage refusé). */
export function lireMessageChiffrage(data: unknown): EnveloppeChiffrage | null {
  if (!data || typeof data !== 'object') return null;
  const o = data as Record<string, unknown>;
  if (o.canal !== CANAL_CHIFFRAGE || o.type !== TYPE_MESSAGE_CHIFFRAGE) return null;
  return lireEnveloppeChiffrage(o);
}

/** Construit le message tel que le Studio doit l'émettre (référence et tests). */
export function messageChiffrage(e: EnveloppeChiffrage): Record<string, unknown> {
  return { canal: CANAL_CHIFFRAGE, type: TYPE_MESSAGE_CHIFFRAGE, format: 'mimmoza-chiffrage', version: 1, etudeId: e.etudeId, architectureId: e.architectureId, chiffrage: e.chiffrage };
}

function lireStocke(s: StockageLike | null, cle: string): EnveloppeChiffrage | null {
  try {
    const brut = s?.getItem(cle);
    return brut && brut.length < MAX_OCTETS ? lireEnveloppeChiffrage(JSON.parse(brut)) : null;
  } catch { return null; }
}

/**
 * C2-BIM-CHIFFRAGE-3 : un chiffrage reçu par le canal (message sans quantitatif) est complété par le quantitatif que le
 * Studio a rangé avec LE MÊME chiffrage (même modèle, même empreinte) ; sinon l'enveloppe est rendue telle quelle.
 */
export function completerEnveloppeDepuisStockage(e: EnveloppeChiffrage, s: StockageLike | null): EnveloppeChiffrage {
  if (e.quantitatif || !s) return e;
  const cles = [cleChiffrageModele(e.architectureId), ...(e.etudeId ? [cleChiffrageEtude(e.etudeId)] : []), CLE_CHIFFRAGE_DERNIER];
  for (const cle of cles) {
    const x = lireStocke(s, cle);
    if (x?.quantitatif && x.architectureId === e.architectureId && x.chiffrage.empreinte === e.chiffrage.empreinte) {
      return { ...e, quantitatif: x.quantitatif, ...(x.quantitatifEcartees ? { quantitatifEcartees: x.quantitatifEcartees } : {}), ...(e.nomProjet || !x.nomProjet ? {} : { nomProjet: x.nomProjet }) };
    }
  }
  return e;
}

/**
 * L'enveloppe reçue remplace-t-elle l'actuelle ? Nouveau chiffrage (empreinte, date) ; ou MÊME chiffrage qui apporte
 * enfin son quantitatif ou le nom du projet (C2-BIM-CHIFFRAGE-3). Même empreinte, rien de nouveau → non.
 */
export function doitRemplacerEnveloppe(actuel: EnveloppeChiffrage | null, recu: EnveloppeChiffrage): boolean {
  if (!actuel) return true;
  if (doitRemplacerChiffrage(actuel.chiffrage, recu.chiffrage)) return true;
  if (actuel.chiffrage.empreinte !== recu.chiffrage.empreinte) return false;
  return (!!recu.quantitatif && !actuel.quantitatif) || (!!recu.nomProjet && !actuel.nomProjet);
}

export interface CibleChiffrage {
  /** Étude du bilan (page bilan) ; null dans le chat. */
  readonly etudeId: string | null;
  /** Modèle du Studio relié (lien Studio ↔ étude, ou `mzchat-<conversation>` dans le chat). */
  readonly architectureId: string | null;
}

/** Le chiffrage concerne-t-il cette cible ? Étude portée par le Studio, sinon modèle relié. */
export function chiffrageConcerne(e: EnveloppeChiffrage, c: CibleChiffrage): boolean {
  if (c.etudeId && e.etudeId) return e.etudeId === c.etudeId;
  return !!c.architectureId && e.architectureId === c.architectureId;
}

/** Dernier chiffrage persistant de la cible (le plus récent de l'étude et du modèle). */
export function lireChiffragePersistant(c: CibleChiffrage, s: StockageLike | null): EnveloppeChiffrage | null {
  const candidats = [
    c.etudeId ? lireStocke(s, cleChiffrageEtude(c.etudeId)) : null,
    c.architectureId ? lireStocke(s, cleChiffrageModele(c.architectureId)) : null,
  ].filter((x): x is EnveloppeChiffrage => !!x && chiffrageConcerne(x, c));
  return candidats.reduce<EnveloppeChiffrage | null>((m, x) => (!m || Date.parse(x.chiffrage.emisLe) > Date.parse(m.chiffrage.emisLe) ? x : m), null);
}

/**
 * Range un chiffrage reçu pour la cible (par étude ET par modèle) ; rien si la même empreinte est déjà rangée.
 * Rend vrai si quelque chose a changé.
 */
export function enregistrerChiffrage(e: EnveloppeChiffrage, c: CibleChiffrage, s: StockageLike | null): boolean {
  if (!s) return false;
  const actuel = lireChiffragePersistant(c, s);
  if (actuel && !doitRemplacerEnveloppe(actuel, e)) return false;
  const base = { format: 'mimmoza-chiffrage', version: 1, etudeId: e.etudeId ?? c.etudeId, architectureId: e.architectureId, chiffrage: e.chiffrage, ...(e.nomProjet ? { nomProjet: e.nomProjet } : {}) };
  // C2-BIM-CHIFFRAGE-3 : le quantitatif est gardé avec le chiffrage s'il tient sous la limite de lecture ; sinon, chiffrage seul.
  const avecQ = e.quantitatif ? JSON.stringify({ ...base, quantitatif: e.quantitatif }) : null;
  const valeur = avecQ && avecQ.length < MAX_OCTETS ? avecQ : JSON.stringify(base);
  try {
    if (c.etudeId) s.setItem(cleChiffrageEtude(c.etudeId), valeur);
    s.setItem(cleChiffrageModele(e.architectureId), valeur);
    return true;
  } catch { return false; /* quota : l'affichage courant reste juste */ }
}

/**
 * S'abonne aux chiffrages émis par le Studio (canal, postMessage d'origine vérifiée, stockage). `surChiffrage` reçoit
 * chaque enveloppe VALIDE (le filtrage par cible est à la charge de l'appelant). Renvoie l'arrêt.
 */
export function ecouterChiffrage(c: CibleChiffrage, surChiffrage: (e: EnveloppeChiffrage) => void, env: EnvChiffrage = envChiffrageParDefaut(), possedeCanal = true): () => void {
  const origine = env.fenetre?.location.origin ?? null;
  const traiter = (data: unknown): void => { const e = lireMessageChiffrage(data); if (e) surChiffrage(completerEnveloppeDepuisStockage(e, env.stockage)); };
  const surCanal = (ev: { data: unknown }): void => traiter(ev.data);
  const surMessage = (ev: { origin: string; data: unknown }): void => { if (origine && ev.origin === origine) traiter(ev.data); };
  const surStockage = (ev: { key: string | null; newValue: string | null }): void => {
    if (!ev.key?.startsWith(CLE_CHIFFRAGE_PREFIXE) || !ev.newValue || ev.newValue.length >= MAX_OCTETS) return;
    try { const e = lireEnveloppeChiffrage(JSON.parse(ev.newValue)); if (e) surChiffrage(e); } catch { /* ignoré */ }
  };
  const surPage = (ev: { detail?: unknown }): void => { const e = lireEnveloppeChiffrage(ev.detail); if (e) surChiffrage(e); };
  env.canal?.addEventListener('message', surCanal);
  env.fenetre?.addEventListener('message', surMessage);
  env.fenetre?.addEventListener('storage', surStockage);
  env.fenetre?.addEventListener(EVENEMENT_CHIFFRAGE, surPage);
  try { env.canal?.postMessage({ canal: CANAL_CHIFFRAGE, type: TYPE_DEMANDE_CHIFFRAGE, etudeId: c.etudeId, architectureId: c.architectureId }); } catch { /* */ }
  return () => {
    env.canal?.removeEventListener?.('message', surCanal);
    env.fenetre?.removeEventListener('message', surMessage);
    env.fenetre?.removeEventListener('storage', surStockage);
    env.fenetre?.removeEventListener(EVENEMENT_CHIFFRAGE, surPage);
    if (possedeCanal) { try { env.canal?.close(); } catch { /* */ } }
  };
}

/* ─── Choix de l'utilisateur : coût des travaux tiré du MODÈLE (défaut quand il existe) ou du RATIO ─── */

export type SourceTravauxChoisie = 'modele' | 'ratio';

export function lireModeTravaux(cle: string | null, s: StockageLike | null): SourceTravauxChoisie {
  if (!cle) return 'modele';
  try { return s?.getItem(cleModeTravaux(cle)) === 'ratio' ? 'ratio' : 'modele'; } catch { return 'modele'; }
}

export function ecrireModeTravaux(cle: string, mode: SourceTravauxChoisie, env: Pick<EnvChiffrage, 'stockage' | 'fenetre'> = envChiffrageParDefaut()): void {
  try { env.stockage?.setItem(cleModeTravaux(cle), mode); } catch { /* quota */ }
  try {
    if (typeof CustomEvent !== 'undefined') env.fenetre?.dispatchEvent?.(new CustomEvent(EVENEMENT_MODE_TRAVAUX, { detail: { cle, mode } }));
  } catch { /* */ }
}

/** Diffuse dans la page un chiffrage que le site vient de ranger (les autres composants du même onglet le reprennent). */
export function annoncerChiffrage(e: EnveloppeChiffrage, fenetre: FenetreLike | null = typeof window === 'undefined' ? null : (window as unknown as FenetreLike)): void {
  try { if (typeof CustomEvent !== 'undefined') fenetre?.dispatchEvent?.(new CustomEvent(EVENEMENT_CHIFFRAGE, { detail: e })); } catch { /* */ }
}
