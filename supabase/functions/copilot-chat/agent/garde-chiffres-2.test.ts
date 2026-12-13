// supabase/functions/copilot-chat/agent/garde-chiffres-2.test.ts
// GARDE-CHIFFRES-2 (13/12/2026) — rapprochement des chiffres par VALEUR et par NATURE (libellé), sous-interrupteur
// COPILOT_GARDE_CHIFFRES_LIBELLE (ÉTEINT par défaut, sans effet si COPILOT_GARDE_CHIFFRES est éteint).
// Rejeux SANS MODÈLE ni réseau : réponse réelle de l'essai d'Ascain du 13/12 (fixture de GARDE-CHIFFRES-1), sorties
// d'outils reconstituées comme dans garde-chiffres-1.test.ts (synthèse d'Ascain du banc, moteur réel des trois programmes ;
// marché, coûts et logements sociaux : valeurs de TEST reprises du texte de l'essai).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chiffresAControler, chiffresSansSource, gardeChiffres, propre } from './garde-chiffres.ts';
import {
  FAMILLES, familleEn, gardeChiffresLibelleActif, INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE, natureDuChiffre, occurrencesDesSources,
} from './garde-chiffres-libelle.ts';
import { calculerVariantesSourcees, type SortieDuTour } from './variantes-sources.ts';

const TEXTE_ASCAIN = readFileSync(new URL('./__fixtures__/garde-chiffres-1/ascain-essai-1.txt', import.meta.url), 'utf8');
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const synthese: SortieDuTour = { name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } };
const etude: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' } } } };
const cout: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } };
const lls: SortieDuTour = { name: 'get_besoin_logements_sociaux', output: { status: 'ok', source: 'besoin-logements-sociaux', data: { taux_lls_pct: 9.59, taux_cible_pct: 25, deficit_logements: 358 } } };
// Comme dans l'essai : l'assistant PROPOSE 60 % de LLS (venu de la mémoire du projet) ; le code l'écarte (aucun outil de
// lecture ne la porte) et la redit dans « valeurs écartées ».
const ENTREE: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};
const comparer = { name: 'comparer_trois_programmes', output: { status: 'ok', data: calculerVariantesSourcees(ENTREE, { sorties: [synthese, etude, cout], textes_utilisateur: [DEMANDE] }) } };
const SORTIES = [synthese, etude, cout, lls, comparer].map((s) => ({ output: s.output }));
const MESSAGES = [{ role: 'user', content: DEMANDE }];
const garde = (texte: string, libelle?: boolean, sorties = SORTIES) => gardeChiffres({ texteModele: texte, sortiesOutils: sorties, messages: MESSAGES, libelle });
const lit = (env: Record<string, string>) => (k: string) => env[k];

Deno.test('GC2 — sous-interrupteur : « actif » exact, et seulement si la garde elle-même est allumée', () => {
  na.equal(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE, 'COPILOT_GARDE_CHIFFRES_LIBELLE');
  na.equal(gardeChiffresLibelleActif(lit({})), false);
  na.equal(gardeChiffresLibelleActif(lit({ COPILOT_GARDE_CHIFFRES_LIBELLE: 'actif' })), false, 'garde éteinte : sans effet');
  na.equal(gardeChiffresLibelleActif(lit({ COPILOT_GARDE_CHIFFRES: 'actif', COPILOT_GARDE_CHIFFRES_LIBELLE: 'Actif' })), false);
  na.equal(gardeChiffresLibelleActif(lit({ COPILOT_GARDE_CHIFFRES: 'actif' })), false);
  na.equal(gardeChiffresLibelleActif(lit({ COPILOT_GARDE_CHIFFRES: 'actif', COPILOT_GARDE_CHIFFRES_LIBELLE: 'actif' })), true);
  // index.ts n'est pas touché : gardeChiffres lit le sous-interrupteur lui-même.
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.equal(/LIBELLE|garde-chiffres-libelle/.test(src), false);
});

Deno.test('GC2 — éteint : sortie IDENTIQUE à GARDE-CHIFFRES-1 (essai Ascain, interrupteur lu dans l’environnement)', () => {
  const v1 = garde(TEXTE_ASCAIN, false);
  na.deepEqual(v1.sansSource, ['6 000–7 000 €/m² SHAB']);
  na.equal(v1.avis, '\n\n_[Contrôle Mimmoza : le chiffre « 6 000–7 000 €/m² SHAB » n\'a pas de source dans cette réponse : ne pas le retenir sans vérification.]_');
  const avant = { g: Deno.env.get('COPILOT_GARDE_CHIFFRES'), l: Deno.env.get(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE) };
  try {
    Deno.env.delete('COPILOT_GARDE_CHIFFRES'); Deno.env.set(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE, 'actif');
    na.deepEqual(garde(TEXTE_ASCAIN), v1, 'sous-interrupteur seul : sans effet');
    Deno.env.set('COPILOT_GARDE_CHIFFRES', 'actif'); Deno.env.delete(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE);
    na.deepEqual(garde(TEXTE_ASCAIN), v1, 'garde seule : version 1');
    Deno.env.set(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE, 'actif');
    na.deepEqual(garde(TEXTE_ASCAIN), garde(TEXTE_ASCAIN, true), 'les deux : version 2');
  } finally {
    if (avant.g === undefined) Deno.env.delete('COPILOT_GARDE_CHIFFRES'); else Deno.env.set('COPILOT_GARDE_CHIFFRES', avant.g);
    if (avant.l === undefined) Deno.env.delete(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE); else Deno.env.set(INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE, avant.l);
  }
  // Sur des sources sans aucun libellé, la version 2 ne signale rien de plus que la version 1.
  for (const t of ['Marge 12 %, CA 2 318 k€, prix de vente 4 931 €/m².', 'LLS 60 % ; emprise 40 %.']) {
    na.deepEqual(chiffresSansSource(t, ['[12, 2317620, 4931.27, 60, 40]'], { libelle: true }).map((c) => c.texte), chiffresSansSource(t, ['[12, 2317620, 4931.27, 60, 40]']).map((c) => c.texte), t);
  }
});

