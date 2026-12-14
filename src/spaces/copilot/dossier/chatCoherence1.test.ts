// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/dossier/chatCoherence1.test.ts
// CHAT-COHERENCE-1 (14/12/2026) — essai d'Albé « faisabilité d'un projet de logements sur AP0350 à Ascain » :
//   (1) le « Dossier de décision » disait « Zone au point : Non disponible / Règlement PLU manquant » alors que la carte
//       « Règles du PLU » de la même réponse affichait « UC — Règlement écrit lu » (plu-reglement-v1) ;
//   (2) « 3 · Préparer la sortie » proposait « Ex. bureaux, commerces, locaux d'activité… » pour des logements.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildParcelDossier, pluLuDansLaReponse } from './parcelDossier.ts';
import { decisionStatus } from './dossierCalculations.ts';
import { destinationDemande, orientationSortie } from './parcelStrategy.ts';

const AVERT_ANCIEN = "Le règlement PLU n'est pas collecté par cette étude (il est extrait côté application, page Foncier) : aucune capacité constructive ne peut être déduite d'ici.";
const AVERT_NOUVEAU = "Le règlement PLU n'est pas collecté par cette étude (il est lu dans le chat, au Géoportail de l'urbanisme) : aucune capacité constructive ne peut être déduite d'ici.";
const etude = (avertissement: string) => ({ id: 'study', name: 'get_etude_parcelle', status: 'success', output: { data: {
  parcelle: { idu: '64065000AP0350', code_insee: '64065', surface_m2: 1200, lat: 43.34, lon: -1.62 },
  urbanisme_point: { couches: [{ couche: 'zone-urba', statut: 'erreur', elements: [] }] },
  evidences: [
    { id: 'reglement_plu', label: 'Règlement PLU opposable', value: null, status: 'unavailable', scope: 'parcel',
      source: 'Non collecté par cette étude — extraction assurée côté application (page Foncier)' },
  ],
  avertissements: [avertissement], plan_action: [],
} } });
const pluLu = { id: 'plu', name: 'get_parcel_plu', status: 'success', output: {
  status: 'ok', source: "plu-reglement-v1 — Géoportail de l'urbanisme",
  data: { niveau_de_detail: 'reglement_lu', zone: 'UC', zone_lue: 'UC', document: { type: 'PLU', date_approbation: '2023-02-04', url: 'https://example.invalid/reglement.pdf' }, reglement_extrait: '[Page 1] …' },
} };

test('(1) le règlement lu dans la même réponse remplace « Non disponible / manquant », sans renvoi à la page Foncier', () => {
  const d = buildParcelDossier([etude(AVERT_ANCIEN), pluLu] as never, '2026-12-14T00:00:00Z');
  assert.ok(d);
  assert.equal(d.zone, 'UC');
  assert.equal(d.pluLu?.niveau, 'reglement_lu');
  const ev = d.evidences.find((e) => e.id === 'reglement_plu');
  assert.equal(ev?.status, 'partial');
  assert.match(String(ev?.value), /Zone UC — règlement écrit lu/);
  assert.match(String(ev?.warning), /constructibilité reste à confirmer/);
  const textes = [...d.warnings, ...d.evidences.map((e) => `${e.source} ${e.warning ?? ''}`)].join('\n');
  assert.doesNotMatch(textes, /page Foncier|get_parcel_plu|lu dans le chat, au/);
  assert.ok(d.warnings.some((w) => /Règlement du PLU lu dans cette réponse \(zone UC\) : règles lues, constructibilité à confirmer/.test(w)));
  // Aucune constructibilité inventée : aucun chiffre de surface / capacité n'apparaît.
  assert.doesNotMatch(textes, /\d+\s*m²\s*(de )?(SDP|surface de plancher)/i);
  const statut = decisionStatus(d, [{ id: '64065000AP0350', areaM2: 1200 }]);
  assert.equal(statut.label, 'Analyse à compléter');
  assert.match(statut.detail, /règlement écrit a été lu dans cette réponse ; la constructibilité reste à confirmer/);
});

test('(1) sans règlement lu : constat reformulé (lecture dans le chat), jamais « page Foncier » ni nom d’outil', () => {
  for (const av of [AVERT_ANCIEN, AVERT_NOUVEAU]) {
    const d = buildParcelDossier([etude(av)] as never, '2026-12-14T00:00:00Z');
    assert.ok(d);
    assert.equal(d.zone, null);
    assert.equal(d.pluLu, null);
    assert.equal(d.evidences.find((e) => e.id === 'reglement_plu')?.status, 'unavailable');
    const textes = [...d.warnings, ...d.evidences.map((e) => e.source)].join('\n');
    assert.doesNotMatch(textes, /page Foncier|get_parcel_plu|lu dans le chat, au/);
    assert.ok(d.warnings.some((w) => /demandez au chat de lire le règlement écrit/.test(w)));
  }
});

test('(1) zonage seul : la zone est reprise mais le règlement n’est pas déclaré lu', () => {
  const zonage = { id: 'z', name: 'get_parcel_plu', status: 'success', output: { status: 'ok', source: 'gpu-parcelle-v1', data: { niveau_de_detail: 'zonage_seul', zone: 'UC' } } };
  const d = buildParcelDossier([etude(AVERT_ANCIEN), zonage] as never, '2026-12-14');
  assert.equal(d?.zone, 'UC');
  assert.equal(d?.pluLu?.niveau, 'zonage_seul');
  assert.equal(d?.evidences.find((e) => e.id === 'reglement_plu')?.status, 'unavailable');
  // Un résultat en erreur ou vide est ignoré.
  assert.equal(pluLuDansLaReponse([{ id: 'e', name: 'get_parcel_plu', status: 'success', output: { status: 'not_found', data: { zone: 'UC' } } }] as never), null);
  assert.equal(pluLuDansLaReponse([{ id: 'e', name: 'get_parcel_plu', status: 'error', output: { data: { zone: 'UC' } } }] as never), null);
});

test('(2) « Préparer la sortie » suit la destination demandée', () => {
  const q = 'Je veux étudier la faisabilité d’un projet de logements sur la parcelle AP0350 à Ascain (64310)';
  assert.equal(destinationDemande(q), 'logement');
  const o = orientationSortie(q);
  assert.equal(o.placeholder, 'Ex. logements collectifs, maisons individuelles, résidence seniors…');
  assert.equal(o.programmeParDefaut, 'Logements');
  assert.doesNotMatch(o.placeholder, /bureaux/);
  assert.equal(destinationDemande('Faisabilité de bureaux et commerces à Bayonne'), 'tertiaire');
  assert.equal(orientationSortie('Faisabilité de bureaux à Bayonne').placeholder, 'Ex. bureaux, commerces, locaux d’activité…');
  assert.equal(orientationSortie('Faisabilité de bureaux à Bayonne').programmeParDefaut, '');
  for (const neutre of [null, '', 'Étudie la parcelle AP0350 à Ascain', 'Logements et commerces en rez-de-chaussée']) {
    assert.equal(destinationDemande(neutre), null, String(neutre));
    assert.equal(orientationSortie(neutre).placeholder, 'Ex. logements, hôtel, résidence services, commerces…');
  }
  assert.equal(destinationDemande('Programme de 12 maisons individuelles'), 'logement');
});
