// npm test   (ou : node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/filmVisite2EssaiLocal.test.ts)
// FILM-VISITE-2 (07/12/2026) — allumage d'ESSAI des options de la chaîne des rendus, en développement local SEULEMENT
// (`npm run dev` + VITE_CHAINE_RENDUS_ESSAI_LOCAL=1). La constante du code reste éteinte : la production ne change pas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CHAINE_RENDUS_OPTIONS_ACTIVES, chaineRendusOptionsActives, essaiLocalChaineActif, etatVersionAvantLancement,
} from './optionsChaine.ts';
import { optionsDuTravailChaine } from './travailChaine.ts';

const V = 'pd1-0123456789ab';
const DEV_ESSAI = { DEV: true, PROD: false, VITE_CHAINE_RENDUS_ESSAI_LOCAL: '1' };

test('1. essai local : seulement en développement ET avec la valeur exacte « 1 »', () => {
  assert.equal(essaiLocalChaineActif(DEV_ESSAI), true);
  assert.equal(chaineRendusOptionsActives(DEV_ESSAI), true);
  for (const env of [
    undefined,
    {},
    { DEV: true, PROD: false },
    { DEV: true, PROD: false, VITE_CHAINE_RENDUS_ESSAI_LOCAL: '0' },
    { DEV: true, PROD: false, VITE_CHAINE_RENDUS_ESSAI_LOCAL: 'true' },
    { DEV: true, PROD: false, VITE_CHAINE_RENDUS_ESSAI_LOCAL: 1 },
    { DEV: 'true', PROD: false, VITE_CHAINE_RENDUS_ESSAI_LOCAL: '1' },
  ]) assert.equal(essaiLocalChaineActif(env), false, JSON.stringify(env));
});

test('2. jamais en production : un build Vite (DEV faux / PROD vrai) n’allume rien, même avec la variable', () => {
  assert.equal(essaiLocalChaineActif({ DEV: false, PROD: true, VITE_CHAINE_RENDUS_ESSAI_LOCAL: '1' }), false);
  assert.equal(essaiLocalChaineActif({ DEV: true, PROD: true, VITE_CHAINE_RENDUS_ESSAI_LOCAL: '1' }), false);
  assert.equal(chaineRendusOptionsActives({ DEV: false, PROD: true, VITE_CHAINE_RENDUS_ESSAI_LOCAL: '1' }), false);
  // La constante du code reste éteinte (D3) et, hors Vite (tests, Deno), rien n'est allumé.
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false);
  assert.equal(chaineRendusOptionsActives(), false);
  assert.equal(essaiLocalChaineActif(), false);
});

test('3. sans essai local : comportement d’avant (options inchangées, « Version non vérifiée »)', () => {
  const opts = { duree_s: 30 };
  const r = optionsDuTravailChaine('film', 'conv-fv2', opts, { versionPlans: V });
  assert.deepEqual(r, { ok: true, options: opts, repli: null, notes: [] });
  assert.equal(etatVersionAvantLancement('film', V).statut, 'non-transmise');
});

test('4. essai local allumé : version des plans transmise, repli sans clé prévu, refus d’un film périmé', () => {
  const actif = chaineRendusOptionsActives(DEV_ESSAI);
  const r = optionsDuTravailChaine('film', 'conv-fv2', { duree_s: 30 }, { versionPlans: V }, actif);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal((r.options as Record<string, unknown>)['version_plans'], V);
    assert.deepEqual(r.repli, { duree_s: 30 });
  }
  const perime = optionsDuTravailChaine('film', 'conv-fv2', { duree_s: 30 }, { versionPlans: V, versionMaquette: 'pd1-ba9876543210' }, actif);
  assert.equal(perime.ok, false);
  assert.equal(etatVersionAvantLancement('film', V, actif).statut, 'transmise');
});

test('5. les deux points d’entrée prennent l’allumage par défaut (écran de lancement, création du travail)', () => {
  const oc = readFileSync(new URL('./optionsChaine.ts', import.meta.url), 'utf8');
  const tc = readFileSync(new URL('./travailChaine.ts', import.meta.url), 'utf8');
  assert.match(oc, /export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;/);
  assert.match(oc, /actif: boolean = chaineRendusOptionsActives\(\)\): EtatVersionAvantLancement/);
  assert.match(tc, /actif: boolean = chaineRendusOptionsActives\(\),/);
  assert.doesNotMatch(tc, /= CHAINE_RENDUS_OPTIONS_ACTIVES/);
});
