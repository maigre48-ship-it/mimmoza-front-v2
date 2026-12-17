// supabase/functions/banque-smartscore-v1/index.ts
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) : le gestionnaire est dans ./gestionnaire.ts (testé sous Node) ; il
// n'accède au dossier que si l'appelant authentifié en est le propriétaire (sinon 403), clé anon seule → 401.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { identifierAppelant } from "../_shared/auth/appelant.ts";
import { depotSupabase } from "../_shared/banque/dossierProprietaire.ts";
import { traiterBanqueSmartscore } from "./gestionnaire.ts";

// -----------------------------------------------------------------------------
// Config
// -----------------------------------------------------------------------------
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

serve((req) =>
  traiterBanqueSmartscore(req, {
    // Compte connecté (JWT vérifié par GoTrue) ou appel serveur (clé de service) ; la clé anon seule est refusée.
    identifier: (r) => identifierAppelant(r, ["service", "utilisateur"]),
    depot: depotSupabase(supabase),
    rpc: (nom, params) => supabase.rpc(nom, params),
  })
);
