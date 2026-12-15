// supabase/functions/copilot-chat/agent/m01-commune-1.test.ts
// M01-COMMUNE-1 — M01 ne livre JAMAIS une autre commune que celle demandée (interrupteur COPILOT_M01_COMMUNE_GARDEE).
// Incident du 15/12 (mission à la carte 330b348d) : « Ascain, parcelles AI0001 et AI0002 » résolu en 18015000AW0739
// (Aubigny-sur-Nère) par le géocodage BAN du texte. Sans réseau ni base ni modèle :
//   · cadastre SIMULÉ : AI0002 = réponse RÉELLE d'API Carto enregistrée (__fixtures__/cadastre-reel.json) ; AI0001 et
//     AW0739 = réponses FICTIVES de même forme (contour d'AI0002 décalé ; propriétés d'Aubigny reprises de l'IDU de l'incident) ;
//   · référentiel des communes SIMULÉ avec les codes INSEE d'Ascain (64065, réel) et d'Aubigny-sur-Nère (18015, réel,
//     lu dans l'IDU de l'incident) ; « Ciboure » 64189 sert de commune voisine ;
//   · géocodeur BAN SIMULÉ qui rend la parcelle d'Aubigny (ce qu'il a rendu le 15/12), pour prouver qu'il n'est plus appelé.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/m01-commune-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { devisDeSelection, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../../_shared/mission-carte/execution.ts';
import { API_CARTO_CADASTRE, GEO_COMMUNES, resoudreReferenceCadastrale, type Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import {
  INTERRUPTEUR_M01_COMMUNE_GARDEE, communeDeLAdresse, idusStructures, lireTerrainCadastral, m01CommuneGardeeActif, terrainDepuisIdus, verifierCommune,
} from '../../_shared/mission-carte/commune-gardee.ts';
import { lireReferencesCadastrales } from '../../_shared/mission-carte/references-cadastrales.ts';
import { OUTIL_MISSION_CARTE_DEF, actionMissionDuMessage, executerOutilMissionCarte, outilsMissionCarte } from './mission-carte.ts';
import { executeursReels, recapParcellesAvantDevis, resoudreUniteFonciere, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';

const REEL = JSON.parse(readFileSync(new URL('../../_shared/mission-carte/__fixtures__/cadastre-reel.json', import.meta.url), 'utf8')) as Record<string, { features: Record<string, unknown>[] }>;
const T0 = Date.UTC(2026, 11, 15, 9, 0, 0);
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const INCIDENT = 'Ascain, parcelles AI0001 et AI0002';
const AI1 = '64065000AI0001', AI2 = '64065000AI0002', AUBIGNY = '18015000AW0739';

// ── Cadastre et référentiel simulés ─────────────────────────────────────────

type Geo = { type: 'MultiPolygon'; coordinates: number[][][][] };
const geoAi2 = REEL.ai0002_idu.features[0].geometry as Geo;
const decale = (g: Geo, dx: number): Geo => ({ type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map((a) => a.map(([x, y]) => [x + dx, y]))) });
const feature = (idu: string, nom: string, contenance: number, geometry: Geo) => ({
  type: 'Feature', geometry,
  properties: { idu, numero: idu.slice(10), section: idu.slice(8, 10), code_dep: idu.slice(0, 2), nom_com: nom, code_com: idu.slice(2, 5), com_abs: '000', code_arr: '000', contenance, code_insee: idu.slice(0, 5) },
});
const PARCELLES: Record<string, unknown> = {
  [AI2]: REEL.ai0002_idu.features[0],
  [AI1]: feature(AI1, 'Ascain', 1500, decale(geoAi2, 0.002)), // FICTIF : contour d'AI0002 décalé
  [AUBIGNY]: feature(AUBIGNY, 'Aubigny-sur-Nère', 900, decale(geoAi2, 4)), // FICTIF : propriétés de l'IDU de l'incident
};
const COMMUNES = [{ code: '64065', nom: 'Ascain', codeDepartement: '64', codesPostaux: ['64310'] }, { code: '18015', nom: 'Aubigny-sur-Nère', codeDepartement: '18', codesPostaux: ['18700'] }, { code: '64189', nom: 'Ciboure', codeDepartement: '64', codesPostaux: ['64500'] }];
const norme = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-']/g, ' ');

function reseau(journal: string[] = [], o: { communesEnPanne?: boolean } = {}): Chercher {
  return (url) => {
    journal.push(url);
    const u = new URL(url);
    const rep = (status: number, corps: unknown) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(corps) });
    if (`${u.origin}${u.pathname}` === GEO_COMMUNES) {
      if (o.communesEnPanne) return rep(503, null);
      const nom = norme(u.searchParams.get('nom') ?? '');
      return rep(200, COMMUNES.filter((c) => norme(c.nom).startsWith(nom)));
    }
    if (`${u.origin}${u.pathname}` === API_CARTO_CADASTRE) {
      const num = (u.searchParams.get('numero') ?? '').padStart(4, '0');
      const idu = `${u.searchParams.get('code_insee')}${u.searchParams.get('com_abs') ?? '000'}${u.searchParams.get('section')}${num}`;
      return rep(200, { type: 'FeatureCollection', features: PARCELLES[idu] ? [PARCELLES[idu]] : [] });
    }
    return rep(404, null);
  };
}

