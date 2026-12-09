// supabase/functions/copilot-chat/agent/banque-declenchement-1.test.ts
// BANQUE-DECLENCHEMENT-1 (09/12/2026) — une demande explicite de dossier banque / de brochure ouvre la mission à la carte
// avec M17 / M18 cochés. Constat de production : « Prépare-moi un dossier banque pour <adresse> » → rapport foncier
// classique, jamais de configurateur (l'outil n'était pas offert ; « proposer » ne savait cocher qu'un pack).
// Données FICTIVES (adresse inventée), aucun appel au modèle ni à la base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/banque-declenchement-1.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import {
  CLE_DOCUMENT_MISSION, OUTILS_DOCUMENT_MISSION, OUTIL_DOCUMENT_MISSION, consigneDocumentMission, demandeDocumentDuTour,
  detecterDocumentMission, documentsDuContexte, selectionDocumentMission, suiteDocumentMission,
} from './document-mission.ts';
import { OUTIL_MISSION_CARTE, executerOutilMissionCarte, missionCartePertinente, type ModeReelMissionCarte } from './mission-carte.ts';

const ADRESSE = '12 rue des Essais, 99999 Villefictive';
const T0 = Date.UTC(2026, 11, 9, 8, 0, 0);
const ALLUME = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
const ETEINT = () => undefined;

function reel(impossibles: ModeReelMissionCarte['impossibles'] = []): ModeReelMissionCarte {
  return {
    userId: 'utilisateur-fictif', impossibles,
    lireSolde: async () => 5000,
    creerPort: () => { throw new Error('aucune réservation attendue pour « proposer »'); },
    executeurs: () => { throw new Error('aucune exécution attendue pour « proposer »'); },
  };
}
const deps = (r = reel()) => ({ maintenant: () => T0, nouvelId: () => 'mc-fictif-bd1', reel: r });
function configurateur(sortie: { data?: Record<string, unknown> }): BlocConfigurateurMission {
  const v = validerMessageBlocs(sortie.data?.mimmoza_blocs);
  assert.equal(v.ok, true, JSON.stringify(v.erreurs));
  const b = v.message!.blocs.find((x) => x.type === 'configurateur_mission');
  assert.ok(b, 'bloc configurateur attendu');
  return b as BlocConfigurateurMission;
}
type Devis = { total_jetons: number; lignes: { code: string; prix_jetons: number }[] };

// ── Détection (message reçu) ────────────────────────────────────────────────

test('« Prépare-moi un dossier banque pour <adresse> » → M17 (dossier banque)', () => {
  const d = detecterDocumentMission(`Prépare-moi un dossier banque pour le ${ADRESSE}`);
  assert.deepEqual(d?.modules, ['M17']);
  for (const m of [
    `Monte-moi le dossier de financement du ${ADRESSE}`,
    `Je voudrais un dossier bancaire pour ${ADRESSE}`,
    `Peux-tu préparer le dossier pour la banque ? ${ADRESSE}`,
    `Est-ce que tu peux me faire un dossier de prêt pour ${ADRESSE} ?`,
    `Lance une mission à la carte avec le dossier banque pour le ${ADRESSE}`,
  ]) assert.deepEqual(detecterDocumentMission(m)?.modules, ['M17'], m);
});

test('« fais-moi une brochure » → M18 ; plaquette commerciale → M18 ; pack plaquette d\'images (VIS-16) → rien', () => {
  assert.deepEqual(detecterDocumentMission('fais-moi une brochure')?.modules, ['M18']);
  assert.deepEqual(detecterDocumentMission(`Prépare la plaquette commerciale du ${ADRESSE}`)?.modules, ['M18']);
  assert.equal(detecterDocumentMission('Prépare le pack plaquette de ce projet (visuels de commercialisation), à partir de la 3D de la conception.'), null);
  assert.deepEqual(detecterDocumentMission(`Prépare le dossier banque et la brochure pour ${ADRESSE}`)?.modules, ['M17', 'M18']);
});

