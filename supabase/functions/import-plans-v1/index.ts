// supabase/functions/import-plans-v1/index.ts
// =============================================================================
// import-plans-v1 — point d'entrée Deno (intégration MPP 2). Logique : handler.ts. Module de lecture : paquet du Studio
// _shared/importPlans/importPlans.mjs (copie identique, scripts/synchroniser-copies-site.mjs du Studio, EMPREINTES.json).
//
// AUTH : JWT de l'utilisateur OBLIGATOIRE (verify_jwt par défaut + auth.getUser()). Le client Supabase est créé avec la
// clé PUBLIQUE et l'en-tête Authorization de l'appelant : pièces jointes (bucket copilot-pieces-jointes) et projet
// (projects, projet_versions) passent par la RLS « propriétaire ». La clé service_role n'est JAMAIS lue ici.
// PDF : pdf.js d'unpdf (même version que _shared/documents/extractionPdf.ts) ; LECTURE-PLANS-22 : dossier de 20 pages au
// plus, 4 pages LUES par appel (`pages`), sommaire des titres sinon (handler.ts, dossierPdf.ts).
// LECTURE-PLANS-22 : option lue (jamais posée) IMPORT_PLANS_SERVICE_MOTEUR=actif quand le service moteur traite la file ;
// sans elle, une planche lourde est refusée avec un message clair au lieu d'attendre en file sans fin.
// Option lue (jamais posée) : PROJET_CORE_ACCEPTER_V2=1 (enregistrement des versions ProjectGraph v2).
// Intégration MPP 3 : planche lourde → file du service moteur (RPC moteur_job_demander, même client UTILISATEUR) ;
// la taille d'une pièce jointe est lue dans les métadonnées du stockage (un PDF de plus de 10 Mo n'est pas téléchargé).
// CALCULS-NAVIGATEUR-1 : un plan déjà lu dans le navigateur (<chemin>.lecture-plan.json) est relu et revalidé (handler.ts).
// =============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getDocumentProxy, getResolvedPDFJS } from 'npm:unpdf@1.4.0';
import * as importPlans from '../_shared/importPlans/importPlans.mjs';
import type { ClientDb } from '../_shared/projet/depot.ts';
import { BUCKET_PIECES_JOINTES } from '../_shared/documents/piecesJointes.ts';
import { CORS, type ModuleImportPlans, traiterImportPlans } from './handler.ts';
import { lignesDeTexte } from './dossierPdf.ts';
import { type ClientMoteur, portMoteurSupabase } from '../_shared/moteur/fileMoteur.ts';
import { cheminLectureNavigateur, TAILLE_MAX_LECTURE_NAVIGATEUR } from '../_shared/plansNavigateur/contrat.ts';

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
      taille: async (chemin) => {
        const i = chemin.lastIndexOf('/');
        const { data: l, error: e } = await client.storage.from(BUCKET_PIECES_JOINTES).list(chemin.slice(0, i), { search: chemin.slice(i + 1), limit: 5 });
        const f = e ? null : (l ?? []).find((x: { name: string }) => x.name === chemin.slice(i + 1)) as { metadata?: { size?: number } } | undefined;
        return typeof f?.metadata?.size === 'number' ? f.metadata.size : null;
      },
      moteur: portMoteurSupabase(client as unknown as ClientMoteur),
      moteurEnService: env('IMPORT_PLANS_SERVICE_MOTEUR') === 'actif',
      // LECTURE-SITE-2 (voie A de MOTEUR-SCANS-1) : option lue, jamais posée — scans non lus en ligne confiés au service moteur.
      scansVersMoteur: env('IMPORT_PLANS_SCANS_VERS_MOTEUR') === 'actif',
      // LECTURE-PLANS-22 : titres des pages d'un dossier (texte seul, pour le sommaire) ; aucune page n'est analysée ici.
      textesPagesPdf: async (octets, maxPages) => {
        const doc = await getDocumentProxy(octets.slice());
        const out: string[][] = [];
        for (let p = 1; p <= Math.min(doc.numPages, maxPages); p += 1) {
          const tc = await (await doc.getPage(p)).getTextContent();
          out.push(lignesDeTexte(tc.items as unknown[]));
        }
        return out;
      },
      // CALCULS-NAVIGATEUR-1 : plan lu dans le navigateur, déposé à côté de la pièce jointe (même bucket, même RLS).
      lireLectureNavigateur: async (chemin) => {
        const { data: f, error: e } = await client.storage.from(BUCKET_PIECES_JOINTES).download(cheminLectureNavigateur(chemin));
        if (e || !f || f.size > TAILLE_MAX_LECTURE_NAVIGATEUR) return null;
        return new Uint8Array(await f.arrayBuffer());
      },
    });
  } catch (e) {
    console.error('[import-plans-v1] erreur', e instanceof Error ? e.message : String(e));
    return refus(500, 'erreur_interne', 'Lecture du plan impossible (erreur interne).');
  }
});
