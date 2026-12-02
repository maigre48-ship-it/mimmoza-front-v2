// supabase/functions/_shared/marche/etudeMarche.test.ts
// MARCHE-1 — moteur d'étude de marché DVF et bloc `etude_marche`. Données FICTIVES (__fixtures__/dvf-fictif.ts).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Deno : deno test --no-lock --no-check -A <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  construireEtudeMarche, etapesElargissement, moisAvant, NATURE_VEFA, SEUILS, sansAberrants, statsSegment, typologies, ventesDepuisLignes,
  type EtudeMarcheDvf, type LigneDvf, type ParametresEtude,
} from './etudeMarche.ts';
import { blocDepuisEtude, etudePourChat, LIMITES_CHAT } from './blocEtudeMarche.ts';
import { validerBloc } from '../conversation/blocs.ts';
import {
  GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE, VILLAGE_FICTIF, villageFictif, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive,
} from './__fixtures__/dvf-fictif.ts';

const AUJ = '2026-12-02';
const params = (c: { insee: string; nom: string; lat: number; lon: number }, o: Partial<ParametresEtude> = {}): ParametresEtude => ({
  centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: AUJ, moisDisponibles: 72,
  commune: { insee: c.insee, nom: c.nom }, source: SOURCE_FICTIVE, ...o,
});

test('lignes → ventes : doublons fusionnés, ventes groupées, VEFA sans surface, bornes, adjudications', () => {
  const { ventes, exclusions, vefaSansSurface } = ventesDepuisLignes(grandeVilleFictive());
  assert.equal(exclusions.doublons_lignes, 15, '15 lignes répétées sur une seconde parcelle');
  assert.equal(exclusions.vente_groupee, 12, '12 mutations à deux logements');
  assert.equal(exclusions.hors_bornes, 2);
  assert.equal(exclusions.nature_non_retenue, 5, 'adjudications');
  assert.equal(vefaSansSurface, 10);
  assert.equal(ventes.filter((v) => v.segment === 'neuf').length, 30);
  // Une dépendance sur la mutation ne crée pas de vente groupée ni de doublon.
  assert.equal(ventes.filter((v) => v.segment === 'ancien').length, 360 + 2 /* aberrants dans les bornes */);
  assert.ok(ventes.every((v) => v.prixM2 >= 500 && v.prixM2 <= 25000));
});

test('valeurs aberrantes : écartées par segment et type (1,5 IQR sur le logarithme)', () => {
  const { ventes } = ventesDepuisLignes(grandeVilleFictive());
  const { aberrantes } = sansAberrants(ventes);
  const prix = aberrantes.map((v) => v.prixM2);
  assert.ok(prix.includes(23000) && prix.includes(800), `aberrants attendus, obtenus ${prix.join(', ')}`);
  // Sous SEUILS.quartiles ventes, rien n'est écarté (pas de statistique sur trop peu de points).
  assert.equal(sansAberrants(ventesDepuisLignes(villageFictif()).ventes).aberrantes.length, 0);
});

