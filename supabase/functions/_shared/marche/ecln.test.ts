// supabase/functions/_shared/marche/ecln.test.ts
// BANQUE-ECLN-1 — repère départemental du NEUF (SDES, enquête ECLN, 2026-T3, publié le 24/11/2026) et son usage dans
// `ecartPrixSortie` : neuf DVF local > ECLN départemental du MÊME type > ancien DVF.
// Valeurs attendues = valeurs RÉELLES du fichier versionné donnees/ecln-prix-departements.json (licence ouverte) :
//   64 Pyrénées-Atlantiques : collectif 4 804 €/m² (170 réservations), individuel 4 019 €/m² (6 réservations) ;
//   69 Rhône : collectif 4 441 €/m² (511 réservations) ; 10 Aube : collectif « secret » (6), individuel 0 réservation.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireEtudeMarche, etudeDepuisVentes, ventesDepuisLignes, type ParametresEtude } from './etudeMarche.ts';
import { etudePourChat } from './blocEtudeMarche.ts';
import { AVERTISSEMENT_ECLN, ecartPrixSortie, indicateurNeufDepuisEtude, referenceAncienDepuisEtude } from './prixNeuf.ts';
import { DONNEES_ECLN, departementDepuisInsee, referenceEcln, referenceEclnDepuisEtude } from './ecln.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from './__fixtures__/dvf-reel.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from './__fixtures__/dvf-fictif.ts';

const params = (o: Partial<ParametresEtude> = {}): ParametresEtude => ({
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, ...o,
});
const ascain = (o: Partial<ParametresEtude> = {}) => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), params(o));
const commune = (f: 'bayonne-64102-extrait.csv' | 'lyon3-69383-extrait.csv', insee: string, nom: string) =>
  etudeDepuisVentes(ventesDepuisLignes(extraitReel(f)), params({ centre: null, centreOrigine: null, mois: 60, typeProjet: 'collectif', commune: { insee, nom } }));
const refs = (e: unknown) => ({ neuf: indicateurNeufDepuisEtude(e), ancien: referenceAncienDepuisEtude(e), ecln: referenceEclnDepuisEtude(e) });

test('fichier ECLN versionné : source, licence, millésime, 96 départements, aucune valeur inventée', () => {
  const s = DONNEES_ECLN.source;
  assert.equal(DONNEES_ECLN.schema, 'ecln-prix-departements/v1');
  assert.deepEqual([s.trimestre, s.periode.fin, s.datePublication, s.millesimeDido, s.licence.identifiantDido], ['2026-T3', '2026-09-30', '2026-11-24', '2026-11', 'fr-lo']);
  const deps = Object.entries(DONNEES_ECLN.departements);
  assert.equal(deps.length, 96); // France métropolitaine (2A et 2B compris), DOM non diffusés
  for (const [code, d] of deps) {
    assert.equal(d.collectif.reservations + d.individuel.reservations, d.tousLogements.reservations, code);
    for (const l of [d.collectif, d.individuel, d.tousLogements]) {
      // Un prix est soit publié (nombre > 0, identique à la valeur publiée), soit null avec la valeur publiée « secret » ou « 0 ».
      if (l.prixM2 === null) assert.ok(l.prixM2Publie === 'secret' || (l.prixM2Publie === '0' && l.reservations === 0), `${code} ${l.prixM2Publie}`);
      else assert.ok(l.prixM2 > 0 && l.prixM2Publie === String(l.prixM2), code);
    }
  }
});

test('departementDepuisInsee : communes des fixtures, Corse, DOM, codes déjà formés, illisibles', () => {
  assert.deepEqual(['64065', '64102', '69383', '2A004', '2b033', '97411', '64', '2A', '1', 'abc', '', null].map(departementDepuisInsee),
    ['64', '64', '69', '2A', '2B', '974', '64', '2A', '01', null, null, null]);
});

