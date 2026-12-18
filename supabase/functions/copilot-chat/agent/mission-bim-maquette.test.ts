// supabase/functions/copilot-chat/agent/mission-bim-maquette.test.ts
// M09-M11-BIM-1 — M09 (IFC) et M11 (prédimensionnement) tirés de la maquette PROPOSÉE par M07, derrière
// COPILOT_MISSION_M09_IFC / COPILOT_MISSION_M11_STRUCTURE (éteints par défaut). mission-plans-v1 appelée EN PROCESSUS
// (traitement HTTP réel, dépôt en mémoire). Aucun réseau ; cadastre simulé (assiette synthétique d'Ascain) ; fiche
// Risques M04 FICTIVE (argiles moyen, sismicité 3, comme Ascain).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleMission, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerBloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { raisonLivrableImpossible } from '../../_shared/mission-file/livrablesMoteur.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { controlerIfc } from '../../../../src/lib/maquette3d-bim/ifcControle.ts';
import { ASSIETTE_ASCAIN } from '../../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';
import {
  INTERRUPTEUR_M09_IFC, INTERRUPTEUR_M11_STRUCTURE, MENTION_STRUCTURE, RESERVE_IFC_CHAT, executeursBimMaquette, fondationSuggeree, m09IfcActif, m11StructureActif, risquesDeM04,
} from './mission-bim-maquette.ts';
import { executeursLivrablesMoteur, executeursReels, modulesImpossiblesServeur } from './mission-carte-reels.ts';
import { executeurM07Maquette } from './mission-m07-maquette.ts';
import { executeurM09 } from './mission-m09.ts';
import { produirePlansDistant } from './mission-plans-maquette.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const IDU = '64065000AI0002';
const T0 = Date.UTC(2026, 11, 18, 10, 0, 0);
const env = (noms: readonly string[]) => (k: string) => (noms.includes(k) ? 'actif' : undefined);
const BASE = ['COPILOT_M07_MAQUETTE', 'COPILOT_MAQUETTE_3D', 'COPILOT_MISSION_M09', 'COPILOT_MISSION_PLANS_MAQUETTE', 'COPILOT_MISSION_M08', 'COPILOT_MISSION_M12'];
const ETEINT = env(BASE);
const ALLUME = env([...BASE, INTERRUPTEUR_M09_IFC, INTERRUPTEUR_M11_STRUCTURE]);

function cadastre(): Chercher {
  const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
  return (async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [anneau] }, properties: { idu: IDU, nom_com: 'Ascain', contenance: 2349, section: 'AI', numero: '0002' } }] }) })) as Chercher;
}
const SRC = { document: 'PLU fictif', article: 'UC 10', page: 42, extrait: 'fictif', lien: null };
const CHIFFRES = {
  version: VERSION_CHIFFRES, mention: 'fictif', non_chiffres: [],
  hauteur_max_m: { valeur: 7, source: SRC, origine: 'regle_extraite', reserves: [], reference: 'egout', mesure_citee: '7 m à l’égout' },
  niveaux_max: null, emprise_max_pct: { valeur: 40, source: SRC, origine: 'regle_extraite', reserves: [] }, recul_voie_m: null,
  recul_limites_m: { valeur: 3, type: 'fixe', formule: null, prospect: null, mesure: null, source: SRC, origine: 'regle_extraite', reserves: [] },
  cos: null, pleine_terre_pct: { valeur: 35, source: SRC, origine: 'regle_extraite', reserves: [] },
};
const livre = (donnees: Record<string, unknown>, markdown = 'fictif'): ResultatModule => ({ blocs: [{ type: 'texte', markdown, resume: 'fictif' }], artefacts: ['fictif'], donnees });
/** Fiche Risques au format livré par M04 (lignes « faits »). */
const M04_ASCAIN = '### Risques (Géorisques)\n**Faits relevés**\n- seisme : zone = 3 ; libelle = Modérée\n- argiles : niveau alea = Moyen ; niveau risque = moyen';
const ctx = (livres: Map<CodeModule, ResultatModule>): ContexteExecution => ({ ligne: {} as never, livres, montrerPartiel: async () => undefined });

async function jusquaM07(avecM04 = true): Promise<Map<CodeModule, ResultatModule>> {
  const l = new Map<CodeModule, ResultatModule>([
    ['M01', livre({ idu: IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2349, adresse: 'Ascain' })],
    ['M03', livre({ hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: CHIFFRES, niveaux: 2 })],
    ['M06', livre({ sdp_m2: 1095, shab_m2: 855, logements: 12, niveaux_lus: 2, niveaux: 2 })],
  ]);
  if (avecM04) l.set('M04', livre({}, M04_ASCAIN));
  l.set('M07', await executeurM07Maquette(cadastre())(ctx(l)));
  return l;
}

