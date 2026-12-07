// C2-BIM-CHIFFRAGE-3 — le quantitatif du Studio arrive avec le chiffrage : lecture sans confiance, transport (valeur
// stockée + canal), DPGF dont les lignes sans prix ont leur quantité, leur unité et leur source (seul le prix à saisir).
// node --test src/lib/bim/quantitatifChiffrage.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Chiffrage, LigneQuantitatif, Quantitatif } from './contratChiffrage.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';
import { lireQuantitatif, lireQuantitatifDetaille } from './lectureQuantitatif.ts';
import {
  CANAL_CHIFFRAGE, cleChiffrageModele, completerEnveloppeDepuisStockage, doitRemplacerEnveloppe, ecouterChiffrage, enregistrerChiffrage,
  lireChiffragePersistant, lireEnveloppeChiffrage, messageChiffrage, type EnveloppeChiffrage, type EnvChiffrage,
} from './canalChiffrage.ts';
import { construireDpgf, type Dpgf, type LigneDpgf } from './dpgf.ts';
import { dpgfAvecSaisies, saisirDpgf } from './saisiesDpgf.ts';
import { dpgfEnCsv } from './dpgfCsv.ts';

const ROB = '14.robinet-thermostatique.b1';
const GAZON = '18.gazon.jardin';
const ASC = '17.ascenseur.a-renseigner-3';
const chiffrage = (): Chiffrage => chiffrageEssai({
  nonChiffre: [
    { lot: '14', ouvrage: 'robinet-thermostatique', raison: `aucun prix connu (ni grille Mimmoza ni prix utilisateur) pour « robinet-thermostatique » en U — ligne ${ROB} : prix à saisir` },
    { lot: '18', ouvrage: 'gazon', raison: `aucun prix connu (ni grille Mimmoza ni prix utilisateur) pour « gazon » en m2 — ligne ${GAZON} : prix à saisir` },
    { lot: '17', ouvrage: 'ascenseur', raison: 'aucun ascenseur dans le modèle' },
  ],
});
const lq = (id: string, lot: LigneQuantitatif['lot'], unite: LigneQuantitatif['unite'], quantite: number, source: LigneQuantitatif['source'], regle: string): LigneQuantitatif =>
  ({ id, lot, ouvrage: id.split('.')[1]!, designation: `Ouvrage ${id}`, unite, quantite, source, regle, elements: [`el-${id}`] });
const quantitatif = (o: Partial<Quantitatif> = {}): Quantitatif => ({
  format: 'mimmoza-quantitatif', version: 1, empreinteModele: 'a1b2c3d4',
  lignes: [
    lq('03.voile-ext-20.b1', '03', 'm2', 1000, 'mesure', 'surface mesurée sur la maquette'), lq('03.dalle-20.b1', '03', 'm2', 800, 'estime', 'emprise × niveaux'),
    lq('06.ite-enduit.b1', '06', 'm2', 1200, 'mesure', 'surface des façades'), lq('01.vrd-reseaux.b1', '01', 'm2', 400, 'mesure', 'surface de voirie'),
    lq(ROB, '14', 'U', 12, 'mesure', 'un par radiateur compté'), lq(GAZON, '18', 'm2', 37.5, 'estime', 'surface du jardin dessinée'),
  ],
  nonQuantifie: [], hypotheses: ['Jardin : surface dessinée'],
  ...o,
});
const ligne = (d: Dpgf, id: string): LigneDpgf => d.lots.flatMap((l) => l.lignes).find((l) => l.id === id)!;
const JOUR = '2026-12-03';

