// supabase/functions/mission-plans-v1/planches-cpu-1.test.ts — PLANCHES-CPU-1 (26/12/2026)
// Incident du 26/12 09:29 UTC (mission Ascain, 2 parcelles, 3 bâtiments, 12 logements) : 4 appels de mission-plans-v1
// coupés à « CPU Time exceeded » (HTTP 546). Cause mesurée : la recherche de pose de planPropose.ts (≈ 80 % du temps de
// chaque appel, quel que soit le livrable), et non la mise en page des planches. Correctif : distance au contour
// préparée et rejets 1-lipschitziens dans les deux directions — RÉSULTAT IDENTIQUE.
// Ce fichier vérifie : (1) fichiers et réponse identiques à l'octet à mep-61 (facf1dce) pour chaque livrable et chaque
// combinaison d'interrupteurs, (2) un temps de calcul borné (non-régression de performance, seuil large).
// Fixture SYNTHÉTIQUE (bande courbe, __fixtures__/bandeCourbe.ts) : aucun cadastre réel. Aucun réseau, dépôt simulé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { traiterPlans } from './logique.ts';
import { BANDE_COURBE } from '../../../src/lib/maquette3d-bim/__fixtures__/bandeCourbe.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const sha = (o: Uint8Array | string) => createHash('sha256').update(o).digest('hex').slice(0, 16);
const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const COMBINAISONS = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
const LIVRABLES = [['plans'], ['ifc'], ['structure'], ['chiffrage', 'dpgf']] as const;

async function appeler(livrables: readonly string[], env: Record<string, string>) {
  const depot: [string, string][] = [];
  const r = await traiterPlans(new Request('https://x/functions/v1/mission-plans-v1', {
    method: 'POST', headers: { authorization: 'Bearer cle' },
    body: JSON.stringify({ user_id: USER, proposition: BANDE_COURBE(), livrables, emis_le: '2026-12-26T09:29:00.000Z' }),
  }), { estService: () => true, deposer: async (c, o) => { depot.push([c.split('/').pop()!, sha(o)]); }, lire: (k) => env[k] });
  const j = await r.json();
  if (j.resultat) delete j.resultat.duree_ms; // seule valeur qui dépend de l'horloge
  return { status: r.status, empreintes: { reponse: sha(JSON.stringify(j)), ...Object.fromEntries(depot) } };
}
const interrupteurs = (redresser: number, iso: number, bim = true): Record<string, string> => ({
  ...(bim ? { COPILOT_MISSION_M09_IFC: 'actif', COPILOT_MISSION_M11_STRUCTURE: 'actif' } : {}),
  ...(redresser ? { COPILOT_PLANS_REDRESSES: 'actif' } : {}), ...(iso ? { COPILOT_PLANCHES_FORMAT_ISO: 'actif' } : {}),
});

/**
 * Empreintes (sha256, 16 premiers caractères) relevées UNE fois sur la branche mep-61 (facf1dce), AVANT le correctif :
 * corps de la réponse (sans duree_ms) et chaque fichier déposé. R = COPILOT_PLANS_REDRESSES, F = COPILOT_PLANCHES_FORMAT_ISO.
 */
const EMPREINTES_MEP61: Record<string, Record<string, string>> = {
  'R0F0:plans': { reponse: 'dcdf0c5de6f0b22d', 'plans-de-principe.pdf': 'fd3903c6150280d7', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': 'b7d63ae9daf9cf43', 'plan-R+1.svg': 'a655f0c10325aecd' },
  'R0F0:ifc': { reponse: '285cd3873103b1ed', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R0F0:structure': { reponse: '5335e5f38bb1c581' },
  'R0F0:chiffrage+dpgf': { reponse: 'f5ce15882e483d02', 'dpgf.xlsx': '80ba4555c51d4a66' },
  'R1F0:plans': { reponse: '21c1b54fc3b7c5e1', 'plans-de-principe.pdf': '5cdee87f29af8a19', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': '9af7a46633c26355', 'plan-R+1.svg': 'cf305d376eb4ad5e' },
  'R1F0:ifc': { reponse: '9e7a20d80de778d2', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R1F0:structure': { reponse: 'a47323c66a89ca10' },
  'R1F0:chiffrage+dpgf': { reponse: '4896c98e78927be0', 'dpgf.xlsx': '80ba4555c51d4a66' },
  'R0F1:plans': { reponse: '79bbb938f9da2551', 'plans-de-principe.pdf': 'd7cf40a2b0155004', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'cc3609c3657716d7', 'plan-R+1.svg': 'df6d9d6e21c08049' },
  'R0F1:ifc': { reponse: 'e7ca39cd6c684927', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R0F1:structure': { reponse: '7d224d27a58113bb' },
  'R0F1:chiffrage+dpgf': { reponse: 'a54b9c9e3bb680a4', 'dpgf.xlsx': '80ba4555c51d4a66' },
  'R1F1:plans': { reponse: '3637c75db14b9a2c', 'plans-de-principe.pdf': '80752c4ffe72e4e8', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'aba8a0a308d97c89', 'plan-R+1.svg': '1ead57ac8aa64117' },
  'R1F1:ifc': { reponse: '4b28bf43b0735972', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R1F1:structure': { reponse: '0200a1095dc09460' },
  'R1F1:chiffrage+dpgf': { reponse: 'f4ab8bd75dc2ae87', 'dpgf.xlsx': '80ba4555c51d4a66' },
};

test('PLANCHES-CPU-1 : réponse et fichiers identiques à l’octet à mep-61, pour chaque livrable et chaque combinaison d’interrupteurs', async () => {
  for (const [red, iso] of COMBINAISONS) {
    for (const liv of LIVRABLES) {
      const cle = `R${red}F${iso}:${liv.join('+')}`;
      const r = await appeler(liv, interrupteurs(red, iso));
      assert.equal(r.status, 200, cle);
      assert.deepEqual(r.empreintes, EMPREINTES_MEP61[cle], cle);
    }
  }
  // M09 / M11 éteints : `ifc` et `structure` ignorés, comme avant (400 « livrables absents »).
  for (const liv of [['ifc'], ['structure']]) assert.equal((await appeler(liv, interrupteurs(1, 1, false))).status, 400);
});

test('PLANCHES-CPU-1 : temps de calcul d’un appel borné (non-régression de performance)', async () => {
  // Mesuré sur la machine de test (2 cœurs) : mep-61 ≈ 2 400 à 2 900 ms de CPU par appel sur cette bande (coupé en
  // production à ≈ 2 s) ; après correctif ≈ 400 à 850 ms. Seuil LARGE (≈ 3 × la mesure à chaud) pour rester stable sous
  // charge, mais sous le temps d'avant : un retour de la recherche de pose d'avant le fait échouer.
  const env = interrupteurs(1, 1);
  await appeler(['plans'], env); // chauffe (compilation à la volée)
  let meilleur = Infinity;
  for (let i = 0; i < 2; i++) {
    const c0 = cpuMs();
    const r = await appeler(['plans'], env);
    meilleur = Math.min(meilleur, cpuMs() - c0);
    assert.equal(r.status, 200);
  }
  assert.ok(meilleur < 1500, `temps CPU d’un appel « plans » : ${Math.round(meilleur)} ms (seuil 1 500 ms)`);
});