Deno.test('GC2 (essai Ascain) — « 60 % LLS » venu de la mémoire est signalé ; les 9 chiffres sourcés ne le sont pas', () => {
  const g = garde(TEXTE_ASCAIN, true);
  na.deepEqual(g.sansSource, ['6 000–7 000 €/m² SHAB', '60 % (LLS / logements sociaux)']);
  na.equal(g.avis, '\n\n_[Contrôle Mimmoza : les chiffres « 6 000–7 000 €/m² SHAB » et « 60 % » (LLS / logements sociaux) n\'ont pas de source dans cette réponse : ne pas les retenir sans vérification.]_');
  // Nature lue pour chaque occurrence de « 60 % » dans le texte du modèle.
  const t = propre(TEXTE_ASCAIN);
  const soixante = chiffresAControler(TEXTE_ASCAIN).find((c) => c.texte === '60 %')!;
  na.deepEqual(soixante.occurrences!.map(([a, b]) => { const n = natureDuChiffre(t, a, b); return `${n.famille?.id ?? '-'}${n.nie ? ' (non appliquée)' : ''}`; }),
    ['sdp_plafond', 'espaces_libres', 'lls (non appliquée)', 'lls']);
  // Contre-épreuve 1 : si le texte dit seulement la part NON appliquée (« n'a pas pu être intégrée »), la mention
  // « écartée » de l'outil la source bien — pas de note.
  const sansAffirmation = TEXTE_ASCAIN.replace(/Mixité sociale 60 % LLS confirmée[^\n]*\n/, '');
  na.deepEqual(garde(sansAffirmation, true).sansSource, ['6 000–7 000 €/m² SHAB']);
  // Contre-épreuve 2 : part LUE au règlement par un outil (même valeur, même nature) — pas de note.
  const lue = { output: { status: 'ok', data: { mixite_sociale: { part_logements_sociaux_pct: 60, article: 'UC 2', page: 24 } } } };
  na.deepEqual(garde(TEXTE_ASCAIN, true, [...SORTIES, lue]).sansSource, ['6 000–7 000 €/m² SHAB']);
  // Limite (prudence demandée) : un « 60 % » SANS libellé reconnaissable dans une sortie d'outil suffit à sourcer.
  const nu = { output: { status: 'ok', data: { valeurs: '60 %' } } };
  na.deepEqual(garde(TEXTE_ASCAIN, true, [...SORTIES, nu]).sansSource, ['6 000–7 000 €/m² SHAB']);
});

