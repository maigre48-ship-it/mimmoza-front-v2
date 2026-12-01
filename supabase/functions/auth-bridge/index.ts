// supabase/functions/auth-bridge/index.ts
// =============================================================================
// SÉCURITÉ P0 (30/11/2026) — fonction modèle « Hello » de la CLI, déployée en
// production avec verify_jwt = false et appelée par aucun code (site, Edge
// Functions, Mimmoza_backend). Elle renvoyait le champ `name` reçu, sans contrôle.
// Désormais : 410 Gone pour tout le monde (aucune lecture du corps).
// Recommandation : la supprimer du projet (`npx supabase functions delete auth-bridge`).
// =============================================================================

Deno.serve((req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  return new Response(JSON.stringify({ success: false, error: 'GONE' }), {
    status: 410,
    headers: { 'Content-Type': 'application/json' },
  });
});
