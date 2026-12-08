/* src/spaces/marchand/shared/marchandDealsBase.ts — DEALS-BASE-1 (PROTOTYPE, interrupteur ÉTEINT)
 *
 * Passage des deals marchand / investisseur du localStorage (« mimmoza.marchand.snapshot.v1 ») vers la table
 * Supabase public.marchand_deals (migration À DÉCIDER supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.sql).
 *
 * D7 (08/12) : l'étude marché / risques part en base sous forme RÉSUMÉE (resumerMarcheRisques), jamais brute.
 *
 * DEALS-BASE-2 : utilisé par marchandDealsSync.ts (moteur) et le store, TOUJOURS derrière l'interrupteur
 * VITE_DEALS_EN_BASE (éteint par défaut ; journal docs/mon-petit-promoteur/DEALS-BASE-2-journal.md).
 * Il ne contient que des fonctions pures
 * (snapshot ⇄ lignes, plan de reprise) et une reprise qui reçoit son client Supabase en paramètre : aucun import du
 * client, aucun effet au chargement. L'interrupteur VITE_DEALS_EN_BASE vaut « éteint » s'il est absent.
 */

import type {
  MarchandDeal,
  MarchandSnapshotV1,
  RentabiliteSaved,
  ExecutionSaved,
  SortieSaved,
  DueDiligenceSaved,
  MarcheRisquesSaved,
} from "./marchandSnapshot.store";

export const TABLE_MARCHAND_DEALS = "marchand_deals";
/** Format des colonnes jsonb : 1 = MarchandSnapshotV1. */
export const VERSION_SCHEMA_DEALS = 1;
/** Taille d'un lot d'insertion lors de la reprise (une requête PostgREST par lot). */
export const TAILLE_LOT_REPRISE = 20;

/** DEALS-BASE-2 : forçage réservé aux tests unitaires (Node n'a pas import.meta.env). null = pas de forçage. */
let forcageInterrupteur: boolean | null = null;
export function forcerDealsEnBasePourTests(valeur: boolean | null): void {
  forcageInterrupteur = valeur;
}

/** Interrupteur : « 1 » seulement l'allume. Absent, vide ou autre valeur → éteint. */
export function dealsEnBaseActif(env?: Record<string, unknown> | null): boolean {
  if (!env && forcageInterrupteur !== null) return forcageInterrupteur;
  const e = env ?? ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? null);
  return !!e && e.VITE_DEALS_EN_BASE === "1";
}

/** Ligne envoyée à la table (les colonnes générées, la révision et les horodatages serveur sont omis). */
export type LigneDealAEcrire = {
  user_id: string;
  client_deal_id: string;
  deal: MarchandDeal;
  rentabilite: RentabiliteSaved | null;
  execution: ExecutionSaved | null;
  sortie: SortieSaved | null;
  due_diligence: DueDiligenceSaved | null;
  marche_risques: MarcheRisquesSaved | null;
  version_schema: number;
  maj_client_le: string | null;
};

/** Ligne lue (sous-ensemble utile au front). */
export type LigneDealLue = Omit<LigneDealAEcrire, "user_id"> & {
  id: string;
  user_id: string;
  organisation_id: string | null;
  revision: number;
  maj_le: string;
  supprime_le: string | null;
};

const dateOuNull = (v: unknown): string | null =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;

/** Supprime les clés à undefined (JSON.stringify le ferait aussi, mais l'objet reste comparable). */
function sansIndefinis<T>(o: T): T {
  return JSON.parse(JSON.stringify(o ?? null)) as T;
}

// ─────────────────────────────────────────────────────────────────────────────
// D7 (décision d'Albé, 08/12/2026) : pour les études marché / risques, la base ne garde que le RÉSUMÉ utile et la
// date, pas la réponse brute de l'API. Le résumé conserve ce que lisent les pages et les exports (scoreGlobal,
// breakdown, updatedAt, et dans data : scores, meta, core.dvf / insee / transport / bpe en chiffres, insights,
// dvf.medianeM2, risques.*…), et retire le volumineux : debug / raw / geometry supprimés, listes de détail
// (transactions, details, features) vidées, toute autre liste ramenée à ses 10 premiers éléments, texte > 2 000
// caractères coupé, profondeur > 6 ramenée à null. Au-delà de 64 Ko malgré tout : scores et meta seulement.
// Ce qui a été retiré est listé dans `resume.retire` (chemins), pour l'affichage « étude résumée — relancer ».
// ─────────────────────────────────────────────────────────────────────────────

