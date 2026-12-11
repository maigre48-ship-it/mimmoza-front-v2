// PARCOURS-INTEGRATION-6 — DEVIS : « Maquette produite par M07 (à venir) » dans le choix de version de M14 / M15 d'une
// mission NEUVE (aucune version enregistrée), derrière COPILOT_M07_VERSION_ATELIER. Câblage identique à index.ts
// (même source de versions pour le film et les images). Données d'ESSAI (identifiants fictifs) ; aucun réseau, base, modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/pi6-version-m07.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE_IMAGES, grilleImages } from '../../_shared/billing/grille-images.ts';
import { VERSION_GRILLE_FILM, grilleFilm } from '../../_shared/billing/grille-film.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import {
  actionValidation, cleVersionAtelierNette, devisDeSelection, lireValidation, messageValidation, versionAtelierParDefaut, versionAtelierRequise,
  versionsAtelierVisibles, type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import { scenarioEssai } from '../../_shared/mission-file/__outils__/filmFictif.ts';
import {
  CLE_VERSION_ATELIER_M07, LIBELLE_VERSION_ATELIER_M07, RAISON_SANS_VERSION_ATELIER, RAISON_VERSIONS_ILLISIBLES, cleVersionAtelier, type VersionAtelier,
} from '../../_shared/mission-file/versionsAtelier.ts';
import { empreinteScenario } from '../../../../src/lib/studio/scenarioFilm.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { avecMissionFilm, type SourceScenariosFilm } from './mission-film.ts';
import { avecMissionImages } from './mission-images.ts';

const T0 = Date.UTC(2026, 11, 11, 18, 0, 0);
const U = '00000000-0000-4000-8000-0000000005b2';
const C1 = '00000000-0000-4000-8000-00000000c5b2';
const ADRESSE = '7 rue FICTIVE, 00000 Essai (test PARCOURS-INTEGRATION-6)';
const SOCLE: Record<string, string> = { COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'z'.repeat(40) };
const PONT = { COPILOT_M07_VERSION_ATELIER: 'actif' };
const ENV = {
  imagesSeules: { ...SOCLE, COPILOT_MISSION_IMAGES: 'actif' } as Record<string, string>,
  filmSeul: { ...SOCLE, COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
  lesDeux: { ...SOCLE, COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
  // PARCOURS-INTEGRATION-6 : mêmes environnements, interrupteur du pont M07 → Atelier allumé.
  imagesM07: { ...SOCLE, ...PONT, COPILOT_MISSION_IMAGES: 'actif' } as Record<string, string>,
  filmM07: { ...SOCLE, ...PONT, COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
  lesDeuxM07: { ...SOCLE, ...PONT, COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
  // M07 impossible ici (service moteur non branché) : l'entrée ne doit jamais apparaître.
  m07ImpossibleM07: { ...SOCLE, ...PONT, COPILOT_MISSION_MOTEUR_DOSSIER: 'non', COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_FILM: 'actif' } as Record<string, string>,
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
const blocDe = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
function validationImages(o: Partial<ValidationMission> = {}): ValidationMission {
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14'], { maintenant: T0, grille: grilleImages(), quantites: { M14: 1 } });
  return { missionId: 'mc-pi5b-v', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, vuesImages: ['trois_quarts_gauche'], ...o };
}
function validationFilm(o: Partial<ValidationMission> = {}): ValidationMission {
  const d = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M15'], { maintenant: T0, grille: grilleFilm() });
  return { missionId: 'mc-pi5b-f', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, scenarioFilm: empreinteScenario(scenarioEssai()), ...o };
}

const M07 = CLE_VERSION_ATELIER_M07;
const valide = (s: { data?: Record<string, unknown> }) => {
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data!.mimmoza_blocs)));
  assert.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
};

test('devis M07 + M15, mission NEUVE : M15 vendable, seule entrée « Maquette produite par M07 (à venir) », proposée par défaut ; saisie version_n « m07 »', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, cable('filmM07', deps([]), source([])));
  const b = blocDe(s);
  valide(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_FILM);
  assert.equal((b.impossibles ?? []).find((i) => i.code === 'M15'), undefined, 'M15 n’est plus « impossible ici »');
  assert.deepEqual(b.versionsAtelier, [{ cle: M07, n: 0, libelle: LIBELLE_VERSION_ATELIER_M07, creeLe: null }]);
  assert.equal(b.versionAtelierDefaut, M07);
  assert.equal(versionAtelierParDefaut(b), M07);
  assert.match(String(s.message), /aucune version enregistrée : « Maquette produite par M07 \(à venir\) » \(proposée par défaut\)/);
  // Validation : version_n « m07 » explicite, sans conception.
  const l: Lance[] = [];
  const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationFilm({ versionAtelier: M07 }) }, cable('filmM07', deps(l), source([])));
  assert.equal(l.length, 1, String(r.message));
  assert.deepEqual(l[0].saisies.film_scenario, { empreinte: empreinteScenario(scenarioEssai()), scenario: scenarioEssai(), version_n: 'm07' });
  // Sans choix : refus motivé (choisir), rien de lancé.
  const l2: Lance[] = [];
  const r2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationFilm() }, cable('filmM07', deps(l2), source([])));
  assert.equal(r2.status, 'error');
  assert.equal(l2.length, 0);
  assert.match(String(r2.message), /demande de choisir la version de l’Atelier 3D à filmer/);
  // La clé part avec la validation et est relue par le serveur (aller-retour du message).
  const v = lireValidation(messageValidation(validationFilm({ versionAtelier: M07 })));
  assert.equal(v?.versionAtelier, M07);
  assert.equal(actionValidation(validationFilm({ versionAtelier: M07 })).contexte?.version_atelier, M07);
});

