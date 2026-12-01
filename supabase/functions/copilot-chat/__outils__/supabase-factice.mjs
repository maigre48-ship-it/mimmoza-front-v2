// Client Supabase factice pour les tests lancés sous Node (deno-node.mjs) : toute requête réelle lève.
export function createClient() {
  const leve = () => { throw new Error('[deno-node] client Supabase factice : aucun accès réseau dans les tests'); };
  return new Proxy({}, { get: () => leve });
}
export class SupabaseClient {}
