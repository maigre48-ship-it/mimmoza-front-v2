// BIM-04 — lecture SANS CONFIANCE d'un chiffrage, mise à jour par empreinte, transport (canal du métré, stockage).
import assert from 'node:assert/strict';
import test from 'node:test';
import { chiffragePlusRecent, doitRemplacerChiffrage, lireChiffrage, lireChiffrageDetaille } from './lectureChiffrage.ts';
import {
  CANAL_CHIFFRAGE, chiffrageConcerne, cleChiffrageEtude, cleChiffrageModele, ecouterChiffrage, enregistrerChiffrage, lireChiffragePersistant,
  lireEnveloppeChiffrage, lireMessageChiffrage, lireModeTravaux, messageChiffrage, type EnvChiffrage,
} from './canalChiffrage.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';

const motif = (v: unknown) => { const r = lireChiffrageDetaille(v); return r.ok ? null : r.motif; };

test('un chiffrage conforme est lu, copié et nettoyé (champ inconnu écarté)', () => {
  const c = lireChiffrage({ ...chiffrageEssai(), pirate: '<script>' });
  assert.ok(c);
  assert.equal(c.totalHT, 600_000);
  assert.equal((c as unknown as Record<string, unknown>).pirate, undefined);
  assert.deepEqual(c.lots.map((l) => l.lot), ['01', '03', '06']);
});

test('refus motivés : format, version, niveau, empreinte, date, département, coefficient', () => {
  assert.match(motif({ ...chiffrageEssai(), format: 'autre' })!, /format/);
  assert.match(motif({ ...chiffrageEssai(), version: 2 })!, /version 2/);
  assert.match(motif({ ...chiffrageEssai(), niveau: 'apd' })!, /niveau/);
  assert.match(motif({ ...chiffrageEssai(), empreinte: '' })!, /empreinte/);
  assert.match(motif({ ...chiffrageEssai(), empreinte: 'a b c d e f' })!, /empreinte/);
  assert.match(motif({ ...chiffrageEssai(), dateValeur: '2026-13' })!, /date de valeur/);
  assert.match(motif({ ...chiffrageEssai(), departement: 'Paris' })!, /département/);
  assert.match(motif({ ...chiffrageEssai(), coefficientRegional: 7 })!, /coefficient/);
  assert.equal(motif(null), 'chiffrage absent');
  assert.equal(lireChiffrage('{}'), null);
});

test('refus : lot ou unité inconnus, nombres non finis, ligne en double', () => {
  const c = chiffrageEssai();
  assert.match(motif({ ...c, lignes: [{ ...c.lignes[0], lot: '99' }, ...c.lignes.slice(1)] })!, /lot inconnu/);
  assert.match(motif({ ...c, lignes: [{ ...c.lignes[0], unite: 'litre' }, ...c.lignes.slice(1)] })!, /unité/);
  assert.match(motif({ ...c, lignes: [{ ...c.lignes[0], montantHT: Number.NaN }, ...c.lignes.slice(1)] })!, /hors bornes/);
  assert.match(motif({ ...c, lignes: [c.lignes[0], c.lignes[0], ...c.lignes.slice(2)] })!, /double/);
  assert.match(motif({ ...c, lots: [...c.lots, c.lots[0]] })!, /double/);
});

test('refus : totaux incohérents (lots, lignes, aléas, TTC) — jamais affichés comme un coût', () => {
  const c = chiffrageEssai();
  assert.match(motif({ ...c, totalHT: 700_000 })!, /somme des lots/);
  assert.match(motif({ ...c, lignes: c.lignes.slice(1) })!, /somme des lignes/);
  assert.match(motif({ ...c, totalAvecAleasHT: 600_000 })!, /aléas incohérent/);
  assert.match(motif({ ...c, totalTTC: 618_000 })!, /TTC/);
  assert.match(motif({ ...c, tauxTVA: 20, totalTTC: 618_000 * 21 })!, /TVA/);
  assert.match(motif({ ...c, precision: 15 })!, /précision/);
  // Tolérance d'arrondi (0,5 % ou 5 €) admise.
  assert.ok(lireChiffrage({ ...c, totalTTC: 741_603 }));
});

test('niveau « lot » sans lignes : admis (totaux par lot seuls)', () => {
  assert.ok(lireChiffrage({ ...chiffrageEssai(), niveau: 'lot', lignes: [] }));
});

