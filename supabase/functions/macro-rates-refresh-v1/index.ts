// supabase/functions/macro-rates-refresh-v1/index.ts
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { identifierAppelant, reponseNonAutorise } from "../_shared/auth/appelant.ts";
// SÉCURITÉ-NETTOYAGE-1 : URL BCE corrigée (clé sans le flux, format=jsondata) — voir logique.ts.
import { parseSdmxJson, SERIES, urlBce } from "./logique.ts";
// MACRO-RATES-2 : nouveaux essais avec attente progressive (5xx, 429, réseau), budget de temps,
// résultat série par série (200 / 207 / 500), reprise d'historique (startPeriod) — voir logique.ts.
import {
  BUDGET_MS,
  ErreurBce,
  estStatutReessayable,
  lireParametres,
  lireRetryAfter,
  rafraichir,
  resumerCorpsErreur,
  statutHttp,
  urlBceDepuis,
} from "./logique.ts";

// (parseSdmxJson et SERIES, importés ci-dessus, servent désormais dans rafraichir/lireParametres.)

function json(res: unknown, status = 200) {
  return new Response(JSON.stringify(res, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

async function fetchSdmxLastN(
  flowRef: string,
  series: string,
  lastN: number,
  startPeriod: string | null = null,
  delaiMs = 15_000,
): Promise<any> {
  const url = urlBce(flowRef, series, lastN);
  // MACRO-RATES-2 : reprise d'historique → toutes les observations depuis startPeriod.
  const cible = startPeriod ? urlBceDepuis(flowRef, series, startPeriod) : url;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), delaiMs);

  try {
    const res = await fetch(cible, {
      signal: ctrl.signal,
      headers: {
        // ECB SDMX service works without auth; set UA for polite usage.
        "User-Agent": "mimmoza/1.0 (macro-rates-refresh)",
        "Accept": "application/json",
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new ErreurBce(
        `ECB fetch failed ${res.status}: ${resumerCorpsErreur(body, 300)}`,
        res.status,
        estStatutReessayable(res.status),
        lireRetryAfter(res.headers.get("retry-after"), Date.now()),
      );
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

serve(async (req) => {
  // SÉCURITÉ P0 : verify_jwt = false en production — l'appelant est vérifié ici (cron, service).
  if (!(await identifierAppelant(req, ["cron", "service"]))) return reponseNonAutorise();
  const debut = Date.now();
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json({ ok: false, error: "Missing Supabase env vars" }, 500);
    }

    // MACRO-RATES-2 : corps `{}` (cron) ou `{"startPeriod":"AAAA-MM-JJ","series":["YC_10Y_AAA_EA"]}` (reprise).
    let corps: unknown = {};
    try {
      const brut = await req.text();
      corps = brut.trim() ? JSON.parse(brut) : {};
    } catch {
      return json({ ok: false, error: "Corps JSON illisible" }, 400);
    }
    const p = lireParametres(corps, new Date().toISOString().slice(0, 10));
    if (!p.ok) return json({ ok: false, error: p.erreur }, 400);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const lastN = 15;

    const results = await rafraichir(p.series, {
      maintenant: () => Date.now(),
      dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
      echeance: debut + BUDGET_MS,
      journal: (m) => console.error(`[macro-rates] ${m}`),
      recuperer: (spec, delaiAppelMs) => fetchSdmxLastN(spec.flowRef, spec.cle, lastN, p.startPeriod, delaiAppelMs),
      enregistrer: async (lignes) => {
        const { error } = await supabase
          .from("macro_rates")
          .upsert(lignes, { onConflict: "rate_date,series_key" });
        return error ? String(error.message ?? error) : null;
      },
    });

    const status = statutHttp(results);
    if (status !== 200) {
      const echecs = results.filter((r) => !r.ok).map((r) => `${r.seriesKey} → ${"error" in r ? r.error : "?"}`);
      console.error(`[macro-rates] HTTP ${status} : ${echecs.join(" | ").slice(0, 400)}`);
    }

    return json({
      ok: status === 200,
      partiel: status === 207,
      mode: p.startPeriod ? "startPeriod" : "lastNObservations",
      lastN: p.startPeriod ? null : lastN,
      startPeriod: p.startPeriod,
      updatedAt: new Date().toISOString(),
      dureeMs: Date.now() - debut,
      results,
    }, status);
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
