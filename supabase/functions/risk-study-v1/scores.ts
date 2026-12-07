// supabase/functions/risk-study-v1/scores.ts
// =============================================================
// RISQUES-4 (04/12/2026) — note d'une CATÉGORIE de risques (naturels, technologiques, pollution, géotechniques).
// Module PUR, utilisé par index.ts (computeRiskScores).
// Constat en production (04/12, Paris 16e) : « Risques géotechniques 100/100 — Nul » alors que l'aléa argiles était
// NON DISPONIBLE : la moyenne ne portait que sur le critère mesuré (cavités : 0) et donnait « nul », sécurité 100.
// Même défaut possible avec un critère « faible » noyé dans une moyenne de critères nuls (25+0+0+0)/4 = 6 → « nul ».
// Règles :
//   · aucun critère mesuré            → score null, niveau 'inconnu', mesure 'aucune' (inchangé, v1.1.0) ;
//   · une partie seulement mesurée    → score null, niveau 'inconnu', mesure 'partielle' ; le niveau des critères
//                                        mesurés est rendu comme un MINIMUM (`niveau_minimal`), jamais comme la note ;
//   · tout mesuré                     → score de sécurité = 100 − moyenne ; niveau = le PLUS FORT des critères
//                                        (une catégorie avec un critère « faible » n'est jamais « nul »).
// La note globale garde son calcul (moyenne pondérée des critères mesurés) ; sa couverture reste « partial ».
// =============================================================

export type RiskLevel = 'tres_fort' | 'fort' | 'moyen' | 'faible' | 'nul' | 'inconnu';
export type Coverage = 'ok' | 'partial' | 'no_data' | 'error';

export function getRiskScore(level: RiskLevel): number {
  switch (level) {
    case 'tres_fort': return 100;
    case 'fort': return 75;
    case 'moyen': return 50;
    case 'faible': return 25;
    case 'nul': return 0;
    default: return -1;
  }
}

export function scoreToLevel(score: number | null): RiskLevel {
  if (score === null || !Number.isFinite(score) || score < 0) return 'inconnu';
  if (score >= 80) return 'tres_fort';
  if (score >= 60) return 'fort';
  if (score >= 40) return 'moyen';
  if (score >= 20) return 'faible';
  return 'nul';
}

export function aggregateRisk(risks: Array<{ level: RiskLevel }>): { score: number | null; mesures: number; total: number; coverage: Coverage } {
  const scores = risks.map((r) => getRiskScore(r.level)).filter((s) => s >= 0);
  const total = risks.length;
  if (scores.length === 0) return { score: null, mesures: 0, total, coverage: 'no_data' };
  return {
    score: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
    mesures: scores.length,
    total,
    coverage: scores.length === total ? 'ok' : 'partial',
  };
}

export function toSecurity(riskScore: number | null): number | null {
  return riskScore === null ? null : 100 - riskScore;
}

export function maxRiskLevel(levels: RiskLevel[]): RiskLevel {
  const valides = levels.filter((l) => l !== 'inconnu');
  if (valides.length === 0) return 'inconnu';
  return scoreToLevel(Math.max(...valides.map(getRiskScore)));
}

const LIBELLE_NIVEAU: Record<RiskLevel, string> = { tres_fort: 'très fort', fort: 'fort', moyen: 'moyen', faible: 'faible', nul: 'nul', inconnu: 'non disponible' };

export interface CategorieRisque {
  name: string;
  /** Score de SÉCURITÉ (100 = sûr) — null si la catégorie n'est pas ENTIÈREMENT mesurée. */
  score: number | null;
  level: RiskLevel;
  coverage: Coverage;
  criteres_mesures: number;
  criteres_total: number;
  mesure: 'complete' | 'partielle' | 'aucune';
  criteres_non_mesures: string[];
  /** Catégorie partielle : niveau des seuls critères mesurés, à lire comme un MINIMUM. */
  niveau_minimal: RiskLevel | null;
  /** Catégorie partielle : score de sécurité calculé sur les seuls critères mesurés (indicatif, jamais affiché seul). */
  score_partiel: number | null;
  libelle: string;
  risks: Array<{ name: string; level: RiskLevel; detail: string }>;
}