Deno.test('GC2 — table des familles : petite, explicite ; prose et clés JSON ; libellés ambigus exclus', () => {
  na.ok(FAMILLES.length <= 16, 'table courte');
  na.equal(new Set(FAMILLES.map((f) => f.id)).size, FAMILLES.length);
  const fam = (texte: string, cible: string) => { const a = texte.indexOf(cible); return familleEn(texte, a, a + cible.length)?.id ?? null; };
  const cas: Array<[string, string, string | null]> = [
    ['La mixité sociale à 60 % LLS', '60 %', 'lls'],
    ['au moins 30 % de logements locatifs sociaux', '30 %', 'lls'],
    ['{"part_lls_pct":60,"seuil":4}', '60', 'lls'],
    ['Prix de vente du neuf : 5 500 € TTC le m²', '5 500 €', 'prix_vente'],
    ['{"prix_m2_median":4931}', '4931', 'prix_vente'],
    ['Charge foncière admissible : 167 076 €', '167 076 €', 'charge_fonciere'],
    ['Prix d’acquisition du terrain : 900000 €', '900000 €', 'charge_fonciere'],
    ['marge sur CA 12,4 %', '12,4 %', 'marge'],
    ['Emprise au sol (CES) : 40 %', '40 %', 'emprise_ces'],
    ['{"emprise_sol_max_pct":40}', '40', 'emprise_ces'],
    ['hauteur maximale 7 m à l’égout', '7 m', 'hauteur'],
    ['TVA 272 708 €', '272 708 €', 'tva'],
    ['CA HT estimé 2 318 k€', '2 318 k€', 'ca'],
    ['Coût des travaux : 2 145 €/m² SDP', '2 145 €/m²', 'cout_travaux'],
    ['{"base_travaux_eur":2248000,"cout_eur_m2_sdp":1873.33}', '1873.33', 'cout_travaux'],
    ['≈ 960 m² de surface de plancher', '960 m²', 'sdp_plafond'],
    ['SDP 714 m² (60 % du plafond)', '60 %', 'sdp_plafond'],
    ['Espaces libres | 1 130 m² (76 %) | 1 011 m² (68 %) |', '68 %', 'espaces_libres'],
    ['loyer de 900 € par mois', '900 €', 'loyer'],
    ['frais de notaire 7,5 %', '7,5 %', 'frais_acquisition'],
    ['notaire 7,5 %, MOE 10 %, BET 3 %', '10 %', 'frais_honoraires'],
    ['Taux communal de la taxe d’aménagement : 5 %', '5 %', 'taxes'],
    // Ambigus ou sans libellé : aucune famille (la version 1 s'applique).
    ['entrent dans le plafond de 10 000 € des niches', '10 000 €', null],
    ['plafond prudent 20 %', '20 %', null],
    ['Le chiffre retenu est 4 200 €.', '4 200 €', null],
  ];
  for (const [texte, cible, attendu] of cas) na.equal(fam(texte, cible), attendu, texte);
  // Après une virgule, le libellé appartient à l'élément suivant.
  na.equal(fam('Sdp 350 m², prix 5 500 €/m², foncier 500 100 €', '5 500 €/m²'), 'prix_vente');
  // Tableau : l'en-tête de ligne prime sur ce qui suit le chiffre dans la cellule.
  na.equal(fam('| Charge foncière max. HT | 1 089 913 € *(351 €/m² SDP)* |', '1 089 913 €'), 'charge_fonciere');
});

Deno.test('GC2 — sources : identifiants exclus, unité écrite respectée, valeurs écartées par le code jamais affirmatives', () => {
  const occ = (s: string) => occurrencesDesSources([s]).map((o) => `${o.valeur}|${o.famille ?? '-'}|${o.genre ?? '?'}|${o.ecartee ? 'écartée' : 'ok'}`);
  na.deepEqual(occ('{"id":"2eae359e0229dddf325c60f5","code":"M18","zone":"UC2a"}'), []);
  na.deepEqual(occ('une place pour 60 m² de plancher'), ['60|-|surface|ok']);
  na.deepEqual(occ('{"champ":"mixite_sociale","valeur_proposee":"60 %","raison":"non lue"}'), ['60|-|pourcent|écartée']);
  na.deepEqual(occ('**Valeurs proposées par l’assistant et écartées par le code**\n- Mixité sociale (part de logements sociaux) 60 % : non retrouvée'), ['60|lls|pourcent|écartée']);
  na.deepEqual(occ('[60,80,100]'), ['60.8|-|?|ok', '60|-|?|ok', '80|-|?|ok', '100|-|?|ok']);
  // « 60 m² » ne source pas « 60 % LLS » ; « 60 % » écarté non plus ; un « 60 » nu, si (prudence).
  const r = (src: string) => chiffresSansSource('Mixité sociale 60 % LLS.', [src], { libelle: true }).map((c) => `${c.texte} (${c.libelle})`);
  na.deepEqual(r('une place pour 60 m² de plancher'), ['60 % (LLS / logements sociaux)']);
  na.deepEqual(r('{"valeur_proposee":"60 %"}'), ['60 % (LLS / logements sociaux)']);
  na.deepEqual(r('{"espaces_libres_pct":60}'), ['60 % (LLS / logements sociaux)']);
  na.deepEqual(r('{"part_lls_pct":60}'), []);
  na.deepEqual(r('{"ratio":60}'), []);
  // La version 1 trouvait la valeur dans chacun de ces cas.
  for (const s of ['une place pour 60 m² de plancher', '{"valeur_proposee":"60 %"}', '{"espaces_libres_pct":60}']) na.deepEqual(chiffresSansSource('Mixité sociale 60 % LLS.', [s]), []);
});

Deno.test('GC2 — formats de la version 1 conservés quand la nature concorde (k€, fraction, arrondi écrit)', () => {
  const src = [JSON.stringify({ ca_ht_eur: 2317620, taux_lls: 0.0959, prix_m2_median: 4931.27, cout_travaux_ht: 3320485, sdp_m2: 1012.4 })];
  for (const t of ['CA 2 318 k€.', 'Taux de LLS 9,59 %.', 'Médiane 4 931 €/m².', 'Coût des travaux 3,32 M€ HT.', 'Prix médian environ 5 000 €/m².', 'SDP environ 1 012 m²']) {
    na.deepEqual(chiffresSansSource(t, src, { libelle: true }).map((c) => c.texte), [], t);
  }
  // Même valeur, autre nature : signalé.
  na.deepEqual(chiffresSansSource('Charge foncière 2 318 k€.', src, { libelle: true }).map((c) => c.libelle), ['charge foncière']);
});
