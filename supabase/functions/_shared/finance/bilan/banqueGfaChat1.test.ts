// supabase/functions/_shared/finance/bilan/banqueGfaChat1.test.ts
// BANQUE-GFA-CHAT-1 (11/12/2026) — entrée ADDITIVE `garantie_financiere_achevement_eur` (GFA en montant forfaitaire),
// exclusive de `garantie_financiere_achevement_pct_ca_ht` :
//   · sans la nouvelle entrée, la sortie de l'outil est identique À L'OCTET aux sorties versionnées
//     (src/spaces/copilot/rendu/export/__fixtures__/banqueMoteur1-sorties.json et moteurMain-sortie-reference.json) ;
//   · avec elle : poste « Garantie financière d'achèvement » = montant saisi (forfait, payé au début des travaux), plus
//     listé « à chiffrer » ; même bilan de base qu'un % équivalent ; montant fixe dans les sensibilités ;
//   · les deux formes ensemble : refus clair de l'outil (et pas de rejeu côté navigateur).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/bilan/banqueGfaChat1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculerBilanProgramme, calculateChatBilan, CHAT_BILAN_SCHEMA, ENTREE_GFA_MONTANT } from '../chatBilan.ts';
import { calculerBilanUnique } from './moteur.ts';
import { lireEntreesBanque, MOTIF_GFA_DOUBLE } from './tresorerieProgramme.ts';

// BANQUE-REPRISE-1 : sorties de référence = outil interrupteur COPILOT_BILAN_TRESORERIE ALLUMÉ (champs BANQUE-MOTEUR-1 joints) ;
// éteint : banqueReprise1.test.ts.
Deno.env.set('COPILOT_BILAN_TRESORERIE', 'actif');

// deno-lint-ignore no-explicit-any
type Sortie = any;
const FIX = JSON.parse(readFileSync(new URL('../../../../../src/spaces/copilot/rendu/export/__fixtures__/banqueMoteur1-sorties.json', import.meta.url), 'utf8')) as Record<string, { entree: Record<string, unknown>; option_tresorerie_mensuelle: boolean; sortie: unknown }>;
const MAIN = JSON.parse(readFileSync(new URL('../../../../../src/spaces/copilot/rendu/export/__fixtures__/moteurMain-sortie-reference.json', import.meta.url), 'utf8')) as { reference_sans_option: { entree: Record<string, unknown>; sortie: Sortie } };

const REF = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900 } as const;
const outil = (extra: Record<string, unknown> = {}, opts = {}): Sortie => calculerBilanProgramme({ ...REF, ...extra }, null, opts);
const poste = (s: Sortie, label: RegExp) => s.data.postes.find((p: { label: string }) => label.test(p.label));

test('1 · sans la nouvelle entrée : sorties identiques À L’OCTET aux fixtures versionnées (7 cas BANQUE-MOTEUR-1 + main)', () => {
  const cas = Object.keys(FIX).filter((k) => !k.startsWith('_'));
  assert.equal(cas.length, 7);
  for (const k of cas) {
    const s = calculerBilanProgramme(FIX[k].entree, null, { tresorerieMensuelle: FIX[k].option_tresorerie_mensuelle });
    assert.equal(JSON.stringify(s), JSON.stringify(FIX[k].sortie), k);
  }
  // Forme d'avant la fusion (main b82db0de) : même sortie une fois retirés les champs ajoutés par BANQUE-MOTEUR-1.
  const m = structuredClone(calculateChatBilan(MAIN.reference_sans_option.entree)) as Sortie;
  delete m.data.tresorerie; delete m.data.postes_a_chiffrer; delete m.data.appels_fonds_vefa;
  assert.equal(JSON.stringify(m), JSON.stringify(MAIN.reference_sans_option.sortie));
});

