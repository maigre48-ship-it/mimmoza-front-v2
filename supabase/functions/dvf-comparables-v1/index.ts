// supabase/functions/dvf-comparables-v1/index.ts
// Point d'entrée HTTP. MARCHE-1 (v2.1.0) : la logique vit dans handler.ts (historique des versions en tête de ce
// fichier-là), importable par les tests sans démarrer de serveur.
//   POST body : { lat?, lon?, commune_insee?, parcel_id?, radius_km?, horizon_months?, type_local?, type_projet? }
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { corsHeaders, getDvfComparables } from "./handler.ts";
// SÉCURITÉ-NETTOYAGE-1 : verify_jwt = false en production → l'appelant est vérifié ici
// (identifierAppelant ['service', 'utilisateur'] : copilot-chat, etude-parcelle-v1… avec la clé de service ;
// le site avec le JWT de session). Clé anon seule ou aucun jeton → 401 JSON.
import { exigerAppelant } from "../_shared/auth/exigerAppelant.ts";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(exigerAppelant(["service", "utilisateur"], corsHeaders, async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ status: "error", error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const result = await getDvfComparables({
      lat: body.lat ?? null,
      lon: body.lon ?? null,
      commune_insee: body.commune_insee ?? null,
      parcel_id: body.parcel_id ?? null,
      radius_km: body.radius_km ?? 2,
      horizon_months: body.horizon_months ?? 24,
      type_local: body.type_local ?? null,
      // MARCHE-TYPE-1 : type du programme (collectif → appartements, individuel → maisons) ; absent → inchangé.
      type_projet: body.type_projet ?? null,
      debug: body.debug ?? false,
    });
    return json(result, 200);
  } catch (err) {
    return json({ status: "error", error: "Internal error", details: String(err) }, 500);
  }
}));
