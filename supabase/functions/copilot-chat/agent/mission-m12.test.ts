// MISSION-EXECUTANTS-1 — exécutants de M12a « Chiffrage par corps d'état » et M12b « DPGF » (interrupteur
// COPILOT_MISSION_M12, éteint par défaut). Doubles : _shared/mission-file/__outils__/livrablesMoteurFictif.ts — le total
// et les aléas sont la sortie réelle figée d'Ascain ; le détail par lot est un DOUBLE de test (3 lots fictifs).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-m12.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type Bloc, type BlocListeDocuments } from '../../_shared/conversation/blocs.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { ARTEFACTS, LOTS_FICTIFS, PREFIXE, RE_CONFORME, TRAVAIL, U, env, missionEssai, resultatMoteurFictif } from '../../_shared/mission-file/__outils__/livrablesMoteurFictif.ts';
import { livrablesMoteurDepuisResultat } from '../../_shared/mission-file/livrablesMoteur.ts';
import { executeursLivrablesMoteur } from './mission-carte-reels.ts';

const SEL_A: CodeModule[] = ['M01', 'M03', 'M06', 'M07', 'M12a'];
const SEL_B: CodeModule[] = ['M01', 'M03', 'M06', 'M07', 'M09', 'M12b'];
const prix = (c: CodeModule) => jetonsDepuisEur(prixModuleHT(moduleMission(c)!));
const texteDe = (blocs: readonly Bloc[]) => JSON.stringify(blocs);
const essai = (selection: CodeModule[], resultat?: Record<string, unknown>, lire = env()) => missionEssai({ selection, lire: env(), ...(resultat ? { resultat } : {}), executeurs: executeursLivrablesMoteur(lire) });

test('éteint (défaut) : aucun exécutant M12a / M12b ; vendus quand même (grille d’essai) → non branchés, remboursés', async () => {
  const ex = executeursLivrablesMoteur(env(['COPILOT_MISSION_M12']));
  assert.equal('M12a' in ex || 'M12b' in ex, false);
  for (const [sel, code] of [[SEL_A, 'M12a'], [SEL_B, 'M12b']] as const) {
    const x = await essai([...sel], undefined, env(['COPILOT_MISSION_M12']));
    assert.equal(x.port.etat(code)!.statut, 'rembourse', code);
    assert.equal(x.port.etat(code)!.jetonsRembourses, prix(code), code);
    assert.deepEqual(x.blocsDe(code), [], code);
  }
});

test('M12a allumé : montants par lot du chiffrage du moteur, total hors aléas, aléas à part, aucun fichier', async () => {
  const x = await essai(SEL_A);
  assert.deepEqual(x.devis.erreurs, []);
  const e = x.port.etat('M12a')!;
  assert.equal(e.statut, 'livre');
  assert.equal(e.jetonsDebites, prix('M12a'));
  const blocs = x.blocsDe('M12a');
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  assert.equal(blocs.some((b) => b.type === 'liste_documents'), false, 'M12a ne livre pas le classeur (M12b)');
  const t = texteDe(blocs);
  assert.match(t, /\| 02 \| Gros œuvre \| 1 000 000 € HT \| 48,8 % \|/);
  assert.match(t, /Total travaux \(hors aléas\)\*\* \| \*\*2 048 570 € HT/);
  assert.match(t, /Aléas \(comptés à part\) \| 102 429 € HT/);
  assert.match(t, /Fondations spéciales \(étude de sol absente\)/, 'postes non chiffrés dits');
  assert.match(t, /précision annoncée par le moteur : ±10 %/);
  assert.match(t, /ni un devis d’entreprise/);
  assert.match(t, /à valider par un professionnel/);
  assert.doesNotMatch(t, RE_CONFORME);
  assert.doesNotMatch(t, /\.xlsx|\.ifc|\.pdf/);
  // Somme des lots affichés = total affiché (au centime).
  const d = x.rapport.donneesLivrees!.M12a as { chiffrage: { total_ht: number; corps_etat: { montant_ht: number }[] } };
  assert.equal(d.chiffrage.corps_etat.reduce((s, l) => s + l.montant_ht, 0), d.chiffrage.total_ht);
  assert.equal(d.chiffrage.total_ht, 2_048_570);
});

