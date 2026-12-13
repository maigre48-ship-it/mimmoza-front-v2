// supabase/functions/copilot-chat/agent/mep-27-interactions.test.ts
// =============================================================================
// MEP 27 — interactions entre les interrupteurs des branches fusionnées dans mep-27-essai (marche-etude-neuf-1,
// mixite-lls-1, garde-chiffres-1, fiche-document-1 ; finitions-affichage-1 n'a pas d'interrupteur). Chaque branche a testé
// son interrupteur seul ; ce fichier vérifie :
//   1. TOUS les nouveaux interrupteurs ÉTEINTS : sorties identiques à celles de mep-26-essai (empreintes calculées sur
//      mep-26-essai par __fixtures__/mep-27-interactions/sorties-eteintes.ts) ;
//   2. COPILOT_URBA_MIXITE + COPILOT_GARDE_CHIFFRES allumés ensemble sur Ascain : le « 60 % » lu au règlement (UC 2) et le
//      prix d'équilibre calculé par le moteur ne sont PAS signalés ; une fourchette inventée l'est ;
//   3. COPILOT_ETUDE_MARCHE_SEGMENTS + COPILOT_VARIANTES_PRIX_NEUF_STRICT allumés ensemble : le prix de sortie du neuf
//      (appartements neufs, ≥ 10 ventes) de get_etude_marche segmenté est accepté ; l'ancien, la médiane tous biens et un
//      neuf « insuffisant » sont écartés.
// Aucun réseau, base ni modèle, aucune dépense. Données : synthèse RÉELLE d'Ascain (banc), texte RÉEL d'UC 2, extrait
// DVF RÉEL d'Ascain, jeu DVF FICTIF « grande ville » (fixture existante) ; prix, coûts, foncier : nombres de TEST.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mep-27-interactions.test.ts
// =============================================================================
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { empreintes, NOUVEAUX_INTERRUPTEURS_MEP27, sortiesEteintes } from './__fixtures__/mep-27-interactions/sorties-eteintes.ts';
import { gardeChiffres, gardeChiffresActif } from './garde-chiffres.ts';
import { calculerVariantesSourcees, mixiteLlsActif, RAISON_PRIX_HORS_NEUF, type SortieDuTour } from './variantes-sources.ts';
import { bilanAvecMixite } from './mixite-bilan.ts';
import { ficheRelectureDocumentActif, urbaMixiteActif } from './mission-carte-reels.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { cadastreCacheActif, lectureCadastre } from '../../_shared/geo/cadastreCache.ts';
import { etudeMarcheSegmentee, outilEtudeMarcheAvecSegments, segmentsEtudeMarcheActifs } from '../../_shared/marche/etudeMarcheSegments.ts';
import { segmenterVentesDvf } from '../../_shared/marche/segmentsDvf.ts';
import { extraitReel } from '../../_shared/marche/__fixtures__/dvf-reel.ts';
import { grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { filtreFonction, versVueDvf, type LigneVueDvf } from '../../_shared/marche/__fixtures__/vue-dvf.ts';

const lireEnv = (k: string) => Deno.env.get(k);
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null }, lectureMixite: true }).mixite!;
const syn = (data: unknown): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const SYN_LUE = syn({ ...ASCAIN.synthese, mixite: MIXITE_UC2 });
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // TEST
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';

