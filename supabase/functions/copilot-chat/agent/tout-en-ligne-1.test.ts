// supabase/functions/copilot-chat/agent/tout-en-ligne-1.test.ts
// TOUT-EN-LIGNE-1 — M07 de la mission à la carte = la maquette 3D PROPOSÉE (« Mimmoza dessine »), interrupteur
// COPILOT_M07_MAQUETTE (inerte sans COPILOT_MAQUETTE_3D). Aucun réseau : cadastre simulé, sorties d'outils FICTIVES.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/tout-en-ligne-1.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { grilleH, grilleUniqueActive, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { devisDeSelection } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, executerMission, type ContexteExecution, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { raisonLivrableImpossible } from '../../_shared/mission-file/livrablesMoteur.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { actionMissionDuMessage } from './mission-carte.ts';
import { messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { executeursReels, type AppelerOutil } from './mission-carte-reels.ts';
import {
  INTERRUPTEUR_M07_MAQUETTE, MENTION_PROPOSITION_M07, carteMaquetteDuRapport, contoursParcelles, executeurM07Maquette, m07MaquetteActive,
  pointMesureDeReference, propositionDepuisLivres,
} from './mission-m07-maquette.ts';
import { avecM07Maquette, avecMissionM07, prealablesM07 } from './mission-m07.ts';
import { EVENEMENT_OUVRIR_MAQUETTE_3D, INTERRUPTEUR_MAQUETTE_3D, LIBELLE_OUVRIR_MAQUETTE_3D } from './maquette-3d.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

const T0 = Date.UTC(2026, 11, 15, 17, 0, 0);
const IDU1 = '64065000AI0001', IDU2 = '64065000AI0002';
const env = (noms: readonly string[]) => (k: string) => (noms.includes(k) ? 'actif' : undefined);
const LES_DEUX = env([INTERRUPTEUR_M07_MAQUETTE, INTERRUPTEUR_MAQUETTE_3D]);
const source = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

/** Cadastre simulé (API Carto) : un carré de ≈ 48 m de côté par parcelle, côte à côte. */
function cadastre(o: { panne?: string } = {}): Chercher & { appels: string[] } {
  const appels: string[] = [];
  const f = (async (url: string) => {
    appels.push(url);
    const q = new URL(url).searchParams;
    const numero = q.get('numero') ?? '';
    if (o.panne && numero.endsWith(o.panne)) return { ok: false, status: 503, json: async () => ({}) };
    const i = Number(numero) - 1;
    const x0 = -1.58 + i * 0.00065, y0 = 43.31;
    const anneau = [[x0, y0], [x0 + 0.00065, y0], [x0 + 0.00065, y0 + 0.00043], [x0, y0 + 0.00043], [x0, y0]];
    return { ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [anneau] }, properties: { idu: `64065000AI${numero.padStart(4, '0')}`, nom_com: 'Ascain', contenance: 1170, section: 'AI', numero } }] }) };
  }) as Chercher & { appels: string[] };
  f.appels = appels;
  return f;
}

const SRC = { document: 'PLU d’Ascain', article: 'UC 10', page: 42, extrait: 'fictif', lien: null };
const chiffresAscain = () => ({
  version: VERSION_CHIFFRES, mention: 'fictif', non_chiffres: [],
  hauteur_max_m: { valeur: 7, source: SRC, origine: 'regle_extraite', reserves: [], reference: 'egout', mesure_citee: '7 m à l’égout' },
  niveaux_max: null,
  emprise_max_pct: { valeur: 40, source: SRC, origine: 'regle_extraite', reserves: [] },
  recul_voie_m: { valeur: 5, source: SRC, origine: 'regle_extraite', reserves: [], mesure: null },
  recul_limites_m: { valeur: 3, type: 'prospect', formule: 'H/2 min 3 m', prospect: { diviseur: 2, soustrait_m: null }, mesure: null, source: SRC, origine: 'regle_extraite', reserves: [] },
  cos: null,
  pleine_terre_pct: { valeur: 35, source: SRC, origine: 'regle_extraite', reserves: [] },
});
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [{ type: 'texte', markdown: 'fictif', resume: 'fictif' }], artefacts: ['fictif'], donnees });
const livresAscain = (o: { m03?: Record<string, unknown>; m06?: Record<string, unknown> } = {}) => new Map<CodeModule, ResultatModule>([
  ['M01', livre({ idu: IDU2, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, unite_fonciere: { parcelles: [{ idu: IDU1 }, { idu: IDU2 }] } })],
  ['M03', livre(o.m03 ?? { hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: chiffresAscain(), mixite: { cle: 'mixite_sociale', statut: 'extraite', part_pct: 60 } })],
  ['M06', livre(o.m06 ?? { sdp_m2: 1200, shab_m2: 960, logements: 12, hauteur_lue: true, niveaux_lus: 2 })],
]);

