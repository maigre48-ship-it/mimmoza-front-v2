// supabase/functions/_shared/marche/prixNeuf.test.ts
// BANQUE-007 — indicateur « neuf (VEFA) » et écart du prix de sortie au marché.
// Extraits DVF RÉELS (Ascain, Bayonne, Lyon 3e ; geo-dvf, Licence Ouverte 2.0, provenance dans __fixtures__/dvf-reel.ts).
// Constat franc : AUCUN de ces extraits ne permet de publier un prix du neuf — Ascain a 6 lignes VEFA mais aucune vente
// neuve exploitable dans le périmètre (2 VEFA sans surface) ; Bayonne et Lyon 3e n'ont que 3 VEFA exploitables chacun
// (extraits choisis pour les cas de surface, pas pour l'effectif). Le cas « disponible » est donc vérifié sur le jeu
// FICTIF Grande-Ville (__fixtures__/dvf-fictif.ts, 30 VEFA générées), qui ne sert qu'à tester le code.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Deno : deno test --no-lock --no-check -A <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireEtudeMarche, etudeDepuisVentes, SEUILS, ventesDepuisLignes, type ParametresEtude } from './etudeMarche.ts';
import { blocDepuisEtude, etudePourChat } from './blocEtudeMarche.ts';
import {
  ecartPrixSortie, indicateurNeufDepuisBloc, indicateurNeufDepuisEtude, MIN_VENTES_NEUF, referenceAncienDepuisBloc, referenceAncienDepuisEtude,
  VENTES_NEUF_ROBUSTE, type IndicateurNeuf, type ReferenceAncien,
} from './prixNeuf.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from './__fixtures__/dvf-reel.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from './__fixtures__/dvf-fictif.ts';

const params = (o: Partial<ParametresEtude> = {}): ParametresEtude => ({
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, ...o,
});
const ascain = (o: Partial<ParametresEtude> = {}) => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), params(o));
const commune = (f: 'bayonne-64102-extrait.csv' | 'lyon3-69383-extrait.csv', insee: string, nom: string) =>
  etudeDepuisVentes(ventesDepuisLignes(extraitReel(f)), params({ centre: null, centreOrigine: null, mois: 60, typeProjet: 'collectif', commune: { insee, nom } }));
const grandeVille = (o: Partial<ParametresEtude> = {}) => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet: 'collectif', ...o,
});

test('seuils : le minimum du neuf RÉUTILISE celui du moteur (médiane ≥ 5 ventes, « robuste » ≥ 10)', () => {
  assert.equal(MIN_VENTES_NEUF, SEUILS.mediane);
  assert.equal(VENTES_NEUF_ROBUSTE, SEUILS.robuste);
});

test('Ascain réel : 6 lignes VEFA, aucune vente neuve exploitable → neuf « absent », aucune valeur, daté', () => {
  for (const [o, type, lib] of [[{}, 'Maison', 'maisons'], [{ typeProjet: 'collectif' as const }, 'Appartement', 'appartements']] as const) {
    const n = indicateurNeufDepuisEtude(ascain(o));
    assert.equal(n.statut, 'absent');
    assert.equal(n.type, type);
    assert.equal(n.valeurEurM2, null);
    assert.equal(n.ventes, 0);
    assert.equal(n.donneesJusquau, '2025-12-22');
    assert.equal(n.texte, `Neuf (VEFA), ${lib} : aucune vente en VEFA exploitable dans DVF sur 1 km, 24 mois, ventes du 23/12/2023 au 22/12/2025 (données DVF jusqu’au 22/12/2025) — non disponible, non estimé.`);
  }
});