export function syntheseCategorie(nom: string, risks: Array<{ name: string; level: RiskLevel; detail: string }>): CategorieRisque {
  const agg = aggregateRisk(risks);
  const nonMesures = risks.filter((r) => getRiskScore(r.level) < 0).map((r) => r.name);
  const niveauMesure = maxRiskLevel(risks.map((r) => r.level));
  const base = { name: nom, criteres_mesures: agg.mesures, criteres_total: agg.total, criteres_non_mesures: nonMesures, risks };
  if (agg.score === null) {
    return { ...base, score: null, level: 'inconnu', coverage: 'no_data', mesure: 'aucune', niveau_minimal: null, score_partiel: null,
      libelle: `${nom} : non disponible (aucun critère mesuré : ${nonMesures.join(', ') || '—'}) — ce n'est pas une absence de risque.` };
  }
  if (nonMesures.length) {
    return { ...base, score: null, level: 'inconnu', coverage: 'partial', mesure: 'partielle', niveau_minimal: niveauMesure, score_partiel: toSecurity(agg.score),
      libelle: `${nom} : partiellement mesuré (${agg.mesures}/${agg.total} critères) — non disponible : ${nonMesures.join(', ')} ; niveau au moins « ${LIBELLE_NIVEAU[niveauMesure]} » sur les critères mesurés. Pas de note de catégorie.` };
  }
  return { ...base, score: toSecurity(agg.score), level: niveauMesure, coverage: 'ok', mesure: 'complete', niveau_minimal: null, score_partiel: null,
    libelle: `${nom} : risque ${LIBELLE_NIVEAU[niveauMesure]} (sécurité ${toSecurity(agg.score)}/100, ${agg.mesures}/${agg.total} critères mesurés).` };
}

// =============================================================
// FIABILITE-CORR-1 (07/12/2026) — SEUIL DE COUVERTURE du score global, et garde de « Aucun risque majeur ».
// Constats rejoués hors ligne (banc evals/copilot/fiabilite, cas FIA-R07, R09, R13) :
//   · Géorisques en panne totale : « global 100/100 » et « Niveau de risque global TRÈS FAIBLE » calculés sur
//     1 critère sur 9 (feux de forêt, table locale) — la renormalisation des poids ne demandait aucun minimum ;
//   · Paris 16e (argiles non disponibles) : « TRÈS FAIBLE (93/100) » malgré une couverture partielle ;
//   · Lyon 3e (PPRI de la commune, arrêtés inondation) : « Aucun risque majeur identifié sur cette zone ».
// Règle (documentée dans docs/mon-petit-promoteur/FIABILITE-CORR-1-journal.md) :
//   · un score / verdict GLOBAL n'est produit que si AU MOINS 7 critères sur 9 sont mesurés ET que les trois critères
//     majeurs — inondation, séisme, argiles — sont mesurés ; sinon : « score non calculable — couverture partielle : … » ;
//   · « Aucun risque majeur » n'est jamais écrit si un PPR, un PPRI sur la commune ou des arrêtés CatNat existent
//     (ni si le score n'est pas calculable, ni sur une couverture incomplète).
// =============================================================

/** Seuil explicite de couverture du score global (FIABILITE-CORR-1). */
export const SEUIL_COUVERTURE_GLOBAL = Object.freeze({
  criteresMin: 7,
  /** Noms des critères majeurs, tels que computeRiskScores (index.ts) les nomme. */
  majeurs: Object.freeze(['Inondation', 'Séisme', 'Argiles (RGA)']) as readonly string[],
});

export const REGLE_COUVERTURE_GLOBAL =
  `score global calculé seulement si au moins ${SEUIL_COUVERTURE_GLOBAL.criteresMin} critères sur 9 sont mesurés, dont inondation, séisme et argiles`;

