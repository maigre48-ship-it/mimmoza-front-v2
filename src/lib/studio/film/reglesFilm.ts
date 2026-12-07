// src/lib/studio/film/reglesFilm.ts
// =============================================================================
// FILM-1 (03/12/2026) — RÈGLES PRODUIT du film promotionnel et GÉNÉRATEUR DÉTERMINISTE de plans alternés.
//
// Règles (mêmes que le storyboard du film automatique du Studio, src/core/film/auto/storyboard.ts) :
//   1. film de 30 s à 2 min (le contrat ScenarioFilm v1 tolère 15 s : la règle produit est plus stricte) ;
//   2. dès qu'il y a un plan intérieur : le film commence et finit à l'extérieur, jamais deux plans intérieurs de
//      suite, jamais plus de deux plans extérieurs de suite ;
//   3. chaque plan intérieur filme une pièce différente.
// Le code calcule, l'IA orchestre : même entrée → même sortie, aucun hasard. Module PUR (site + Edge).
// =============================================================================
import {
  DUREE_FILM_MAX_S, PLANS_MAX, PLANS_MIN, validerScenario, type MouvementPlan, type PlanFilm, type ScenarioFilm, type SujetPlan,
} from '../scenarioFilm.ts';
import { MOUVEMENT_PAR_DEFAUT, promptParDefaut, viserDuree, type CapacitesFilm } from '../filmsChat.ts';

export const DUREE_FILM_PRODUIT_MIN_S = 30;
export const DUREE_FILM_PRODUIT_MAX_S = DUREE_FILM_MAX_S; // 120 s
export const DUREE_FILM_DEFAUT_S = 60;
/** Durée moyenne visée par plan (le film automatique du Studio tient ses plans entre 4 et 8 s). */
export const DUREE_PLAN_VISEE_S = 6;

/** Sujets filmés DEPUIS l'intérieur (la vue depuis la baie se tourne dans le séjour). */
export const SUJETS_INTERIEURS: readonly SujetPlan[] = ['sejour', 'cuisine', 'chambre', 'salle_de_bain', 'vue_depuis_baie'];
export type LieuPlan = 'exterieur' | 'interieur';
export const lieuDuSujet = (s: SujetPlan): LieuPlan => (SUJETS_INTERIEURS.includes(s) ? 'interieur' : 'exterieur');

/** Ordre fixe des extérieurs (ouverture par la rue, avancée vers l'entrée, façade, abords, détail, quartier). */
const ORDRE_EXTERIEURS: readonly SujetPlan[] = ['exterieur_rue', 'entree', 'facade', 'jardin', 'terrasse', 'balcon', 'detail_matiere', 'quartier'];
/** Plan final, du plus souhaitable au repli. */
const ORDRE_FINAL: readonly SujetPlan[] = ['aerien', 'quartier', 'facade'];
/** Ordre fixe des intérieurs (pièce de vie d'abord). */
const ORDRE_INTERIEURS: readonly SujetPlan[] = ['sejour', 'vue_depuis_baie', 'cuisine', 'chambre', 'salle_de_bain'];
/** Poids de départ des durées (avant mise à l'échelle sur la durée visée). */
const POIDS_DUREE: Partial<Record<SujetPlan, number>> = { exterieur_rue: 8, facade: 8, sejour: 8, aerien: 10, quartier: 8 };

const arrondi = (n: number): number => Math.round(n * 10) / 10;
const somme = (p: readonly PlanFilm[]): number => arrondi(p.reduce((a, x) => a + x.duree_s, 0));
const sec = (x: number): string => `${String(x).replace('.', ',')} s`;

/* ───────────────────────── Contrôle ───────────────────────── */

export type RegleFilm = 'duree' | 'debut' | 'fin' | 'interieurs_consecutifs' | 'exterieurs_consecutifs' | 'piece_repetee';
export interface DefautFilm { regle: RegleFilm; planId: string | null; message: string }

