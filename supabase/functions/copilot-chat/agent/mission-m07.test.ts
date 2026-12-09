// MISSION-M07-1 — ouverture de M07 dans l'outil `mission_carte` (mode réel), derrière COPILOT_MISSION_M07 :
// éteint = même objet de dépendances ; allumé sans M07 dans la sélection = sortie IDENTIQUE ; allumé avec M07 = grille
// 2026-12-c (prix inchangés) ; M07 « impossible ici » tant que tâche de fond / moteur / cœur de projet manquent ;
// validation 2026-12-c refusée interrupteur éteint ; préalable de M07 ajouté. Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-m07.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE } from '../../_shared/billing/catalogue.ts';
import { VERSION_GRILLE_M07, grilleM07 } from '../../_shared/billing/grille-m07.ts';
import { devisDeSelection, etatOffre, grilleAJour, grilleDuBloc, basculerModule, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07, prealableM07, prealablesM07, raisonM07Impossible } from './mission-m07.ts';

const T0 = Date.UTC(2026, 11, 9, 15, 0, 0);
const U = '00000000-0000-4000-8000-00000000bbbb';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const TOUT = { COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'y'.repeat(40) } as Record<string, string>;
const env = (sans: string[] = [], plus: Record<string, string> = {}) => (k: string) => (sans.includes(k) ? undefined : ({ ...TOUT, ...plus })[k]);

function deps(o: { fond?: boolean; lances?: DevisMission[] } = {}): DependancesMissionCarte {
  let n = 0;
  const reel: ModeReelMissionCarte = {
    userId: U,
    lireSolde: () => Promise.resolve(5000),
    creerPort: () => new PortFacturationMemoire(5000, () => T0),
    executeurs: () => ({}),
    impossibles: [],
    prealables: () => ({ M13: () => Promise.resolve(undefined) }),
    ...(o.fond ? {
      fond: {
        lancer: (_v, devis) => {
          o.lances?.push(devis);
          return Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt du test après le devis', emissions: [], bilan: null, journal: [] }, point: null as never, etats: [], blocs: [] });
        },
        reprendre: () => Promise.resolve(null),
      },
    } : {}),
  };
  return { maintenant: () => T0, nouvelId: () => `mc-test-${++n}`, reel };
}
const bloc = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;

test('éteint : dépendances rendues TELLES QUELLES (même objet) ; allumé sans M07 dans la sélection : sortie identique', async () => {
  const d = deps({ fond: true });
  assert.equal(avecMissionM07(d, () => undefined), d);
  assert.equal(avecMissionM07(d, env([], { COPILOT_MISSION_M07: 'Actif' })), d);
  const sansReel: DependancesMissionCarte = { maintenant: () => T0 };
  assert.equal(avecMissionM07(sansReel, env()), sansReel);
  for (const input of [{ operation: 'proposer', adresse: ADRESSE }, { operation: 'devis', modules: ['M01', 'M03', 'M06', 'M13'] }, { operation: 'devis', modules: ['M17'] }]) {
    const off = await executerOutilMissionCarte(input, {}, deps({ fond: true }));
    const on = await executerOutilMissionCarte(input, {}, avecMissionM07(deps({ fond: true }), env()));
    assert.deepEqual(on, off, JSON.stringify(input));
    assert.equal((off.data!.devis as { version_grille: string }).version_grille, VERSION_GRILLE);
  }
  // Éteint, M07 demandé : « bientôt » comme avant.
  const off = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07'] }, {}, deps({ fond: true }));
  assert.deepEqual((off.data!.devis as { lignes: unknown[] }).lignes, [], 'M07 « bientôt » : non coché, rien au devis');
  assert.equal(bloc(off).selection.includes('M07'), false);
  assert.equal(etatOffre('M07').etat, 'bientot');
});

test('allumé, serveur prêt : M07 chiffré dans la grille 2026-12-c (490 jetons, prérequis ajoutés), bloc valide et lisible par le navigateur', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07'] }, {}, avecMissionM07(deps({ fond: true }), env()));
  assert.equal(s.status, 'ok');
  const dv = s.data!.devis as { version_grille: string; total_jetons: number; lignes: { code: string; prix_jetons: number; libelle: string }[]; indisponibles: unknown[] };
  assert.equal(dv.version_grille, VERSION_GRILLE_M07);
  assert.deepEqual(dv.indisponibles, []);
  assert.deepEqual(dv.lignes.map((l) => l.code), ['M01', 'M03', 'M06', 'M07']);
  assert.equal(dv.lignes.find((l) => l.code === 'M07')!.prix_jetons, 490);
  assert.equal(dv.lignes.find((l) => l.code === 'M07')!.libelle, 'Conception 3D, plans, IFC et DPGF par le moteur');
  assert.equal(dv.total_jetons, 90 + 190 + 490 + 490);
  const b = bloc(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_M07);
  assert.ok(b.selection.includes('M07'));
  assert.ok(validerMessageBlocs({ version: 1, blocs: [b] }).ok);
  // Côté navigateur (fonctions partagées, grille lue dans le bloc) : à jour, M07 cochable, devis identique.
  const g = grilleDuBloc(b);
  assert.equal(g, grilleM07());
  assert.equal(grilleAJour(b), false, 'sans la grille du bloc : l’appel d’avant ne la reconnaît pas (lot d’interface à faire)');
  assert.equal(grilleAJour(b, g), true);
  assert.equal(etatOffre('M07', [], g).etat, 'disponible');
  assert.equal(etatOffre('M07').etat, 'bientot');
  assert.deepEqual(basculerModule(['M01'], 'M07', true, [], g).selection, ['M01', 'M03', 'M06', 'M07']);
  assert.equal(devisDeSelection(b.selection, { maintenant: T0, grille: g }).total_jetons, dv.total_jetons);
});

