// supabase/functions/_shared/rendu/optionsFilmServeur.ts
// =============================================================================
// FILM-MISSION-1 (L2) — VALIDATION CÔTÉ CODE des options d'un FILM déposé par le SERVEUR (clé service_role).
// -----------------------------------------------------------------------------
// Pourquoi : le déclencheur `_studio_jobs_proteger` (migration 20261026) laisse passer `service_role` SANS appeler
// `_studio_job_options_valides` (FILM-CHAT-1 § 1.B, B8). Une mission de fond n'a pas de jeton utilisateur : elle dépose
// avec la clé de service. Le contrôle que la base ne fait pas est donc fait ICI, avant toute insertion :
//   · mêmes règles que la branche `film` de `_studio_job_options_valides` (20261204120000 / 20261128200000) et que
//     `validerOptionsRendu('film', …)` du chat (copilot-chat/agent/studio.ts) — concordance testée ;
//   · PLUS STRICT pour une mission : `qualite` absente ou « finale » seulement (une mission ne commande JAMAIS un aperçu :
//     « livré » = MP4 final, décision d'Albé) ; clés de la chaîne (`version_plans`, `version_maquette`, `sequence_film`)
//     refusées (non utilisées par la mission) ; `scenario` OBLIGATOIRE (choisi au devis, décision d'Albé), contrôlé par
//     `validerScenario` (contrat ScenarioFilm v1) SANS correction acceptée (un scénario corrigé n'est pas celui du devis)
//     et par les bornes STRUCTURELLES de `_studio_scenario_film_valide` (taille ≤ 32 Ko, intention ≤ 600, etc.).
// Pur, sans E/S. Tests : rendu/tests/fileStudioServeur.test.ts.
// =============================================================================

import { validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';

type Obj = Record<string, unknown>;
const estObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

export type ValidationFilm<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

/** Clés admises pour un film de MISSION (sous-ensemble de la branche `film` de la base). */
export const CLES_FILM_MISSION: readonly string[] = ['duree_s', 'ambiance', 'format', 'interieurs', 'musique', 'qualite', 'soleil', 'scenario'];

/** `soleil` : « auto » ou « AAAA-MM-JJTHH:MM » réel (mêmes règles que validerSoleil du chat ; absent → null). */
export function validerSoleilServeur(v: unknown): ValidationFilm<string | null> {
  if (v === undefined) return { ok: true, valeur: null };
  if (v === 'auto') return { ok: true, valeur: 'auto' };
  if (typeof v !== 'string') return { ok: false, erreur: 'soleil : « auto » ou AAAA-MM-JJTHH:MM attendu' };
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return { ok: false, erreur: 'soleil : « auto » ou AAAA-MM-JJTHH:MM attendu' };
  const [a, mo, j, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (mo < 1 || mo > 12 || j < 1 || d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return { ok: false, erreur: 'soleil : date inexistante' };
  if (a < 1950 || a > 2100) return { ok: false, erreur: 'soleil : année entre 1950 et 2100 attendue' };
  if (h > 23 || mi > 59) return { ok: false, erreur: 'soleil : heure entre 00:00 et 23:59 attendue' };
  return { ok: true, valeur: v };
}

const octets = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length;

/** Bornes STRUCTURELLES de `_studio_scenario_film_valide` (SQL 20261125120000) non couvertes par le contrat TS. */
function bornesSqlScenario(s: ScenarioFilm): string | null {
  if (octets(s) > 32_000) return 'scénario trop volumineux (32 Ko au plus)';
  if (s.intention.length > 600) return 'intention du scénario trop longue (600 caractères au plus)';
  const total = s.plans.reduce((t, p) => t + p.duree_s, 0);
  if (total < 15 || total > 120) return 'durée totale des plans hors bornes (15 à 120 s)';
  return null;
}

/**
 * Options d'un film de mission, validées SANS confiance. Rend les options à insérer (`scenario` compris, normalisé) ou
 * l'erreur. Aucune valeur par défaut n'est inventée au-delà de celles de la base (durée 60 s, jour, 16:9, intérieurs,
 * musique) ; `qualite` n'est jamais recopiée (absente = finale pour la base et le worker).
 */
export function validerOptionsFilmMission(brut: unknown): ValidationFilm<Obj & { scenario: ScenarioFilm }> {
  if (!estObj(brut)) return { ok: false, erreur: 'options du film illisibles (objet attendu)' };
  const inconnue = Object.keys(brut).find((k) => !CLES_FILM_MISSION.includes(k));
  if (inconnue) return { ok: false, erreur: `option du film non admise pour une mission : ${inconnue}` };
  if (brut.qualite !== undefined && brut.qualite !== 'finale') return { ok: false, erreur: 'une mission ne commande que le film FINAL (jamais un aperçu)' };
  const duree = brut.duree_s ?? 60;
  if (duree !== 30 && duree !== 60 && duree !== 90) return { ok: false, erreur: 'durée du film : 30, 60 ou 90 secondes' };
  const ambiance = brut.ambiance ?? 'jour';
  if (ambiance !== 'jour' && ambiance !== 'fin_de_journee' && ambiance !== 'nuit') return { ok: false, erreur: 'ambiance du film : jour, fin_de_journee ou nuit' };
  const format = brut.format ?? '16:9';
  if (format !== '16:9' && format !== '9:16') return { ok: false, erreur: 'format du film : 16:9 ou 9:16' };
  const interieurs = brut.interieurs ?? true;
  if (typeof interieurs !== 'boolean') return { ok: false, erreur: 'intérieurs : oui ou non (booléen)' };
  const musique = brut.musique ?? true;
  if (typeof musique !== 'boolean') return { ok: false, erreur: 'musique : oui ou non (booléen)' };
  const soleil = validerSoleilServeur(brut.soleil);
  if (!soleil.ok) return soleil;
  if (soleil.valeur !== null && ambiance === 'nuit') return { ok: false, erreur: 'soleil réel impossible pour un film de nuit' };
  if (brut.scenario === undefined || brut.scenario === null) return { ok: false, erreur: 'scénario du film absent (il se choisit au devis)' };
  const v = validerScenario(brut.scenario);
  if (!v.ok) return { ok: false, erreur: `scénario refusé : ${v.erreurs.join(' ; ').slice(0, 300)}` };
  if (v.corrections.length) return { ok: false, erreur: `scénario différent de celui du devis (corrections nécessaires : ${v.corrections.join(' ; ').slice(0, 300)})` };
  const borne = bornesSqlScenario(v.scenario);
  if (borne) return { ok: false, erreur: borne };
  return {
    ok: true,
    valeur: { duree_s: duree, ambiance, format, interieurs, musique, ...(soleil.valeur !== null ? { soleil: soleil.valeur } : {}), scenario: v.scenario },
  };
}