function service(lire = ALLUME) {
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  const appels: string[][] = [];
  const fetchLocal = (async (url: string, init: RequestInit) => {
    appels.push((JSON.parse(String(init.body)) as { livrables: string[] }).livrables);
    return traiterPlans(new Request(url, init), {
      lire, estService: (r) => r.headers.get('authorization') === 'Bearer cle-de-service-de-test-0123456789',
      deposer: async (chemin, octets, mime) => { depot.set(chemin, { octets, mime }); },
    });
  }) as unknown as typeof fetch;
  return { depot, appels, produire: produirePlansDistant({ url: 'https://projet.supabase.co/', cle: 'cle-de-service-de-test-0123456789', fetch: fetchLocal }) };
}

test('interrupteurs : éteints par défaut ; « actif » seulement (secret ou liste) ; inertes sans M07 « maquette proposée »', () => {
  assert.equal(m09IfcActif(() => undefined), false);
  assert.equal(m11StructureActif(() => undefined), false);
  assert.equal(m09IfcActif(env([INTERRUPTEUR_M09_IFC])), false, 'sans M07 maquette proposée');
  assert.equal(m09IfcActif((k) => (k === INTERRUPTEUR_M09_IFC ? 'oui' : ALLUME(k))), false);
  assert.equal(m09IfcActif(ALLUME), true);
  assert.equal(m11StructureActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? `COPILOT_M07_MAQUETTE,COPILOT_MAQUETTE_3D,${INTERRUPTEUR_M11_STRUCTURE}` : undefined)), true);
  assert.deepEqual(executeursBimMaquette(ETEINT, { userId: USER }), {});
});

