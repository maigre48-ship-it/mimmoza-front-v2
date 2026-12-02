// supabase/functions/_shared/urbanisme/enveloppe-urba2.test.ts — URBA-2 : enveloppe avec façade sur rue, reculs par
// arête, hauteur relative à la voie, bandes (épannelage), valeurs graphiques, polygone WGS 84. Géométries FICTIVES.
import * as na from 'node:assert/strict';
import { aire, anneauMetres, calculerEnveloppe, retraitParAretes, retraitParDemiPlans } from './enveloppe.ts';
import { extraireRegles } from './regles.ts';
import { extraireGabarit } from './gabarit.ts';
import { identifierVoirie } from './voirie.ts';
import { pagesAscainUC, rectangle } from './fixtures/jeux.ts';

const LAT = 43.35, LON = -1.62;
const kx = 111_320 * Math.cos((LAT * Math.PI) / 180), ky = 110_574;
const ll = (x: number, y: number) => [LON + x / kx, LAT + y / ky];
const parcelle = rectangle(LAT, LON, 40, 30);
const rue = { features: [{ type: 'Feature', properties: { nature: 'Route à 1 chaussée', largeur_de_chaussee: 6, nom_voie_ban_gauche: 'Rue Fictive' }, geometry: { type: 'LineString', coordinates: [ll(-30, -6), ll(80, -6)] } }] };
const enFace = { features: [{ type: 'Feature', properties: { idu: 'X' }, geometry: { type: 'Polygon', coordinates: [[ll(-10, -40), ll(60, -40), ll(60, -12), ll(-10, -12), ll(-10, -40)]] } }] };
const voirie = () => identifierVoirie({ geometrie: parcelle, troncons: rue, voisines: enFace });

const DOC = { libelle: 'PLU FICTIF', url: null };
const regles = (texte: string) => extraireRegles({ pages: [{ page: 20, texte }], zone: 'UA', document: DOC }).regles;
const TEXTE = 'ARTICLE UA 6 - Implantation par rapport aux voies et emprises publiques\nLes constructions doivent être implantées avec un recul minimum de 4 mètres par rapport à l’alignement.\n' +
  'ARTICLE UA 7 - Implantation par rapport aux limites séparatives\nLes constructions doivent être implantées en retrait d’au moins 3 mètres des limites séparatives.\n' +
  'ARTICLE UA 10 - Hauteur maximale des constructions\nLa hauteur des constructions ne peut excéder 15 mètres. En bordure de voie : H ≤ L.';

Deno.test('retrait par arête = retrait uniforme quand toutes les distances sont égales ; distances différentes respectées', () => {
  const r = anneauMetres(parcelle)!;
  na.ok(Math.abs(aire(retraitParAretes(r, [10, 10, 10, 10])) - aire(retraitParDemiPlans(r, 10))) < 1e-6);
  na.ok(Math.abs(aire(retraitParAretes(r, [4, 3, 3, 3])) - (40 - 6) * (30 - 7)) < 1e-6);
});

Deno.test('façade identifiée : 4 m sur la rue, 3 m ailleurs ; hauteur limitée par H ≤ L (12 m + 4 m de recul) ; polygone WGS 84', () => {
  const rg = regles(TEXTE);
  const g = extraireGabarit({ pages: [{ page: 20, texte: TEXTE }], document: DOC });
  const e = calculerEnveloppe({ regles: rg, surface_m2: 1200, geometrie: parcelle, voirie: voirie(), gabarit: g });
  na.equal(e.reculs.mode, 'facade_identifiee'); na.deepEqual([e.reculs.voie_m, e.reculs.limites_m], [4, 3]);
  na.equal(e.emprise_max_m2, 782);                                       // (40 − 6) × (30 − 7)
  na.deepEqual(e.facade!.aretes, [0]); na.equal(e.facade!.largeur_voie_m, 12);
  na.equal(e.hauteur_voie!.hauteur_m, 16); na.equal(e.hauteur_max_m, 15); // 15 m (règle) < 16 m (H ≤ L)
  na.equal(e.polygone!.length, 5); na.deepEqual(e.polygone![0], e.polygone![4]);
  na.equal(e.facade!.segments.length, 1);
  na.ok(e.hypotheses.some((h) => /Façade sur rue identifiée/.test(h)) && e.hypotheses.some((h) => /lexique/.test(h)));
});

