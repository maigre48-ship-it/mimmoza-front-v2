// MISSION-EXECUTANTS-1 — exécutant de M09 « Maquette BIM (IFC) » (interrupteur COPILOT_MISSION_M09, éteint par défaut).
// Doubles : _shared/mission-file/__outils__/livrablesMoteurFictif.ts. Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-m09.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type Bloc, type BlocApercuBim, type BlocListeDocuments } from '../../_shared/conversation/blocs.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../../_shared/billing/catalogue.ts';
import { ARTEFACTS, PREFIXE, RE_CONFORME, VERSION, art, env, missionEssai, resultatMoteurFictif } from '../../_shared/mission-file/__outils__/livrablesMoteurFictif.ts';
import { executeursLivrablesMoteur } from './mission-carte-reels.ts';

const SEL = ['M01', 'M03', 'M06', 'M07', 'M09'] as const;
const PRIX = jetonsDepuisEur(prixModuleHT(moduleMission('M09')!));
const texteDe = (blocs: readonly Bloc[]) => JSON.stringify(blocs);
const essai = (resultat?: Record<string, unknown>, lire = env()) => missionEssai({ selection: [...SEL], lire: env(), ...(resultat ? { resultat } : {}), executeurs: executeursLivrablesMoteur(lire) });

test('éteint (défaut) : aucun exécutant M09 ; vendu quand même (grille d’essai) → non branché, remboursé', async () => {
  assert.equal('M09' in executeursLivrablesMoteur(env(['COPILOT_MISSION_M09'])), false);
  assert.equal('M08' in executeursLivrablesMoteur(env(['COPILOT_MISSION_M09'])), true, 'les interrupteurs sont indépendants');
  const x = await essai(undefined, env(['COPILOT_MISSION_M09']));
  assert.equal(x.port.etat('M09')!.statut, 'rembourse');
  assert.equal(x.port.etat('M09')!.jetonsRembourses, PRIX);
  assert.deepEqual(x.blocsDe('M09'), []);
});

test('allumé : M09 livre le fichier IFC du travail du moteur de M07, débité une fois de son forfait', async () => {
  const x = await essai();
  const e = x.port.etat('M09')!;
  assert.equal(e.statut, 'livre');
  assert.equal(e.jetonsDebites, PRIX);
  assert.equal(x.port.operations.filter((o) => o.op === 'debiter' && o.code === 'M09').length, 1);
  const blocs = x.blocsDe('M09');
  const v = validerMessageBlocs({ version: 1, blocs });
  assert.equal(v.ok, true, JSON.stringify(v));
  const docs = (blocs.find((b) => b.type === 'liste_documents') as BlocListeDocuments).documents;
  assert.equal(docs.length, 1);
  assert.equal(docs[0].format, 'IFC');
  assert.deepEqual(docs[0].media, { seau: 'bim-livrables', chemin: `${PREFIXE}/maquette.ifc` });
  assert.equal(docs[0].tailleOctets, 1_254_300);
  assert.equal(docs[0].versionSource, VERSION);
  const bim = blocs.find((b) => b.type === 'apercu_bim') as BlocApercuBim;
  assert.equal(bim.ifc.chemin, `${PREFIXE}/maquette.ifc`);
  const t = texteDe(blocs);
  assert.match(t, /Entités IFC : 18 432/);
  assert.match(t, /Contrôles de structure du fichier passés côté service moteur/);
  assert.match(t, /ne remplacent pas la relecture d’un BIM manager/);
  assert.match(t, /à valider par un professionnel/);
  assert.doesNotMatch(t, RE_CONFORME);
  assert.doesNotMatch(t, /\.pdf|\.dxf|\.xlsx/, 'M09 ne livre ni plans ni DPGF');
});

test('validité non transmise par le moteur : livré, mais dit « non vérifié » (jamais présenté comme contrôlé)', async () => {
  const x = await essai(resultatMoteurFictif({ ifc: { valide: null, entites: null } }));
  assert.equal(x.port.etat('M09')!.statut, 'livre');
  const t = texteDe(x.blocsDe('M09'));
  assert.match(t, /résultat non transmis par le service moteur \(fichier non vérifié\)/);
  assert.match(t, /Nombre d’entités : non transmis/);
  assert.doesNotMatch(t, /passés côté service moteur/);
});

test('non-livraison → REMBOURSÉ, rien de montré : aucun IFC ; IFC que le moteur déclare lui-même non valide', async () => {
  const cas: [string, Record<string, unknown>, RegExp][] = [
    ['aucun IFC', resultatMoteurFictif({ artefacts: ARTEFACTS.filter((a) => a.livrable !== 'ifc') }), /aucun fichier IFC/],
    ['mauvaise extension', resultatMoteurFictif({ artefacts: [...ARTEFACTS.filter((a) => a.livrable !== 'ifc'), art('ifc', 'ifc', 'maquette.txt', 10, 'b')] }), /aucun fichier IFC/],
    ['IFC non valide', resultatMoteurFictif({ ifc: { valide: false, controlesEnEchec: ['IfcBuildingStorey sans élévation'] } }), /n’a pas passé les contrôles du service moteur \(IfcBuildingStorey sans élévation\)/],
  ];
  for (const [nom, resultat, raison] of cas) {
    const x = await essai(resultat);
    const e = x.port.etat('M09')!;
    assert.equal(e.statut, 'rembourse', nom);
    assert.equal(e.jetonsDebites, 0, nom);
    assert.equal(e.jetonsRembourses, PRIX, nom);
    assert.equal(e.resultatVisibleLe, null, nom);
    assert.match(e.raison ?? '', raison, nom);
    assert.deepEqual(x.blocsDe('M09'), [], nom);
  }
});