test('grande ville FICTIVE : pas d’élargissement, neuf et ancien distincts, évolution, typologies, carte, sources datées', () => {
  const e = construireEtudeMarche(grandeVilleFictive(), params(GRANDE_VILLE_FICTIVE));
  assert.equal(e.statut, 'ok');
  assert.deepEqual(e.perimetre.retenu, { rayonM: 1000, mois: 24 });
  assert.equal(e.perimetre.elargissements.length, 0);
  assert.ok(e.transactions >= SEUILS.eleve);
  assert.equal(e.confiance, 'elevee');
  const { ancien, neuf } = e.segments;
  assert.ok(ancien.mediane! > 3000 && ancien.mediane! < 6500, `médiane ancien ${ancien.mediane}`);
  assert.ok(neuf.mediane! > 5000 && neuf.mediane! < 6300, `médiane neuf ${neuf.mediane}`);
  assert.equal(ancien.fourchette?.nature, 'q1_q3');
  assert.ok(ancien.fourchette!.bas <= ancien.mediane! && ancien.mediane! <= ancien.fourchette!.haut);
  assert.equal(ancien.transactions + neuf.transactions, e.transactions);
  // Typologies : la somme des effectifs = ventes retenues ; parts ≈ 100 %.
  assert.equal(e.typologies.reduce((a, t) => a + t.transactions, 0), e.transactions);
  assert.ok(Math.abs(e.typologies.reduce((a, t) => a + t.partPct, 0) - 100) < 1);
  assert.ok(e.typologies.every((t) => t.mediane === null || t.transactions >= SEUILS.mediane));
  // Évolution calculée (12 mois vs 12 précédents) et série annuelle.
  assert.notEqual(e.evolution.pct, null, e.evolution.motif ?? '');
  assert.ok(e.serie.length >= 4);
  // Carte : seulement des points géolocalisés, bornés.
  assert.ok(e.carte.points.length > 0 && e.carte.points.length <= SEUILS.points);
  assert.ok(e.carte.points.every((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)));
  // Sources : date de lecture et « données jusqu'au » = vente la plus récente du périmètre.
  const derniere = [...e.comparables.map((c) => c.date)].sort().pop()!;
  assert.equal(e.sources[0].luLe, AUJ);
  assert.ok(e.sources[0].donneesJusquau! >= derniere);
  // MARCHE-2 (règle changée) : médianes par type, référence en tête.
  assert.match(e.synthese, /Ancien — appartements : médiane .* €\/m² sur \d+ ventes/);
  assert.match(e.synthese, /Neuf \(VEFA\) — appartements : médiane/);
  assert.ok(e.avertissements.some((a) => /Nettoyage DVF/.test(a) && /vente groupée/.test(a)));
});

test('ville moyenne FICTIVE : rayon élargi et DÉCLARÉ, neuf absent dit absent, jamais estimé', () => {
  const e = construireEtudeMarche(villeMoyenneFictive(), params(VILLE_MOYENNE_FICTIVE));
  assert.notDeepEqual(e.perimetre.retenu, e.perimetre.demande);
  assert.ok(e.perimetre.elargissements[0].startsWith(`Moins de ${SEUILS.robuste} ventes sur 1 km, 24 mois : périmètre élargi à`));
  assert.ok(e.transactions >= SEUILS.robuste);
  assert.equal(e.segments.neuf.transactions, 0);
  assert.equal(e.segments.neuf.mediane, null);
  assert.equal(e.segments.neuf.moyenne, null);
  assert.equal(e.segments.neuf.fourchette, null);
  const manque = e.manques.find((m) => m.startsWith('Prix du neuf'));
  assert.ok(manque && /3 VEFA sans surface/.test(manque) && /ne l’estime pas/.test(manque), manque);
  assert.match(e.synthese, /Neuf : aucune vente en VEFA exploitable dans DVF, référence absente \(non estimée\)/); // MARCHE-2 : libellé
  assert.notEqual(e.confiance, 'elevee', 'élargi : jamais « élevée »');
});

test('village FICTIF : échantillon faible signalé, commune entière sur 60 mois, min–max, évolution non calculée', () => {
  const e = construireEtudeMarche(villageFictif(), params(VILLAGE_FICTIF));
  assert.deepEqual(e.perimetre.retenu, { rayonM: null, mois: 60 });
  // MARCHE-2 (règle changée) : 60 mois comptés depuis la fin des données (08/10/2025), plus depuis le 02/12/2026 :
  // la vente du 14/09/2021 y entre.
  assert.equal(e.transactions, 6, 'la vente de 09/2021 est dans les 60 mois de données');
  assert.equal(e.echantillonFaible, true);
  assert.equal(e.confiance, 'faible');
  assert.ok(e.avertissements[0].startsWith('Échantillon faible : 6 vente(s)'));
  assert.ok(e.avertissements.some((a) => /communes voisines ne sont pas lues/.test(a)));
  assert.equal(e.segments.ancien.mediane, 1408, '1195, 1347, 1406, 1409, 1467, 1571 €/m² → (1406 + 1409) / 2 (calcul à la main)');
  assert.equal(e.segments.ancien.fourchette?.nature, 'min_max');
  assert.equal(e.evolution.pct, null);
  assert.ok(e.manques.some((m) => m.startsWith('Évolution des prix (ancien, maisons) : évolution non calculée'))); // MARCHE-2 : par type
  assert.ok(e.manques.some((m) => /pièces non renseignées/i.test(m)));
});

