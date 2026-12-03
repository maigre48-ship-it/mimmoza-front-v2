// src/lib/studio/film/photorealismeFilm.ts
// =============================================================================
// FILM-1 (03/12/2026) — « PHOTORÉALISTE OU RIEN » appliqué AVANT le rendu, plan par plan.
//
// Source de vérité : le registre de certification du Studio (`assets/photorealisme.json`, format
// « mimmozia.photorealisme » v1, lu par unreal/mimmozia/photorealisme.py). Règle du registre : verdict « oui » ou
// « partiel » = certifié ; « non », « a-valider » ou catégorie inconnue = NON certifié.
//
// Pour chaque plan, trois listes de catégories visibles :
//   - `sujet`       : au moins UNE doit être certifiée, sinon le plan n'a plus de sujet → plan RETIRÉ (dit) ;
//   - `essentielles`: toutes doivent l'être (structure, façades, sol, ciel…) : elles ne peuvent pas être masquées,
//                     donc un plan qui en montre une non certifiée est RETIRÉ (dit) ;
//   - `decor`       : une catégorie non certifiée est OMISE de l'image et listée dans `elements_omis`.
// Sans registre : rien n'est décidé ici (`verifie: false`), la garde du Studio tranche au rendu — jamais d'invention.
// Module PUR.
// =============================================================================
import { LIBELLES_SUJET, type PlanFilm, type ScenarioFilm, type SujetPlan } from '../scenarioFilm.ts';

export type Certifications = Readonly<Record<string, boolean>>;
export interface ElementOmisFilm { categorie: string; libelle: string; raison: string }
export interface PlanRetire { id: string; rang: number; sujet: SujetPlan; raison: string }

/** Libellés des catégories du registre (copiés de `categories[].libelle`, même ordre). */
export const LIBELLES_CATEGORIES: Readonly<Record<string, string>> = {
  'batiment-structure': 'Structure du bâtiment', facades: 'Matières de façade', toitures: 'Toitures et couvertures',
  menuiseries: 'Menuiseries (fenêtres, portes, volets)', vitrages: 'Vitrages et reflets', 'garde-corps': 'Garde-corps et serrurerie',
  'sols-exterieurs': 'Sols extérieurs', 'terrain-lointain': 'Sol lointain et horizon', ciel: 'Ciel, nuages et fond', pelouse: 'Pelouse et herbe',
  eau: 'Eau (piscine, bassin)', 'vegetation-arbres': 'Arbres', 'vegetation-arbustes': 'Arbustes et haies', 'vegetation-fleurs-couvre-sol': 'Fleurs et couvre-sols',
  'vegetation-grimpante': 'Plantes grimpantes', voitures: 'Voitures', personnes: 'Personnes', 'mobilier-exterieur': 'Mobilier extérieur',
  'mobilier-urbain': 'Mobilier urbain', 'interieur-finitions': 'Intérieurs : sols, murs, plafonds', 'interieur-mobilier': 'Intérieurs : mobilier',
  'interieur-luminaires': 'Intérieurs : luminaires', 'interieur-cuisine': 'Intérieurs : cuisine', 'interieur-salle-de-bains': 'Intérieurs : salle de bains',
  'interieur-textiles': 'Intérieurs : textiles', 'interieur-decoration': 'Intérieurs : décoration', voisinage: 'Voisinage (bâtiments voisins)',
};
const libelle = (c: string): string => LIBELLES_CATEGORIES[c] ?? c;

const EXT: readonly string[] = ['batiment-structure', 'facades', 'toitures', 'menuiseries', 'vitrages', 'sols-exterieurs', 'ciel'];
const INT: readonly string[] = ['interieur-finitions', 'menuiseries', 'vitrages'];
const DECOR_INT: readonly string[] = ['interieur-luminaires', 'interieur-textiles', 'interieur-decoration'];

export interface CategoriesPlan { sujet: readonly string[]; essentielles: readonly string[]; decor: readonly string[] }

