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
import { coutUsd, tarifDe, VERSION_TARIFS, type JetonsAppel } from './tarifs.ts';

export interface ContexteCouts {
  userId: string | null;
  conversationId: string | null;
  projetId: string | null;
  versionId: string | null;
  source: 'copilot' | 'mission';
  appels: LigneUsageCout[];
}

/**
 * Colonnes visées dans `usage_couts`. Le brouillon M7 (audit/CANDIDATS-PROJECT-CORE.md) prévoit `jetons_cache` ;
 * l'architecture (§ 10.3) distingue cache lu et cache écrit : les deux sont gardés ici. À aligner sur la migration M7
 * définitive (équipe A) — seul ce type et `versLigneSql` changent.
 */
export interface LigneUsageCout {
  user_id: string | null;
  projet_id: string | null;
  version_id: string | null;
  conversation_id: string | null;
  source: string;
  fournisseur: 'anthropic';
  modele: string;
  jetons_in: number;            // entrée non cachée
  jetons_out: number;
  jetons_cache_lu: number;
  jetons_cache_ecrit: number;   // 5 min + 1 h
  recherches_web: number;
  cout_usd: number | null;      // null : modèle sans tarif relevé
  cout_eur: number | null;
  tarif_ref: string;
  cree_le: string;
}

type Inserer = (ligne: LigneUsageCout) => PromiseLike<{ error?: { code?: string; message?: string } | null } | null | undefined>;

const ALS = new AsyncLocalStorage<ContexteCouts>();
const CODES_TABLE_ABSENTE = new Set(['42P01', '42703', 'PGRST204', 'PGRST205']);

const etat: { usdVersEur: number | null; inserer: Inserer | null; coupe: boolean; maintenant: () => Date } = {
  usdVersEur: null, inserer: null, coupe: false, maintenant: () => new Date(),
};

/**
 * Configuration (une fois, au chargement d'index.ts).
 * `usdVersEur` : taux interne d'index.ts (USD_TO_EUR), le même que la facturation — pas un taux de marché vérifié.
 * `inserer` : null = écriture désactivée.
 */
export function configurerCouts(c: { usdVersEur: number; inserer: Inserer | null; maintenant?: () => Date }): void {
  etat.usdVersEur = c.usdVersEur;
  etat.inserer = c.inserer;
  etat.coupe = false;
  if (c.maintenant) etat.maintenant = c.maintenant;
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
  const usd = coutUsd(modele, j);
  return {
    user_id: c?.userId ?? null, projet_id: c?.projetId ?? null, version_id: c?.versionId ?? null,
    conversation_id: c?.conversationId ?? null, source: c?.source ?? 'copilot', fournisseur: 'anthropic', modele,
    jetons_in: j.entreeNonCachee, jetons_out: j.sortie, jetons_cache_lu: j.cacheLu, jetons_cache_ecrit: j.cacheEcrit5m + j.cacheEcrit1h,
    recherches_web: j.recherchesWeb,
    cout_usd: arrondi(usd), cout_eur: usd === null || etat.usdVersEur === null ? null : arrondi(usd * etat.usdVersEur),
    tarif_ref: tarifDe(modele) ? VERSION_TARIFS : 'inconnu', cree_le: etat.maintenant().toISOString(),
  };
}

/** Enregistre le coût d'un appel. Ne lève jamais ; l'écriture éventuelle n'est pas attendue. Rend la ligne. */
export function noterUsageAppel(modele: string, j: JetonsAppel): LigneUsageCout | null {
  try {
    const c = ALS.getStore();
    const ligne = ligneUsage(modele, j, c);
    c?.appels.push(ligne);
    if (etat.inserer && !etat.coupe) {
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
