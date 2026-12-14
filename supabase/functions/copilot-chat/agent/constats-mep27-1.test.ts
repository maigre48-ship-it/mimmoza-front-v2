// supabase/functions/copilot-chat/agent/constats-mep27-1.test.ts
// =============================================================================
// CONSTATS-MEP27-1 (13/12/2026) — constats mineurs de la vérification de la MEP 27 d'essai (PLAN-MEP-27 § 4).
//   1. Prix du neuf strict (COPILOT_VARIANTES_PRIX_NEUF_STRICT) : le segment accepté suit le TYPE DU PROGRAMME
//      (collectif → appartements neufs ; individuel → maisons neuves ; mixte → les deux, dits séparément) ; sinon écarté et dit.
// Aucun réseau, base ni modèle. Données : fixtures de mep-27-interactions (synthèse RÉELLE d'Ascain, jeu DVF FICTIF
// « grande ville ») ; prix, coûts : nombres de TEST.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/constats-mep27-1.test.ts
// =============================================================================
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculerVariantesSourcees, lirePrixNeuf, prixNeufDansSortie, RAISON_PRIX_AUTRE_TYPE, RAISON_PRIX_HORS_NEUF, typeProgrammeDansSortie, type SortieDuTour,
} from './variantes-sources.ts';
import { etudeMarcheSegmentee } from '../../_shared/marche/etudeMarcheSegments.ts';
import { segmenterVentesDvf } from '../../_shared/marche/segmentsDvf.ts';
import { grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { filtreFonction, versVueDvf } from '../../_shared/marche/__fixtures__/vue-dvf.ts';

const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const SYN: SortieDuTour = { name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } };
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // TEST
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const STRICT = { choix_sans_bilan: false, prix_neuf_strict: true, mixite_dite: false };