// ---------------------------------------------------------------------------------------------------------------------
// 1. Tous les nouveaux interrupteurs éteints = sorties de mep-26-essai
// ---------------------------------------------------------------------------------------------------------------------
Deno.test('MEP 27 · tous les nouveaux interrupteurs ÉTEINTS : aucun ne s’allume, et les sorties sont celles de mep-26-essai (12 empreintes)', async () => {
  const garde: Record<string, string | undefined> = {};
  for (const k of NOUVEAUX_INTERRUPTEURS_MEP27) { garde[k] = Deno.env.get(k); Deno.env.delete(k); }
  try {
    na.equal(segmentsEtudeMarcheActifs(lireEnv), false);
    na.equal(mixiteLlsActif(lireEnv), false);
    na.equal(urbaMixiteActif(), false);
    na.equal(gardeChiffresActif(), false);
    na.equal(cadastreCacheActif(), false);
    na.equal(ficheRelectureDocumentActif(), false);
    // Schéma de get_etude_marche : même objet (les goldens du registre le figent aussi).
    const def = { name: 'get_etude_marche', description: 'x', input_schema: { type: 'object', properties: {} } };
    na.equal(outilEtudeMarcheAvecSegments(def, lireEnv), def);
    // Cadastre sans magasin : chaque lecture passe telle quelle.
    let n = 0;
    const lu = { echec: null, point: [1, 2] };
    na.equal(await lectureCadastre('centroide', '64065000AP0350', async () => { n++; return lu; }, () => true), lu);
    await lectureCadastre('centroide', '64065000AP0350', async () => { n++; return lu; }, () => true);
    na.equal(n, 2, 'éteint : aucune lecture mise en cache');
    // Sorties : celles de mep-26-essai, avec un M03 qui porterait la VRAIE règle de mixité d'UC 2 (ignorée éteint).
    const reference = JSON.parse(readFileSync(new URL('./__fixtures__/mep-27-interactions/eteint-mep26.json', import.meta.url), 'utf8')).empreintes;
    const actuelles = empreintes(await sortiesEteintes(MIXITE_UC2));
    na.deepEqual(Object.keys(actuelles), Object.keys(reference));
    for (const k of Object.keys(reference)) na.deepEqual(actuelles[k], reference[k], `${k} : sortie différente de mep-26-essai`);
  } finally {
    for (const k of NOUVEAUX_INTERRUPTEURS_MEP27) if (garde[k] !== undefined) Deno.env.set(k, garde[k]!);
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// 2. COPILOT_URBA_MIXITE + COPILOT_GARDE_CHIFFRES sur Ascain
// ---------------------------------------------------------------------------------------------------------------------
const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100 }; // TEST
const MESSAGES = [{ role: 'user', content: 'Fais le bilan du programme de 16 logements.' }];
const fr = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

Deno.test('MEP 27 · mixité + garde des chiffres allumées ensemble (Ascain) : le 60 % lu au règlement n’est pas signalé, une fourchette inventée l’est', async () => {
  na.equal(MIXITE_UC2.statut, 'extraite');
  na.equal(MIXITE_UC2.part_pct, 60);
  // Tour du chat, mixité allumée : synthèse d'urbanisme (règle lue), puis calculer_bilan_financier entouré par bilanAvecMixite
  // (la part de 30 % passée par le modèle est remplacée par les 60 % lus), comme dans la boucle des outils d'index.ts.
  const bilan: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16, part_lls_pct: 30 }, { sorties: [SYN_LUE], textes_utilisateur: [MESSAGES[0].content] }, (i) => calculateChatBilan(i, null, {}) as any);
  na.equal(bilan.data.programme.logements_lls, 10);
  const equilibre = bilan.data.bloquant_lls?.prix_lls_equilibre_m2_ht_eur;
  na.equal(typeof equilibre, 'number', 'prix d’équilibre calculé par le moteur');
  // Réponse rédigée par le modèle : reprend la règle lue et le prix d'équilibre, et INVENTE une fourchette de prix bailleur.
  const texte = [
    'La règle UC 2 impose 60 % de logements sociaux dès 4 logements : 10 logements sociaux sur 16, arrondis à l’entier supérieur.',
    `Le prix d’équilibre calculé est de ${fr(equilibre)} € HT/m² SHAB.`,
    'Les bailleurs sociaux paient souvent entre 1 800 et 2 200 € HT/m² SHAB dans le secteur.',
  ].join('\n');
  // Sorties du tour telles que la garde les lit (toolCallsLog) : la synthèse et le bilan entouré.
  const g = gardeChiffres({ texteModele: texte, sortiesOutils: [{ output: SYN_LUE.output }, { output: bilan }], messages: MESSAGES });
  na.deepEqual(g.sansSource, ['entre 1 800 et 2 200 € HT/m² SHAB'], 'seule la fourchette inventée est signalée');
  na.equal(g.abstention, false);
  na.match(g.avis, /Contrôle Mimmoza : le chiffre « entre 1 800 et 2 200 € HT\/m² SHAB » n'a pas de source dans cette réponse/);
  // Contre-épreuves : le 60 % est sourcé par la RÈGLE LUE seule, et par le bilan entouré seul ; sans aucune source, signalé.
  const seul = (sorties: unknown[]) => gardeChiffres({ texteModele: texte, sortiesOutils: sorties.map((output) => ({ output })), messages: MESSAGES }).sansSource;
  na.equal(seul([{ status: 'ok', data: { mixite: MIXITE_UC2 } }]).includes('60 %'), false, 'règle de mixité lue');
  na.equal(seul([bilan]).includes('60 %'), false, 'texte mixite_sociale du bilan');
  na.ok(seul([]).includes('60 %'), 'sans source : le 60 % serait signalé');
  // Les variantes de la même conversation (comparer_trois_programmes, mixité allumée) n'introduisent aucun chiffre signalé
  // de plus : leur sortie sert de source au même titre.
  const variantes = calculerVariantesSourcees({
    surface_terrain_m2: 1487, prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'utilisateur' },
    cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' }, foncier_eur: { valeur: 300000, source: 'utilisateur' },
  } as any, { sorties: [SYN_LUE, COUT], textes_utilisateur: [DEMANDE, 'Le terrain est à 300 000 €, prix de sortie 4 931 € TTC le m².'], mixite_lls: true } as any) as any;
  na.match(variantes.question_validation, /mixité lue au règlement, Article UC 2, p\. 27/);
  const g2 = gardeChiffres({ texteModele: texte, sortiesOutils: [{ output: SYN_LUE.output }, { output: { status: 'ok', data: variantes } }, { output: bilan }], messages: MESSAGES });
  na.deepEqual(g2.sansSource, ['entre 1 800 et 2 200 € HT/m² SHAB']);
});

