// CHIFFRAGE-1 — le chiffrage par corps d'état (M12a / M12b) alimente le bilan promoteur M13 (interrupteur
// COPILOT_MISSION_M13_CHIFFRAGE, éteint par défaut). Doubles : _shared/mission-file/__outils__/livrablesMoteurFictif.ts
// (total et aléas = sortie réelle figée d'Ascain ; détail par lot = DOUBLE de test, 3 lots fictifs) ; M01 / M05 / M06
// sont des doubles (parcelle d'Ascain, SDP de la maquette figée 1 190 m², prix du neuf FICTIF 5 200 €/m²).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-m13-chiffrage.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type Bloc, type BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, Executeur, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { LOTS_FICTIFS, RE_CONFORME, env, m07ParLeVraiFinaliser, missionEssai, resultatMoteurFictif } from '../../_shared/mission-file/__outils__/livrablesMoteurFictif.ts';
import { executeursLivrablesMoteur, executeursReels } from './mission-carte-reels.ts';
import { executeurM12a, executeurM12b } from './mission-m12.ts';
import { INTERRUPTEUR_MISSION_M13_CHIFFRAGE, MENTION_ECONOMISTE, coutDepuisChiffrage, effetSurBilanM13, m13ChiffrageActif } from './mission-m13-chiffrage.ts';

const SDP = 1190;
const ALLUME = { [INTERRUPTEUR_MISSION_M13_CHIFFRAGE]: 'actif' };
const fictif = (code: CodeModule, donnees: Record<string, unknown> = {}): Executeur => () => Promise.resolve({ blocs: [{ type: 'texte', markdown: `Double de test — ${code}` }], artefacts: [`double:${code}`], donnees } satisfies ResultatModule);
const D01 = { idu: '64065000AP0350', code_insee: '64065', lat: null, lng: null };
const D05 = { prixNeufM2: 5200, refPrixNeuf: 'double de test', transactionsNeuf: 12 };
const D06 = { sdp_m2: SDP, shab_m2: 1011.5, logements: 16 };
const m13De = (allume: boolean) => executeursReels({ appeler: () => Promise.reject(new Error('aucun outil dans ce test')), adresse: null, m13Chiffrage: allume }).M13!;
const texteDe = (blocs: readonly Bloc[]) => JSON.stringify(blocs);
const SEL: CodeModule[] = ['M01', 'M03', 'M05', 'M06', 'M13', 'M07', 'M12a'];
const contexte = (livres: Map<CodeModule, ResultatModule>): ContexteExecution => ({ ligne: {} as never, livres, montrerPartiel: () => Promise.resolve() });
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
/**
 * M07 : résultat du VRAI `finaliser` (livrables du moteur compris), calculé sur les doubles vides du harnais — avec les
 * données réalistes de ce test, `finaliser` irait écrire le pont de projet en base (hors de portée d'un test sans base).
 * Son second bilan y est donc « refusé » (null) : c'est le cas où M12a doit faire le rapprochement lui-même.
 */
const m07Double = async (resultat: Record<string, unknown>): Promise<Executeur> => {
  const res = await m07ParLeVraiFinaliser(env(), resultat)(contexte(new Map<CodeModule, ResultatModule>([['M01', livre({ idu: D01.idu })], ['M03', livre({})], ['M06', livre({})]])));
  return () => Promise.resolve(res);
};
const essai = async (allume: boolean, selection: CodeModule[] = SEL, resultat: Record<string, unknown> = resultatMoteurFictif()) => {
  const lire = env([], allume ? ALLUME : {});
  return await missionEssai({
    selection, lire: env(), m07: await m07Double(resultat),
    executeurs: { ...executeursLivrablesMoteur(lire), M01: fictif('M01', D01), M05: fictif('M05', D05), M06: fictif('M06', D06), M13: m13De(allume) },
  });
};
const chiffrage = (o: { total?: number; lots?: readonly { lot: string; libelle: string; montantHT: number }[] } = {}) => ({
  travail_id: '11111111-2222-4333-8444-555555555555', niveau: 'dpgf', total_ht: o.total ?? 2_048_570, aleas_ht: 102_429, precision: '±10 %',
  corps_etat: (o.lots ?? LOTS_FICTIFS).map((l) => ({ lot: l.lot, libelle: l.libelle, montant_ht: l.montantHT })),
});
const base = (): Map<CodeModule, ResultatModule> => new Map<CodeModule, ResultatModule>([['M01', livre(D01)], ['M05', livre(D05)], ['M06', livre(D06)]]);