test('une question qui mentionne la banque sans demander de dossier ne déclenche pas la mission', () => {
  for (const m of [
    'Quel taux ma banque peut-elle me proposer pour ce terrain ?',
    'Ma banque me demande un apport de 20 %, est-ce normal ?',
    'Qu\'est-ce qu\'un dossier banque ?',
    'Que contient un dossier de financement pour une opération de promotion ?',
    'Comment monter un dossier banque solide ?',
    'Analyse cette adresse sans dossier banque : ' + ADRESSE,
    'Quels sont les risques au ' + ADRESSE + ' ?',
    'La brochure de la mairie parle d\'un nouveau PLU, qu\'en penses-tu ?',
  ]) assert.equal(detecterDocumentMission(m), null, m);
});

test('validation du configurateur (bloc technique) : jamais lue comme une demande', () => {
  assert.equal(detecterDocumentMission('Je valide la mission : dossier banque\n```mimmoza-action\n{}\n```'), null);
});

test('suite : adresse donnée après la demande de dossier banque → M17 conservé', () => {
  const s = suiteDocumentMission('Prépare-moi un dossier banque', 'Pour préparer ce dossier, il me faut l’adresse du terrain (numéro, voie, commune).', ADRESSE);
  assert.deepEqual(s?.modules, ['M17']);
  assert.equal(suiteDocumentMission('Prépare-moi un dossier banque', 'Voici le configurateur.', ADRESSE), null, 'Mimmo n’a pas demandé l’adresse');
  assert.equal(suiteDocumentMission('Quel temps fait-il ?', 'Quelle adresse ?', ADRESSE), null);
  assert.equal(suiteDocumentMission('Prépare-moi un dossier banque', 'Quelle adresse ?', 'Et les risques ?'), null);
});

test('contexte du tour : seules M17 / M18 sont lues', () => {
  assert.deepEqual(documentsDuContexte(['M17']), ['M17']);
  assert.deepEqual(documentsDuContexte(['M18', 'M13', 'X']), ['M18']);
  assert.deepEqual(documentsDuContexte('M13'), []);
  assert.deepEqual(documentsDuContexte(null), []);
  assert.equal(OUTIL_DOCUMENT_MISSION, OUTIL_MISSION_CARTE);
  assert.deepEqual([...OUTILS_DOCUMENT_MISSION], [OUTIL_MISSION_CARTE]);
  assert.equal(CLE_DOCUMENT_MISSION, 'mission_carte_document');
  assert.match(consigneDocumentMission({ modules: ['M17'], motif: 'dossier banque' }), /mission_carte[\s\S]*M17/);
});

// ── Sélection et devis (catalogue réel, grille active) ─────────────────────────

test('sélection : M17 = pack Faisabilité + Dossier banque ; M18 = Brochure + prérequis', () => {
  assert.deepEqual(selectionDocumentMission(['M17']).selection, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17']);
  assert.deepEqual(selectionDocumentMission(['M18']).selection, ['M01', 'M03', 'M06', 'M18']);
  const r = selectionDocumentMission(['M17'], [{ code: 'M05', raison: 'service DVF non branché' }]);
  assert.equal(r.selection.includes('M17'), false, 'M17 non coché si un prérequis est impossible ici');
  assert.equal(r.refus.length, 1);
});

test('outil réel « proposer » avec M17 demandé : configurateur M17 coché à 0 €, devis 1 190 jetons (pack + dossier)', async () => {
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE, pack: 'faisabilite' }, { mission_carte_document: ['M17'] }, deps());
  assert.equal(s.status, 'ok', s.message);
  const b = configurateur(s);
  assert.ok(b.selection.includes('M17'));
  const devis = s.data!.devis as Devis;
  assert.equal(devis.total_jetons, 1190);
  assert.equal(devis.lignes.find((l) => l.code === 'M17')?.prix_jetons, 0);
});

test('outil réel « proposer » avec M18 demandé : Brochure cochée, 770 jetons, même si le modèle passe un pack', async () => {
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE, pack: 'express' }, { mission_carte_document: ['M18'] }, deps());
  assert.equal(s.status, 'ok', s.message);
  assert.deepEqual(configurateur(s).selection, ['M01', 'M03', 'M06', 'M18']);
  assert.equal((s.data!.devis as Devis).total_jetons, 770);
});

