// CHIFFRAGE-CONTROLE-1 — contrôle du coût des travaux du bilan programme du chat (interrupteur COPILOT_CHIFFRAGE_CONTROLE,
// éteint par défaut). Aucun montant du bilan n'est modifié ; les chiffres d'entrée de ces tests sont FICTIFS.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/controleCoutTravaux.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { CHAMPS_CONTROLE_COUT, CHAT_BILAN_SCHEMA, CHAT_BILAN_SCHEMA_DUREES, calculateChatBilan, optionsBilanChat, type ComplementProgramme } from './chatBilan.ts';
import {
  BAREME_2026, COEFFICIENT_ZONE_2026, COUT_PLACE_SOUS_SOL, INTERRUPTEUR_CHIFFRAGE_CONTROLE, MENTION_CONTROLE, REPARTITION_BATIMENT,
  chiffrageControleActif, fourchetteReference, normaliserZone, type ControleCoutTravaux,
} from './controleCoutTravaux.ts';
import { schemaBilanFinancier, schemaBilanFinancierAvecControle } from '../../copilot-chat/agent/bilan-durees.ts';
import { complementDpgf, travauxDpgfDuContexte } from '../../copilot-chat/agent/chaine-rendus.ts';

const ENTREE = { sdp_m2: 1000, prix_vente_m2_eur: 5000, foncier_eur: 500_000 };
const ON = { controleCout: true };
type Sortie = { status: string; message: string; data: Record<string, unknown> & { controle_cout?: ControleCoutTravaux; marge_sur_ca_pct: number; resultat_eur: number } };
const bilan = (input: Record<string, unknown>, c: ComplementProgramme | null = null, o = {}) => calculateChatBilan(input, c, o) as unknown as Sortie;
const sansControle = (s: Sortie) => { const { controle_cout: _c, ...data } = s.data; return { ...s, data, message: s.message.replace(/^CONTRÔLE DU COÛT DES TRAVAUX : .*?avant la marge\. /, '') }; };
const lireOn = (k: string) => (k === INTERRUPTEUR_CHIFFRAGE_CONTROLE ? 'actif' : undefined);

test('interrupteur : seule la valeur exacte « actif » allume (secret individuel ou liste) ; éteint → sortie et schéma d’avant', () => {
  assert.equal(chiffrageControleActif(() => undefined), false);
  assert.equal(chiffrageControleActif(() => 'oui'), false);
  assert.equal(chiffrageControleActif(lireOn), true);
  assert.equal(chiffrageControleActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_CARTE, COPILOT_CHIFFRAGE_CONTROLE' : undefined)), true);
  assert.deepEqual(optionsBilanChat(() => undefined), {});
  assert.deepEqual(optionsBilanChat(lireOn), ON);
  assert.equal('controle_cout' in bilan(ENTREE).data, false);
  assert.deepEqual(bilan(ENTREE, null, {}), bilan(ENTREE));
  // Schéma : MÊME objet qu'avant tant que l'interrupteur est éteint (goldens inchangés).
  assert.equal(schemaBilanFinancierAvecControle(() => undefined), CHAT_BILAN_SCHEMA);
  assert.equal(schemaBilanFinancierAvecControle((k) => (k === 'COPILOT_BILAN_DUREES' ? 'actif' : undefined)), CHAT_BILAN_SCHEMA_DUREES);
});

test('schéma allumé : champs du contrôle ajoutés, avec ou sans durées ; aucun champ d’avant retiré', () => {
  const s = schemaBilanFinancierAvecControle(lireOn) as { properties: Record<string, unknown> };
  for (const k of [...Object.keys(CHAT_BILAN_SCHEMA.properties), ...Object.keys(CHAMPS_CONTROLE_COUT)]) assert.ok(k in s.properties, k);
  assert.equal('duree_travaux_mois' in s.properties, false);
  const d = schemaBilanFinancierAvecControle((k) => (k === 'COPILOT_BILAN_DUREES' || k === INTERRUPTEUR_CHIFFRAGE_CONTROLE ? 'actif' : undefined)) as { properties: Record<string, unknown> };
  assert.ok('duree_travaux_mois' in d.properties && 'places_sous_sol' in d.properties);
  assert.equal(Object.keys(CHAT_BILAN_SCHEMA.properties).includes('places_sous_sol'), false, 'schéma d’origine non muté');
  assert.equal(schemaBilanFinancier(lireOn), CHAT_BILAN_SCHEMA, 'schemaBilanFinancier (BILAN-DUREES-1) inchangé : le contrôle passe par schemaBilanFinancierAvecControle');
});

test('garde : barème et coefficients = copie de la base (couts_construction_reference / couts_zone_coefficient 2026, lus le 16/12/2026)', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(BAREME_2026).map(([t, g]) => [t, Object.fromEntries(Object.entries(g).map(([k, f]) => [k, [f.bas, f.central, f.haut]]))])), {
    collectif_r2: { economique: [1450, 1600, 1800], standard: [1750, 1950, 2200], premium: [2200, 2500, 3000] },
    collectif_r4: { economique: [1600, 1750, 1950], standard: [1900, 2100, 2400], premium: [2400, 2700, 3300] },
    maison_individuelle: { economique: [1100, 1250, 1400], standard: [1400, 1600, 1850], premium: [1900, 2200, 2800] },
  });
  assert.deepEqual(COEFFICIENT_ZONE_2026, { Abis: 1.3, A: 1.2, B1: 1.1, B2: 1.0, C: 0.95 });
  assert.equal(REPARTITION_BATIMENT.reduce((t, r) => t + r.part, 0).toFixed(6), '1.000000');
  assert.deepEqual(COUT_PLACE_SOUS_SOL, { bas: 18_000, central: 25_000, haut: 38_000 });
});