export const RESUME_MARCHE_VERSION = 1;
const MARCHE_CLES_SUPPRIMEES = new Set(["debug", "raw", "rawResponse", "geometry"]);
const MARCHE_LISTES_VIDEES = new Set(["transactions", "details", "features"]);
const MARCHE_MAX_ELEMENTS = 10;
const MARCHE_MAX_TEXTE = 2000;
const MARCHE_MAX_PROFONDEUR = 6;
export const MARCHE_BUDGET_OCTETS = 64 * 1024;

export type ResumeMarcheRisques = MarcheRisquesSaved & {
  resume: { version: number; retire: string[]; reduitAuxScores?: boolean };
};

function resumerValeur(v: unknown, chemin: string, profondeur: number, retire: string[]): unknown {
  const noter = (c: string) => { if (retire.length < 50) retire.push(c); };
  if (typeof v === "string") {
    if (v.length <= MARCHE_MAX_TEXTE) return v;
    noter(`${chemin} (texte coupé)`);
    return v.slice(0, MARCHE_MAX_TEXTE);
  }
  if (v === null || typeof v !== "object") return v;
  if (profondeur > MARCHE_MAX_PROFONDEUR) { noter(`${chemin} (trop profond)`); return null; }
  if (Array.isArray(v)) {
    if (v.length > MARCHE_MAX_ELEMENTS) noter(`${chemin} (${v.length} → ${MARCHE_MAX_ELEMENTS})`);
    return v.slice(0, MARCHE_MAX_ELEMENTS).map((x, i) => resumerValeur(x, `${chemin}[${i}]`, profondeur + 1, retire));
  }
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const c = chemin ? `${chemin}.${k}` : k;
    if (x === undefined) continue;
    if (MARCHE_CLES_SUPPRIMEES.has(k)) { noter(c); continue; }
    if (MARCHE_LISTES_VIDEES.has(k) && Array.isArray(x)) {
      if (x.length > 0) noter(`${c} (${x.length} → 0)`);
      out[k] = [];
      continue;
    }
    out[k] = resumerValeur(x, c, profondeur + 1, retire);
  }
  return out;
}

/** Résumé D7 d'une étude marché / risques (pure ; null reste null). Rejouable : résumer un résumé ne change rien. */
export function resumerMarcheRisques(saved: MarcheRisquesSaved | null | undefined): ResumeMarcheRisques | null {
  if (!saved || typeof saved !== "object") return null;
  const retire: string[] = [];
  const base = sansIndefinis({
    scoreGlobal: saved.scoreGlobal,
    breakdown: saved.breakdown,
    updatedAt: saved.updatedAt,
  }) as MarcheRisquesSaved;
  const data = saved.data === undefined ? undefined : resumerValeur(saved.data, "data", 0, retire);
  const deja = (saved as Partial<ResumeMarcheRisques>).resume?.retire ?? [];
  const complet: ResumeMarcheRisques = {
    ...base,
    ...(data === undefined ? {} : { data }),
    resume: { version: RESUME_MARCHE_VERSION, retire: [...deja, ...retire].slice(0, 50) },
  };
  if (JSON.stringify(complet).length <= MARCHE_BUDGET_OCTETS) return complet;
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    ...base,
    data: sansIndefinis({ version: d.version, meta: d.meta, scores: d.scores }),
    resume: { version: RESUME_MARCHE_VERSION, retire: [...deja, ...retire, "data (budget 64 Ko dépassé)"].slice(0, 50), reduitAuxScores: true },
  };
}

export function dealVersLigne(snap: MarchandSnapshotV1, deal: MarchandDeal, userId: string): LigneDealAEcrire {
  const id = deal.id;
  return {
    user_id: userId,
    client_deal_id: id,
    deal: sansIndefinis(deal),
    rentabilite: sansIndefinis(snap.rentabiliteByDeal?.[id] ?? null),
    execution: sansIndefinis(snap.executionByDeal?.[id] ?? null),
    sortie: sansIndefinis(snap.sortieByDeal?.[id] ?? null),
    due_diligence: sansIndefinis(snap.dueDiligenceByDeal?.[id] ?? null),
    marche_risques: resumerMarcheRisques(snap.marcheRisquesByDeal?.[id] ?? null),
    version_schema: VERSION_SCHEMA_DEALS,
    maj_client_le: dateOuNull(deal.updatedAt),
  };
}

export function snapshotVersLignes(snap: MarchandSnapshotV1, userId: string): LigneDealAEcrire[] {
  return (snap.deals ?? []).map((d) => dealVersLigne(snap, d, userId));
}

