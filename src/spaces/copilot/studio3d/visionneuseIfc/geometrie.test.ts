// BIM-05 — géométrie pure : regroupement par couleur, visibilité, sélection, mesures.
import assert from 'node:assert/strict';
import test from 'node:test';
import { bornes, cleCouleur, elementDeLaFace, indicesVisibles, mesurer, morceauxDuMaillage, plagesVisibles, regrouper, triangles, type Morceau, type ApiGeometrieIfc } from './geometrie.ts';

const tri = (id: number, dx: number, couleur: readonly [number, number, number, number] = [1, 1, 1, 1]): Morceau => ({
  id, couleur, positions: new Float32Array([dx, 0, 0, dx + 1, 0, 0, dx, 1, 0]), normales: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2]),
});

test('regroupe par couleur, une plage par élément, indices décalés', () => {
  const g = regrouper([tri(2, 0), tri(1, 5), tri(3, 9, [1, 0, 0, 1]), tri(2, 20)]);
  assert.equal(g.length, 2);
  const blanc = g.find((x) => x.cle === cleCouleur([1, 1, 1, 1]))!;
  assert.deepEqual(blanc.plages, [{ id: 1, debut: 0, nombre: 3 }, { id: 2, debut: 3, nombre: 6 }]);
  assert.deepEqual([...blanc.indices], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(blanc.positions.length, 27);
  // Recoloration (par lot) sans toucher aux morceaux : tout en un seul groupe.
  assert.equal(regrouper([tri(1, 0), tri(3, 9, [1, 0, 0, 1])], () => [0, 0, 1, 1]).length, 1);
  assert.equal(triangles([tri(1, 0), tri(2, 0)]), 2);
});

test('visibilité par tampon d’indices et face touchée → élément', () => {
  const [g] = regrouper([tri(1, 0), tri(2, 5), tri(3, 9)]);
  const vis = (id: number) => id !== 2;
  assert.deepEqual([...indicesVisibles(g!, vis)], [0, 1, 2, 6, 7, 8]);
  assert.equal(indicesVisibles(g!, () => true), g!.indices, 'tout visible : même tampon, pas de copie');
  const p = plagesVisibles(g!, vis);
  assert.equal(elementDeLaFace(p, 0), 1);
  assert.equal(elementDeLaFace(p, 1), 3);
  assert.equal(elementDeLaFace(p, 2), null);
  assert.equal(elementDeLaFace(g!.plages, 1), 2);
});

test('bornes (des seuls visibles) et mesure', () => {
  const ms = [tri(1, 0), tri(2, 10)];
  assert.deepEqual(bornes(ms), { min: [0, 0, 0], max: [11, 1, 0] });
  assert.deepEqual(bornes(ms, (id) => id === 1), { min: [0, 0, 0], max: [1, 1, 0] });
  assert.equal(bornes(ms, () => false), null);
  const m = mesurer([0, 0, 0], [3, 12, 4]);
  assert.equal(m.totale, 13);
  assert.equal(m.horizontale, 5);
  assert.equal(m.verticale, 12);
});

test('morceauxDuMaillage applique la transformation (colonnes) et libère la géométrie', () => {
  let libere = 0;
  const sommets = new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1]);
  const api: ApiGeometrieIfc = {
    StreamAllMeshes: () => {},
    GetGeometry: () => ({ GetVertexData: () => 0, GetVertexDataSize: () => 18, GetIndexData: () => 0, GetIndexDataSize: () => 3, delete: () => { libere += 1; } }),
    GetVertexArray: () => sommets, GetIndexArray: () => new Uint32Array([0, 1, 2]),
  };
  const t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1];
  const r = morceauxDuMaillage(api, 0, { expressID: 7, geometries: { size: () => 1, get: () => ({ color: { x: 0.5, y: 0.5, z: 0.5, w: 1 }, geometryExpressID: 9, flatTransformation: t }) } });
  assert.equal(r.length, 1);
  assert.deepEqual([...r[0]!.positions], [10, 20, 30, 11, 20, 30, 10, 21, 30]);
  assert.equal(libere, 1);
});