test('devis M07 + M14, mission NEUVE (images seules) : entrée M07 par défaut, choix obligatoire, saisie images_vues { vues, version_n « m07 » }', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, cable('imagesM07', deps([]), source([])));
  const b = blocDe(s);
  valide(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_IMAGES);
  assert.equal((b.impossibles ?? []).find((i) => i.code === 'M14'), undefined);
  assert.deepEqual(b.versionsAtelier!.map((x) => x.cle), [M07]);
  assert.equal(b.versionAtelierDefaut, M07);
  assert.match(String(s.message), /Images \(M14\) : le CHOIX DE LA VERSION DE L’ATELIER 3D à rendre est OBLIGATOIRE/);
  const l: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages({ versionAtelier: M07 }) }, cable('imagesM07', deps(l), source([])));
  assert.equal(l.length, 1);
  assert.deepEqual(l[0].saisies.images_vues, { vues: ['trois_quarts_gauche'], version_n: 'm07' });
  const l2: Lance[] = [];
  const r2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages() }, cable('imagesM07', deps(l2), source([])));
  assert.equal(r2.status, 'error');
  assert.equal(l2.length, 0);
  assert.match(String(r2.message), /choisir la version de l’Atelier 3D à rendre/);
});

test('devis M07 + M14 + M15 : une seule entrée M07 pour les deux (D-FPA-3) ; avec des versions enregistrées, elle vient APRÈS et n’est pas par défaut', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14', 'M15'] }, {}, cable('lesDeuxM07', deps([]), source([])));
  const b = blocDe(s);
  valide(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_FILM, 'grille 2026-12-h inactive : le film garde la priorité (limite connue de PI-5)');
  assert.deepEqual(b.versionsAtelier!.map((x) => x.cle), [M07]);
  assert.equal(b.versionAtelierDefaut, M07);
  // Le même choix « m07 » est posé pour le film et pour les images.
  const lf: Lance[] = [], li: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationFilm({ versionAtelier: M07 }) }, cable('lesDeuxM07', deps(lf), source([])));
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationImages({ versionAtelier: M07 }) }, cable('lesDeuxM07', deps(li), source([])));
  assert.equal((lf[0].saisies.film_scenario as Record<string, unknown>).version_n, 'm07');
  assert.equal((li[0].saisies.images_vues as Record<string, unknown>).version_n, 'm07');
  // Versions déjà enregistrées : elles d'abord (la plus récente par défaut), l'entrée M07 en dernier.
  const s2 = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14', 'M15'] }, {}, cable('lesDeuxM07', deps([]), source(VERSIONS)));
  const b2 = blocDe(s2);
  valide(s2);
  assert.deepEqual(b2.versionsAtelier!.map((x) => x.cle), [cleVersionAtelier(C1, 3), cleVersionAtelier(C1, 2), M07]);
  assert.equal(b2.versionAtelierDefaut, cleVersionAtelier(C1, 3));
  // Huit versions enregistrées : 7 gardées + l'entrée M07 (le bloc en admet 8).
  const huit = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => V(n)).reverse();
  const b3 = blocDe(await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, cable('lesDeuxM07', deps([]), source(huit))));
  assert.equal(b3.versionsAtelier!.length, 8);
  assert.equal(b3.versionsAtelier![7].cle, M07);
  // Une version enregistrée reste choisissable comme avant (conception_id + version_n).
  const l: Lance[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationFilm({ versionAtelier: cleVersionAtelier(C1, 2) }) }, cable('lesDeuxM07', deps(l), source(VERSIONS)));
  const f = l[0].saisies.film_scenario as Record<string, unknown>;
  assert.deepEqual([f.conception_id, f.version_n], [C1, 2]);
});