/** Outils du chat simulés : le géocodeur rend la parcelle d'Aubigny (incident) ; le reste échoue (seul M01 est observé). */
function outils(journal: string[]): AppelerOutil {
  return (nom, input): Promise<SortieOutilChat> => {
    journal.push(`${nom}:${JSON.stringify(input)}`);
    if (nom === 'get_parcelle_depuis_adresse') {
      return Promise.resolve({
        status: 'ok', source: 'Base Adresse Nationale (SIMULÉE) + API Carto cadastre',
        data: {
          adresse: { libelle: 'Aubigny-sur-Nère', precision: 'municipality', score_confiance: 41, code_insee: '18015', commune: 'Aubigny-sur-Nère', code_postal: '18700' },
          parcelle: { idu: AUBIGNY, code_insee: '18015', section: 'AW', numero: '0739', contenance_m2: 900 },
          a_utiliser_ensuite: { cadastral_ref: AUBIGNY, lat: 47.49, lng: 2.44, code_insee: '18015' },
        },
      });
    }
    return Promise.resolve({ status: 'error', message: `outil ${nom} non simulé (FICTIF)` });
  };
}

const valider = (adresse: string) => {
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  return actionMissionDuMessage(messageValidation({ missionId: 'm01c-1', selection: FAISA, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse }));
};
async function mission(adresse: string, o: { gardee: boolean; multi: boolean; communesEnPanne?: boolean }) {
  const journalOutils: string[] = [], journalReseau: string[] = [];
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({
    devis: devisDeSelection(FAISA, { maintenant: T0 }), validation: valider(adresse), port, maintenant: T0,
    executeurs: executeursReels({
      appeler: outils(journalOutils), adresse, chercherCadastre: reseau(journalReseau, o), multiParcelles: o.multi, communeGardee: o.gardee,
      urbaChiffres: false, m06Question: false, plafondSaisi: false,
    }),
  });
  const ligne = (c: CodeModule) => r.bilan!.lignes.find((l) => l.code === c)!;
  const m01 = (r.donneesLivrees?.M01 ?? {}) as Record<string, unknown>;
  const textes = r.emissions.flatMap((e) => e.blocs).map((b) => JSON.stringify(b)).join('\n');
  return { r, ligne, m01, textes, journalOutils, journalReseau };
}

// ── Interrupteur ────────────────────────────────────────────────────────────

test('interrupteur : COPILOT_M01_COMMUNE_GARDEE=actif seulement', () => {
  assert.equal(INTERRUPTEUR_M01_COMMUNE_GARDEE, 'COPILOT_M01_COMMUNE_GARDEE');
  assert.equal(m01CommuneGardeeActif(() => undefined), false);
  assert.equal(m01CommuneGardeeActif(() => 'oui'), false);
  assert.equal(m01CommuneGardeeActif((k) => (k === 'COPILOT_M01_COMMUNE_GARDEE' ? 'actif' : undefined)), true);
});

