// supabase/functions/import-plans-v1/tests/lecture-site-3-escaliers.test.ts
// LECTURE-SITE-3 — paquet importPlans du Studio lecture-integration-5 (LECTURE-ESCALIERS-1) côté site :
//   · un DXF portant une volée d'escalier dessinée (nez de marche, limons, flèche) est lu par le paquet : le niveau porte
//     le champ FACULTATIF `escaliers` (format mimmoza.plan-reconnu.escalier/1) ;
//   · le contrat de la lecture navigateur (`erreursPlanReconnu`) l'ACCEPTE, et en contrôle désormais la forme ;
//   · la carte du chat (donneesCarte du paquet → validerCartePlan du site) reste valide ;
//   · un plan sans escalier ne porte PAS le champ et reste recevable (rétrocompatibilité).
// DXF SYNTHÉTIQUE écrit ici ; aucun réseau, aucune dépense.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { erreursPlanReconnu } from '../../_shared/plansNavigateur/contrat.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';

const P = paquet as any;

/** DXF minimal en mètres : murs d'une maison 10 × 8 m ; avec `escalier`, une volée 1,1 × 2 m (8 girons de 0,25 m, montée +y). */
function dxfMaison(escalier: boolean): Uint8Array {
  const L: string[] = [];
  const g = (c: number, v: string | number): void => { L.push(String(c), String(v)); };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1015'); g(9, '$INSUNITS'); g(70, 6); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  let h = 0x100;
  const ligne = (c: string, x0: number, y0: number, x1: number, y1: number): void => {
    g(0, 'LINE'); g(5, (h++).toString(16).toUpperCase()); g(8, c); g(10, x0); g(20, y0); g(11, x1); g(21, y1);
  };
  const poly = (c: string, pts: [number, number][], ferme: boolean): void => {
    g(0, 'LWPOLYLINE'); g(5, (h++).toString(16).toUpperCase()); g(8, c); g(90, pts.length); g(70, ferme ? 1 : 0);
    for (const [x, y] of pts) { g(10, x); g(20, y); }
  };
  poly('A-MUR', [[0, 0], [10, 0], [10, 8], [0, 8]], true);
  poly('A-MUR', [[0.2, 0.2], [9.8, 0.2], [9.8, 7.8], [0.2, 7.8]], true);
  if (escalier) {
    const x0 = 2, x1 = 3.1, y0 = 2, y1 = 4;
    ligne('A-ESCALIER', x0, y0, x0, y1); ligne('A-ESCALIER', x1, y0, x1, y1);        // limons
    ligne('A-ESCALIER', x0, y0, x1, y0); ligne('A-ESCALIER', x0, y1, x1, y1);        // départ, arrivée
    for (let i = 1; i < 8; i++) ligne('A-ESCALIER', x0, y0 + i * 0.25, x1, y0 + i * 0.25); // nez de marche
    poly('A-ESCALIER', [[2.55, 2.1], [2.55, 3.9]], false);                         // flèche de montée
    poly('A-ESCALIER', [[2.4, 3.65], [2.55, 3.9], [2.7, 3.65]], false);
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}

const lire = async (escalier: boolean): Promise<any> =>
  JSON.parse(JSON.stringify(await P.analyserPlan({ nom: escalier ? 'maison-escalier.dxf' : 'maison.dxf', octets: dxfMaison(escalier) })));

Deno.test('LECTURE-SITE-3 — volée d\'escalier lue par le paquet du site, ACCEPTÉE par erreursPlanReconnu, carte valide', async () => {
  na.equal(P.ESCALIERS_PLAN_VERSION, 'mimmoza.plan-reconnu.escalier/1');
  const plan = await lire(true);
  na.equal(plan.version, 'mimmoza.plan-reconnu/1');
  na.equal(plan.niveaux.length, 1);
  const esc = plan.niveaux[0].escaliers;
  na.ok(Array.isArray(esc) && esc.length === 1, 'une volée reconnue');
  const e = esc[0];
  na.equal(e.version, 'mimmoza.plan-reconnu.escalier/1');
  na.deepEqual(e.depart, { x: 2.55, y: 2 });
  na.deepEqual(e.montee, { x: 0, y: 1 });
  na.equal(e.sens.nature, 'lu');
  na.equal(e.largeur.valeur, 1.1);
  na.equal(e.longueur.valeur, 2);
  na.equal(e.marches.valeur, 8);
  na.equal(e.giron.valeur, 0.25);
  na.equal(e.forme.valeur, 'droite');
  na.equal(e.forme.nature, 'hypothese');
  na.equal(e.emprise.length, 4);
  na.ok(e.confiance > 0 && e.confiance <= 1);
  na.deepEqual(erreursPlanReconnu(plan), []);
  const carte = validerCartePlan(P.donneesCarte(plan));
  na.ok(carte, 'carte du plan valide malgré le champ escaliers');
});

Deno.test('LECTURE-SITE-3 — plan sans escalier : champ ABSENT, plan recevable (rétrocompatibilité)', async () => {
  const plan = await lire(false);
  na.equal(plan.niveaux.length, 1);
  na.equal('escaliers' in plan.niveaux[0], false);
  na.deepEqual(erreursPlanReconnu(plan), []);
  na.ok(validerCartePlan(P.donneesCarte(plan)));
});

Deno.test('LECTURE-SITE-3 — erreursPlanReconnu : escaliers de forme inattendue refusés, formes du format acceptées', async () => {
  const plan = await lire(true);
  const avec = (modif: (e: any) => any): any => ({ ...plan, niveaux: [{ ...plan.niveaux[0], escaliers: [modif({ ...plan.niveaux[0].escaliers[0] })] }] });
  const MSG = 'niveau 1 : escaliers inattendus';
  for (const forme of ['quart-tournant', 'demi-tournant', 'helicoidale']) {
    na.deepEqual(erreursPlanReconnu(avec((e) => ({ ...e, forme: { ...e.forme, valeur: forme, nature: 'deduit' } }))), [], forme);
  }
  na.deepEqual(erreursPlanReconnu(avec((e) => ({ ...e, forme: { ...e.forme, valeur: null } }))), [], 'forme indéterminée (null)');
  na.ok(erreursPlanReconnu(avec((e) => ({ ...e, forme: { ...e.forme, valeur: 'spirale' } }))).includes(MSG));
  na.ok(erreursPlanReconnu(avec((e) => ({ ...e, version: 'autre/1' }))).includes(MSG));
  na.ok(erreursPlanReconnu(avec((e) => ({ ...e, confiance: 2 }))).includes(MSG));
  na.ok(erreursPlanReconnu(avec((e) => ({ ...e, depart: { x: 'a', y: 0 } }))).includes(MSG));
  na.ok(erreursPlanReconnu(avec((e) => ({ ...e, sens: { nature: 'certain', source: 'x' } }))).includes(MSG));
  na.ok(erreursPlanReconnu(avec((e) => ({ ...e, voleesLiees: [1] }))).includes(MSG));
  na.ok(erreursPlanReconnu({ ...plan, niveaux: [{ ...plan.niveaux[0], escaliers: 'aucun' }] }).includes(MSG));
});
