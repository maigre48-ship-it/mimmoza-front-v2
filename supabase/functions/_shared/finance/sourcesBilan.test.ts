// SOURCES-BILAN-1 — textes « source », « provenance » et « hypothèse » des blocs NOUVEAUX du bilan du tchat
// (`cout_travaux` de COPILOT_BILAN_HYPOTHESES_COUT ; `calendrier`, `frais_financiers_detail`, `durees_supposees` de
// COPILOT_BILAN_DUREES) : lisibles par un client — ni nom de fichier, ni constante du code ; espace des milliers ;
// marque d'hypothèse écrite à UN endroit (MARQUE_H). Interrupteurs éteints : sortie d'avant. Chiffres d'entrée FICTIFS.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/sourcesBilan.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculateChatBilan, type ComplementProgramme } from './chatBilan.ts';
import { DEFAUTS } from './bilan/defauts.ts';
import { complementDpgf, travauxDpgfDuContexte } from '../../copilot-chat/agent/chaine-rendus.ts';
import { LEGENDE_H, MARQUE_H, marqueClient, nombreFr, sourceBilanClient } from '../texte/client.ts';

const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000 };
const LES_DEUX = { durees: true, hypothesesCout: true };
const DPGF = {
  lots: [{ code: '01', libelle: 'VRD', montantHT: 96_000 }, { code: '03', libelle: 'Gros œuvre', montantHT: 1_180_000 }, { code: '18', libelle: 'Aménagements extérieurs', montantHT: 58_000 }],
  totalLotsHT: 1_334_000, source: 'DPGF de la maquette 3D (chiffrage FICTIF d’essai, valeur 2026-11) — estimation', aleasTaux: 0.05, lignesARenseigner: 0, complet: true,
};
type Donnees = Record<string, unknown> & { cout_travaux?: Record<string, unknown>; calendrier?: Record<string, unknown>; frais_financiers_detail?: Record<string, unknown>; durees_supposees?: string[]; a_citer: Record<string, string> };
const bilan = (input: Record<string, unknown>, c: ComplementProgramme | null = null, o: Record<string, boolean> = LES_DEUX) => (calculateChatBilan(input, c, o) as unknown as { data: Donnees }).data;
/** Toutes les chaînes (valeurs, pas les clés) d'un bloc. */
const chaines = (v: unknown): string[] => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(chaines) : v && typeof v === 'object' ? Object.values(v).flatMap(chaines) : [];
/** Blocs nouveaux d'une sortie : ce que la carte, l'export et le modèle reçoivent en plus quand les interrupteurs sont allumés. */
const nouveaux = (d: Donnees): string[] => chaines([d.cout_travaux, d.calendrier, d.frais_financiers_detail, d.durees_supposees, Object.entries(d.a_citer).filter(([k]) => /^(duree|calendrier|financier)\./.test(k)).map(([, v]) => v)]);

