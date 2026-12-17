// ─────────────────────────────────────────────────────────────────────────────
// Mimmoza — Page "Analyse rapide" v8
// Branché sur valuation-engine v1.1 (Edge Function).
// Nouveautés v8 :
//  - Suppression des 3 profils (Investisseur/Réhabilitateur/Promoteur) : l'analyse
//    rapide est désormais générique. Sélecteur, champs spécifiques (travaux/revente/
//    terrain) et blocs Réhabilitation/Promoteur retirés. Loyer attendu conservé en
//    option (alimente le rendement). Le moteur tourne en profil unique générique.
//  - Explainability Engine intégré (Phases 4+5) : bloc "Pourquoi ce score ?",
//    "Facteurs de valorisation" et "Décision Mimmoza" sous les résultats.
//  - Scores existants EXPLIQUÉS (providedScore), jamais recalculés. Déterministe, aucune IA.
// Héritage v6 :
//  - Jamais 0 € : affichage du repli marché (valuationBasis) + fiabilité honnête.
//  - Bloc Emplacement (Transports / Commerces / Écoles / Marché).
//  - Bloc Réhabilitation (valeur après travaux, marges, TRI).
//  - Bloc Promoteur (SDP, constructibilité, charge foncière).
//  - Sources réelles PLU / Sitadel / Cadastre (plus de flags hardcodés).
// Principe conservé : zéro fictif. Chaque bloc masqué si données absentes.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  useValuationEngine,
  type ComparableSale,
  type EngineInput,
  type MarketPosition,
  type MimmozaEngineResult,
  type PropertyType,
} from "./useValuationEngine";
// Page située dans src/spaces/shared/pages/quick-analysis/ → on remonte 4 niveaux.
// (remplace par l'alias "@/services/explainability" si tu en configures un)
import {
  buildMimmozaDecision,
  buildOpportunityExplanation,
  buildValuationExplanation,
  selectNegative,
  selectPositive,
} from "../../../../services/explainability";
import {
  aUneSession,
  confirmerAnalyseRapide,
  effacerAnalyseEnAttente,
  lienInscriptionAvecReprise,
  lireAnalyseEnAttente,
  memoriserAnalyseEnAttente,
  rembourserAnalyseRapide,
  reserverAnalyseRapide,
  type ReservationAnalyse,
} from "../../../../lib/billing/analyseRapideQuota";
import {
  REMBOURSEMENT_SERVEUR_ACTIF,
  type ClotureServeur,
} from "../../../../lib/billing/analyseRapideServeur";
import { ANALYSES_RAPIDES_GRATUITES_MOIS } from "../../../../lib/billing/grille";
import { dateLaPlusRecente, mentionSources } from "../../../../lib/sources/sourcesPubliques";
import { userStorage } from "@/lib/storage/userScopedStorage";
import { useCopilotStore } from "../../../copilot/store/copilotStore";
import type { ValuationEngineContext } from "../../../copilot/types/copilot.types";
import {
  setActiveCopilotContext,
  clearActiveCopilotContext,
} from "../../../copilot/store/activeCopilotContext.store";
import { exportQuickAnalysisToPdf } from "./exportQuickAnalysisPdf";
import {
  upsertDeal,
  setActiveDeal,
  patchRentabiliteForDeal,
  readMarchandSnapshot,
  type MarchandDeal,
} from "../../../marchand/shared/marchandSnapshot.store";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers d'affichage
// ─────────────────────────────────────────────────────────────────────────────

function fmt(n: number | null | undefined, suffix = "€"): string | null {
  if (n == null || !isFinite(n)) return null;
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + "\u202f" + suffix;
}
function fmtSafe(n: number | null | undefined, suffix = "€"): string {
  return fmt(n, suffix) ?? "—";
}
function fmtPct(n: number | null | undefined): string | null {
  if (n == null || !isFinite(n)) return null;
  return n.toFixed(1) + "\u202f%";
}

function getOpportunityStyle(score: number): { label: string; color: string; bg: string } {
  if (score >= 86) return { label: "Excellente opportunité", color: "#166534", bg: "#dcfce7" };
  if (score >= 71) return { label: "Bonne opportunité",      color: "#1e40af", bg: "#dbeafe" };
  if (score >= 51) return { label: "Opportunité correcte",   color: "#854d0e", bg: "#fef9c3" };
  if (score >= 31) return { label: "Opportunité faible",     color: "#9a3412", bg: "#ffedd5" };
  return               { label: "Mauvaise opportunité",      color: "#991b1b", bg: "#fee2e2" };
}
function getMarketPositionLabel(pos: MarketPosition, deltaPct?: number): { text: string; color: string } {
  const d = deltaPct != null ? ` (${deltaPct > 0 ? "+" : ""}${deltaPct.toFixed(1)} %)` : "";
  if (pos === "underpriced") return { text: `Décote détectée${d}`,            color: "#166534" };
  if (pos === "overpriced")  return { text: `Prix supérieur au marché${d}`,   color: "#991b1b" };
  return                            { text: `Prix cohérent avec le marché${d}`, color: "#166534" };
}
function getSecurityColor(score: number): string {
  if (score >= 75) return "#22c55e";
  if (score >= 50) return "#f59e0b";
  return "#ef4444";
}
function getConfidenceLabel(score: number): string {
  if (score >= 80) return "Très forte fiabilité";
  if (score >= 65) return "Forte fiabilité";
  if (score >= 45) return "Fiabilité moyenne";
  return "Fiabilité faible";
}
function scoreColor(v: number): string {
  if (v >= 75) return "#166534";
  if (v >= 50) return "#854d0e";
  return "#991b1b";
}

function splitComparables(comps: ComparableSale[]): { primary: ComparableSale[]; extended: ComparableSale[] } {
  const primary  = comps.filter((c) => c.weight >= 0.3 && !c.outOfMarket);
  const extended = comps.filter((c) => c.weight < 0.3 || c.outOfMarket);
  return { primary, extended };
}
function comparableQuality(c: ComparableSale): { label: string; color: string } {
  if (c.outOfMarket) return { label: "Hors marché", color: "#991b1b" };
  if (c.weight >= 0.6) return { label: "Très pertinent", color: "#166534" };
  if (c.weight >= 0.3) return { label: "Pertinent",      color: "#854d0e" };
  return                    { label: "Élargi",          color: "#6b7280" };
}

