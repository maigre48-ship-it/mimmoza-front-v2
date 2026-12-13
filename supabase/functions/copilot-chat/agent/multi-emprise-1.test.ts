// supabase/functions/copilot-chat/agent/multi-emprise-1.test.ts
// =============================================================================
// MULTI-EMPRISE-1 (défaut D-MEP25-1) — COPILOT_MISSION_MULTI_PARCELLES + question de M06 (COPILOT_MISSION_M06_QUESTION,
// avec ou sans COPILOT_URBA_CHIFFRES) : une emprise répondue EN % s'applique à la surface sur laquelle porte le calcul —
// l'unité foncière quand M03 l'a appliquée, sinon la parcelle de référence — et la sortie le dit. En m² : telle quelle.
// Doubles, dits comme tels : l'unité foncière est FICTIVE (seconde parcelle inventée, 399 m²), posée sur les livrables
// réels de Castelnau-le-Lez (601 m²) comme dans mep-25-interactions.test.ts. Aucun réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/multi-emprise-1.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { calculerDevisMission } from '../../_shared/billing/mission.ts';
import { PortFacturationMemoire, executerMission, reprendreMission } from '../../_shared/mission-carte/execution.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { CAS, ICI, INSTANT, SELECTION, outils } from './__fixtures__/mission-m06-1/harnais.ts';
import { executeursReels, prealablesReels } from './mission-carte-reels.ts';
import { lireEmpriseSeule, valeurDuChamp } from './mission-carte-saisie.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});

const RACINE = resolve(ICI, '../../../../../..');
const CASTELNAU = CAS().find((c) => c.cle === 'castelnau-CM0412')!;
const VOISINE = '34057000CM9999'; // parcelle FICTIVE, 399 m² : unité de 1 000 m² avec les 601 m² de CM0412
const INTERDITS = /\bconforme\b|\bconformité\b(?! n’est déclarée)/i;

function syntheseChiffres(): Obj {
  const entree = obj((JSON.parse(gunzipSync(readFileSync(join(RACINE, 'tests/parcours/fixtures/urbanisme-entree', `${CASTELNAU.idu}.json.gz`))).toString('utf8')) as Obj).entree);
  return JSON.parse(JSON.stringify((construireSynthese as unknown as (e: Obj) => unknown)({ ...structuredClone(entree), urbaChiffres: true, urbaRuptures: true }))) as Obj;
}

type Unite = 'aucune' | 'appliquee' | 'non_appliquee' | 'appliquee_sans_surface';
/**
 * `chemin` : « emprise » = hauteur lue sans emprise (m06-niveaux-1, COPILOT_URBA_CHIFFRES allumé) ; « regles » = aucune
 * règle chiffrée lue (mission-m06-1, COPILOT_URBA_CHIFFRES éteint). `unite` : ce que la mission multi-parcelles écrit
 * dans les données de M01 et de M03.
 */
async function rejouer(o: { chemin: 'emprise' | 'regles'; unite: Unite; reponse: string }) {
  const c = CASTELNAU;
  const chiffres = o.chemin === 'emprise';
  const appeler = chiffres ? outils(c, () => syntheseChiffres()) : outils(c);
  const adresse = c.adresse_reelle ?? c.idu;
  const devis = calculerDevisMission(SELECTION.map((code) => ({ code })), { maintenant: INSTANT });
  const rendus = new Map<string, Obj>();
  const bruts = executeursReels({ appeler, adresse, urbaChiffres: chiffres, plafondSaisi: false, m06Question: true, ficheRelecture: false, gardeEmprise: false, multiParcelles: o.unite !== 'aucune' }) as unknown as Record<string, (x: unknown) => Promise<Obj>>;
  const parcelles = [{ idu: c.idu, lat: null, lng: null, contenance_m2: 601, commune: 'Castelnau-le-Lez', code_insee: '34057' }, { idu: VOISINE, lat: null, lng: null, contenance_m2: 399, commune: 'Castelnau-le-Lez', code_insee: '34057' }];
  const appliquee = o.unite === 'appliquee' || o.unite === 'appliquee_sans_surface';
  const total = o.unite === 'appliquee_sans_surface' ? null : 1000;
  const ajout: Record<string, Obj> = o.unite === 'aucune' ? {} : {
    M01: { unite_fonciere: { parcelles, reference: c.idu, verdict: appliquee ? 'un_seul_tenant' : 'non_contigues', union_faite: appliquee, surface_totale_m2: total, aire_contours_m2: total, groupes: appliquee ? [[c.idu, VOISINE]] : [[c.idu], [VOISINE]], distance_min_groupes_m: appliquee ? null : 35 } },
    M03: { unite_fonciere: appliquee ? { appliquee: true, motif: null, parcelles: [c.idu, VOISINE], zones: [] } : { appliquee: false, motif: 'parcelles non contiguës d’après les contours du cadastre', parcelles: [c.idu, VOISINE], zones: [] } },
  };
  const executeurs = Object.fromEntries(Object.entries(bruts).map(([k, f]) => [k, async (x: unknown) => {
    const r = await f(x);
    const avec = ajout[k] ? { ...r, donnees: { ...obj(r.donnees), ...ajout[k] } } : r;
    rendus.set(k, avec);
    return avec;
  }]));
  const prealables = prealablesReels(appeler, { urbaChiffres: chiffres, m06Question: true });
  const port = new PortFacturationMemoire(5000, () => INSTANT);
  const commun = { devis, executeurs, port, maintenant: INSTANT, prealables } as never as Obj;
  const validation = { missionId: 'multi-emprise-1', selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse };
  const r1 = await (executerMission as unknown as (x: Obj) => Promise<Obj>)({ ...commun, validation });
  assert.equal(r1.statut, 'en_attente_saisie', (r1.journal as string[]).join(' | '));
  assert.equal(obj(r1.saisie).code, 'M06');
  const champ = String(obj(r1.saisie).champ);
  const valeur = chiffres ? lireEmpriseSeule(o.reponse) : valeurDuChamp(champ, o.reponse);
  assert.ok(valeur !== null, `réponse non lue : ${o.reponse}`);
  const livresMap = new Map([...rendus].filter(([k]) => (port as unknown as { etat(k: string): { statut: string } | undefined }).etat(k)?.statut === 'livre'));
  rendus.delete('M06');
  const r = await (reprendreMission as unknown as (x: Obj) => Promise<Obj>)({ ...commun, saisies: JSON.parse(JSON.stringify({ [champ]: valeur })), livres: livresMap });
  const md06 = ((obj(rendus.get('M06')).blocs as Obj[] | undefined) ?? []).map((b) => String(b.markdown ?? b.type)).join('\n');
  return { premier: r1, r, m06: obj(obj(r.donneesLivrees).M06), md06, journal: [...(r1.journal as string[]), ...(r.journal as string[])] };
}

