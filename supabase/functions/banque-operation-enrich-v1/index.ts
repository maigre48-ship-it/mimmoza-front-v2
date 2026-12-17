// FILE: supabase/functions/banque-operation-enrich-v1/index.ts
// ============================================================================
// banque-operation-enrich-v1/index.ts
// Orchestrateur BEST-EFFORT pour l'espace Banque.
// ✅ Toujours renvoie `operation_enriched` + `operation` (alias) pour compat front.
// ✅ Forward Authorization entrant aux sous-fonctions (risks-refresh-v1, risk-study-v1, market-study-promoteur-v1).
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) : le gestionnaire est dans ./gestionnaire.ts (testé sous Node) :
//   compte connecté obligatoire (JWT vérifié par GoTrue), dossier réservé à son propriétaire (403 sinon),
//   création par INSERT simple (plus d'upsert merge-duplicates), étape banque-committee-report-v1 retirée.
// ============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { identifierAppelant } from "../_shared/auth/appelant.ts";
import { depotSupabase } from "../_shared/banque/dossierProprietaire.ts";
import { jsonResp, traiterEnrich, type StepResult } from "./gestionnaire.ts";

// ── ENV ──
const SUPABASE_URL =
  Deno.env.get("MIMMOZA_SUPABASE_PUBLIC_URL") ??
  Deno.env.get("MIMMOZA_SUPABASE_URL") ??
  Deno.env.get("SUPABASE_URL") ??
  "";

const EDGE_INTERNAL_URL = Deno.env.get("MIMMOZA_EDGE_INTERNAL_URL") ?? "";

const SERVICE_ROLE_JWT =
  Deno.env.get("MIMMOZA_SERVICE_ROLE_KEY") ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  "";

/** En-têtes transmis aux sous-fonctions : l'Authorization de l'appelant (toujours présente : compte connecté exigé). */
function pickAuth(req: Request): { authorization: string; apikey: string } {
  const incoming =
    req.headers.get("authorization") || req.headers.get("Authorization") || "";

  if (incoming.toLowerCase().startsWith("bearer ")) {
    const apiKey =
      req.headers.get("apikey") ||
      req.headers.get("Apikey") ||
      req.headers.get("x-apikey") ||
      SERVICE_ROLE_JWT;

    return { authorization: incoming, apikey: apiKey || SERVICE_ROLE_JWT };
  }

  return {
    authorization: `Bearer ${SERVICE_ROLE_JWT}`,
    apikey: SERVICE_ROLE_JWT,
  };
}

async function callFn(
  req: Request,
  slug: string,
  body: Record<string, any>,
  timeoutMs = 60_000
): Promise<StepResult> {
  const baseUrl = EDGE_INTERNAL_URL || SUPABASE_URL;
  const url = `${baseUrl}/functions/v1/${slug}`;
  const { authorization, apikey } = pickAuth(req);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();

  try {
    const resp = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: authorization,
        apikey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body ?? {}),
    });

    clearTimeout(timer);
    const durationMs = Date.now() - t0;

    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      return {
        ok: false,
        error: `${slug} HTTP ${resp.status}: ${text.slice(0, 600)}`,
        durationMs,
      };
    }

    const text = await resp.text().catch(() => "");
    let data: any = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // keep raw text
    }

    return { ok: true, data, durationMs };
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `${slug}: ${msg.toLowerCase().includes("abort") ? "Timeout" : msg}`,
      durationMs: Date.now() - t0,
    };
  }
}

const supabase = SUPABASE_URL && SERVICE_ROLE_JWT
  ? createClient(SUPABASE_URL, SERVICE_ROLE_JWT, { auth: { persistSession: false } })
  : null;

// ════════════════════════════════════════════════════════════════════
// MAIN
// ════════════════════════════════════════════════════════════════════

serve(async (req: Request) => {
  if (req.method !== "OPTIONS") {
    if (!SUPABASE_URL) return jsonResp({ ok: false, error: "Missing SUPABASE_URL" }, 500);
    if (!SERVICE_ROLE_JWT || !supabase) return jsonResp({ ok: false, error: "Missing SERVICE_ROLE_JWT" }, 500);
  }
  return await traiterEnrich(req, {
    // Compte connecté seulement (JWT vérifié par GoTrue) : il faut un propriétaire pour créer un dossier.
    identifier: (r) => identifierAppelant(r, ["utilisateur"]),
    depot: depotSupabase(supabase!),
    appelerFonction: callFn,
  });
});
