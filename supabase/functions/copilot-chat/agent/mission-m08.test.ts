// MISSION-EXECUTANTS-1 — exécutant de M08 « Plans d'architecte » (interrupteur COPILOT_MISSION_M08, éteint par défaut).
// Doubles : _shared/mission-file/__outils__/livrablesMoteurFictif.ts (résultat du moteur écrit d'après le contrat du
// Studio, grille d'ESSAI où M08 est ouvert pour le test). Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-m08.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type Bloc, type BlocListeDocuments } from '../../_shared/conversation/blocs.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../../_shared/billing/catalogue.ts';
import { ARTEFACTS, AUTRE, PREFIXE, RE_CONFORME, art, env, missionEssai, resultatMoteurFictif } from '../../_shared/mission-file/__outils__/livrablesMoteurFictif.ts';
import { executeursLivrablesMoteur, executeursReels, modulesImpossiblesServeur } from './mission-carte-reels.ts';

const SEL = ['M01', 'M03', 'M06', 'M07', 'M08'] as const;
const PRIX = jetonsDepuisEur(prixModuleHT(moduleMission('M08')!));
const texteDe = (blocs: readonly Bloc[]) => JSON.stringify(blocs);

test('éteint (défaut) : aucun exécutant M08 ; exécutants réels et modules impossibles identiques à avant', () => {
  assert.deepEqual(executeursLivrablesMoteur(() => undefined), {});
  assert.deepEqual(Object.keys(executeursLivrablesMoteur(env([], { COPILOT_MISSION_M08: 'Actif' }))).includes('M08'), false, 'seule la valeur exacte « actif » allume');
  const o = { appeler: () => Promise.resolve({ status: 'error' }), adresse: null };
  assert.equal('M08' in executeursReels({ ...o, lire: () => undefined }), false);
  assert.deepEqual(Object.keys(executeursReels({ ...o, lire: () => undefined })), Object.keys(executeursReels(o)));
  assert.equal('M08' in executeursReels({ ...o, lire: env() }), true);
  // Grille active : M08 « bientôt » → rien n'est ajouté aux modules impossibles, interrupteurs allumés ou non.
  const s = { urbanisme: true, risques: true, dvf: true };
  assert.deepEqual(modulesImpossiblesServeur(s, env()), modulesImpossiblesServeur(s, () => undefined));
  assert.deepEqual(modulesImpossiblesServeur(s, () => undefined), []);
});

test('éteint, M08 vendu quand même (grille d’essai) : « exécutant non branché », M08 remboursé, rien de montré', async () => {
  const x = await missionEssai({ selection: [...SEL], lire: env(), executeurs: executeursLivrablesMoteur(env(['COPILOT_MISSION_M08'])) });
  const e = x.port.etat('M08')!;
  assert.equal(e.statut, 'rembourse');
  assert.equal(e.jetonsDebites, 0);
  assert.equal(e.jetonsRembourses, PRIX);
  assert.equal(e.resultatVisibleLe, null);
  assert.deepEqual(x.blocsDe('M08'), []);
});

test('allumé : M08 livre les planches PDF et DXF du travail du moteur de M07, débité une fois de son forfait', async () => {
  const x = await missionEssai({ selection: [...SEL], lire: env(), executeurs: executeursLivrablesMoteur(env()) });
  assert.deepEqual(x.devis.erreurs, []);
  assert.equal(x.rapport.statut, 'terminee');
  const e = x.port.etat('M08')!;
  assert.equal(e.statut, 'livre');
  assert.equal(e.jetonsDebites, PRIX);
  assert.equal(x.port.operations.filter((o) => o.op === 'debiter' && o.code === 'M08').length, 1);
  const blocs = x.blocsDe('M08');
  const v = validerMessageBlocs({ version: 1, blocs });
  assert.equal(v.ok, true, JSON.stringify(v));
  const docs = (blocs.find((b) => b.type === 'liste_documents') as BlocListeDocuments).documents;
  assert.deepEqual(docs.map((d) => d.format), ['PDF', 'DXF', 'DXF']);
  for (const d of docs) { assert.equal(d.media?.seau, 'bim-livrables'); assert.ok(d.media!.chemin.startsWith(PREFIXE)); assert.equal(d.statut, 'pret'); }
  assert.deepEqual(docs.map((d) => d.tailleOctets), [812_400, 96_000, 94_500], 'tailles déclarées par le moteur, jamais recalculées');
  const t = texteDe(blocs);
  assert.match(t, /3 planche\(s\) déclarée\(s\) par le moteur/);
  assert.match(t, /Cotations intérieures non tracées/, 'avertissement du moteur dit tel quel');
  assert.match(t, /à valider par un professionnel/);
  assert.match(t, /Aperçu à l’écran non produit/);
  assert.doesNotMatch(t, RE_CONFORME);
  assert.doesNotMatch(t, /\.ifc|\.xlsx/, 'M08 ne livre ni IFC ni DPGF');
  // Données transmises en aval et artefacts vérifiés (un par fichier).
  const d = x.rapport.donneesLivrees!.M08 as { plans: { fichiers: unknown[] } };
  assert.equal(d.plans.fichiers.length, 3);
});

