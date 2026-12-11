// PARCOURS-INTEGRATION-5B (D-PI5-2, suit D-FPA-3 : une seule version de l'Atelier 3D pour les images et le film) — la liste
// des versions de l'Atelier est branchée dès que M14 OU M15 est vendable, chacun derrière son propre interrupteur
// (COPILOT_MISSION_IMAGES, COPILOT_MISSION_FILM). Câblage identique à index.ts : la MÊME source est passée à
// `avecMissionFilm` et à `avecMissionImages` ; la source du film est lue en priorité (une seule lecture par appel).
// Données d'ESSAI (identifiants fictifs) ; aucun réseau, aucune base, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/pi5b-versions-m14.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE_IMAGES, grilleImages } from '../../_shared/billing/grille-images.ts';
import { VERSION_GRILLE_FILM, grilleFilm } from '../../_shared/billing/grille-film.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { CONSIGNE_ATELIER_FILM, consigneModuleImpossible, devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import { scenarioEssai } from '../../_shared/mission-file/__outils__/filmFictif.ts';
import { RAISON_SANS_VERSION_ATELIER, RAISON_VERSIONS_ILLISIBLES, cleVersionAtelier, type VersionAtelier } from '../../_shared/mission-file/versionsAtelier.ts';
import { empreinteScenario } from '../../../../src/lib/studio/scenarioFilm.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { avecMissionFilm, type SourceScenariosFilm } from './mission-film.ts';
import { avecMissionImages } from './mission-images.ts';

const T0 = Date.UTC(2026, 11, 11, 18, 0, 0);
const U = '00000000-0000-4000-8000-0000000005b2';
const C1 = '00000000-0000-4000-8000-00000000c5b2';
const ADRESSE = '7 rue FICTIVE, 00000 Essai (test PARCOURS-INTEGRATION-5B)';
const SOCLE = { COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'z'.repeat(40) };
const ENV = {
  imagesSeules: { ...SOCLE, COPILOT_MISSION_IMAGES: 'actif' } as Record<string, string>,
  filmSeul: { ...SOCLE, COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
  lesDeux: { ...SOCLE, COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
};
type Env = keyof typeof ENV;
const V = (n: number): VersionAtelier => ({ conceptionId: C1, n, modeleRef: `${U}/${C1}/modele-v${n}.mstudio.json`, creeLe: `2026-12-1${n}T10:00:00.000Z`, idu: null, commune: null, resume: `essai v${n}` });
const VERSIONS = [V(3), V(2)];
const SOURCE_SCENARIOS: SourceScenariosFilm = { carte: { propositions: [scenarioEssai()], choisi: 0 }, messages: [] };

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
  return { maintenant: () => T0, nouvelId: () => `mc-pi5b-${++n}`, reel };
}

/** Source de versions comptée (une lecture = un appel). `liste` null → erreur de lecture. */
function source(liste: readonly VersionAtelier[] | null) {
  const s = { appels: 0, lire: () => { s.appels += 1; return liste === null ? Promise.reject(new Error('panne simulée')) : Promise.resolve(liste); } };
  return s;
}
/** Câblage d'index.ts (APRÈS ce lot) : la même source pour le film et pour les images. */
function cable(e: Env, d: DependancesMissionCarte, src: { lire: () => Promise<readonly VersionAtelier[]> }) {
  const lire = (k: string) => ENV[e][k];
  return avecMissionImages(avecMissionFilm(avecMissionM07(d, lire), lire, { scenarios: () => Promise.resolve(SOURCE_SCENARIOS), versions: src.lire }), lire, { versions: src.lire });
}
/** Câblage d'index.ts AVANT ce lot (source branchée par le film seulement) : témoin. */
function cableAvant(e: Env, d: DependancesMissionCarte, src: { lire: () => Promise<readonly VersionAtelier[]> }) {
  const lire = (k: string) => ENV[e][k];
  return avecMissionImages(avecMissionFilm(avecMissionM07(d, lire), lire, { scenarios: () => Promise.resolve(SOURCE_SCENARIOS), versions: src.lire }), lire);
}
const blocDe = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
function validationImages(o: Partial<ValidationMission> = {}): ValidationMission {
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14'], { maintenant: T0, grille: grilleImages(), quantites: { M14: 1 } });
  return { missionId: 'mc-pi5b-v', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, vuesImages: ['trois_quarts_gauche'], ...o };
}
function validationFilm(o: Partial<ValidationMission> = {}): ValidationMission {
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M15'], { maintenant: T0, grille: grilleFilm() });
  return { missionId: 'mc-pi5b-f', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, scenarioFilm: empreinteScenario(scenarioEssai()), ...o };
}

// ── M14 seul (film éteint) ───────────────────────────────────────────────────

test('M14 seul (film ÉTEINT) : versions proposées au devis, consigne « à rendre », UNE lecture de la source', async () => {
  const src = source(VERSIONS);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, cable('imagesSeules', deps([]), src));
  const b = blocDe(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_IMAGES);
  assert.deepEqual(b.versionsAtelier!.map((x) => x.cle), [cleVersionAtelier(C1, 3), cleVersionAtelier(C1, 2)]);
  assert.equal(b.versionAtelierDefaut, cleVersionAtelier(C1, 3));
  assert.match(String(s.message), /Images \(M14\) : le CHOIX DE LA VERSION DE L’ATELIER 3D à rendre est OBLIGATOIRE/);
  assert.equal(src.appels, 1);
  // Témoin : AVANT ce lot (source branchée par le film seulement), film éteint → aucun choix de version (D-PI5-2).
  const avant = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, cableAvant('imagesSeules', deps([]), source(VERSIONS)));
  assert.equal(blocDe(avant).versionsAtelier, undefined);
});