/** Contrôle des règles produit sur un scénario (déjà validé par le contrat). Liste vide = règles tenues. */
export function verifierReglesFilm(s: ScenarioFilm): DefautFilm[] {
  const d: DefautFilm[] = [];
  if (s.duree_s < DUREE_FILM_PRODUIT_MIN_S) d.push({ regle: 'duree', planId: null, message: `film de ${sec(s.duree_s)} : ${DUREE_FILM_PRODUIT_MIN_S} s au minimum` });
  if (s.duree_s > DUREE_FILM_PRODUIT_MAX_S) d.push({ regle: 'duree', planId: null, message: `film de ${sec(s.duree_s)} : ${DUREE_FILM_PRODUIT_MAX_S} s au maximum` });
  const lieux = s.plans.map((p) => lieuDuSujet(p.sujet));
  if (!lieux.includes('interieur')) return d;
  if (lieux[0] !== 'exterieur') d.push({ regle: 'debut', planId: s.plans[0].id, message: 'le film doit commencer à l’extérieur' });
  if (lieux[lieux.length - 1] !== 'exterieur') d.push({ regle: 'fin', planId: s.plans[s.plans.length - 1].id, message: 'le film doit finir à l’extérieur' });
  let suiteExt = 0;
  const vus = new Map<SujetPlan, string>();
  s.plans.forEach((p, i) => {
    if (lieux[i] === 'interieur') {
      if (i > 0 && lieux[i - 1] === 'interieur') d.push({ regle: 'interieurs_consecutifs', planId: p.id, message: `plan ${i + 1} : deux plans intérieurs de suite` });
      const deja = vus.get(p.sujet);
      if (deja) d.push({ regle: 'piece_repetee', planId: p.id, message: `plan ${i + 1} : pièce déjà filmée (plan ${s.plans.findIndex((q) => q.id === deja) + 1})` });
      else vus.set(p.sujet, p.id);
      suiteExt = 0;
    } else {
      suiteExt++;
      if (suiteExt > 2) d.push({ regle: 'exterieurs_consecutifs', planId: p.id, message: `plan ${i + 1} : plus de deux plans extérieurs de suite` });
    }
  });
  return d;
}

/* ───────────────────────── Mise en alternance ───────────────────────── */

/**
 * Répartit `ext` (extérieurs, dans l'ordre) dans k+1 créneaux autour de `int` (k intérieurs) : chaque créneau reçoit
 * 1 ou 2 extérieurs ; les seconds vont d'abord au premier créneau (rue + entrée), puis au dernier, puis dans l'ordre.
 */
function entrelacer<T>(ext: readonly T[], int: readonly T[]): T[] {
  if (!int.length) return [...ext];
  const k = int.length;
  const cap = new Array<number>(k + 1).fill(1);
  const ordre = [0, k, ...Array.from({ length: Math.max(0, k - 1) }, (_, i) => i + 1)];
  let extra = ext.length - (k + 1);
  for (const i of ordre) { if (extra <= 0) break; cap[i] = 2; extra--; }
  const out: T[] = [];
  let e = 0;
  for (let c = 0; c <= k; c++) {
    for (let j = 0; j < cap[c]; j++) out.push(ext[e++]);
    if (c < k) out.push(int[c]);
  }
  return out;
}

const transitionEntre = (a: SujetPlan | null, b: SujetPlan): 'coupe' | 'fondu' => (a !== null && lieuDuSujet(a) !== lieuDuSujet(b) ? 'fondu' : 'coupe');

export interface IssueAlternance { scenario: ScenarioFilm; changements: string[] }

/**
 * Remet un scénario (édité, filtré) dans les règles : pièces en double retirées, intérieurs en trop retirés (il faut
 * k+1 extérieurs pour k intérieurs), extérieurs en trop retirés (au plus 2(k+1), on garde le premier et le dernier),
 * puis ordre alterné STABLE (ordre relatif des extérieurs et des intérieurs conservé, dernier extérieur en final) et
 * durée ramenée dans 30–120 s. Tout ce qui change est DIT. Déterministe.
 */