// ── Lot 0 : lecture du terrain ──────────────────────────────────────────────

const lues = (t: string) => lireTerrainCadastral(t).refs.map((r) => (r.forme === 'idu' ? r.idu : `${r.section}${r.numero}@${r.commune}`));

test('LECTURE : le texte EXACT de l’incident donne AI0001 et AI0002 à Ascain (l’ancien lecteur n’y lisait rien)', () => {
  assert.deepEqual(lireReferencesCadastrales(INCIDENT), [], 'constat : lecteur d’avant (interrupteur éteint), rien lu → géocodage');
  const lu = lireTerrainCadastral(INCIDENT);
  assert.deepEqual(lues(INCIDENT), ['AI0001@ascain', 'AI0002@ascain']);
  assert.equal(lu.commune?.nom, 'ascain');
  assert.equal(lu.traceIllisible, false);
});

test('LECTURE : formes réelles — pluriel, « AI 1 et AI 2 », « section AI n° 1 et 2 », « AI0001+AI0002 », commune avant ou après', () => {
  const deux = ['AI0001@ascain', 'AI0002@ascain'];
  for (const t of [
    'parcelles AI0001 et AI0002 à Ascain', 'AI 1 et AI 2 à Ascain', 'Ascain, AI 1 et AI 2', 'section AI n° 1 et 2 à Ascain', 'Ascain : section AI n° 1 et 2',
    'AI0001+AI0002 à Ascain', 'Ascain, AI0001+AI0002', 'Ascain (64) parcelles AI0001 et AI0002', 'À Ascain, parcelles AI0001 et AI0002',
    'Ascain, parcelle AI 1 et 2', 'Ascain, parcelle AI 1 et AI 2', 'Ascain, parcelles AI 1 et 2 à Ascain',
  ]) assert.deepEqual(lues(t), deux, t);
  assert.deepEqual(lues('parcelles AI0001 à Ascain'), ['AI0001@ascain'], 'pluriel d’une seule référence');
  assert.deepEqual(lireTerrainCadastral('Commune d’Ascain 64310 - parcelle AI 1').commune, { nom: 'ascain', codePostal: '64310', departement: '64' });
  // IDU + commune nommée : la commune est lue pour être vérifiée.
  assert.equal(lireTerrainCadastral(`${AI1} à Ascain`).commune?.nom, 'ascain');
  assert.equal(lireTerrainCadastral('parcelle 69383000EM0156, Lyon 3e').commune?.nom, 'lyon');
  assert.equal(lireTerrainCadastral(`${AI2} dans le cadre d’un projet`).commune, null, 'pas une commune');
  // Références suivies d'une AUTRE commune : lues, la garde comparera.
  assert.deepEqual(lues('Ascain, parcelle AI 1 à Ciboure'), ['AI0001@ciboure']);
});

test('LECTURE : une adresse postale n’est pas une référence ; une trace cadastrale illisible est signalée (jamais géocodée)', () => {
  for (const a of ['121 rue Maubec, 64100 Bayonne', '6 parc de la Bérengère, 92210 Saint-Cloud', '1 rue FICTIVE, 64310 Ascain']) {
    assert.deepEqual(lireTerrainCadastral(a), { refs: [], commune: null, traceIllisible: false }, a);
  }
  assert.equal(lireTerrainCadastral('terrain parcelles AI0001').traceIllisible, true);
  assert.equal(lireTerrainCadastral('section AI n° 1').traceIllisible, true);
  assert.deepEqual(communeDeLAdresse('12 rue X, 64310 Ascain'), { nom: 'ascain', codePostal: '64310', departement: '64' });
  assert.deepEqual(communeDeLAdresse('12 rue X, Ascain'), { nom: 'ascain', codePostal: null, departement: null });
  assert.equal(communeDeLAdresse('12 rue X'), null);
});

