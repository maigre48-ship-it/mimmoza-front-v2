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
// =============================================================

import { AsyncLocalStorage } from 'node:async_hooks';

export const INTERRUPTEUR_CADASTRE_CACHE = 'COPILOT_CADASTRE_CACHE';

const lecteurEnv = (k: string): string | undefined => {
  try { return typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined; } catch { return undefined; }
};

export function cadastreCacheActif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return lire(INTERRUPTEUR_CADASTRE_CACHE) === 'actif';
}

export type EspaceCadastre = 'centroide' | 'contour';

export interface CompteursCadastre { lectures: number; economisees: number }

class MagasinCadastre {
  readonly reussites = new Map<string, unknown>();
  readonly enVol = new Map<string, Promise<unknown>>();
  readonly compteurs: CompteursCadastre = { lectures: 0, economisees: 0 };
}

const stockage = new AsyncLocalStorage<MagasinCadastre>();

/**
 * Exécute `fn` (une requête entrante) avec un magasin neuf si l'interrupteur est allumé ; sinon appelle `fn` tel quel.
 * `actif` : forcé par les tests (sinon lu dans l'environnement).
 */
export function avecCacheCadastre<T>(fn: () => T, o: { actif?: boolean } = {}): T {
  const actif = o.actif ?? cadastreCacheActif();
  return actif ? stockage.run(new MagasinCadastre(), fn) : fn();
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
  const cle = `${espace}:${iduNormalise(idu)}`;
  if (m.reussites.has(cle)) { m.compteurs.economisees++; return copie(m.reussites.get(cle) as T); }
  const vol = m.enVol.get(cle) as Promise<T> | undefined;
  if (vol) {
    const r = await vol.catch(() => undefined);
    if (r !== undefined && reussie(r)) { m.compteurs.economisees++; return copie(r); }
    m.compteurs.lectures++;
    return await lire();                                   // l'échec d'un autre n'est pas une réponse : relire
  }
  m.compteurs.lectures++;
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