export function alternerScenario(s: ScenarioFilm): IssueAlternance {
  const changements: string[] = [];
  const nomPlan = (p: PlanFilm): string => `plan « ${p.id} »`;
  let ext = s.plans.filter((p) => lieuDuSujet(p.sujet) === 'exterieur');
  let int: PlanFilm[] = [];
  for (const p of s.plans.filter((x) => lieuDuSujet(x.sujet) === 'interieur')) {
    if (int.some((q) => q.sujet === p.sujet)) changements.push(`${nomPlan(p)} retiré : pièce déjà filmée`);
    else int.push(p);
  }
  if (int.length && ext.length === 0) {
    return { scenario: s, changements: ['aucun plan extérieur : impossible de commencer et finir dehors (ajoutez un plan de façade ou de rue)'] };
  }
  while (int.length > Math.max(0, ext.length - 1)) {
    const r = int.pop()!;
    changements.push(`${nomPlan(r)} retiré : pas assez de plans extérieurs pour alterner`);
  }
  const maxExt = int.length ? 2 * (int.length + 1) : PLANS_MAX;
  while (ext.length > maxExt) {
    const r = ext.splice(ext.length - 2, 1)[0];
    changements.push(`${nomPlan(r)} retiré : plus de deux plans extérieurs de suite`);
  }
  let plans = entrelacer(ext, int);
  if (plans.map((p) => p.id).join('|') !== s.plans.filter((p) => plans.includes(p)).map((p) => p.id).join('|')) {
    changements.push('ordre des plans revu pour alterner extérieur et intérieur');
  }
  plans = plans.map((p, i) => ({ ...p, transition: p.transition ?? transitionEntre(i ? plans[i - 1].sujet : null, p.sujet) }));
  if (plans.length < PLANS_MIN) return { scenario: s, changements: [...changements, `il resterait ${plans.length} plan(s) : ${PLANS_MIN} au minimum`] };
  const total = somme(plans);
  const cible = Math.min(DUREE_FILM_PRODUIT_MAX_S, Math.max(DUREE_FILM_PRODUIT_MIN_S, total));
  if (cible !== total) {
    plans = viserDuree(plans, cible);
    changements.push(`durée ${sec(total)} → ${sec(somme(plans))} (film de ${DUREE_FILM_PRODUIT_MIN_S} s à ${DUREE_FILM_PRODUIT_MAX_S / 60} min)`);
  }
  const v = validerScenario({ ...s, plans, duree_s: somme(plans) });
  if (!v.ok) return { scenario: s, changements: [...changements, ...v.erreurs] };
  return { scenario: v.scenario, changements };
}

/* ───────────────────────── Générateur ───────────────────────── */

export interface DemandeFilm {
  /** Durée voulue (s) : ramenée dans 30–120 s, dit. Défaut 60 s. */
  duree_s?: number | null;
  ambiance?: ScenarioFilm['ambiance'] | null;
  format?: ScenarioFilm['format'] | null;
  titre?: string | null;
}

export type IssueGeneration = { ok: true; scenario: ScenarioFilm; avertissements: string[] } | { ok: false; erreurs: string[] };

/**
 * Scénario automatique ALTERNÉ construit sur les capacités du projet (aucun sujet impossible) :
 *   - nombre de plans ≈ durée / 6 s (3 à 12) ;
 *   - k intérieurs (pièces réelles, dans l'ordre séjour, vue depuis la baie, cuisine, chambre, salle de bain), au plus
 *     (n − 1) / 2 ; k + 1 à 2(k + 1) extérieurs ; ouverture par la rue, final aérien ;
 *   - durées réparties sur la durée visée (2 à 15 s par plan), transitions « fondu » au changement de lieu.
 */