Deno.test('rue étroite : H ≤ L devient la règle limitante', () => {
  const etroite = { features: [{ type: 'Feature', properties: { idu: 'X' }, geometry: { type: 'Polygon', coordinates: [[ll(-10, -40), ll(60, -40), ll(60, -8), ll(-10, -8), ll(-10, -40)]] } }] };
  const rue4 = { features: [{ ...rue.features[0], properties: { ...rue.features[0].properties, largeur_de_chaussee: 4 }, geometry: { type: 'LineString', coordinates: [ll(-30, -4), ll(80, -4)] } }] };
  const v = identifierVoirie({ geometrie: parcelle, troncons: rue4, voisines: etroite });
  const e = calculerEnveloppe({ regles: regles(TEXTE), surface_m2: 1200, geometrie: parcelle, voirie: v, gabarit: extraireGabarit({ pages: [{ page: 20, texte: TEXTE }], document: DOC }) });
  na.equal(e.hauteur_max_m, 12); na.match(e.hauteur_limitante!, /H ≤ L/);    // 8 m + 4 m de recul
  na.equal(e.niveaux, 4);
});

Deno.test('bande de 20 m (épannelage) : emprise dans la bande et au-delà, SDP par bande ; au-delà sans hauteur lue → non comptée', () => {
  const texte = `${TEXTE}\nARTICLE UA 6 bis - Implantation par rapport aux voies\nLes constructions sont implantées dans une bande de constructibilité de 20 mètres comptée à partir de l’alignement.`;
  const g = extraireGabarit({ pages: [{ page: 20, texte }], document: DOC });
  na.equal(g.bandes[0].profondeur_m, 20);
  const e = calculerEnveloppe({ regles: regles(TEXTE), surface_m2: 1200, geometrie: parcelle, voirie: voirie(), gabarit: g });
  na.equal(e.bandes.length, 2);
  na.equal(e.bandes[0].aire_m2, 34 * 16);                               // de 4 m (recul) à 20 m de l'alignement
  na.equal(e.bandes[1].aire_m2, 34 * 7); na.equal(e.bandes[1].hauteur_max_m, null);
  na.equal(e.surface_plancher_brute_m2, 34 * 16 * 5);                     // 15 m → 5 niveaux, au-delà non compté
  na.ok(e.explications.some((x) => /NON comptée/.test(x)));
});

Deno.test('hauteur graphique écrite au GPU (25 m) ne relève jamais la hauteur ; 9 m l’abaisse', () => {
  const rg = regles(TEXTE);
  na.equal(calculerEnveloppe({ regles: rg, surface_m2: 1200, geometrie: parcelle, graphiques: [{ cle: 'hauteur_max_m', valeur: 25, libelle: 'Hauteur maximale 25 m' }] }).hauteur_max_m, 15);
  const e = calculerEnveloppe({ regles: rg, surface_m2: 1200, geometrie: parcelle, graphiques: [{ cle: 'hauteur_max_m', valeur: 9, libelle: 'Hauteur maximale 9 m' }] });
  na.equal(e.hauteur_max_m, 9); na.match(e.hauteur_limitante!, /reportée au plan/);
});

Deno.test('sans compléments : enveloppe d’URBA-1 inchangée (Ascain UC, règles RÉELLES, terrain FICTIF)', () => {
  const rg = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null } }).regles;
  const e = calculerEnveloppe({ regles: rg, surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) });
  na.equal(e.emprise_max_m2, 200); na.equal(e.hauteur_max_m, 7); na.equal(e.surface_plancher_brute_m2, 400);
  na.equal(e.reculs.mode, 'pourtour'); na.equal(e.facade, null); na.deepEqual(e.bandes, []);
});
