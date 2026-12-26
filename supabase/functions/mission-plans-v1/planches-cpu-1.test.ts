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
 * À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : chambre accessible « économe » par défaut — changent le plan du RDC (titres
 * « accessible PMR », cloisons des chambres de A01 / B01), le PDF qui le contient, l'IFC (noms d'espaces, GlobalId tirés
 * de l'empreinte), la DPGF (une ligne de plus dans la feuille Constats ; quantités et prix identiques), la réponse
 * (constats, empreinte ; structure : constat « panneau porté sur ses quatre côtés »). Plan de masse et R+1 : inchangés.
 * Valeurs d'avant : docs/mon-petit-promoteur/PMR-OUVERTURE-1.md.
 */
const EMPREINTES_MEP61: Record<string, Record<string, string>> = {
  'R0F0:plans': { reponse: '3ebae7b6b5f10cce', 'plans-de-principe.pdf': '557bca5352723db1', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': 'e675632d113a8396', 'plan-R+1.svg': 'a655f0c10325aecd' },
  'R0F0:ifc': { reponse: '9a4c4fc5498a9e23', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R0F0:structure': { reponse: '6d689882c33c0737' },
  'R0F0:chiffrage+dpgf': { reponse: '2cb01864c1cc03d3', 'dpgf.xlsx': '1134383d20bd6e85' },
  'R1F0:plans': { reponse: '80db8189a4e17428', 'plans-de-principe.pdf': '23850f02c9ca3829', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': '8aa69dfcd337f5d4', 'plan-R+1.svg': 'cf305d376eb4ad5e' },
  'R1F0:ifc': { reponse: '50041964712ffc1f', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R1F0:structure': { reponse: '4c7274d6688578e7' },
  'R1F0:chiffrage+dpgf': { reponse: '43a2fab4090d3b2d', 'dpgf.xlsx': '1134383d20bd6e85' },
  'R0F1:plans': { reponse: '5a7f50295c12bb4f', 'plans-de-principe.pdf': '20a3283921922baa', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'ad7f84d6d6e8b4e7', 'plan-R+1.svg': 'df6d9d6e21c08049' },
  'R0F1:ifc': { reponse: 'd1cebc4d61c5b759', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R0F1:structure': { reponse: '85777a2e59f6fc75' },
  'R0F1:chiffrage+dpgf': { reponse: '1c3df940bf5e02f0', 'dpgf.xlsx': '1134383d20bd6e85' },
  'R1F1:plans': { reponse: '8bed85638ef207de', 'plans-de-principe.pdf': 'ee75c7b8057ae811', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'cde7e83dbbb78caf', 'plan-R+1.svg': '1ead57ac8aa64117' },
  'R1F1:ifc': { reponse: '8c510e75ce04b9b0', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R1F1:structure': { reponse: 'cb10026df2260758' },
  'R1F1:chiffrage+dpgf': { reponse: '50566e19817f16af', 'dpgf.xlsx': '1134383d20bd6e85' },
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
