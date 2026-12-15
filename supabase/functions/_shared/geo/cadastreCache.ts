// supabase/functions/_shared/geo/cadastreCache.ts
// =============================================================
// GARDE-CHIFFRES-1 (13/12/2026) — cache du cadastre (API Carto IGN) LE TEMPS D'UNE REQUÊTE du chat.
//
// Constat (ESSAIS-REELS-1 § 5) : chaque outil d'un même tour relit la même parcelle au cadastre (centroïde pour les
// risques, le PPR, le DVF, les monuments, Sitadel… ; contour pour la synthèse d'urbanisme et la mission). Autant d'appels,
// autant d'occasions de tomber sur une panne passagère (essai 2 : zonage obtenu, servitudes non).
//
// Interrupteur COPILOT_CADASTRE_CACHE=actif (ÉTEINT par défaut : aucun magasin n'est créé, chaque lecture part au réseau
// comme avant, sortie identique). Allumé :
//   · magasin EN MÉMOIRE, créé pour UNE requête entrante (AsyncLocalStorage, comme budget-trace.ts) et perdu avec elle :
//     aucun stockage persistant, rien de partagé entre deux requêtes, donc entre deux utilisateurs ;
//   · clé = IDU normalisé (espaces retirés, majuscules), par espace (« centroide », « contour ») ;
//   · seule une RÉUSSITE est gardée. Un échec (panne, parcelle introuvable, voisines indisponibles) n'est jamais rendu à
//     un autre appel comme une réponse : l'appel suivant relit le cadastre (et la relance de COPILOT_CADASTRE_RELANCE,
//     _shared/geo/cadastreRelance.ts, s'applique à chaque lecture comme avant) ;
//   · deux lectures simultanées de la même parcelle partagent la même lecture en vol ; si elle échoue, chaque appelant en
//     attente relit lui-même (comme sans cache) ;
//   · chaque appelant reçoit une COPIE (structuredClone) : une retouche du résultat par un outil n'atteint pas les autres.
// Compteurs (lectures faites, lectures économisées) lisibles par les tests et le journal.
//
// CADASTRE-MARCHE-2 (13/12/2026), même interrupteur, mêmes garanties — second étage, au niveau de la REQUÊTE HTTP :
//   · toute demande à API Carto `cadastre/parcelle` passée par `requeteCadastre` / `fetchCadastre` (M01 par référence
//     cadastrale, centroïde d'index.ts, contour de conception.ts, parcelles voisines, extension et photo-projet) est
//     reconnue par ses paramètres TRIÉS (même demande = même clé, quel que soit l'ordre des paramètres) ;
//   · seule une réponse HTTP 2xx portant AU MOINS UNE parcelle est gardée (texte brut) ; refus, panne, réponse vide ou
//     illisible : jamais gardés, l'appel suivant redemande ;
//   · chaque appelant reçoit une Response NEUVE construite sur le texte gardé (copie : lu et analysé par lui seul) ;
//   · même magasin que le premier étage (une requête entrante, rien entre requêtes ni entre utilisateurs) ;
//   · compteurs à part (`compteursRequetesCadastre`) : ceux du premier étage ne changent pas.
// Effet : la référence cadastrale lue par M01 sert au centroïde des outils suivants, le contour reprend la parcelle
// déjà lue pour le centroïde, l'extension reprend la parcelle déjà lue par la conception.
// `avecCacheCadastre(fn, { actif: true })` SANS `requetes` (tests de GARDE-CHIFFRES-1) : premier étage seul, comme
// avant ; en service (interrupteur lu dans l'environnement), les deux étages sont allumés ensemble.
// =============================================================

// MEP-28 : ce module est aussi chargé par le SITE (choix-unite → references-cadastrales → parcelle-cadastrale, depuis
// CADASTRE-MARCHE-2) : import en espace de noms et magasin créé au premier `avecCacheCadastre` (jamais au chargement),
// sinon la construction Vite échoue (« AsyncLocalStorage is not exported by __vite-browser-external »). Serveur : inchangé.
import { valeurInterrupteur } from '../config/interrupteurs.ts';
import * as crochetsAsync from 'node:async_hooks';
import type { AsyncLocalStorage } from 'node:async_hooks';

export const INTERRUPTEUR_CADASTRE_CACHE = 'COPILOT_CADASTRE_CACHE';

