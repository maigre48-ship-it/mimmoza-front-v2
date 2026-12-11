// supabase/functions/admin-tarifs-v1/index.ts
// =============================================================================
// TARIFS-ADMIN (11/12/2026) — publier une nouvelle grille de prix, ou réactiver une grille précédente, depuis
// Administration › Tarifs. Réservé aux administrateurs (RPC is_current_user_admin avec le jeton de l'appelant) ;
// l'écriture passe par les fonctions SQL billing_publier_grille / billing_reactiver_grille (clé de service).
// POST { action: 'publier', version_attendue, changements: [{ genre, code, prix }] }
// POST { action: 'reactiver', version_attendue, version }
// POST { action: 'etat_stripe' } · POST { action: 'resynchroniser_stripe' }   (STRIPE-TARIFS-1)
// STRIPE-TARIFS-1 : après chaque publication / réactivation réussie, les prix Stripe (abonnements, packs de jetons)
// sont synchronisés (_shared/billing/syncStripe.ts) — sans jamais bloquer la publication. Clé : STRIPE_SECRET_KEY
// (absente → état « non configuré »). Journal : table billing_stripe_synchro (migration 20261211190000).
// Déploiement : supabase functions deploy admin-tarifs-v1 --project-ref fwvrqngbafqdaekbdfnm
// =============================================================================

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { ErreurTarifs, traiter, type PortTarifs } from './logique.ts';
import type { LigneServeur } from '../_shared/billing/grilleDynamique.ts';
import { clientStripeDepuisEnvironnement } from '../_shared/billing/clientStripeHttp.ts';
import type { RapportSynchro } from '../_shared/billing/syncStripe.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function premiereCle(brut: string | undefined): string | null {
  if (!brut) return null;
  try {
    const v: unknown = JSON.parse(brut);
    if (v && typeof v === 'object') return Object.values(v).find((x): x is string => typeof x === 'string' && !!x) ?? null;
  } catch { /* variable ordinaire */ }
  return null;
}

async function exigerAdmin(req: Request): Promise<{ auteur: string; db: SupabaseClient }> {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) throw new ErreurTarifs('UNAUTHENTICATED', 'Session requise.', 401);
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const publique = premiereCle(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'))
    ?? Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '';
  const secrete = premiereCle(Deno.env.get('SUPABASE_SECRET_KEYS'))
    ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY') ?? '';
  if (!url || !publique || !secrete) throw new ErreurTarifs('CONFIG', 'Configuration Supabase manquante.', 500);
  const utilisateur = createClient(url, publique, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await utilisateur.auth.getUser();
  if (eu || !u.user) throw new ErreurTarifs('UNAUTHENTICATED', 'Session invalide.', 401);
  const { data: admin, error: ea } = await utilisateur.rpc('is_current_user_admin');
  if (ea) throw new ErreurTarifs('ADMIN_CHECK_FAILED', 'Vérification administrateur impossible.', 500);
  if (admin !== true) throw new ErreurTarifs('FORBIDDEN', 'Accès réservé aux administrateurs.', 403);
  return { auteur: u.user.id, db: createClient(url, secrete, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

function port(db: SupabaseClient): PortTarifs {
  const verifier = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) {
      if (/GRILLE_CHANGEE/.test(r.error.message)) throw new ErreurTarifs('GRILLE_CHANGEE', 'La grille active a changé entre-temps : rechargez la page.', 409);
      throw new ErreurTarifs('BASE', r.error.message, 500);
    }
    return r.data;
  };
  return {
    async versionActive() {
      const d = verifier(await db.from('billing_catalogue_versions').select('version_grille,empreinte').eq('active', true).maybeSingle());
      return d ? { version: d.version_grille as string, empreinte: d.empreinte as string } : null;
    },
    async versions() {
      const d = verifier(await db.from('billing_catalogue_versions').select('version_grille,empreinte'));
      return (d ?? []).map((v) => ({ version: v.version_grille as string, empreinte: v.empreinte as string }));
    },
    async lignes(version) {
      return verifier(await db.from('billing_catalogue').select('genre,code,libelle,prix_ht_eur,prix_jetons,jetons_credites,statut_offre,details').eq('version_grille', version)) as LigneServeur[];
    },
    async publier(p) {
      verifier(await db.rpc('billing_publier_grille', {
        p_version: p.version, p_empreinte: p.empreinte, p_lignes: p.lignes, p_version_attendue: p.versionAttendue,
        p_auteur: p.auteur, p_changements: p.changements,
      }));
    },
    async reactiver(p) {
      verifier(await db.rpc('billing_reactiver_grille', { p_version: p.version, p_version_attendue: p.versionAttendue, p_auteur: p.auteur }));
    },
    // STRIPE-TARIFS-1 : journal des synchronisations Stripe (les erreurs sont rattrapées par logique.ts).
    async journaliserSynchro(r) {
      const { error } = await db.from('billing_stripe_synchro').insert({
        version_grille: r.version, declencheur: r.declencheur, etat: r.etat, verifies: r.verifies,
        crees: r.crees, archives: r.archives, erreurs: r.erreurs, message: r.message, auteur: r.auteur, cree_le: r.le,
      });
      if (error) throw new Error(error.message);
    },
    async derniereSynchro() {
      const { data, error } = await db.from('billing_stripe_synchro')
        .select('version_grille,declencheur,etat,verifies,crees,archives,erreurs,message,cree_le')
        .order('cree_le', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return {
        version: data.version_grille, declencheur: data.declencheur, etat: data.etat, verifies: data.verifies,
        crees: data.crees ?? [], archives: data.archives ?? [], erreurs: data.erreurs ?? [], message: data.message, le: data.cree_le,
      } as RapportSynchro;
    },
  };
}

const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'METHOD', message: 'POST attendu.' }, 405);
  try {
    const { auteur, db } = await exigerAdmin(req);
    const corps = await req.json().catch(() => null);
    return json(await traiter(corps, auteur, port(db), new Date(), clientStripeDepuisEnvironnement()));
  } catch (e) {
    if (e instanceof ErreurTarifs) return json({ ok: false, code: e.code, message: e.message }, e.statut);
    console.error('[admin-tarifs-v1]', e);
    return json({ ok: false, code: 'ERREUR', message: 'Erreur inattendue.' }, 500);
  }
});