/** Sortie de get_etude_marche segmentée (même construction que mep-27-interactions.test.ts). */
function etude(typeProjet: unknown, ventes = grandeVilleFictive()): { sortie: SortieDuTour; md: any } {
  const lignes = versVueDvf(ventes).filter(filtreFonction);
  const brut = { success: true, core: { dvf: { nb_transactions: lignes.length, prix_m2_median: 1, perimetre: 'commune',
    segments_dvf: segmenterVentesDvf(lignes, { perimetreLibelle: 'commune', periodeLibelle: '24 derniers mois' }) } } };
  const data = { marche_dvf: { nb_transactions: lignes.length, prix_m2_median: 1, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' } };
  const sortie: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: etudeMarcheSegmentee(data, brut, typeProjet) } };
  return { sortie, md: (sortie.output as any).data.marche_dvf };
}
const calc = (prix: number, sorties: SortieDuTour[], strict = true) => calculerVariantesSourcees({
  surface_terrain_m2: 1487, prix_vente_neuf_eur_m2: { valeur: prix, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
} as any, { sorties: [SYN, ...sorties, COUT], textes_utilisateur: [DEMANDE], ...(strict ? { essais_reels: STRICT } : {}) } as any) as any;
const valeurPrix = (r: any) => r.provenance.valeurs.find((v: any) => v.champ === 'prix_vente_neuf_eur_m2');
const ecartPrix = (r: any) => r.provenance.ecartees.find((v: any) => v.champ === 'prix_vente_neuf_eur_m2');
/** Sortie de get_dvf_comparables (selection_type, MARCHE-TYPE-1) — valeurs de TEST. */
const dvf = (typeProjet: string, typeRetenu: string, mediane: number, source = 'type_projet'): SortieDuTour => ({ name: 'get_dvf_comparables', output: { status: 'ok', source: 'dvf-comparables', data: {
  selection_type: { typeProjet, statut: 'ok', neuf: { segment: 'neuf', typeDemande: typeRetenu, typeRetenu, source, transactions: 14, mediane } },
} } });

Deno.test('CM27-1 · type du programme lu dans les sorties (prix_de_sortie_neuf.type_projet, selection_type.typeProjet)', () => {
  na.equal(typeProgrammeDansSortie(etude('individuel').sortie.output), 'individuel');
  na.equal(typeProgrammeDansSortie(etude('maisons').sortie.output), 'individuel');
  na.equal(typeProgrammeDansSortie(etude('mixte').sortie.output), 'mixte');
  na.equal(typeProgrammeDansSortie(etude(undefined).sortie.output), null);
  na.equal(typeProgrammeDansSortie(dvf('collectif', 'Appartement', 5555).output), 'collectif');
});

Deno.test('CM27-1 · programme INDIVIDUEL : le prix des appartements neufs (par_segment.neuf.Appartement) est écarté et dit ; constat reproduit sans le correctif', () => {
  const ind = etude('individuel');
  const appart = ind.md.par_segment.neuf.Appartement;
  na.deepEqual([appart.statut, appart.transactions >= 10], ['ok', true], 'fixture : 30 ventes d’appartements neufs');
  na.deepEqual(ind.md.prix_de_sortie_neuf.lignes.map((l: any) => [l.type, l.statut]), [['Maison', 'insuffisant']]);
  // Constat de la vérification : avec le type ignoré (règle « appartements neufs » d'avant), ce prix était accepté.
  na.equal(prixNeufDansSortie(ind.sortie.output, appart.mediane_eur_m2, null), true, 'constat : accepté si le type est ignoré');
  na.equal(prixNeufDansSortie(ind.sortie.output, appart.mediane_eur_m2), false, 'individuel : refusé');
  na.deepEqual(lirePrixNeuf(ind.sortie.output, appart.mediane_eur_m2, 'individuel'), { autre_type: 'Appartement' });
  const r = calc(appart.mediane_eur_m2, [ind.sortie]);
  const e = ecartPrix(r);
  na.ok(e?.raison.startsWith(RAISON_PRIX_AUTRE_TYPE), 'écarté comme prix d’un autre type');
  na.match(e.raison, /appartements neufs, alors que le programme est individuel \(prix accepté : maisons neuves\)/);
  na.equal(valeurPrix(r), undefined);
  for (const v of r.variantes) na.equal(v.bilan, null, `${v.code} : aucun bilan sur le prix des appartements`);
  na.match(r.question_validation, /maisons neuves/);
  na.doesNotMatch(r.question_validation, /\b\d[\d  ]*\s?€/, 'aucun prix proposé par le code');
  na.ok(r.contraintes_non_verifiees.some((c: string) => /Prix de vente du neuf : insuffisant — .*maisons neuves \(programme individuel/.test(c)));
  // get_dvf_comparables : appartements retenus en « autre_type » pour un individuel → refusé (déjà avant, inchangé).
  na.equal(prixNeufDansSortie(dvf('individuel', 'Appartement', 5555, 'autre_type').output, 5555), false);
});

Deno.test('CM27-1 · programme INDIVIDUEL : le prix des maisons neuves est accepté, et dit comme tel', () => {
  const s = dvf('individuel', 'Maison', 4321); // TEST
  na.equal(prixNeufDansSortie(s.output, 4321), true);
  na.equal(prixNeufDansSortie({ data: { type_projet: 'individuel', parType: { neuf: { Maison: { transactions: 40, mediane: 4321 } } } } }, 4321), true);
  const r = calc(4321, [s]);
  na.equal(ecartPrix(r), undefined);
  na.equal(valeurPrix(r)?.origine, 'lue_outil');
  na.match(valeurPrix(r).reference, /prix des maisons neuves \(programme individuel\)/);
  na.ok(r.variantes.some((v: any) => v.bilan?.ca_ht_eur > 0));
});

Deno.test('CM27-1 · programme COLLECTIF ou type inconnu : appartements neufs acceptés, maisons neuves refusées (règle d’ESSAIS-REELS-1)', () => {
  const col = etude('collectif');
  const p = col.md.prix_de_sortie_neuf.lignes[0].mediane_eur_m2;
  const r = calc(p, [col.sortie]);
  na.equal(valeurPrix(r)?.origine, 'lue_outil');
  na.equal(valeurPrix(r).reference, 'sortie de get_etude_marche', 'collectif : référence d’avant, inchangée');
  na.equal(prixNeufDansSortie({ data: { parType: { neuf: { Maison: { transactions: 40, mediane: 5555 } } } } }, 5555), false);
  const m = calc(4321, [dvf('collectif', 'Maison', 4321)]);
  na.ok(ecartPrix(m)?.raison.startsWith(RAISON_PRIX_AUTRE_TYPE));
  // Type inconnu : la ligne « Maison » de prix_de_sortie_neuf n'est plus acceptée (appartements neufs seulement).
  na.deepEqual(lirePrixNeuf({ marche_dvf: { prix_de_sortie_neuf: { type_projet: null, lignes: [{ type: 'Maison', statut: 'ok', transactions: 12, mediane_eur_m2: 4321 }] } } }, 4321, null), { autre_type: 'Maison' });
  const inc = calc(4321, [{ name: 'get_etude_marche', output: { status: 'ok', data: { marche_dvf: { prix_de_sortie_neuf: { type_projet: null, lignes: [{ type: 'Maison', statut: 'ok', transactions: 12, mediane_eur_m2: 4321 }] } } } } }]);
  na.ok(ecartPrix(inc)?.raison.startsWith(RAISON_PRIX_HORS_NEUF), 'type inconnu : raison d’ESSAIS-REELS-1');
});

Deno.test('CM27-1 · programme MIXTE : appartements ou maisons neufs acceptés, le segment retenu est dit, l’autre se dit séparément', () => {
  const mx = etude('mixte');
  const p = mx.md.par_segment.neuf.Appartement.mediane_eur_m2;
  const r = calc(p, [mx.sortie]);
  na.equal(valeurPrix(r)?.origine, 'lue_outil');
  na.match(valeurPrix(r).reference, /prix des appartements neufs \(programme mixte : appartements et maisons neufs dits séparément\)/);
  na.ok(r.contraintes_non_verifiees.some((c: string) => /^Programme mixte : le prix de vente retenu est celui des appartements neufs ; celui des maisons neuves se dit SÉPARÉMENT/.test(c)));
  // Valeur neuve SANS type (ni clé, ni champ) : refusée pour un mixte (impossible de la dire séparément).
  na.equal(lirePrixNeuf({ type_projet: 'mixte', prix_neuf: { transactions: 20, mediane: 5555 } }, 5555, 'mixte').segment, undefined);
});

Deno.test('CM27-1 · interrupteur ÉTEINT : sortie identique (le prix des appartements neufs reste accepté pour un individuel, comme avant)', () => {
  const ind = etude('individuel');
  const p = ind.md.par_segment.neuf.Appartement.mediane_eur_m2;
  const a = calc(p, [ind.sortie], false);
  const b = calculerVariantesSourcees({ surface_terrain_m2: 1487, prix_vente_neuf_eur_m2: { valeur: p, base: 'TTC', source: 'get_etude_marche' }, cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' } } as any,
    { sorties: [SYN, ind.sortie, COUT], textes_utilisateur: [DEMANDE], essais_reels: { choix_sans_bilan: false, prix_neuf_strict: false, mixite_dite: false } } as any);
  na.equal(JSON.stringify(b), JSON.stringify(a));
  na.equal(valeurPrix(a)?.origine, 'lue_outil');
  na.equal(valeurPrix(a).reference, 'sortie de get_etude_marche');
});
