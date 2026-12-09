// supabase/functions/couts-renovation-v1/index.ts
// =============================================================
// Mimmoza — Coûts de RÉNOVATION (barème hypothèse, poste par poste)
// BILAN-INDICES-2 : le calcul est dans calcul.ts, sur le BARÈME UNIQUE
// (_shared/finance/marchand/travaux/bareme.ts), partagé avec le simulateur de travaux et le bilan marchand.
// Pendant de couts-construction-v1, mais pour le bâti EXISTANT.
//
// Calcul 100 % DÉTERMINISTE : le LLM lit l'état sur les photos et
// transmet la liste des postes + quantités ; cette fonction applique
// les ratios du barème et renvoie une décomposition chiffrée. Aucun
// accès externe, barème statique (à recalibrer périodiquement).
//
// Contrat de sortie (aligné sur couts-construction-v1) :
//   { status: 'ok' | 'no_data' | 'error', summary, stats, source }
//   - ok      : chiffrage produit
//   - no_data : rien de chiffrable (aucun poste reconnu, ni niveau global)
//   - error   : entrée illisible
//
// Secret d'activation côté copilot-chat : COPILOT_FN_COUTS_RENOVATION
// =============================================================

import { compute } from './calcul.ts';
import type { Body } from './calcul.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ status: 'error', summary: 'POST only' }), {
      status: 405, headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  try {
    const body = (await req.json()) as Body;
    const out = compute(body ?? {});
    return new Response(JSON.stringify(out), {
      status: 200, headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    // Entrée illisible : on renvoie 200 + status:'error' pour un traitement propre côté copilot.
    return new Response(JSON.stringify({
      status: 'error',
      summary: `Entrée illisible : ${e instanceof Error ? e.message : String(e)}`,
    }), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
