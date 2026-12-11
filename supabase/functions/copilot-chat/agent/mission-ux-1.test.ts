// supabase/functions/copilot-chat/agent/mission-ux-1.test.ts
// MISSION-UX-1 (D-MF-2) — action `commander_module` (« Ajouter ce module ») : contrat de blocs rétrocompatible, émission
// sous interrupteur (COPILOT_M07_LIVRABLES_ACHETES) et seulement pour un module commandable de la grille lue, lecture
// par le serveur, réouverture du configurateur avec le module coché (prix du catalogue, jamais de l'action), câblage
// d'index.ts. Données FICTIVES ; aucun réseau, aucun modèle, aucune base.
// Lancement :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mission-ux-1.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LIBELLES_ACTION, NOMS_ACTION, encoderAction, lireAction, validerActionUtilisateur, validerMessageBlocs,
  type Bloc, type BlocConfigurateurMission,
} from '../../_shared/conversation/blocs.ts';
import { grilleActive, type GrilleMission } from '../../_shared/billing/catalogue.ts';
import { basculerModule, devisDeSelection } from '../../_shared/mission-carte/configurateur.ts';
import type { ResultatModule } from '../../_shared/mission-carte/execution.ts';
import {
  LIBELLE_AJOUTER_MODULE, adresseDesLivres, blocCommanderModule, filtrerResultatM07, livrablesM07Filtres, offreLivrable,
} from '../../_shared/mission-file/livrablesM07.ts';
import type { ExecuteurLong } from '../../_shared/mission-file/tranche.ts';
import {
  CLE_COMMANDE_MODULE, OUTIL_COMMANDE_MODULE, commandeDuContexte, commandeModuleDuMessage, commandeModuleDuTour,
  consigneCommandeModule, selectionCommandeModule,
} from './commande-module.ts';
import { OUTIL_MISSION_CARTE, executerOutilMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { consigneAction } from './reponse-blocs.ts';

const ADRESSE = '12 rue des Essais, 99999 Villefictive';
const T0 = Date.UTC(2026, 11, 11, 9, 0, 0);
const ALLUME: Record<string, string> = { COPILOT_M07_LIVRABLES_ACHETES: 'actif', COPILOT_MISSION_CARTE: 'actif' };
const lireDe = (o: Record<string, string | undefined>) => (k: string) => o[k];
const OUTILS = [OUTIL_MISSION_CARTE, 'autre_outil'];

/** Grille de TEST seulement : copie de la grille active où M08 est « disponible » (aucun fichier de facturation changé). */
const grilleM08Ouvert = (): GrilleMission => {
  const g = grilleActive();
  return { ...g, modules: g.modules.map((m) => (m.code === 'M08' ? { ...m, statutOffre: 'disponible' } : m)) };
};
/** Sortie M07 FICTIVE minimale (forme de ResultatModule) qui cite plans, IFC et lots. */
const sortieM07 = (): ResultatModule => ({
  artefacts: ['moteur:fictif'],
  blocs: [{ type: 'texte', markdown: 'Maquette 3D livrée, plans PDF + DXF, IFC 4 relu valide.' }],
  donnees: { dossier_projet: { total_ht: 1000 } },
});
const actionsDe = (blocs: readonly Bloc[]) => blocs.flatMap((b) => (b.type === 'action' ? b.actions : []));

// ── 1. Contrat de blocs : nom ajouté EN FIN de liste, rien d'autre ne change ──────────────────────

test('contrat : « commander_module » ajouté en fin de liste, libellé « Ajouter ce module », messages d’avant valides à l’identique', () => {
  assert.equal(NOMS_ACTION[NOMS_ACTION.length - 1], 'commander_module');
  assert.equal(NOMS_ACTION.indexOf('repondre_mission'), NOMS_ACTION.length - 2, 'ordre d’avant conservé');
  assert.equal(LIBELLES_ACTION.commander_module, 'Ajouter ce module');
  assert.equal(LIBELLE_AJOUTER_MODULE, LIBELLES_ACTION.commander_module);
  const avant = { version: 1, blocs: [{ type: 'action', actions: [{ action: 'repondre_mission', objet: { type: 'mission', id: 'mc-fictif' }, contexte: { champ: 'prix', valeur: '7000' } }] }] };
  const r = validerMessageBlocs(avant);
  assert.ok(r.ok && !r.erreurs.length);
  assert.deepEqual(JSON.parse(JSON.stringify(r.message)), avant, 'message d’avant rendu tel quel');
  const u = validerActionUtilisateur({ action: 'commander_module', projetId: 'mission-sans-projet', objet: { type: 'livrable', id: 'm07-plans' }, contexte: { module: 'M08' } });
  assert.ok(u.ok);
  assert.equal(validerActionUtilisateur({ action: 'commander_un_module', projetId: 'p', objet: { type: 'livrable', id: 'x' } }).ok, false, 'nom inconnu toujours refusé');
});

// ── 2. Émission : seulement module commandable de la grille lue ─────────────────────────────────

test('émission : grille active (M08, M09, M12b « bientôt ») → AUCUN bouton, sortie identique à celle d’avant (propositions seules)', () => {
  for (const l of ['plans', 'ifc', 'dpgf'] as const) assert.equal(blocCommanderModule(offreLivrable(l), ADRESSE), null, l);
  const r = filtrerResultatM07(sortieM07(), { plans: false, ifc: false, dpgf: false }, grilleActive(), ADRESSE);
  const r0 = filtrerResultatM07(sortieM07(), { plans: false, ifc: false, dpgf: false });
  assert.deepEqual(r, r0, 'adresse sans effet sans bouton');
  assert.equal(actionsDe(r.blocs).length, 0);
  assert.equal(r.blocs.filter((b) => b.type === 'texte' && /non compris dans votre commande/.test(b.markdown)).length, 3);
});

test('émission : module « disponible » (grille de test) → bloc action APRÈS sa proposition, sans prix, valide au contrat', () => {
  const g = grilleM08Ouvert();
  const r = filtrerResultatM07(sortieM07(), { plans: false, ifc: true, dpgf: true }, g, ADRESSE);
  const i = r.blocs.findIndex((b) => b.type === 'texte' && /Planches \(plans PDF et DXF\) : non compris/.test(b.markdown));
  assert.ok(i >= 0);
  const b = r.blocs[i + 1];
  assert.equal(b?.type, 'action');
  const a = actionsDe([b!])[0];
  assert.deepEqual(a, { action: 'commander_module', objet: { type: 'livrable', id: 'm07-plans' }, libelle: 'Ajouter ce module', contexte: { module: 'M08', adresse: ADRESSE } });
  assert.doesNotMatch(JSON.stringify(b), /€|jetons|prix/i, 'aucun prix dans l’action');
  const v = validerMessageBlocs({ version: 1, blocs: r.blocs });
  assert.ok(v.ok && !v.erreurs.length, JSON.stringify(v.erreurs));
  // Sans adresse : bouton quand même, sans adresse (le chat la redemandera).
  assert.deepEqual(actionsDe([blocCommanderModule(offreLivrable('plans', g), null)!])[0].contexte, { module: 'M08' });
});

test('adresse lue dans M01 des modules livrés ; exécutant filtré éteint → MÊME objet (inchangé)', async () => {
  assert.equal(adresseDesLivres(new Map([['M01', { blocs: [], artefacts: [], donnees: { adresse: ` ${ADRESSE} ` } }]])), ADRESSE);
  assert.equal(adresseDesLivres(new Map()), null);
  assert.equal(adresseDesLivres(undefined), null);
  const ex = { finaliser: async () => sortieM07() } as unknown as ExecuteurLong;
  for (const v of [undefined, 'oui', 'ACTIF', '1']) assert.equal(livrablesM07Filtres(ex, lireDe({ COPILOT_M07_LIVRABLES_ACHETES: v }), () => false), ex);
  const on = livrablesM07Filtres(ex, lireDe(ALLUME), () => false);
  const res = await on.finaliser({}, { livres: new Map([['M01', { blocs: [], artefacts: [], donnees: { adresse: ADRESSE } }]]) } as never);
  assert.equal(actionsDe(res.blocs).length, 0, 'grille active : aucun bouton');
});

// ── 3. Lecture par le serveur ─────────────────────────────────────────────────────────────────────

const clic = (contexte: Record<string, string>) => encoderAction(
  { action: 'commander_module', projetId: 'mission-sans-projet', objet: { type: 'livrable', id: 'm07-plans' }, contexte }, 'Ajouter ce module (M08)');

test('lecture : action lue dans le message reçu ; mal formée ou autre action → null', () => {
  assert.deepEqual(commandeModuleDuMessage(clic({ module: 'M08', adresse: ADRESSE })), { module: 'M08', adresse: ADRESSE });
  assert.deepEqual(commandeModuleDuMessage(clic({ module: 'M17' })), { module: 'M17', adresse: null });
  assert.equal(commandeModuleDuMessage(clic({ module: 'M99' })), null, 'module inconnu');
  assert.equal(commandeModuleDuMessage('Ajoute le module M08 stp'), null, 'phrase libre : jamais lue');
  assert.equal(commandeModuleDuMessage(encoderAction({ action: 'afficher_bilan', projetId: 'p', objet: { type: 'bilan', id: 'b' }, contexte: { module: 'M08' } }, 'x')), null);
  assert.equal(lireAction(clic({ module: 'M08' })).visible, 'Ajouter ce module (M08)', 'bulle lisible');
  assert.deepEqual(commandeDuContexte({ module: 'M08', adresse: ADRESSE }), { module: 'M08', adresse: ADRESSE });
  for (const v of [null, undefined, 'M08', ['M08'], { module: 'X' }]) assert.equal(commandeDuContexte(v), null);
});

test('interrupteurs : l’un ou l’autre éteint (absent, « oui », « ACTIF ») ou outil absent → null ; les deux « actif » → commande', () => {
  const m = clic({ module: 'M08', adresse: ADRESSE });
  assert.deepEqual(commandeModuleDuTour({ message: m, outilsDisponibles: OUTILS, lire: lireDe(ALLUME) }), { module: 'M08', adresse: ADRESSE });
  for (const k of Object.keys(ALLUME)) {
    for (const v of [undefined, 'oui', 'ACTIF', 'true']) {
      assert.equal(commandeModuleDuTour({ message: m, outilsDisponibles: OUTILS, lire: lireDe({ ...ALLUME, [k]: v }) }), null, `${k}=${String(v)}`);
    }
  }
  assert.equal(commandeModuleDuTour({ message: m, outilsDisponibles: ['autre_outil'], lire: lireDe(ALLUME) }), null);
  assert.equal(OUTIL_COMMANDE_MODULE, OUTIL_MISSION_CARTE);
  assert.equal(CLE_COMMANDE_MODULE, 'mission_carte_commande');
});

// ── 4. Réouverture du configurateur (opération « proposer », mode réel fictif) ─────────────────────

function reel(): ModeReelMissionCarte {
  return {
    userId: 'utilisateur-fictif', impossibles: [], lireSolde: async () => 5000,
    creerPort: () => { throw new Error('aucune réservation attendue pour « proposer »'); },
    executeurs: () => { throw new Error('aucune exécution attendue pour « proposer »'); },
  };
}
const deps = () => ({ maintenant: () => T0, nouvelId: () => 'mc-fictif-ux1', reel: reel() });
function configurateur(s: { data?: Record<string, unknown> }): BlocConfigurateurMission {
  const v = validerMessageBlocs(s.data?.mimmoza_blocs);
  assert.ok(v.ok && !v.erreurs.length, JSON.stringify(v.erreurs));
  return v.message!.blocs.find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
}

test('configurateur rouvert : module coché avec ses prérequis (règles du configurateur), adresse du bouton, prix du catalogue', async () => {
  const s = await executerOutilMissionCarte({ operation: 'proposer' }, { [CLE_COMMANDE_MODULE]: { module: 'M17', adresse: ADRESSE } }, deps());
  assert.equal(s.status, 'ok', s.message);
  const b = configurateur(s);
  const attendu = basculerModule([], 'M17', true);
  assert.equal(attendu.refus, null);
  assert.deepEqual(b.selection, attendu.selection);
  assert.ok(b.selection.includes('M17'));
  assert.equal(b.adresse, ADRESSE);
  assert.equal(b.titre, `Votre dossier pour ${ADRESSE}`);
  const devis = devisDeSelection(b.selection, { maintenant: T0 });
  assert.equal((s.data!.devis as { total_jetons: number }).total_jetons, devis.total_jetons, 'total = calcul du catalogue');
  assert.match(s.message!, /Module M17 coché à la demande de l’utilisateur/);
  // Adresse donnée par le modèle : prioritaire (même règle que d'habitude).
  const s2 = await executerOutilMissionCarte({ operation: 'proposer', adresse: '1 place Autre, 99998 Ailleurs' }, { [CLE_COMMANDE_MODULE]: { module: 'M17', adresse: ADRESSE } }, deps());
  assert.equal(configurateur(s2).adresse, '1 place Autre, 99998 Ailleurs');
});

test('module non commandable (M08 « bientôt ») : rien coché d’office, raison dite ; sans adresse nulle part → adresse demandée', async () => {
  assert.deepEqual(selectionCommandeModule({ module: 'M08', adresse: null }).selection, []);
  assert.match(selectionCommandeModule({ module: 'M08', adresse: null }).refus ?? '', /bientôt disponible/);
  const s = await executerOutilMissionCarte({ operation: 'proposer' }, { [CLE_COMMANDE_MODULE]: { module: 'M08', adresse: ADRESSE } }, deps());
  assert.equal(s.status, 'ok');
  assert.deepEqual(configurateur(s).selection, []);
  assert.match(s.message!, /Module demandé non commandable ici : .*bientôt disponible/);
  const sans = await executerOutilMissionCarte({ operation: 'proposer' }, { [CLE_COMMANDE_MODULE]: { module: 'M17' } }, deps());
  assert.equal(sans.status, 'error');
  assert.match(sans.message!, /Il manque l’adresse du terrain/);
});

test('sans la clé du tour : « proposer » IDENTIQUE à avant (pack Faisabilité, même sortie)', async () => {
  const a = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps());
  const b = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, { [CLE_COMMANDE_MODULE]: null }, deps());
  assert.deepEqual(b, a);
  assert.doesNotMatch(a.message!, /Ajouter ce module|non commandable/);
});