export function genererScenarioAlterne(c: CapacitesFilm, demande: DemandeFilm = {}): IssueGeneration {
  const avertissements: string[] = [];
  const voulu = typeof demande.duree_s === 'number' && Number.isFinite(demande.duree_s) ? arrondi(demande.duree_s) : DUREE_FILM_DEFAUT_S;
  const cible = Math.min(DUREE_FILM_PRODUIT_MAX_S, Math.max(DUREE_FILM_PRODUIT_MIN_S, voulu));
  if (cible !== voulu) avertissements.push(`durée demandée ${sec(voulu)} ramenée à ${sec(cible)} (film de ${DUREE_FILM_PRODUIT_MIN_S} s à ${DUREE_FILM_PRODUIT_MAX_S / 60} min)`);
  const ambiance = demande.ambiance ?? c.ambiance_brief ?? 'jour';
  const format = demande.format ?? '16:9';

  const final = ORDRE_FINAL.find((s) => c.sujets.includes(s)) ?? null;
  const extDispo = ORDRE_EXTERIEURS.filter((s) => s !== final && c.sujets.includes(s));
  const intDispo = ORDRE_INTERIEURS.filter((s) => c.sujets.includes(s));
  if (!final) return { ok: false, erreurs: ['aucun plan extérieur possible pour ce projet'] };
  const nVise = Math.min(PLANS_MAX, Math.max(PLANS_MIN, Math.round(cible / DUREE_PLAN_VISEE_S)));
  let k = Math.min(intDispo.length, Math.floor((nVise - 1) / 2));
  let e = Math.min(nVise - k, extDispo.length + 1);
  if (k > 0) e = Math.min(e, 2 * (k + 1));
  if (k > e - 1) k = Math.max(0, e - 1);
  if (k + e < PLANS_MIN) return { ok: false, erreurs: [`seulement ${k + e} plan(s) possibles pour ce projet : ${PLANS_MIN} au minimum`] };
  if (!intDispo.length) avertissements.push(`aucune pièce intérieure filmable (${c.raisons.sejour ?? 'pas de logement'}) : film extérieur seul`);
  else if (k < intDispo.length) avertissements.push(`${intDispo.length - k} pièce(s) non filmée(s) faute de place dans ${sec(cible)} : ${intDispo.slice(k).map((s) => s.replace(/_/g, ' ')).join(', ')}`);

  // L'approche de l'entrée précède la première pièce : seulement si le premier créneau tient deux extérieurs (rue + entrée).
  const extChoix = k > 0 && e - (k + 1) < 1 ? extDispo.filter((x) => x !== 'entree') : extDispo;
  const ext = [...extChoix.slice(0, e - 1), final];
  const int = intDispo.slice(0, k);
  const sujets = entrelacer(ext, int);
  const mouvement = (s: SujetPlan, dernier: boolean): MouvementPlan => (dernier && s === 'aerien' ? 'drone_montee' : dernier && s === 'quartier' ? 'drone_survol' : MOUVEMENT_PAR_DEFAUT[s]);
  let plans: PlanFilm[] = sujets.map((s, i) => {
    const m = mouvement(s, i === sujets.length - 1);
    return {
      id: `p${i + 1}`, prompt: promptParDefaut(s, m, c.nom, ambiance), sujet: s, mouvement: m, duree_s: POIDS_DUREE[s] ?? DUREE_PLAN_VISEE_S,
      transition: transitionEntre(i ? sujets[i - 1] : null, s),
    };
  });
  plans = viserDuree(plans, cible);
  const obtenu = somme(plans);
  if (obtenu !== cible) avertissements.push(`${sec(cible)} visées, ${sec(obtenu)} obtenues (2 à 15 s par plan, ${plans.length} plans possibles)`);
  const titre = demande.titre?.trim() || `Film promotionnel — ${c.nom}`;
  const v = validerScenario({
    v: 1, titre, intention: `Film de ${sec(obtenu)} qui alterne extérieur et intérieur : arrivée par la rue, ${int.length ? 'pièces de vie, ' : ''}puis vue d’ensemble pour finir.`,
    duree_s: obtenu, format, ambiance, style: 'commercial', musique: { ambiance: 'douce' }, voix_off: null, plans,
    ...(c.empreinte_projet ? { empreinte_projet: c.empreinte_projet } : {}),
  });
  if (!v.ok) return { ok: false, erreurs: v.erreurs };
  const defauts = verifierReglesFilm(v.scenario);
  avertissements.push(...defauts.map((d) => d.message));
  return { ok: true, scenario: v.scenario, avertissements: [...avertissements, ...v.corrections] };
}