for (const chemin of ['emprise', 'regles'] as const) {
  const rep = (x: string) => (chemin === 'emprise' ? `emprise ${x}` : `R+2, emprise ${x}`);
  const mention = chemin === 'emprise' ? 'déclarée par l’utilisateur, non vérifiée' : 'déclarées par l’utilisateur, non vérifiées';

  test(`MULTI-EMPRISE-1 · ${chemin} · unité APPLIQUÉE + « 40 % » : 40 % de l’unité foncière de 1 000 m² = 400 m², SDP 1 200 m², et c’est écrit`, async () => {
    const x = await rejouer({ chemin, unite: 'appliquee', reponse: rep('40 %') });
    assert.ok(x.journal.some((l) => l.startsWith('M06 : livré')), x.journal.join(' | '));
    assert.equal(x.m06.emprise_declaree_m2, 400);
    assert.equal(x.m06.sdp_m2, 1200);
    assert.match(x.md06, /40 % de l’unité foncière de 1 000 m², soit 400 m²/);
    assert.match(x.md06, /calcul sur l’ensemble/);
    assert.match(x.md06, /unité foncière de 2 parcelles \(référence `34057000CM0412`\)/);
    assert.ok(x.md06.includes(mention), x.md06);
    assert.doesNotMatch(x.md06, INTERDITS);
    assert.doesNotMatch(x.md06, /601 m²/);
  });

  test(`MULTI-EMPRISE-1 · ${chemin} · unité APPLIQUÉE + « 240 m² » : emprise telle quelle (240 m², SDP 720 m²)`, async () => {
    const x = await rejouer({ chemin, unite: 'appliquee', reponse: rep('240 m²') });
    assert.ok(x.journal.some((l) => l.startsWith('M06 : livré')), x.journal.join(' | '));
    assert.equal(x.m06.emprise_declaree_m2, 240);
    assert.equal(x.m06.sdp_m2, 720);
    assert.doesNotMatch(x.md06, /% de l’unité/);
  });

  test(`MULTI-EMPRISE-1 · ${chemin} · plusieurs parcelles, unité NON appliquée + « 40 % » : 40 % de la seule parcelle de référence (601 m²), dit`, async () => {
    const x = await rejouer({ chemin, unite: 'non_appliquee', reponse: rep('40 %') });
    assert.ok(x.journal.some((l) => l.startsWith('M06 : livré')), x.journal.join(' | '));
    assert.equal(x.m06.emprise_declaree_m2, 240);
    assert.equal(x.m06.sdp_m2, 720);
    assert.match(x.md06, /40 % de la seule parcelle de référence 34057000CM0412 de 601 m², soit 240 m²/);
    assert.match(x.md06, /le calcul ne porte que sur la parcelle de référence 34057000CM0412/);
    assert.doesNotMatch(x.md06, INTERDITS);
  });

  test(`MULTI-EMPRISE-1 · ${chemin} · unité appliquée SANS surface connue + « 40 % » : jamais la parcelle seule, la question est reposée (en m²)`, async () => {
    const x = await rejouer({ chemin, unite: 'appliquee_sans_surface', reponse: rep('40 %') });
    assert.equal(x.r.statut, 'en_attente_saisie', x.journal.join(' | '));
    assert.equal(obj(x.r.saisie).code, 'M06');
    assert.match(String(obj(x.r.saisie).explication), /surface du terrain inconnue : donnez-la en m²/);
    assert.equal(x.m06.emprise_declaree_m2, undefined);
  });

  test(`MULTI-EMPRISE-1 · ${chemin} · une seule parcelle (multi-parcelles éteint) + « 40 % » : texte et valeurs d’avant`, async () => {
    const x = await rejouer({ chemin, unite: 'aucune', reponse: rep('40 %') });
    assert.equal(x.m06.emprise_declaree_m2, 240);
    assert.equal(x.m06.sdp_m2, 720);
    assert.match(x.md06, /40 % du terrain de 601 m², soit 240 m²/);
    assert.match(x.md06, /parcelle `34057000CM0412`/);
    assert.doesNotMatch(x.md06, /unité foncière|parcelle de référence/);
  });
}