test('fourchette : typologie × niveaux × gamme × zone, suppositions dites', () => {
  assert.equal(normaliserZone('A bis'), 'Abis'); assert.equal(normaliserZone('ABIS'), 'Abis'); assert.equal(normaliserZone('b1'), 'B1'); assert.equal(normaliserZone('Z'), null);
  const r2b1 = fourchetteReference('collectif', 3, 'standard', 'B1');
  assert.deepEqual([r2b1.bas_eur_m2_sdp, r2b1.central_eur_m2_sdp, r2b1.haut_eur_m2_sdp, r2b1.coefficient_zone], [1925, 2145, 2420, 1.1]);
  assert.deepEqual(r2b1.suppositions, []);
  const r4a = fourchetteReference('collectif', 5, 'standard', 'A');
  assert.deepEqual([r4a.bas_eur_m2_sdp, r4a.central_eur_m2_sdp, r4a.haut_eur_m2_sdp], [2280, 2520, 2880]);
  const inconnu = fourchetteReference(null, null, null, null);
  assert.deepEqual([inconnu.bas_eur_m2_sdp, inconnu.central_eur_m2_sdp, inconnu.haut_eur_m2_sdp], [1662.5, 2100, 3120]);
  assert.equal(inconnu.suppositions.length, 4, 'gamme, collectif, niveaux, zone : tous dits');
  const groupe = fourchetteReference('individuel_groupe', 2, 'standard', 'B2');
  assert.match(groupe.suppositions.join(), /maison individuelle.*individuel groupé/);
});

test('allumé : aucun montant du bilan ne change ; seuls `controle_cout` et la consigne s’ajoutent', () => {
  for (const e of [ENTREE, { ...ENTREE, cout_travaux_eur_m2_sdp: 2100, niveaux: 5, zone_abc: 'A' }, { ...ENTREE, travaux_eur: 1_900_000 }]) {
    const on = bilan(e, null, ON), off = bilan(e, null, {});
    assert.ok(on.data.controle_cout);
    assert.match(on.message, /^CONTRÔLE DU COÛT DES TRAVAUX : /);
    assert.deepEqual(sansControle(on), off);
  }
});

test('incident du 15/12 : défaut 1 850 €/m² sur un collectif R+4 en zone A → SOUS la fourchette, dit en premier, marge rejouée plus basse', () => {
  const s = bilan({ ...ENTREE, typologie_construction: 'collectif', niveaux: 5, zone_abc: 'A', gamme_prestations: 'standard' }, null, ON);
  const c = s.data.controle_cout!;
  assert.equal(c.cout_retenu_eur_m2_sdp, 1850);
  assert.equal(c.verdict, 'sous_fourchette');
  assert.match(c.phrases[0], /^ATTENTION — coût des travaux SOUS la fourchette de référence\. Coût bâtiment retenu : 1 850 €\/m² SDP HT\. Fourchette de référence Mimmoza \(collectif R\+3 et plus, gamme standard, zone A \(×1,2\)\) : 2 280 € – 2 880 €\/m² SDP \(centre 2 520 €\)/);
  assert.equal(c.marge!.actuelle_pct, s.data.marge_sur_ca_pct);
  assert.ok(c.marge!.au_central!.marge_sur_ca_pct < c.marge!.actuelle_pct);
  assert.ok(c.marge!.au_haut!.marge_sur_ca_pct < c.marge!.au_central!.marge_sur_ca_pct);
  // Rejeu = MÊME moteur : identique à un bilan relancé avec le coût central.
  const central = bilan({ ...ENTREE, cout_travaux_eur_m2_sdp: 2520 }, null, {});
  assert.equal(c.marge!.au_central!.resultat_eur, central.data.resultat_eur);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, central.data.marge_sur_ca_pct);
  assert.equal(c.phrases.at(-1), MENTION_CONTROLE);
});

