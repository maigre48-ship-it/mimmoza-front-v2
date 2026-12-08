// supabase/functions/macro-rates-refresh-v1/index.ts
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { identifierAppelant, reponseNonAutorise } from "../_shared/auth/appelant.ts";
// SÉCURITÉ-NETTOYAGE-1 : URL BCE corrigée (clé sans le flux, format=jsondata) — voir logique.ts.
import { parseSdmxJson, SERIES, urlBce } from "./logique.ts";

function json(res: unknown, status = 200) {
  return new Response(JSON.stringify(res, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

async function fetchSdmxLastN(
  flowRef: string,
  series: string,
  lastN: number
): Promise<any> {
  const url = urlBce(flowRef, series, lastN);

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);

  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        // ECB SDMX service works without auth; set UA for polite usage.
        "User-Agent": "mimmoza/1.0 (macro-rates-refresh)",
        "Accept": "application/json",
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`ECB fetch failed ${res.status}: ${body.slice(0, 300)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

serve(async (req) => {
  // SÉCURITÉ P0 : verify_jwt = false en production — l'appelant est vérifié ici (cron, service).
  if (!(await identifierAppelant(req, ["cron", "service"]))) return reponseNonAutorise();
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json({ ok: false, error: "Missing Supabase env vars" }, 500);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const lastN = 15;

    const results: any[] = [];

    for (const spec of SERIES) {
      // Basic retry (2 tries)
      let payload: any;
      let lastErr: any = null;

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          payload = await fetchSdmxLastN(spec.flowRef, spec.cle, lastN);
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          // SÉCURITÉ-NETTOYAGE-1 : la cause était invisible dans les journaux (aucune ligne console).
          console.error(`[macro-rates] ${spec.seriesKey} essai ${attempt}/2 :`, String((e as Error)?.message ?? e).slice(0, 400));
        }
      }
      if (!payload) throw lastErr ?? new Error("Unknown fetch error");

      const obs = parseSdmxJson(payload);
      if (obs.length === 0) {
        results.push({
          seriesKey: spec.seriesKey,
          inserted: 0,
          warning: "No observations parsed",
        });
        continue;
      }

      const rows = obs.map((o) => ({
        rate_date: o.date, // YYYY-MM-DD
        series_key: spec.seriesKey,
        value_pct: o.value,
        source: spec.source,
        raw: null, // keep null (or store small metadata if you want)
      }));

      const { error } = await supabase
        .from("macro_rates")
        .upsert(rows, { onConflict: "rate_date,series_key" });

      if (error) throw error;

      results.push({
        seriesKey: spec.seriesKey,
        observations: obs.length,
        from: obs[0]?.date,
        to: obs[obs.length - 1]?.date,
        last: obs[obs.length - 1],
      });
    }

    return json({
      ok: true,
      mode: "lastNObservations",
      lastN: 15,
      updatedAt: new Date().toISOString(),
      results,
    });
  } catch (e) {
    console.error("[macro-rates] échec :", String((e as Error)?.message ?? e).slice(0, 400));
    return json(
      {
        ok: false,
        error: String((e as Error)?.message ?? e),
      },
      500
    );
  }
});
