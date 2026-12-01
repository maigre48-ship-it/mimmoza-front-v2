// supabase/functions/_shared/registre/tarifs.ts
// T1.8 — TABLE DES TARIFS des modèles appelés par copilot-chat, avec leur source et leur date de relevé.
// Valeurs relevées le 01/12/2026 sur la page publique des prix Anthropic ; AUCUNE valeur estimée ou inventée.
// Un modèle absent de la table a un coût `null` (journalisé comme inconnu), jamais un tarif supposé.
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

/** Les trois modèles de TIER_MODEL_ID (index.ts) — valeurs par défaut des secrets COPILOT_MODEL_*. */
export const TARIFS_MODELES: Readonly<Record<string, TarifModele>> = {
  'claude-haiku-4-5': T('claude-haiku-4-5', 1, 1.25, 2, 0.10, 5, 4096),
  'claude-sonnet-4-6': T('claude-sonnet-4-6', 3, 3.75, 6, 0.30, 15, 1024),
  'claude-opus-4-8': T('claude-opus-4-8', 5, 6.25, 10, 0.50, 25, 1024),
};

/** Recherche web Anthropic : 10 USD pour 1 000 recherches (même page) ; la lecture de page web n'a pas de surcoût. */
export const USD_PAR_RECHERCHE_WEB = 10 / 1000;

/** Tarif d'un identifiant de modèle (accepte un suffixe de date, ex. claude-haiku-4-5-20251001). */
export function tarifDe(modele: string): TarifModele | null {
  if (TARIFS_MODELES[modele]) return TARIFS_MODELES[modele];
  const cle = Object.keys(TARIFS_MODELES).find((k) => modele.startsWith(`${k}-`));
  return cle ? TARIFS_MODELES[cle] : null;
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

/** Coût réel d'un appel en USD (null si le modèle n'a pas de tarif relevé). */
export function coutUsd(modele: string, j: JetonsAppel): number | null {
  const t = tarifDe(modele);
  if (!t) return null;
  return (j.entreeNonCachee * t.entree + j.cacheEcrit5m * t.cacheEcriture5m + j.cacheEcrit1h * t.cacheEcriture1h
    + j.cacheLu * t.cacheLecture + j.sortie * t.sortie) / 1_000_000 + j.recherchesWeb * USD_PAR_RECHERCHE_WEB;
}