test('aucune vente : statut vide, rien de publié, bloc absent', () => {
  const e = construireEtudeMarche([], params(VILLAGE_FICTIF));
  assert.equal(e.statut, 'vide');
  assert.equal(e.segments.ancien.mediane, null);
  assert.match(e.synthese, /Aucune vente de logement exploitable/);
  assert.equal(blocDepuisEtude(e, { ref: 'test:99301' }), null);
});

test('moins de 5 ventes : aucune médiane, motif explicite ; typologie sans médiane', () => {
  const quatre = villageFictif().slice(2);
  const s = statsSegment('ancien', ventesDepuisLignes(quatre).ventes);
  assert.equal(s.transactions, 4);
  assert.equal(s.mediane, null);
  assert.equal(s.moyenne, null);
  assert.match(s.motif ?? '', /4 vente\(s\) ancien seulement/);
  assert.ok(typologies(ventesDepuisLignes(quatre).ventes).every((t) => t.mediane === null));
});

test('le filtre de type est respecté (hors_type compté) et VEFA ≠ ancien', () => {
  const { ventes, exclusions } = ventesDepuisLignes(villeMoyenneFictive(), 'Maison');
  assert.ok(ventes.every((v) => v.type === 'Maison'));
  assert.ok(exclusions.hors_type > 0);
  const vefa: LigneDvf = { id_mutation: 'FICTIF-X', date_mutation: '2025-01-02', nature_mutation: NATURE_VEFA, valeur_fonciere: '300000', type_local: 'Appartement', surface_reelle_bati: '60' };
  assert.equal(ventesDepuisLignes([vefa]).ventes[0].segment, 'neuf');
});

test('étapes d’élargissement et dates', () => {
  assert.deepEqual(etapesElargissement(1000, 24, true), [{ rayonM: 1000, mois: 24 }, { rayonM: 2000, mois: 24 }, { rayonM: 2000, mois: 36 }, { rayonM: null, mois: 60 }]);
  assert.deepEqual(etapesElargissement(1000, 24, false), [{ rayonM: null, mois: 24 }, { rayonM: null, mois: 36 }, { rayonM: null, mois: 60 }]);
  assert.equal(moisAvant('2026-03-31', 1), '2026-02-28');
  assert.equal(moisAvant('2026-12-02', 24), '2024-12-02');
  // Données lues sur 24 mois seulement : les étapes plus longues sont sautées.
  const e = construireEtudeMarche(villageFictif(), params(VILLAGE_FICTIF, { moisDisponibles: 24 }));
  assert.ok((e.perimetre.retenu.mois) <= 24);
});

