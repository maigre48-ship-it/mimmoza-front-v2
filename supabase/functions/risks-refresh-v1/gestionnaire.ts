// supabase/functions/risks-refresh-v1/gestionnaire.ts
// =============================================================================
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) — gestionnaire de risks-refresh-v1, sorti de index.ts pour être testé
// sous Node avec une fausse base. Géocodage, appels Géorisques, normalisation, scoring et réponses INCHANGÉS
// (ils restent dans index.ts et sont passés en dépendances) ; ajouts :
//   · appelant identifié AVANT la lecture du corps (compte connecté vérifié par GoTrue, ou clé de service) ;
//     sinon 401 (en-têtes CORS de la fonction) ;
//   · le dossier n'est lu / écrit que s'il appartient à l'appelant (_shared/banque/dossierProprietaire.ts) ;
//     dossier d'un autre compte ou sans propriétaire → 403, AVANT tout appel Géorisques ; l'écriture est
//     filtrée par user_id.
//   AVANT, un dossier absent était tout de même calculé (Géorisques appelé) puis 404 à l'écriture ; c'est
//   toujours le cas (même réponse 404), pour ne rien changer au comportement légitime.
// =============================================================================
import { reponseNonAutorise, type Appelant } from '../_shared/auth/appelant.ts';
import { ouvrirDossier, reponseInterdit, type DepotDossiers } from '../_shared/banque/dossierProprietaire.ts';

export type Input = {
  dossierId: string;
  adresse?: string;
  lat?: number;
  lng?: number;
  rayon_m?: number; // défaut 500
  debug?: boolean;
};

export type Analyse = {
  raw: Record<string, unknown>;
  summary: any;
  risks: unknown;
  scoring: unknown;
  unknownKeys: string[];
};

export type DependancesRisksRefresh = {
  identifier: (req: Request) => Promise<Appelant | null>;
  depot: DepotDossiers;
  geocodeBan: (adresse: string) => Promise<{ lat: number; lng: number; label: string | null }>;
  reverseBan: (lat: number, lng: number) => Promise<{ citycode: string | null }>;
  /** fetchGeoRisques + buildStableSummary + buildRisks16 + buildRisksScoring (index.ts). */
  analyser: (o: { lat: number; lng: number; rayon_m: number; code_insee: string | null }) => Promise<Analyse>;
};

export const ENTETES_RISKS_REFRESH: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...ENTETES_RISKS_REFRESH,
    },
  });
}

export async function traiterRisksRefresh(req: Request, d: DependancesRisksRefresh): Promise<Response> {
  if (req.method === "OPTIONS") return json({ ok: true });

  try {
    // BANQUE-SERVEUR-SECU-1 : appelant identifié avant toute lecture du corps.
    const appelant = await d.identifier(req);
    if (!appelant) return reponseNonAutorise(ENTETES_RISKS_REFRESH);

    const input = (await req.json()) as Input;
    if (!input?.dossierId) return json({ error: "dossierId required" }, 400);

    const rayon_m = input.rayon_m ?? 500;

    // 1) Charger dossier pour récupérer commune_insee (radon) + éventuelle adresse — réservé au propriétaire
    const acces = await ouvrirDossier(d.depot, appelant, input.dossierId, "id, commune_insee, adresse");
    if (acces.statut === "refuse") return reponseInterdit(ENTETES_RISKS_REFRESH);
    if (acces.statut === "erreur") throw acces.erreur;
    const dossier = acces.statut === "ok"
      ? (acces.ligne as { id: string; commune_insee?: unknown; adresse?: string | null })
      : null;

    // 2) Résoudre lat/lng
    let lat = input.lat ?? null;
    let lng = input.lng ?? null;
    let adresse_normalisee: string | null = null;

    const adresse = (input.adresse ?? dossier?.adresse ?? "").trim();
    if ((!lat || !lng) && adresse) {
      const g = await d.geocodeBan(adresse);
      lat = g.lat;
      lng = g.lng;
      adresse_normalisee = g.label;
    }

    if (!lat || !lng) return json({ error: "lat/lng missing (or adresse)" }, 400);

    // 3) Résoudre code_insee (priorité: dossier.commune_insee, sinon BAN reverse)
    let code_insee: string | null =
      typeof dossier?.commune_insee === "string" && dossier.commune_insee.trim()
        ? dossier.commune_insee.trim()
        : null;

    if (!code_insee) {
      try {
        const rev = await d.reverseBan(lat, lng);
        if (rev.citycode) code_insee = rev.citycode;
      } catch {
        // ignore
      }
    }

    // 4) + 5) Fetch GeoRisques, normalisation + scoring
    const { raw, summary, risks, scoring, unknownKeys } = await d.analyser({ lat, lng, rayon_m, code_insee });

    const risks_data = {
      version: "v1",
      computed_at: new Date().toISOString(),
      location: { lat, lng, rayon_m, adresse_normalisee, code_insee },
      summary,
      risks,
      scoring,
      raw,
      coverage: {
        unknown_keys: unknownKeys,
        known_layers: Object.keys(summary?.flags ?? {}),
      },
    };

    // 6) Persist + pro: détecter si 0 row updated — filtré par user_id (appelant connecté)
    const proprietaire = acces.statut === "ok" ? acces.proprietaire : (appelant.type === "utilisateur" ? appelant.userId : null);
    const { ligne: updated, erreur: upErr } = await d.depot.modifier(input.dossierId, proprietaire, {
      lat,
      lng,
      adresse_normalisee,
      risks_data,
      risks_updated_at: new Date().toISOString(),
      risks_status: "ok",
    });

    if (upErr) throw upErr;
    if (!updated?.id) {
      return json(
        { ok: false, error: "Dossier introuvable (id non trouvé dans banque_dossiers)", dossierId: input.dossierId },
        404,
      );
    }

    return json({
      ok: true,
      dossierId: input.dossierId,
      lat,
      lng,
      scoring,
      summary: risks_data.summary,
      coverage: risks_data.coverage,
      ...(input.debug ? { raw: risks_data.raw, code_insee } : {}),
    });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500);
  }
}