test('Ascain réel : 5 200 €/m² TTC confronté à l’ANCIEN faute de neuf, en le disant (maisons +9,2 %, appartements +16,6 %)', () => {
  const e = ascain();
  const a = referenceAncienDepuisEtude(e);
  assert.deepEqual(a, { type: 'Maison', ventes: 26, valeurEurM2: 4760, perimetre: '1 km, 24 mois, ventes du 23/12/2023 au 22/12/2025', donneesJusquau: '2025-12-22' });
  const r = ecartPrixSortie(5200, 'TTC', { neuf: indicateurNeufDepuisEtude(e), ancien: a });
  assert.equal(r.statut, 'calcule');
  assert.equal(r.referenceUtilisee, 'ancien');
  assert.equal(r.ecartPct, 9.2); // (5 200 − 4 760) / 4 760 = 9,24 %
  assert.equal(r.sens, 'au_dessus');
  assert.match(r.texte, /^Écart prix de sortie \/ marché : prix retenu 5 200 €\/m² TTC, \+9,2 % \(au-dessus\) par rapport à la médiane de l’ancien, maisons, 4 760 €\/m² sur 26 ventes/);
  assert.match(r.texte, /Référence de l’ANCIEN : neuf \(VEFA\) absent des données ; cet écart ne remplace pas une comparaison au neuf\.$/);
  assert.ok(r.limites.some((l) => /ne vaut pas confrontation au marché du neuf/.test(l)));
  const c = ascain({ typeProjet: 'collectif' });
  assert.equal(ecartPrixSortie(5200, 'TTC', { neuf: indicateurNeufDepuisEtude(c), ancien: referenceAncienDepuisEtude(c) }).ecartPct, 16.6); // (5 200 − 4 458) / 4 458
});

test('Bayonne et Lyon 3e réels : 3 VEFA exploitables chacun → « échantillon insuffisant », sans valeur', () => {
  for (const [e, jusquau] of [[commune('bayonne-64102-extrait.csv', '64102', 'Bayonne'), '2024-04-17'], [commune('lyon3-69383-extrait.csv', '69383', 'Lyon 3e'), '2024-12-31']] as const) {
    const n = indicateurNeufDepuisEtude(e);
    assert.equal(n.statut, 'echantillon_insuffisant');
    assert.equal(n.ventes, 3);
    assert.equal(n.valeurEurM2, null);
    assert.equal(n.fourchette, null);
    assert.equal(n.donneesJusquau, jusquau);
    assert.match(n.texte, /^Neuf \(VEFA\), appartements : échantillon insuffisant — 3 vente\(s\) en VEFA sur commune entière, 60 mois, .*minimum 5 : aucune valeur publiée/);
    // Les extraits ne contiennent aucune vente dans l'ancien : aucune référence, aucun écart.
    const r = ecartPrixSortie(5200, 'TTC', { neuf: n, ancien: referenceAncienDepuisEtude(e) });
    assert.equal(r.statut, 'sans_reference');
    assert.equal(r.ecartPct, null);
  }
});

test('Grande-Ville FICTIVE : neuf « disponible » (13 VEFA ≥ 10), médiane TTC datée, identique par l’étude, l’étude compacte et le bloc', () => {
  const e = grandeVille();
  const n = indicateurNeufDepuisEtude(e);
  assert.equal(n.statut, 'disponible');
  assert.equal(n.type, 'Appartement');
  assert.equal(n.ventes, e.parType.neuf.Appartement.transactions);
  assert.equal(n.valeurEurM2, e.parType.neuf.Appartement.mediane);
  assert.equal(n.base, 'TTC');
  assert.equal(n.indicatif, n.ventes < 10);
  assert.equal(n.donneesJusquau, e.perimetre.jusquau);
  assert.match(n.texte, /^Neuf \(VEFA\), appartements : médiane [\d ]+ €\/m² TTC sur \d+ ventes sur 1 km, 24 mois/);
  const compact = indicateurNeufDepuisEtude(etudePourChat(JSON.parse(JSON.stringify(e))));
  assert.deepEqual([compact.statut, compact.valeurEurM2, compact.ventes], [n.statut, n.valeurEurM2, n.ventes]);
  const b = blocDepuisEtude(JSON.parse(JSON.stringify(e)), { ref: 'dvf-comparables-v1:99101' })!;
  const nb = indicateurNeufDepuisBloc(b);
  assert.deepEqual([nb.statut, nb.valeurEurM2, nb.ventes, nb.donneesJusquau], [n.statut, n.valeurEurM2, n.ventes, n.donneesJusquau]);
  const ab = referenceAncienDepuisBloc(b), ae = referenceAncienDepuisEtude(e);
  assert.deepEqual([ab.valeurEurM2, ab.ventes, ab.type], [ae.valeurEurM2, ae.ventes, ae.type]);
});

