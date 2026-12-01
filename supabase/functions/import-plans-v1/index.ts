// supabase/functions/import-plans-v1/index.ts
// =============================================================================
// import-plans-v1 — point d'entrée Deno (intégration MPP 2). Logique : handler.ts. Module de lecture : paquet du Studio
// _shared/importPlans/importPlans.mjs (copie identique, scripts/synchroniser-copies-site.mjs du Studio, EMPREINTES.json).
//
// AUTH : JWT de l'utilisateur OBLIGATOIRE (verify_jwt par défaut + auth.getUser()). Le client Supabase est créé avec la
// clé PUBLIQUE et l'en-tête Authorization de l'appelant : pièces jointes (bucket copilot-pieces-jointes) et projet
// (projects, projet_versions) passent par la RLS « propriétaire ». La clé service_role n'est JAMAIS lue ici.
// PDF : pdf.js d'unpdf (même version que _shared/documents/extractionPdf.ts), au plus 4 pages par appel.
// Option lue (jamais posée) : PROJET_CORE_ACCEPTER_V2=1 (enregistrement des versions ProjectGraph v2).
// =============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getDocumentProxy, getResolvedPDFJS } from 'npm:unpdf@1.4.0';
import * as importPlans from '../_shared/importPlans/importPlans.mjs';
import type { ClientDb } from '../_shared/projet/depot.ts';
import { BUCKET_PIECES_JOINTES } from '../_shared/documents/piecesJointes.ts';
import { CORS, type ModuleImportPlans, traiterImportPlans } from './handler.ts';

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
  if (!/^Bearer\s+\S+\.\S+\.\S+$/.test(auth)) return refus(401, 'non_authentifie', 'Authentification requise.');
  if (!SUPABASE_URL || !CLE_PUBLIQUE) return refus(500, 'configuration', 'Configuration Supabase absente.');

  const client = createClient(SUPABASE_URL, CLE_PUBLIQUE, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user?.id) return refus(401, 'non_authentifie', 'Session invalide ou expirée.');

  try {
    return await traiterImportPlans(req, {
      userId: data.user.id,
      db: client as unknown as ClientDb,
      telecharger: async (chemin) => {
        const { data: f, error: e } = await client.storage.from(BUCKET_PIECES_JOINTES).download(chemin);
        return e || !f ? null : new Uint8Array(await f.arrayBuffer());
      },
      compterPagesPdf: async (octets) => (await getDocumentProxy(octets.slice())).numPages,
      pdfjs: await getResolvedPDFJS(),
      module: importPlans as unknown as ModuleImportPlans,
      projetDeConversation: async (conversationId) => {
        const { data: c } = await client.from('copilot_conversations').select('projet_id').eq('id', conversationId).maybeSingle();
        return typeof c?.projet_id === 'string' ? c.projet_id : null;
      },
      accepterV2: env('PROJET_CORE_ACCEPTER_V2') === '1',
    });
  } catch (e) {
    console.error('[import-plans-v1] erreur', e instanceof Error ? e.message : String(e));
    return refus(500, 'erreur_interne', 'Lecture du plan impossible (erreur interne).');
  }
});
