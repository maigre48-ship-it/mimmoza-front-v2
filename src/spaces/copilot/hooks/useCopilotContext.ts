// src/spaces/copilot/hooks/useCopilotContext.ts
// PATCH V1.2 : injection du predictive_snapshot dans buildContext (LOT 6)
// PATCH V1.3 : injection du valuation_engine dans buildContext (LOT 7)
// PATCH V1.5 : budget travaux lu DIRECTEMENT depuis localStorage (snapshots
//              marchand + investisseur) au lieu du store Copilot éphémère.
//              → le Copilot a toujours le budget, quelle que soit la page,
//                sans dépendre du montage du simulateur ni d'un alias d'import.
// =============================================================================

import { useCallback, useMemo } from 'react';
import { useCopilotStore } from '../store/copilotStore';
import { userStorage } from '@/lib/storage/userScopedStorage';
import { lireSnapshotMarchandBrut } from '@/spaces/marchand/shared/marchandSnapshot.store';
import type {
  MimmozaContext,
  ParcelContextRef,
  PluContextRef,
  PredictiveSnapshotContext,
  StudyContextRef,
  ValuationEngineContext,
  Vertical,
} from '../types/copilot.types';

// ⚠️ Ordre important : les préfixes les plus spécifiques d'abord.
const VERTICAL_BY_PREFIX: Array<[string, Vertical]> = [
  ['/promoteur',        'promoteur'],
  ['/investisseur',     'investisseur'],
  ['/marchand-de-bien', 'marchand'],
  ['/marchand',         'marchand'],
  ['/apporteur',        'apporteur'],
  ['/banque',           'investisseur'],
  ['/rehabilitation',   'promoteur'],
  ['/analyse-rapide',   'investisseur'],   // ← analyse rapide (analysistype "investisseur")
  ['/particulier',      'particulier'],
];

function inferVerticalFromRoute(route: string): Vertical | undefined {
  for (const [prefix, vertical] of VERTICAL_BY_PREFIX) {
    if (route.startsWith(prefix)) return vertical;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  Journalisation de mise au point (opt-in explicite)                 */
/* ------------------------------------------------------------------ */
// Ces traces étaient conditionnées à `import.meta.env.DEV`, donc actives en
// permanence en développement. Or buildContext est appelé à chaque envoi ET
// (jusqu'au correctif de CopilotChat) à chaque rendu : la console recevait des
// dizaines de blocs de douze lignes par message, rendant illisible tout le
// reste. On passe en opt-in : dans la console, `localStorage.setItem(
// 'mimmoza.copilot.debug', '1')` puis rechargement.
const CONTEXT_DEBUG = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem('mimmoza.copilot.debug') === '1';
  } catch {
    return false;
  }
})();

/* ------------------------------------------------------------------ */
/*  Budget travaux : lecture directe localStorage (zéro dépendance)    */
/* ------------------------------------------------------------------ */

/**
 * Lit un snapshot JSON appartenant à l'UTILISATEUR COURANT.
 *
 * ⚠️ FUITE ENTRE COMPTES CORRIGÉE ICI. La version précédente balayait tout le
 * localStorage à la recherche d'une clé se terminant par le suffixe demandé
 * (`k.endsWith(suffix)`), sans jamais vérifier le préfixe `u:<userId>:` posé
 * par userScopedStorage. Sur un navigateur partagé — poste d'agence, poste
 * familial, session de démonstration — la première clé rencontrée pouvait
 * appartenir à un AUTRE compte, et son contenu partait alors dans le contexte
 * envoyé au copilote : budget travaux, prix d'achat, marges d'un tiers.
 *
 * `userStorage.getItem` applique le préfixe de l'utilisateur courant et ne
 * peut structurellement pas lire les clés d'un autre. Bénéfice annexe : la
 * lecture passe d'un parcours complet du localStorage (une fois par suffixe,
 * à chaque rendu pendant le streaming) à un accès direct.
 */
