// supabase/functions/copilot-chat/agent/ordre-m12-m13-1.test.ts
// ORDRE-M12-M13-1 — constat de production (mission 9274d7fc, 18/12/2026, Ascain, 2 parcelles, 12 logements, 875 m² de SDP,
// prix d'acquisition SAISI 100 000 € HT, marge cible 10 %) : M13 « Bilan promoteur » (ordre 6) exécuté AVANT M12a
// « Chiffrage par corps d'état » (ordre 10) → bilan au barème (2 169,96 €/m² SDP) au lieu du chiffrage acheté.
// Interrupteur COPILOT_MISSION_M13_DEPUIS_M12A (éteint par défaut) : M12a coché = dépendance d'ORDRE de M13, M13 prend son
// total, M13b et M17 suivent ; M12a en panne → barème, dit. Doubles : M01 / M03 / M04 / M05 / M07 / M08 / M09 / M12b / M18
// (fictifs) ; M06 = programme souhaité de production ; M12a = chiffrage SYNTHÉTIQUE (12 lots, cohérent) ; M13 / M13b / M17 réels.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/ordre-m12-m13-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grilleActive, type CodeModule, type GrilleMission } from '../../_shared/billing/catalogue.ts';
import type { Bloc, BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, SaisieRequise, executerMission, type Executeur, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { INTERRUPTEUR_M13_DEPUIS_M12A, m13DepuisM12aActif } from '../../_shared/mission-carte/sans-amont.ts';
import { executeursReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CLE_PREALABLE_PRIX_FONCIER } from './carte-prix-foncier.ts';
import { CLE_PREALABLE_MARGE_CIBLE } from './carte-programme.ts';
import { CLE_COUT_BAREME } from './mission-coherence-1.ts';

const T0 = Date.parse('2026-12-18T14:58:52Z');
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M12a', 'M12b', 'M13', 'M13b', 'M17', 'M18'];
/** Grille de TEST : grille active, modules de la mission de production ouverts (prix et dépendances inchangés). */
const grille = (): GrilleMission => { const g = grilleActive(); return { ...g, version: 'essai-ordre-m12-m13-1', modules: g.modules.map((m) => (SEL.includes(m.code) ? { ...m, statutOffre: 'disponible' as const } : m)) }; };
const X: Bloc = { type: 'texte', markdown: 'double de test' } as Bloc;
const fictif = (code: CodeModule, donnees: Record<string, unknown> = {}): Executeur => () => Promise.resolve({ blocs: [{ ...X, markdown: `Double de test — ${code}` } as Bloc], artefacts: [`double:${code}`], donnees } satisfies ResultatModule);
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });
const M01 = { idu: '64065000AI0002', lat: 43.3484, lng: -1.6215, code_insee: '64065', contenance_m2: 66, commune: 'Ascain' };
const M06 = { sdp_m2: 875.29, shab_m2: 744, logements: 12, variante_retenue: 'PS', programme_variante: { appliquee: true, code: 'PS', origine: 'souhaite', plafond: {} } };
const PREALABLE_M13 = {
  prix: { prixEurM2: 4804, base: 'TTC', provenance: 'ecln', source: 'moyenne départementale ECLN', ventes: null, perimetre: 'Pyrénées-Atlantiques', libelle: 'moyenne départementale ECLN' },
  [CLE_PREALABLE_MARGE_CIBLE]: { valeur_pct: 10 },
  [CLE_COUT_BAREME]: { valeur: 2169.96, typologie: 'collectif_r2', source: 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1' },
  [CLE_PREALABLE_PRIX_FONCIER]: { valeur_eur: 100_000 },
};
/** M12a SYNTHÉTIQUE (forme de mission-plans-maquette.ts, travail « maquette: ») : 12 lots, Σ = total, VRD (01) et extérieurs (18) inclus. */
const LOTS = [
  ['01', 'VRD / réseaux', 95_000], ['02', 'Gros œuvre', 680_000], ['03', 'Charpente, couverture', 175_000], ['05', 'Menuiseries extérieures', 170_000],
  ['06', 'Cloisons, doublages', 150_000], ['08', 'Menuiseries intérieures', 90_000], ['10', 'Revêtements de sols', 110_000], ['11', 'Peinture', 70_000],
  ['13', 'Plomberie', 140_000], ['14', 'Chauffage, ventilation', 150_000], ['15', 'Électricité', 120_000], ['18', 'Aménagements extérieurs', 50_000],
] as const;
const TOTAL_M12A = LOTS.reduce((s, l) => s + l[2], 0); // 2 000 000 € HT hors aléas (2 285 €/m² SDP ; 2 119 €/m² hors VRD et extérieurs)
const chiffrageM12a = () => ({
  travail_id: 'maquette:essai-ordre', niveau: 'esquisse', total_ht: TOTAL_M12A, aleas_ht: 60_000, precision: '±20 %', non_chiffres: [],
  corps_etat: LOTS.map(([lot, libelle, montant_ht]) => ({ lot, libelle, montant_ht })), source: 'bareme_maquette',
});
const m12aSynthetique: Executeur = () => Promise.resolve({ blocs: [{ ...X, markdown: `Chiffrage par corps d’état (double) : ${TOTAL_M12A} € HT` } as Bloc], artefacts: ['maquette:essai-ordre#chiffrage.parLot'], donnees: { chiffrage: chiffrageM12a() } });
const m12aEnPanne: Executeur = () => Promise.reject(new PanneModule('réponse du service des plans inutilisable (double de test)'));

const executeurs = (allume: boolean, m12a: Executeur | null): Executeurs => {
  const reels = executeursReels({
    appeler: aucunOutil, adresse: null, lire: () => undefined, carteProgramme: true, coherence: true, urbaMixite: false, m13Chiffrage: false,
    chiffrageControle: false, m06m13Robustes: false, m17SousReserve: false, m13bTresorerie: true, m13DepuisM12a: allume,
  });
  return {
    M01: fictif('M01', M01), M03: fictif('M03'), M04: fictif('M04'), M05: fictif('M05'), M06: fictif('M06', M06), M07: fictif('M07'),
    M08: fictif('M08'), M09: fictif('M09'), M12b: fictif('M12b'), M18: fictif('M18'),
    ...(m12a ? { M12a: m12a } : {}), M13: reels.M13!, M13b: reels.M13b!, M17: reels.M17!,
  };
};
const mission = async (o: { allume: boolean; m12a?: Executeur | null; selection?: CodeModule[]; prealables?: Record<string, unknown> }) => {
  const selection = o.selection ?? SEL;
  const devis = devisDeSelection(selection, { maintenant: T0, grille: grille(), ...(o.allume ? { ordreSubstituables: true } : {}) });
  const validation: ValidationMission = { missionId: 'mc-essai-ordre', selection, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue };
  const port = new PortFacturationMemoire(100_000, () => T0);
  const rapport = await executerMission({
    devis, validation, executeurs: executeurs(o.allume, o.m12a === undefined ? m12aSynthetique : o.m12a), port, maintenant: T0, ordreSubstituables: o.allume,
    prealables: { M13: () => Promise.resolve(PREALABLE_M13), ...(o.prealables as never ?? {}) }, arretDependants: false, sansAmont: null,
  });
  const blocsDe = (c: CodeModule) => rapport.emissions.filter((x) => x.code === c).flatMap((x) => x.blocs);
  const bilan = () => blocsDe('M13').find((b): b is BlocSyntheseFinanciere => b.type === 'synthese_financiere')!;
  return { devis, port, rapport, blocsDe, bilan, d13: rapport.donneesLivrees?.M13 as any };
};
const ordreDe = (d: { lignes: readonly { code: string }[] }) => d.lignes.map((l) => l.code);
const travaux = (b: BlocSyntheseFinanciere) => b.repartitionCouts.filter((p) => /^(Travaux|Lot |VRD|Aménagements|Aléas)/.test(p.libelle));

test('interrupteur : seule la valeur exacte « actif » allume', () => {
  assert.equal(INTERRUPTEUR_M13_DEPUIS_M12A, 'COPILOT_MISSION_M13_DEPUIS_M12A');
  assert.equal(m13DepuisM12aActif(() => undefined), false);
  assert.equal(m13DepuisM12aActif(() => 'true'), false);
  assert.equal(m13DepuisM12aActif((k) => (k === INTERRUPTEUR_M13_DEPUIS_M12A ? 'actif' : undefined)), true);
  assert.equal(m13DepuisM12aActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_M13_DEPUIS_M12A' : undefined)), true, 'lu aussi dans la liste groupée');
});

test('devis : éteint = ordre de production (M13 avant M12a) ; allumé = M12a avant M13, M13b et M17 après, rien d’autre ne change', () => {
  const off = devisDeSelection(SEL, { maintenant: T0, grille: grille() });
  const on = devisDeSelection(SEL, { maintenant: T0, grille: grille(), ordreSubstituables: true });
  // Ordre observé en production le 18/12 (agent_mission_modules de 9274d7fc).
  // (grille du code : M12b dépend de M09, il vient donc en dernier ; la grille publiée de production le fait dépendre de M07.)
  assert.deepEqual(ordreDe(off), ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13', 'M18', 'M08', 'M09', 'M12a', 'M13b', 'M17', 'M12b']);
  assert.deepEqual(ordreDe(on), ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M18', 'M08', 'M09', 'M12a', 'M12b', 'M13', 'M13b', 'M17']);
  const niv = (d: typeof on, c: string) => d.lignes.find((l) => l.code === c)!.niveau;
  assert.deepEqual([niv(off, 'M12a'), niv(off, 'M13'), niv(off, 'M13b'), niv(off, 'M17')], [4, 3, 4, 4]);
  assert.deepEqual([niv(on, 'M12a'), niv(on, 'M13'), niv(on, 'M13b'), niv(on, 'M17')], [4, 5, 6, 6]);
  assert.equal(niv(on, 'M12b'), niv(off, 'M12b'), 'M12b ne sert pas à M13 : niveau inchangé');
  // Même prix, mêmes packs, mêmes dépendances de remboursement : seul l'ordre change (et celui des mentions, qui le suit).
  const sansOrdre = (d: typeof on) => ({ ...d, mentions: [...d.mentions].sort(), lignes: [...d.lignes].sort((a, b) => a.code.localeCompare(b.code)).map(({ ordre: _o, niveau: _n, ...l }) => l) });
  assert.deepEqual(sansOrdre(on), sansOrdre(off));
  assert.deepEqual(on.lignes.find((l) => l.code === 'M13')!.depend_de, ['M06'], 'M12a n’entre pas dans depend_de : pas de cascade de remboursement');
});

test('devis sans M12a : identique interrupteur allumé ou éteint', () => {
  const sel = SEL.filter((c) => c !== 'M12a');
  assert.deepEqual(devisDeSelection(sel, { maintenant: T0, grille: grille(), ordreSubstituables: true }), devisDeSelection(sel, { maintenant: T0, grille: grille() }));
});

test('AVANT / APRÈS — cas Ascain de production : M13 prend le total de M12a ; M13b et M17 suivent', async () => {
  const avant = await mission({ allume: false });
  const apres = await mission({ allume: true });
  for (const x of [avant, apres]) for (const c of SEL) assert.equal(x.port.etat(c)!.statut, 'livre', `${c} livré`);
  // AVANT = production (M13B-FONCIER-1) : barème 2 169,96 €/m² SDP.
  const a = avant.bilan(), b = apres.bilan();
  assert.deepEqual([a.ca.valeur, a.prixRevient.valeur, a.marge.valeur], [2_978_480, 2_792_871, 185_609]);
  assert.equal('cout_travaux' in avant.d13, false);
  assert.match(JSON.stringify(a.avertissements), /2170 €\/m² SDP HT — barème Mimmoza/);
  // APRÈS : base travaux = Σ lots de M12a (2 000 000 €), VRD / extérieurs comptés une seule fois (lots 01 et 18), aléas de M12a.
  assert.equal(apres.d13.cout_travaux.source, 'chiffrage_corps_etat');
  assert.equal(apres.d13.cout_travaux.module, 'M12a');
  assert.equal(apres.d13.cout_travaux.base_travaux_eur, TOTAL_M12A);
  assert.equal(apres.d13.cout_travaux.ratio_eur_m2_sdp, 2169.96, 'écart mesuré contre le barème écarté');
  const lots = b.repartitionCouts.filter((p) => p.libelle.startsWith('Lot '));
  assert.equal(lots.length, LOTS.length);
  assert.equal(lots.reduce((s, p) => s + p.montant.valeur, 0), TOTAL_M12A);
  assert.equal(b.repartitionCouts.some((p) => /^VRD/.test(p.libelle) && p.montant.valeur > 0), false, 'VRD en % neutralisés (lot 01)');
  assert.equal(b.repartitionCouts.some((p) => /^Aménagements extérieurs/.test(p.libelle) && p.montant.valeur > 0), false, 'extérieurs en % neutralisés (lot 18)');
  assert.equal(b.ca.valeur, a.ca.valeur, 'même chiffre d’affaires');
  assert.ok(b.prixRevient.valeur < a.prixRevient.valeur);
  assert.match(JSON.stringify(b.avertissements), /chiffrage par corps d’état \(M12a\) 2 000 000 € HT hors aléas/);
  assert.doesNotMatch(JSON.stringify(b.avertissements), /barème Mimmoza \(get_couts_construction\)/, 'une seule source de coût');
  // M13b rejoue le bilan À L'EURO : ses entrées transmises portent le chiffrage.
  assert.deepEqual(apres.d13.entrees_tresorerie.entrees.travauxParLot.lots.map((l: any) => l.montantHT), LOTS.map((l) => l[2]));
  const t = apres.rapport.donneesLivrees!.M13b as any, t0 = avant.rapport.donneesLivrees!.M13b as any;
  assert.ok(t.tresorerie.besoin_max_tresorerie_eur !== t0.tresorerie.besoin_max_tresorerie_eur, 'trésorerie recalculée');
  // M17 reprend le bilan recalculé (bloc de M13).
  const m17 = JSON.stringify(apres.blocsDe('M17'));
  assert.ok(m17.includes(`marge ${b.marge.valeur.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')}`) || m17.includes(String(b.marge.valeur).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')), 'M17 cite la marge recalculée');
  // Trace lisible pour le journal (AVANT / APRÈS).
  const ligne = (n: string, x: BlocSyntheseFinanciere, tt: any) => `${n} : travaux ${travaux(x).reduce((s, p) => s + p.montant.valeur, 0)} € | coût ${x.prixRevient.valeur} € | marge ${x.marge.valeur} € (${x.tauxMarge.valeur} %) | besoin trésorerie ${tt.tresorerie.besoin_max_tresorerie_eur} €`;
  console.log(`[ORDRE-M12-M13-1] ${ligne('AVANT', a, t0)}\n[ORDRE-M12-M13-1] ${ligne('APRÈS', b, t)}\n[ORDRE-M12-M13-1] postes travaux APRÈS : ${JSON.stringify(travaux(b).map((p) => [p.libelle, p.montant.valeur]))}\n[ORDRE-M12-M13-1] postes travaux AVANT : ${JSON.stringify(travaux(a).map((p) => [p.libelle, p.montant.valeur]))}`);
});

test('M12a en panne : M13 retombe sur le barème (montants de production) et le dit ; M13b et M17 livrés', async () => {
  const x = await mission({ allume: true, m12a: m12aEnPanne });
  assert.equal(x.port.etat('M12a')!.statut, 'rembourse');
  for (const c of ['M13', 'M13b', 'M17'] as const) assert.equal(x.port.etat(c)!.statut, 'livre', `${c} livré malgré la panne de M12a`);
  const b = x.bilan();
  assert.deepEqual([b.ca.valeur, b.prixRevient.valeur, b.marge.valeur], [2_978_480, 2_792_871, 185_609]);
  assert.match(JSON.stringify(b.avertissements), /chiffrage par corps d’état \(M12a\) commandé dans cette mission est non livré \(réponse du service des plans inutilisable \(double de test\)\) — le bilan retombe sur le barème Mimmoza/);
  assert.equal(x.d13.cout_travaux_repli.module, 'M12a');
});

test('M12a livré mais inutilisable (Σ lots ≠ total) : barème, dit', async () => {
  const faux: Executeur = () => Promise.resolve({ blocs: [X], artefacts: ['x'], donnees: { chiffrage: { ...chiffrageM12a(), total_ht: TOTAL_M12A + 10_000 } } });
  const x = await mission({ allume: true, m12a: faux });
  assert.deepEqual([x.bilan().prixRevient.valeur, x.bilan().marge.valeur], [2_792_871, 185_609]);
  assert.match(JSON.stringify(x.bilan().avertissements), /livré mais inutilisable pour le bilan/);
});

test('sans M12a : M13, M13b et M17 identiques interrupteur allumé ou éteint (golden inchangé)', async () => {
  const sel = SEL.filter((c) => c !== 'M12a');
  const off = await mission({ allume: false, m12a: null, selection: sel });
  const on = await mission({ allume: true, m12a: null, selection: sel });
  for (const c of ['M13', 'M13b', 'M17'] as const) {
    assert.deepEqual(on.blocsDe(c), off.blocsDe(c), `${c} : mêmes blocs`);
    assert.deepEqual(on.rapport.donneesLivrees![c], off.rapport.donneesLivrees![c], `${c} : mêmes données`);
  }
  assert.deepEqual([off.bilan().prixRevient.valeur, off.bilan().marge.valeur], [2_792_871, 185_609]);
});

test('M12a en attente d’une réponse : M13 attend aussi (allumé) ; éteint, M13 part sans lui (avant)', async () => {
  const attendre = { M12a: () => Promise.reject(new SaisieRequise({ champ: 'essai_m12a', question: 'Question de test ?' } as never)) };
  const on = await mission({ allume: true, prealables: attendre });
  assert.equal(on.rapport.statut, 'en_attente_saisie');
  assert.ok(on.rapport.enAttente!.includes('M12a') && on.rapport.enAttente!.includes('M13'), 'M13 attend M12a');
  assert.ok(on.rapport.journal.includes('M13 : en attente (dépend de M12a)'));
  const off = await mission({ allume: false, prealables: attendre });
  assert.equal(off.port.etat('M13')!.statut, 'livre', 'éteint : M13 livré avant M12a, comme en production');
});
