// supabase/functions/_shared/registre/tarifs.ts
// T1.8 — TABLE DES TARIFS des modèles appelés par copilot-chat, avec leur source et leur date de relevé.
// Valeurs relevées le 01/12/2026 sur la page publique des prix Anthropic ; AUCUNE valeur estimée ou inventée.
// `tarifDe` / `coutUsd` : tarif DOCUMENTÉ seulement (null pour un modèle absent de la table).
// Suivi des coûts réels (usage_couts) : `tarifSuivi` / `coutUsdSuivi` — un modèle absent de la table est compté au tarif
// le PLUS HAUT connu (repli prudent : le coût réel n'est jamais sous-estimé), avec un avertissement dans le journal
// (CORRECTIFS-PROD, 02/12/2026). DÉBIT en jetons de l'utilisateur : `tauxDebit` (INTEGRATION-4, décision d'Albé du
// 02/12/2026 07:19) — tarif entrée / sortie de l'identifiant RÉEL du modèle, même repli prudent ; lu par TIER_RATES
// d'index.ts et par agent-proactif-v1/logique.ts. La formule et la marge du débit restent celles d'avant.
// Préfigure la table `tarifs_fournisseurs` versionnée de la migration M7 (ARCHITECTURE_CIBLE § 10.3).

export const SOURCE_TARIFS_ANTHROPIC = 'https://platform.claude.com/docs/en/about-claude/pricing';
export const DATE_TARIFS_ANTHROPIC = '2026-12-01';
export const VERSION_TARIFS = `anthropic@${DATE_TARIFS_ANTHROPIC}`;

/** USD par million de jetons. */
export interface TarifModele {
  modele: string;
  entree: number;
  cacheEcriture5m: number;
  cacheEcriture1h: number;
  cacheLecture: number;
  sortie: number;
  /** Nombre minimal de jetons d'un préfixe pour qu'il soit mis en cache (en dessous : aucun cache, aucune erreur). */
  minimumCache: number;
  source: string;
  releveLe: string;
}

const T = (modele: string, entree: number, e5: number, e1: number, lu: number, sortie: number, minimumCache: number): TarifModele => ({
  modele, entree, cacheEcriture5m: e5, cacheEcriture1h: e1, cacheLecture: lu, sortie, minimumCache,
  source: `${SOURCE_TARIFS_ANTHROPIC} ; minimum de cache : https://platform.claude.com/docs/en/build-with-claude/prompt-caching`,
  releveLe: DATE_TARIFS_ANTHROPIC,
});

/**
 * Les trois modèles par défaut de TIER_MODEL_ID (index.ts) et les modèles 5.5 qu'Albé peut poser par secret
 * (COPILOT_MODEL_SONNET=claude-sonnet-5-5, plan de mise en production n° 3, étape 8 ; COPILOT_MODEL_OPUS=claude-opus-5-5).
 * 5.5 (page des prix lue le 01-02/12/2026) : lecture du cache = 0,05 × entrée (et non 0,1 ×) ; minimum de cache 512 jetons.
 */
export const TARIFS_MODELES: Readonly<Record<string, TarifModele>> = {
  'claude-haiku-4-5': T('claude-haiku-4-5', 1, 1.25, 2, 0.10, 5, 4096),
  'claude-sonnet-4-6': T('claude-sonnet-4-6', 3, 3.75, 6, 0.30, 15, 1024),
  'claude-opus-4-8': T('claude-opus-4-8', 5, 6.25, 10, 0.50, 25, 1024),
  'claude-sonnet-5-5': T('claude-sonnet-5-5', 2, 2.5, 4, 0.10, 10, 512),
  'claude-opus-5-5': T('claude-opus-5-5', 4, 5, 8, 0.20, 20, 512),
};

/** Recherche web Anthropic : 10 USD pour 1 000 recherches (même page) ; la lecture de page web n'a pas de surcoût. */
export const USD_PAR_RECHERCHE_WEB = 10 / 1000;

/** Tarif d'un identifiant de modèle (accepte un suffixe de date, ex. claude-haiku-4-5-20251001). */
export function tarifDe(modele: string): TarifModele | null {
  if (TARIFS_MODELES[modele]) return TARIFS_MODELES[modele];
  const cle = Object.keys(TARIFS_MODELES).find((k) => modele.startsWith(`${k}-`));
  return cle ? TARIFS_MODELES[cle] : null;
}

/**
 * Repli prudent du suivi des coûts : le tarif le PLUS HAUT de la table (sortie, puis entrée), pour qu'un modèle inconnu
 * (nouvel identifiant posé par secret, faute de frappe…) ne soit jamais compté moins cher qu'il ne coûte.
 */
export const TARIF_REPLI: TarifModele = Object.values(TARIFS_MODELES)
  .reduce((max, t) => (t.sortie > max.sortie || (t.sortie === max.sortie && t.entree > max.entree) ? t : max));

const avertis = new Set<string>();

