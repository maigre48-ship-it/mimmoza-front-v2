// supabase/functions/copilot-chat/agent/bilan2-projet-bilan.test.ts
// BILAN-2 (02/12/2026) — projet_bilan suit les règles du bilan programme (_shared/finance/bilan/programme.ts) :
// prix de vente TTC par défaut et converti, SHAB = SDP × 0,85 [H], régime d'acquisition du promoteur, TA + RAP 2026,
// LLS sans prix = bloquant ; « a_citer » arrondi comme le moteur (demi-euro éloigné de zéro).
// Cas de production du 02/12 (Ascain) avec des données SYNTHÉTIQUES pour l'étude (aucune étude réelle lue).
// Deno : deno test --no-lock --no-check -A supabase/functions/copilot-chat/agent/bilan2-projet-bilan.test.ts
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties d'outils dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { euros, executerProjetBilan } from './projet-contexte.ts';

const deps = { etudeRecente: () => Promise.resolve(null), etudeParId: () => Promise.resolve(null), preparation: () => Promise.resolve(null) };
const ASCAIN = { sdp_m2: 350, prix_vente_eur_m2: 5500, prix_foncier_eur: 500100, cout_travaux_eur_m2_sdp: 2145 };

Deno.test('BILAN-2 — a_citer : demi-euro éloigné de zéro, comme le moteur', () => {
  na.equal(euros(-2.5), '-3 €');
  na.equal(euros(2.5), '3 €');
  na.equal(euros(-11683.33), '-11 683 €');
  na.equal(euros(-0.4), '0 €');
});

Deno.test('BILAN-2 — projet_bilan, cas Ascain : prix TTC converti, SHAB 297,5 m², régime promoteur, TA au barème, question TTC', async () => {
  const r = await executerProjetBilan({ hypotheses: ASCAIN }, deps, { projetId: null });
  na.equal(r.status, 'ok');
  const d = r.data as any;
  na.equal(d.hypotheses.find((x: any) => x.cle === 'surface_vendue_m2').valeur, 297.5);
  na.equal(d.indicateurs.ca_ht_eur.valeur, 1363541.67);              // 297,5 × 5 500 / 1,2
  na.equal(d.a_citer['indicateurs.ca_ht_eur'], '1 363 542 €');
  na.equal(d.indicateurs.total_foncier_eur.valeur, 505226);            // 500 100 + 1 % + 125 € de droit fixe
  na.match(d.question_unique, /5 500 €\/m² est-il TTC/);
  na.ok(d.hypotheses_programme.some((x: string) => /Droit fixe/.test(x) && /1594-0 G A/.test(x)));
  na.ok(d.hypotheses_programme.some((x: string) => /Valeur forfaitaire 2026/.test(x) && /892/.test(x)));
  na.match(r.message ?? '', /TTC et converti en HT/);
});

Deno.test('BILAN-2 — projet_bilan : base HT dite, aucune question TTC ; LLS sans prix = bloquant avec le prix d’équilibre', async () => {
  const ht = await executerProjetBilan({ hypotheses: { ...ASCAIN, base_prix_vente: 'HT' } }, deps, { projetId: null });
  na.equal((ht.data as any).indicateurs.ca_ht_eur.valeur, 1636250);
  na.doesNotMatch((ht.data as any).question_unique, /TTC/);
  const lls = await executerProjetBilan({ hypotheses: { ...ASCAIN, part_lls_pct: 60 } }, deps, { projetId: null });
  na.equal(lls.status, 'incomplet');
  const b = (lls.data as any).bloquant_lls;
  na.equal(b.logements_lls, 3);
  na.ok(b.prix_lls_equilibre_m2_ht_eur > 0);
  na.match((lls.data as any).question_unique, /bailleur social/);
  na.equal((lls.data as any).indicateurs, undefined);
});

Deno.test('BILAN-2 — projet_bilan appelé SANS hypothèses (02/12, production) : le message demande de rappeler l’outil avec les valeurs déjà données', async () => {
  const r = await executerProjetBilan({}, deps, { projetId: null });
  na.equal(r.status, 'incomplet');
  na.match(r.message ?? '', /rappelle projet_bilan en les passant dans « hypotheses »/);
});
