// supabase/functions/import-plans-v1/tests/lecture-integration-1.test.ts
// LECTURE-INTEGRATION-1 — paquet importPlans régénéré (Studio lecture-integration-1) côté site :
//   · un DXF de PLAN DE MASSE (LECTURE-PLANS-19) est lu par le paquet : planche « plan-de-masse », `denominateur: null` ;
//   · le contrat de la lecture navigateur (`erreursPlanReconnu`) l'ACCEPTE, et contrôle désormais la forme de la planche
//     (dénominateur nul ou nombre) et de `hauteursNiveauxLues` (LECTURE-PLANS-13, facultatif) ;
//   · la carte du chat (donneesCarte du paquet → validerCartePlan du site) est valide pour ce plan de masse.
// DXF SYNTHÉTIQUE écrit ici ; aucun réseau, aucune dépense.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { erreursPlanReconnu } from '../../_shared/plansNavigateur/contrat.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';

const P = paquet as any;

/** DXF minimal (mètres) : périmètre, deux bâtiments sur le calque BATI, une parcelle, une voirie. */
function dxfMasse(): Uint8Array {
  const L: string[] = [];
  const g = (c: number, v: string | number): void => { L.push(String(c), String(v)); };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1015'); g(9, '$INSUNITS'); g(70, 6); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  let h = 0x100;
  const poly = (calque: string, pts: [number, number][]): void => {
    g(0, 'LWPOLYLINE'); g(5, (h++).toString(16).toUpperCase()); g(8, calque); g(90, pts.length); g(70, 1);
    for (const [x, y] of pts) { g(10, x); g(20, y); }
  };
  const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  poly('PERIMETRE', rect(0, 0, 100, 60));
  poly('CADASTRE', rect(0, 0, 50, 60));
  poly('BATI', rect(10, 10, 30, 25));
  poly('BATI', rect(60, 20, 85, 40));
  poly('VOIRIE', rect(0, -10, 100, -2));
  g(0, 'ENDSEC'); g(0, 'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}

Deno.test('LECTURE-INTEGRATION-1 — plan de masse DXF : lu par le paquet, denominateur null ACCEPTÉ par erreursPlanReconnu, carte valide', async () => {
  const plan = JSON.parse(JSON.stringify(await P.analyserPlan({ nom: 'operation-plan-de-masse.dxf', octets: dxfMasse() })));
  na.equal(plan.statut, 'exploitable');
  na.equal(plan.masse.planche.type, 'plan-de-masse');
  na.equal(plan.masse.planche.denominateur, null);
  na.deepEqual(plan.masse.emprises.map((e: any) => Math.round(e.surface.valeur)).sort((a: number, b: number) => b - a), [500, 300]);
  na.deepEqual(erreursPlanReconnu(plan), []);
  const carte = validerCartePlan(P.donneesCarte(plan));
  na.ok(carte, 'carte du plan de masse valide');
  na.equal(carte!.masse?.emprises.length, 2);
});

Deno.test('LECTURE-INTEGRATION-1 — erreursPlanReconnu : planche et hauteursNiveauxLues de forme inattendue refusées', async () => {
  const plan = JSON.parse(JSON.stringify(await P.analyserPlan({ nom: 'operation-plan-de-masse.dxf', octets: dxfMasse() })));
  const faux1 = { ...plan, masse: { ...plan.masse, planche: { ...plan.masse.planche, denominateur: 'cinq cents' } } };
  na.ok(erreursPlanReconnu(faux1).includes('masse : planche inattendue'));
  const ok2 = { ...plan, hauteursNiveauxLues: { valeurs: [4.4, 4.4], source: 'façades / coupes' } };
  na.deepEqual(erreursPlanReconnu(ok2), []);
  const faux2 = { ...plan, hauteursNiveauxLues: { valeurs: [4.4, -1], source: 'x' } };
  na.ok(erreursPlanReconnu(faux2).includes('hauteursNiveauxLues : forme inattendue'));
});