export interface CouvertureGlobale {
  calculable: boolean;
  criteres_mesures: number;
  criteres_total: number;
  criteres_non_mesures: string[];
  majeurs_non_mesures: string[];
  /** Phrase prête à relayer quand le score n'est pas calculable ; null sinon. */
  motif: string | null;
  regle: string;
}

/** Couverture du score global sur la liste complète des critères (nom + niveau ; 'inconnu' = non mesuré). Pure. */
export function couvertureScoreGlobal(criteres: ReadonlyArray<{ name: string; level: RiskLevel }>): CouvertureGlobale {
  const mesure = (c: { level: RiskLevel }) => getRiskScore(c.level) >= 0;
  const nonMesures = criteres.filter((c) => !mesure(c)).map((c) => c.name);
  const total = criteres.length;
  const mesures = total - nonMesures.length;
  const majeursNonMesures = SEUIL_COUVERTURE_GLOBAL.majeurs.filter((m) => {
    const c = criteres.find((x) => x.name === m);
    return !c || !mesure(c);
  });
  const calculable = mesures >= SEUIL_COUVERTURE_GLOBAL.criteresMin && majeursNonMesures.length === 0;
  const morceaux = [`${mesures} critère(s) mesuré(s) sur ${total} (seuil : ${SEUIL_COUVERTURE_GLOBAL.criteresMin} sur 9, dont inondation, séisme et argiles)`];
  if (majeursNonMesures.length) morceaux.push(`critère(s) majeur(s) non disponible(s) : ${majeursNonMesures.join(', ')}`);
  const autres = nonMesures.filter((n) => !majeursNonMesures.includes(n));
  if (autres.length) morceaux.push(`${majeursNonMesures.length ? 'autre(s) critère(s) ' : ''}non mesuré(s) : ${autres.join(', ')}`);
  return {
    calculable,
    criteres_mesures: mesures,
    criteres_total: total,
    criteres_non_mesures: nonMesures,
    majeurs_non_mesures: majeursNonMesures,
    motif: calculable ? null
      : `Score global non calculable — couverture partielle : ${morceaux.join(' ; ')}. Aucun niveau de risque global n'est donné : l'absence de donnée ne vaut pas absence de risque.`,
    regle: REGLE_COUVERTURE_GLOBAL,
  };
}

/** Faits réglementaires de la COMMUNE qui interdisent toute formule « aucun risque majeur ». */
export interface FaitsReglementaires {
  ppr_count: number | null | undefined;
  ppri_commune: boolean | null | undefined;
  catnat_count: number | null | undefined;
}

/** Liste lisible des faits réglementaires présents (vide si aucun). Pure. */
export function faitsReglementairesPresents(f: FaitsReglementaires): string[] {
  const out: string[] = [];
  if ((f.ppr_count ?? 0) > 0) out.push(`${f.ppr_count} PPR sur la commune`);
  if (f.ppri_commune === true && !((f.ppr_count ?? 0) > 0)) out.push('un PPRI sur la commune');
  if ((f.catnat_count ?? 0) > 0) out.push(`${f.catnat_count} arrêté(s) CatNat sur la commune`);
  return out;
}

/**
 * « Aucun risque majeur identifié » n'est autorisé que si : score calculable, couverture complète, score de sécurité
 * ≥ 80, aucun SEVESO seuil haut ni SIS, ET aucun PPR / PPRI communal / arrêté CatNat. Pure.
 */
export function aucunRisqueMajeurAutorise(e: {
  calculable: boolean; coverage: Coverage; global: number | null; seveso_haut: number; sis: number;
} & FaitsReglementaires): boolean {
  return e.calculable && e.coverage === 'ok' && e.global !== null && e.global >= 80
    && e.seveso_haut === 0 && e.sis === 0 && faitsReglementairesPresents(e).length === 0;
}