test('RÉSOLUTION : commune → INSEE par le référentiel des communes, IDU sur 14 caractères (64065 + 000 + AI + 0001)', async () => {
  const journal: string[] = [];
  const idus: string[] = [];
  for (const r of lireTerrainCadastral(INCIDENT).refs) {
    const s = await resoudreReferenceCadastrale(r, reseau(journal));
    assert.equal(s.status, 'ok', s.message);
    idus.push(String((s.data!.parcelle as Record<string, unknown>).idu));
  }
  assert.deepEqual(idus, [AI1, AI2]);
  assert.ok(journal.some((u) => u.startsWith(GEO_COMMUNES) && u.includes('nom=ascain')), journal.join('\n'));
  assert.ok(journal.some((u) => u.includes('code_insee=64065') && u.includes('section=AI') && u.includes('numero=0001')));
});

// ── Lot 0 : M01 dans une mission ────────────────────────────────────────────

test('ÉTEINT : comportement d’avant à l’identique — le texte de l’incident part au géocodeur (Aubigny, constat du 15/12)', async () => {
  const m = await mission(INCIDENT, { gardee: false, multi: true });
  assert.equal(m.ligne('M01').statut, 'livre');
  assert.equal(m.m01.idu, AUBIGNY, 'reproduction de l’incident : interrupteur éteint, rien ne change');
  assert.ok(m.journalOutils.some((j) => j.startsWith('get_parcelle_depuis_adresse')));
});

test('ALLUMÉ (plusieurs parcelles admises) : texte EXACT de l’incident → 64065000AI0001 + 64065000AI0002 (Ascain), jamais Aubigny, jamais le géocodeur', async () => {
  const m = await mission(INCIDENT, { gardee: true, multi: true });
  assert.equal(m.ligne('M01').statut, 'livre', m.r.journal.join('\n'));
  const uf = m.m01.unite_fonciere as { parcelles: { idu: string; code_insee: string; commune: string }[] };
  assert.deepEqual(uf.parcelles.map((p) => p.idu).sort(), [AI1, AI2]);
  assert.ok(uf.parcelles.every((p) => p.code_insee === '64065' && p.commune === 'Ascain'));
  assert.equal(m.m01.code_insee, '64065');
  assert.ok(!m.journalOutils.some((j) => j.startsWith('get_parcelle_depuis_adresse')), 'aucun géocodage du texte');
  assert.doesNotMatch(m.textes + JSON.stringify(m.m01), /18015|Aubigny/);
});

test('ALLUMÉ (une parcelle par mission) : texte de l’incident → 64065000AI0001 à Ascain, jamais le géocodeur', async () => {
  const m = await mission(INCIDENT, { gardee: true, multi: false });
  assert.equal(m.ligne('M01').statut, 'livre', m.r.journal.join('\n'));
  assert.equal(m.m01.idu, AI1);
  assert.equal(m.m01.commune, 'Ascain');
  assert.ok(!m.journalOutils.some((j) => j.startsWith('get_parcelle_depuis_adresse')));
  assert.doesNotMatch(m.textes, /18015|Aubigny/);
});

/** Panne de M01 sans débit : M01 remboursé, AUCUN module livré, total débité 0, aucun outil aval appelé. */
function assertPanneSansDebit(m: Awaited<ReturnType<typeof mission>>, motif: RegExp) {
  assert.equal(m.ligne('M01').statut, 'rembourse', m.r.journal.join('\n'));
  assert.match(m.ligne('M01').raison ?? '', motif);
  assert.equal(m.r.bilan!.totalDebite, 0, 'rien n’est débité');
  for (const c of FAISA) assert.notEqual(m.ligne(c).statut, 'livre', `${c} jamais livré`);
  for (const c of FAISA) assert.equal(m.ligne(c).jetonsDebites, 0, c);
  assert.ok(!m.journalOutils.some((j) => /^(synthese_urbanisme|get_risks_georisques|get_dvf_comparables)/.test(j)), 'dépendants non démarrés');
  assert.equal(m.r.donneesLivrees?.M01, undefined, 'rien d’affiché pour M01');
}

