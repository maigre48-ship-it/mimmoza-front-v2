// PARCOURS-INTEGRATION-5 — DÉCISION ALBÉ 11/12 (D-FPA-3) : UNE version de l'Atelier 3D pour M14 et M15 dans une même mission
// (raccord FILM-PONT-ATELIER-1 ↔ IMAGES-MISSION-1, journal IMAGES-MISSION-1 § 6). Données d'ESSAI (identifiants fictifs),
// aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/pi5-version-atelier-images.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE_IMAGES, grilleImages } from '../../_shared/billing/grille-images.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { devisDeSelection, versionAtelierRequise, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, type ContexteExecution } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { executeurImages, lireChoixImages, prealableImages, saisieDesVues } from '../../_shared/mission-file/imagesMission.ts';
import type { IdentiteMission } from '../../_shared/mission-file/identite.ts';
import { cleVersionAtelier, type VersionAtelier } from '../../_shared/mission-file/versionsAtelier.ts';
import type { ConceptionFilmee, PortStudioServeur } from '../../_shared/rendu/fileStudioServeur.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { avecMissionFilm } from './mission-film.ts';
import { VUE_IMAGES_PAR_DEFAUT, avecMissionImages, vuesDefautImages, vuesProposeesImages } from './mission-images.ts';

const T0 = Date.UTC(2026, 11, 11, 16, 0, 0);
const U = '00000000-0000-4000-8000-0000000005a1';
const C1 = '00000000-0000-4000-8000-00000000c5a1';
const ADRESSE = '5 rue FICTIVE, 00000 Essai (test PARCOURS-INTEGRATION-5)';
const TOUT = { COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'w'.repeat(40) } as Record<string, string>;
const env = (k: string) => TOUT[k];
const V = (n: number): VersionAtelier => ({ conceptionId: C1, n, modeleRef: `${U}/${C1}/modele-v${n}.mstudio.json`, creeLe: `2026-12-1${n}T10:00:00.000Z`, idu: null, commune: null, resume: `essai v${n}` });
const VERSIONS = [V(3), V(2)];

interface Lance { devis: DevisMission; saisies: Readonly<Record<string, unknown>> }
function deps(lances: Lance[]): DependancesMissionCarte {
  let n = 0;
  const reel: ModeReelMissionCarte = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: {
      lancer: (_v, devis, saisies) => {
        lances.push({ devis, saisies });
        return Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt du test après le lancement', emissions: [], bilan: null, journal: [] }, point: null as never, etats: [], blocs: [] });
      },
      reprendre: () => Promise.resolve(null),
    },
  };
  return { maintenant: () => T0, nouvelId: () => `mc-pi5-${++n}`, reel };
}
const complet = (d: DependancesMissionCarte, versions?: () => Promise<readonly VersionAtelier[]>) =>
  avecMissionImages(avecMissionFilm(avecMissionM07(d, env), env, versions ? { versions } : {}), env);
const blocDe = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
function validation(o: Partial<ValidationMission> = {}): ValidationMission {
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14'], { maintenant: T0, grille: grilleImages(), quantites: { M14: 1 } });
  return { missionId: 'mc-pi5-v', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, vuesImages: ['trois_quarts_gauche'], ...o };
}

test('versionAtelierRequise : M14 OU M15 coché, et seulement si le bloc propose des versions', () => {
  const b = { versionsAtelier: [{ cle: cleVersionAtelier(C1, 3), n: 3, libelle: 'v3', creeLe: null }] };
  assert.equal(versionAtelierRequise(['M07', 'M14'], b), true);
  assert.equal(versionAtelierRequise(['M07', 'M15'], b), true);
  assert.equal(versionAtelierRequise(['M07'], b), false);
  assert.equal(versionAtelierRequise(['M14'], {}), false);
});

test('saisie et préalable de M14 : version_n lue sans confiance ; sans version, forme d’avant à l’identique', async () => {
  assert.deepEqual(saisieDesVues(['face']), { images_vues: { vues: ['face'] } });
  assert.deepEqual(saisieDesVues(['face'], C1), { images_vues: { vues: ['face'], conception_id: C1 } });
  assert.deepEqual(saisieDesVues(['face'], C1, 2), { images_vues: { vues: ['face'], conception_id: C1, version_n: 2 } });
  const l = lireChoixImages(saisieDesVues(['face'], C1, 2));
  assert.ok(l.ok && l.choix.versionN === 2 && l.choix.conceptionId === C1);
  for (const n of [0, 1.5, '2', 1_000_000]) assert.equal(lireChoixImages({ images_vues: { vues: ['face'], conception_id: C1, version_n: n } }).ok, false, String(n));
  assert.equal(lireChoixImages({ images_vues: { vues: ['face'], version_n: 2 } }).ok, false, 'version sans conception');
  const ligne = { code: 'M14', quantite: 1 } as never;
  assert.deepEqual(await prealableImages({ ligne, livres: new Map(), saisies: saisieDesVues(['face']) }), { images: { vues: ['face'], conception_id: null } });
  assert.deepEqual(await prealableImages({ ligne, livres: new Map(), saisies: saisieDesVues(['face'], C1, 2) }), { images: { vues: ['face'], conception_id: C1, version_n: 2 } });
});

