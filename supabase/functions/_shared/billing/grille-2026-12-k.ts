// supabase/functions/_shared/billing/grille-2026-12-k.ts
// =============================================================================
// GRILLE-K-1 (17/12/2026) — grille « structurelle » 2026-12-k : M12b (DPGF) dépend de M07 (maquette proposée) au lieu de
// M09 (maquette BIM / IFC), pour pouvoir ouvrir M12b depuis Administration › Tarifs (PLANS-MOTEUR-2 § 9, D-PM2-3).
// -----------------------------------------------------------------------------
// Principe : LA GRILLE FAIT FOI. Le code ne change PAS la dépendance par défaut de M12b (catalogue.ts garde M09 : grilles
// figées, goldens et tests d'avant inchangés) ; il RECONNAÎT deux variantes de la dépendance de M12b, celle d'avant (M09)
// et celle de 2026-12-k (M07), et applique celle que porte la grille ACTIVE lue en base (grilleDynamique.ts,
// `appliquerLigne`). Le même code est donc compatible avec 2026-12-i (et 2026-12-j si Albé la publie) ET avec 2026-12-k :
// on déploie le code d'abord (rien ne change), puis la migration publie 2026-12-k ; le retour arrière (« Réactiver » la
// grille précédente) ne demande aucun redéploiement.
// Toute autre dépendance lue en base (variante inconnue) n'est PAS appliquée : l'empreinte ne se retrouve pas et la grille
// est refusée comme avant (prix en mémoire conservés, devis refusés par la base : CATALOGUE_DESYNCHRONISE).
// Aucun interrupteur : le site ne lit pas les interrupteurs du serveur, alors qu'il lit la grille (grilleActiveNavigateur).
// Migration : supabase/migrations_a_decider/20261217190000_grille_2026_12_k_m12b_m07.sql (lit la grille active, ne recopie
// aucun prix en dur ; empreinte recalculée en SQL et contrôlée).
// Module PUR, sans import d'exécution (aucun cycle avec catalogue.ts).
// =============================================================================

import type { CodeModule, DependanceModule } from './catalogue.ts';

/** Numéro de la grille structurelle (réservé : Administration › Tarifs ne le donne jamais, VERSIONS_RESERVEES). */
export const VERSION_GRILLE_K = '2026-12-k';

/** Dépendances de M12b AVANT 2026-12-k (catalogue.ts, grilles a à j) : M09 obligatoire, M11 conseillée. */
export const DEPENDANCES_M12B_AVANT: readonly DependanceModule[] = [
  { code: 'M09', sorte: 'obligatoire' },
  { code: 'M11', sorte: 'conseillee' },
];

/** Dépendances de M12b dans 2026-12-k : M07 obligatoire (la DPGF est tirée de la maquette proposée), M11 conseillée. */
export const DEPENDANCES_M12B_K: readonly DependanceModule[] = [
  { code: 'M07', sorte: 'obligatoire' },
  { code: 'M11', sorte: 'conseillee' },
];

/**
 * Variantes STRUCTURELLES reconnues par le code : pour un module, les listes de dépendances qu'une grille publiée peut
 * porter. Seules celles-ci sont appliquées depuis la base ; la première est celle du code (catalogue.ts).
 */
export const VARIANTES_DEPENDANCES: Readonly<Partial<Record<CodeModule, readonly (readonly DependanceModule[])[]>>> = {
  M12b: [DEPENDANCES_M12B_AVANT, DEPENDANCES_M12B_K],
};

/** Forme canonique d'une liste de dépendances (même forme que `details.dependances` de billing_catalogue). */
function forme(l: readonly unknown[]): string {
  return JSON.stringify(l.map((x) => {
    const d = (x ?? {}) as Record<string, unknown>;
    return [d['code'] ?? null, d['sorte'] ?? null, d['substitut'] ?? null];
  }));
}

/**
 * Variante reconnue correspondant aux dépendances lues en base (`details.dependances`), en COPIE neuve ; undefined si le
 * module n'a pas de variantes ou si la liste lue n'en est aucune (la grille sera alors refusée par l'empreinte).
 */
export function varianteDependances(code: string, brut: unknown): DependanceModule[] | undefined {
  const variantes = VARIANTES_DEPENDANCES[code as CodeModule];
  if (!variantes || !Array.isArray(brut)) return undefined;
  const lue = forme(brut);
  const v = variantes.find((x) => forme(x) === lue);
  return v ? v.map((d) => ({ ...d })) : undefined;
}

/** Une ligne de billing_catalogue (forme minimale lue ou écrite). */
export interface LigneGrilleK {
  genre: string;
  code: string;
  details?: Record<string, unknown> | null;
  [k: string]: unknown;
}

/**
 * Lignes de 2026-12-k à partir des lignes de la grille ACTIVE : copie à l'identique (libellés, prix, statuts, paliers,
 * packs…), seule `details.dependances` de M12b passe à DEPENDANCES_M12B_K. C'est exactement ce que fait la migration
 * (testé) ; lève une Error si M12b manque ou ne porte pas la dépendance d'avant.
 */
export function lignesGrilleK<L extends LigneGrilleK>(actives: readonly L[]): L[] {
  let vu = 0;
  const lignes = actives.map((l) => {
    if (l.genre !== 'module_mission' || l.code !== 'M12b') return structuredClone(l);
    vu++;
    const deps = (l.details ?? {})['dependances'];
    if (!Array.isArray(deps) || forme(deps) !== forme(DEPENDANCES_M12B_AVANT)) {
      throw new Error('M12b : la grille active ne porte pas la dépendance d’avant (M09 obligatoire, M11 conseillée).');
    }
    return { ...structuredClone(l), details: { ...structuredClone(l.details ?? {}), dependances: DEPENDANCES_M12B_K.map((d) => ({ ...d })) } };
  });
  if (vu !== 1) throw new Error(`M12b : ${vu} ligne(s) dans la grille active (1 attendue).`);
  return lignes;
}