test('ALLUMÉ, commune divergente (adresse « 64310 Ascain », géocodeur → Aubigny) : M01 en panne AVANT tout affichage, rien débité', async () => {
  const m = await mission('1 chemin FICTIF, 64310 Ascain', { gardee: true, multi: true });
  assertPanneSansDebit(m, /n’est pas dans la commune demandée \(Ascain/);
  assert.match(m.ligne('M01').raison ?? '', /18015000AW0739/);
  // Éteint : même adresse → livré sur Aubigny (comportement d'avant).
  assert.equal((await mission('1 chemin FICTIF, 64310 Ascain', { gardee: false, multi: true })).m01.idu, AUBIGNY);
});

test('ALLUMÉ, IDU d’Ascain annoncé « à Ciboure » : panne sans débit', async () => {
  assertPanneSansDebit(await mission(`${AI2} à Ciboure`, { gardee: true, multi: false }), /n’est pas dans la commune demandée \(Ciboure/);
});

test('ALLUMÉ, assiette sur DEUX communes (Ascain + Aubigny) : panne sans débit, aucune parcelle choisie à la place', async () => {
  assertPanneSansDebit(await mission(`${AI2}, ${AUBIGNY}`, { gardee: true, multi: true }), /pas dans une seule commune/);
  const r = await resoudreUniteFonciere(`${AI2}, ${AUBIGNY}`, reseau(), { communeGardee: true });
  assert.equal(r && !r.ok ? 'echec' : 'ok', 'echec');
  // Récapitulatif d'avant devis (plusieurs parcelles admises) : « à corriger », avant tout prix.
  const recap = await recapParcellesAvantDevis(`${AI2}, ${AUBIGNY}`, reseau(), undefined, { communeGardee: true });
  assert.match(recap!.note, /pas dans une seule commune/);
});

test('ALLUMÉ, trace cadastrale illisible : panne sans débit, le texte n’est PAS géocodé', async () => {
  assertPanneSansDebit(await mission('terrain parcelles AI0001', { gardee: true, multi: true }), /ne sait pas lire avec certitude/);
});

test('ALLUMÉ, référentiel des communes injoignable alors que les noms diffèrent : vérification impossible → panne sans débit', async () => {
  assertPanneSansDebit(await mission('1 chemin FICTIF, 64310 Ascain', { gardee: true, multi: false, communesEnPanne: true }), /impossible de vérifier/);
});

test('ALLUMÉ, adresse postale dans la bonne commune : livrée (les noms concordent, aucun appel au référentiel)', async () => {
  const journal: string[] = [];
  const v = await verifierCommune({ nom: 'aubigny sur nere', codePostal: '18700', departement: '18' }, [{ idu: AUBIGNY, code_insee: '18015', commune: 'Aubigny-sur-Nère' }], reseau(journal));
  assert.deepEqual(v, { ok: true });
  assert.equal(journal.length, 0);
  // Paris / Lyon / Marseille : un arrondissement vaut sa commune.
  const lyon = await verifierCommune({ nom: 'lyon', codePostal: null, departement: null }, [{ idu: '69383000EM0156', code_insee: '69383', commune: 'Lyon' }], reseau());
  assert.deepEqual(lyon, { ok: true });
  // Un nom qui n'est pas une commune du référentiel n'est pas une commune nommée.
  assert.deepEqual(await verifierCommune({ nom: 'residence les pins', codePostal: null, departement: null }, [{ idu: AI2, code_insee: '64065', commune: 'Ascain' }], reseau()), { ok: true });
});

// ── Lot 1 : terrain structuré dans mission_carte ────────────────────────────

const allume = (garde: boolean) => (k: string) => (k === 'COPILOT_MISSION_CARTE' || (garde && k === 'COPILOT_M01_COMMUNE_GARDEE') ? 'actif' : undefined);

test('OUTIL ÉTEINT : définition d’avant (même objet, golden inchangé) ; ALLUMÉ : `idu` et `parcel_ids` ajoutés, rien d’autre', () => {
  assert.equal(outilsMissionCarte(allume(false))[0], OUTIL_MISSION_CARTE_DEF);
  const def = outilsMissionCarte(allume(true))[0];
  const props = def.input_schema.properties as Record<string, unknown>;
  assert.deepEqual(Object.keys(props), [...Object.keys(OUTIL_MISSION_CARTE_DEF.input_schema.properties), 'idu', 'parcel_ids']);
  assert.deepEqual({ ...props, idu: undefined, parcel_ids: undefined }, { ...OUTIL_MISSION_CARTE_DEF.input_schema.properties, idu: undefined, parcel_ids: undefined });
  assert.equal(def.description, OUTIL_MISSION_CARTE_DEF.description);
  assert.deepEqual(def.input_schema.required, ['operation']);
});

test('IDU structurés : lecture, doublons, illisibles, plafond ; terrain construit « IDU, IDU à Ascain »', () => {
  assert.deepEqual(idusStructures({ idu: AI2, parcel_ids: [AI1, AI2, '64065 000 ai 0003'] }, 8), { idus: [AI2, AI1, '64065000AI0003'], invalides: [], trop: false });
  assert.deepEqual(idusStructures({ parcel_ids: ['AI0001'] }, 8).invalides, ['AI0001']);
  assert.equal(idusStructures({ parcel_ids: Array.from({ length: 9 }, (_, i) => `64065000AI${String(i + 1).padStart(4, '0')}`) }, 8).trop, true);
  assert.equal(terrainDepuisIdus([AI1, AI2], INCIDENT), `${AI1}, ${AI2} à Ascain`);
  assert.equal(terrainDepuisIdus([AI1], '1 rue FICTIVE, 64310 Ascain'), `${AI1} à Ascain 64310`);
  assert.equal(terrainDepuisIdus([AI1], null), AI1);
});

test('PROPOSER avec idu / parcel_ids (allumé) : le configurateur porte les IDU ; éteint : le texte libre, comme avant', async () => {
  const entree = { operation: 'proposer', adresse: INCIDENT, idu: AI2, parcel_ids: [AI1, AI2] };
  const ctx = {};
  const on = await executerOutilMissionCarte(entree, ctx, { communeGardee: true, multiParcelles: false, nouvelId: () => 'mc-1', maintenant: () => T0 });
  const off = await executerOutilMissionCarte(entree, ctx, { communeGardee: false, multiParcelles: false, nouvelId: () => 'mc-1', maintenant: () => T0 });
  const adresse = (s: typeof on) => ((s.data!.mimmoza_blocs as { blocs: { adresse?: string }[] }).blocs.at(-1)!.adresse);
  assert.equal(adresse(on), `${AI2}, ${AI1} à Ascain`);
  assert.equal(adresse(off), INCIDENT);
  // Sans adresse : les IDU suffisent.
  const seul = await executerOutilMissionCarte({ operation: 'proposer', parcel_ids: [AI1, AI2] }, ctx, { communeGardee: true, multiParcelles: false, nouvelId: () => 'mc-2', maintenant: () => T0 });
  assert.equal(adresse(seul), `${AI1}, ${AI2}`);
  // IDU illisible : refus motivé, rien d'affiché.
  const ko = await executerOutilMissionCarte({ operation: 'proposer', adresse: INCIDENT, parcel_ids: ['AI0001'] }, ctx, { communeGardee: true, nouvelId: () => 'mc-3', maintenant: () => T0 });
  assert.equal(ko.status, 'error');
  assert.match(ko.message ?? '', /illisible/);
  assert.equal(ko.data, undefined);
});

test('VALIDATION d’un terrain structuré : M01 lit les IDU au cadastre (API Carto par IDU), sans géocodage du texte', async () => {
  const terrain = terrainDepuisIdus([AI1, AI2], INCIDENT);
  const m = await mission(terrain, { gardee: true, multi: true });
  assert.equal(m.ligne('M01').statut, 'livre', m.r.journal.join('\n'));
  assert.deepEqual((m.m01.unite_fonciere as { parcelles: { idu: string }[] }).parcelles.map((p) => p.idu).sort(), [AI1, AI2]);
  assert.ok(!m.journalOutils.some((j) => j.startsWith('get_parcelle_depuis_adresse')));
  assert.ok(m.journalReseau.every((u) => !u.includes('api-adresse')), 'aucun géocodeur');
  // IDU d'une autre commune que celle écrite : la garde l'arrête.
  assertPanneSansDebit(await mission(terrainDepuisIdus([AUBIGNY], INCIDENT), { gardee: true, multi: true }), /n’est pas dans la commune demandée \(Ascain/);
});