test('sans M07 : entrée absente — M07 impossible ici, M07 décoché (site), choix « m07 » refusé sans M07 dans la mission ; liste illisible : d’avant', async () => {
  // M07 impossible ici → aucune entrée, M15 « impossible ici » comme avant.
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, cable('m07ImpossibleM07', deps([]), source([])));
  const b = blocDe(s);
  assert.equal(b.versionsAtelier, undefined);
  assert.ok((b.impossibles ?? []).some((i) => i.code === 'M07'));
  // Site : l'entrée n'est visible (et ne rend le choix obligatoire) que si M07 est coché.
  const bloc = { versionsAtelier: [{ cle: M07, n: 0, libelle: LIBELLE_VERSION_ATELIER_M07, creeLe: null }] } as Pick<BlocConfigurateurMission, 'versionsAtelier'>;
  assert.deepEqual(versionsAtelierVisibles(['M07', 'M15'], bloc).map((v) => v.cle), [M07]);
  assert.deepEqual(versionsAtelierVisibles(['M15'], bloc), []);
  assert.equal(versionAtelierRequise(['M15'], bloc), false);
  assert.equal(versionAtelierRequise(['M07', 'M15'], bloc), true);
  assert.equal(cleVersionAtelierNette(M07), M07);
  assert.equal(cleVersionAtelierNette('va1-m08'), undefined);
  // Validation forgée : « m07 » sans M07 dans la sélection → refus, rien de lancé.
  const l: Lance[] = [];
  const sans = validationFilm({ versionAtelier: M07 });
  const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: { ...sans, selection: sans.selection.filter((c) => c !== 'M07') } }, cable('filmM07', deps(l), source([])));
  assert.equal(r.status, 'error');
  assert.equal(l.length, 0);
  // Liste illisible : M15 reste « impossible ici » (jamais vendu à l'aveugle), aucune entrée.
  const e = blocDe(await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, cable('filmM07', deps([]), source(null))));
  assert.equal((e.impossibles ?? []).find((i) => i.code === 'M15')?.raison, RAISON_VERSIONS_ILLISIBLES);
  assert.equal(e.versionsAtelier, undefined);
});

test('interrupteur ÉTEINT (COPILOT_M07_VERSION_ATELIER absent / « oui ») : entrée jamais proposée, sorties identiques à l’octet, « m07 » refusé', async () => {
  for (const valeur of [undefined, 'oui', 'Actif']) {
    const lireE = (e: Env) => (k: string) => (k === 'COPILOT_M07_VERSION_ATELIER' ? valeur : ENV[e][k]);
    for (const e of ['filmSeul', 'imagesSeules', 'lesDeux'] as Env[]) {
      const d = deps([]);
      const avecPont = avecMissionM07(d, lireE(e));
      const sansPont = avecMissionM07(d, (k) => ENV[e][k]);
      assert.equal(JSON.stringify(avecPont.reel?.m07), JSON.stringify(sansPont.reel?.m07), 'objet m07 d’avant');
    }
  }
  for (const [e, mods] of [['filmSeul', ['M07', 'M15']], ['imagesSeules', ['M07', 'M14']], ['lesDeux', ['M07', 'M14', 'M15']]] as const) {
    const s = await executerOutilMissionCarte({ operation: 'devis', modules: [...mods] }, {}, cable(e, deps([]), source([])));
    assert.equal(blocDe(s).versionsAtelier, undefined);
    assert.ok((blocDe(s).impossibles ?? []).some((i) => i.raison === RAISON_SANS_VERSION_ATELIER), 'règle d’avant : impossible sans version');
  }
  const l: Lance[] = [];
  const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validationFilm({ versionAtelier: M07 }) }, cable('filmSeul', deps(l), source(VERSIONS)));
  assert.equal(r.status, 'error');
  assert.equal(l.length, 0);
  assert.match(String(r.message), /n’est pas proposée sur ce serveur/);
});
