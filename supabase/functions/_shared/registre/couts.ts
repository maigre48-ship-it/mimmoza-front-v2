// supabase/functions/_shared/registre/couts.ts
// T1.8 — JOURNAL DES COÛTS IA : une ligne par appel au modèle, en euros, prête pour la table `usage_couts` (M7).
//
// Sûreté :
//   · l'ÉCRITURE est désactivée par défaut (secret COPILOT_USAGE_COUTS=actif, à poser une fois M7 appliquée) ;
//   · si la table ou une colonne manque (42P01, 42703, PGRST204, PGRST205), l'écriture se coupe pour la vie de
//     l'isolat, avec un seul avertissement ;
//   · elle n'est JAMAIS attendue par la réponse et ne lève jamais : un incident de journal n'est pas un incident de chat.
// Rattachement : contexte de la requête (AsyncLocalStorage, comme budget-trace.ts) — compte, conversation, projet.
import { AsyncLocalStorage } from 'node:async_hooks';
import { coutUsdSuivi, VERSION_TARIFS, type JetonsAppel } from './tarifs.ts';

export interface ContexteCouts {
  userId: string | null;
  conversationId: string | null;
  projetId: string | null;
  versionId: string | null;
  source: 'copilot' | 'mission';
  appels: LigneUsageCout[];
}

/**
 * Une ligne de `usage_couts`, colonnes de la migration M7 écrite par l'équipe A
 * (`mimmoza-front-v2-core`, branche mpp-core, 20261201100400_projet_m7_usage_couts.sql, NON appliquée au 01/12/2026).
 * `id` et `cree_le` prennent leur valeur par défaut. `tarif_ids` reste vide tant que `tarifs_fournisseurs` est vide :
 * la référence du tarif utilisé est dans `details` (tarifs.ts, source et date).
 * `jetons_mimmoza_debites` : 0 ici — le débit Mimmoza est réglé par MESSAGE (copilot_settle_credits), pas par appel.
 */
export interface LigneUsageCout {
  user_id: string | null;       // NOT NULL en base : ligne non écrite sans compte (gardée en mémoire)
  projet_id: string | null;
  version_id: string | null;
  categorie: 'ia';
  source: 'copilot' | 'mission';
  fournisseur: 'anthropic';
  modele: string;
  jetons_entree: number;        // entrée NON cachée
  jetons_sortie: number;
  jetons_cache_lu: number;
  jetons_cache_ecrit: number;   // 5 min + 1 h
  cout_eur: number | null;      // NOT NULL en base : null seulement sans taux USD→EUR configuré (modèle inconnu : repli prudent)
  tarif_ids: string[];
  jetons_mimmoza_debites: number;
  ref_type: 'conversation' | null;
  ref_id: string | null;
  details: {
    cout_usd: number | null; usd_vers_eur: number | null; tarif_ref: string; recherches_web: number;
    cache_ecrit_5m: number; cache_ecrit_1h: number;
  };
}

type Inserer = (ligne: LigneUsageCout) => PromiseLike<{ error?: { code?: string; message?: string } | null } | null | undefined>;

const ALS = new AsyncLocalStorage<ContexteCouts>();
const CODES_TABLE_ABSENTE = new Set(['42P01', '42703', 'PGRST204', 'PGRST205']);

const etat: { usdVersEur: number | null; inserer: Inserer | null; coupe: boolean } = {
  usdVersEur: null, inserer: null, coupe: false,
};

/**
 * Configuration (une fois, au chargement d'index.ts).
 * `usdVersEur` : taux interne d'index.ts (USD_TO_EUR), le même que la facturation — pas un taux de marché vérifié.
 * `inserer` : null = écriture désactivée.
 */
export function configurerCouts(c: { usdVersEur: number; inserer: Inserer | null }): void {
  etat.usdVersEur = c.usdVersEur;
  etat.inserer = c.inserer;
  etat.coupe = false;
}

export const ecritureCoutsActive = (): boolean => Boolean(etat.inserer) && !etat.coupe;

export function avecContexteCouts<T>(fn: () => T, initial: Partial<ContexteCouts> = {}): T {
  return ALS.run({ userId: null, conversationId: null, projetId: null, versionId: null, source: 'copilot', appels: [], ...initial }, fn);
}
export function definirContexteCouts(p: Partial<Omit<ContexteCouts, 'appels'>>): void {
  const c = ALS.getStore();
  if (c) Object.assign(c, p);
}
export const contexteCoutsCourant = (): ContexteCouts | undefined => ALS.getStore();