test('Pyrénées-Atlantiques (Ascain, Bayonne) et Rhône (Lyon 3e) : valeurs réelles 2026-T3 lues par type', () => {
  const pa = referenceEcln('64065', 'Appartement');
  assert.deepEqual([pa.statut, pa.type, pa.valeurEurM2, pa.reservations, pa.indicatif, pa.departement], ['disponible', 'Appartement', 4804, 170, false, { code: '64', libelle: 'Pyrénées-Atlantiques' }]);
  assert.equal(pa.texte, 'Repère départemental ECLN 2026-T3, appartements neufs réservés, Pyrénées-Atlantiques (64) : prix moyen 4 804 €/m² TTC hors parking sur 170 réservation(s) — moins précis que des ventes autour de la parcelle.');
  const pm = referenceEcln('64', 'Maison');
  assert.deepEqual([pm.statut, pm.valeurEurM2, pm.reservations, pm.indicatif], ['disponible', 4019, 6, true]); // < 10 réservations : indicatif
  const rh = referenceEcln('69383', 'Appartement');
  assert.deepEqual([rh.statut, rh.valeurEurM2, rh.reservations, rh.departement?.libelle, rh.donneesJusquau], ['disponible', 4441, 511, 'Rhône', '2026-09-30']);
  // Depuis l'étude : département de la commune, type de référence de l'étude (Ascain : maisons ; projet collectif : appartements).
  assert.deepEqual([referenceEclnDepuisEtude(ascain()).type, referenceEclnDepuisEtude(ascain()).valeurEurM2], ['Maison', 4019]);
  assert.equal(referenceEclnDepuisEtude(ascain({ typeProjet: 'collectif' })).valeurEurM2, 4804);
  // Étude compacte relayée au modèle : même lecture.
  assert.equal(referenceEclnDepuisEtude(etudePourChat(JSON.parse(JSON.stringify(ascain())))).valeurEurM2, 4019);
});

test('Ascain réel : neuf DVF absent → repère ECLN des MAISONS (64), compté « neuf », dit comme repère départemental', () => {
  const r = ecartPrixSortie(5200, 'TTC', refs(ascain()));
  assert.deepEqual([r.statut, r.referenceUtilisee, r.origineReference, r.valeurReferenceEurM2, r.ecartPct, r.donneesJusquau], ['calcule', 'neuf', 'ecln_departemental', 4019, 29.4, '2026-09-30']); // (5 200 − 4 019) / 4 019 = 29,39 %
  assert.match(r.texte, /par rapport au repère départemental ECLN 2026-T3, maisons neuves réservées — moins précis que des ventes autour de la parcelle : prix moyen 4 019 €\/m² TTC hors parking, Pyrénées-Atlantiques \(64\), 6 réservation\(s\) au trimestre, SDES, publié le 24\/11\/2026\./);
  assert.match(r.texte, /Neuf DVF autour du projet : absent des données\.$/);
  assert.ok(r.texte.length <= 400, `${r.texte.length} caractères`); // contrat UI-2 des avertissements
  assert.ok(r.limites.some((l) => l.includes(AVERTISSEMENT_ECLN)));
  assert.ok(r.limites.includes('Référence indicative : moins de 10 réservations.'));
  assert.ok(!r.limites.some((l) => /ne vaut pas confrontation au marché du neuf/.test(l)));
  // Projet collectif à Ascain : repère des APPARTEMENTS.
  const c = ecartPrixSortie(5200, 'TTC', refs(ascain({ typeProjet: 'collectif' })));
  assert.deepEqual([c.origineReference, c.valeurReferenceEurM2, c.ecartPct], ['ecln_departemental', 4804, 8.2]); // (5 200 − 4 804) / 4 804 = 8,24 %
  assert.match(c.texte, /appartements neufs réservés — moins précis que des ventes autour de la parcelle/);
});

test('Bayonne et Lyon 3e réels : neuf DVF en échantillon insuffisant, aucun ancien → ECLN du département (avant : sans référence)', () => {
  for (const [e, dep, valeur, ecart] of [
    [commune('bayonne-64102-extrait.csv', '64102', 'Bayonne'), 'Pyrénées-Atlantiques (64)', 4804, 8.2], // (5 200 − 4 804) / 4 804
    [commune('lyon3-69383-extrait.csv', '69383', 'Lyon 3e'), 'Rhône (69)', 4441, 17.1], // (5 200 − 4 441) / 4 441 = 17,09 %
  ] as const) {
    const sans = ecartPrixSortie(5200, 'TTC', { neuf: indicateurNeufDepuisEtude(e), ancien: referenceAncienDepuisEtude(e) });
    assert.equal(sans.statut, 'sans_reference'); // comportement inchangé sans ECLN transmis
    const r = ecartPrixSortie(5200, 'TTC', refs(e));
    assert.deepEqual([r.statut, r.referenceUtilisee, r.origineReference, r.valeurReferenceEurM2, r.ecartPct], ['calcule', 'neuf', 'ecln_departemental', valeur, ecart]);
    assert.ok(r.texte.includes(`${dep}`));
    assert.match(r.texte, /Neuf DVF autour du projet : en échantillon insuffisant \(3 vente\(s\), minimum 5\)\.$/);
  }
  // Base HT sans taux : non calculé, la référence ECLN est nommée.
  const ht = ecartPrixSortie(5200, 'HT', refs(commune('lyon3-69383-extrait.csv', '69383', 'Lyon 3e')));
  assert.deepEqual([ht.statut, ht.origineReference, ht.ecartPct], ['bases_differentes', 'ecln_departemental', null]);
  assert.match(ht.texte, /référence repère départemental ECLN 2026-T3, appartements neufs réservés/);
});

