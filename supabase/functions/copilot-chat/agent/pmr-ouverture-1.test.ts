// supabase/functions/copilot-chat/agent/pmr-ouverture-1.test.ts — PMR-OUVERTURE-1 (26/12/2026) : relecture de M11
// (fondations : arrêté du 22/07/2020 et loi ELAN, qui visent les constructions de deux logements au plus) et de M10
// (hauteur de marche au millimètre). Entrées SYNTHÉTIQUES, aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { fondationSuggeree } from './mission-bim-maquette.ts';
import { controlerPmr } from '../../_shared/plans/pmr/controlePmr.ts';
import { lirePropositionMission } from '../../../../src/lib/maquette3d/convergence.ts';
import { dossierDepuisProposition } from '../../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { propositionEssai } from '../../_shared/permis/__fixtures__/propositionEssai.ts';

test('M11, argiles : ancrages de l’arrêté du 22/07/2020 présentés comme ordre de grandeur, champ (deux logements au plus) dit', () => {
  for (const argiles of ['moyen', 'fort'] as const) {
    const t = fondationSuggeree({ argiles, sismicite: 3 }, 120).points.join('\n');
    assert.match(t, /profondeur (d’ancrage )?fixée par l’étude G2/, argiles);
    assert.match(t, /à titre d’ordre de grandeur seulement/, argiles);
    assert.match(t, /arrêté du 22 juillet 2020, qui vise les constructions de deux logements au plus et non un collectif/, argiles);
    assert.match(t, argiles === 'moyen' ? /0,80 m/ : /1,20 m/);
    assert.doesNotMatch(t, /pour une maison individuelle, les techniques particulières fixent/);
    // Loi ELAN : obligation du VENDEUR (étude préalable G1) ; obligations de construction : deux logements au plus.
    assert.match(t, /loi ELAN \(2018, art\. 68\) impose au vendeur d’un terrain non bâti constructible une étude géotechnique préalable \(G1\)/);
    assert.match(t, /visent les immeubles de deux logements au plus — pour un collectif, l’étude G2 reste indispensable/);
  }
  assert.doesNotMatch(fondationSuggeree({ argiles: 'faible', sismicite: 2 }, 120).points.join('\n'), /ELAN|22 juillet 2020/);
});

test('M10 : hauteur de marche au millimètre (16,9 cm, pas « 17 cm » qui se lit comme le maximum)', () => {
  const r = dossierDepuisProposition(lirePropositionMission(propositionEssai())!, { emisLe: '2026-12-26' });
  if (!r.ok) throw new Error(r.raison);
  const c = controlerPmr({ maquette: r.dossier.maquette, hauteurEtageM: r.dossier.bilan.hauteur_etage_m });
  const p = c.points.find((x) => x.id === 'escalier_contremarche')!;
  assert.equal(p.mesure, '16,9 cm (2,70 m d’étage ÷ 16 marches)');
  assert.equal(p.statut, 'conforme');
  assert.equal(c.compte.non_conforme, 0, 'chambre accessible « économe » par défaut');
});
