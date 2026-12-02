// supabase/functions/_shared/marche/etudeMarche-reel.test.ts
// MARCHE-2 — moteur d'étude de marché sur des EXTRAITS DVF RÉELS (Ascain, Lyon 3e, Bayonne ; geo-dvf, Licence Ouverte 2.0,
// fichiers 2021-2025 lus le 02/12/2026 — provenance dans __fixtures__/dvf-reel.ts). Chiffres attendus vérifiés à la main
// dans le CSV (journal MARCHE-2 § 3) et identiques à ceux des fichiers complets.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Deno : deno test --no-lock --no-check -A <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireEtudeMarche, etudeDepuisVentes, SEUILS, ventesDepuisLignes, type ParametresEtude } from './etudeMarche.ts';
import { blocDepuisEtude, etudePourChat } from './blocEtudeMarche.ts';
import { validerBloc } from '../conversation/blocs.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from './__fixtures__/dvf-reel.ts';

const params = (o: Partial<ParametresEtude> = {}): ParametresEtude => ({
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, ...o,
});
const ascain = (o: Partial<ParametresEtude> = {}) => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), params(o));

test('Ascain réel : période ancrée sur la DERNIÈRE DATE des données (22/12/2025), pas sur le 02/12/2026, décalage dit', () => {
  const e = ascain();
  assert.equal(e.perimetre.jusquau, '2025-12-22');
  assert.equal(e.perimetre.depuis, '2023-12-23');
  assert.equal(e.perimetre.libelle, '1 km, 24 mois, ventes du 23/12/2023 au 22/12/2025');
  assert.deepEqual(e.decalage, { finDonnees: '2025-12-22', aujourdhui: '2026-12-02', mois: 12 });
  assert.equal(e.sources[0].donneesJusquau, '2025-12-22');
  assert.ok(e.avertissements.some((a) => a.startsWith('Décalage de publication : les DVF s’arrêtent au 22/12/2025')));
  assert.match(e.synthese, /Données DVF jusqu’au 22\/12\/2025 \(publication décalée d’environ 12 mois\)/);
  // La date du jour ne déplace plus la période : un an plus tard, mêmes ventes.
  const plusTard = ascain({ aujourdhui: '2027-12-02' });
  assert.equal(plusTard.transactions, e.transactions);
});

