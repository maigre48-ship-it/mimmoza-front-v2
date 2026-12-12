// CHIFFRAGE-1 — hypothèses de coût des travaux du bilan programme du chat (interrupteur COPILOT_BILAN_HYPOTHESES_COUT,
// éteint par défaut). Aucun montant du bilan n'est modifié ; les chiffres d'entrée de ces tests sont FICTIFS.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/hypothesesCout.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateChatBilan, optionsBilanChat, type ComplementProgramme } from './chatBilan.ts';
import { INTERRUPTEUR_BILAN_HYPOTHESES_COUT, MENTION_ECONOMISTE, bilanHypothesesCoutActif, type HypothesesCout } from './hypothesesCout.ts';
import { complementDpgf, travauxDpgfDuContexte } from '../../copilot-chat/agent/chaine-rendus.ts';

const ENTREE = { sdp_m2: 1000, prix_vente_m2_eur: 5000, foncier_eur: 500_000 };
const ON = { hypothesesCout: true };
type Sortie = { status: string; message: string; data: Record<string, unknown> & { cout_travaux?: HypothesesCout; postes: { label: string; montant_eur: number }[] } };
const bilan = (input: Record<string, unknown>, c: ComplementProgramme | null = null, o = {}) => calculateChatBilan(input, c, o) as unknown as Sortie;
const sansCout = (s: Sortie) => { const { cout_travaux: _c, ...data } = s.data; return { ...s, data, message: s.message.replace(/^COÛT DES TRAVAUX : .*?\. (?=BILAN PROGRAMME)/, '') }; };
const CONTEXTE = {
  lots: [{ code: '01', libelle: 'VRD', montantHT: 80_000 }, { code: '03', libelle: 'Gros œuvre', montantHT: 1_400_000 }, { code: '06', libelle: 'Menuiseries', montantHT: 220_000 }],
  totalLotsHT: 1_700_000, source: 'DPGF de la maquette 3D (chiffrage abc, modèle def, valeur 2026-11) — estimation', aleasTaux: 0.05, lignesARenseigner: 0, complet: true,
};

test('interrupteur : seule la valeur exacte « actif » allume ; éteint → options vides et sortie d’avant', () => {
  assert.equal(bilanHypothesesCoutActif(() => undefined), false);
  assert.equal(bilanHypothesesCoutActif(() => '1'), false);
  assert.deepEqual(optionsBilanChat(() => undefined), {});
  assert.deepEqual(optionsBilanChat((k) => (k === INTERRUPTEUR_BILAN_HYPOTHESES_COUT ? 'actif' : undefined)), ON);
  assert.deepEqual(bilan(ENTREE, null, {}), bilan(ENTREE));
  assert.equal('cout_travaux' in bilan(ENTREE).data, false);
});

test('sans option passée (appels de copilot-chat/index.ts, non modifiés) : l’interrupteur est lu dans l’environnement', () => {
  const avant = process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT];
  try {
    process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT] = 'actif';
    assert.equal((calculateChatBilan(ENTREE) as unknown as Sortie).data.cout_travaux?.mode, 'ratio_defaut');
    process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT] = 'oui';
    assert.equal('cout_travaux' in (calculateChatBilan(ENTREE) as unknown as Sortie).data, false);
  } finally { if (avant === undefined) delete process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT]; else process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT] = avant; }
});

test('allumé : aucun montant du bilan ne change ; seuls `cout_travaux` et la consigne s’ajoutent', () => {
  for (const e of [ENTREE, { ...ENTREE, cout_travaux_eur_m2_sdp: 2100 }, { ...ENTREE, travaux_eur: 1_900_000 }]) {
    assert.deepEqual(sansCout(bilan(e, null, ON)), bilan(e));
  }
  const c = complementDpgf(travauxDpgfDuContexte(CONTEXTE)!);
  assert.deepEqual(sansCout(bilan(ENTREE, c, ON)), bilan(ENTREE, c));
});

