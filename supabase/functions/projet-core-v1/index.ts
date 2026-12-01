// supabase/functions/projet-core-v1/index.ts
// =============================================================================
// projet-core-v1 — point d'entrée Deno (T1.3, équipe A). Voir handler.ts pour les routes.
//
// AUTH : JWT de l'utilisateur OBLIGATOIRE. Le client Supabase est créé avec la clé publique et
// l'en-tête Authorization de l'appelant : toutes les lectures et écritures passent par la RLS
// « propriétaire » (migrations M1/M3). La clé service_role n'est jamais lue par cette fonction.
// Le jeton est vérifié par auth.getUser() avant toute opération (en plus de verify_jwt).
//
// Option : PROJET_CORE_ACCEPTER_V2=1 active l'acceptation des documents ProjectGraph v2, validés contre
// le schéma JSON v2 du Studio (copie identique dans _shared/projet/projectGraph/, T0.6) ; les invariants
// R1-R19 / V1-V12 ne sont pas encore vérifiés côté serveur (réponse `invariants: 'schema_seul'`).
// =============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS, traiterRequete } from './handler.ts';
import type { ClientDb } from '../_shared/projet/depot.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const SUPABASE_URL = env('SUPABASE_URL');
const CLE_PUBLIQUE = env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY');

function refus(statut: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ ok: false, code, message }), {
    status: statut, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth)) return refus(401, 'non_authentifie', 'Authentification requise.');
  if (!SUPABASE_URL || !CLE_PUBLIQUE) return refus(500, 'configuration', 'Configuration Supabase absente.');

  const client = createClient(SUPABASE_URL, CLE_PUBLIQUE, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user?.id) return refus(401, 'non_authentifie', 'Session invalide ou expirée.');

  return traiterRequete(req, {
    db: client as unknown as ClientDb,
    userId: data.user.id,
    validation: { accepterV2: env('PROJET_CORE_ACCEPTER_V2') === '1' },
  });
});