test('Grande-Ville FICTIVE, projet de maisons : le neuf des APPARTEMENTS n’est jamais substitué (absent, dit pour information)', () => {
  const e = grandeVille({ typeProjet: 'individuel' });
  const n = indicateurNeufDepuisEtude(e);
  assert.equal(n.type, 'Maison');
  assert.equal(n.statut, 'absent');
  assert.equal(n.valeurEurM2, null);
  assert.equal(n.autreType?.type, 'Appartement');
  assert.ok((n.autreType?.ventes ?? 0) > 0);
  assert.match(n.texte, /autre type de bien, non retenu comme référence\.$/);
  const b = indicateurNeufDepuisBloc(blocDepuisEtude(JSON.parse(JSON.stringify(e)), { ref: 'x' }));
  assert.deepEqual([b.statut, b.type, b.autreType?.type], ['absent', 'Maison', 'Appartement']);
});

test('élargissement proposé par le moteur : valeur élargie retenue ET déclarée (étude et étude compacte)', () => {
  // Objet minimal au format de l'étude (chiffres d'essai, pas des données) : 2 ventes neuves sur le périmètre, 12 élargies.
  const etude = {
    reference: { type: 'Appartement' }, perimetre: { libelle: '500 m, 24 mois', jusquau: '2025-12-31' }, sources: [{ donneesJusquau: '2025-12-31' }],
    parType: { neuf: { Appartement: { transactions: 2, mediane: null, elargi: { perimetre: '1 km, 24 mois', stats: { transactions: 12, mediane: 5000, fourchette: { nature: 'q1_q3', bas: 4800, haut: 5300 } } } } } },
  };
  const n = indicateurNeufDepuisEtude(etude);
  assert.deepEqual([n.statut, n.valeurEurM2, n.ventes, n.elargi, n.perimetre], ['disponible', 5000, 12, true, '1 km, 24 mois']);
  assert.match(n.texte, /sur 1 km, 24 mois \(périmètre élargi\)/);
  const compacte = { ...etude, parType: { neuf: { Appartement: { transactions: 2, mediane: null, elargissementPropose: { perimetre: '1 km, 24 mois', transactions: 12, mediane: 5000 } } } } };
  assert.deepEqual([indicateurNeufDepuisEtude(compacte).valeurEurM2, indicateurNeufDepuisEtude(compacte).elargi], [5000, true]);
  // Élargissement sous le minimum : toujours « échantillon insuffisant ».
  const faible = { ...etude, parType: { neuf: { Appartement: { transactions: 2, mediane: null, elargi: { perimetre: '1 km', stats: { transactions: 4, mediane: null } } } } } };
  assert.equal(indicateurNeufDepuisEtude(faible).statut, 'echantillon_insuffisant');
  assert.equal(indicateurNeufDepuisEtude({}).statut, 'non_lisible');
});

/* ───────── ecartPrixSortie : fonction pure ───────── */

const NEUF: IndicateurNeuf = indicateurNeufDepuisEtude({
  reference: { type: 'Appartement' }, perimetre: { libelle: 'commune entière, 36 mois' }, sources: [{ donneesJusquau: '2026-06-30' }],
  parType: { neuf: { Appartement: { transactions: 12, mediane: 5000 } } },
});
const ANCIEN: ReferenceAncien = { type: 'Appartement', valeurEurM2: 4000, ventes: 40, perimetre: 'commune entière, 36 mois', donneesJusquau: '2026-06-30' };

test('ecartPrixSortie : neuf prioritaire, TTC comparé tel quel, arrondi à une décimale, signe', () => {
  const r = ecartPrixSortie(5200, 'TTC', { neuf: NEUF, ancien: ANCIEN });
  assert.deepEqual([r.statut, r.referenceUtilisee, r.valeurReferenceEurM2, r.ecartPct, r.sens, r.baseRetenue, r.conversion], ['calcule', 'neuf', 5000, 4, 'au_dessus', 'TTC', null]);
  assert.equal(ecartPrixSortie(4500, 'ttc', { neuf: NEUF }).ecartPct, -10);
  assert.equal(ecartPrixSortie(4500, 'TTC', { neuf: NEUF }).sens, 'en_dessous');
  assert.equal(ecartPrixSortie(5000, 'TTC', { neuf: NEUF }).sens, 'egal');
  assert.equal(ecartPrixSortie(5123, 'TTC', { neuf: NEUF }).ecartPct, 2.5); // 2,46 %
});