/** Champs `usage` d'Anthropic (message_start / message_delta). */
export interface UsageAnthropic {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number } | null;
}

/**
 * Lecture des jetons d'entrée. Avec le cache, `input_tokens` ne compte plus que la partie NON cachée :
 * total = input_tokens + cache_read_input_tokens + cache_creation_input_tokens (documentation prompt caching).
 */
export function lireEntree(u: UsageAnthropic | undefined | null): { nonCachee: number; cacheLu: number; cacheEcrit5m: number; cacheEcrit1h: number; total: number } {
  const nonCachee = u?.input_tokens ?? 0;
  const cacheLu = u?.cache_read_input_tokens ?? 0;
  const ecrit = u?.cache_creation_input_tokens ?? 0;
  const e1h = u?.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const e5m = u?.cache_creation?.ephemeral_5m_input_tokens ?? Math.max(0, ecrit - e1h);
  return { nonCachee, cacheLu, cacheEcrit5m: e5m, cacheEcrit1h: e1h, total: nonCachee + cacheLu + ecrit };
}

const arrondi = (v: number | null, n = 6): number | null => (v === null ? null : Math.round(v * 10 ** n) / 10 ** n);

export function ligneUsage(modele: string, j: JetonsAppel, c: ContexteCouts | undefined): LigneUsageCout {
  // CORRECTIFS-PROD : tarif de l'identifiant RÉEL du modèle ; modèle inconnu → tarif le plus haut connu (avertissement
  // journalisé par tarifSuivi), noté dans details.tarif_ref (« repli:<modèle du tarif>@<version> »).
  const { usd, tarif, repli } = coutUsdSuivi(modele, j);
  return {
    user_id: c?.userId ?? null, projet_id: c?.projetId ?? null, version_id: c?.versionId ?? null,
    categorie: 'ia', source: c?.source ?? 'copilot', fournisseur: 'anthropic', modele,
    jetons_entree: j.entreeNonCachee, jetons_sortie: j.sortie, jetons_cache_lu: j.cacheLu, jetons_cache_ecrit: j.cacheEcrit5m + j.cacheEcrit1h,
    cout_eur: etat.usdVersEur === null ? null : arrondi(usd * etat.usdVersEur),
    tarif_ids: [], jetons_mimmoza_debites: 0,
    ref_type: c?.conversationId ? 'conversation' : null, ref_id: c?.conversationId ?? null,
    details: {
      cout_usd: arrondi(usd), usd_vers_eur: etat.usdVersEur, tarif_ref: repli ? `repli:${tarif.modele}@${VERSION_TARIFS}` : VERSION_TARIFS,
      recherches_web: j.recherchesWeb, cache_ecrit_5m: j.cacheEcrit5m, cache_ecrit_1h: j.cacheEcrit1h,
    },
  };
}

/** Enregistre le coût d'un appel. Ne lève jamais ; l'écriture éventuelle n'est pas attendue. Rend la ligne. */
export function noterUsageAppel(modele: string, j: JetonsAppel): LigneUsageCout | null {
  try {
    const c = ALS.getStore();
    const ligne = ligneUsage(modele, j, c);
    c?.appels.push(ligne);
    // Colonnes NOT NULL de M7 : sans compte (ou sans taux USD→EUR configuré), la ligne reste en mémoire et n'est pas écrite.
    if (etat.inserer && !etat.coupe && ligne.user_id && ligne.cout_eur !== null) {
      const ecrire = async () => {
        try {
          const r = await etat.inserer!(ligne);
          const e = r?.error;
          if (e) {
            if (CODES_TABLE_ABSENTE.has(String(e.code ?? ''))) {
              etat.coupe = true;
              console.warn(`[couts] table usage_couts absente ou incomplète (${e.code}) : écriture coupée pour cet isolat`);
            } else console.warn('[couts] écriture usage_couts échouée', e.code, e.message);
          }
        } catch (x) { console.warn('[couts] écriture usage_couts impossible', x instanceof Error ? x.message : String(x)); }
      };
      const p = ecrire();
      // Edge Runtime : laisse l'écriture finir après la réponse, sans la retarder.
      (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(p);
    }
    return ligne;
  } catch (e) {
    console.warn('[couts] calcul du coût impossible', e instanceof Error ? e.message : String(e));
    return null;
  }
}
