// supabase/functions/banque-smartscore-v1/gestionnaire.ts
// =============================================================================
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) — gestionnaire de banque-smartscore-v1, sorti de index.ts pour être testé
// sous Node avec une fausse base. Calcul et réponses INCHANGÉS ; ajouts :
//   · appelant identifié AVANT la lecture du corps (compte connecté vérifié par GoTrue, ou clé de service) ;
//     sinon 401 ;
//   · le dossier n'est lu / écrit que s'il appartient à l'appelant (_shared/banque/dossierProprietaire.ts) ;
//     dossier d'un autre compte ou sans propriétaire → 403 ; l'écriture est filtrée par user_id.
// =============================================================================
import { reponseNonAutorise, type Appelant } from '../_shared/auth/appelant.ts';
import { ouvrirDossier, reponseInterdit, type DepotDossiers } from '../_shared/banque/dossierProprietaire.ts';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------
type InputPayload = {
  dossierId: string;
  persist?: boolean; // default true
};

type BanqueDossier = {
  id: string;
  lat?: number | null;
  lng?: number | null;
  smartscore_data?: unknown;
  market_data?: unknown;
  risks_data?: unknown;
};

type ResultatRpc = { data: unknown; error: unknown };

export type DependancesSmartscore = {
  identifier: (req: Request) => Promise<Appelant | null>;
  depot: DepotDossiers;
  rpc: (nom: string, params: Record<string, unknown>) => Promise<ResultatRpc>;
};

// -----------------------------------------------------------------------------
// Utils
// -----------------------------------------------------------------------------
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// -----------------------------------------------------------------------------
// Handler
// -----------------------------------------------------------------------------
export async function traiterBanqueSmartscore(req: Request, d: DependancesSmartscore): Promise<Response> {
  try {
    if (req.method !== "POST") {
      return jsonResponse({ error: "POST only" }, 405);
    }

    // BANQUE-SERVEUR-SECU-1 : appelant identifié avant toute lecture du corps.
    const appelant = await d.identifier(req);
    if (!appelant) return reponseNonAutorise();

    const payload = (await req.json()) as InputPayload;

    if (!payload?.dossierId) {
      return jsonResponse({ error: "Missing dossierId" }, 400);
    }

    const persist = payload.persist !== false;

    // -------------------------------------------------------------------------
    // 1. Charger le dossier — réservé au propriétaire
    // -------------------------------------------------------------------------
    const acces = await ouvrirDossier(d.depot, appelant, payload.dossierId, "*");
    if (acces.statut === "refuse") return reponseInterdit();
    if (acces.statut !== "ok") {
      return jsonResponse(
        { error: "Dossier not found", details: acces.erreur ?? null },
        404
      );
    }
    const dossier = acces.ligne as unknown as BanqueDossier;

    const lat = dossier.lat;
    const lng = dossier.lng;

    if (lat == null || lng == null) {
      return jsonResponse(
        { error: "Dossier missing lat/lng" },
        400
      );
    }

    // -------------------------------------------------------------------------
    // 2. SMARTSCORE
    // -------------------------------------------------------------------------
    const { data: smartscoreData, error: smartscoreError } =
      await d.rpc("compute_smartscore_v1", {
        lat,
        lng,
      });

    if (smartscoreError) {
      return jsonResponse(
        { error: "SmartScore failed", details: smartscoreError },
        500
      );
    }

    // -------------------------------------------------------------------------
    // 3. MARKET (placeholder propre, non destructif)
    // -------------------------------------------------------------------------
    // 👉 Tu brancheras DVF / market engine ici plus tard
    const marketData = {
      status: "pending",
      source: "dvf",
      computed_at: new Date().toISOString(),
    };

    // -------------------------------------------------------------------------
    // 4. RISK (placeholder – outil rouge reste indépendant)
    // -------------------------------------------------------------------------
    const riskData = {
      status: "pending",
      source: "georisques",
      computed_at: new Date().toISOString(),
    };

    // -------------------------------------------------------------------------
    // 5. Persist (SAFE upsert partiel) — filtré par user_id (appelant connecté)
    // -------------------------------------------------------------------------
    if (persist) {
      const { ligne, erreur: updateError } = await d.depot.modifier(dossier.id, acces.proprietaire, {
        smartscore_data: smartscoreData,
        market_data: marketData,
        risks_data: riskData,
        updated_at: new Date().toISOString(),
      });

      if (updateError) {
        return jsonResponse(
          { error: "Persist failed", details: updateError },
          500
        );
      }
      // Ligne changée de propriétaire entre la lecture et l'écriture : rien n'a été écrit.
      if (!ligne) return reponseInterdit();
    }

    // -------------------------------------------------------------------------
    // 6. Response
    // -------------------------------------------------------------------------
    return jsonResponse({
      dossierId: dossier.id,
      smartscore: smartscoreData,
      market: marketData,
      risk: riskData,
      persisted: persist,
    });

  } catch (e) {
    return jsonResponse(
      { error: "Unhandled error", details: String(e) },
      500
    );
  }
}