test('interrupteur : seule la valeur exacte « actif » allume ; éteint → les MÊMES exécutants M12a / M12b qu’avant', () => {
  assert.equal(m13ChiffrageActif(() => undefined), false);
  assert.equal(m13ChiffrageActif(() => 'true'), false);
  assert.equal(m13ChiffrageActif(() => 'actif'), true);
  const ex = executeursLivrablesMoteur(env());
  assert.equal(ex.M12a, executeurM12a);
  assert.equal(ex.M12b, executeurM12b);
  const on = executeursLivrablesMoteur(env([], ALLUME));
  assert.notEqual(on.M12a, executeurM12a);
});

test('éteint : M13 au ratio, M12a sans rapprochement ; allumé : le bilan de M13 livré AVANT le chiffrage est inchangé', async () => {
  const off = await essai(false), on = await essai(true);
  for (const x of [off, on]) { assert.deepEqual(x.devis.erreurs, []); assert.equal(x.port.etat('M13')!.statut, 'livre'); assert.equal(x.port.etat('M12a')!.statut, 'livre'); }
  assert.deepEqual(on.blocsDe('M13'), off.blocsDe('M13'), 'M13 livré avant M12a : mêmes blocs');
  assert.deepEqual(on.rapport.donneesLivrees!.M13, off.rapport.donneesLivrees!.M13);
  assert.equal('cout_travaux' in (off.rapport.donneesLivrees!.M13 as object), false);
  assert.doesNotMatch(texteDe(off.blocsDe('M12a')), /Effet sur le bilan|à la place du ratio/);
  assert.equal(off.blocsDe('M12a').some((b) => b.type === 'synthese_financiere'), false);
  assert.equal(on.port.etat('M12a')!.jetonsDebites, off.port.etat('M12a')!.jetonsDebites, 'aucun débit supplémentaire');
  assert.equal(on.port.etat('M13')!.jetonsDebites, off.port.etat('M13')!.jetonsDebites);
});