test('déterminisme : mêmes lignes, même étude', () => {
  const a = construireEtudeMarche(grandeVilleFictive(), params(GRANDE_VILLE_FICTIVE));
  const b = construireEtudeMarche(grandeVilleFictive(), params(GRANDE_VILLE_FICTIVE));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

function bloc(e: EtudeMarcheDvf) {
  const b = blocDepuisEtude(e, { ref: `dvf-comparables-v1:${e.perimetre.commune?.insee}` });
  assert.ok(b);
  const v = validerBloc(b);
  assert.equal(v.erreur, null, JSON.stringify(v.erreur));
  return b!;
}

test('bloc etude_marche : valide, chaque chiffre porte sa référence ET sa date, neuf / ancien séparés', () => {
  const e = construireEtudeMarche(grandeVilleFictive(), params(GRANDE_VILLE_FICTIVE));
  const b = bloc(e);
  assert.equal(b.prixM2?.chiffre.valeur, e.reference.ancien.mediane); // MARCHE-2 : prix principal = type de référence
  assert.equal(b.typeReference, e.reference.type);
  assert.equal(b.transactions, e.transactions);
  const chiffres = [b.prixM2!.chiffre, b.fourchette!.bas, b.fourchette!.haut, b.evolution!.chiffre,
    ...b.segments!.flatMap((s) => [s.mediane, s.moyenne, s.fourchette?.bas, s.fourchette?.haut]),
    ...b.typologies!.map((t) => t.mediane)].filter((c) => !!c);
  assert.ok(chiffres.length >= 10);
  for (const c of chiffres) {
    assert.equal(c!.source, 'calcule');
    assert.match(c!.ref, /^dvf-comparables-v1:99101#/);
    assert.equal(c!.date, e.sources[0].donneesJusquau);
  }
  // MARCHE-2 : totaux (tous types) puis une ligne par type vendu.
  assert.deepEqual(b.segments!.map((s) => `${s.segment}${s.typeBien ? `:${s.typeBien}` : ''}`), ['ancien', 'neuf', 'ancien:Appartement', 'ancien:Maison', 'neuf:Appartement']);
  assert.equal(b.sources[0].date, e.sources[0].donneesJusquau);
  assert.ok(b.carte && b.carte.points.length === e.carte.points.length);
  assert.ok(b.serie!.length >= 3);
});

test('bloc : neuf absent → segment neuf sans chiffre et manque affiché ; village → avertissement', () => {
  const b = bloc(construireEtudeMarche(villeMoyenneFictive(), params(VILLE_MOYENNE_FICTIVE)));
  const neuf = b.segments!.find((s) => s.segment === 'neuf')!;
  assert.equal(neuf.mediane, null);
  assert.equal(neuf.moyenne, null);
  assert.ok(b.manques!.some((m) => /ne l’estime pas/.test(m)));
  const v = bloc(construireEtudeMarche(villageFictif(), params(VILLAGE_FICTIF)));
  assert.equal(v.confiance, 'faible');
  assert.ok(v.avertissements!.some((a) => a.startsWith('Échantillon faible')));
  assert.equal(v.fourchette?.nature, 'min_max');
  assert.equal(v.evolution, undefined);
});

test('étude relayée au modèle : bornée, même chiffres, consigne de citation', () => {
  const e = construireEtudeMarche(grandeVilleFictive(), params(GRANDE_VILLE_FICTIVE));
  const c = etudePourChat(JSON.parse(JSON.stringify(e)))!;
  assert.ok((c.carte as { points: unknown[] }).points.length <= LIMITES_CHAT.points);
  assert.ok((c.comparables as unknown[]).length <= LIMITES_CHAT.comparables);
  assert.deepEqual(c.segments, JSON.parse(JSON.stringify(e.segments)));
  assert.match(String(c.consigne), /sans jamais l’estimer/);
  assert.equal(etudePourChat({ version: 'autre' }), null);
  // Le bloc construit depuis la version compacte reste valide (c'est celle que voit copilot-chat).
  assert.equal(validerBloc(blocDepuisEtude(c, { ref: 'dvf-comparables-v1:99101' })).erreur, null);
});

test('contrat : champs MARCHE-1 refusés s’ils sont mal formés', () => {
  const b = bloc(construireEtudeMarche(grandeVilleFictive(), params(GRANDE_VILLE_FICTIVE)));
  const s0 = b.segments![0];
  assert.notEqual(validerBloc({ ...b, segments: [{ ...s0, segment: 'luxe' }] }).erreur, null);
  assert.notEqual(validerBloc({ ...b, segments: [s0, s0] }).erreur, null, 'segment en double');
  assert.notEqual(validerBloc({ ...b, segments: [{ ...s0, fourchette: { nature: 'q1_q3', bas: s0.fourchette!.haut, haut: s0.fourchette!.bas } }] }).erreur, null);
  assert.notEqual(validerBloc({ ...b, prixM2: { statistique: 'median', chiffre: { ...b.prixM2!.chiffre, date: '02/12/2026' } } }).erreur, null, 'date non ISO');
  assert.notEqual(validerBloc({ ...b, carte: { ...b.carte!, points: [{ lat: 95, lon: 0, prixM2: 1, segment: 'ancien', date: null }] } }).erreur, null);
  // Ancien bloc (sans les champs MARCHE-1) : toujours valide.
  const ancienFormat: Record<string, unknown> = { ...b };
  for (const k of ['segments', 'typologies', 'carte', 'manques', 'avertissements', 'perimetre']) delete ancienFormat[k];
  assert.equal(validerBloc({ ...ancienFormat, prixM2: { statistique: 'median', chiffre: { valeur: 4000, unite: 'EUR_M2', source: 'calcule', ref: 'x' } } }).erreur, null);
});