test('allumé, serveur pas prêt : M07 « impossible ici » avec la raison (jamais vendu pour rien)', async () => {
  const cas: [string[], RegExp][] = [
    [['COPILOT_MISSION_ASYNC'], /tâche de fond/],
    [['COPILOT_MISSION_FOND_SECRET'], /reprise planifiée/],
    [['COPILOT_MISSION_MOTEUR_DOSSIER'], /service moteur/],
    [['PROJET_CORE_ACCEPTER_V2'], /enregistrement du projet/],
  ];
  for (const [sans, re] of cas) {
    assert.match(String(raisonM07Impossible(env(sans))), re, sans.join());
    const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07'] }, {}, avecMissionM07(deps({ fond: true }), env(sans)));
    const dv = s.data!.devis as { version_grille: string; lignes: unknown[] };
    assert.equal(dv.lignes.length, 0, 'M07 non coché : rien au devis');
    const b = bloc(s);
    assert.equal(b.versionGrille, VERSION_GRILLE_M07);
    assert.equal(b.selection.includes('M07'), false);
    const imp = (b.impossibles ?? []).find((i) => i.code === 'M07')!;
    assert.match(imp.raison, re);
    assert.equal(etatOffre('M07', b.impossibles, grilleDuBloc(b)).etat, 'impossible');
    assert.match(String(s.message), /Modules indisponibles ici : M07 \(/);
  }
  assert.equal(raisonM07Impossible(env()), null);
  assert.equal(raisonM07Impossible(env(), { fond: false }), 'exécution en tâche de fond non ouverte sur ce serveur');
  assert.equal(raisonM07Impossible(env([], { COPILOT_MISSION_FOND_SECRET: '   court   ' })), 'reprise planifiée des missions non configurée sur ce serveur');
  // Mode réel sans tâche de fond branchée (pas de `fond`) : impossible aussi.
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07'] }, {}, avecMissionM07(deps(), env()));
  assert.match(JSON.stringify(bloc(s).impossibles), /tâche de fond/);
});

test('valider : 2026-12-c relue SEULEMENT interrupteur allumé ; éteint → refus « grille changée », rien de lancé', async () => {
  const d = devisDeSelection(['M07'], { maintenant: T0, grille: grilleM07() });
  const v: ValidationMission = { missionId: 'mc-m07', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE };
  const lances: DevisMission[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, avecMissionM07(deps({ fond: true, lances }), env()));
  assert.equal(lances.length, 1);
  assert.equal(lances[0].version_grille, VERSION_GRILLE_M07);
  assert.equal(lances[0].empreinte_catalogue, d.empreinte_catalogue);
  assert.equal(lances[0].total_jetons, v.totalJetons);
  // Éteint : le devis recalculé est celui de la grille active → la tâche de fond reçoit un devis SANS M07 et la
  // validation est refusée avant toute réservation (executerMission, R1) ; rien n'est débité.
  const lances2: DevisMission[] = [];
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps({ fond: true, lances: lances2 }));
  assert.equal(lances2.length, 1);
  assert.equal(lances2[0].version_grille, VERSION_GRILLE);
  assert.equal(lances2[0].lignes.some((l) => l.code === 'M07'), false);
});

test('préalables : M07 ajouté sans retirer ceux d’avant ; refus motivé sans parcelle ni programme', async () => {
  const d = avecMissionM07(deps({ fond: true }), env());
  const p = d.reel!.prealables!({ missionId: 'x', selection: ['M07'], totalJetons: 0, versionGrille: '', empreinteCatalogue: '' });
  assert.deepEqual(Object.keys(p).sort(), ['M07', 'M13']);
  assert.deepEqual(Object.keys(prealablesM07(() => undefined)), []);
  assert.deepEqual(Object.keys(prealablesM07(env())), ['M07']);
  const ligne = { code: 'M07' } as never;
  await assert.rejects(prealableM07({ ligne, livres: new Map(), saisies: {} }), (e: unknown) => e instanceof PanneModule && /parcelle non identifiée/.test(e.message));
  await assert.rejects(prealableM07({ ligne, livres: new Map([['M01', { blocs: [], artefacts: [], donnees: { idu: '64065000AP0350' } }]]), saisies: {} }), (e: unknown) => e instanceof PanneModule && /programme \(M06\) non livré/.test(e.message));
});
