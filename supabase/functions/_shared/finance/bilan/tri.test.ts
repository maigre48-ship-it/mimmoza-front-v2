// supabase/functions/_shared/finance/bilan/tri.test.ts — T3.6 : TRI sur flux comparé à des calculs indépendants.
// Lancement : node --test supabase/functions/_shared/finance/bilan/tri.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { annualiser, triMensuel, van } from './tri.ts';

const proche = (obtenu: number, attendu: number, tol: number) =>
  assert.ok(Math.abs(obtenu - attendu) <= tol, `obtenu ${obtenu}, attendu ${attendu} (± ${tol})`);

test('TRI — deux flux : forme fermée (F/P)^(1/n) − 1', () => {
  // −100 au mois 0, +121 au mois 2 : r = 10 % par mois exactement.
  const r = triMensuel([-100, 0, 121]).mensuel!;
  proche(r, 0.1, 1e-10);
  proche(annualiser(r), Math.pow(1.1, 12) - 1, 1e-9);
});

test('TRI — trois flux : racine du trinôme (calcul indépendant)', () => {
  // −2,1 M ; −1 M ; +4 M. Avec x = 1/(1+r) : 4x² − x − 2,1 = 0 → x = (1 + √(1 + 4·4·2,1)) / 8.
  const x = (1 + Math.sqrt(1 + 4 * 4 * 2.1)) / 8;
  const attendu = 1 / x - 1;
  proche(triMensuel([-2_100_000, -1_000_000, 4_000_000]).mensuel!, attendu, 1e-10);
});

test('TRI — comparé à une méthode de Newton indépendante sur 20 échéanciers pseudo-aléatoires fixés', () => {
  // Générateur congruentiel déterministe (aucun Math.random).
  let graine = 12345;
  const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
  const newton = (flux: number[]) => {
    let r = 0.01;
    for (let i = 0; i < 100; i++) {
      let f = 0, d = 0;
      for (let t = 0; t < flux.length; t++) { f += flux[t] / Math.pow(1 + r, t); d += -t * flux[t] / Math.pow(1 + r, t + 1); }
      const pas = f / d; r -= pas;
      if (Math.abs(pas) < 1e-14) break;
    }
    return r;
  };
  for (let k = 0; k < 20; k++) {
    // Profil de promotion : décaissements sur 6 à 17 mois, puis encaissements supérieurs (un seul changement de signe).
    const n = 6 + Math.floor(alea() * 12);
    const flux: number[] = [];
    for (let t = 0; t < n; t++) flux.push(-(10_000 + alea() * 90_000));
    const totalSorties = -flux.reduce((s, v) => s + v, 0);
    const m = 3 + Math.floor(alea() * 10);
    for (let t = 0; t < m; t++) flux.push(totalSorties * (1.05 + alea() * 0.3) / m);
    const r = triMensuel(flux).mensuel!;
    proche(r, newton(flux), 1e-9);
    proche(van(flux, r), 0, 1e-4);
  }
});

test('TRI — flux sans changement de signe : pas de TRI, motif donné', () => {
  const r = triMensuel([100, 200]);
  assert.equal(r.mensuel, null);
  assert.match(r.motif!, /changement de signe/);
  assert.equal(triMensuel([-1, -2]).mensuel, null);
});

test('TRI — taux négatif (opération perdante) trouvé dans l\'encadrement', () => {
  const r = triMensuel([-1000, 0, 0, 900]).mensuel!;
  proche(r, Math.pow(0.9, 1 / 3) - 1, 1e-10);
});

test('VAN — actualisation mensuelle', () => {
  proche(van([-100, 110], 0.1), 0, 1e-12);
  proche(van([0, 0, 121], 0.1), 100, 1e-9);
});