test('Ascain réel : appartements et maisons SÉPARÉS ; référence = type du projet (collectif → appartements)', () => {
  const e = ascain({ typeProjet: 'collectif' });
  assert.equal(e.reference.type, 'Appartement');
  assert.equal(e.reference.choix, 'type_projet');
  const a = e.parType.ancien.Appartement, m = e.parType.ancien.Maison;
  assert.equal(a.transactions, 17);
  assert.equal(a.mediane, 4458);
  assert.deepEqual(a.fourchette, { nature: 'q1_q3', bas: 3774, haut: 4707 });
  assert.equal(m.transactions, 26);
  assert.equal(m.mediane, 4760);
  assert.equal(e.segments.ancien.transactions, 43, 'total tous types : effectif seulement');
  assert.match(e.synthese, /^Ancien — appartements : médiane 4 458 €\/m² sur 17 ventes \(1 km, 24 mois/);
  // Sans type de projet : les deux types sont donnés, le plus vendu en tête.
  const sans = ascain();
  assert.equal(sans.reference.type, 'Maison');
  assert.equal(sans.reference.choix, 'majoritaire');
  assert.match(sans.synthese, /^Ancien — maisons : médiane 4 760 €\/m² sur 26 ventes ; appartements : médiane 4 458 €\/m² sur 17 ventes/);
});

test('Ascain réel : aberrants calculés DANS le périmètre, par segment × type, 3 écarts interquartiles, chacun justifié', () => {
  const e = ascain();
  assert.equal(e.exclusions.aberrant, 1);
  const d = e.detailExclusions.find((x) => x.motif === 'aberrant')!;
  assert.equal(d.id, '2025-832893', 'maison de 157 m² vendue 138 000 € le 17/06/2025');
  assert.equal(d.prixM2, 879);
  assert.match(d.detail, /^879 €\/m² hors de \[\d+ ; \d+\] \(3 écarts interquartiles, ancien × Maison, 27 ventes\)$/);
  // Écartée par MARCHE-1 (1,5 écart interquartile sur toute la commune), gardée maintenant : appartement de 49 m² à 100 000 €.
  const gardee = e.comparables.find((c) => c.id === '2025-834909');
  assert.ok(gardee && gardee.prixM2 === 2041);
  // Écarts du périmètre, un par un : 3 ventes groupées, 2 VEFA sans surface ; les doublons sont des lignes fusionnées.
  assert.deepEqual({ ...e.exclusions }, { nature_non_retenue: 1, sans_logement: 5, vente_groupee: 3, sans_surface_ou_prix: 2, hors_type: 0, hors_bornes: 0, aberrant: 1, doublons_lignes: 7 });
  assert.ok(e.detailExclusions.some((x) => x.id === '2025-834429' && x.motif === 'vente_groupee' && x.detail === '2 logements pour une seule valeur foncière'));
  assert.ok(e.detailExclusions.some((x) => x.id === '2024-784606' && x.motif === 'sans_surface_ou_prix'));
});

test('Ascain réel : ventes vérifiées à la main dans le CSV (valeur foncière / surface)', () => {
  const v = ventesDepuisLignes(extraitReel('ascain-64065-extrait.csv')).ventes;
  const par = (id: string) => v.find((x) => x.id === id)!;
  assert.deepEqual([par('2025-834130').valeurEur, par('2025-834130').surfaceM2, par('2025-834130').prixM2], [214750, 46, 4668]); // 214 750 / 46 = 4 668,5
  assert.deepEqual([par('2024-785625').valeurEur, par('2024-785625').surfaceM2, par('2024-785625').prixM2], [315000, 62, 5081]); // 315 000 / 62 = 5 080,6
  assert.equal(par('2024-785625').lignesFusionnees, 0, 'les 3 dépendances ne sont ni des doublons ni des logements');
});

test('Ascain réel : évolution PAR TYPE, « indicatif » sous 20 ventes par période, jamais en % brut dans le bloc', () => {
  const e = ascain({ typeProjet: 'collectif' });
  const ev = e.evolutionParType.Appartement;
  assert.deepEqual([ev.precedente.n, ev.recente.n, ev.pct, ev.indicatif], [8, 9, 0.9, true]);
  assert.equal(ev.recente.au, '2025-12-22');
  assert.match(e.synthese, /Évolution de l’ancien \(appartements\) sur un an : \+0,9 % \(indicatif : 8 puis 9 ventes, moins de 20 dans une période\)/);
  const b = blocDepuisEtude(e, { ref: 'dvf-comparables-v1:64065' })!;
  assert.equal(validerBloc(b).erreur, null, JSON.stringify(validerBloc(b).erreur));
  assert.match(b.evolution!.periode, /indicatif \(8 puis 9 ventes\)/);
  assert.equal(SEUILS.evolutionFiable, 20);
});

test('Ascain réel : neuf absent (VEFA sans surface ni Carrez) dit absent, jamais estimé', () => {
  const e = ascain();
  assert.equal(e.segments.neuf.transactions, 0);
  assert.equal(e.surfacesNeuf.vefaSansSurface, 2);
  assert.ok(e.manques.some((m) => /2 VEFA sans surface bâtie ni Carrez déclarée/.test(m) && /ne l’estime pas/.test(m)));
});

test('Lyon 3e et Bayonne réels : neuf lu par la surface Carrez du lot unique, groupées et dépendances écartées', () => {
  const lyon = ventesDepuisLignes(extraitReel('lyon3-69383-extrait.csv'));
  const l = Object.fromEntries(lyon.ventes.map((v) => [v.id, v]));
  assert.deepEqual([l['2021-1139197'].sourceSurface, l['2021-1139197'].prixM2, l['2021-1139197'].typeDeclare], ['surface_reelle_bati', 6603, true]); // 449 000 / 68
  assert.deepEqual([l['2021-1146922'].sourceSurface, l['2021-1146922'].surfaceM2, l['2021-1146922'].prixM2, l['2021-1146922'].typeDeclare], ['carrez', 78.61, 5317, false]); // 418 000 / 78,61
  assert.equal(l['2021-1149381'].prixM2, 6167); // 377 000 / 61,13
  const ecart = Object.fromEntries(lyon.ecartees.map((x) => [x.id, x]));
  assert.equal(ecart['2021-1139206'].motif, 'sans_surface_ou_prix');
  // Dépendances DÉCLARÉES avec une surface Carrez (18 000 € pour 23,84 m²…) : pas des logements.
  for (const id of ['2024-828431', '2024-835556', '2024-838975']) assert.equal(ecart[id].motif, 'sans_logement', id);
  const bay = ventesDepuisLignes(extraitReel('bayonne-64102-extrait.csv'));
  assert.deepEqual(bay.ventes.map((v) => [v.id, v.surfaceM2, v.prixM2]), [['2024-783225', 141.29, 5308], ['2024-783365', 41.05, 7622], ['2024-783784', 47.13, 5580]]);
  const g = Object.fromEntries(bay.ecartees.map((x) => [x.id, x]));
  assert.equal(g['2024-784590'].detail, 'VEFA de 2 lots avec surface Carrez pour une seule valeur foncière');
  assert.equal(g['2023-871604'].detail, 'VEFA de 10 lots avec surface Carrez pour une seule valeur foncière');
  // Étude : part du Carrez documentée.
  const e = etudeDepuisVentes(bay, { ...params(), centre: null, centreOrigine: null, rayonM: 1000, commune: { insee: '64102', nom: 'Bayonne' } });
  assert.equal(e.surfacesNeuf.carrez, 3);
  assert.equal(e.surfacesNeuf.partCarrezPct, 100);
  assert.ok(e.avertissements.some((a) => /3 vente\(s\) en VEFA sur 3 lues par la surface Carrez/.test(a)));
});

test('VEFA Carrez : garde-fous (surface < 9 m² ou < 1 500 €/m² → écartée, justifiée)', () => {
  const l = (id: string, v: string, s: string) => ({ id_mutation: id, date_mutation: '2025-01-02', nature_mutation: "Vente en l'état futur d'achèvement", valeur_fonciere: v, id_parcelle: 'P', lot1_numero: '1', lot1_surface_carrez: s });
  const r = ventesDepuisLignes([l('A', '30000', '25'), l('B', '60000', '8'), l('C', '250000', '50')]);
  assert.deepEqual(r.ventes.map((v) => v.id), ['C']);
  assert.ok(r.ecartees.every((x) => x.motif === 'hors_bornes' && /lot vraisemblablement non habitable/.test(x.detail)));
});

test('Ascain réel : étude relayée au modèle (type de référence, par type, décalage) et bloc valide', () => {
  const e = ascain({ typeProjet: 'collectif' });
  const c = etudePourChat(JSON.parse(JSON.stringify(e)))!;
  assert.deepEqual(c.reference, { type: 'Appartement', choix: 'type_projet' });
  assert.equal((c.parType as Record<string, Record<string, { mediane: number }>>).ancien.Appartement.mediane, 4458);
  assert.equal((c.decalage as { finDonnees: string }).finDonnees, '2025-12-22');
  assert.match(String(c.consigne), /jamais une médiane tous types/);
  const b = blocDepuisEtude(c, { ref: 'dvf-comparables-v1:64065' })!;
  assert.equal(validerBloc(b).erreur, null);
  assert.equal(b.typeReference, 'Appartement');
  assert.equal(b.prixM2!.chiffre.valeur, 4458);
  assert.equal(b.prixM2!.chiffre.date, '2025-12-22');
});
