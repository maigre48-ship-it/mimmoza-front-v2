// CONFIG-1 — configurateur de mission : interrupteur, bloc, cases et dépendances, devis par le code, validation explicite.
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/mission-carte/configurateur.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { VERSION_GRILLE, empreinteCatalogue, jetonsDepuisEur, prixModuleHT, moduleMission } from '../billing/catalogue.ts';
import { lireAction, validerBloc } from '../conversation/blocs.ts';
import {
  basculerModule, blocConfigurateur, devisDeSelection, grilleAJour, lireValidation, messageValidation, missionCarteActive,
  phrasePrerequis, prixModuleJetons, selectionDuPack, verifierValidation,
} from './configurateur.ts';

const T0 = Date.UTC(2026, 11, 2, 0, 0, 0);
const FAISA = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];

test('interrupteur COPILOT_MISSION_CARTE : allumé SEULEMENT par « actif »', () => {
  assert.equal(missionCarteActive(() => undefined), false);
  for (const v of ['', '1', 'true', 'ACTIF', 'actif ', 'oui']) assert.equal(missionCarteActive(() => v), false, v);
  assert.equal(missionCarteActive((k) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined)), true);
});

test('bloc proposé : pack Faisabilité coché, AUCUN prix dans le bloc, valide au contrat, grille à jour', () => {
  const b = blocConfigurateur({ missionId: 'mc-test-1', titre: 'Votre dossier', adresse: 'adresse FICTIVE', fictif: true });
  assert.deepEqual(b.selection, FAISA);
  for (const k of Object.keys(b)) assert.doesNotMatch(k, /prix|total|montant/i, k);
  const r = validerBloc(JSON.parse(JSON.stringify(b)));
  assert.equal(r.erreur, null, JSON.stringify(r.erreur));
  assert.equal(r.bloc.type, 'configurateur_mission');
  assert.ok(grilleAJour(b));
  assert.equal(b.versionGrille, VERSION_GRILLE);
});

test('le modèle ne peut pas glisser un prix ou un total dans le bloc : clé inconnue → bloc refusé (repli lisible)', () => {
  const b = blocConfigurateur({ missionId: 'mc-test-2', titre: 'Dossier' });
  for (const intrus of [{ total_jetons: 1 }, { prix: { M01: 0 } }, { modules: [{ code: 'M01', prix_jetons: 0 }] }]) {
    assert.equal(validerBloc({ ...b, ...intrus }).bloc.type, 'bloc_invalide', JSON.stringify(intrus));
  }
  assert.equal(validerBloc({ ...b, selection: ['M01', 'M01'] }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, selection: ['X99'] }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, empreinteCatalogue: 'zz' }).bloc.type, 'bloc_invalide');
  assert.equal(grilleAJour({ versionGrille: '2026-11-z', empreinteCatalogue: empreinteCatalogue() }), false);
});

test('prix de chaque module = catalogue validé (aucun prix inventé) ; pack Faisabilité = 1 190 jetons par le code', () => {
  assert.equal(prixModuleJetons('M01'), 90);
  assert.equal(prixModuleJetons('M13'), 390);
  for (const c of FAISA) assert.equal(prixModuleJetons(c as 'M01'), jetonsDepuisEur(prixModuleHT(moduleMission(c)!)));
  const d = devisDeSelection(selectionDuPack('faisabilite'), { maintenant: T0 });
  assert.equal(d.total_jetons, 1190);
  assert.equal(d.somme_modules_jetons, 1500);
  assert.equal(d.economie_jetons, 310);
  assert.equal(d.packs_appliques[0]?.code, 'faisabilite');
});

test('cases : cocher le bilan ajoute ses prérequis OBLIGATOIRES avec leur prix ; décocher le PLU retire ce qui l’exige', () => {
  const r = basculerModule([], 'M13', true);
  assert.equal(r.refus, null);
  assert.deepEqual(r.selection, ['M01', 'M03', 'M06', 'M13']);
  assert.ok(r.messages.some((m) => m.includes('Programme et faisabilité') && m.includes('490 jetons')));
  const r2 = basculerModule(r.selection, 'M03', false);
  assert.deepEqual(r2.selection, ['M01']);
  assert.ok(r2.messages.some((m) => m.includes('Bilan promoteur retiré')));
  assert.ok(!r.selection.includes('M05'), 'substituable : jamais imposé');
  assert.match(phrasePrerequis('M13')!, /Remplaçable : .*Étude de marché \(sinon saisie\)/);
});

test('cases : un module « bientôt » ou « impossible ici » n’est pas cochable, ni ce qui l’exige', () => {
  assert.match(basculerModule([], 'M07', true).refus!, /bientôt/);
  assert.match(basculerModule([], 'M08', true).refus!, /bientôt/);
  const imp = [{ code: 'M03', raison: 'aucun règlement lisible (FICTIF)' }];
  assert.match(basculerModule([], 'M03', true, imp).refus!, /aucun règlement/);
  assert.match(basculerModule([], 'M06', true, imp).refus!, /demande Urbanisme/);
  assert.ok(!blocConfigurateur({ missionId: 'mc-3', titre: 'x', impossibles: imp }).selection.includes('M03'));
});

test('validation explicite : aller-retour du message ; sans confirmation, trafiquée ou grille différente → refus', () => {
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  const v = { missionId: 'mc-test-9', selection: FAISA as never, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue };
  const msg = messageValidation(v);
  assert.match(msg, /^Je valide la mission : 6 module\(s\), 1190 jetons \(119 € HT\)\./);
  const lu = lireValidation(msg)!;
  assert.deepEqual(lu, { ...v, selection: FAISA });
  assert.deepEqual(verifierValidation(lu, d), { ok: true });
  assert.equal(lireValidation(msg.replace('"confirmation":"explicite"', '"confirmation":"non"')), null);
  assert.equal(lireValidation('Je valide la mission'), null);
  const faux = lireValidation(msg.replace('"total_jetons":1190', '"total_jetons":10'))!;
  assert.equal(verifierValidation(faux, d).ok, false);
  assert.equal(verifierValidation({ ...lu, empreinteCatalogue: 'deadbeef' }, d).ok, false);
  assert.equal(lireAction(msg).action?.action, 'valider_mission');
});
