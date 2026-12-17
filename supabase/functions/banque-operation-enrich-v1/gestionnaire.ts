// supabase/functions/banque-operation-enrich-v1/gestionnaire.ts
// =============================================================================
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) — gestionnaire de banque-operation-enrich-v1, sorti de index.ts pour être
// testé sous Node avec une fausse base.
//
// AVANT : l'identité (userId) était lue « au mieux » ; ensureDossierRow faisait un POST …
//   `Prefer: resolution=merge-duplicates` sur l'id fourni avec la clé de service en posant user_id = appelant :
//   tout compte connecté qui connaissait l'id d'un dossier le réécrivait ET se l'appropriait ; les PATCH
//   (risk_study_data, market_data) et la lecture lat/lng se faisaient par id seul ; l'étape 4 appelait
//   banque-committee-report-v1, supprimée (toujours en avertissement).
// APRÈS :
//   · compte connecté OBLIGATOIRE (JWT vérifié par GoTrue, _shared/auth/appelant.ts), identifié AVANT la lecture
//     du corps ; sinon 401 ;
//   · dossier existant d'un autre compte ou sans propriétaire → 403, rien n'est lu, écrit ni appelé ;
//   · dossier existant de l'appelant → mis à jour (UPDATE filtré par id ET user_id) ;
//   · dossier absent → créé par un INSERT simple avec user_id = appelant (plus jamais d'upsert merge-duplicates) ;
//     si l'id a été créé entre-temps, il est relu : à l'appelant → on continue, sinon 403 ;
//   · lecture lat/lng et PATCH des études filtrés par user_id ;
//   · étape 4 (banque-committee-report-v1, supprimée) retirée : `committee` reste null dans la réponse.
// Le reste (étapes 1 à 3, forme de la réponse) est inchangé.
// =============================================================================
import { reponseNonAutorise, type Appelant } from '../_shared/auth/appelant.ts';
import { ouvrirDossier, reponseInterdit, type DepotDossiers } from '../_shared/banque/dossierProprietaire.ts';

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// ── Types ──
export interface EnrichInput {
  dossierId: string;
  profile: "particulier" | "marchand" | "promoteur" | "entreprise";
  operation?: Record<string, any>;
  options?: {
    refresh?: boolean;
    withRiskStudy?: boolean;
    withMarketStudy?: boolean;
    projectType?:
      | "logement"
      | "commerce"
      | "bureaux"
      | "hotel"
      | "residence_etudiante"
      | "ehpad";
    radiusKm?: number;
    debug?: boolean;
  };
}

export interface StepResult {
  ok: boolean;
  data?: any;
  error?: string;
  durationMs?: number;
}

export type DependancesEnrich = {
  identifier: (req: Request) => Promise<Appelant | null>;
  depot: DepotDossiers;
  /** Appel d'une autre Edge Function avec l'Authorization de l'appelant (callFn de index.ts). */
  appelerFonction: (req: Request, slug: string, body: Record<string, any>, timeoutMs?: number) => Promise<StepResult>;
};