test('verdicts : bas de fourchette, dans la fourchette, au-dessus ; marge non rejouée au-dessus du haut', () => {
  const v = (cout: number) => bilan({ ...ENTREE, cout_travaux_eur_m2_sdp: cout, niveaux: 3, zone_abc: 'B2' }, null, ON).data.controle_cout!;
  assert.equal(v(1800).verdict, 'bas_de_fourchette');
  assert.equal(v(2000).verdict, 'dans_fourchette');
  assert.equal(v(2000).marge!.au_central, undefined, 'déjà au-dessus du centre : pas de rejeu au centre');
  assert.ok(v(2000).marge!.au_haut);
  const haut = v(2500);
  assert.equal(haut.verdict, 'au_dessus');
  assert.equal(haut.marge!.au_haut, undefined);
  assert.match(haut.phrases[0], /AU-DESSUS.*compté deux fois/);
});

test('ventilation : répartition type du bâtiment + postes du bilan ; total = coût de construction complet', () => {
  const s = bilan({ ...ENTREE, niveaux: 3, zone_abc: 'B2' }, null, ON);
  const c = s.data.controle_cout!;
  assert.deepEqual(c.ventilation.slice(0, 4).map((l) => [l.cle, l.montant_eur, l.nature]), [
    ['gros_oeuvre', 592_000, 'repartition_type'], ['clos_couvert', 444_000, 'repartition_type'], ['second_oeuvre', 444_000, 'repartition_type'], ['lots_techniques', 370_000, 'repartition_type'],
  ]);
  assert.ok(c.ventilation.some((l) => l.cle === 'travaux.vrd') && c.ventilation.some((l) => l.cle === 'honoraires.moe') && c.ventilation.some((l) => l.cle === 'travaux.aleas'));
  const somme = c.ventilation.reduce((t, l) => t + l.montant_eur, 0);
  assert.ok(Math.abs(somme - c.cout_construction_complet_eur) < 0.05);
  assert.ok(Math.abs(c.ventilation.reduce((t, l) => t + l.part_pct, 0) - 100) < 0.5);
  assert.ok(c.cout_construction_complet_eur > c.base_batiment_eur);
});

test('stationnement en sous-sol déclaré sans poste au bilan : ordre de grandeur dit, marge avec sous-sol rejouée', () => {
  const c = bilan({ ...ENTREE, niveaux: 5, zone_abc: 'B1', places_sous_sol: 20 }, null, ON).data.controle_cout!;
  assert.deepEqual([c.sous_sol!.places, c.sous_sol!.compte_dans_bilan, c.sous_sol!.central_eur, c.sous_sol!.central_eur_m2_sdp], [20, false, 500_000, 500]);
  assert.ok(c.phrases.some((p) => /20 place\(s\) déclarée\(s\) mais AUCUN poste dans le bilan\. Ordre de grandeur : 500 000 € HT/.test(p)));
  assert.ok(c.marge!.avec_sous_sol!.marge_sur_ca_pct < c.marge!.actuelle_pct);
  assert.ok(c.phrases.some((p) => /partiellement enterré : ne comptez pas deux fois/.test(p)), 'barème R+4 : parking partiellement enterré, dit');
  const illisible = bilan({ ...ENTREE, places_sous_sol: -3, niveaux: 'cinq', zone_abc: 42 }, null, ON).data.controle_cout!;
  assert.equal(illisible.sous_sol, undefined);
  assert.equal(illisible.reference.zone, null);
});

test('DPGF de la maquette : lots 01 / 18 hors comparaison, ventilation par lot, AUCUNE marge rejouée (la DPGF fait foi)', () => {
  const ctx = { lots: [{ code: '01', libelle: 'VRD', montantHT: 80_000 }, { code: '03', libelle: 'Gros œuvre', montantHT: 1_400_000 }, { code: '06', libelle: 'Menuiseries', montantHT: 220_000 }], totalLotsHT: 1_700_000, source: 'DPGF de la maquette 3D — estimation', aleasTaux: 0.05, lignesARenseigner: 0, complet: true };
  const comp = complementDpgf(travauxDpgfDuContexte(ctx)!);
  const c = bilan({ ...ENTREE, niveaux: 3, zone_abc: 'B2' }, comp, ON).data.controle_cout!;
  assert.equal(c.base_batiment_eur, 1_620_000);
  assert.equal(c.cout_retenu_eur_m2_sdp, 1620);
  assert.equal(c.verdict, 'sous_fourchette');
  assert.equal(c.ventilation[0].cle, 'batiment_dpgf');
  assert.ok(c.ventilation.some((l) => l.cle === 'vrd_exterieurs_dpgf' && l.montant_eur === 80_000));
  assert.equal(c.marge!.au_central, undefined);
  assert.equal(c.marge!.au_haut, undefined);
});

test('mode déclaré (sans SDP) : aucun contrôle, sortie d’avant', () => {
  const d = { recettes_eur: 1_000_000, base_montants: 'HT', foncier_eur: 1, frais_acquisition_eur: 1, travaux_eur: 1, honoraires_eur: 1, assurances_eur: 1, taxes_eur: 1, commercialisation_eur: 1, financement_eur: 1, aleas_eur: 1, autres_couts_eur: 1 };
  assert.deepEqual(bilan(d, null, ON), bilan(d, null, {}));
});