test('lecture sans confiance : lignes valides gardées, lignes invalides écartées (unité, quantité, source, lot), ensemble malformé refusé', () => {
  const q = quantitatif();
  const brut = JSON.parse(JSON.stringify({ ...q, lignes: [...q.lignes,
    { ...lq('14.x.inconnue', '14', 'U', 1, 'mesure', 'r'), unite: 'pouce' },
    { ...lq('14.x.nan', '14', 'U', 1, 'mesure', 'r'), quantite: 'beaucoup' },
    { ...lq('14.x.neg', '14', 'U', 1, 'mesure', 'r'), quantite: -3 },
    { ...lq('14.x.infini', '14', 'U', 1, 'mesure', 'r'), quantite: 1e308 * 10 },
    (() => { const l: Record<string, unknown> = { ...lq('14.x.sans-source', '14', 'U', 1, 'mesure', 'r') }; delete l.source; return l; })(),
    { ...lq('14.x.source', '14', 'U', 1, 'mesure', 'r'), source: 'devine' },
    { ...lq('99.x.lot', '14', 'U', 1, 'mesure', 'r'), lot: '99' },
    { ...lq(ROB, '14', 'U', 99, 'mesure', 'doublon') },
    { ...lq('14.x.champ-en-trop', '14', 'U', 2, 'saisi', 'r'), pirate: '<script>' },
  ] }));
  const r = lireQuantitatifDetaille(brut);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.quantitatif.lignes.map((l) => l.id), [...q.lignes.map((l) => l.id), '14.x.champ-en-trop']);
  assert.equal(r.ecartees.length, 8);
  assert.ok(r.ecartees.some((m) => /unité inconnue/.test(m)));
  assert.ok(r.ecartees.some((m) => /source de la quantité absente/.test(m)));
  assert.ok(r.ecartees.some((m) => /quantité invalide/.test(m)));
  assert.ok(r.ecartees.some((m) => /en double/.test(m)));
  assert.equal('pirate' in r.quantitatif.lignes.at(-1)!, false, 'copie nettoyée : rien hors contrat');
  assert.equal(r.quantitatif.lignes.find((l) => l.id === ROB)!.quantite, 12, 'le premier exemplaire fait foi');
  assert.equal(lireQuantitatif({ ...q, format: 'autre' }), null);
  assert.equal(lireQuantitatif({ ...q, version: 2 }), null);
  assert.equal(lireQuantitatif({ ...q, empreinteModele: '' }), null);
  assert.equal(lireQuantitatif({ ...q, lignes: 'non' }), null);
  assert.equal(lireQuantitatif('{"pas":"objet"}'), null);
  assert.equal(lireQuantitatif(null), null);
});

test('enveloppe : quantitatif gardé pour un chiffrage DPGF du même état du modèle ; sinon ignoré ; ancienne enveloppe inchangée', () => {
  const c = chiffrage();
  const e = lireEnveloppeChiffrage({ format: 'mimmoza-chiffrage', version: 1, etudeId: null, architectureId: 'mz-1', chiffrage: c, quantitatif: quantitatif(), nomProjet: ' Résidence Les Érables ' })!;
  assert.equal(e.quantitatif?.lignes.length, 6);
  assert.equal(e.nomProjet, 'Résidence Les Érables');
  assert.equal('quantitatifEcartees' in e, false);
  const autre = lireEnveloppeChiffrage({ architectureId: 'mz-1', etudeId: null, chiffrage: c, quantitatif: quantitatif({ empreinteModele: 'zzzzzzzz' }) })!;
  assert.equal(autre.quantitatif, undefined, 'autre état du modèle : non utilisé');
  const parLot = lireEnveloppeChiffrage({ architectureId: 'mz-1', etudeId: null, chiffrage: { ...c, niveau: 'lot' }, quantitatif: quantitatif() })!;
  assert.equal(parLot.quantitatif, undefined, 'chiffrage par lot : le métré n’est pas repris');
  const abime = lireEnveloppeChiffrage({ architectureId: 'mz-1', etudeId: null, chiffrage: c, quantitatif: { format: 'mimmoza-quantitatif', version: 9 }, nomProjet: 42 })!;
  assert.ok(abime && abime.quantitatif === undefined && abime.nomProjet === undefined, 'quantitatif abîmé : chiffrage seul, comme avant');
  const ancien = lireEnveloppeChiffrage({ architectureId: 'mz-1', etudeId: null, chiffrage: c })!;
  assert.deepEqual(Object.keys(ancien), ['etudeId', 'architectureId', 'chiffrage']);
  const ec = lireEnveloppeChiffrage({ architectureId: 'mz-1', etudeId: null, chiffrage: c, quantitatif: { ...quantitatif(), lignes: [...quantitatif().lignes, { id: 'x', lot: '14' }] } })!;
  assert.equal(ec.quantitatifEcartees, 1);
  // Le message du canal ne change pas (format exact de BIM-04).
  assert.deepEqual(Object.keys(messageChiffrage(e)), ['canal', 'type', 'format', 'version', 'etudeId', 'architectureId', 'chiffrage']);
});

