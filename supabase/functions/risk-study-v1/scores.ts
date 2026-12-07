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