/** Reconstruit un snapshot v1 à partir des lignes lues (les deals supprimés sont écartés). L'activeDealId reste local. */
export function lignesVersSnapshot(lignes: LigneDealLue[], activeDealIdLocal: string | null): MarchandSnapshotV1 {
  const vivantes = lignes.filter((l) => !l.supprime_le && l.deal && typeof l.deal.id === "string");
  const snap: MarchandSnapshotV1 = {
    version: 1,
    updatedAt: new Date().toISOString(),
    activeDealId: null,
    deals: [],
    rentabiliteByDeal: {},
    executionByDeal: {},
    sortieByDeal: {},
    dueDiligenceByDeal: {},
    marcheRisquesByDeal: {},
  };
  for (const l of vivantes) {
    const id = l.client_deal_id;
    snap.deals.push({ ...l.deal, id });
    if (l.rentabilite) snap.rentabiliteByDeal[id] = l.rentabilite;
    if (l.execution) snap.executionByDeal[id] = l.execution;
    if (l.sortie) snap.sortieByDeal[id] = l.sortie;
    if (l.due_diligence) snap.dueDiligenceByDeal[id] = l.due_diligence;
    if (l.marche_risques) snap.marcheRisquesByDeal[id] = l.marche_risques;
  }
  snap.activeDealId = activeDealIdLocal && snap.deals.some((d) => d.id === activeDealIdLocal) ? activeDealIdLocal : null;
  return snap;
}

export type PlanReprise = {
  /** Deals du navigateur absents de la base : à insérer (ON CONFLICT DO NOTHING). */
  aInserer: LigneDealAEcrire[];
  /** Déjà en base, identiques ou plus récents en base : rien à faire. */
  dejaEnBase: string[];
  /** Déjà en base mais modifiés plus récemment dans CE navigateur : ni écrasés, ni perdus — à trancher (§ 6.3). */
  plusRecentsIci: string[];
  /** Supprimés en base (depuis un autre poste) : jamais ressuscités par la reprise. */
  supprimesEnBase: string[];
};

/**
 * Plan de reprise des deals du navigateur. `distants` = toutes les lignes du propriétaire, supprimées comprises
 * (la politique SELECT les lui montre). Pure : ne lit ni n'écrit rien.
 */
export function planReprise(
  local: MarchandSnapshotV1,
  distants: Pick<LigneDealLue, "client_deal_id" | "maj_client_le" | "supprime_le">[],
  userId: string,
): PlanReprise {
  const parId = new Map(distants.map((d) => [d.client_deal_id, d]));
  const plan: PlanReprise = { aInserer: [], dejaEnBase: [], plusRecentsIci: [], supprimesEnBase: [] };
  for (const deal of local.deals ?? []) {
    const d = parId.get(deal.id);
    if (!d) { plan.aInserer.push(dealVersLigne(local, deal, userId)); continue; }
    if (d.supprime_le) { plan.supprimesEnBase.push(deal.id); continue; }
    const ici = Date.parse(deal.updatedAt ?? "");
    const la = Date.parse(d.maj_client_le ?? "");
    if (Number.isFinite(ici) && (!Number.isFinite(la) || ici > la)) plan.plusRecentsIci.push(deal.id);
    else plan.dejaEnBase.push(deal.id);
  }
  return plan;
}

/** Ce dont la reprise a besoin du client Supabase (injecté : facile à simuler, aucun import ici). */
export type ClientDealsMinimal = {
  from(table: string): {
    upsert(
      lignes: LigneDealAEcrire[],
      options: { onConflict: string; ignoreDuplicates: boolean },
    ): PromiseLike<{ error: { message: string } | null }>;
  };
};

export type ResultatReprise = { lotsEnvoyes: number; lignesEnvoyees: number; erreurs: string[] };

/**
 * Envoie les deals à insérer, par lots, en INSERT … ON CONFLICT (user_id, client_deal_id) DO NOTHING : rejouable
 * sans doublon, ne remplace jamais une ligne existante. Ne touche PAS au localStorage : c'est à l'appelant de ne
 * marquer la reprise faite que si `erreurs` est vide (sinon elle sera retentée à la connexion suivante).
 */
export async function envoyerReprise(client: ClientDealsMinimal, aInserer: LigneDealAEcrire[]): Promise<ResultatReprise> {
  const res: ResultatReprise = { lotsEnvoyes: 0, lignesEnvoyees: 0, erreurs: [] };
  for (let i = 0; i < aInserer.length; i += TAILLE_LOT_REPRISE) {
    const lot = aInserer.slice(i, i + TAILLE_LOT_REPRISE);
    try {
      const { error } = await client
        .from(TABLE_MARCHAND_DEALS)
        .upsert(lot, { onConflict: "user_id,client_deal_id", ignoreDuplicates: true });
      res.lotsEnvoyes += 1;
      if (error) res.erreurs.push(error.message);
      else res.lignesEnvoyees += lot.length;
    } catch (e) {
      res.erreurs.push(e instanceof Error ? e.message : String(e));
    }
  }
  return res;
}
