// supabase/functions/commande-image-v1/index.ts
// =============================================================================
// commande-image-v1 — point d'entrée Deno (IMAGES-1). Logique : handler.ts → _shared/rendu/commande.ts.
//
// AUTH : JWT de l'utilisateur OBLIGATOIRE (auth.getUser()). Deux clients : celui de l'UTILISATEUR (RLS) pour tout ce
// qui se lit ou s'écrit en son nom ; le client service_role UNIQUEMENT pour les RPC rendu_commande_* (réservation,
// soumission, règlement), fermées aux clients.
// SECRETS LUS (noms seulement) :
//   RENDU_DEVIS_SECRET (≥ 16 caractères) — signature des devis ; absent → fonction indisponible (aucun devis émis) ;
//   RENDU_EXECUTEUR — « runpod » pour la machine louée ; absent → PC d'Albé (file studio_jobs) ;
//   RUNPOD_API_KEY, RUNPOD_ENDPOINT_ID, RUNPOD_BASE_URL?, RUNPOD_USD_PAR_SECONDE? — absents → RunPod inactif, AUCUN appel.
//   COPILOT_INTERRUPTEURS (MISSION-IMAGES-1) — COPILOT_MISSION_RENDUS_MAQUETTE (bons de mission), COPILOT_FILM_MAQUETTE_PAYANT
//     (film payant hors mission, éteint), COPILOT_FILM_QUALITE_EXIGEE (film sans qualité déclarée : non livré) ;
//   RENDU_COMMANDES_ESSAI (IMAGES-4) — uuid de comptes autorisés à commander AVANT l'ouverture de la vente ; absent →
//     personne. La vente est FERMÉE par défaut ; elle s'ouvre à tous quand M14 est « disponible » dans le catalogue MC-0.
// =============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS, repondre, traiterCommandeImageVerrouillee } from './handler.ts';
import { portCommandesSupabase, portFileStudioSupabase, preparerDepotsSupabase } from '../_shared/rendu/depotSupabase.ts';
import { configRunPodDepuis, ExecuteurPcAlbe, ExecuteurRunPod } from '../_shared/rendu/executeurs.ts';
import { preparerRenouvellement } from '../_shared/rendu/renouvellementDepot.ts';
import { lireComptesEssai } from '../_shared/rendu/venteImages.ts';
import { assurerGrilleServeur } from '../_shared/billing/grilleServeur.ts';
// MISSION-IMAGES-1 : interrupteurs (liste COPILOT_INTERRUPTEURS) des bons de mission, du film payant et de la qualité du film.
import { lireEnv } from '../_shared/config/interrupteurs.ts';
import { filmMaquettePayant, rendusMaquetteActifs } from '../_shared/rendu/bonMission.ts';
import { filmQualiteExigeeServeur } from '../_shared/rendu/commandeFilm.ts';

const env = (k: string) => Deno.env.get(k) ?? undefined;
const SUPABASE_URL = env('SUPABASE_URL') ?? '';

function premiereCleJson(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (typeof p === 'string') return p;
    if (p && typeof p === 'object') { const v = Object.values(p).find((x) => typeof x === 'string'); return typeof v === 'string' ? v : null; }
  } catch { return raw; }
  return null;
}
// Même chaîne de repli que _shared/billing/featureBilling.ts (projet sur JWT Signing Keys : nouvelles clés d'abord).
const CLE_PUBLIQUE = premiereCleJson(env('SUPABASE_PUBLISHABLE_KEYS')) ?? env('SUPABASE_ANON_KEY') ?? env('SUPABASE_PUBLISHABLE_KEY') ?? '';
const CLE_SERVEUR = premiereCleJson(env('SUPABASE_SECRET_KEYS')) ?? env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SERVICE_ROLE_KEY') ?? '';

const refus = (s: number, code: string, message: string) => repondre({ statutHttp: s, corps: { ok: false, code, message } });

Deno.serve(async (req: Request) => {
  await assurerGrilleServeur(); // TARIFS-ADMIN : prix en vigueur = grille active publiée depuis l'administration
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+\.\S+\.\S+$/.test(auth)) return refus(401, 'non_authentifie', 'Authentification requise.');
  const secret = env('RENDU_DEVIS_SECRET') ?? '';
  if (!SUPABASE_URL || !CLE_PUBLIQUE || !CLE_SERVEUR || secret.length < 16) {
    return refus(503, 'indisponible', 'La commande d’images n’est pas encore ouverte.');
  }
  const utilisateur = createClient(SUPABASE_URL, CLE_PUBLIQUE, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await utilisateur.auth.getUser();
  if (error || !data?.user?.id) return refus(401, 'non_authentifie', 'Session invalide ou expirée.');
  const serveur = createClient(SUPABASE_URL, CLE_SERVEUR, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    return await traiterCommandeImageVerrouillee(req, data.user.id, {
      port: portCommandesSupabase(utilisateur, serveur),
      executeurs: {
        pc_albe: new ExecuteurPcAlbe(portFileStudioSupabase(utilisateur)),
        // IMAGES-2 : la machine louée reçoit des URL signées de dépôt (aucun secret Supabase chez elle).
        // IMAGES-3 : + capacité de renouvellement des URL de dépôt (2 h chez Supabase) auprès de commande-image-depot-v1.
        runpod: new ExecuteurRunPod(configRunPodDepuis(env), fetch, preparerDepotsSupabase(serveur),
          preparerRenouvellement(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/commande-image-depot-v1`, secret)),
      },
      executeurSouhaite: env('RENDU_EXECUTEUR'),
      secretDevis: secret,
      maintenant: () => Date.now(),
      // MISSION-IMAGES-1 (éteints : bons et film payant refusés, comportement d'avant pour tout le reste).
      bonsActifs: rendusMaquetteActifs(lireEnv), filmPayant: filmMaquettePayant(lireEnv), exigerQualiteFilm: filmQualiteExigeeServeur(lireEnv),
    }, { comptesEssai: lireComptesEssai(env('RENDU_COMMANDES_ESSAI')) }); // IMAGES-4 : statut M14 lu dans le catalogue
  } catch (e) {
    console.error('[commande-image-v1] erreur', e instanceof Error ? e.message : String(e));
    return refus(500, 'erreur_interne', 'La commande n’a pas pu être traitée : réessayez dans un instant.');
  }
});