test('2 · schéma de l’outil : entrée montant déclarée au modèle (≥ 0, ≤ 1e12), exclusive du % (dit dans la description)', () => {
  const props = CHAT_BILAN_SCHEMA.properties as Record<string, { type: string; minimum?: number; maximum?: number; description?: string }>;
  const d = props[ENTREE_GFA_MONTANT.cle];
  assert.equal(ENTREE_GFA_MONTANT.cle, 'garantie_financiere_achevement_eur');
  assert.deepEqual([d.type, d.minimum, d.maximum], ['number', 0, ENTREE_GFA_MONTANT.max]);
  assert.match(d.description!, /SEULEMENT si l’utilisateur la donne en euros ; jamais avec garantie_financiere_achevement_pct_ca_ht/);
  assert.doesNotMatch(d.description!, /conforme|norme bancaire|purgé/i);
  // Placée juste après le % : l'ordre des autres propriétés est inchangé.
  const cles = Object.keys(props);
  assert.equal(cles.indexOf('garantie_financiere_achevement_eur'), cles.indexOf('garantie_financiere_achevement_pct_ca_ht') + 1);
});

test('3 · GFA en € : poste = montant saisi (forfait), plus « à chiffrer », hypothèse saisie ; coût total augmenté du montant et des intérêts', () => {
  const base = outil();
  const s = outil({ garantie_financiere_achevement_eur: 45_000 });
  assert.equal(s.status, 'ok');
  const g = poste(s, /^Garantie financière d.achèvement$/);
  assert.equal(g.montant_eur, 45_000);
  assert.equal(g.formule, 'forfait 45 000 €');
  assert.ok(!s.data.postes_a_chiffrer.some((p: { cle: string }) => p.cle === 'financier.garantie'));
  assert.ok(base.data.postes_a_chiffrer.some((p: { cle: string }) => p.cle === 'financier.garantie'));
  assert.ok(s.data.hypotheses.some((h: string) => /^Garantie financière d’achèvement \(montant\) : 45000 € — donnée utilisateur$/.test(h)), s.data.hypotheses.join('\n'));
  // Le CA ne change pas ; le coût total augmente au moins du montant (intérêts de l'encours en plus).
  assert.equal(s.data.recettes_eur, base.data.recettes_eur);
  assert.ok(s.data.cout_total_eur >= base.data.cout_total_eur + 45_000);
  assert.equal(s.data.resultat_eur, s.data.recettes_eur - s.data.cout_total_eur);
  // Trésorerie : payée au début des travaux (même règle que le %) → frais financiers du bilan = total « financier ».
  assert.equal(s.data.tresorerie.frais_financiers_eur, s.data.totaux_sections_eur.financier);
});

test('4 · montant € = % × CA HT : même bilan de base qu’en % ; dans « Ventes −5 % », le montant reste fixe (le % suit le CA)', () => {
  const ref = outil();
  const pct = 1;
  const eur = ref.data.recettes_eur * pct / 100; // CA HT arrondi à l'euro par le moteur ; montant exact en €
  const enPct = outil({ garantie_financiere_achevement_pct_ca_ht: pct });
  const enEur = outil({ garantie_financiere_achevement_eur: Math.round(eur) });
  assert.equal(poste(enEur, /^Garantie/).montant_eur, poste(enPct, /^Garantie/).montant_eur);
  assert.ok(Math.abs(enEur.data.resultat_eur - enPct.data.resultat_eur) <= 1, `${enEur.data.resultat_eur} / ${enPct.data.resultat_eur}`);
  const v = (s: Sortie) => s.data.scenarios.find((x: { label: string }) => x.label === 'Ventes −5 %');
  // En %, la GFA baisse avec le CA : le résultat du scénario « Ventes −5 % » est meilleur qu'avec un montant fixe.
  assert.ok(v(enPct).financier_eur < v(enEur).financier_eur, `${v(enPct).financier_eur} / ${v(enEur).financier_eur}`);
});

