// src/spaces/copilot/store/activeCopilotContext.store.ts
// PATCH V1.1 : ajout de ActiveDealRef et PageContextRef dans le snapshot
// PATCH V1.2 : ajout de pageSnapshot (snapshot libre par page)
// PATCH V1.3 : ajout de risk_study (etude de risques deja calculee — LOT 9)
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand';
// BRANCHEMENTS-CHAT-2 : DPGF de la maquette poussée par l'écran « BIM & coût des travaux ».
import type { TravauxDpgfChat } from '../../../lib/bim/dpgfContexteChat';

// ─── Nouveaux types V1.1 ──────────────────────────────────────────────────────

export interface ActiveDealRef {
  id: string;
  title?: string;
  address?: string;
  parcelId?: string | null;
  surface?: number | null;
  purchasePrice?: number | null;
  resalePrice?: number | null;
  worksBudget?: number | null;
  status?: string;
}

export interface PageContextRef {
  pathname: string;
  space?: string;   // 'marchand' | 'investisseur' | 'promoteur' | ...
  mode?: string;    // 'acquisition' | 'execution' | 'analyse'
  tab?: string;     // 'pipeline' | 'simulation' | 'travaux' | 'rentabilite' | ...
  /** BILAN-INDICES-5 : code commune INSEE du deal, SEULEMENT sur la page d'un deal (lib/codeInseeDeal.ts). */
  code_insee?: string;
  code_insee_origine?: 'deal';
}

// ─── Type snapshot ─────────────────────────────────────────────────────────────
export interface ActiveCopilotSnapshot {
  activeListingId?: string;
  listingUrl?: string;
  city?: string;
  zipCode?: string;
  price?: number;
  surface?: number;
  propertyType?: string;
  parcelId?: string;
  /**
   * Code INSEE de la commune du bien.
   *
   * Le type serveur `MimmozaContext.parcel` prévoyait déjà `code_insee`,
   * `lat` et `lng`, mais rien côté front ne les remplissait : chaque outil
   * géolocalisé devait re-résoudre l'INSEE depuis le nom de commune ou le code
   * postal, ce qui consomme un tour de boucle quand la résolution échoue et
   * peut désigner la mauvaise commune en cas d'homonymie.
   */
  codeInsee?: string;
  /** Latitude du bien, en degrés décimaux (WGS84). */
  latitude?: number;
  /** Longitude du bien, en degrés décimaux (WGS84). */
  longitude?: number;
  route?: string;
  vertical?:
    | 'investisseur'
    | 'marchand'
    | 'promoteur'
    | 'apporteur'
    | 'particulier'
    | 'generique';
  // ── Travaux (simulateur) ─────────────────────────────────
  renovation_cost_total?: number;
  renovation_cost_per_m2?: number;
  renovation_level?: string;
  renovation_gamme?: string;
  // ── V1.1 — Deal actif et contexte de page ───────────────
  activeDeal?: ActiveDealRef;
  pageContext?: PageContextRef;
  // ── V1.2 — Snapshot libre par page (ex : valorisation rehabilitation) ──
  // Transmis tel quel au LLM via le spread du contexte. Cle/valeur lisibles.
  pageSnapshot?: Record<string, string | number | null>;
  // ── V1.3 — Etude de risques deja calculee (LOT 9) ───────
  // Resultat brut risk-study (meta/scores/data/categories/insights) pousse par
  // la page Risques. Injecte dans le system prompt de copilot-chat → le Copilot
  // repond aux questions de risques SANS appeler d'outil et sans halluciner.
  risk_study?: Record<string, unknown>;
  // ── BRANCHEMENTS-CHAT-2 — DPGF de la maquette (EcranBimCout) → bilan programme du chat (si COPILOT_CHAINE_RENDUS=actif)
  travauxDpgf?: TravauxDpgfChat;
}

// ─── Interface store ───────────────────────────────────────────────────────────
export interface ActiveCopilotContextState extends ActiveCopilotSnapshot {
  setActiveCopilotContext: (partial: Partial<ActiveCopilotSnapshot>) => void;
  clearActiveCopilotContext: () => void;
  getActiveCopilotContext: () => ActiveCopilotSnapshot;
}

const INITIAL_STATE: ActiveCopilotSnapshot = {
  activeListingId:        undefined,
  listingUrl:             undefined,
  city:                   undefined,
  zipCode:                undefined,
  price:                  undefined,
  surface:                undefined,
  propertyType:           undefined,
  parcelId:               undefined,
  route:                  undefined,
  vertical:               undefined,
  renovation_cost_total:  undefined,
  renovation_cost_per_m2: undefined,
  renovation_level:       undefined,
  renovation_gamme:       undefined,
  // V1.1
  activeDeal:             undefined,
  pageContext:            undefined,
  // V1.2
  pageSnapshot:           undefined,
  // V1.3
  risk_study:             undefined,
  // BRANCHEMENTS-CHAT-2
  travauxDpgf:            undefined,
};

export const useActiveCopilotContext = create<ActiveCopilotContextState>(
  (set, get) => ({
    ...INITIAL_STATE,

    setActiveCopilotContext(partial) {
      set((prev) => ({ ...prev, ...partial }));
    },

    clearActiveCopilotContext() {
      set(INITIAL_STATE);
    },

    getActiveCopilotContext(): ActiveCopilotSnapshot {
      const {
        setActiveCopilotContext,
        clearActiveCopilotContext,
        getActiveCopilotContext,
        ...rest
      } = get();
      return rest;
    },
  }),
);

// ─── Singletons fonctionnels (utilisables hors composant React) ───────────────
export function setActiveCopilotContext(partial: Partial<ActiveCopilotSnapshot>): void {
  useActiveCopilotContext.getState().setActiveCopilotContext(partial);
}

export function clearActiveCopilotContext(): void {
  useActiveCopilotContext.getState().clearActiveCopilotContext();
}

export function getActiveCopilotContext(): ActiveCopilotSnapshot {
  return useActiveCopilotContext.getState().getActiveCopilotContext();
}

export function hasActiveListing(): boolean {
  const ctx = getActiveCopilotContext();
  return !!(
    ctx.activeListingId ||
    ctx.listingUrl ||
    (ctx.city && ctx.price && ctx.surface)
  );
}

/** V1.1 — Retourne true si un deal est actif dans le contexte courant */
export function hasActiveDeal(): boolean {
  const ctx = getActiveCopilotContext();
  return !!(ctx.activeDeal?.id);
}