// ---------------------------------------------------------------------------------------------------------------------
// 3. COPILOT_ETUDE_MARCHE_SEGMENTS + COPILOT_VARIANTES_PRIX_NEUF_STRICT
// ---------------------------------------------------------------------------------------------------------------------
const mediane = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Sortie de get_etude_marche (toolEtudeMarche), segments allumés : données d'avant passées par etudeMarcheSegmentee. */
function etudeSegmentee(lignes: LigneVueDvf[], avecSegments: boolean, typeProjet: unknown) {
  const tous = Math.round(mediane(lignes.map((l) => l.prix_m2 as number)));
  const brut = { success: true, core: { dvf: { nb_transactions: lignes.length, prix_m2_median: tous, perimetre: 'commune',
    ...(avecSegments ? { segments_dvf: segmenterVentesDvf(lignes, { perimetreLibelle: 'commune', periodeLibelle: '24 derniers mois' }) } : {}) } } };
  const data = { marche_dvf: { nb_transactions: lignes.length, prix_m2_median: tous, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' },
    constats: [{ type: 'neutral', categorie: 'dvf', message: `${lignes.length} transactions DVF - Prix médian : ${tous} €/m²` }] };
  const sortie: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: etudeMarcheSegmentee(data, brut, typeProjet) } };
  return { sortie, tous, md: (sortie.output as any).data.marche_dvf };
}
const variantes = (prix: number, etude: SortieDuTour, strict: boolean) => calculerVariantesSourcees({
  surface_terrain_m2: 1487, prix_vente_neuf_eur_m2: { valeur: prix, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
} as any, { sorties: [syn(ASCAIN.synthese), etude, COUT], textes_utilisateur: [DEMANDE], essais_reels: { choix_sans_bilan: false, prix_neuf_strict: strict, mixite_dite: false } } as any) as any;
const valeurPrix = (r: any) => r.provenance.valeurs.find((v: any) => v.champ === 'prix_vente_neuf_eur_m2');
const ecartPrix = (r: any) => r.provenance.ecartees.find((v: any) => v.champ === 'prix_vente_neuf_eur_m2');

Deno.test('MEP 27 · segments du marché + prix du neuf strict allumés ensemble : le prix de sortie des appartements neufs est accepté ; ancien, tous biens et neuf insuffisant écartés', () => {
  // Grande ville FICTIVE, programme collectif : 30 ventes d'appartements neufs → prix de sortie « ok ».
  const gv = etudeSegmentee(versVueDvf(grandeVilleFictive()).filter(filtreFonction), true, 'collectif');
  na.equal(gv.md.segments, 'separes');
  const ligne = gv.md.prix_de_sortie_neuf.lignes[0];
  na.deepEqual([ligne.type, ligne.statut], ['Appartement', 'ok']);
  na.ok(ligne.transactions >= 10);
  const neuf = variantes(ligne.mediane_eur_m2, gv.sortie, true);
  na.equal(valeurPrix(neuf)?.origine, 'lue_outil', 'prix de sortie du neuf de get_etude_marche segmenté accepté');
  na.equal(ecartPrix(neuf), undefined);
  na.ok(neuf.variantes.some((v: any) => v.bilan?.ca_ht_eur > 0), 'bilans calculés sur le prix du neuf');
  // Médiane de l'ANCIEN (appartements) de la même sortie : refusée comme prix du neuf.
  const ancien = gv.md.par_segment.ancien.Appartement.mediane_eur_m2;
  na.equal(typeof ancien, 'number');
  const rAncien = variantes(ancien, gv.sortie, true);
  na.ok(ecartPrix(rAncien)?.raison.startsWith(RAISON_PRIX_HORS_NEUF), 'ancien écarté');
  for (const v of rAncien.variantes) na.equal(v.bilan, null);
  // Médiane TOUS BIENS : retirée de la sortie segmentée ; passée par le modèle, elle est écartée.
  na.equal(JSON.stringify(gv.sortie.output).includes(String(gv.tous)), false, 'médiane tous biens absente de la sortie segmentée');
  na.ok(ecartPrix(variantes(gv.tous, gv.sortie, true)), 'tous biens écarté');

  // Ascain RÉEL : aucune vente d'appartement neuf avec surface → « insuffisant », sans chiffre ; la médiane tous biens de
  // production (4 931 €/m², valeur de TEST ici) passée par le modèle est écartée, aucun bilan, question sur le neuf.
  const asc = etudeSegmentee(versVueDvf(extraitReel('ascain-64065-extrait.csv')).filter(filtreFonction), true, 'collectif');
  na.deepEqual(asc.md.prix_de_sortie_neuf.lignes.map((l: any) => [l.type, l.statut]), [['Appartement', 'insuffisant']]);
  const rAsc = variantes(4931, asc.sortie, true);
  na.ok(ecartPrix(rAsc), '4 931 écarté');
  for (const v of rAsc.variantes) na.equal(v.bilan, null, `${v.code} : aucun bilan sans prix du neuf`);
  na.match(rAsc.question_validation, /neufs/i, 'question sur le prix du neuf');
  na.doesNotMatch(rAsc.question_validation, /\b\d[\d  ]*\s?€/, 'aucun prix proposé par le code');

  // market-study pas encore redéployée (segments « non_disponible ») : la médiane tous biens, renommée « contexte
  // seulement », reste refusée comme prix du neuf par le mode strict.
  const nd = etudeSegmentee(versVueDvf(grandeVilleFictive()).filter(filtreFonction), false, 'collectif');
  na.equal(nd.md.segments, 'non_disponible');
  na.equal(nd.md.tous_biens.prix_m2_median_tous_biens, nd.tous);
  na.ok(ecartPrix(variantes(nd.tous, nd.sortie, true)), 'non_disponible : tous biens écarté');
});