test('M14 seul : choix de version OBLIGATOIRE (posé dans images_vues) ; non choisie ou inconnue → refus AVANT réservation', async () => {
  const lances: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages({ versionAtelier: cleVersionAtelier(C1, 2) }) }, cable('imagesSeules', deps(lances), source(VERSIONS)));
  assert.equal(lances.length, 1);
  assert.deepEqual(lances[0].saisies.images_vues, { vues: ['trois_quarts_gauche'], conception_id: C1, version_n: 2 });
  for (const [o, re] of [[{}, /choisir la version de l’Atelier 3D à rendre/], [{ versionAtelier: cleVersionAtelier(C1, 9) }, /n’est pas \(ou plus\) une version enregistrée/]] as const) {
    const l: Lance[] = [];
    const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages(o) }, cable('imagesSeules', deps(l), source(VERSIONS)));
    assert.equal(r.status, 'error');
    assert.equal(l.length, 0, 'rien de lancé ni débité');
    assert.match(String(r.message), re);
  }
});

test('M14 seul : aucune version enregistrée → M14 « impossible ici » avec la consigne Atelier ; validation refusée sans rien lancer', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, cable('imagesSeules', deps([]), source([])));
  const b = blocDe(s);
  const imp = (b.impossibles ?? []).find((i) => i.code === 'M14');
  assert.ok(imp, JSON.stringify(b.impossibles));
  assert.equal(imp!.raison, RAISON_SANS_VERSION_ATELIER);
  assert.equal(consigneModuleImpossible('M14', imp!.raison), CONSIGNE_ATELIER_FILM, 'consigne Atelier montrée sous M14');
  assert.equal(b.versionsAtelier, undefined);
  assert.match(String(s.message), /M14 \(aucune version enregistrée dans l’Atelier 3D/);
  const l: Lance[] = [];
  const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages({ versionAtelier: cleVersionAtelier(C1, 3) }) }, cable('imagesSeules', deps(l), source([])));
  assert.equal(r.status, 'error');
  assert.equal(l.length, 0, 'rien de lancé ni débité');
  assert.match(String(r.message), /Les images \(M14\) sont impossibles ici : aucune version enregistrée dans l’Atelier 3D/);
  assert.match(String(r.message), /enregistrer d’abord une version dans l’Atelier 3D/);
  // Lecture en erreur : « impossible ici », jamais vendu à l'aveugle.
  const e = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, cable('imagesSeules', deps([]), source(null)));
  assert.equal((blocDe(e).impossibles ?? []).find((i) => i.code === 'M14')?.raison, RAISON_VERSIONS_ILLISIBLES);
  // Témoin : consigne sous M07 toujours absente ; sous M15, inchangée.
  assert.equal(consigneModuleImpossible('M07', RAISON_SANS_VERSION_ATELIER), null);
  assert.equal(consigneModuleImpossible('M15', RAISON_SANS_VERSION_ATELIER), CONSIGNE_ATELIER_FILM);
});

// ── M15 seul (images éteintes) ───────────────────────────────────────────────

test('M15 seul (images ÉTEINTES) : comportement d’avant à l’identique (devis, validation, aucune version, une lecture)', async () => {
  for (const liste of [VERSIONS, [] as VersionAtelier[], null]) {
    for (const [op, ctx] of [['devis', {}], ['valider', { mission_carte_action: validationFilm({ versionAtelier: cleVersionAtelier(C1, 3) }) }], ['valider', { mission_carte_action: validationFilm() }]] as const) {
      const input = op === 'devis' ? { operation: op, modules: ['M07', 'M15'] } : { operation: op };
      const la: Lance[] = [], lb: Lance[] = [];
      const sa = source(liste), sb = source(liste);
      const apres = await executerOutilMissionCarte(input, ctx, cable('filmSeul', deps(la), sa));
      const avant = await executerOutilMissionCarte(input, ctx, cableAvant('filmSeul', deps(lb), sb));
      assert.equal(JSON.stringify(apres), JSON.stringify(avant), `${op} ${JSON.stringify(liste)?.slice(0, 20)}`);
      assert.equal(JSON.stringify(la), JSON.stringify(lb));
      assert.equal(sa.appels, 1);
    }
  }
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, cable('filmSeul', deps([]), source(VERSIONS)));
  assert.equal(blocDe(s).versionGrille, VERSION_GRILLE_FILM);
  assert.equal(blocDe(s).versionsAtelier!.length, 2);
});