/** Vocabulaire du code : fichiers, constantes, noms de la page et du module de référence. */
const INTERNE = /\.(?:tsx?|mjs|cjs|js|json|md)\b|DEFAULT_ASSUMPTIONS|BilanPromoteurPage|constructionCostRefs|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\bdéfaut du moteur \(/;
/** Identifiant en minuscules et tirets bas (nom d'outil, de champ). */
const IDENTIFIANT = /\b[a-z]+(?:_[a-z0-9]+)+\b/;
/** Valeurs techniques des blocs (clés et énumérations lues par le site), qui ne sont pas des textes montrés. */
const TECHNIQUES = new Set(['ratio_defaut', 'ratio_donne']);

const CAS: readonly [string, Donnees][] = [
  ['ratio par défaut', bilan(E)],
  ['coût au m² donné', bilan({ ...E, cout_travaux_eur_m2_sdp: 1900 })],
  ['coût au m² donné, aléas et durées donnés', bilan({ ...E, cout_travaux_eur_m2_sdp: 1900, aleas_pct: 4, duree_permis_mois: 8, taux_credit_pct: 5, date_debut_operation: '2027-01' })],
  ['montant de travaux donné', bilan({ ...E, travaux_eur: 2_300_000 })],
  ['DPGF, ratio par défaut', bilan(E, complementDpgf(travauxDpgfDuContexte(DPGF)!))],
  ['DPGF avec coefficient régional', bilan(E, complementDpgf(travauxDpgfDuContexte({ ...DPGF, coefficientRegional: 1.04, departement: '64', dateValeur: '2026-11' })!))],
];

test('interrupteurs éteints : sortie d’avant, sans légende ni texte nouveau', () => {
  const eteint = calculateChatBilan({ ...E, cout_travaux_eur_m2_sdp: 1900 });
  assert.deepEqual(calculateChatBilan({ ...E, cout_travaux_eur_m2_sdp: 1900 }, null, { durees: false, hypothesesCout: false }), eteint);
  // Sortie figée avant SOURCES-BILAN-1 (fixture du site, inchangée par ce lot).
  const fige = JSON.parse(readFileSync(new URL('../../../../src/spaces/copilot/rendu/__fixtures__/bilan-calendrier-ui-1/sortie-eteint.json', import.meta.url), 'utf8'));
  assert.deepEqual(JSON.parse(JSON.stringify(eteint)), fige);
  const texte = JSON.stringify(eteint);
  assert.ok(!texte.includes('legende_hypothese') && !texte.includes(LEGENDE_H));
});

test('allumé : aucun nom de fichier ni de constante du code dans les blocs nouveaux', () => {
  for (const [nom, d] of CAS) {
    assert.ok(d.cout_travaux && d.calendrier && d.frais_financiers_detail, nom);
    for (const t of nouveaux(d)) {
      assert.ok(!INTERNE.test(t), `${nom} : « ${t} »`);
      if (!TECHNIQUES.has(t)) assert.ok(!IDENTIFIANT.test(t), `${nom} : « ${t} »`);
    }
  }
});

test('allumé : textes dits au client — source du ratio par défaut, aléas, durées par défaut', () => {
  const d = bilan(E);
  const k = d.cout_travaux as { source: string; aleas: { source: string }; coefficient_regional: string; phrases: string[] };
  assert.equal(k.source, `${MARQUE_H} 1 850 €/m² SDP, défaut du moteur de bilan Mimmoza : moyenne nationale, gamme standard — à remplacer par le barème de la commune, un chiffrage ou votre coût`);
  assert.equal(k.aleas.source, `${MARQUE_H} valeur par défaut du bilan Mimmoza`);
  assert.ok(k.phrases.includes(`Aléas travaux : 3 % (${MARQUE_H} valeur par défaut du bilan Mimmoza).`));
  const durees = (d.calendrier as { durees: { provenance: string; source: string }[] }).durees;
  assert.equal(durees.length, 5);
  for (const x of durees) assert.equal(x.source, `${MARQUE_H} valeur par défaut du bilan Mimmoza`);
  assert.match((d.frais_financiers_detail as { explication: string }).explication, new RegExp(`au taux de 4 % par an ${MARQUE_H.replace(/[[\]()]/g, '\\$&')}\\.`));
  // Coût venu d'une source citée : le coefficient régional est dit sans nom d'outil.
  const outil = bilan({ ...E, cout_travaux_eur_m2_sdp: 2100, cout_travaux_source: 'barème Mimmoza zone B1' }).cout_travaux as { coefficient_regional: string };
  assert.equal(outil.coefficient_regional, 'Coefficient régional : ×1 dans le bilan. Le coût au m² vient d’une source citée : si c’est le barème Mimmoza, le coefficient de zone et l’indexation y sont déjà compris ; le bilan ne les applique pas une seconde fois.');
});

test('allumé : nombres avec espace des milliers', () => {
  assert.equal(nombreFr(1900), '1 900');
  assert.equal(nombreFr(950), '950');
  assert.equal(nombreFr(1873.33), '1 873,33');
  assert.equal(nombreFr(1234567.5), '1 234 567,5');
  assert.equal(nombreFr(-12000), '−12 000');
  const donne = bilan({ ...E, cout_travaux_eur_m2_sdp: 1900 }).cout_travaux as { source: string; phrases: string[] };
  assert.equal(donne.source, '1 900 €/m² SDP donné par l’utilisateur, pris tel quel');
  assert.ok(donne.phrases[0].endsWith('soit 1 900 €/m² de SDP. Source : 1 900 €/m² SDP donné par l’utilisateur, pris tel quel.'));
  // Aucun nombre de quatre chiffres ou plus collé (sans espace) devant une unité monétaire, dans les cas sans coût cité par un outil.
  for (const [nom, d] of CAS) for (const t of nouveaux(d)) assert.ok(!/\d{4,}(?:,\d+)? €/.test(t), `${nom} : « ${t} »`);
});

test('marque d’hypothèse : un seul libellé (MARQUE_H), légende présente dès qu’un texte la porte, absente sinon', () => {
  assert.ok(LEGENDE_H.includes(MARQUE_H));
  assert.equal(marqueClient(`${MARQUE_H} valeur`), `${MARQUE_H} valeur`);
  for (const [nom, d] of CAS) {
    const k = d.cout_travaux as { legende_hypothese?: string; phrases: string[] };
    const { legende_hypothese: _l, phrases: _p, ...texteCout } = k;
    assert.equal(k.legende_hypothese, chaines(texteCout).some((t) => t.includes(MARQUE_H)) ? LEGENDE_H : undefined, `coût — ${nom}`);
    const c = d.calendrier as { legende_hypothese?: string; durees: { provenance: string }[] };
    const parDefaut = c.durees.some((x) => x.provenance === 'defaut') || (d.frais_financiers_detail as { taux_credit_provenance: string }).taux_credit_provenance === 'defaut';
    assert.equal(c.legende_hypothese, parDefaut ? LEGENDE_H : undefined, `calendrier — ${nom}`);
    for (const t of d.durees_supposees ?? []) assert.ok(t.includes(` ${MARQUE_H} (repère : `), t);
  }
  // Tout donné par l'utilisateur : ni marque ni légende.
  const tout = bilan({ ...E, cout_travaux_eur_m2_sdp: 1900, aleas_pct: 4, duree_acquisition_mois: 4, duree_permis_mois: 8, duree_purge_recours_mois: 3, duree_travaux_mois: 20, duree_commercialisation_mois: 18, taux_credit_pct: 5 });
  assert.ok(!nouveaux(tout).some((t) => t.includes(MARQUE_H)), nouveaux(tout).filter((t) => t.includes(MARQUE_H)).join(' | '));
  assert.equal((tout.cout_travaux as { legende_hypothese?: string }).legende_hypothese, undefined);
  assert.equal((tout.calendrier as { legende_hypothese?: string }).legende_hypothese, undefined);
  // Le libellé n'est écrit en dur dans aucun des deux modules (hors commentaires et hors la source d'origine remise à sourceBilanClient).
  for (const f of ['./hypothesesCout.ts', './bilan/calendrier.ts']) {
    const code = readFileSync(new URL(f, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\/\*\*.*?\*\//g, '')).join('\n');
    assert.ok(!/\[H\](?! défaut du moteur \()/.test(code), f);
  }
});

test('sourceBilanClient : toutes les origines des défauts du moteur sont dites sans vocabulaire du code', () => {
  for (const [cle, d] of Object.entries(DEFAUTS)) {
    const t = sourceBilanClient(`[H] défaut du moteur (${d.origine})`);
    assert.ok(!INTERNE.test(t), `${cle} : « ${t} »`);
    assert.ok(t.startsWith(`${MARQUE_H} `), `${cle} : « ${t} »`);
  }
});