test('M12b allumé : récapitulatif par lot + classeur XLSX de la DPGF, débité une fois ; M09 livré avant lui', async () => {
  const x = await essai(SEL_B);
  assert.deepEqual(x.devis.erreurs, []);
  assert.equal(x.port.etat('M09')!.statut, 'livre');
  const e = x.port.etat('M12b')!;
  assert.equal(e.statut, 'livre');
  assert.equal(e.jetonsDebites, prix('M12b'));
  assert.equal(x.port.operations.filter((o) => o.op === 'debiter' && o.code === 'M12b').length, 1);
  const blocs = x.blocsDe('M12b');
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  const docs = (blocs.find((b) => b.type === 'liste_documents') as BlocListeDocuments).documents;
  assert.deepEqual(docs.map((d) => [d.format, d.media?.chemin, d.tailleOctets]), [['XLSX', `${PREFIXE}/dpgf.xlsx`, 48_210]]);
  const t = texteDe(blocs);
  assert.match(t, /Total travaux \(hors aléas\)\*\* \| \*\*2 048 570 € HT/);
  assert.match(t, /dpgf\.xlsx \(48 ko\)/);
  assert.doesNotMatch(t, RE_CONFORME);
});

test('non-livraison → REMBOURSÉ, rien de montré : détail par lot absent, Σ lots ≠ total, chiffrage absent, classeur absent (M12b)', async () => {
  const cas: [string, CodeModule[], CodeModule, Record<string, unknown>, RegExp][] = [
    ['détail par lot non transmis (cas de la sortie réelle figée)', SEL_A, 'M12a', resultatMoteurFictif({ parLot: null }), /détail par lot non transmis/],
    ['Σ lots ≠ total', SEL_A, 'M12a', resultatMoteurFictif({ parLot: [{ ...LOTS_FICTIFS[0], montantHT: 999_000 }, ...LOTS_FICTIFS.slice(1)] }), /Totaux incohérents/],
    ['Σ lots ≠ total (M12b)', SEL_B, 'M12b', resultatMoteurFictif({ parLot: [LOTS_FICTIFS[0]] }), /Totaux incohérents/],
    ['classeur absent', SEL_B, 'M12b', resultatMoteurFictif({ artefacts: ARTEFACTS.filter((a) => a.nature !== 'xlsx') }), /aucun classeur de DPGF/],
  ];
  for (const [nom, sel, code, resultat, raison] of cas) {
    const x = await essai([...sel], resultat);
    const e = x.port.etat(code)!;
    assert.equal(e.statut, 'rembourse', nom);
    assert.equal(e.jetonsDebites, 0, nom);
    assert.equal(e.jetonsRembourses, prix(code), nom);
    assert.equal(e.resultatVisibleLe, null, nom);
    assert.match(e.raison ?? '', raison, nom);
    assert.deepEqual(x.blocsDe(code), [], nom);
  }
  // M07 livré sans chiffrage dans ses livrables (fichiers seuls) : M12a remboursé. (Un travail du moteur SANS chiffrage
  // fait échouer M07 lui-même — « résultat du moteur illisible » — et M12a est alors retiré sans démarrer.)
  const l = livrablesMoteurDepuisResultat(resultatMoteurFictif(), { travailId: TRAVAIL, userId: U });
  const x = await missionEssai({ selection: [...SEL_A], lire: env(), executeurs: executeursLivrablesMoteur(env()), m07: () => Promise.resolve({ blocs: [], artefacts: ['moteur:x'], donnees: { livrables_moteur: { travail_id: l.travail_id, version_id: l.version_id, plans: l.plans } } }) });
  assert.equal(x.port.etat('M12a')!.statut, 'rembourse');
  assert.match(x.port.etat('M12a')!.raison ?? '', /aucun chiffrage/);
  const sansChiffrage = resultatMoteurFictif();
  delete (sansChiffrage.donnees as Record<string, unknown>).chiffrage;
  const y = await essai([...SEL_A], sansChiffrage);
  assert.equal(y.port.etat('M07')!.statut, 'rembourse');
  assert.equal(y.port.etat('M12a')!.statut, 'retire');
  assert.equal(y.rapport.bilan!.totalDebite, y.devis.total_jetons - prix('M07') - prix('M12a'));
});

test('M09 non livré (IFC refusé) : M12b, qui en dépend, est retiré et remboursé sans avoir démarré', async () => {
  const x = await essai(SEL_B, resultatMoteurFictif({ ifc: { valide: false } }));
  assert.equal(x.port.etat('M09')!.statut, 'rembourse');
  assert.equal(x.port.etat('M12b')!.statut, 'retire');
  assert.equal(x.port.etat('M12b')!.jetonsRembourses, prix('M12b'));
});