function memoire() {
  const m = new Map<string, string>();
  return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } } };
}

test('transport : message du canal (sans quantitatif) complété par la valeur rangée par le Studio ; remplacement à empreinte égale', () => {
  const c = chiffrage();
  const { m, s } = memoire();
  // Ce que range le Studio (valeurStockeeChiffrage) AVANT de diffuser le message.
  m.set(cleChiffrageModele('mz-1'), JSON.stringify({ format: 'mimmoza-chiffrage', version: 1, etudeId: null, architectureId: 'mz-1', chiffrage: c, quantitatif: quantitatif(), nomProjet: 'Les Érables' }));
  const canalEcouteurs: ((e: { data: unknown }) => void)[] = [];
  const env: EnvChiffrage = { canal: { postMessage: () => undefined, addEventListener: (_t, f) => canalEcouteurs.push(f), close: () => undefined }, stockage: s, fenetre: null };
  const recus: EnveloppeChiffrage[] = [];
  const stop = ecouterChiffrage({ etudeId: null, architectureId: 'mz-1' }, (e) => recus.push(e), env);
  canalEcouteurs.forEach((f) => f({ data: messageChiffrage({ etudeId: null, architectureId: 'mz-1', chiffrage: c }) }));
  stop();
  assert.equal(recus.length, 1);
  assert.equal(recus[0]!.quantitatif?.lignes.length, 6);
  assert.equal(recus[0]!.nomProjet, 'Les Érables');
  // Autre chiffrage (autre empreinte) : pas de quantitatif emprunté.
  const autre = completerEnveloppeDepuisStockage({ etudeId: null, architectureId: 'mz-1', chiffrage: { ...c, empreinte: 'fnv1a32:00000099' } }, s);
  assert.equal(autre.quantitatif, undefined);
  // Remplacement : le même chiffrage qui apporte son quantitatif remplace ; rien de nouveau → non.
  const sans: EnveloppeChiffrage = { etudeId: null, architectureId: 'mz-1', chiffrage: c };
  const avec: EnveloppeChiffrage = { ...sans, quantitatif: quantitatif() };
  assert.equal(doitRemplacerEnveloppe(sans, avec), true);
  assert.equal(doitRemplacerEnveloppe(avec, sans), false);
  assert.equal(doitRemplacerEnveloppe(avec, avec), false);
  assert.equal(doitRemplacerEnveloppe(null, sans), true);
  // Rangement par le site : chiffrage sans quantitatif d'abord, puis le même avec → réécrit, relu avec.
  const b = memoire();
  assert.equal(enregistrerChiffrage(sans, { etudeId: null, architectureId: 'mz-2' }, b.s), true);
  assert.equal(enregistrerChiffrage({ ...avec, architectureId: 'mz-2' }, { etudeId: null, architectureId: 'mz-2' }, b.s), true);
  assert.equal(enregistrerChiffrage({ ...avec, architectureId: 'mz-2' }, { etudeId: null, architectureId: 'mz-2' }, b.s), false);
  assert.equal(lireChiffragePersistant({ etudeId: null, architectureId: 'mz-2' }, b.s)?.quantitatif?.lignes.length, 6);
  // Quantitatif trop volumineux pour la limite de lecture : chiffrage rangé seul (toujours lisible).
  const gros = quantitatif({ lignes: Array.from({ length: 3000 }, (_, i) => lq(`03.x.${i}`, '03', 'm2', 1, 'mesure', 'r'.repeat(1000))) });
  const g = memoire();
  assert.equal(enregistrerChiffrage({ ...sans, architectureId: 'mz-3', quantitatif: gros }, { etudeId: null, architectureId: 'mz-3' }, g.s), true);
  const relu = lireChiffragePersistant({ etudeId: null, architectureId: 'mz-3' }, g.s)!;
  assert.equal(relu.chiffrage.totalHT, 600_000);
  assert.equal(relu.quantitatif, undefined);
  assert.equal(CANAL_CHIFFRAGE, 'mimmoza-metre-v2');
});