test('ecartPrixSortie : HT contre TTC → non calculé sans taux ; conversion seulement si le taux est TRANSMIS, et écrite', () => {
  const sans = ecartPrixSortie(5000, 'HT', { neuf: NEUF });
  assert.deepEqual([sans.statut, sans.ecartPct, sans.conversion], ['bases_differentes', null, null]);
  assert.match(sans.texte, /bases différentes, écart non calculé sans taux de TVA transmis \(aucune conversion implicite\)/);
  const avec = ecartPrixSortie(5000, 'HT', { neuf: NEUF }, { tauxTvaPct: 20 });
  assert.deepEqual([avec.statut, avec.conversion, avec.ecartPct], ['calcule', { tauxTvaPct: 20, prixRetenuTtcEurM2: 6000 }, 20]);
  assert.match(avec.texte, /5 000 €\/m² HT, soit 6 000 €\/m² TTC au taux de TVA transmis de 20 %/);
  assert.equal(ecartPrixSortie(5000, 'HT', { neuf: NEUF }, { tauxTvaPct: 5.5 }).conversion?.prixRetenuTtcEurM2, 5275);
  assert.equal(ecartPrixSortie(5000, 'HT', { neuf: NEUF }, { tauxTvaPct: -1 }).statut, 'bases_differentes');
});

test('ecartPrixSortie : base inconnue → calculé tel quel, « base non précisée », aucune conversion', () => {
  for (const base of [null, undefined, '', 'brut']) {
    const r = ecartPrixSortie(5200, base, { neuf: NEUF });
    assert.deepEqual([r.statut, r.baseRetenue, r.conversion, r.ecartPct], ['calcule', null, null, 4]);
    assert.match(r.texte, /base non précisée : TTC ou HT \? comparé tel quel, sans conversion/);
  }
});

test('ecartPrixSortie : neuf insuffisant → ancien, dit ; aucune référence ou prix absent → non calculé', () => {
  const insuffisant = indicateurNeufDepuisEtude({ reference: { type: 'Maison' }, parType: { neuf: { Maison: { transactions: 3, mediane: null } } } });
  const r = ecartPrixSortie(5200, 'TTC', { neuf: insuffisant, ancien: { ...ANCIEN, type: 'Maison' } });
  assert.deepEqual([r.referenceUtilisee, r.ecartPct], ['ancien', 30]);
  assert.match(r.texte, /Référence de l’ANCIEN : neuf \(VEFA\) en échantillon insuffisant \(3 vente\(s\), minimum 5\)/);
  // Exemple de l'audit AUDIT-BANQUE-1 (§ 1, p. 3–4) : 5 200 €/m² TTC retenu, ancien maisons 2 514 €/m², neuf absent.
  const audit = ecartPrixSortie(5200, 'TTC', { neuf: indicateurNeufDepuisEtude({ reference: { type: 'Maison' }, parType: { neuf: {} } }), ancien: { type: 'Maison', valeurEurM2: 2514, ventes: 30, perimetre: null, donneesJusquau: null } });
  assert.deepEqual([audit.statut, audit.referenceUtilisee, audit.ecartPct], ['calcule', 'ancien', 106.8]); // (5 200 − 2 514) / 2 514 = 106,84 %
  assert.equal(ecartPrixSortie(5200, 'TTC', { neuf: insuffisant }).statut, 'sans_reference');
  assert.equal(ecartPrixSortie(5200, 'TTC', {}).statut, 'sans_reference');
  for (const p of [null, undefined, 0, -5, Number.NaN]) assert.equal(ecartPrixSortie(p, 'TTC', { neuf: NEUF }).statut, 'prix_absent');
  // Ancien sous le minimum de ventes : pas de médiane publiée, donc pas de référence.
  assert.equal(referenceAncienDepuisEtude({ reference: { type: 'Maison' }, parType: { ancien: { Maison: { transactions: 4, mediane: 3000 } } } }).valeurEurM2, null);
});
