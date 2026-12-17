// supabase/functions/banque-market-v1/gestionnaire.ts
// =============================================================================
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) — gestionnaire de banque-market-v1, sorti de index.ts pour être testé
// sous Node avec une fausse base. Calcul et réponses INCHANGÉS ; ajouts :
//   · appelant identifié AVANT la lecture du corps (compte connecté vérifié par GoTrue, ou clé de service) ;
//     sinon 401 ;
//   · le dossier n'est lu / écrit que s'il appartient à l'appelant (_shared/banque/dossierProprietaire.ts) ;
//     dossier d'un autre compte ou sans propriétaire → 403 ; l'écriture est filtrée par user_id.
// =============================================================================
import { reponseNonAutorise, type Appelant } from '../_shared/auth/appelant.ts';
import { ouvrirDossier, reponseInterdit, type DepotDossiers } from '../_shared/banque/dossierProprietaire.ts';

type Input = {
  dossierId: string;
  months?: number; // default 24
  type_local?: string; // default "Appartement"
  commune_insee?: string; // optional if already stored in banque_dossiers
  persist?: boolean; // default true
};

type ResultatRpc = { data: unknown; error: { message?: string } | null | undefined };

export type DependancesMarket = {
  identifier: (req: Request) => Promise<Appelant | null>;
  depot: DepotDossiers;
  rpc: (nom: string, params: Record<string, unknown>) => Promise<ResultatRpc>;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function traiterBanqueMarket(req: Request, d: DependancesMarket): Promise<Response> {
  try {
    if (req.method !== "POST") return json({ error: "POST only" }, 405);

    // BANQUE-SERVEUR-SECU-1 : appelant identifié avant toute lecture du corps.
    const appelant = await d.identifier(req);
    if (!appelant) return reponseNonAutorise();

    const input = (await req.json()) as Input;
    const dossierId = (input?.dossierId ?? "").trim();
    if (!dossierId) return json({ error: "Missing dossierId" }, 400);

    const persist = input.persist !== false;
    const months = typeof input.months === "number" ? input.months : 24;
    const type_local = (input.type_local ?? "Appartement").trim();

    // Load dossier (to get commune_insee if missing) — réservé au propriétaire
    const acces = await ouvrirDossier(d.depot, appelant, dossierId, "id, commune_insee, code_postal");
    if (acces.statut === "refuse") return reponseInterdit();
    if (acces.statut !== "ok") {
      return json({ error: "Dossier not found", details: acces.erreur ?? null }, 404);
    }
    const dossier = acces.ligne as { id: string; commune_insee?: string | null };

    const commune_insee = (input.commune_insee ?? dossier.commune_insee ?? "").trim();
    if (!commune_insee) {
      return json(
        { error: "Missing commune_insee (provide it or store it in banque_dossiers)" },
        400
      );
    }

    // 1) Main market stats (jsonb)
    const { data: stats, error: statsErr } = await d.rpc(
      "get_dvf_market_stats_commune",
      { p_code_commune: commune_insee, p_months: months, p_type_local: type_local }
    );

    if (statsErr) {
      return json({ error: "get_dvf_market_stats_commune failed", details: statsErr }, 500);
    }

    // 2) Trend (table) — optional but useful
    const { data: trend, error: trendErr } = await d.rpc(
      "dvf_market_trend_commune_v1",
      { p_code_commune: commune_insee, p_horizon_months: months, p_type_local: type_local, p_code_postal: null }
    );

    // trendErr can happen if RPC signature differs; don’t fail whole request.
    const market = {
      success: true,
      source: "dvf",
      params: { months, type_local, commune_insee },
      stats,
      trend: trendErr ? null : trend,
      warnings: trendErr ? [{ key: "trend_unavailable", details: trendErr.message }] : [],
      computed_at: new Date().toISOString(),
    };

    if (persist) {
      const { ligne, erreur: upErr } = await d.depot.modifier(dossierId, acces.proprietaire, {
        market_data: market,
        updated_at: new Date().toISOString(),
      });

      if (upErr) return json({ error: "Persist failed", details: upErr }, 500);
      // Ligne changée de propriétaire entre la lecture et l'écriture : rien n'a été écrit.
      if (!ligne) return reponseInterdit();
    }

    return json({ dossierId, market, persisted: persist });
  } catch (e) {
    return json({ error: "Unhandled error", details: String(e) }, 500);
  }
}