test('sans document demandé : comportement d\'avant (pack Faisabilité, 1 190 jetons, M17 non coché)', async () => {
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, { mission_carte_document: null }, deps());
  const b = configurateur(s);
  assert.equal(b.selection.includes('M17'), false);
  assert.deepEqual(b.selection, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
});

test('M17 impossible ici (DVF non branché) : pas coché, raison dite au modèle, rien n\'est réservé', async () => {
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, { mission_carte_document: ['M17'] },
    deps(reel([{ code: 'M05', raison: 'service DVF non branché' }])));
  assert.equal(configurateur(s).selection.includes('M17'), false);
  assert.match(s.message!, /Document demandé non disponible ici/);
});

test('« devis » et « valider » ignorent le document du contexte (sélection de l\'utilisateur seule)', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M01'] }, { mission_carte_document: ['M17'] }, deps());
  assert.deepEqual((s.data!.devis as Devis).lignes.map((l) => l.code), ['M01']);
});

test('interrupteur éteint, ou outil absent du mode (quick) : aucune demande de document au tour (comportement d\'avant)', () => {
  const p = { message: 'Prépare-moi un dossier banque pour ' + ADRESSE, messageUtilisateurPrecedent: null, texteAssistantPrecedent: '' };
  assert.equal(demandeDocumentDuTour({ ...p, outilsDisponibles: [OUTIL_MISSION_CARTE], lire: ETEINT }), null);
  assert.equal(demandeDocumentDuTour({ ...p, outilsDisponibles: [OUTIL_MISSION_CARTE], lire: () => 'oui' }), null, 'seule la valeur « actif » allume');
  assert.equal(demandeDocumentDuTour({ ...p, outilsDisponibles: ['get_parcelle_depuis_adresse'], lire: ALLUME }), null);
  assert.deepEqual(demandeDocumentDuTour({ ...p, outilsDisponibles: [OUTIL_MISSION_CARTE], lire: ALLUME })?.modules, ['M17']);
  assert.deepEqual(demandeDocumentDuTour({ message: ADRESSE, messageUtilisateurPrecedent: 'Prépare-moi un dossier banque', texteAssistantPrecedent: 'Quelle est l’adresse ?', outilsDisponibles: [OUTIL_MISSION_CARTE], lire: ALLUME })?.modules, ['M17']);
  // missionCartePertinente est inchangée : la demande de document passe par l'aiguillage ci-dessus.
  assert.equal(missionCartePertinente(['Prépare-moi un dossier banque pour ' + ADRESSE], ETEINT), false);
});

// ── Câblage dans index.ts (lecture du source : le tour du modèle n'est pas simulable sans réseau) ─────────────────

test('index.ts : détection sous interrupteur, outil seul, appel imposé au 1er tour, module posé dans le contexte du tour', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  const bloc = src.slice(src.indexOf('const documentMission ='), src.indexOf('let toolsDuTour'));
  assert.match(bloc, /!intentionMission\.mission && !consigneMission \? demandeDocumentDuTour\(\{/);
  assert.match(bloc, /outilsDisponibles: availableTools\.map\(\(tool\) => tool\.name\), lire: \(k\) => Deno\.env\.get\(k\)/);
  assert.match(bloc, /\[CLE_DOCUMENT_MISSION\] = documentMission \? documentMission\.modules : null/);
  assert.match(src, /: documentMission \|\| repriseMission \? availableTools\.filter\(\(tool\) => OUTILS_DOCUMENT_MISSION\.has\(tool\.name\)\)/);
  assert.match(src, /toolChoice: forcerDocument \? \{ type: 'tool', name: OUTIL_DOCUMENT_MISSION \}/);
  assert.match(src, /const forcerDocument = Boolean\(documentMission \|\| repriseMission\) && !documentForce && iter === 0/);
  assert.match(src, /: documentMission \? `\$\{system\}\\n\\n\$\{consigneDocumentMission\(documentMission\)\}`/);
});