function readScopedJson(baseKey: string): unknown {
  try {
    const raw = userStorage.getItem(baseKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function asPositiveInt(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;
}

/**
 * Lit le budget travaux (totalWithBuffer) directement depuis le localStorage.
 * Priorité : snapshot marchand (executionByDeal[activeDealId]) ;
 * fallback : snapshot investisseur (projects[activeProjectId]).
 * Lecture par clés → aucune dépendance d'import de module.
 */
function readTravauxBudgetFromStorage(): number | null {
  // 1) Snapshot marchand
  try {
    // DEALS-BASE-2 : lu par le module du snapshot (même texte brut, même analyse), plus par la clé directe.
    const ms = lireSnapshotMarchandBrut() as
      | {
          activeDealId?: string | null;
          executionByDeal?: Record<
            string,
            { travaux?: { computed?: { totalWithBuffer?: number } } } | undefined
          >;
        }
      | null;

    const dealId = ms?.activeDealId ?? null;
    if (dealId && ms?.executionByDeal) {
      const v = ms.executionByDeal[dealId]?.travaux?.computed?.totalWithBuffer;
      const n = asPositiveInt(v);
      if (n !== null) return n;
    }
  } catch {
    /* ignore, on tente l'investisseur */
  }

  // 2) Snapshot investisseur (fallback)
  try {
    const snap = readScopedJson('mimmoza.investisseur.snapshot.v1') as
      | {
          activeProjectId?: string | null;
          projects?: Record<
            string,
            { execution?: { travaux?: { computed?: { totalWithBuffer?: number } } } } | undefined
          >;
        }
      | null;

    const pid = snap?.activeProjectId ?? null;
    if (pid && snap?.projects) {
      const v = snap.projects[pid]?.execution?.travaux?.computed?.totalWithBuffer;
      const n = asPositiveInt(v);
      if (n !== null) return n;
    }
  } catch {
    /* ignore */
  }

  return null;
}

interface ContextOverrides {
  vertical?: Vertical;
  parcel?: ParcelContextRef;
  study?: StudyContextRef;
  plu?: PluContextRef;
  // V1.2 — override optionnel du snapshot prédictif
  predictive_snapshot?: PredictiveSnapshotContext | null;
  // V1.3 — override optionnel du résultat valuation engine
  valuation_engine?: ValuationEngineContext | null;
}

/**
 * Construit le MimmozaContext au moment de l'envoi :
 *  - route lue depuis window.location
 *  - verticale : override > hints app > déduite de la route > 'generique'
 *  - parcelle / étude / plu : override > hints app
 *  - predictive_snapshot : override > hints app (injecté par AnalysePredictivePanel)
 *  - valuation_engine    : override > hints app (injecté par AnalysePage)
 *  - budget travaux (V1.5) : lu en direct depuis localStorage et fusionné dans
 *    predictive_snapshot.travaux_budget (champ déjà sérialisé par copilot-chat).
 */
export function useCopilotContext() {
  const contextHints    = useCopilotStore((s) => s.contextHints);
  const setContextHints = useCopilotStore((s) => s.setContextHints);

  const buildContext = useCallback((overrides?: ContextOverrides): MimmozaContext => {
    const route = typeof window !== 'undefined' ? window.location.pathname : '/';
    const vertical =
      overrides?.vertical ??
      contextHints.vertical ??
      inferVerticalFromRoute(route) ??
      'generique';

    // ── Budget travaux : lecture directe localStorage (indépendant du montage) ─
    // On n'injecte PAS le budget travaux sur la page Analyse de plan (réhab) :
    // il n'a pas de sens dans ce contexte et polluait les réponses du Copilot.
    const isRehabPlanPage = route.includes('/rehabilitation/analyse-plan');
    const renovationBudget = isRehabPlanPage ? null : readTravauxBudgetFromStorage();

    // ── predictive_snapshot : override > hints stockés dans le store ───────────
    const basePredictive: PredictiveSnapshotContext | null =
      overrides?.predictive_snapshot !== undefined
        ? overrides.predictive_snapshot
        : contextHints.predictive_snapshot ?? null;

    // Fusion du budget travaux dans le snapshot prédictif (champ travaux_budget).
    let predictive_snapshot: PredictiveSnapshotContext | null = basePredictive;
    if (renovationBudget != null) {
      predictive_snapshot = {
        ...(basePredictive ?? {}),
        travaux_budget: renovationBudget,
      };
    }

    // ── DEBUG LOT 6/7 — activé via localStorage 'mimmoza.copilot.debug' = '1'
    if (CONTEXT_DEBUG) {
      console.log('[COPILOT DEBUG] buildContext appelé');
      console.log('[COPILOT DEBUG] contextHints.predictive_snapshot:', contextHints.predictive_snapshot);
      console.log('[COPILOT DEBUG] sources_count:', contextHints.predictive_snapshot?.sources_count);
      console.log('[COPILOT DEBUG] dvf:', contextHints.predictive_snapshot?.dvf);
      console.log('[COPILOT DEBUG] market_scores:', contextHints.predictive_snapshot?.market_scores);
      console.log('[COPILOT DEBUG] contextHints.valuation_engine:', contextHints.valuation_engine);
      console.log('[COPILOT DEBUG] valuation estimatedValue:', contextHints.valuation_engine?.estimatedValue);
      console.log('[COPILOT DEBUG] valuation confidenceScore:', contextHints.valuation_engine?.confidenceScore);
      console.log('[COPILOT DEBUG] travaux budget (localStorage):', renovationBudget);
      console.log('[COPILOT DEBUG] travaux_budget injecté:', predictive_snapshot?.travaux_budget);
    }
    // ─────────────────────────────────────────────────────────────────────────

    const ctx: MimmozaContext = {
      vertical,
      route,
      parcel:   overrides?.parcel   ?? contextHints.parcel,
      study:    overrides?.study    ?? contextHints.study,
      plu:      overrides?.plu      ?? contextHints.plu,
      // V1.2 — snapshot prédictif (avec budget travaux fusionné en V1.5)
      predictive_snapshot,
      // V1.3 — valuation engine : override > hints stockés dans le store
      valuation_engine:
        overrides?.valuation_engine !== undefined
          ? overrides.valuation_engine
          : contextHints.valuation_engine ?? null,
    };

    if (CONTEXT_DEBUG) {
      console.log('[COPILOT DEBUG] ctx.predictive_snapshot présent:', !!ctx.predictive_snapshot);
      console.log('[COPILOT DEBUG] ctx.predictive_snapshot.travaux_budget:', ctx.predictive_snapshot?.travaux_budget);
      console.log('[COPILOT DEBUG] ctx.valuation_engine présent:', !!ctx.valuation_engine);
    }

    return ctx;
  }, [contextHints]);

  /**
   * Verticale seule, mémorisée.
   *
   * `CopilotChat` faisait `buildContext().vertical` DANS SON CORPS DE RENDU pour
   * lire ce seul champ. À chaque rendu — donc à chaque paquet de tokens pendant
   * le streaming — cela déclenchait : deux parcours complets du localStorage
   * (readScopedJson lit désormais en direct, mais l'appel restait par rendu), deux
   * JSON.parse de snapshots entiers, la construction de l'objet contexte, et
   * douze console.log. D'où les ~60 blocs identiques observés en console pour
   * une seule réponse.
   *
   * Cette valeur ne dépend que de la verticale annoncée par le store et de la
   * route : aucune lecture de localStorage, aucune allocation d'objet.
   *
   * ⚠️ La route est lue via window.location et n'est pas réactive : un
   * changement de route sans remontage ne la recalculera pas. C'est sans effet
   * ici (le passage d'un espace à l'autre remonte l'arbre), mais à savoir si ce
   * hook est réutilisé ailleurs — il faudrait alors passer par useLocation().
   */
  const vertical = useMemo<Vertical>(() => {
    const route = typeof window !== 'undefined' ? window.location.pathname : '/';
    return contextHints.vertical ?? inferVerticalFromRoute(route) ?? 'generique';
  }, [contextHints.vertical]);

  return { buildContext, vertical, contextHints, setContextHints };
}