test('5 · les deux formes ensemble : refus clair (aucun calcul) ; montant négatif ou illisible : refusé', () => {
  const r = outil({ garantie_financiere_achevement_eur: 45_000, garantie_financiere_achevement_pct_ca_ht: 1 });
  assert.equal(r.status, 'error');
  assert.deepEqual(r.data.invalid, [MOTIF_GFA_DOUBLE]);
  assert.match(MOTIF_GFA_DOUBLE, /une seule forme de la garantie financière d’achèvement \(montant en € OU % du CA HT\), pas les deux/);
  assert.equal(calculateChatBilan({ ...REF, garantie_financiere_achevement_eur: 1, garantie_financiere_achevement_pct_ca_ht: 0 }).status, 'error', 'même un % à 0 est une seconde forme');
  assert.deepEqual(outil({ garantie_financiere_achevement_eur: -5 }).data.invalid, ['garantie_financiere_achevement_eur']);
  assert.deepEqual(outil({ garantie_financiere_achevement_eur: '45000' }).data.invalid, ['garantie_financiere_achevement_eur']);
  // Saisie explicite à 0 € : choix de l'utilisateur, poste à 0 et non listé « à chiffrer » (même règle que le %).
  const zero = outil({ garantie_financiere_achevement_eur: 0 });
  assert.equal(zero.status, 'ok');
  assert.ok(!zero.data.postes_a_chiffrer.some((p: { cle: string }) => p.cle === 'financier.garantie'));
});

test('6 · lecture partagée (outil et rejeu) : le montant est lu après les 6 postes ; signal « deux formes » appelé une fois', () => {
  const num = (input: Record<string, unknown>) => (k: string, max: number) => { const v = input[k]; return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined; };
  const e = { garantie_financiere_achevement_eur: 30_000, frais_bancaires_eur: 5_000 };
  assert.deepEqual(lireEntreesBanque(e, num(e)), { postesBancaires: { fraisBancairesEur: 5_000, garantieFinanciereAchevementEur: 30_000 } });
  let doubles = 0;
  const d = { garantie_financiere_achevement_eur: 30_000, garantie_financiere_achevement_pct_ca_ht: 1 };
  lireEntreesBanque(d, num(d), () => {}, () => { doubles++; });
  assert.equal(doubles, 1);
  lireEntreesBanque(e, num(e), () => {}, () => { doubles++; });
  assert.equal(doubles, 1);
});

test('7 · moteur seul (sans l’outil) : montant et % ensemble → le montant est retenu et un avertissement le dit', () => {
  const entrees = {
    foncier: { prixEur: 900_000 }, surfaces: { sdpM2: 1200, shabM2: 984 }, construction: { base: { mode: 'ratio' as const } },
    recettes: [{ type: 'libre' as const, surfaceM2: 984, prixEurM2: 4300 }],
  };
  const deux = calculerBilanUnique({ ...entrees, financement: { garantiePct: 1, garantieEur: 12_345 } });
  assert.equal(deux.couts.find((c) => c.cle === 'financier.garantie')!.montantHT.valeur, 12_345);
  assert.ok(deux.avertissements.some((a) => /saisie en € et en % du CA HT : seul le montant en € est retenu/.test(a)));
  const sans = calculerBilanUnique(entrees);
  assert.ok(!sans.hypotheses.some((h) => h.cle === 'garantieEur'), 'aucune hypothèse « montant » sans saisie');
});

test('8 · consigne (À VALIDER PAR ALBÉ) : fonds propres donnés par l’utilisateur → apport dans la trésorerie du moteur en mode programme', () => {
  const props = CHAT_BILAN_SCHEMA.properties as Record<string, { description?: string }>;
  assert.match(props.fonds_propres_eur.description!, /^Apport en fonds propres, SEULEMENT si l’utilisateur le donne\. Mode programme : apport du porteur dans la trésorerie du moteur/);
  // Effet réel dans le moteur : l'apport saisi est repris, le crédit porte moins.
  const sans = outil(), avec = outil({ fonds_propres_eur: 800_000 });
  assert.equal(avec.data.fonds_propres_eur, 800_000);
  assert.ok(avec.data.tresorerie.fonds_propres_apportes_eur >= 800_000);
  assert.ok(avec.data.tresorerie.credit_max_encours_eur < sans.data.tresorerie.credit_max_encours_eur);
  assert.notEqual(avec.data.tresorerie.tri_fonds_propres.valeur_pct, null);
});