test('interrupteur : COPILOT_M07_MAQUETTE seul est INERTE ; avec COPILOT_MAQUETTE_3D allumé ; la liste COPILOT_INTERRUPTEURS suffit', () => {
  assert.equal(m07MaquetteActive(() => undefined), false);
  assert.equal(m07MaquetteActive(env([INTERRUPTEUR_M07_MAQUETTE])), false, 'sans les libellés 3D (site), M07 ne change pas');
  assert.equal(m07MaquetteActive(env([INTERRUPTEUR_MAQUETTE_3D])), false);
  assert.equal(m07MaquetteActive(LES_DEUX), true);
  assert.equal(m07MaquetteActive((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MAQUETTE_3D, COPILOT_M07_MAQUETTE' : undefined)), true);
  assert.equal(m07MaquetteActive((k) => (k === INTERRUPTEUR_M07_MAQUETTE ? 'oui' : k === INTERRUPTEUR_MAQUETTE_3D ? 'actif' : undefined)), false);
});

test('entrée de la proposition (Ascain, AI0001 + AI0002) : règles LUES par M03 avec leur source, programme de M06 ; rien de supposé', () => {
  const r = propositionDepuisLivres(livresAscain());
  assert.ok(r.ok);
  const p = r.proposition;
  assert.deepEqual(p.parcelles, [IDU1, IDU2]);
  assert.equal(p.commune, 'Ascain');
  assert.deepEqual(p.regles, {
    hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: 5,
    recul_limites_m: 3.5, pleine_terre_min_pct: 35, mixite_sociale_pct: 60,
  }, 'recul des limites = max(3 m, H/2 = 3,5 m)');
  assert.deepEqual(p.programme, { nb_logements: 12, typologies: null, niveaux: 2, nb_lls: null });
  assert.match(p.titre, /Ascain, parcelles 64065000AI0001 \+ 64065000AI0002/);
  assert.ok(p.sources.some((s) => /hauteur maximale 7 m \(à l’égout\) lue par M03/.test(s)));
  assert.ok(p.sources.some((s) => /mixité sociale 60 % lue par M03/.test(s)));
});

test('entrée : replis et refus motivés (parcelle, M03, M06, hauteur absente) — jamais un gabarit supposé', () => {
  const sansChiffres = propositionDepuisLivres(livresAscain({ m03: { hauteur_max_m: 9, emprise_max_m2: 500, surface_terrain_m2: 2000 } }));
  assert.ok(sansChiffres.ok);
  assert.equal(sansChiffres.proposition.regles.hauteur_max_m, 9);
  assert.equal(sansChiffres.proposition.regles.point_mesure, null, 'point de mesure inconnu : planPropose le lit comme l’égout');
  assert.equal(sansChiffres.proposition.regles.emprise_sol_max_pct, 25, 'emprise de l’enveloppe ÷ surface du terrain');
  const sansHauteur = propositionDepuisLivres(livresAscain({ m03: { emprise_max_m2: 500 }, m06: { logements: 4 } }));
  assert.deepEqual(sansHauteur, { ok: false, raison: 'aucune hauteur ni aucun nombre de niveaux lus ou saisis : la maquette ne peut pas être proposée sans supposer un gabarit' });
  const l = livresAscain(); l.delete('M06');
  assert.deepEqual(propositionDepuisLivres(l), { ok: false, raison: 'programme (M06) non livré' });
  const l1 = livresAscain(); l1.set('M01', livre({ idu: 'pas-un-idu' }));
  assert.equal((propositionDepuisLivres(l1) as { raison: string }).raison, 'parcelle non identifiée (M01 non livré)');
  assert.equal(pointMesureDeReference('egout_ou_acrotere'), 'egout');
  assert.equal(pointMesureDeReference('absolue'), null);
});

test('exécutant : contours lus au cadastre (1 appel par parcelle), carte « Ouvrir la maquette 3D » dans les données, mention', async () => {
  const c = cadastre();
  const ctx = { ligne: {} as never, livres: livresAscain(), montrerPartiel: async () => {} } as ContexteExecution;
  const r = await executeurM07Maquette(c)(ctx);
  assert.equal(c.appels.length, 2);
  const carte = r.donnees!.maquette_3d as Record<string, unknown>;
  assert.equal(carte.type, 'maquette_3d');
  assert.equal(carte.libelle, LIBELLE_OUVRIR_MAQUETTE_3D);
  assert.equal(carte.evenement, EVENEMENT_OUVRIR_MAQUETTE_3D);
  assert.equal(carte.module, 'M07');
  const p = carte.proposition as { parcelles_geo: { geometry: { type: string } }[]; version: string };
  assert.equal(p.version, 'm07-maquette/1');
  assert.deepEqual(p.parcelles_geo.map((g) => g.geometry.type), ['Polygon', 'Polygon']);
  assert.deepEqual(r.artefacts, [`maquette_3d:proposition:${IDU1}+${IDU2}`]);
  const md = (r.blocs[0] as { markdown: string }).markdown;
  assert.match(md, /Ouvrir la maquette 3D/);
  assert.ok(md.includes(MENTION_PROPOSITION_M07));
  assert.doesNotMatch(md, /Studio/, 'le Studio n’est jamais nommé à l’utilisateur');
});

test('exécutant : contour illisible → PanneModule (rien de montré → remboursé)', async () => {
  const ctx = { ligne: {} as never, livres: livresAscain(), montrerPartiel: async () => {} } as ContexteExecution;
  await assert.rejects(executeurM07Maquette(cadastre({ panne: '2' }))(ctx), (e: unknown) => e instanceof PanneModule && /contour de la parcelle 64065000AI0002 non lu/.test(e.message));
  assert.deepEqual(await contoursParcelles(['illisible'], cadastre()), { ok: false, raison: 'identifiant cadastral illisible (illisible)' });
});

test('mission réelle (moteur d’exécution, grille 2026-12-h où M07 est « disponible ») : M07 livré, débité, carte relue par carteMaquetteDuRapport', async () => {
  const g = grilleH();
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07'], { maintenant: T0, grille: g });
  assert.deepEqual(d.lignes.map((l) => l.code), ['M01', 'M03', 'M06', 'M07']);
  assert.equal(d.lignes.find((l) => l.code === 'M07')!.prix_jetons, 490, '49 € HT, prix de la grille');
  const v = actionMissionDuMessage(messageValidation({ missionId: 'mc-tel1', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: 'Ascain, parcelles AI0001 et AI0002' }))!;
  const fictifs = livresAscain();
  const executeurs: Executeurs = {
    M01: async () => fictifs.get('M01')!, M03: async () => fictifs.get('M03')!, M06: async () => fictifs.get('M06')!,
    M07: executeurM07Maquette(cadastre()),
  };
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis: d, validation: v, executeurs, port, maintenant: T0 });
  assert.equal(r.statut, 'terminee', r.journal.join(' | '));
  const m07 = r.bilan!.lignes.find((l) => l.code === 'M07')!;
  assert.equal(m07.statut, 'livre');
  assert.equal(m07.jetonsDebites, 490);
  const carte = carteMaquetteDuRapport(r.donneesLivrees);
  assert.ok(carte);
  assert.deepEqual(carte!.proposition.parcelles, [IDU1, IDU2]);
  assert.equal(carteMaquetteDuRapport({ M06: { logements: 3 } }), null, 'sans M07 livré : aucune carte (sortie d’avant)');
});

test('M07 en panne (cadastre indisponible) : remboursé, aucune carte', async () => {
  const g = grilleH();
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07'], { maintenant: T0, grille: g });
  const v = actionMissionDuMessage(messageValidation({ missionId: 'mc-tel1b', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: 'Ascain, parcelles AI0001 et AI0002' }))!;
  const fictifs = livresAscain();
  const r = await executerMission({
    devis: d, validation: v, port: new PortFacturationMemoire(5000, () => T0), maintenant: T0,
    executeurs: { M01: async () => fictifs.get('M01')!, M03: async () => fictifs.get('M03')!, M06: async () => fictifs.get('M06')!, M07: executeurM07Maquette(cadastre({ panne: '1' })) },
  });
  const m07 = r.bilan!.lignes.find((l) => l.code === 'M07')!;
  assert.equal(m07.jetonsDebites, 0);
  assert.equal(m07.jetonsRembourses, 490);
  assert.equal(carteMaquetteDuRapport(r.donneesLivrees), null);
});

test('executeursReels : éteint = aucun M07 ; allumé = M07 maquette (chat, reprise et mission de fond passent par lui)', () => {
  const appeler: AppelerOutil = async () => ({ status: 'error' });
  const eteint = executeursReels({ appeler, adresse: 'x', lire: () => undefined });
  assert.equal(eteint.M07, undefined);
  const seul = executeursReels({ appeler, adresse: 'x', lire: env([INTERRUPTEUR_M07_MAQUETTE]) });
  assert.equal(seul.M07, undefined, 'COPILOT_M07_MAQUETTE sans COPILOT_MAQUETTE_3D : inerte');
  const allume = executeursReels({ appeler, adresse: 'x', lire: LES_DEUX });
  assert.equal(typeof allume.M07, 'function');
  assert.deepEqual(Object.keys(allume).filter((k) => k !== 'M07').sort(), Object.keys(eteint).sort(), 'rien d’autre ne change');
});

test('dépendances : éteint = MÊME objet ; allumé = pas de grille 2026-12-c-m07 (refusée par la base) tant que h est inactive, pas de préalable moteur', () => {
  const deps = { reel: { userId: 'u', impossibles: [], m07: { raisonImpossible: 'service moteur non branché' } } } as unknown as DependancesMissionCarte;
  assert.equal(avecMissionM07(deps, () => undefined), deps);
  const a = avecMissionM07(deps, LES_DEUX);
  // Grille h inactive (production) : M07 chiffré dans la grille ACTIVE ; h active : M07 ouvert sans raison d'impossibilité.
  assert.deepEqual(a.reel!.m07, grilleUniqueActive() ? { raisonImpossible: null } : undefined);
  assert.deepEqual(avecM07Maquette({}), {});
  assert.deepEqual(prealablesM07(env(['COPILOT_MISSION_M07'])).M07 !== undefined, true, 'chemin moteur : préalable d’avant');
  assert.deepEqual(prealablesM07(env(['COPILOT_MISSION_M07', INTERRUPTEUR_M07_MAQUETTE, INTERRUPTEUR_MAQUETTE_3D])), {});
});

test('M08 / M09 / M12 : impossibles ici quand M07 livre la maquette proposée (jamais vendus pour rien) ; sinon raison d’avant', () => {
  const tous = env(['COPILOT_MISSION_M08', 'COPILOT_MISSION_M07', 'COPILOT_MISSION_MOTEUR_DOSSIER']);
  assert.equal(raisonLivrableImpossible('M08', tous), null);
  const avec = env(['COPILOT_MISSION_M08', 'COPILOT_MISSION_M07', 'COPILOT_MISSION_MOTEUR_DOSSIER', INTERRUPTEUR_M07_MAQUETTE, INTERRUPTEUR_MAQUETTE_3D]);
  assert.match(raisonLivrableImpossible('M08', avec)!, /M07 livre ici la maquette 3D proposée/);
  assert.equal(raisonLivrableImpossible('M09', () => undefined), 'livrable du service moteur non ouvert sur ce serveur');
});

test('contrat du site : mention identique à MENTION_PROPOSITION de planPropose.ts ; la carte est jointe à la sortie de mission_carte', () => {
  const site = readFileSync(new URL('../../../../src/lib/maquette3d/planPropose.ts', import.meta.url), 'utf8');
  assert.ok(site.includes(`export const MENTION_PROPOSITION = "${MENTION_PROPOSITION_M07}";`));
  const mc = source('./mission-carte.ts');
  assert.equal((mc.match(/\.\.\.\(maquetteM07 \? \{ maquette_3d: maquetteM07 \} : \{\}\)/g) ?? []).length, 2, 'validation directe et reprise');
});

test('contrat croisé : la carte produite par l’exécutant est relue telle quelle par le site (lireCarteMaquette3D)', async () => {
  const { lireCarteMaquette3D } = await import('../../../../src/spaces/copilot/studio3d/carteMaquette3D.ts');
  const ctx = { ligne: {} as never, livres: livresAscain(), montrerPartiel: async () => {} } as ContexteExecution;
  const r = await executeurM07Maquette(cadastre())(ctx);
  const carte = lireCarteMaquette3D({ id: 'tc', name: 'mission_carte', status: 'success', output: { status: 'ok', data: { maquette_3d: r.donnees!.maquette_3d } } });
  assert.ok(carte?.proposition, 'le site relit la proposition');
  assert.deepEqual(carte!.proposition!.regles, (r.donnees!.maquette_3d as { proposition: { regles: unknown } }).proposition.regles);
});