/** Ce qu'un plan montre, par sujet (table fixe, revue avec le registre du 03/12/2026). */
export const CATEGORIES_PAR_SUJET: Readonly<Record<SujetPlan, CategoriesPlan>> = {
  exterieur_rue: { sujet: ['facades'], essentielles: EXT, decor: ['vegetation-arbres', 'vegetation-arbustes', 'voitures', 'personnes', 'mobilier-urbain', 'voisinage'] },
  facade: { sujet: ['facades'], essentielles: EXT, decor: ['vegetation-arbres', 'vegetation-arbustes'] },
  entree: { sujet: ['menuiseries'], essentielles: EXT, decor: ['vegetation-arbustes', 'vegetation-fleurs-couvre-sol', 'personnes'] },
  jardin: { sujet: ['pelouse', 'vegetation-arbustes', 'vegetation-arbres'], essentielles: EXT, decor: ['mobilier-exterieur', 'vegetation-fleurs-couvre-sol', 'eau'] },
  terrasse: { sujet: ['sols-exterieurs'], essentielles: EXT, decor: ['mobilier-exterieur', 'vegetation-arbustes'] },
  balcon: { sujet: ['garde-corps'], essentielles: [...EXT, 'garde-corps'], decor: ['mobilier-exterieur', 'voisinage'] },
  detail_matiere: { sujet: ['facades'], essentielles: ['facades', 'menuiseries'], decor: [] },
  quartier: { sujet: ['voisinage'], essentielles: [...EXT, 'terrain-lointain'], decor: ['vegetation-arbres', 'voitures', 'personnes', 'mobilier-urbain'] },
  aerien: { sujet: ['toitures'], essentielles: [...EXT, 'terrain-lointain'], decor: ['vegetation-arbres', 'vegetation-arbustes', 'pelouse', 'voitures', 'voisinage'] },
  sejour: { sujet: ['interieur-mobilier'], essentielles: INT, decor: DECOR_INT },
  cuisine: { sujet: ['interieur-cuisine'], essentielles: INT, decor: DECOR_INT },
  chambre: { sujet: ['interieur-mobilier'], essentielles: INT, decor: DECOR_INT },
  salle_de_bain: { sujet: ['interieur-salle-de-bains'], essentielles: INT, decor: ['interieur-decoration', 'interieur-textiles'] },
  vue_depuis_baie: { sujet: ['vitrages'], essentielles: [...INT, 'ciel', 'sols-exterieurs'], decor: ['vegetation-arbres', 'voisinage', 'interieur-textiles'] },
};

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Certifications par catégorie pour un usage (« film » par défaut), lues dans le registre du Studio. Une catégorie
 * déclarée sans élément certifié pour cet usage vaut `false`. Registre illisible → erreur (jamais de supposition).
 */
export function certificationsDepuisRegistre(registre: unknown, usage: 'film' | 'visite360' | 'image' = 'film'): { ok: true; certifications: Record<string, boolean> } | { ok: false; erreur: string } {
  if (!estObj(registre) || registre.format !== 'mimmozia.photorealisme' || registre.version !== 1) return { ok: false, erreur: 'registre de certification illisible (format mimmozia.photorealisme v1 attendu)' };
  if (!Array.isArray(registre.categories) || !Array.isArray(registre.elements)) return { ok: false, erreur: 'registre de certification incomplet (categories, elements)' };
  const out: Record<string, boolean> = {};
  for (const c of registre.categories) if (estObj(c) && typeof c.id === 'string') out[c.id] = false;
  for (const e of registre.elements) {
    if (!estObj(e) || typeof e.categorie !== 'string' || !(e.categorie in out)) continue;
    const usages = Array.isArray(e.usages) ? e.usages : [];
    if (usages.includes(usage) && (e.verdict === 'oui' || e.verdict === 'partiel')) out[e.categorie] = true;
  }
  return { ok: true, certifications: out };
}

export interface IssuePhotorealisme {
  /** false : aucun registre fourni, rien n'a été décidé ici (la garde du Studio décidera au rendu). */
  verifie: boolean;
  plans: PlanFilm[];
  retires: PlanRetire[];
  elements_omis: ElementOmisFilm[];
}

const certifiee = (c: Certifications, cat: string): boolean => c[cat] === true;

/** Applique « photoréaliste ou rien » aux plans d'un scénario. `certifications` null : non vérifié (dit par `verifie`). */
export function filtrerPhotorealisme(s: ScenarioFilm, certifications: Certifications | null): IssuePhotorealisme {
  if (!certifications) return { verifie: false, plans: s.plans.map((p) => ({ ...p })), retires: [], elements_omis: [] };
  const plans: PlanFilm[] = [];
  const retires: PlanRetire[] = [];
  const omis = new Map<string, ElementOmisFilm>();
  s.plans.forEach((p, i) => {
    const t = CATEGORIES_PAR_SUJET[p.sujet];
    const nom = LIBELLES_SUJET[p.sujet];
    if (!t.sujet.some((c) => certifiee(certifications, c))) {
      retires.push({ id: p.id, rang: i + 1, sujet: p.sujet, raison: `${nom} : aucun rendu photoréaliste certifié pour ${t.sujet.map(libelle).join(' / ').toLowerCase()} — plan retiré` });
      return;
    }
    const manquantes = t.essentielles.filter((c) => !certifiee(certifications, c));
    if (manquantes.length) {
      retires.push({ id: p.id, rang: i + 1, sujet: p.sujet, raison: `${nom} : élément indispensable sans rendu photoréaliste certifié (${manquantes.map(libelle).join(', ').toLowerCase()}) — plan retiré` });
      return;
    }
    for (const c of t.decor) {
      if (!certifiee(certifications, c) && !omis.has(c)) omis.set(c, { categorie: c, libelle: libelle(c), raison: 'aucun élément certifié photoréaliste pour le film : omis de l’image' });
    }
    plans.push({ ...p });
  });
  return { verifie: true, plans, retires, elements_omis: [...omis.values()] };
}
