// supabase/functions/relire-plan-v1/index.ts
// =============================================================================
// relire-plan-v1 — point d'entrée Deno (RELECTURE-PLANS-1). Logique : handler.ts ; module pur : _shared/plans/relecture.ts.
//
// AUTH : JWT d'un utilisateur connecté OBLIGATOIRE — verify_jwt = true (config.toml) ET identifierAppelant(['utilisateur'])
// (_shared/auth/appelant.ts : vérifié auprès de GoTrue ; la clé anon n'est PAS un utilisateur, elle est refusée).
// JETONS : RPC copilot_reserve_credits / copilot_settle_credits / copilot_refund_credits avec la clé de service, comme
// copilot-chat (ces RPC ne sont exécutables que par service_role, migration 20261021_garde_rpc_credits.sql) ; l'utilisateur
// débité est TOUJOURS celui du JWT vérifié, jamais une valeur du corps.
// MODÈLE : COPILOT_MODEL_SONNET, sinon le modèle Sonnet du chat (modelesDesPaliers : ANTHROPIC_MODEL, puis claude-sonnet-4-6).
// SECRET : ANTHROPIC_API_KEY (existant). Aucun secret n'est journalisé.
// MÉMOIRE (RELECTURE-PLANS-2) : table public.plan_relectures (migration 20261203100000_plan_relectures.sql), lue et
// écrite avec la clé de service, TOUJOURS filtrée sur l'utilisateur du JWT vérifié. Table absente : pas de mémoire
// (la relecture marche comme avant).
// =============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { identifierAppelant, reponseNonAutorise } from '../_shared/auth/appelant.ts';
import { modelesDesPaliers } from '../_shared/registre/tarifs.ts';
import { CORS, traiterRelecture, type LigneRelecture, type ResultatReservation } from './handler.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const MODELE = Deno.env.get('COPILOT_MODEL_SONNET') ?? modelesDesPaliers((k) => Deno.env.get(k)).sonnet;

function premiereCleJson(brut: string): string | null {
  try {
    const p = JSON.parse(brut);
    if (typeof p === 'string') return p;
    if (p && typeof p === 'object') { const v = Object.values(p).find((x) => typeof x === 'string'); return (v as string) ?? null; }
  } catch { /* valeur brute */ }
  return brut || null;
}
const cleService = () => premiereCleJson(env('SUPABASE_SECRET_KEYS')) ?? (env('SUPABASE_SERVICE_ROLE_KEY') || env('SERVICE_ROLE_KEY'));
const clePublique = () => premiereCleJson(env('SUPABASE_PUBLISHABLE_KEYS')) ?? (env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY'));

function refus(statut: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ ok: false, code, message }), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const appelant = await identifierAppelant(req, ['utilisateur']);
  if (!appelant || appelant.type !== 'utilisateur') return reponseNonAutorise(CORS);
  const url = env('SUPABASE_URL'), service = cleService(), publique = clePublique(), cleIA = env('ANTHROPIC_API_KEY');
  if (!url || !service || !publique || !cleIA) return refus(500, 'configuration', 'Service de relecture indisponible.');
  const userId = appelant.userId;
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const utilisateur = createClient(url, publique, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    return await traiterRelecture(req, {
      userId,
      modele: MODELE,
      // LECTURE-PLANS-16 : relecture par tuiles DÉSACTIVÉE par défaut (décision d'Albé du 09/12) ; activée seulement par
      // le secret RELECTURE_TUILES_ACTIVE=1 (non posé).
      tuilesActives: env('RELECTURE_TUILES_ACTIVE') === '1',
      reserver: async ({ montant, raison, conversationId }): Promise<ResultatReservation> => {
        const { data, error } = await admin.rpc('copilot_reserve_credits', { p_user_id: userId, p_amount: montant, p_reason: raison, p_conversation_id: conversationId });
        if (error) {
          if (String(error.message ?? '').includes('INSUFFICIENT_CREDITS')) {
            const { data: c } = await admin.from('credit_accounts').select('current_credits').eq('user_id', userId).maybeSingle();
            return { ok: false, code: 'solde_insuffisant', solde: typeof c?.current_credits === 'number' ? c.current_credits : null };
          }
          return { ok: false, code: 'erreur', message: error.message ?? 'réservation refusée' };
        }
        const ligne = Array.isArray(data) ? data[0] : data;
        if (!ligne?.reservation_id) return { ok: false, code: 'erreur', message: 'réponse de réservation invalide' };
        return { ok: true, reservationId: ligne.reservation_id, solde: typeof ligne.remaining_balance === 'number' ? ligne.remaining_balance : null };
      },
      regler: async ({ reservationId, montant, metadata }) => {
        const { error } = await admin.rpc('copilot_settle_credits', { p_user_id: userId, p_reservation_id: reservationId, p_message_id: null, p_metadata: metadata, p_final_amount: montant });
        if (error) throw new Error(error.message);
      },
      rembourser: async ({ reservationId, raison }) => {
        const { error } = await admin.rpc('copilot_refund_credits', { p_user_id: userId, p_reservation_id: reservationId, p_reason: raison });
        if (error) throw new Error(error.message);
      },
      appelerAnthropic: async (corps) => {
        const r = await fetch(ANTHROPIC_API_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': cleIA, 'anthropic-version': ANTHROPIC_VERSION },
          body: JSON.stringify(corps),
          signal: AbortSignal.timeout(120_000),
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      memoire: {
        chercher: async ({ pieceJointe, page, empreinte }) => {
          const { data, error } = await admin.from('plan_relectures')
            .select('id, page, relecture, decisions, application, cout_jetons, cout_jetons_reserves, cout_eur_ht, modele, cree_le')
            .eq('user_id', userId).eq('piece_jointe', pieceJointe).eq('page', page).eq('empreinte_plan', empreinte)
            .order('cree_le', { ascending: false }).limit(1).maybeSingle();
          if (error) throw new Error(error.message);
          return (data as LigneRelecture | null) ?? null;
        },
        enregistrer: async (r) => {
          const { data, error } = await admin.from('plan_relectures').insert({
            user_id: userId, piece_jointe: r.pieceJointe, page: r.page, niveau_id: r.niveauId, empreinte_plan: r.empreinte,
            conversation_id: r.conversationId, appel_id: r.appelId, version: r.relecture.version, relecture: r.relecture,
            cout_jetons: r.coutJetons, cout_jetons_reserves: r.coutJetonsReserves, cout_eur_ht: r.coutEurHT,
            jetons_entree: r.jetonsEntree, jetons_sortie: r.jetonsSortie, modele: r.modele,
          }).select('id, cree_le').single();
          if (error || !data) throw new Error(error?.message ?? 'insertion refusée');
          return { id: String(data.id), cree_le: String(data.cree_le) };
        },
      },
      conversationDeLAppelant: async (id) => {
        const { data } = await utilisateur.from('copilot_conversations').select('id').eq('id', id).maybeSingle();
        return Boolean(data?.id);
      },
    });
  } catch (e) {
    console.error('[relire-plan-v1] erreur', e instanceof Error ? e.message : String(e));
    return refus(500, 'erreur_interne', 'La relecture n’a pas pu être faite (erreur interne).');
  }
});
