import { test } from 'node:test';
import { chargerWebIfcNode, octetsDe } from '../src/spaces/copilot/studio3d/visionneuseIfc/essaiIfc.aide.test.ts';
import { ifcSynthetique } from '../src/spaces/copilot/studio3d/visionneuseIfc/ifcSynthetique.aide.test.ts';
import { extraireMorceaux, bornes } from '../src/spaces/copilot/studio3d/visionneuseIfc/geometrie.ts';
import { idsElementsRattaches, lireMaquette } from '../src/spaces/copilot/studio3d/visionneuseIfc/lectureIfc.ts';
test('essai', async () => {
  const w = await chargerWebIfcNode(); if (!w) { console.log('PAS DE WEB-IFC'); return; }
  for (const unite of ['m', 'mm', 'ft'] as const) {
    const t = ifcSynthetique({ elements: 4, unite, horsStructure: 1 });
    const id = w.api.OpenModel(octetsDe(t), { COORDINATE_TO_ORIGIN: true });
    const ids = idsElementsRattaches(w.api as never, id);
    const tous = await extraireMorceaux(w.api as never, id, {});
    const ratt = await extraireMorceaux(w.api as never, id, { ids });
    const m = lireMaquette(w.api as never, id, { idsAvecGeometrie: tous.map((x) => x.id) });
    console.log(unite, 'ids', ids.length, 'tous', tous.length, 'ratt', ratt.length, JSON.stringify(bornes(tous)), JSON.stringify(m.unites), m.niveaux.map((n) => n.elevationM), m.racines.length);
    w.api.CloseModel(id);
  }
});