test('ratio par défaut : source [H], €/m² SDP, coefficient régional dit, mention économiste', () => {
  const k = bilan(ENTREE, null, ON).data.cout_travaux!;
  assert.equal(k.mode, 'ratio_defaut');
  assert.equal(k.base_travaux_eur, 1_850_000);
  assert.equal(k.cout_eur_m2_sdp, 1850);
  assert.match(k.source, /^\[H\] 1 850 €\/m² SDP, défaut du moteur de bilan/);
  assert.match(k.coefficient_regional, /aucun \(×1\).*n’est pas ajusté à la commune/);
  assert.equal(k.mention, MENTION_ECONOMISTE);
  assert.equal(k.phrases.at(-1), MENTION_ECONOMISTE);
  assert.match(k.phrases[0], /^Coût des travaux retenu : 1 850 000 € HT hors aléas, soit 1 850 €\/m² de SDP\./);
  assert.equal(k.ecart_avec_ratio, undefined);
  assert.ok(k.aleas.pct !== null && k.aleas.pct > 0, 'taux d’aléas du moteur dit');
  assert.match(bilan(ENTREE, null, ON).message, /^COÛT DES TRAVAUX : /);
});

test('coût venu du barème (source d’outil) ou de l’utilisateur : coefficient jamais appliqué deux fois', () => {
  const outil = bilan({ ...ENTREE, cout_travaux_eur_m2_sdp: 2100, cout_travaux_source: 'get_couts_construction, barème Mimmoza zone B1' }, null, ON).data.cout_travaux!;
  assert.equal(outil.mode, 'ratio_donne');
  assert.equal(outil.base_travaux_eur, 2_100_000);
  assert.match(outil.source, /2100 €\/m² SDP — get_couts_construction, barème Mimmoza zone B1/);
  assert.match(outil.coefficient_regional, /déjà compris ; le bilan ne les applique pas une seconde fois/);
  const saisi = bilan({ ...ENTREE, cout_travaux_eur_m2_sdp: 2100 }, null, ON).data.cout_travaux!;
  assert.match(saisi.source, /donné par l’utilisateur, pris tel quel/);
  const montant = bilan({ ...ENTREE, travaux_eur: 1_900_000 }, null, ON).data.cout_travaux!;
  assert.equal(montant.mode, 'montant');
  assert.equal(montant.base_travaux_eur, 1_900_000);
  assert.match(montant.coefficient_regional, /sans objet/);
});

test('DPGF de la maquette : écart avec le ratio, périmètre VRD dit, coefficient régional de la DPGF', () => {
  const sans = travauxDpgfDuContexte(CONTEXTE)!;
  assert.equal('coefficientRegional' in sans || 'departement' in sans || 'dateValeur' in sans, false, 'contexte d’avant : objet identique');
  assert.equal('dpgf' in complementDpgf(sans), false);
  const k0 = bilan(ENTREE, complementDpgf(sans), ON).data.cout_travaux!;
  assert.equal(k0.mode, 'dpgf');
  assert.equal(k0.base_travaux_eur, 1_700_000);
  assert.match(k0.coefficient_regional, /celui de la DPGF \(non transmis par la page\)/);
  assert.deepEqual(k0.ecart_avec_ratio, { reference: 'ratio par défaut de 1 850 €/m² SDP [H]', reference_eur: 1_850_000, dpgf_eur: 1_700_000, ecart_eur: -150_000, ecart_pct: -8.1, vrd_exterieurs_dpgf_eur: 80_000 });
  assert.ok(k0.phrases.some((p) => /Écart avec le ratio par défaut de 1 850 €\/m² SDP \[H\] \(1 850 000 €\) : −150 000 € \(−8,1 %\)/.test(p)));
  assert.ok(k0.phrases.some((p) => /la DPGF chiffre 80 000 € de VRD .* hors ces lots, elle vaut 1 620 000 €/.test(p)));
  assert.match(k0.aleas.source, /taux d’aléas de la DPGF/);
  assert.equal(k0.aleas.pct, 5);

  const avec = travauxDpgfDuContexte({ ...CONTEXTE, coefficientRegional: 1.08, departement: '64', dateValeur: '2026-11' })!;
  const k1 = bilan({ ...ENTREE, cout_travaux_eur_m2_sdp: 2000 }, complementDpgf(avec), ON).data.cout_travaux!;
  assert.match(k1.coefficient_regional, /×1,08 \(département 64\), prix en valeur 2026-11, déjà appliqué dans la DPGF ; le bilan ne l’applique pas une seconde fois/);
  assert.equal(k1.ecart_avec_ratio!.reference, 'ratio donné de 2000 €/m² SDP');
  assert.equal(k1.ecart_avec_ratio!.ecart_eur, -300_000);
  // Champs hors bornes ou mal formés : ignorés (lecture sans confiance).
  const faux = travauxDpgfDuContexte({ ...CONTEXTE, coefficientRegional: 9, departement: 'Pyrénées', dateValeur: 'hier' })!;
  assert.equal('coefficientRegional' in faux || 'departement' in faux || 'dateValeur' in faux, false);
});
