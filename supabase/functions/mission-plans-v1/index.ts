// supabase/functions/mission-plans-v1/index.ts — PLANS-MOTEUR-2 (17/12/2026)
// Plans de principe (M08) et chiffrage / DPGF (M12a / M12b) de la maquette proposée par M07, calculés avec le code de la
// vue BIM du site. RÉSERVÉE AU SERVEUR (clé de service ; verify_jwt = false, contrôle dans le code). Voir logique.ts et
// docs/mon-petit-promoteur/PLANS-MOTEUR-2.md. Appelée par copilot-chat seulement quand COPILOT_MISSION_PLANS_MAQUETTE=actif.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { clesService, estAppelService } from '../_shared/auth/appelant.ts';
import { SEAU_PLANS, traiterPlans } from './logique.ts';

let _db: SupabaseClient | null = null;

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    const url = Deno.env.get('SUPABASE_URL'), cle = clesService()[0];
    if (!url || !cle) throw new Error('Configuration Supabase serveur manquante.');
    _db ??= createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
    const db = _db;
    return await traiterPlans(req, {
      estService: (r) => estAppelService(r),
      deposer: async (chemin, octets, mime) => {
        const r = await db.storage.from(SEAU_PLANS).upload(chemin, new Blob([new Uint8Array(octets)], { type: mime }), { contentType: mime, upsert: true });
        if (r.error) throw new Error(r.error.message);
      },
    });
  } catch (e) {
    console.error('[mission-plans-v1]', e);
    return new Response(JSON.stringify({ ok: false, raison: 'erreur_serveur' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