// ── helpers ──
export function jsonResp(body: any, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function log(msg: string, enabled: boolean): void {
  if (enabled) console.log(`[ENRICH-ORCH] ${msg}`);
}

/** Champs du dossier tirés de `operation.project` (mêmes champs qu'avant). */
export function champsDossier(operation?: Record<string, any>): Record<string, any> {
  const project = operation?.project ?? {};
  const row: Record<string, any> = {};
  if (project.address) row.adresse = project.address;
  if (project.zipCode) row.code_postal = project.zipCode;
  if (project.city) row.ville = project.city;
  if (project.lat) row.lat = project.lat;
  if (project.lng) row.lng = project.lng;
  if (project.communeInsee) row.commune_insee = project.communeInsee;
  return row;
}

type Preparation = { statut: "ok"; warning?: string } | { statut: "refuse" } | { statut: "erreur"; message: string };

/**
 * Remplace ensureDossierRow : dossier de l'appelant mis à jour, dossier absent créé (INSERT simple,
 * user_id = appelant), dossier d'autrui ou sans propriétaire refusé.
 */
export async function preparerDossier(
  depot: DepotDossiers,
  appelant: Appelant & { type: "utilisateur" },
  dossierId: string,
  operation?: Record<string, any>,
): Promise<Preparation> {
  const now = new Date().toISOString();
  const champs = champsDossier(operation);

  const acces = await ouvrirDossier(depot, appelant, dossierId, "id");
  if (acces.statut === "refuse") return { statut: "refuse" };
  if (acces.statut === "erreur") return { statut: "erreur", message: `Lecture dossier : ${messageErreur(acces.erreur)}` };

  if (acces.statut === "ok") {
    const { ligne, erreur } = await depot.modifier(dossierId, appelant.userId, { ...champs, updated_at: now });
    if (erreur) return { statut: "ok", warning: `Upsert dossier: ${messageErreur(erreur)}` };
    if (!ligne) return { statut: "refuse" };
    return { statut: "ok" };
  }

  // Absent : création, propriétaire = l'appelant authentifié (jamais une valeur du corps).
  const cree = await depot.creer({ id: dossierId, user_id: appelant.userId, updated_at: now, ...champs });
  if (cree.ok) return { statut: "ok" };
  if (cree.conflit) {
    // Créé entre la lecture et l'insertion : relu, accepté seulement s'il est à l'appelant.
    const relu = await ouvrirDossier(depot, appelant, dossierId, "id");
    if (relu.statut !== "ok") return { statut: "refuse" };
    const { ligne, erreur } = await depot.modifier(dossierId, appelant.userId, { ...champs, updated_at: now });
    if (erreur) return { statut: "ok", warning: `Upsert dossier: ${messageErreur(erreur)}` };
    return ligne ? { statut: "ok" } : { statut: "refuse" };
  }
  return { statut: "ok", warning: `Upsert dossier: ${messageErreur(cree.erreur)}` };
}

function messageErreur(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** Build enriched operation — ALWAYS produces a valid object */
export function buildOperationEnriched(params: {
  operation?: any;
  dossierId: string;
  profile: string;
  geo?: { lat?: number; lng?: number; communeInsee?: string };
  risksRefresh?: any;
  riskStudy?: any;
  marketStudy?: any;
  committee?: any;
}): any {
  const op = params.operation ?? {};
  const project = op.project ?? {};

  const enriched = {
    ...op,
    dossierId: params.dossierId,
    profile: params.profile,

    project: {
      ...project,
      lat: project.lat ?? params.geo?.lat,
      lng: project.lng ?? params.geo?.lng,
      communeInsee: project.communeInsee ?? params.geo?.communeInsee,
    },

    risks: op.risks ?? params.risksRefresh ?? null,
    riskStudy: op.riskStudy ?? params.riskStudy ?? null,
    market: op.market ?? params.marketStudy ?? null,
    dvf: op.dvf ?? null,

    committee: params.committee ?? null,
  };

  return enriched;
}

export async function traiterEnrich(req: Request, d: DependancesEnrich): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

  const t0Global = Date.now();

  try {
    // BANQUE-SERVEUR-SECU-1 : compte connecté obligatoire, identifié avant toute lecture du corps.
    const appelant = await d.identifier(req);
    if (!appelant || appelant.type !== "utilisateur") return reponseNonAutorise(CORS_HEADERS);
    const userId = appelant.userId;

    const body: EnrichInput = await req.json();
    const { dossierId, profile, operation, options } = body;

    // ✅ FIX: Lecture rétro-compatible — options.X ?? body.X ?? default
    const refresh =
      options?.refresh ??
      (body as any).refresh ??
      false;

    const withRiskStudy =
      options?.withRiskStudy ??
      (body as any).withRiskStudy ??
      false;

    const withMarketStudy =
      options?.withMarketStudy ??
      (body as any).withMarketStudy ??
      false;

    const projectType =
      options?.projectType ??
      (body as any).projectType ??
      "logement";

    const radiusKm =
      options?.radiusKm ??
      (body as any).radiusKm ??
      5;

    const debug =
      options?.debug ??
      (body as any).debug ??
      false;

    if (!dossierId) return jsonResp({ ok: false, error: "Missing dossierId" }, 400);
    if (!profile) return jsonResp({ ok: false, error: "Missing profile" }, 400);

    const warnings: string[] = [];
    const sources: string[] = [];
    const timings: Record<string, number> = {};
    const result: Record<string, any> = {};

    log(`▶ START dossier=${dossierId} profile=${profile} refresh=${refresh} withMarketStudy=${withMarketStudy} withRiskStudy=${withRiskStudy}`, debug);

    // STEP 0 — dossier de l'appelant (mis à jour), ou créé à son nom s'il n'existe pas ; sinon 403.
    const prep = await preparerDossier(d.depot, appelant, dossierId, operation);
    if (prep.statut === "refuse") return reponseInterdit(CORS_HEADERS);
    if (prep.statut === "erreur") return jsonResp({ ok: false, error: prep.message }, 500);
    if (prep.warning) warnings.push(prep.warning);

    // STEP 1 risks-refresh (Authorization de l'appelant transmise : risks-refresh-v1 refait le contrôle du propriétaire)
    let risksRefresh: any = null;
    try {
      const project = operation?.project ?? {};
      const risksBody: Record<string, any> = { dossierId, debug, refresh, rayon_m: radiusKm * 1000 };

      if (project.address || project.city || project.zipCode) {
        risksBody.adresse = [project.address, project.zipCode, project.city].filter(Boolean).join(" ");
      }
      if (project.lat) risksBody.lat = project.lat;
      if (project.lng) risksBody.lng = project.lng;

      const step1 = await d.appelerFonction(req, "risks-refresh-v1", risksBody, 30_000);
      timings["risks-refresh"] = step1.durationMs ?? 0;

      if (step1.ok) {
        risksRefresh = step1.data;
        result.risksRefresh = step1.data;
        sources.push("risks-refresh-v1");
      } else {
        warnings.push(`risks-refresh-v1: ${step1.error}`);
      }
    } catch (err) {
      warnings.push(`risks-refresh-v1 exception: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Geo (ligne de l'appelant seulement)
    const lu = await d.depot.lire(dossierId, "lat,lng,commune_insee");
    const geoRow: { lat?: number; lng?: number; commune_insee?: string } =
      lu.ligne && lu.ligne.user_id === userId ? (lu.ligne as any) : {};
    const lat = geoRow.lat ?? operation?.project?.lat;
    const lng = geoRow.lng ?? operation?.project?.lng;
    const communeInsee = geoRow.commune_insee ?? operation?.project?.communeInsee;

    const geo = { lat, lng, communeInsee };

    const patchDossierColumn = async (column: string, value: any): Promise<{ ok: boolean; error?: string }> => {
      const { ligne, erreur } = await d.depot.modifier(dossierId, userId, { [column]: value, updated_at: new Date().toISOString() });
      if (erreur) return { ok: false, error: `Patch ${column}: ${messageErreur(erreur)}` };
      if (!ligne) return { ok: false, error: `Patch ${column}: dossier introuvable pour cet utilisateur` };
      return { ok: true };
    };

    // STEP 2 risk-study (optional)
    let riskStudy: any = null;
    if (withRiskStudy && lat && lng) {
      try {
        const step2 = await d.appelerFonction(
          req,
          "risk-study-v1",
          { lat, lon: lng, commune_insee: communeInsee, radius_km: radiusKm, debug },
          45_000
        );
        timings["risk-study"] = step2.durationMs ?? 0;

        if (step2.ok) {
          riskStudy = step2.data;
          result.riskStudy = step2.data;
          sources.push("risk-study-v1");
          const p = await patchDossierColumn("risk_study_data", step2.data);
          if (!p.ok) warnings.push(`Persist risk_study_data: ${p.error}`);
        } else {
          warnings.push(`risk-study-v1: ${step2.error}`);
        }
      } catch (err) {
        warnings.push(`risk-study-v1 exception: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // STEP 3 market-study (optional)
    let marketStudy: any = null;
    if (withMarketStudy && lat && lng) {
      try {
        const step3 = await d.appelerFonction(
          req,
          "market-study-promoteur-v1",
          { lat, lon: lng, project_type: projectType, radius_km: radiusKm, debug },
          60_000
        );
        timings["market-study"] = step3.durationMs ?? 0;

        if (step3.ok) {
          marketStudy = step3.data;
          result.marketStudy = step3.data;
          sources.push("market-study-promoteur-v1");
          const p = await patchDossierColumn("market_data", step3.data);
          if (!p.ok) warnings.push(`Persist market_data: ${p.error}`);
        } else {
          warnings.push(`market-study-promoteur-v1: ${step3.error}`);
        }
      } catch (err) {
        warnings.push(`market-study-promoteur-v1 exception: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    log(`Market study executed: ${withMarketStudy} (lat=${lat}, lng=${lng})`, debug);

    // STEP 4 — banque-committee-report-v1 a été supprimée : étape retirée (BANQUE-SERVEUR-SECU-1).

    // ✅ ALWAYS build an operation_enriched
    const operation_enriched = buildOperationEnriched({
      operation,
      dossierId,
      profile,
      geo,
      risksRefresh,
      riskStudy,
      marketStudy,
      committee: null,
    });

    // Mirror into result for convenience
    result.operation_enriched = operation_enriched;

    const totalMs = Date.now() - t0Global;

    log(`Final sources: ${sources.join(", ")}`, debug);
    log(`✓ DONE in ${totalMs}ms — warnings: ${warnings.length}`, debug);

    const payload: Record<string, any> = {
      ok: true,
      dossierId,
      sources,
      warnings,
      result,

      // ✅ Top-level: what the front expects (both keys for maximum compat)
      operation_enriched,
      operation: operation_enriched,
      operationEnriched: operation_enriched,
    };

    if (debug) {
      payload.timings = timings;
      payload.totalMs = totalMs;
      payload.geo = geo;
      payload.userIdPresent = true;
    }

    return jsonResp(payload, 200);
  } catch (err) {
    console.error("[ENRICH-ORCH] Fatal:", err);
    return jsonResp(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Unknown error",
        stack: err instanceof Error ? err.stack : undefined,
      },
      500
    );
  }
}