test('mise à jour par empreinte : même empreinte → rien ; nouvelle empreinte plus récente → remplace ; plus ancienne → non', () => {
  const a = chiffrageEssai();
  assert.equal(doitRemplacerChiffrage(null, a), true);
  assert.equal(doitRemplacerChiffrage(a, { ...a, emisLe: '2026-11-30T00:00:00.000Z' }), false);
  assert.equal(doitRemplacerChiffrage(a, { ...a, empreinte: 'fnv1a32:00000002', emisLe: '2026-11-29T11:00:00.000Z' }), true);
  assert.equal(doitRemplacerChiffrage(a, { ...a, empreinte: 'fnv1a32:00000003', emisLe: '2026-11-28T11:00:00.000Z' }), false);
  assert.equal(chiffragePlusRecent(a, null), true);
});

function faux(origine = 'https://mimmoza.fr') {
  const ecouteurs: Record<string, ((e: never) => void)[]> = {};
  const canalEcouteurs: ((e: { data: unknown }) => void)[] = [];
  const envoyes: unknown[] = [];
  const memoire = new Map<string, string>();
  const env: EnvChiffrage = {
    canal: { postMessage: (m) => envoyes.push(m), addEventListener: (_t, f) => canalEcouteurs.push(f), removeEventListener: () => undefined, close: () => undefined },
    stockage: { getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => { memoire.set(k, v); } },
    fenetre: { location: { origin: origine }, addEventListener: (t, f) => { (ecouteurs[t] ??= []).push(f); }, removeEventListener: (t, f) => { ecouteurs[t] = (ecouteurs[t] ?? []).filter((x) => x !== f); } },
  };
  return { env, envoyes, memoire, emettre: (t: string, e: unknown) => (ecouteurs[t] ?? []).forEach((f) => f(e as never)), canal: (d: unknown) => canalEcouteurs.forEach((f) => f({ data: d })) };
}

test('transport : même canal que le métré, origine vérifiée, demande de réémission, message invalide ignoré', () => {
  const f = faux();
  const recus: string[] = [];
  const stop = ecouterChiffrage({ etudeId: 'E1', architectureId: null }, (e) => recus.push(e.chiffrage.empreinte), f.env);
  assert.deepEqual(f.envoyes[0], { canal: CANAL_CHIFFRAGE, type: 'demande-chiffrage', etudeId: 'E1', architectureId: null });
  const msg = messageChiffrage({ etudeId: 'E1', architectureId: 'archi-1', chiffrage: chiffrageEssai() });
  f.canal(msg);
  f.emettre('message', { origin: 'https://pirate.example', data: msg });
  f.emettre('message', { origin: 'https://mimmoza.fr', data: msg });
  f.canal({ ...msg, chiffrage: { ...chiffrageEssai(), totalHT: 1 } });
  f.canal({ canal: CANAL_CHIFFRAGE, type: 'metre', metre: {} });
  assert.deepEqual(recus, ['fnv1a32:0badc0de', 'fnv1a32:0badc0de']);
  stop();
  assert.equal(lireMessageChiffrage({ ...msg, canal: 'autre' }), null);
});

test('stockage persistant par étude et par modèle ; même empreinte → rien n’est réécrit', () => {
  const f = faux();
  const e = { etudeId: null, architectureId: 'mzchat-c1', chiffrage: chiffrageEssai() };
  const cible = { etudeId: 'E1', architectureId: 'mzchat-c1' };
  assert.equal(enregistrerChiffrage(e, cible, f.env.stockage), true);
  assert.ok(f.memoire.has(cleChiffrageEtude('E1')) && f.memoire.has(cleChiffrageModele('mzchat-c1')));
  assert.equal(enregistrerChiffrage(e, cible, f.env.stockage), false);
  assert.equal(lireChiffragePersistant(cible, f.env.stockage)?.chiffrage.totalHT, 600_000);
  assert.equal(lireChiffragePersistant({ etudeId: null, architectureId: 'mzchat-c1' }, f.env.stockage)?.architectureId, 'mzchat-c1');
  f.memoire.set(cleChiffrageModele('x'), '{pas du json');
  assert.equal(lireChiffragePersistant({ etudeId: null, architectureId: 'x' }, f.env.stockage), null);
  assert.equal(lireModeTravaux('E1', f.env.stockage), 'modele');
});

test('cible : étude portée par le Studio, sinon modèle relié', () => {
  const e = lireEnveloppeChiffrage({ etudeId: 'E1', architectureId: 'A', chiffrage: chiffrageEssai() })!;
  assert.equal(chiffrageConcerne(e, { etudeId: 'E1', architectureId: null }), true);
  assert.equal(chiffrageConcerne(e, { etudeId: 'E2', architectureId: 'A' }), false);
  const sansEtude = { ...e, etudeId: null };
  assert.equal(chiffrageConcerne(sansEtude, { etudeId: 'E2', architectureId: 'A' }), true);
  assert.equal(chiffrageConcerne(sansEtude, { etudeId: 'E2', architectureId: 'B' }), false);
});
