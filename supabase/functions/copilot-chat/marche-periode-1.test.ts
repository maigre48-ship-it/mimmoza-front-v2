// supabase/functions/copilot-chat/marche-periode-1.test.ts — MARCHE-PERIODE-1 (14/12/2026)
// Constat du 14/12 (Ascain) : « Période exacte : non fournie dans la sortie tronquée ». Le résumé de get_etude_marche
// (summarizeMarketStudy) relaie désormais `core.dvf.periode_couverte` EN PREMIÈRE CLÉ de data (`periode_dvf`) :
//   · présent tel quel, même après etudeMarcheSegmentee (segments allumés) et clarifierSourcesMarche ;
//   · tient dans les 900 premiers caractères (PRIOR_RESULT_MAX_CHARS du rappel des outils au tour suivant) ;
//   · absent quand la fonction d'étude ne le fournit pas (interrupteur serveur éteint) : sortie d'avant, clé pour clé.
// SANS réseau : fetch simulé (market-study et geo.api).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//   --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/marche-periode-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
D.env.set('COPILOT_FN_MARKET', 'market-study-investisseur-v1');
D.env.set('SUPABASE_URL', 'https://fictif.supabase.co');
D.env.set('SUPABASE_SERVICE_ROLE_KEY', 'cle-fictive');
D.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS');
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

/** Valeurs relues en base le 14/12 (Ascain 64/65, 24 mois, filtre 500–25 000 €/m²) : 128 ventes, médiane 4 931 €/m². */
const PERIODE = {
  libelle: 'ventes DVF du 15/01/2025 au 26/06/2026 (fenêtre : 24 derniers mois ; base DVF à jour au 30/06/2026)',
  du: '2025-01-15', au: '2026-06-26', base_a_jour_au: '2026-06-30', source: 'ventes_retenues',
};
function reponseMarket(avecPeriode: boolean) {
  return {
    success: true,
    meta: {
      commune_nom: 'Ascain', commune_insee: '64065', departement: '64', project_type: 'logement', project_type_label: 'Logement', radius_km: 5,
      // Bloc réel volumineux (≈ 2 Ko) : c'est lui qui repoussait le DVF au-delà des 900 caractères du rappel.
      perimetres: { dvf: 'commune 64065', insee: 'commune (code INSEE)', bpe: 'commune (filtre depcom) — PAS un rayon', transport: 'x'.repeat(400), avertissement: 'y'.repeat(600) },
    },
    core: {
      dvf: {
        ...(avecPeriode ? { periode_couverte: PERIODE } : {}),
        nb_transactions: 128, prix_m2_median: 4931, prix_m2_moyen: 5100, prix_m2_min: 1200, prix_m2_max: 12000,
        evolution_prix_pct: null, coverage: 'ok', perimetre: 'commune', perimetre_label: 'commune 64065', nb_transactions_plafonne: false,
        fenetre_mois: 24, fenetre_label: '24 derniers mois', transactions: [],
      },
      insee: null, transport: null, bpe: null,
    },
    scores: { offre: 55, global: 60 },
    scoring_details: { explanation: 'z'.repeat(300) },
    insights: [{ type: 'neutral', category: 'dvf', message: '128 transactions DVF - Prix médian : 4 931 €/m²' }],
    warnings: [],
  };
}
async function etude(avecPeriode: boolean): Promise<any> {
  const avant = globalThis.fetch;
  globalThis.fetch = (async (url: any) => {
    const u = String(url);
    const json = (c: unknown) => new Response(JSON.stringify(c), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (u.includes('/functions/v1/market-study-investisseur-v1')) return json(reponseMarket(avecPeriode));
    if (u.includes('geo.api.gouv.fr')) {
      const rep = { code: '64065', nom: 'Ascain', codesPostaux: ['64310'], codeDepartement: '64', population: 4658 };
      return json(u.includes('/communes?') ? [rep] : rep);
    }
    return new Response('[]', { status: 404 });
  }) as typeof fetch;
  try { return await index.toolEtudeMarche({ commune_insee: '64065', project_type: 'logement' }, {}); } finally { globalThis.fetch = avant; }
}
/** Même coupe que compactJson(row.tool_output, PRIOR_RESULT_MAX_CHARS = 900) du rappel des outils. */
const rappel = (sortie: unknown) => JSON.stringify(sortie).slice(0, 900);

Deno.test('periode_couverte fournie : periode_dvf est la PREMIÈRE clé du résumé, et tient dans le rappel de 900 caractères', async () => {
  const s = await etude(true);
  na.equal(s.status, 'ok');
  na.equal(Object.keys(s.data)[0], 'periode_dvf');
  na.deepEqual(s.data.periode_dvf, { libelle: PERIODE.libelle, du: '2025-01-15', au: '2026-06-26', base_a_jour_au: '2026-06-30' });
  na.ok(rappel(s).includes(PERIODE.libelle), 'libellé de période coupé par le rappel');
  // Le reste du résumé est inchangé (médiane, nombre de ventes).
  na.equal(s.data.marche_dvf.nb_transactions, 128);
  na.equal(s.data.marche_dvf.prix_m2_median, 4931);
});

Deno.test('segments allumés à l’appel : periode_dvf survit à etudeMarcheSegmentee (marche_dvf reconstruit) et reste en tête', async () => {
  D.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', 'actif');
  try {
    const s = await etude(true);
    na.equal(Object.keys(s.data)[0], 'periode_dvf');
    na.equal(s.data.periode_dvf.libelle, PERIODE.libelle);
    na.ok(rappel(s).includes(PERIODE.libelle));
  } finally { D.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); }
});

Deno.test('sans periode_couverte (fonction d’étude éteinte ou non redéployée) : aucune clé ajoutée, première clé d’avant', async () => {
  const s = await etude(false);
  na.equal('periode_dvf' in s.data, false);
  na.equal(Object.keys(s.data)[0], 'convention_scores');
});