// ── 5. Consignes et câblage d'index.ts ─────────────────────────────────────────────────────────────

test('consignes : action de composant et consigne du tour, sans prix', () => {
  const u = validerActionUtilisateur({ action: 'commander_module', projetId: 'mission-sans-projet', objet: { type: 'livrable', id: 'm07-plans' }, contexte: { module: 'M08' } });
  assert.ok(u.ok);
  const c = consigneAction(u.action, { nom: null, verifie: false });
  assert.match(c, /« Ajouter ce module »/);
  assert.match(c, /operation « proposer »/);
  assert.doesNotMatch(c, /Projet introuvable/, 'aucun projet requis');
  const t = consigneCommandeModule({ module: 'M08', adresse: ADRESSE });
  assert.match(t, /module M08/);
  assert.match(t, new RegExp(ADRESSE));
  assert.doesNotMatch(t, /\d+ ?(€|jetons)/);
});

test('index.ts : commande lue sous interrupteurs, outil seul, appel imposé au 1er tour, clé posée SEULEMENT si commande', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.match(src, /const commandeModule = !intentionMission\.mission && !consigneMission && !documentMission \? commandeModuleDuTour\(\{/);
  assert.match(src, /if \(commandeModule\) \(ctx as unknown as Record<string, unknown>\)\[CLE_COMMANDE_MODULE\] = commandeModule;/);
  assert.match(src, /: commandeModule \? availableTools\.filter\(\(tool\) => OUTILS_DOCUMENT_MISSION\.has\(tool\.name\)\)/);
  assert.match(src, /: commandeModule \? `\$\{system\}\\n\\n\$\{consigneCommandeModule\(commandeModule\)\}`/);
  assert.match(src, /const forcerCommande = Boolean\(commandeModule\) && !forcerDocument && !documentForce && iter === 0/);
  assert.match(src, /: forcerCommande \? \{ type: 'tool', name: OUTIL_DOCUMENT_MISSION \}/);
  assert.match(src, /const repriseMission = !intentionMission\.mission && !consigneMission && !documentMission && !commandeModule/);
});