test('département absent (DOM, code inconnu) : aucun repère, retour à l’ancien en le disant', () => {
  const dom = referenceEcln('97411', 'Appartement');
  assert.deepEqual([dom.statut, dom.valeurEurM2, dom.reservations, dom.departement], ['departement_absent', null, null, { code: '974', libelle: null }]);
  assert.match(dom.texte, /département 974 absent des données départementales \(diffusion SDES : France métropolitaine\)/);
  assert.equal(referenceEcln('99', 'Maison').statut, 'departement_absent');
  assert.equal(referenceEcln(null, 'Maison').statut, 'non_lisible');
  const e = ascain();
  const r = ecartPrixSortie(5200, 'TTC', { neuf: indicateurNeufDepuisEtude(e), ancien: referenceAncienDepuisEtude(e), ecln: referenceEcln('97411', 'Maison') });
  assert.deepEqual([r.referenceUtilisee, r.origineReference, r.ecartPct], ['ancien', 'dvf_ancien', 9.2]); // valeur existante (ancien maisons 4 760 €/m²)
  assert.match(r.texte, /cet écart ne remplace pas une comparaison au neuf\. Repère départemental ECLN : ECLN 2026-T3, maisons neuves réservées : département 974 absent/);
});

test('type non publié : secret statistique, aucune réservation, ou repère d’un AUTRE type → jamais utilisé', () => {
  const secret = referenceEcln('10', 'Appartement');
  assert.deepEqual([secret.statut, secret.valeurEurM2, secret.reservations], ['secret', null, 6]);
  assert.match(secret.texte, /secret statistique \(6 réservation\(s\)\) — non publié, non estimé/);
  const vide = referenceEcln('10', 'Maison');
  assert.deepEqual([vide.statut, vide.valeurEurM2, vide.reservations], ['sans_reservation', null, 0]);
  assert.equal(referenceEcln('64', 'Terrain').statut, 'non_lisible');
  const e = ascain(); // projet de MAISONS
  const base = { neuf: indicateurNeufDepuisEtude(e), ancien: referenceAncienDepuisEtude(e) };
  // ECLN maisons sans réservation (Aube) ou secret (Calvados : 13 réservations, prix « secret ») → ancien, dit.
  assert.deepEqual([referenceEcln('14', 'Maison').statut, referenceEcln('14', 'Maison').reservations], ['secret', 13]);
  for (const ecln of [referenceEcln('10', 'Maison'), referenceEcln('14', 'Maison')]) {
    const s = ecartPrixSortie(5200, 'TTC', { ...base, ecln });
    assert.deepEqual([s.referenceUtilisee, s.origineReference, s.ecartPct], ['ancien', 'dvf_ancien', 9.2]);
    assert.ok(s.texte.endsWith(` Repère départemental ECLN : ${ecln.texte}`));
  }
  // Repère des APPARTEMENTS transmis pour un projet de MAISONS → non retenu, dit, ancien conservé.
  const autre = ecartPrixSortie(5200, 'TTC', { ...base, ecln: referenceEcln('64', 'Appartement') });
  assert.deepEqual([autre.referenceUtilisee, autre.origineReference, autre.valeurReferenceEurM2, autre.ecartPct], ['ancien', 'dvf_ancien', 4760, 9.2]);
  assert.match(autre.texte, /Repère départemental ECLN non retenu : il porte sur les appartements, le projet sur les maisons \(aucun autre type substitué\)\.$/);
  // Aucun type de projet connu → ECLN jamais retenu.
  assert.equal(ecartPrixSortie(5200, 'TTC', { ecln: referenceEcln('64', 'Appartement') }).statut, 'sans_reference');
});

test('neuf DVF suffisant : AUCUN changement quand un repère ECLN est transmis (Grande-Ville fictive)', () => {
  const e = construireEtudeMarche(grandeVilleFictive(), {
    centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
    moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
  });
  const neuf = indicateurNeufDepuisEtude(e), ancien = referenceAncienDepuisEtude(e);
  assert.equal(neuf.statut, 'disponible');
  for (const [prix, base] of [[5200, 'TTC'], [5000, 'HT'], [5200, null]] as const) {
    const sans = ecartPrixSortie(prix, base, { neuf, ancien });
    const avec = ecartPrixSortie(prix, base, { neuf, ancien, ecln: referenceEcln('69', 'Appartement') });
    assert.deepEqual(avec, sans);
    assert.equal(avec.origineReference, 'dvf_neuf');
  }
});