test('aperçu SVG : bloc « aperçu du plan » ajouté seulement si le moteur a déposé un SVG', async () => {
  const resultat = resultatMoteurFictif({ artefacts: [...ARTEFACTS, art('plans', 'svg', 'planche-1.svg', 30_000, 'f')] });
  const x = await missionEssai({ selection: [...SEL], lire: env(), resultat, executeurs: executeursLivrablesMoteur(env()) });
  const blocs = x.blocsDe('M08');
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  assert.equal(blocs.filter((b) => b.type === 'apercu_plan').length, 1);
  assert.doesNotMatch(texteDe(blocs), /Aperçu à l’écran non produit/);
});

test('non-livraison → REMBOURSÉ, rien de montré : aucune planche, fichiers d’un autre compte, autre seau, M07 sans livrables', async () => {
  const sansPlans = ARTEFACTS.filter((a) => a.livrable !== 'plans');
  const cas: [string, Record<string, unknown> | undefined, RegExp][] = [
    ['aucune planche', resultatMoteurFictif({ artefacts: sansPlans }), /aucune planche/],
    ['chemins d’un autre compte', resultatMoteurFictif({ artefacts: [...sansPlans, art('plans', 'pdf', 'x.pdf', 10, 'c', { chemin: `${AUTRE}/p/moteur/r1/x.pdf` })] }), /aucune planche/],
    ['autre seau', resultatMoteurFictif({ artefacts: [...sansPlans, art('plans', 'pdf', 'x.pdf', 10, 'c', { seau: 'studio-rendus' })] }), /aucune planche/],
    ['chemin remontant', resultatMoteurFictif({ artefacts: [...sansPlans, art('plans', 'pdf', 'x.pdf', 10, 'c', { chemin: `${PREFIXE}/../x.pdf` })] }), /aucune planche/],
    ['fichier vide', resultatMoteurFictif({ artefacts: [...sansPlans, art('plans', 'pdf', 'x.pdf', 0, 'c')] }), /aucune planche/],
    ['SVG seul (aperçu sans fichier livrable)', resultatMoteurFictif({ artefacts: [...sansPlans, art('plans', 'svg', 'p.svg', 10, 'c')] }), /aucune planche/],
  ];
  for (const [nom, resultat, raison] of cas) {
    const x = await missionEssai({ selection: [...SEL], lire: env(), resultat, executeurs: executeursLivrablesMoteur(env()) });
    const e = x.port.etat('M08')!;
    assert.equal(e.statut, 'rembourse', nom);
    assert.equal(e.jetonsDebites, 0, nom);
    assert.equal(e.jetonsRembourses, PRIX, nom);
    assert.match(e.raison ?? '', raison, nom);
    assert.deepEqual(x.blocsDe('M08'), [], nom);
    assert.equal(x.port.etat('M07')!.statut, 'livre', `${nom} : M07 reste livré et dû`);
  }
  // M07 livré par un exécutant qui ne transmet aucun livrable (ancien résultat, interrupteurs éteints à sa finalisation).
  const x = await missionEssai({ selection: [...SEL], lire: env(), executeurs: executeursLivrablesMoteur(env()), m07: () => Promise.resolve({ blocs: [], artefacts: ['moteur:x'], donnees: { dossier_projet: {} } }) });
  assert.equal(x.port.etat('M08')!.statut, 'rembourse');
  assert.match(x.port.etat('M08')!.raison ?? '', /n’a transmis aucun livrable/);
});

test('M07 en panne : M08 retiré et remboursé sans avoir démarré', async () => {
  const x = await missionEssai({ selection: [...SEL], lire: env(), executeurs: executeursLivrablesMoteur(env()), m07: () => Promise.reject(new Error('moteur éteint')) });
  assert.equal(x.port.etat('M07')!.statut, 'rembourse');
  assert.equal(x.port.etat('M08')!.statut, 'retire');
  assert.equal(x.port.etat('M08')!.jetonsRembourses, PRIX);
  assert.equal(x.rapport.bilan!.totalDebite, x.devis.total_jetons - x.port.etat('M07')!.prixJetons - PRIX);
});