test('éteints : registre, raisons « impossible ici » et modules impossibles STRICTEMENT ceux d’avant', () => {
  const e = executeursLivrablesMoteur(ETEINT, { userId: USER });
  assert.equal(e.M09, executeurM09);
  assert.equal(e.M11, undefined);
  assert.equal(raisonLivrableImpossible('M09', ETEINT), 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza');
  assert.deepEqual(executeursLivrablesMoteur(() => undefined), {});
  const s = { urbanisme: true, risques: true, dvf: true };
  assert.equal(JSON.stringify(modulesImpossiblesServeur(s, ALLUME)), JSON.stringify(modulesImpossiblesServeur(s, ETEINT)), 'M11 « bientôt » dans la grille : rien d’ajouté');
});

test('allumés : M09 « possible ici », exécutants M09 / M11 de la maquette à la place du service moteur', () => {
  assert.equal(raisonLivrableImpossible('M09', ALLUME), null);
  const e = executeursLivrablesMoteur(ALLUME, { userId: USER });
  assert.notEqual(e.M09, executeurM09);
  assert.equal(typeof e.M11, 'function');
  const r = executeursReels({ appeler: async () => ({ status: 'error' }), adresse: null, lire: ALLUME, plansMaquette: { userId: USER } });
  assert.notEqual(r.M09, executeurM09);
  assert.equal(typeof r.M11, 'function');
});

test('BOUT EN BOUT Ascain : M09 dépose un IFC 4 valide et l’affiche ; M11 prédimensionne avec les risques de M04', async () => {
  const livres = await jusquaM07();
  const s = service();
  const ex = executeursReels({ appeler: async () => ({ status: 'error' }), adresse: null, lire: ALLUME, chercherCadastre: cadastre(), plansMaquette: { userId: USER, produire: s.produire, horloge: () => T0 } });

  const m9 = await ex.M09!(ctx(livres));
  assert.deepEqual(s.appels, [['ifc']]);
  const [chemin, fichier] = [...s.depot].find(([c]) => c.endsWith('/maquette-bim.ifc'))!;
  assert.ok(chemin.startsWith(`${USER}/missions/plans-maquette/`), 'même dossier que les planches de M08');
  assert.equal(fichier.mime, 'application/x-step');
  assert.equal(controlerIfc(new TextDecoder().decode(fichier.octets)).valide, true);
  for (const [i, b] of m9.blocs.entries()) assert.equal(validerBloc(b, i).erreur, null, `bloc ${b.type}`);
  assert.deepEqual(m9.blocs.map((b) => b.type), ['texte', 'liste_documents', 'apercu_bim']);
  const md9 = (m9.blocs[0] as { markdown: string }).markdown;
  assert.ok(md9.includes(RESERVE_IFC_CHAT));
  assert.match(md9, /12 logement\(s\)/);
  assert.match(md9, /BIMvision/);
  assert.doesNotMatch(md9, /moteur|Studio/i);
  assert.match(m9.artefacts[0], /^bim-livrables:.*maquette-bim\.ifc#sha256=[0-9a-f]{16}$/);
  assert.equal((m9.donnees!.ifc as { valide: boolean }).valide, true);

  const m11 = await ex.M11!(ctx(new Map([...livres, ['M09', m9]])));
  assert.deepEqual(s.appels, [['ifc'], ['structure']]);
  const md = (m11.blocs[0] as { markdown: string }).markdown;
  assert.equal(validerBloc(m11.blocs[0], 0).erreur, null);
  assert.ok(md.includes(MENTION_STRUCTURE));
  assert.match(md, /bureau d’études structure/);
  assert.match(md, /Bâtiment A/);
  assert.match(md, /semelles filantes sous voiles, ancrées en profondeur/);
  assert.match(md, /Zone de sismicité \*\*3\*\*/);
  assert.match(md, /Eurocode 8/);
  assert.match(md, /G2 AVP/);
  assert.match(md, /dire d’expert/);
  assert.doesNotMatch(md, /note de calcul jointe|conforme/i);
  const d = m11.donnees!.structure as { note_de_calcul: boolean; risques_m04: unknown; batiments: unknown[] };
  assert.equal(d.note_de_calcul, false);
  assert.deepEqual(d.risques_m04, { argiles: 'moyen', sismicite: 3 });
  assert.equal(d.batiments.length, 3);
});

test('M11 sans fiche Risques : type de fondation NON suggéré, sismicité non lue, dit tel quel', async () => {
  const livres = await jusquaM07(false);
  const s = service();
  const ex = executeursBimMaquette(ALLUME, { userId: USER, produire: s.produire, horloge: () => T0 });
  const md = ((await ex.M11!(ctx(livres))).blocs[0] as { markdown: string }).markdown;
  assert.match(md, /non suggéré : aléa retrait-gonflement des argiles non lu/);
  assert.match(md, /sismicité \*\*non lue\*\*/);
});

test('pannes AVANT affichage (remboursé) : sans M07, sans session, service en refus (interrupteur du service éteint)', async () => {
  const s = service(ETEINT); // mission-plans-v1 n'accepte pas `ifc` : « livrables absents »
  const ex = executeursBimMaquette(ALLUME, { userId: USER, produire: s.produire, horloge: () => T0 });
  await assert.rejects(ex.M09!(ctx(new Map())), (e) => e instanceof PanneModule && /M07/.test(e.message));
  const livres = await jusquaM07();
  await assert.rejects(ex.M09!(ctx(livres)), (e) => e instanceof PanneModule && /M09 non produit : livrables absents/.test(e.message));
  await assert.rejects(ex.M11!(ctx(livres)), (e) => e instanceof PanneModule && /M11 non produit/.test(e.message));
  await assert.rejects(executeursBimMaquette(ALLUME, { userId: null }).M09!(ctx(livres)), (e) => e instanceof PanneModule && /session requise/.test(e.message));
});

test('lecture des risques de M04 (plus défavorable des parcelles) et fondation suggérée', () => {
  const l = (md: string) => new Map<CodeModule, ResultatModule>([['M04', livre({}, md)]]);
  assert.deepEqual(risquesDeM04({ livres: l(M04_ASCAIN) }), { argiles: 'moyen', sismicite: 3 });
  assert.deepEqual(risquesDeM04({ livres: l('- argiles : niveau alea = Faible — AI0001\n- argiles : niveau alea = Fort — AI0002\n- seisme : zone = 2 — AI0001, AI0002') }), { argiles: 'fort', sismicite: 2 });
  assert.deepEqual(risquesDeM04({ livres: new Map() }), { argiles: null, sismicite: null });
  assert.match(fondationSuggeree({ argiles: 'fort', sismicite: 4 }, 120).type, /fondations profondes/);
  assert.match(fondationSuggeree({ argiles: 'faible', sismicite: 1 }, 120).type, /hors gel/);
  assert.ok(fondationSuggeree({ argiles: 'faible', sismicite: 1 }, 350).points.some((p) => /Charge linéique moyenne élevée/.test(p)));
  assert.ok(fondationSuggeree({ argiles: 'moyen', sismicite: 3 }, 120).points.some((p) => /loi ELAN/.test(p)));
});

test('pré-vol quand Albé passe M11 « disponible » (Tarifs) : impossible ici sans son interrupteur, ou sans M09 ; possible sinon', () => {
  const m11 = moduleMission('M11') as { statutOffre: string } | undefined;
  assert.equal(m11?.statutOffre, 'bientot', 'la grille n’est pas changée par ce lot');
  const s = { urbanisme: true, risques: true, dvf: true };
  try {
    m11!.statutOffre = 'disponible'; // simulation EN MÉMOIRE de la grille ouverte par Albé (restaurée ci-dessous)
    assert.deepEqual(modulesImpossiblesServeur(s, ETEINT).find((x) => x.code === 'M11'), { code: 'M11', raison: 'prédimensionnement de structure pas encore ouvert sur le serveur' });
    assert.equal(modulesImpossiblesServeur(s, ALLUME).find((x) => x.code === 'M11'), undefined);
    const m09 = moduleMission('M09') as { statutOffre: string };
    const avant = m09.statutOffre;
    try {
      m09.statutOffre = 'disponible';
      const sansIfc = (k: string) => (k === INTERRUPTEUR_M09_IFC ? undefined : ALLUME(k));
      assert.match(modulesImpossiblesServeur(s, sansIfc).find((x) => x.code === 'M11')?.raison ?? '', /^dépend de Maquette BIM \(IFC\), indisponible$/);
    } finally { m09.statutOffre = avant; }
  } finally {
    m11!.statutOffre = 'bientot';
  }
});