function buildPriceExplanation(
  stats: { medianPriceM2: number; meanPriceM2: number; weightedPriceM2: number; sampleSize: number } | null,
  primaryCount: number
): string | null {
  if (!stats || stats.weightedPriceM2 <= 0) return null;
  const w = stats.weightedPriceM2;
  const med = stats.medianPriceM2;
  if (primaryCount >= 3) {
    if (w > med) return `Les ventes les plus proches et récentes présentent un prix/m² supérieur à la médiane globale (${fmtSafe(med, "€/m²")}). Le moteur privilégie ces transactions — le prix retenu (${fmtSafe(w, "€/m²")}) est légèrement supérieur.`;
    if (w < med) return `Les ventes les plus proches et récentes présentent un prix/m² inférieur à la médiane globale (${fmtSafe(med, "€/m²")}). Le moteur privilégie ces transactions — le prix retenu (${fmtSafe(w, "€/m²")}) est légèrement inférieur.`;
    return `Le prix pondéré (${fmtSafe(w, "€/m²")}) est très proche de la médiane — échantillon homogène.`;
  }
  return `Échantillon limité (${stats.sampleSize} comparable${stats.sampleSize > 1 ? "s" : ""}). Le prix retenu (${fmtSafe(w, "€/m²")}) est une approximation — fiabilité réduite.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Composants UI atomiques
// ─────────────────────────────────────────────────────────────────────────────

const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; className?: string }> = ({ children, style, className }) => (
  <div className={className} style={{ background: "#fff", borderRadius: 16,
    border: "1px solid #e5e7eb", boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
    padding: "18px 22px", ...style }}>{children}</div>
);
const ST: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.09em",
    textTransform: "uppercase", color: "#9ca3af", marginBottom: 10, marginTop: 0 }}>{children}</p>
);
const Lbl: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 4 }}>{children}</label>
);
const Inp: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = (props) => (
  <input {...props}
    style={{ width: "100%", boxSizing: "border-box", border: "1px solid #d1d5db",
      borderRadius: 8, padding: "7px 11px", fontSize: 13, color: "#111827",
      outline: "none", background: "#fff", transition: "border-color .12s", ...props.style }}
    onFocus={(e) => { e.currentTarget.style.borderColor = "#6366f1"; }}
    onBlur={(e)  => { e.currentTarget.style.borderColor = "#d1d5db"; }} />
);
const Bar: React.FC<{ value: number; color: string; h?: number }> = ({ value, color, h = 5 }) => (
  <div style={{ height: h, background: "#f3f4f6", borderRadius: h, overflow: "hidden" }}>
    <div style={{ height: "100%", width: `${Math.max(0, Math.min(100, value))}%`,
      background: color, borderRadius: h, transition: "width .6s ease" }} />
  </div>
);
const Ring: React.FC<{ score: number; color: string; size?: number }> = ({ score, color, size = 80 }) => {
  const r = 30; const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 80 80">
      <circle cx={40} cy={40} r={r} fill="none" stroke="#f3f4f6" strokeWidth={6} />
      <circle cx={40} cy={40} r={r} fill="none" stroke={color} strokeWidth={6}
        strokeDasharray={c} strokeDashoffset={c - (score / 100) * c}
        strokeLinecap="round" transform="rotate(-90 40 40)"
        style={{ transition: "stroke-dashoffset .7s ease" }} />
      <text x={40} y={36} textAnchor="middle" fontSize={16} fontWeight={800} fill={color}>{score}</text>
      <text x={40} y={50} textAnchor="middle" fontSize={9} fill="#9ca3af">/100</text>
    </svg>
  );
};
const KV: React.FC<{ label: string; value: string | null; c?: string }> = ({ label, value, c }) => {
  if (!value) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
      padding: "8px 0", borderBottom: "1px solid #f3f4f6" }}>
      <span style={{ fontSize: 12, color: "#6b7280" }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 700, color: c ?? "#111827" }}>{value}</span>
    </div>
  );
};
const StepDot: React.FC<{ status: string }> = ({ status }) => (
  <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0,
    background: status === "ok" ? "#22c55e" : status === "loading" ? "#6366f1"
      : status === "error" ? "#ef4444" : "#d1d5db",
    animation: status === "loading" ? "pulse 1.2s infinite" : "none", display: "inline-block" }} />
);
const SourceRow: React.FC<{ label: string; ok: boolean | "loading" }> = ({ label, ok }) => (
  <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #f9fafb" }}>
    <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#374151" }}>
      <StepDot status={ok === true ? "ok" : ok === "loading" ? "loading" : "idle"} />{label}
    </span>
    <span style={{ fontSize: 11, fontWeight: 600,
      color: ok === true ? "#166534" : ok === "loading" ? "#4338ca" : "#9ca3af" }}>
      {ok === true ? "Disponible" : ok === "loading" ? "Chargement" : "Non disponible"}
    </span>
  </div>
);

// Mini-cellule de score (Emplacement, Promoteur…)
const ScoreCell: React.FC<{ label: string; value: number | null | undefined }> = ({ label, value }) => {
  if (value == null || !isFinite(value)) return null;
  const v = Math.round(value);
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 12, color: "#374151", fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: 12, fontWeight: 800, color: scoreColor(v) }}>{v}</span>
      </div>
      <Bar value={v} color={scoreColor(v)} />
    </div>
  );
};

// ── Explainability Engine — affichage (Phases 4+5) ──────────────────────────
const FactorCol: React.FC<{ title: string; items: { id: string; label: string; description?: string }[]; tone: "pos" | "neg" }> = ({ title, items, tone }) => {
  if (!items.length) return null;
  const dot = tone === "pos" ? "#22c55e" : "#ef4444";
  return (
    <div>
      <p style={{ margin: "0 0 6px", fontSize: 10, fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.07em" }}>{title}</p>
      {items.map((f) => (
        <div key={f.id} style={{ display: "flex", gap: 7, alignItems: "flex-start", marginBottom: 5 }}>
          <span style={{ marginTop: 6, width: 6, height: 6, borderRadius: "50%", background: dot, flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: "#374151", lineHeight: 1.45 }}>
            {f.label}{f.description ? <span style={{ color: "#9ca3af" }}> — {f.description}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
};

function decisionStyle(v: string): React.CSSProperties {
  switch (v) {
    case "ACHAT_DECONSEILLE":       return { background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5" };
    case "NEGOCIATION_RECOMMANDEE": return { background: "#fef9c3", color: "#854d0e", border: "1px solid #fde68a" };
    case "PRIX_COHERENT":           return { background: "#dcfce7", color: "#166534", border: "1px solid #86efac" };
    default:                        return { background: "#f3f4f6", color: "#374151", border: "1px solid #e5e7eb" };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tableau comparables
// ─────────────────────────────────────────────────────────────────────────────

const ComparableTable: React.FC<{ comps: ComparableSale[]; title: string; hasDistance: boolean }> = ({ comps, title, hasDistance }) => {
  if (comps.length === 0) return null;
  return (
    <div style={{ marginBottom: 14 }}>
      <p style={{ margin: "0 0 8px", fontSize: 12, fontWeight: 700, color: "#374151" }}>
        {title}{" "}
        <span style={{ fontWeight: 400, color: "#9ca3af" }}>— {comps.length} résultat{comps.length > 1 ? "s" : ""}</span>
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              {["Date", "Surface", "Prix", "€/m²", "Pertinence", ...(hasDistance ? ["Distance"] : [])].map((h) => (
                <th key={h} style={{ textAlign: "left", padding: "5px 7px", fontSize: 10, fontWeight: 700,
                  color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.06em",
                  borderBottom: "2px solid #f3f4f6" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {comps.map((c, i) => {
              const q = comparableQuality(c);
              const qBg = q.color === "#166534" ? "#dcfce7"
                : q.color === "#854d0e" ? "#fef9c3"
                : q.color === "#991b1b" ? "#fee2e2" : "#f3f4f6";
              return (
                <tr key={i} style={{ borderBottom: "1px solid #f9fafb",
                  background: c.outOfMarket ? "#fff5f5" : (i % 2 === 0 ? "#fff" : "#fafafa"),
                  opacity: c.outOfMarket ? 0.7 : 1 }}>
                  <td style={{ padding: "7px 7px", color: "#6b7280" }}>
                    {new Date(c.saleDate).toLocaleDateString("fr-FR", { month: "short", year: "numeric" })}
                  </td>
                  <td style={{ padding: "7px 7px" }}>{c.surface} m²</td>
                  <td style={{ padding: "7px 7px", fontWeight: 700, color: "#111827" }}>{fmtSafe(c.price)}</td>
                  <td style={{ padding: "7px 7px", fontWeight: 700,
                    color: c.outOfMarket ? "#991b1b" : "#6366f1",
                    textDecoration: c.outOfMarket ? "line-through" : "none" }}>{fmtSafe(c.priceM2, "€/m²")}</td>
                  <td style={{ padding: "7px 7px" }}>
                    <span style={{ fontSize: 10, background: qBg,
                      color: q.color, borderRadius: 4, padding: "1px 6px", fontWeight: 600 }}>{q.label}</span>
                  </td>
                  {hasDistance && (<td style={{ padding: "7px 7px", color: "#9ca3af" }}>{c.distanceMeters} m</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Formulaire — état local
// ─────────────────────────────────────────────────────────────────────────────

interface FormState {
  address: string; city: string; postalCode: string;
  surface: string; landSurface: string; hasPool: boolean; askingPrice: string;
  propertyType: PropertyType;
  expectedRent: string;
}
const defaultForm: FormState = {
  address: "", city: "", postalCode: "", surface: "", landSurface: "", hasPool: false, askingPrice: "",
  propertyType: "appartement",
  expectedRent: "",
};

/** Entrée du moteur à partir du formulaire (bloc extrait tel quel de handleRun — ANALYSE-RAPIDE-SERVEUR-1). */
function construireEntree(form: FormState): EngineInput {
  return {
    address:      form.address,
    city:         form.city,
    postalCode:   form.postalCode,
    surface:      +form.surface,
    askingPrice:  form.askingPrice ? +form.askingPrice : undefined,
    propertyType: form.propertyType,
    analysisType: "investisseur", // profil unique — analyse rapide générique
    medianRentM2: form.expectedRent && form.surface ? +form.expectedRent / +form.surface : undefined,
    landSurface:  form.landSurface ? +form.landSurface : undefined,
    hasPool:      form.hasPool,
    worksAmount:  undefined,
    resaleTarget: undefined,
  };
}

// Decoupe une saisie libre ("15 Rue de la Republique, 69002 Lyon") en
// address / postalCode / city. Tout champ non detecte reste vide.
function parsePrefillAddress(raw: string): Partial<FormState> {
  const txt = raw.trim();
  if (!txt) return {};

  // Code postal francais : 5 chiffres.
  const cpMatch = txt.match(/\b(\d{5})\b/);
  if (!cpMatch) {
    // Pas de CP detecte -> tout dans l'adresse.
    return { address: txt };
  }

  const cp = cpMatch[1];
  const before = txt.slice(0, cpMatch.index).replace(/[,\s]+$/, "").trim();
  const after = txt.slice((cpMatch.index ?? 0) + cp.length).replace(/^[,\s]+/, "").trim();

  return {
    address: before,
    postalCode: cp,
    city: after, // ce qui suit le CP = ville (vide si absent)
  };
}
const PROPERTY_TYPES: { id: PropertyType; label: string }[] = [
  { id: "appartement", label: "Appartement" }, { id: "maison", label: "Maison" },
  { id: "immeuble", label: "Immeuble" }, { id: "terrain", label: "Terrain" },
  { id: "local_commercial", label: "Local commercial" }, { id: "autre", label: "Autre" },
];

// ─────────────────────────────────────────────────────────────────────────────
// Page principale
// ─────────────────────────────────────────────────────────────────────────────

const SNAPSHOT_KEY = "mimmoza.quickAnalysis.snapshot.v6";

const QuickAnalysisPage: React.FC = () => {
  const navigate = useNavigate();
  const routerLocation = useLocation();

  // Prefill :
  //  - ConnexionPage (analyse express) : state.prefill = FormState partiel, champs déjà découpés
  //  - Page d'accueil (legacy)         : state.prefillAddress = saisie libre à parser
  const navState = routerLocation.state as
    | { prefill?: Partial<FormState>; prefillAddress?: string }
    | null;

  const [form, setForm] = useState<FormState>(() => {
    if (navState?.prefill) return { ...defaultForm, ...navState.prefill };
    if (navState?.prefillAddress) {
      return { ...defaultForm, ...parsePrefillAddress(navState.prefillAddress) };
    }
    return defaultForm;
  });

  const { state, run, reset, hydrate } = useValuationEngine();
  const [tokenError, setTokenError] = useState<string | null>(null);
  // Visiteur non connecté : écran « Créez votre compte gratuit » au lieu d'une erreur.
  const [compteRequis, setCompteRequis] = useState(false);
  const [infoQuota, setInfoQuota] = useState<string | null>(null);
  const setContextHints = useCopilotStore((s) => s.setContextHints);

  const setF = useCallback(<K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((p) => ({ ...p, [k]: v }));
  }, []);

  const { result, loading, error, location, steps, context } = state;

  // ── restauration au montage : si une analyse a été faite puis quittée,
  //    on ré-affiche result + form sans relancer le moteur (aucun jeton débité).
  //    skippé si un prefill de navigation est présent (nouvelle analyse ciblée).
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;

    if (navState?.prefill || navState?.prefillAddress) return; // priorité au prefill
    if (result) return; // déjà un résultat en mémoire

    try {
      const raw = userStorage.getItem(SNAPSHOT_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        form?: Partial<FormState>;
        result?: MimmozaEngineResult;
      };
      if (saved.form) setForm((prev) => ({ ...prev, ...saved.form }));
      if (saved.result && saved.result.estimatedValue > 0) {
        hydrate(saved.result);
      }
    } catch {
      /* snapshot illisible : on ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Sync du résultat dans les DEUX stores Copilot ──────────────────────────
  // activeCopilotContext (city/price/surface) est ce que hasActiveListing() teste.
  // Sans lui, le Copilot réclame "URL, ou prix + surface + ville".
  useEffect(() => {
    if (!result || result.estimatedValue <= 0) {
      setContextHints({ valuation_engine: null });
      clearActiveCopilotContext();
      return;
    }

    const ve: ValuationEngineContext = {
      estimatedValue:    result.estimatedValue,
      minEstimatedValue: result.minEstimatedValue,
      maxEstimatedValue: result.maxEstimatedValue,
      marketPriceM2:     result.marketPriceM2,
      valuationBasis:    result.valuationBasis,
      confidenceScore:   result.confidenceScore,
      opportunityScore:  result.opportunityScore,
      marketPosition:    result.marketPosition,
      securityScore:     result.securityScore,
      locationScore:     result.locationScore,
      locationBreakdown: result.locationBreakdown,
      estimatedRent:     result.estimatedRent ?? undefined,
      grossYield:        result.grossYield ?? undefined,
      netYield:          result.netYield ?? undefined,
      strengths:         result.strengths,
      weaknesses:        result.weaknesses,
      warnings:          result.warnings,
      recommendation:    result.recommendation,
      meta: {
        engineVersion:   result.meta.engineVersion,
        comparablesUsed: result.meta.comparablesUsed,
      },
    };
    setContextHints({ valuation_engine: ve });

    const askingPrice = form.askingPrice ? +form.askingPrice : undefined;
    setActiveCopilotContext({
      route:        "/analyse-rapide",
      vertical:     "investisseur",
      city:         form.city || undefined,
      zipCode:      form.postalCode || undefined,
      price:        askingPrice,
      surface:      form.surface ? +form.surface : undefined,
      propertyType: form.propertyType,
      pageSnapshot: {
        adresse:            form.address || null,
        ville:              form.city || null,
        code_postal:        form.postalCode || null,
        surface_m2:         form.surface ? +form.surface : null,
        prix_demande:       askingPrice ?? null,
        estime_mimmoza:     result.estimatedValue,
        fourchette_basse:   result.minEstimatedValue ?? null,
        fourchette_haute:   result.maxEstimatedValue ?? null,
        marche_local_m2:    result.marketPriceM2 ?? null,
        position_marche:    result.marketPosition ?? null,
        score_opportunite:  result.opportunityScore ?? null,
        score_securite:     result.securityScore ?? null,
        score_confiance:    result.confidenceScore ?? null,
        score_localisation: result.locationScore ?? null,
        comparables_dvf:    result.comparables.length,
      },
    });
  }, [
    result,
    form.address, form.city, form.postalCode, form.surface, form.askingPrice, form.propertyType,
    setContextHints,
  ]);

  const handleRun = useCallback(async (formAnalyse: FormState = form) => {
    const form = formAnalyse;
    if (!form.surface || isNaN(+form.surface) || +form.surface <= 0) return;

    // Audit du 21/10/2026 — produit d'appel gratuit :
    //  · visiteur non connecté → écran d'inscription (la saisie est conservée) ;
    //  · connecté → quota gratuit (3/mois) d'abord, puis 10 jetons (montant
    //    fixé côté serveur) ; remboursement si le moteur échoue.
    setTokenError(null);
    setInfoQuota(null);
    if (!(await aUneSession())) {
      memoriserAnalyseEnAttente(form);
      setCompteRequis(true);
      return;
    }

    // ANALYSE-RAPIDE-SERVEUR-1 (interrupteur VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR) : réservation après le
    // géocodage, ticket confié à valuation-engine qui clôt ou rembourse lui-même ; le navigateur n'appelle plus
    // ni refund_quick_analysis ni confirm_quick_analysis.
    if (REMBOURSEMENT_SERVEUR_ACTIF) {
      let reservationServeur: ReservationAnalyse | null = null;
      let cloture: ClotureServeur | null = null;
      const reussiServeur = await run(construireEntree(form), {
        avantMoteur: async () => {
          const r = await reserverAnalyseRapide(`Analyse rapide${form.address ? ` : ${form.address}` : ""}`);
          reservationServeur = r;
          if (!r.ok) return { continuer: false, ticket: null };
          if (r.source === "gratuit" && r.gratuitesRestantes != null) {
            setInfoQuota(
              `Analyse offerte — il vous reste ${r.gratuitesRestantes} analyse(s) gratuite(s) ce mois-ci.`,
            );
          }
          return { continuer: true, ticket: r.ticket };
        },
        surCloture: (c) => { cloture = c; },
      });
      const resa = reservationServeur as ReservationAnalyse | null;
      if (resa && !resa.ok) {
        if (resa.reason === "NOT_AUTHENTICATED") {
          memoriserAnalyseEnAttente(form);
          setCompteRequis(true);
          return;
        }
        setTokenError(resa.message);
        return;
      }
      const c = cloture as ClotureServeur | null;
      if (!reussiServeur && resa?.ok && c?.rembourse) {
        setInfoQuota(
          resa.source === "gratuit"
            ? "L'analyse a échoué : elle ne vous a pas été décomptée."
            : "L'analyse a échoué : vos jetons ont été recrédités.",
        );
      }
      return;
    }

    const reservation = await reserverAnalyseRapide(
      `Analyse rapide${form.address ? ` : ${form.address}` : ""}`,
    );
    if (!reservation.ok) {
      if (reservation.reason === "NOT_AUTHENTICATED") {
        memoriserAnalyseEnAttente(form);
        setCompteRequis(true);
        return;
      }
      setTokenError(reservation.message);
      return;
    }
    if (reservation.source === "gratuit" && reservation.gratuitesRestantes != null) {
      setInfoQuota(
        `Analyse offerte — il vous reste ${reservation.gratuitesRestantes} analyse(s) gratuite(s) ce mois-ci.`,
      );
    }

    const input: EngineInput = construireEntree(form);
    const reussi = await run(input);
    if (reussi) {
      void confirmerAnalyseRapide(reservation);
    } else {
      const rembourse = await rembourserAnalyseRapide(reservation);
      if (rembourse) {
        setInfoQuota(
          reservation.source === "gratuit"
            ? "L'analyse a échoué : elle ne vous a pas été décomptée."
            : "L'analyse a échoué : vos jetons ont été recrédités.",
        );
      }
    }
  }, [form, run]);

  // ── Reprise après inscription : /analyse-rapide?reprise=1 ──────────────────
  // La saisie mémorisée avant l'inscription est restaurée et l'analyse relancée.
  const repriseFaiteRef = useRef(false);
  useEffect(() => {
    if (repriseFaiteRef.current) return;
    const params = new URLSearchParams(routerLocation.search);
    if (params.get("reprise") !== "1") return;
    repriseFaiteRef.current = true;
    const enAttente = lireAnalyseEnAttente<Partial<FormState>>();
    if (!enAttente) return;
    void (async () => {
      if (!(await aUneSession())) return; // pas encore connecté : on garde la saisie
      effacerAnalyseEnAttente();
      const restaure = { ...defaultForm, ...enAttente };
      setForm(restaure);
      setCompteRequis(false);
      await handleRun(restaure);
    })();
  }, [routerLocation.search, handleRun]);

  const handleReset = useCallback(() => {
    setForm(defaultForm);
    reset();
    try { userStorage.removeItem(SNAPSHOT_KEY); } catch { /* noop */ }
  }, [reset]);

  const handleDeepAnalysis = useCallback(() => {
    // Snapshot legacy conservé (rétro-compat).
    if (result) {
      try {
        userStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ form, result }));
      } catch {
        /* noop */
      }
    }

    // Sans résultat exploitable : navigation simple.
    if (!result || result.estimatedValue <= 0) {
      navigate("/marchand-de-bien/analyse");
      return;
    }

    const label =
      form.address?.trim() ||
      [form.city, form.postalCode].filter(Boolean).join(" ") ||
      "Analyse rapide";

    const confirmed = window.confirm(
      `Créer un projet à partir de cette analyse et l'ouvrir dans Rentabilité ?\n\n${label}`,
    );
    if (!confirmed) {
      navigate("/marchand-de-bien/analyse");
      return;
    }

    // Clé canonique anti-doublon (réutilise le même projet si on reclique).
    const canonicalKey = [
      form.address?.trim().toLowerCase() || "",
      form.postalCode?.trim() || "",
      form.surface?.trim() || "",
      form.askingPrice?.trim() || "",
    ].join("|");
    const tag = `[quickanalysis:${canonicalKey}]`;

    const askingPrice = form.askingPrice ? +form.askingPrice : undefined;
    const surfaceM2 = form.surface ? +form.surface : undefined;
    const prixReventeCible =
      result.estimatedValue > 0 ? Math.round(result.estimatedValue) : undefined;
    const loyerMensuel =
      (form.expectedRent ? +form.expectedRent : undefined) ??
      (result.estimatedRent ?? undefined);

    const nowIso = new Date().toISOString();

    const existing = readMarchandSnapshot().deals.find((d) =>
      d.note?.includes(tag),
    );
    const dealId =
      existing?.id ??
      `D-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const deal: MarchandDeal = {
      id: dealId,
      title: label,
      address: form.address?.trim() || undefined,
      zipCode: form.postalCode?.trim() || undefined,
      city: form.city?.trim() || undefined,
      country: "FR",
      prixAchat: askingPrice,
      surfaceM2,
      prixReventeCible,
      note: existing?.note ?? `Source : Analyse rapide\n${tag}`,
      status: "Nouveau",
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    upsertDeal(deal);
    setActiveDeal(dealId);

    // Pré-remplissage des inputs Rentabilité (lus par loadKeyInputsFromSnapshot).
    patchRentabiliteForDeal(dealId, {
      inputs: {
        prixAchat: askingPrice,
        surfaceM2,
        prixReventeEstime: prixReventeCible,
        prixReventeCible,
        ...(loyerMensuel ? { loyerMensuel, loyerEstime: loyerMensuel } : {}),
      },
    });

    navigate("/marchand-de-bien/analyse");
  }, [navigate, form, result]);

  // ── Dérivés ───────────────────────────────────────────────────────────────
  const oppStyle   = result ? getOpportunityStyle(result.opportunityScore) : null;
  const mpLabel    = result ? getMarketPositionLabel(result.marketPosition) : null;
  const secColor   = result ? getSecurityColor(result.securityScore) : "#9ca3af";
  const stats      = result?.meta.marketStats ?? null;
  const allComps   = result?.comparables ?? [];
  const { primary, extended } = splitComparables(allComps);
  const hasDistance = allComps.some((c) => c.distanceMeters > 0);
  const priceExpl  = result ? buildPriceExplanation(stats, primary.length) : null;
  const isReferenceBasis = result?.valuationBasis === "market_reference";
  const isInsufficient   = result?.valuationBasis === "insufficient";

  // ── Explainability Engine (Phases 2/3/5) ───────────────────────────────────
  // SEUL point de couplage : on mappe `result`/`context`/`form` vers les
  // contrats du moteur. opportunityScore / confidenceScore passés en
  // `providedScore` => EXPLIQUÉS, jamais recalculés. Dégradation silencieuse
  // si une donnée manque (aucun crash, juste moins de facteurs).
  const explain = React.useMemo(() => {
    if (!result || result.estimatedValue <= 0) return null;

    const askingPrice = form.askingPrice ? +form.askingPrice : undefined;
    const sample = result.meta.marketStats?.sampleSize ?? result.comparables.length;
    const marketDepth: "low" | "medium" | "high" = sample >= 8 ? "high" : sample <= 3 ? "low" : "medium";
    const riskSeverity: "low" | "medium" | "high" =
      result.securityScore >= 75 ? "low" : result.securityScore >= 50 ? "medium" : "high";
    const discountPct = askingPrice != null
      ? ((result.estimatedValue - askingPrice) / result.estimatedValue) * 100
      : undefined;
    const worksCost = result.rehab?.budgetTravaux ?? undefined;
    const worksHeavy = worksCost != null && worksCost > 0 ? worksCost >= result.estimatedValue * 0.15 : false;
    const yieldPct = result.netYield ?? result.grossYield ?? undefined;

    const valuation = buildValuationExplanation({
      valuation: {
        estimatedValue: result.estimatedValue,
        askingPrice,
        confidence: result.confidenceScore / 100,
        providedScore: result.confidenceScore,
      },
      dvf: {
        comparablesCount: result.comparables.length,
        recentCount: result.comparables.filter((c) => c.ageYears < 1).length,
        medianPricePerSqm: result.meta.marketStats?.medianPriceM2,
        marketDepth,
      },
      mobility: { score: result.locationBreakdown.transport },
      risk: { severity: riskSeverity },
      market: { dynamism: result.locationBreakdown.marche_local, liquidity: marketDepth },
    });

    const opportunity = buildOpportunityExplanation({
      opportunity: { discountPct, yieldPct, worksHeavy, worksCost, providedScore: result.opportunityScore },
      market: { dynamism: result.locationBreakdown.marche_local, liquidity: marketDepth },
      dvf: { marketDepth },
    });

    const decision = buildMimmozaDecision({
      estimatedValue: result.estimatedValue,
      askingPrice, profile: "auto", yieldPct, worksHeavy, riskSeverity, valuation, opportunity,
    });

    return { valuation, opportunity, decision };
  }, [result, form.askingPrice]);

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc",
      fontFamily: "'Geist','DM Sans','Inter',system-ui,sans-serif" }}>
      <style>{`
        @keyframes pulse  {0%,100%{opacity:1}50%{opacity:.35}}
        @keyframes spin   {from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @keyframes fadein {from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
        .fi{animation:fadein 0.3s ease both}
      `}</style>

      {/* HERO */}
      <div
        style={{
          background: "linear-gradient(135deg, #6366f1 0%, #7c83f7 50%, #818cf8 100%)",
borderRadius: 32,
padding: "40px 44px",
marginTop: 24,
marginBottom: 32,
display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
          boxShadow: "0 20px 60px rgba(15,23,42,0.08)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              color: "rgba(255,255,255,0.9)",
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              marginBottom: 10,
              fontWeight: 600,
            }}
          >
            MIMMOZA · ANALYSE RAPIDE
          </div>

          <div
            style={{
              fontSize: 36,
              fontWeight: 600,
              color: "#fff",
              marginBottom: 10,
              lineHeight: 1.1,
              letterSpacing: "-0.025em",
            }}
          >
            Analyse rapide
          </div>

          <div
            style={{
              fontSize: 14,
              color: "rgba(255,255,255,0.75)",
              maxWidth: 520,
              lineHeight: 1.55,
            }}
          >
            Valeur · Opportunité · Risque · Recommandation — moteur Mimmoza
          </div>
        </div>

        {result && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              onClick={() => { void exportQuickAnalysisToPdf({ form, result }); }}
              style={{
                border: "1px solid rgba(255,255,255,0.3)",
                background: "rgba(255,255,255,0.15)",
                color: "#fff",
                borderRadius: 10,
                padding: "9px 18px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              📄 Export PDF
            </button>

            <button
              onClick={handleDeepAnalysis}
              style={{
                background: "#fff",
                color: "#1d6fe8",
                border: "none",
                borderRadius: 10,
                padding: "9px 18px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Analyse approfondie →
            </button>
          </div>
        )}
      </div>

      {error && (
        <div style={{ margin:"14px 28px 0", padding:"10px 14px", background:"#fee2e2", borderRadius:10,
          border:"1px solid #fca5a5", color:"#991b1b", fontSize:13, fontWeight:600 }}>âš  {error}</div>
      )}

      {tokenError && (
        <div style={{ margin:"14px 28px 0", padding:"10px 14px", background:"#fee2e2", borderRadius:10,
          border:"1px solid #fca5a5", color:"#991b1b", fontSize:13, fontWeight:600 }}>⚠ {tokenError}</div>
      )}

      {infoQuota && (
        <div style={{ margin:"14px 28px 0", padding:"10px 14px", background:"#ecfdf5", borderRadius:10,
          border:"1px solid #a7f3d0", color:"#065f46", fontSize:13, fontWeight:600 }}>{infoQuota}</div>
      )}

      {compteRequis && (
        <div role="dialog" aria-labelledby="compte-requis-titre"
          style={{ margin:"14px 28px 0", padding:"20px 22px", background:"#eff6ff", borderRadius:14,
            border:"1px solid #bfdbfe", color:"#1e3a8a" }}>
          <div id="compte-requis-titre" style={{ fontSize:17, fontWeight:700, marginBottom:6 }}>
            Créez votre compte gratuit pour lancer l'analyse
          </div>
          <div style={{ fontSize:14, lineHeight:1.5, marginBottom:14 }}>
            {ANALYSES_RAPIDES_GRATUITES_MOIS} analyses offertes par mois, sans carte bancaire. Votre saisie est
            conservée : l'analyse se lancera automatiquement après l'inscription.
          </div>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
            <button
              type="button"
              onClick={() => navigate(lienInscriptionAvecReprise())}
              style={{ background:"#1d6fe8", color:"#fff", border:"none", borderRadius:10,
                padding:"10px 18px", fontSize:14, fontWeight:700, cursor:"pointer" }}
            >
              Créer mon compte gratuit →
            </button>
            <button
              type="button"
              onClick={() => navigate(`/connexion?suite=${encodeURIComponent("/analyse-rapide?reprise=1")}`)}
              style={{ background:"#fff", color:"#1d6fe8", border:"1px solid #bfdbfe", borderRadius:10,
                padding:"10px 18px", fontSize:14, fontWeight:600, cursor:"pointer" }}
            >
              J'ai déjà un compte
            </button>
          </div>
        </div>
      )}

      <div style={{ display:"grid", gridTemplateColumns:"272px 1fr 308px", gap:16, padding:"18px 28px 18px", maxWidth:1440, margin:"0 auto" }}>

        {/* ══ GAUCHE ══ */}
        <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
          <Card>
            <ST>Votre bien</ST>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              <div><Lbl>Adresse</Lbl>
                <Inp value={form.address} placeholder="6 Parc de la Bérengère" onChange={(e) => setF("address", e.target.value)} /></div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:7 }}>
                <div><Lbl>Ville</Lbl><Inp value={form.city} placeholder="Saint-Cloud" onChange={(e) => setF("city", e.target.value)} /></div>
                <div><Lbl>CP</Lbl><Inp value={form.postalCode} placeholder="92210" onChange={(e) => setF("postalCode", e.target.value)} /></div>
              </div>
            </div>
            {location && (
              <div style={{ marginTop:9, padding:"6px 10px", background:"#f0fdf4", borderRadius:8, border:"1px solid #bbf7d0" }}>
                <p style={{ margin:0, fontSize:11, fontWeight:700, color:"#166534" }}>✓ {location.label}</p>
                <p style={{ margin:"1px 0 0", fontSize:10, color:"#4ade80" }}>
                  INSEE {location.communeInsee} · {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                </p>
              </div>
            )}
            <button onClick={handleReset}
              style={{ marginTop:9, width:"100%", background:"none", border:"1px solid #e5e7eb",
                borderRadius:8, padding:"5px 10px", fontSize:11, color:"#9ca3af", cursor:"pointer", fontWeight:600 }}>
              Nouveau lieu
            </button>
          </Card>

          <Card>
            <ST>Paramètres</ST>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              <div><Lbl>Type de bien</Lbl>
                <select value={form.propertyType} onChange={(e) => setF("propertyType", e.target.value as PropertyType)}
                  style={{ width:"100%", border:"1px solid #d1d5db", borderRadius:8, padding:"7px 11px",
                    fontSize:13, color:"#111827", background:"#fff", outline:"none" }}>
                  {PROPERTY_TYPES.map((t) => (<option key={t.id} value={t.id}>{t.label}</option>))}
                </select>
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:7 }}>
                <div><Lbl>Surface (m²) *</Lbl><Inp type="number" value={form.surface} placeholder="65" onChange={(e) => setF("surface", e.target.value)} /></div>
                <div><Lbl>Prix demandé (€)</Lbl><Inp type="number" value={form.askingPrice} placeholder="520000" onChange={(e) => setF("askingPrice", e.target.value)} /></div>
              </div>
              {(form.propertyType === "maison" || form.propertyType === "immeuble") && (
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:7, alignItems:"end" }}>
                  <div><Lbl>Surface terrain (m²)</Lbl><Inp type="number" value={form.landSurface} placeholder="450" onChange={(e) => setF("landSurface", e.target.value)} /></div>
                  <label style={{ display:"flex", alignItems:"center", gap:8, fontSize:13, color:"#374151", fontWeight:600, padding:"9px 0", cursor:"pointer" }}>
                    <input type="checkbox" checked={form.hasPool} onChange={(e) => setF("hasPool", e.target.checked)}
                      style={{ width:16, height:16, accentColor:"#6366f1", cursor:"pointer" }} />
                    Piscine
                  </label>
                </div>
              )}
              <div><Lbl>Loyer attendu (€/mois) — optionnel</Lbl><Inp type="number" value={form.expectedRent} placeholder="1500" onChange={(e) => setF("expectedRent", e.target.value)} /></div>
            </div>

            <button onClick={() => { void handleRun(); }} disabled={loading || !form.surface}
              style={{ marginTop:12, width:"100%",
                background: loading || !form.surface ? "#a5b4fc" : "linear-gradient(135deg,#6366f1,#818cf8)",
                color:"#fff", border:"none", borderRadius:10, padding:"11px 14px", fontSize:14, fontWeight:800,
                cursor: loading || !form.surface ? "not-allowed" : "pointer",
                boxShadow: loading || !form.surface ? "none" : "0 2px 10px rgba(99,102,241,.4)", transition:"all .15s" }}>
              {loading ? (
                <span style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:7 }}>
                  <span style={{ display:"inline-block", width:13, height:13, border:"2px solid rgba(255,255,255,.4)",
                    borderTopColor:"#fff", borderRadius:"50%", animation:"spin .7s linear infinite" }}/>
                  {steps.geocode==="loading" ? "Localisation…"
                    : steps.smartscore==="loading" || steps.georisques==="loading" ? "Données…" : "Moteur de valorisation…"}
                </span>
              ) : "⚡ Lancer l'analyse"}
            </button>

            {loading && (
              <div style={{ marginTop:9, display:"flex", flexDirection:"column", gap:3 }}>
                {([
                  ["Localisation", steps.geocode], ["SmartScore", steps.smartscore],
                  ["Géorisques", steps.georisques], ["Moteur", steps.engine],
                ] as [string, string][]).map(([l, s]) => (
                  <div key={l} style={{ display:"flex", alignItems:"center", gap:5, fontSize:10, color:"#6b7280" }}>
                    <StepDot status={s} />{l} {s === "ok" ? "✓" : s === "loading" ? "…" : s === "error" ? "✗" : ""}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* ══ CENTRE ══ */}
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>

          {!result && !loading && (
            <Card style={{ textAlign:"center", padding:"52px 28px" }}>
              <div style={{ fontSize:48, marginBottom:14 }}>⚡</div>
              <h2 style={{ margin:"0 0 8px", fontSize:19, fontWeight:800, color:"#111827" }}>Prêt à analyser</h2>
              <p style={{ margin:0, fontSize:13, color:"#6b7280", lineHeight:1.6, maxWidth:340, marginLeft:"auto", marginRight:"auto" }}>
                Renseignez l'adresse et la surface. Mimmoza récupère DVF, SmartScore et Géorisques,
                puis calcule une valeur estimée tracée.
              </p>
            </Card>
          )}

          {loading && (
            <Card style={{ textAlign:"center", padding:"46px 28px" }}>
              <div style={{ width:44, height:44, border:"4px solid #e0e7ff", borderTopColor:"#6366f1",
                borderRadius:"50%", animation:"spin .8s linear infinite", margin:"0 auto 14px" }}/>
              <p style={{ margin:0, fontSize:13, fontWeight:600, color:"#374151" }}>Analyse en cours…</p>
              <p style={{ margin:"4px 0 0", fontSize:11, color:"#9ca3af" }}>Géocodage · SmartScore · Géorisques · Valorisation DVF</p>
            </Card>
          )}

          {result && (<>

            {/* Bandeau base de calcul (repli marché) */}
            {isReferenceBasis && (
              <div className="fi" style={{ padding:"10px 14px", background:"#fffbeb", borderRadius:10,
                border:"1px solid #fde68a", color:"#854d0e", fontSize:12, fontWeight:600, lineHeight:1.5 }}>
                ⓘ Estimation basée sur la moyenne du secteur{context.marketReferenceSource ? ` (${context.marketReferenceSource})` : ""} —
                comparables directs insuffisants. Fiabilité réduite, fourchette élargie.
              </div>
            )}
            {isInsufficient && (
              <div className="fi" style={{ padding:"10px 14px", background:"#fee2e2", borderRadius:10,
                border:"1px solid #fca5a5", color:"#991b1b", fontSize:12, fontWeight:600 }}>
                ⚠ Aucune donnée de marché exploitable sur cette commune (ni DVF ni SmartScore). Estimation non calculable.
              </div>
            )}

            {/* Score Opportunité + Sécurité */}
            <Card className="fi">
              <div style={{ display:"flex", gap:20, flexWrap:"wrap" }}>
                <div style={{ flex:1, minWidth:160 }}>
                  <ST>Score Opportunité</ST>
                  <div style={{ display:"flex", alignItems:"center", gap:14 }}>
                    <Ring score={result.opportunityScore} color={oppStyle!.color} />
                    <div>
                      <span style={{ display:"inline-block", padding:"3px 10px", background:oppStyle!.bg,
                        color:oppStyle!.color, borderRadius:20, fontSize:12, fontWeight:700, marginBottom:8 }}>{oppStyle!.label}</span>
                      <p style={{ margin:0, fontSize:12, color:mpLabel!.color, fontWeight:700 }}>{mpLabel!.text}</p>
                    </div>
                  </div>
                </div>
                <div style={{ width:1, background:"#f3f4f6", alignSelf:"stretch" }} />
                <div style={{ flex:1, minWidth:160 }}>
                  <ST>Sécurité du projet</ST>
                  <div style={{ display:"flex", alignItems:"center", gap:14 }}>
                    <Ring score={result.securityScore} color={secColor} />
                    <div>
                      <p style={{ margin:"0 0 6px", fontSize:13, fontWeight:700, color:secColor }}>
                        {result.securityScore >= 75 ? "Secteur sûr" : result.securityScore >= 50 ? "Risque modéré" : "Risque élevé"}
                      </p>
                      <p style={{ margin:0, fontSize:11, color:"#6b7280" }}>Indépendant du score opportunité</p>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Emplacement (SmartScore) */}
            {result.locationAvailable && (
              <Card className="fi">
                <ST>Emplacement</ST>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"12px 22px" }}>
                  <ScoreCell label="Transports" value={result.locationBreakdown.transport} />
                  <ScoreCell label="Commerces"  value={result.locationBreakdown.commerces} />
                  <ScoreCell label="Écoles"     value={result.locationBreakdown.ecoles} />
                  <ScoreCell label="Marché"     value={result.locationBreakdown.marche_local} />
                </div>
                <p style={{ margin:"10px 0 0", fontSize:11, color:"#9ca3af" }}>
                  Score localisation global : <b style={{ color:scoreColor(result.locationScore) }}>{result.locationScore}/100</b>
                </p>
              </Card>
            )}

            {/* Positionnement marché */}
            {form.askingPrice && result.estimatedValue > 0 && (
              <Card className="fi">
                <ST>Positionnement marché</ST>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:10 }}>
                  {[
                    { l:"Prix demandé",   v:fmt(+form.askingPrice),       c:"#374151" },
                    { l:"Estimé Mimmoza", v:fmt(result.estimatedValue),    c:"#4338ca" },
                    { l:"Marché local",   v:fmt(result.marketPriceM2,"€/m²"), c:"#6366f1" },
                  ].filter((x) => x.v).map(({l,v,c}) => (
                    <div key={l} style={{ textAlign:"center", padding:"10px 6px", background:"#f8fafc", borderRadius:10 }}>
                      <p style={{ margin:0, fontSize:9, color:"#9ca3af", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.07em" }}>{l}</p>
                      <p style={{ margin:"5px 0 0", fontSize:16, fontWeight:800, color:c }}>{v}</p>
                    </div>
                  ))}
                </div>
                <p style={{ margin:"8px 0 0", textAlign:"center", fontSize:12, fontWeight:700, color:mpLabel!.color }}>{mpLabel!.text}</p>
              </Card>
            )}

            {/* Drivers */}
            {result.valuationDrivers.length > 0 && !isReferenceBasis && (
              <Card className="fi">
                <ST>Comment est calculé ce score ?</ST>
                <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                  {result.valuationDrivers.map((d) => {
                    const direction = d.impactPct > 0.1 ? "↑" : d.impactPct < -0.1 ? "↓" : "→";
                    const color = d.impactPct > 0.1 ? "#166534" : d.impactPct < -0.1 ? "#991b1b" : "#6b7280";
                    return (
                      <div key={d.key} style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
                        padding:"8px 12px", background:"#f8fafc", borderRadius:8 }}>
                        <div>
                          <p style={{ margin:0, fontSize:12, fontWeight:600, color:"#374151" }}>{d.label}</p>
                          <p style={{ margin:0, fontSize:10, color:"#9ca3af" }}>Poids : {Math.round(d.weight * 100)} %</p>
                        </div>
                        <div style={{ textAlign:"right" }}>
                          <span style={{ fontSize:16, fontWeight:800, color }}>{direction}</span>
                          {d.impactPct !== 0 && (
                            <p style={{ margin:0, fontSize:10, color, fontWeight:600 }}>{d.impactPct > 0 ? "+" : ""}{d.impactPct.toFixed(1)} %</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p style={{ margin:"10px 0 0", fontSize:11, color:"#9ca3af", fontStyle:"italic" }}>
                  Les ajustements sont bornés à ±25 % du prix de marché brut.
                </p>
              </Card>
            )}

            {/* Prix retenu — détail (seulement si comparables) */}
            {stats && stats.weightedPriceM2 > 0 && (
              <Card className="fi">
                <ST>Prix retenu — détail du calcul</ST>
                <div style={{ display:"flex", flexDirection:"column", gap:2 }}>
                  {stats.meanPriceM2 > 0 && (<KV label="Prix moyen des comparables" value={fmtSafe(stats.meanPriceM2,"€/m²")} />)}
                  {stats.medianPriceM2 > 0 && (<KV label="Prix médian des comparables" value={fmtSafe(stats.medianPriceM2,"€/m²")} />)}
                  {stats.p25PriceM2 && stats.p75PriceM2 && (
                    <KV label="Fourchette P25–P75" value={`${fmtSafe(stats.p25PriceM2,"€/m²")} → ${fmtSafe(stats.p75PriceM2,"€/m²")}`} />
                  )}
                  {stats.weightedPriceM2 > 0 && (<KV label="Prix pondéré retenu (distance × récence)" value={fmtSafe(stats.weightedPriceM2,"€/m²")} c="#4338ca" />)}
                  {form.surface && stats.weightedPriceM2 > 0 && (<KV label="× Surface" value={`${form.surface} m²`} />)}
                  <KV label="Comparables utilisés" value={`${stats.sampleSize}`} />
                </div>
                {priceExpl && (
                  <div style={{ marginTop:10, padding:"9px 12px", background:"#f0f9ff", borderRadius:8, border:"1px solid #bae6fd" }}>
                    <p style={{ margin:0, fontSize:12, color:"#0369a1", lineHeight:1.6 }}>{priceExpl}</p>
                  </div>
                )}
              </Card>
            )}

            {/* Comparables */}
            <Card className="fi">
              <ST>Biens similaires vendus (DVF)</ST>
              {allComps.length === 0 ? (
                <div style={{ padding:"18px 0", textAlign:"center" }}>
                  <p style={{ margin:0, fontSize:22 }}>📂</p>
                  <p style={{ margin:"7px 0 0", fontSize:13, color:"#9ca3af" }}>
                    Aucun comparable DVF suffisamment pertinent — estimation issue de la moyenne du secteur.
                  </p>
                </div>
              ) : (
                <>
                  <ComparableTable comps={primary} hasDistance={hasDistance} title="Comparables principaux (poids ≥ 0.3)" />
                  <ComparableTable comps={extended} hasDistance={hasDistance} title="Comparables élargis" />
                </>
              )}
            </Card>

            {/* Potentiel locatif (si loyer renseigné) */}
            {(result.estimatedRent || result.grossYield) && (
              <Card className="fi">
                <ST>Potentiel locatif</ST>
                <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:10 }}>
                  {[
                    { l:"Loyer estimé",   v:fmt(result.estimatedRent,"€/mois") },
                    { l:"Rendement brut", v:fmtPct(result.grossYield) },
                    { l:"Rendement net",  v:fmtPct(result.netYield) },
                  ].filter((x) => x.v).map(({l,v}) => (
                    <div key={l} style={{ textAlign:"center", padding:"10px 6px", background:"#f8fafc", borderRadius:10 }}>
                      <p style={{ margin:0, fontSize:9, color:"#9ca3af", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.07em" }}>{l}</p>
                      <p style={{ margin:"5px 0 0", fontSize:16, fontWeight:800, color:"#4338ca" }}>{v}</p>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* ══ EXPLAINABILITY ENGINE — Pourquoi ce score ? + Décision (Phases 4+5) ══ */}
            {explain && (
              <Card className="fi">
                <ST>Pourquoi ce score ?</ST>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"4px 22px" }}>
                  <FactorCol title="Facteurs positifs" items={selectPositive(explain.opportunity)} tone="pos" />
                  <FactorCol title="Facteurs négatifs" items={selectNegative(explain.opportunity)} tone="neg" />
                </div>

                <div style={{ height:1, background:"#f3f4f6", margin:"14px 0" }} />

                <ST>Facteurs de valorisation</ST>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"4px 22px" }}>
                  <FactorCol title="En faveur" items={selectPositive(explain.valuation)} tone="pos" />
                  <FactorCol title="En défaveur" items={selectNegative(explain.valuation)} tone="neg" />
                </div>

                <div style={{ marginTop:14, padding:"11px 14px", borderRadius:10, ...decisionStyle(explain.decision.verdict) }}>
                  <p style={{ margin:0, fontSize:10, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", opacity:0.7 }}>Décision Mimmoza</p>
                  <p style={{ margin:"3px 0 0", fontSize:15, fontWeight:800 }}>{explain.decision.message}</p>
                  {explain.decision.drivers.length > 0 && (
                    <p style={{ margin:"3px 0 0", fontSize:12, opacity:0.85 }}>
                      Déterminé par : {explain.decision.drivers.map((d) => d.label).join(" · ")}
                    </p>
                  )}
                </div>
              </Card>
            )}

          </>)}
        </div>

        {/* ══ DROITE — Synthèse ══ */}
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
          <Card style={{ position:"sticky", top:78 }}>
            {result ? (<>

              {/* Valeur estimée */}
              <div style={{ background:"linear-gradient(135deg,#eef2ff,#f5f3ff)", borderRadius:12,
                padding:"14px 16px", marginBottom:12, border:"1px solid #e0e7ff" }}>
                <p style={{ margin:"0 0 3px", fontSize:9, fontWeight:700, color:"#818cf8",
                  textTransform:"uppercase", letterSpacing:"0.09em" }}>Valeur estimée — moteur Mimmoza</p>
                <p style={{ margin:0, fontSize:28, fontWeight:800, color:"#4338ca", letterSpacing:"-0.025em" }}>
                  {result.estimatedValue > 0 ? fmtSafe(result.estimatedValue) : "Non calculable"}
                </p>
                {result.estimatedValue > 0 && (
                  <p style={{ margin:"3px 0 0", fontSize:10, color:"#6366f1" }}>
                    {fmtSafe(result.minEstimatedValue)} → {fmtSafe(result.maxEstimatedValue)}
                  </p>
                )}
                {result.marketPriceM2 > 0 && (
                  <p style={{ margin:"3px 0 0", fontSize:10, color:"#818cf8" }}>Marché : {fmtSafe(result.marketPriceM2,"€/m²")}</p>
                )}
                {isReferenceBasis && (
                  <p style={{ margin:"4px 0 0", fontSize:10, color:"#b45309", fontWeight:600 }}>
                    Base : moyenne du secteur{context.marketReferenceSource ? ` · ${context.marketReferenceSource}` : ""}
                  </p>
                )}
              </div>

              <KV label="Score opportunité" value={`${result.opportunityScore}/100`} c={oppStyle!.color} />
              <KV label="Sécurité du projet" value={`${result.securityScore}/100`} c={secColor} />
              <KV label="Positionnement" value={mpLabel!.text} c={mpLabel!.color} />
              {form.askingPrice && result.estimatedValue > 0 && (
                <KV label="Écart prix / estimation"
                  value={(() => {
                    const d = +form.askingPrice - result.estimatedValue;
                    const pct = (d / result.estimatedValue) * 100;
                    return `${d > 0 ? "+" : ""}${fmtSafe(d)} (${d > 0 ? "+" : ""}${pct.toFixed(1)} %)`;
                  })()}
                  c={(+form.askingPrice - result.estimatedValue) > 0 ? "#991b1b" : "#166534"} />
              )}

              {/* Fiabilité */}
              <div style={{ padding:"10px 0", borderBottom:"1px solid #f3f4f6" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:5 }}>
                  <span style={{ fontSize:12, fontWeight:600, color:"#374151" }}>Fiabilité de l'estimation</span>
                  <span style={{ fontSize:13, fontWeight:700, color: scoreColor(result.confidenceScore) }}>{result.confidenceScore}/100</span>
                </div>
                <Bar value={result.confidenceScore}
                  color={result.confidenceScore>=65?"#22c55e":result.confidenceScore>=45?"#f59e0b":"#ef4444"} />
                <p style={{ margin:"4px 0 0", fontSize:10, color: scoreColor(result.confidenceScore) }}>
                  {getConfidenceLabel(result.confidenceScore)}
                </p>
              </div>

              {/* Détail fiabilité */}
              <div style={{ padding:"10px 0", borderBottom:"1px solid #f3f4f6" }}>
                <p style={{ margin:"0 0 7px", fontSize:10, fontWeight:700, color:"#9ca3af",
                  textTransform:"uppercase", letterSpacing:"0.08em" }}>Détail fiabilité</p>
                {allComps.length > 0 && (
                  <div style={{ display:"flex", gap:5, fontSize:11, color:"#166534", marginBottom:2 }}>
                    <span>✓</span><span>DVF : {allComps.length} comparable{allComps.length>1?"s":""}</span>
                  </div>
                )}
                {allComps.length > 0 && (
                  <div style={{ display:"flex", gap:5, fontSize:11, color:"#166534", marginBottom:2 }}>
                    <span>✓</span><span>Comparables récents : {allComps.filter(c=>c.ageYears<2).length} &lt; 2 ans</span>
                  </div>
                )}
                {isReferenceBasis && (
                  <div style={{ display:"flex", gap:5, fontSize:11, color:"#854d0e", marginBottom:2 }}>
                    <span>⚠</span><span>Valeur issue de la moyenne du secteur</span>
                  </div>
                )}
                {steps.georisques === "ok" && (
                  <div style={{ display:"flex", gap:5, fontSize:11, color:"#166534", marginBottom:2 }}>
                    <span>✓</span><span>Géorisques disponibles</span>
                  </div>
                )}
                {steps.smartscore === "ok" && (
                  <div style={{ display:"flex", gap:5, fontSize:11, color:"#166534", marginBottom:2 }}>
                    <span>✓</span><span>Prix marché local disponible</span>
                  </div>
                )}
                {!form.askingPrice && (
                  <div style={{ display:"flex", gap:5, fontSize:11, color:"#854d0e", marginBottom:2 }}>
                    <span>⚠</span><span>Prix demandé non renseigné</span>
                  </div>
                )}
              </div>

              {/* Sources (réelles) */}
              <div style={{ padding:"10px 0", borderBottom:"1px solid #f3f4f6" }}>
                <p style={{ margin:"0 0 6px", fontSize:10, fontWeight:700, color:"#9ca3af",
                  textTransform:"uppercase", letterSpacing:"0.08em" }}>Sources</p>
                <SourceRow label="Ventes passées (DVF)" ok={steps.dvf === "ok" ? true : steps.dvf === "loading" ? "loading" : false} />
                <SourceRow label="SmartScore"         ok={steps.smartscore === "ok" ? true : steps.smartscore === "loading" ? "loading" : false} />
                <SourceRow label="Géorisques"         ok={steps.georisques === "ok" ? true : steps.georisques === "loading" ? "loading" : false} />
                {/* Citation des sources publiques (licence Etalab 2.0 pour DVF) */}
                <p style={{ margin:"8px 0 0", fontSize:10, color:"#6b7280", lineHeight:1.5 }}>
                  {mentionSources(dateLaPlusRecente(allComps.map((c) => c.saleDate)))}
                </p>
              </div>

              {/* PLU / Sitadel / Cadastre — affichés seulement si données présentes */}
              {context.plu && (
                <div style={{ padding:"10px 0", borderBottom:"1px solid #f3f4f6" }}>
                  <p style={{ margin:"0 0 6px", fontSize:10, fontWeight:700, color:"#9ca3af", textTransform:"uppercase", letterSpacing:"0.08em" }}>PLU</p>
                  <KV label="Zone" value={context.plu.zone ?? null} />
                  <KV label="CES max" value={context.plu.cesMaxPercent != null ? `${context.plu.cesMaxPercent} %` : null} />
                  <KV label="Hauteur max" value={context.plu.hauteurMaxM != null ? `${context.plu.hauteurMaxM} m` : (context.plu.hauteurMaxNiveaux != null ? `${context.plu.hauteurMaxNiveaux} niv.` : null)} />
                  <KV label="Pleine terre" value={context.plu.pleineTerrePercent != null ? `${context.plu.pleineTerrePercent} %` : null} />
                </div>
              )}

              {context.cadastre && (
                <div style={{ padding:"10px 0", borderBottom:"1px solid #f3f4f6" }}>
                  <p style={{ margin:"0 0 6px", fontSize:10, fontWeight:700, color:"#9ca3af", textTransform:"uppercase", letterSpacing:"0.08em" }}>Cadastre</p>
                  <KV label="Section" value={context.cadastre.section ?? null} />
                  <KV label="Parcelle" value={context.cadastre.parcelle ?? null} />
                  <KV label="Surface cadastrale" value={context.cadastre.surfaceCadastraleM2 != null ? `${context.cadastre.surfaceCadastraleM2} m²` : null} />
                </div>
              )}

              {/* Recommandation */}
              <div style={{ padding:"10px 0 0" }}>
                <p style={{ margin:"0 0 7px", fontSize:10, fontWeight:700, color:"#9ca3af",
                  textTransform:"uppercase", letterSpacing:"0.08em" }}>Recommandation Mimmoza</p>
                <p style={{ margin:"0 0 10px", fontSize:12, color:"#374151", lineHeight:1.6, fontWeight:500 }}>{result.recommendation}</p>
                {result.strengths.map((s, i) => (
                  <div key={`s${i}`} style={{ display:"flex", gap:5, fontSize:11, color:"#166534", marginBottom:2 }}><span>✓</span><span>{s}</span></div>
                ))}
                {result.warnings
                .filter((w) => !w.toLowerCase().includes("plu"))
                .map((w, i) => (
                <div key={`w${i}`} style={{ display:"flex", gap:5, fontSize:11, color:"#854d0e", marginBottom:2 }}><span>⚠</span><span>{w}</span></div>
      ))}
                {result.weaknesses.map((w, i) => (
                  <div key={`k${i}`} style={{ display:"flex", gap:5, fontSize:11, color:"#991b1b", marginBottom:2 }}><span>✗</span><span>{w}</span></div>
                ))}
              </div>

              <button onClick={handleDeepAnalysis}
                style={{ marginTop:14, width:"100%", background:"linear-gradient(135deg,#6366f1,#818cf8)",
                  color:"#fff", border:"none", borderRadius:10, padding:"12px 14px", fontSize:13, fontWeight:800,
                  cursor:"pointer", boxShadow:"0 3px 10px rgba(99,102,241,.4)" }}>Analyse approfondie →</button>
              <p style={{ margin:"7px 0 0", textAlign:"center", fontSize:10, color:"#9ca3af" }}>
                Moteur {result.meta.engineVersion} · {result.meta.comparablesUsed} comparables
              </p>

            </>) : (
              <div style={{ textAlign:"center", padding:"32px 0", color:"#d1d5db" }}>
                <p style={{ fontSize:30, margin:0 }}>📊</p>
                <p style={{ fontSize:12, margin:"9px 0 0", color:"#9ca3af" }}>La synthèse apparaîtra ici après l'analyse</p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default QuickAnalysisPage;