/**
 * Tarif utilisé pour le SUIVI des coûts réels (usage_couts) : celui de l'identifiant réel du modèle, sinon le repli
 * prudent, avec UN avertissement par identifiant inconnu et par isolat. Ne lève jamais.
 */
export function tarifSuivi(modele: string): { tarif: TarifModele; repli: boolean } {
  const t = tarifDe(modele);
  if (t) return { tarif: t, repli: false };
  if (!avertis.has(modele)) {
    avertis.add(modele);
    console.warn(`[couts] modèle sans tarif relevé « ${modele} » : coût compté au tarif le plus haut connu (${TARIF_REPLI.modele}, ${TARIF_REPLI.entree} / ${TARIF_REPLI.sortie} USD par million) — ajouter son tarif à _shared/registre/tarifs.ts`);
  }
  return { tarif: TARIF_REPLI, repli: true };
}

export interface JetonsAppel {
  /** Jetons d'entrée NON cachés (champ `input_tokens` d'Anthropic quand le cache est actif). */
  entreeNonCachee: number;
  cacheLu: number;
  cacheEcrit5m: number;
  cacheEcrit1h: number;
  sortie: number;
  recherchesWeb: number;
}

const coutAvecTarif = (t: TarifModele, j: JetonsAppel): number =>
  (j.entreeNonCachee * t.entree + j.cacheEcrit5m * t.cacheEcriture5m + j.cacheEcrit1h * t.cacheEcriture1h
    + j.cacheLu * t.cacheLecture + j.sortie * t.sortie) / 1_000_000 + j.recherchesWeb * USD_PAR_RECHERCHE_WEB;

/** Coût réel d'un appel en USD (null si le modèle n'a pas de tarif relevé). */
export function coutUsd(modele: string, j: JetonsAppel): number | null {
  const t = tarifDe(modele);
  return t ? coutAvecTarif(t, j) : null;
}

/** Coût d'un appel en USD pour le SUIVI des coûts : tarif réel du modèle, sinon repli prudent (voir tarifSuivi). */
export function coutUsdSuivi(modele: string, j: JetonsAppel): { usd: number; tarif: TarifModele; repli: boolean } {
  const { tarif, repli } = tarifSuivi(modele);
  return { usd: coutAvecTarif(tarif, j), tarif, repli };
}

// ── DÉBIT en jetons de l'utilisateur (INTEGRATION-4, décision d'Albé du 02/12/2026 07:19) ────────────────────────────
// Le débit suit le tarif de l'identifiant RÉEL du modèle appelé (entrée et sortie hors cache, USD par million), avec la
// formule et la marge d'avant (× USD_VERS_EUR × MARGE_CHAT / JETON_VALEUR_EUR, dans copilot-chat et agent-proactif-v1).
// Sonnet 4.6 (3 / 15) donne exactement les débits d'avant ; Sonnet 5.5 (2 / 10) des débits plus bas d'un tiers.
// Modèle sans tarif relevé : tarif le PLUS HAUT connu (TARIF_REPLI), comme le suivi des coûts — la marge ne baisse jamais
// parce qu'un identifiant est inconnu. Aucun palier n'est fixé en dur : tant que la production reste sur 4.6, rien ne bouge.

export type PalierModele = 'haiku' | 'sonnet' | 'opus';

/** Modèles appelés quand aucun secret n'est posé (mêmes valeurs qu'avant dans index.ts). */
export const MODELES_PAR_DEFAUT: Readonly<Record<PalierModele, string>> = {
  haiku: 'claude-haiku-4-5',
  sonnet: 'claude-sonnet-4-6',
  opus: 'claude-opus-4-8',
};

/**
 * Identifiant RÉEL appelé pour chaque palier : secrets COPILOT_MODEL_HAIKU / _SONNET / _OPUS, ANTHROPIC_MODEL en repli
 * du palier sonnet, sinon MODELES_PAR_DEFAUT. Même règle qu'avant dans copilot-chat (source unique désormais).
 */
export function modelesDesPaliers(lireEnv: (cle: string) => string | undefined): Record<PalierModele, string> {
  return {
    haiku: lireEnv('COPILOT_MODEL_HAIKU') ?? MODELES_PAR_DEFAUT.haiku,
    sonnet: lireEnv('COPILOT_MODEL_SONNET') ?? (lireEnv('ANTHROPIC_MODEL') ?? MODELES_PAR_DEFAUT.sonnet),
    opus: lireEnv('COPILOT_MODEL_OPUS') ?? MODELES_PAR_DEFAUT.opus,
  };
}

/** Taux de DÉBIT (USD / million) : `in` / `out` = tarif entrée / sortie du modèle, ou du repli prudent s'il est inconnu. */
export interface TauxDebit { in: number; out: number; modele: string; repli: boolean }

export function tauxDebit(modele: string): TauxDebit {
  const { tarif, repli } = tarifSuivi(modele);
  return { in: tarif.entree, out: tarif.sortie, modele: tarif.modele, repli };
}