function portEssai(versions: ConceptionFilmee[]) {
  const deposes: ConceptionFilmee[] = [];
  const port: PortStudioServeur = {
    derniereVersion: () => Promise.resolve(versions.reduce<ConceptionFilmee | null>((a, v) => (!a || v.n > a.n ? v : a), null)),
    versionEnregistree: (c, n) => Promise.resolve(versions.find((v) => v.conception_id === c && v.n === n) ?? null),
    deposerFilm: () => Promise.reject(new Error('pas de film ici')),
    deposerImages: (d) => { deposes.push(d.conception); return Promise.resolve({ deja: false, job: { id: `job-${deposes.length}` } as never }); },
    lire: () => Promise.resolve(null),
    annuler: () => Promise.resolve(false),
  } as PortStudioServeur;
  return { port, deposes };
}
const ctx = (images: Record<string, unknown>) => ({ ligne: { code: 'M14', quantite: 1 }, livres: new Map(), montrerPartiel: () => Promise.resolve(), prealable: { images } }) as unknown as ContexteExecution;
const ident = { userId: U, missionId: 'm', conversationId: null, projetId: null, cle: 'k' } as unknown as IdentiteMission;

test('exécutant M14 : rend la version CHOISIE au devis (v2 alors que v3 existe) ; disparue → panne motivée, aucun dépôt', async () => {
  const vs = [2, 3].map((n) => ({ conception_id: C1, n, modele_ref: `${U}/${C1}/modele-v${n}.mstudio.json` }));
  const a = portEssai(vs);
  const ex = executeurImages({ db: {} as ClientMissionCarte, identite: ident, port: a.port });
  await ex.enfiler(ctx({ vues: ['face'], conception_id: C1, version_n: 2 }), 'cle-1');
  assert.equal(a.deposes[0].n, 2, 'la version choisie, jamais la dernière');
  const b = portEssai(vs.filter((v) => v.n !== 2));
  const ex2 = executeurImages({ db: {} as ClientMissionCarte, identite: ident, port: b.port });
  await assert.rejects(ex2.enfiler(ctx({ vues: ['face'], conception_id: C1, version_n: 2 }), 'cle-2'), (e) => e instanceof PanneModule && /version 2 de l’Atelier 3D choisie au devis est introuvable/.test(e.message));
  assert.equal(b.deposes.length, 0);
  // Témoin : sans version_n, règle d'avant (dernière version de la conception du devis).
  const c = portEssai(vs);
  await executeurImages({ db: {} as ClientMissionCarte, identite: ident, port: c.port }).enfiler(ctx({ vues: ['face'], conception_id: C1 }), 'cle-3');
  assert.equal(c.deposes[0].n, 3);
});

test('devis M14 (grille 2026-12-g) avec versions : versions proposées, consigne « à rendre » ; sans source : bloc d’avant', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, complet(deps([]), () => Promise.resolve(VERSIONS)));
  const b = blocDe(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_IMAGES);
  assert.deepEqual(b.versionsAtelier!.map((x) => x.cle), [cleVersionAtelier(C1, 3), cleVersionAtelier(C1, 2)]);
  assert.equal(b.versionAtelierDefaut, cleVersionAtelier(C1, 3));
  assert.match(String(s.message), /Images \(M14\) : le CHOIX DE LA VERSION DE L’ATELIER 3D à rendre est OBLIGATOIRE/);
  const sans = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, complet(deps([])));
  assert.equal(blocDe(sans).versionsAtelier, undefined);
  assert.doesNotMatch(String(sans.message), /VERSION DE L’ATELIER/);
});

test('validation M14 : la version choisie est posée dans images_vues ; non choisie ou inconnue → refusée AVANT réservation', async () => {
  const src = () => Promise.resolve(VERSIONS);
  const lances: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation({ versionAtelier: cleVersionAtelier(C1, 2) }) }, complet(deps(lances), src));
  assert.equal(lances.length, 1);
  assert.deepEqual(lances[0].saisies.images_vues, { vues: ['trois_quarts_gauche'], conception_id: C1, version_n: 2 });
  for (const [o, re] of [[{}, /choisir la version de l’Atelier 3D à rendre/], [{ versionAtelier: cleVersionAtelier(C1, 9) }, /n’est pas \(ou plus\) une version enregistrée/]] as const) {
    const l: Lance[] = [];
    const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation(o) }, complet(deps(l), src));
    assert.equal(r.status, 'error');
    assert.equal(l.length, 0, 'rien de lancé');
    assert.match(String(r.message), re);
  }
  // Source non branchée : règle d'avant (aucune version exigée, saisie d'avant).
  const l2: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, complet(deps(l2)));
  assert.deepEqual(l2[0].saisies.images_vues, { vues: ['trois_quarts_gauche'] });
});

test('DÉCISION ALBÉ 11/12 (D-IM-4) : vue proposée par défaut au devis de M14 = 3/4 gauche SEULE, quel que soit l’ordre du catalogue', async () => {
  const p = vuesProposeesImages();
  assert.deepEqual(vuesDefautImages(p), [VUE_IMAGES_PAR_DEFAUT]);
  assert.deepEqual(vuesDefautImages([...p].reverse()), ['trois_quarts_gauche']);
  assert.deepEqual(vuesDefautImages(p.filter((v) => v.id !== 'trois_quarts_gauche')).length, 1);
  assert.deepEqual(vuesDefautImages([]), []);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, complet(deps([])));
  assert.deepEqual(blocDe(s).vuesImagesDefaut, ['trois_quarts_gauche']);
});