test('DPGF avec le quantitatif : les lignes sans prix ont quantité, unité et source du métré ; seul le prix reste à saisir', () => {
  const c = chiffrage();
  const q = lireQuantitatif(quantitatif())!;
  const { dpgf } = dpgfAvecSaisies(c, { quantitatif: q });
  const rob = ligne(dpgf, ROB), gazon = ligne(dpgf, GAZON);
  assert.equal(rob.statut, 'prix-a-renseigner');
  assert.deepEqual([rob.quantite, rob.unite, rob.sourceQuantite, rob.prixUnitaireHT, rob.montantHT], [12, 'U', 'mesure', null, null]);
  assert.match(rob.motif ?? '', /prix à saisir/);
  assert.deepEqual([gazon.quantite, gazon.unite, gazon.sourceQuantite, gazon.regle], [37.5, 'm2', 'estime', 'surface du jardin dessinée']);
  const asc = ligne(dpgf, ASC);
  assert.equal(asc.statut, 'quantite-et-prix-a-renseigner', 'ouvrage absent du métré : quantité et prix restent à renseigner');
  assert.equal(dpgf.lignesARenseigner, 3);
  assert.equal(dpgf.totalHT, 600_000, 'aucun prix inventé : le total ne compte que les lignes chiffrées');
  assert.equal(dpgf.complet, false);
  // Saisie : quantité MESURÉE refusée, unité du métré refusée ; prix accepté et daté.
  // INTEGRATION-11 (D7, décision d'Albé du 07/12, changement d'exigence) : la quantité ESTIMÉE devient modifiable
  // (détail dans src/lib/bim/integration11Dpgf.test.ts).
  assert.equal(saisirDpgf({}, rob, 'quantite', '13', JOUR).ok, false);
  const rg = saisirDpgf({}, gazon, 'quantite', '40', JOUR);
  assert.ok(rg.ok, 'quantité estimée modifiable (D7)');
  assert.equal(saisirDpgf({}, rob, 'unite', 'ml', JOUR).ok, false);
  const p1 = saisirDpgf({}, rob, 'prix', '85,50', JOUR);
  assert.ok(p1.ok);
  if (!p1.ok) return;
  const p2 = saisirDpgf(p1.saisies, gazon, 'prix', '12', JOUR);
  assert.ok(p2.ok);
  if (!p2.ok) return;
  const d2 = dpgfAvecSaisies(c, { quantitatif: q, saisies: p2.saisies }).dpgf;
  assert.equal(ligne(d2, ROB).montantHT, 1026);            // 12 × 85,50
  assert.equal(ligne(d2, GAZON).montantHT, 450);           // 37,5 × 12
  assert.equal(ligne(d2, GAZON).provenancePrix, 'utilisateur');
  assert.match(ligne(d2, GAZON).sourcePrix, /le 2026-12-03/);
  assert.equal(d2.totalHT, 601_476);                       // 600 000 + 1 026 + 450
  assert.equal(d2.lignesARenseigner, 1);
  // CSV : la quantité et l'unité du métré sont écrites, le prix et le montant restent vides pour l'ascenseur.
  const csv = dpgfEnCsv(dpgfAvecSaisies(c, { quantitatif: q }).dpgf);
  const lr = csv.split(/\r?\n/).find((l) => l.includes(ROB) || l.includes('Ouvrage 14.robinet'))!;
  assert.ok(lr && lr.includes('12') && !/;0;|;0,00;/.test(lr), lr);
});

test('sans quantitatif : DPGF strictement identique à celle d’avant ce lot', () => {
  const c = chiffrage();
  assert.deepEqual(dpgfAvecSaisies(c, {}).dpgf, construireDpgf(c, {}));
  assert.deepEqual(dpgfAvecSaisies(c, { quantitatif: null }).dpgf, construireDpgf(c, {}));
  assert.equal(ligne(construireDpgf(c), ROB).statut, 'quantite-et-prix-a-renseigner');
});