test('(b) M12a livré après M13 : bilan recalculé avec le chiffrage à la place du ratio, source dite, écart affiché', async () => {
  const x = await essai(true);
  const blocs = x.blocsDe('M12a');
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  const s = blocs.find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
  assert.equal(s.titre, 'Bilan promoteur avec le chiffrage par corps d’état (à la place du ratio)');
  const t = texteDe(blocs);
  // 1 190 m² × 1 850 €/m² (défaut du moteur) = 2 201 500 € au ratio ; chiffrage 2 048 570 € : écart −152 930 €.
  assert.match(t, /2 201 500 € au ratio \(bilan de M13\) → 2 048 570 € au chiffrage par corps d’état, soit −152 930 € \(−6,9 %\)/);
  assert.match(t, /Source du coût des travaux : chiffrage par corps d’état de la mission \(M12a : totaux par lot de la DPGF du service moteur/);
  assert.match(t, /1 ouvrage\(s\) non chiffré\(s\) : total partiel/);
  assert.match(t, /Le bilan de M13 n’est pas remplacé/);
  assert.match(t, /aucun débit supplémentaire/);
  assert.ok(t.includes(MENTION_ECONOMISTE));
  assert.doesNotMatch(t, RE_CONFORME);
  assert.equal(s.repartitionCouts.some((p) => /Travaux \(ratio\)/.test(p.libelle)), false, 'une seule source de coût');
  assert.equal(s.repartitionCouts.filter((p) => /^Lot \d\d — /.test(p.libelle)).length, LOTS_FICTIFS.length);
  const d = (x.rapport.donneesLivrees!.M12a as { bilan_chiffrage: Record<string, number> }).bilan_chiffrage;
  const m13 = x.rapport.donneesLivrees!.M13 as { charge_fonciere_admissible_eur: number };
  assert.equal(d.charge_fonciere_ratio_eur, m13.charge_fonciere_admissible_eur, 'le recalcul retrouve le bilan livré par M13');
  assert.equal(d.base_travaux_ratio_eur, SDP * 1850);
  assert.equal(d.base_travaux_chiffrage_eur, 2_048_570);
  assert.equal(d.ecart_base_travaux_eur, 2_048_570 - SDP * 1850);
  assert.ok(d.charge_fonciere_chiffrage_eur > d.charge_fonciere_ratio_eur, 'travaux moins chers → charge foncière admissible plus haute');
  // Le chiffrage lui-même (tableau par lot) est toujours livré, avant le rapprochement.
  assert.match(t, /\| 02 \| Gros œuvre \| 1 000 000 € HT \| 48,8 % \|/);
});

test('(b) M12b après M12a : le rapprochement n’est pas répété ; M12b seul le porte', async () => {
  const deux = await essai(true, ['M01', 'M03', 'M05', 'M06', 'M13', 'M07', 'M09', 'M12a', 'M12b']);
  assert.equal(deux.port.etat('M12b')!.statut, 'livre');
  assert.equal(deux.blocsDe('M12a').some((b) => b.type === 'synthese_financiere'), true);
  assert.equal(deux.blocsDe('M12b').some((b) => b.type === 'synthese_financiere'), false);
  const seul = await essai(true, ['M01', 'M03', 'M05', 'M06', 'M13', 'M07', 'M09', 'M12b']);
  assert.equal(seul.blocsDe('M12b').some((b) => b.type === 'synthese_financiere'), true);
  assert.match(texteDe(seul.blocsDe('M12b')), /chiffrage par corps d’état de la mission \(M12b/);
});

test('(b) sans M13 livré : rien n’est ajouté ; second bilan de M07 déjà livré : une phrase, aucun second calcul', async () => {
  const sansM13 = await essai(true, ['M01', 'M03', 'M06', 'M07', 'M12a']);
  const ref = await essai(false, ['M01', 'M03', 'M06', 'M07', 'M12a']);
  assert.deepEqual(sansM13.blocsDe('M12a'), ref.blocsDe('M12a'));
  const livres = base();
  livres.set('M13', livre({ charge_fonciere_admissible_eur: 1 }));
  livres.set('M07', livre({ second_bilan: { charge_fonciere_eur: 1 } }));
  livres.set('M12a', livre({ chiffrage: chiffrage() }));
  const e = effetSurBilanM13(livres, coutDepuisChiffrage(livres)!, D01.idu)!;
  assert.equal(e.blocs.length, 1);
  assert.match(texteDe(e.blocs), /second bilan/);
  assert.equal(e.donnees.bilan_chiffrage, null);
});

test('(b) le recalcul ne retrouve pas le bilan livré par M13 : aucun écart affiché, raison dite', () => {
  const livres = base();
  livres.set('M13', livre({ charge_fonciere_admissible_eur: 123 }));
  livres.set('M12a', livre({ chiffrage: chiffrage() }));
  const e = effetSurBilanM13(livres, coutDepuisChiffrage(livres)!, D01.idu)!;
  assert.equal(e.blocs.some((b) => b.type === 'synthese_financiere'), false);
  assert.match(texteDe(e.blocs), /ne retrouve pas le bilan livré par M13/);
});

test('(a) M12a déjà livré quand M13 s’exécute : lots à la place du ratio, source et écart ; éteint : ratio comme avant', async () => {
  const livres = base();
  const ratio = await m13De(false)(contexte(livres));
  livres.set('M12a', livre({ chiffrage: chiffrage() }));
  const eteint = await m13De(false)(contexte(livres));
  assert.deepEqual(eteint, ratio, 'interrupteur éteint : M12a livré n’est pas lu');
  const r = await m13De(true)(contexte(livres));
  assert.equal(validerMessageBlocs({ version: 1, blocs: [...r.blocs] }).ok, true);
  const s = r.blocs[0] as BlocSyntheseFinanciere;
  assert.equal(s.titre, 'Bilan promoteur à rebours (charge foncière admissible)');
  assert.equal(s.repartitionCouts.some((p) => /Travaux \(ratio\)/.test(p.libelle)), false);
  assert.equal(s.repartitionCouts.filter((p) => /^Lot \d\d — /.test(p.libelle)).reduce((t, p) => t + p.montant.valeur, 0), 2_048_570);
  const t = texteDe(r.blocs);
  assert.match(t, /Coût des travaux : chiffrage par corps d’état \(M12a\) 2 048 570 € HT hors aléas, soit 1 721 €\/m² SDP, à la place du ratio de 1 850 €\/m² SDP \(2 201 500 €\) : écart −152 930 € \(−6,9 %\)/);
  assert.match(t, /### Coût des travaux : source et écart avec le ratio/);
  assert.match(t, /Une seule source fait foi/);
  assert.match(t, /Aléas travaux : 5 %, taux du chiffrage/);
  assert.ok(t.includes(MENTION_ECONOMISTE));
  assert.doesNotMatch(t, RE_CONFORME);
  const d = r.donnees as { charge_fonciere_admissible_eur: number; cout_travaux: Record<string, unknown> };
  assert.equal(d.cout_travaux.source, 'chiffrage_corps_etat');
  assert.equal(d.cout_travaux.base_travaux_eur, 2_048_570);
  assert.equal(d.cout_travaux.charge_fonciere_au_ratio_eur, (ratio.donnees as { charge_fonciere_admissible_eur: number }).charge_fonciere_admissible_eur, 'la charge foncière « au ratio » affichée est celle que M13 aurait livrée');
  assert.ok(d.charge_fonciere_admissible_eur > (d.cout_travaux.charge_fonciere_au_ratio_eur as number));
  // Rapprochement (b) non répété quand M13 a déjà repris le chiffrage.
  livres.set('M13', r);
  assert.equal(effetSurBilanM13(livres, coutDepuisChiffrage(livres)!, D01.idu), null);
});

test('(a) chiffrage inutilisable (Σ lots ≠ total, détail absent, total nul) : le bilan garde le ratio, à l’identique', async () => {
  const ratio = await m13De(true)(contexte(base()));
  for (const ch of [chiffrage({ total: 2_100_000 }), chiffrage({ lots: [] }), chiffrage({ total: 0, lots: [] }), { total_ht: 'x' }]) {
    const livres = base();
    livres.set('M12a', livre({ chiffrage: ch }));
    assert.equal(coutDepuisChiffrage(livres), null);
    assert.deepEqual(await m13De(true)(contexte(livres)), ratio);
  }
});

test('(a) VRD et extérieurs chiffrés (lots 01 et 18) : périmètre dit, pourcentages du bilan non comptés en double', async () => {
  const lots = [{ lot: '01', libelle: 'VRD', montantHT: 100_000 }, { lot: '02', libelle: 'Gros œuvre', montantHT: 1_898_570 }, { lot: '18', libelle: 'Aménagements extérieurs', montantHT: 50_000 }];
  const livres = base();
  livres.set('M12a', livre({ chiffrage: chiffrage({ lots }) }));
  const r = await m13De(true)(contexte(livres));
  const t = texteDe(r.blocs);
  assert.match(t, /le chiffrage compte 150 000 € de VRD \/ aménagements extérieurs \(lots 01 et 18\)/);
  assert.match(t, /Hors ces lots, le chiffrage vaut 1 898 570 €/);
  assert.match(t, /plus de double compte/);
});

test('second chiffrage de la sortie réelle figée (sans détail par lot) : résultat du moteur refusé en amont, jamais repris', async () => {
  const x = await essai(true, SEL, resultatMoteurFictif({ parLot: null }));
  assert.equal(x.port.etat('M12a')!.statut, 'rembourse');
  assert.equal(x.port.etat('M13')!.statut, 'livre');
  assert.deepEqual(x.blocsDe('M12a'), []);
});