const lecteurEnv = (k: string): string | undefined => {
  const env = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env;
  try { return env ? env.get(k) : undefined; } catch { return undefined; }
};

export function cadastreCacheActif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_CADASTRE_CACHE) === 'actif';
}

export type EspaceCadastre = 'centroide' | 'contour';

export interface CompteursCadastre { lectures: number; economisees: number }

/** CADASTRE-MARCHE-2 : compteurs du second étage (demandes HTTP à API Carto cadastre/parcelle). */
export interface CompteursRequetesCadastre { requetes: number; evitees: number }

class MagasinCadastre {
  readonly reussites = new Map<string, unknown>();
  readonly enVol = new Map<string, Promise<unknown>>();
  readonly compteurs: CompteursCadastre = { lectures: 0, economisees: 0 };
  readonly compteursRequetes: CompteursRequetesCadastre = { requetes: 0, evitees: 0 };
  readonly requetes: boolean;
  constructor(requetes: boolean) { this.requetes = requetes; }
}

let stockageCree: AsyncLocalStorage<MagasinCadastre> | null = null;
const stockage = {
  run<T>(m: MagasinCadastre, fn: () => T): T {
    if (!stockageCree) {
      const Als = (crochetsAsync as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage;
      if (!Als) return fn(); // navigateur : aucun magasin (le site n'appelle jamais avecCacheCadastre)
      stockageCree = new Als<MagasinCadastre>();
    }
    return stockageCree.run(m, fn);
  },
  getStore(): MagasinCadastre | undefined { return stockageCree?.getStore(); },
};

/**
 * Exécute `fn` (une requête entrante) avec un magasin neuf si l'interrupteur est allumé ; sinon appelle `fn` tel quel.
 * `actif` : forcé par les tests (sinon lu dans l'environnement).
 */
export function avecCacheCadastre<T>(fn: () => T, o: { actif?: boolean; requetes?: boolean } = {}): T {
  const actif = o.actif ?? cadastreCacheActif();
  // CADASTRE-MARCHE-2 : second étage allumé avec le premier en service ; un test qui force `actif` seul garde le premier étage seul.
  const requetes = o.requetes ?? (o.actif === undefined);
  return actif ? stockage.run(new MagasinCadastre(requetes), fn) : fn();
}

/** CADASTRE-MARCHE-2 : compteurs du second étage pour la requête en cours (null hors magasin ou second étage éteint). */
export function compteursRequetesCadastre(): CompteursRequetesCadastre | null {
  const m = stockage.getStore();
  return m && m.requetes ? { ...m.compteursRequetes } : null;
}

/** Compteurs de la requête en cours (null hors magasin : interrupteur éteint). */
export function compteursCadastre(): CompteursCadastre | null {
  const m = stockage.getStore();
  return m ? { ...m.compteurs } : null;
}

export const iduNormalise = (idu: string): string => String(idu ?? '').replace(/\s/g, '').toUpperCase();

const copie = <T>(x: T): T => (x === null || typeof x !== 'object' ? x : structuredClone(x));

/**
 * Lecture du cadastre passée par le magasin de la requête. Hors magasin (interrupteur éteint) : `lire()` tel quel.
 * `reussie(r)` : vrai seulement pour une réponse à garder (jamais un échec).
 */
export async function lectureCadastre<T>(espace: EspaceCadastre, idu: string, lire: () => Promise<T>, reussie: (r: T) => boolean): Promise<T> {
  const m = stockage.getStore();
  if (!m) return await lire();
  return await lectureCle(m, `${espace}:${iduNormalise(idu)}`, m.compteurs, lire, reussie);
}

/** Lecture par clé dans le magasin (commune aux deux étages ; compteurs de l'étage appelant). */
async function lectureCle<T>(m: MagasinCadastre, cle: string, c: { lectures: number; economisees: number } | null, lire: () => Promise<T>, reussie: (r: T) => boolean,
  compter: (n: 'lecture' | 'economie') => void = (n) => { if (c) c[n === 'lecture' ? 'lectures' : 'economisees']++; }): Promise<T> {
  if (m.reussites.has(cle)) { compter('economie'); return copie(m.reussites.get(cle) as T); }
  const vol = m.enVol.get(cle) as Promise<T> | undefined;
  if (vol) {
    const r = await vol.catch(() => undefined);
    if (r !== undefined && reussie(r)) { compter('economie'); return copie(r); }
    compter('lecture');
    return await lire();                                   // l'échec d'un autre n'est pas une réponse : relire
  }
  compter('lecture');
  const p = lire();
  m.enVol.set(cle, p);
  try {
    const r = await p;
    if (reussie(r)) m.reussites.set(cle, copie(r));
    return r;
  } finally {
    m.enVol.delete(cle);
  }
}

// ── CADASTRE-MARCHE-2 : second étage, demandes HTTP à API Carto cadastre/parcelle ─────────────────────────────

export const URL_API_CARTO_PARCELLE = 'https://apicarto.ign.fr/api/cadastre/parcelle';

/** Clé d'une demande à API Carto cadastre/parcelle (paramètres triés) ; null pour toute autre adresse. */
export function cleRequeteCadastre(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (`${u.origin}${u.pathname}` !== URL_API_CARTO_PARCELLE) return null;
  const params = [...u.searchParams.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return `requete:${new URLSearchParams(params).toString()}`;
}

/** Réponse lisible (Response, ou double de test de la forme `Chercher`). */
export interface ReponseLisible { readonly ok: boolean; readonly status: number; json(): Promise<unknown>; text?(): Promise<string> }

interface ReponseGardee { readonly status: number; readonly statusText: string; readonly entetes: [string, string][]; readonly texte: string }
type Lu<R> = { readonly brute: R; readonly gardee: null } | { readonly brute: null; readonly gardee: ReponseGardee };

const STATUTS_SANS_CORPS = new Set([101, 103, 204, 205, 304]);
const reponseNeuve = (g: ReponseGardee): Response =>
  new Response(STATUTS_SANS_CORPS.has(g.status) ? null : g.texte, { status: g.status, statusText: g.statusText, headers: g.entetes });

/** Une réponse 2xx portant au moins une parcelle : seule réponse gardée. */
function reponseRemplie(l: Lu<unknown>): boolean {
  if (!l.gardee || l.gardee.status < 200 || l.gardee.status > 299) return false;
  try {
    const j = JSON.parse(l.gardee.texte) as { features?: unknown };
    return Array.isArray(j?.features) && j.features.length > 0;
  } catch { return false; }
}

async function lireReponse<R extends ReponseLisible>(r: R): Promise<Lu<R>> {
  if (!r.ok) return { brute: r, gardee: null };              // refus ou panne : rendu tel quel, jamais gardé
  const texte = typeof r.text === 'function' ? await r.text() : JSON.stringify(await r.json());
  const h = (r as unknown as { headers?: { forEach?(f: (v: string, k: string) => void): void } }).headers;
  const entetes: [string, string][] = [];
  if (h && typeof h.forEach === 'function') h.forEach((v, k) => entetes.push([k, v]));
  const statusText = typeof (r as unknown as { statusText?: unknown }).statusText === 'string' ? (r as unknown as { statusText: string }).statusText : '';
  return { brute: null, gardee: { status: r.status, statusText, entetes, texte } };
}

/**
 * Demande HTTP à API Carto cadastre/parcelle passée par le magasin de la requête (second étage). Hors magasin
 * (interrupteur éteint), second étage éteint ou autre adresse : `lire()` tel quel, la réponse d'origine est rendue.
 */
export async function requeteCadastre<R extends ReponseLisible>(url: string, lire: () => Promise<R>): Promise<R | Response> {
  const m = stockage.getStore();
  const cle = m && m.requetes ? cleRequeteCadastre(url) : null;
  if (!m || !cle) return await lire();
  const c = m.compteursRequetes;
  const l = await lectureCle<Lu<R>>(m, cle, null, async () => await lireReponse(await lire()), reponseRemplie,
    (n) => { if (n === 'lecture') c.requetes++; else c.evitees++; });
  return l.gardee ? reponseNeuve(l.gardee) : l.brute as R;
}

/** `fetch` (ou double) dont les demandes à API Carto cadastre/parcelle passent par `requeteCadastre`. */
export function fetchCadastre(f: typeof fetch): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : null;
    return url ? requeteCadastre(url, () => f(input, init)) : f(input, init);
  }) as typeof fetch;
}
