// supabase/functions/_shared/marche/etudeMarcheSegments.test.ts — MARCHE-ETUDE-NEUF-1
// get_etude_marche segmenté : interrupteur, schéma, prix de sortie du neuf (type du projet), « insuffisant » sans chiffre,
// selection_type de MARCHE-TYPE-1 réutilisée, médiane tous biens jamais relayée comme prix quand les segments existent.
// Données : extrait RÉEL d'Ascain et jeu FICTIF de la grande ville (fixtures existantes). Aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSIGNE_PRIX_DE_SORTIE, etudeMarcheSegmentee, outilEtudeMarcheAvecSegments, segmentsEtudeMarcheActifs,
} from './etudeMarcheSegments.ts';
import { segmenterVentesDvf } from './segmentsDvf.ts';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { grandeVilleFictive } from './__fixtures__/dvf-fictif.ts';
import { filtreFonction, versVueDvf, type LigneVueDvf } from './__fixtures__/vue-dvf.ts';

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Réponse de market-study (partie DVF) et données relayées AVANT ce lot (summarizeMarketStudy), depuis des lignes de la vue. */
function etude(lignes: LigneVueDvf[], avecSegments: boolean) {
  const tous = Math.round(median(lignes.map((l) => l.prix_m2 as number)));
  const dvf = {
    nb_transactions: lignes.length, prix_m2_median: tous, prix_m2_moyen: null, evolution_prix_pct: 3.1, perimetre: 'commune',
    perimetre_label: 'commune 64065', nb_transactions_plafonne: false,
    ...(avecSegments ? { segments_dvf: segmenterVentesDvf(lignes, { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' }) } : {}),
  };
  const data = {
    scores: { offre: 60 },
    marche_dvf: { nb_transactions: lignes.length, prix_m2_median: tous, evolution_prix_pct: 3.1, perimetre: 'commune', perimetre_label: 'commune 64065', nb_transactions_plafonne: false, segments: 'neuf_et_ancien_melanges' },
    constats: [{ type: 'neutral', categorie: 'dvf', message: `${lignes.length} transactions DVF - Prix médian : ${tous} €/m²` }, { type: 'positive', categorie: 'marche', message: 'Marché locatif tendu' }],
  };
  return { brut: { success: true, core: { dvf } }, data, tous };
}
const ascain = () => versVueDvf(extraitReel('ascain-64065-extrait.csv')).filter(filtreFonction);
const gv = () => versVueDvf(grandeVilleFictive()).filter(filtreFonction);

test('interrupteur : seule la valeur « actif » allume ; éteint → MÊME définition de l’outil (même objet)', () => {
  const def = { name: 'get_etude_marche', description: 'x', input_schema: { type: 'object', properties: { city: { type: 'string' } } } };
  for (const v of [undefined, '', 'oui', 'desactive', 'ACTIF']) {
    assert.equal(segmentsEtudeMarcheActifs(() => v), false, String(v));
    assert.equal(outilEtudeMarcheAvecSegments(def, () => v), def);
  }
  const on = outilEtudeMarcheAvecSegments(def, () => 'actif') as any;
  assert.notEqual(on, def);
  assert.deepEqual(on.input_schema.properties.typeProjet.enum, ['collectif', 'individuel', 'mixte']);
  assert.match(on.description, /prix_de_sortie_neuf, jamais une médiane tous biens/);
  assert.deepEqual(Object.keys(def.input_schema.properties), ['city'], 'définition d’origine non modifiée');
});

test('Ascain RÉEL, collectif : neuf « insuffisant » (0 vente VEFA), aucun chiffre de prix de sortie, a_faire = get_dvf_comparables ou saisie', () => {
  const { brut, data, tous } = etude(ascain(), true);
  const d: any = etudeMarcheSegmentee(data, brut, 'collectif');
  const m = d.marche_dvf;
  assert.equal(m.segments, 'separes');
  assert.deepEqual(m.prix_de_sortie_neuf.lignes.map((l: any) => [l.type, l.statut, l.transactions]), [['Appartement', 'insuffisant', 0]]);
  const l = m.prix_de_sortie_neuf.lignes[0];
  assert.equal('mediane_eur_m2' in l, false);
  assert.match(l.a_faire, /get_dvf_comparables \(typeProjet='collectif'\) sur un périmètre plus large/);
  assert.match(l.a_faire, /saisie du prix de vente du neuf par l’utilisateur/);
  assert.match(l.a_faire, /AUCUN chiffre de mémoire/);
  assert.equal(m.par_segment.neuf.Appartement.statut, 'insuffisant');
  assert.equal(m.par_segment.neuf.Appartement.mediane_eur_m2, null);
  assert.equal(m.par_segment.ancien.Appartement.statut, 'ok');
  assert.ok(m.par_segment.ancien.Appartement.q1_eur_m2 <= m.par_segment.ancien.Appartement.mediane_eur_m2);
  // La médiane tous biens n'est plus relayée : ni dans le bloc, ni dans les constats.
  assert.equal(JSON.stringify(d).includes(String(tous)), false, `médiane tous biens ${tous} encore présente`);
  assert.equal(m.tous_biens.segments, 'neuf_et_ancien_melanges');
  assert.equal('prix_m2_median_tous_biens' in m.tous_biens, false);
  assert.deepEqual(d.constats.map((c: any) => c.categorie), ['marche']);
  // MARCHE-TYPE-1 réutilisée : neuf « insuffisant », ancien des appartements retenu.
  assert.equal(m.selection_type.typeProjet, 'collectif');
  assert.equal(m.selection_type.neuf.source, 'insuffisant');
  assert.equal(m.selection_type.ancien.source, 'type_projet');
  assert.equal(m.consigne_prix_de_sortie, CONSIGNE_PRIX_DE_SORTIE);
  assert.match(m.consigne_prix_de_sortie, /jamais un chiffre de mémoire/);
});

test('grande ville FICTIVE, collectif : prix de sortie = médiane des appartements NEUFS (VEFA), avec ventes, quartiles, périmètre, période', () => {
  const { brut, data } = etude(gv(), true);
  const m: any = (etudeMarcheSegmentee(data, brut, 'collectif') as any).marche_dvf;
  const l = m.prix_de_sortie_neuf.lignes[0];
  assert.equal(l.statut, 'ok');
  assert.equal(l.type, 'Appartement');
  assert.equal(l.mediane_eur_m2, m.par_segment.neuf.Appartement.mediane_eur_m2);
  assert.notEqual(l.mediane_eur_m2, m.par_segment.ancien.Appartement.mediane_eur_m2);
  assert.ok(l.q1_eur_m2 <= l.mediane_eur_m2 && l.mediane_eur_m2 <= l.q3_eur_m2);
  assert.equal(l.perimetre, 'commune 64065');
  assert.equal(l.periode, '24 derniers mois');
  assert.match(l.a_citer, /^médiane des ventes d’appartements neufs \(VEFA\), DVF, commune 64065, 24 derniers mois, \d+ ventes$/);
  assert.equal(m.selection_type.neuf.source, 'type_projet');
});

test('individuel (« maisons ») : maisons neuves ; mixte : deux lignes séparées ; type inconnu : deux lignes + note, rien de choisi', () => {
  const { brut, data } = etude(gv(), true);
  const ind: any = (etudeMarcheSegmentee(data, brut, 'maisons') as any).marche_dvf;
  assert.deepEqual(ind.prix_de_sortie_neuf.lignes.map((l: any) => [l.type, l.statut]), [['Maison', 'insuffisant']]);
  const mix: any = (etudeMarcheSegmentee(data, brut, 'mixte') as any).marche_dvf;
  assert.deepEqual(mix.prix_de_sortie_neuf.lignes.map((l: any) => [l.type, l.statut]), [['Appartement', 'ok'], ['Maison', 'insuffisant']]);
  assert.match(mix.selection_type.message, /SÉPARÉMENT/);
  const inc: any = (etudeMarcheSegmentee(data, brut, undefined) as any).marche_dvf;
  assert.equal(inc.prix_de_sortie_neuf.type_projet, null);
  assert.equal(inc.prix_de_sortie_neuf.lignes.length, 2);
  assert.match(inc.prix_de_sortie_neuf.note_type, /Ne choisis pas à la place de l’utilisateur/);
  assert.equal('selection_type' in inc, false);
});

test('fonction pas encore redéployée (pas de segments_dvf) : « non_disponible », médiane tous biens renommée et marquée contexte', () => {
  const { brut, data, tous } = etude(ascain(), false);
  const m: any = (etudeMarcheSegmentee(data, brut, 'collectif') as any).marche_dvf;
  assert.equal(m.segments, 'non_disponible');
  assert.equal(m.par_segment, null);
  assert.equal(m.prix_de_sortie_neuf.lignes[0].statut, 'non_disponible');
  assert.equal(m.tous_biens.prix_m2_median_tous_biens, tous);
  assert.match(m.tous_biens.usage, /jamais un prix de sortie/);
  assert.equal('prix_m2_median' in m, false);
  assert.equal(m.selection_type.statut, 'non_disponible');
});

test('sans bloc DVF : données inchangées (même objet)', () => {
  const data = { scores: {} } as any;
  assert.equal(etudeMarcheSegmentee(data, {}, 'collectif'), data);
  assert.equal(etudeMarcheSegmentee(undefined, {}, 'collectif'), undefined);
});