// ── M14 + M15 (les deux interrupteurs) ───────────────────────────────────────

test('M14 + M15 (les deux allumés) : la source du film est lue UNE fois, même liste ; M15 avec M14 = calcul d’avant (grille du film)', async () => {
  const src = source(VERSIONS);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14', 'M15'] }, {}, cable('lesDeux', deps([]), src));
  assert.equal(src.appels, 1, 'une seule lecture pour M14 et M15');
  const b = blocDe(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_FILM, 'grille 2026-12-h inactive : le film garde la priorité (limite connue)');
  assert.deepEqual(b.versionsAtelier!.map((x) => x.cle), [cleVersionAtelier(C1, 3), cleVersionAtelier(C1, 2)]);
  // Versions présentes : sorties identiques au câblage d'avant (devis et validation du film, M14 seul).
  for (const [input, ctx] of [
    [{ operation: 'devis', modules: ['M07', 'M14', 'M15'] }, {}],
    [{ operation: 'valider' }, { mission_carte_action: validationFilm({ versionAtelier: cleVersionAtelier(C1, 2) }) }],
    [{ operation: 'valider' }, { mission_carte_action: validationImages({ versionAtelier: cleVersionAtelier(C1, 2) }) }],
    [{ operation: 'valider' }, { mission_carte_action: validationImages() }],
  ] as const) {
    const la: Lance[] = [], lb: Lance[] = [];
    const apres = await executerOutilMissionCarte(input, ctx, cable('lesDeux', deps(la), source(VERSIONS)));
    const avant = await executerOutilMissionCarte(input, ctx, cableAvant('lesDeux', deps(lb), source(VERSIONS)));
    assert.equal(JSON.stringify(apres), JSON.stringify(avant));
    assert.equal(JSON.stringify(la), JSON.stringify(lb));
  }
  // La même version est posée pour le film et pour les images (D-FPA-3).
  const lf: Lance[] = [], li: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationFilm({ versionAtelier: cleVersionAtelier(C1, 2) }) }, cable('lesDeux', deps(lf), source(VERSIONS)));
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages({ versionAtelier: cleVersionAtelier(C1, 2) }) }, cable('lesDeux', deps(li), source(VERSIONS)));
  const f = lf[0].saisies.film_scenario as Record<string, unknown>;
  assert.deepEqual([f.conception_id, f.version_n], [C1, 2]);
  assert.deepEqual(li[0].saisies.images_vues, { vues: ['trois_quarts_gauche'], conception_id: C1, version_n: 2 });
});

test('M14 + M15 : aucune version → M15 « impossible ici » (d’avant) ET M14 « impossible ici » (source des images branchée)', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, cable('lesDeux', deps([]), source([])));
  const imp = (blocDe(s).impossibles ?? []).find((i) => i.code === 'M14');
  assert.equal(imp?.raison, RAISON_SANS_VERSION_ATELIER);
  const sf = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, cable('lesDeux', deps([]), source([])));
  assert.equal((blocDe(sf).impossibles ?? []).find((i) => i.code === 'M15')?.raison, RAISON_SANS_VERSION_ATELIER);
  const l: Lance[] = [];
  const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages() }, cable('lesDeux', deps(l), source([])));
  assert.equal(r.status, 'error');
  assert.equal(l.length, 0);
});

// ── Interrupteurs éteints ────────────────────────────────────────────────────

test('M14 et M15 ÉTEINTS : avecMissionImages / avecMissionFilm rendent le MÊME objet, source jamais lue', async () => {
  const src = source(VERSIONS);
  const lire = (k: string) => SOCLE[k as keyof typeof SOCLE];
  const d = avecMissionM07(deps([]), lire);
  assert.equal(avecMissionImages(d, lire, { versions: src.lire }), d);
  assert.equal(avecMissionFilm(d, lire, { versions: src.lire }), d);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, avecMissionImages(avecMissionFilm(d, lire, { versions: src.lire }), lire, { versions: src.lire }));
  assert.equal(blocDe(s).versionsAtelier, undefined);
  assert.equal(src.appels, 0);
});
