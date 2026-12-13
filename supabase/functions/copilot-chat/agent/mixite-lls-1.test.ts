// supabase/functions/copilot-chat/agent/mixite-lls-1.test.ts
// MIXITE-LLS-1 (13/12/2026) — mixité sociale LUE appliquée aux variantes (comparer_trois_programmes), au bilan du chat
// (calculer_bilan_financier, mode programme) et au bilan M13 de la mission ; prix payé par le bailleur DEMANDÉ, jamais
// supposé. Interrupteur COPILOT_URBA_MIXITE, ÉTEINT par défaut (éteint : sorties identiques à l'octet).
// Rejeux SANS MODÈLE ni réseau : synthèse RÉELLE d'Ascain du banc (fixture faisa-variantes-1) à laquelle on joint la
// règle de mixité extraite du texte RÉEL d'UC 2 (`_data/ascain-uc-articles.json`, p. 27 de la reconstitution) — c'est ce
// que plu-reglement-v1 rend interrupteur allumé. Prix, foncier et coûts : nombres de TEST (aucune donnée de marché réelle).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculerVariantesSourcees, CHAMP_SOURCES_TOUR, mixiteLlsActif, prixBailleurDesTextes, sourcesDeLEntree, type SortieDuTour } from './variantes-sources.ts';
import { bilanAvecMixite, mixiteLueDuTour } from './mixite-bilan.ts';
import { calculerCapacite, logementsSociauxExiges } from './capacite.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { executeursReels, urbaMixiteActif } from './mission-carte-reels.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: ASCAIN.synthese.document?.url_reglement ?? null }, lectureMixite: true }).mixite!;
const syn = (data: any): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const SYN_AVANT = syn(ASCAIN.synthese);
const SYN_LUE = syn({ ...ASCAIN.synthese, mixite: MIXITE_UC2 });
const SYN_A_VERIFIER = syn({ ...ASCAIN.synthese, mixite: { ...MIXITE_UC2, statut: 'a_verifier', raison: 'secteur de mixité délimité au document graphique : vérifier sur le plan que la parcelle y est' } });
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const MARCHE: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931 } } } }; // valeur de TEST
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // valeur de TEST
const ENTREE: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  foncier_eur: { valeur: 300000, source: 'utilisateur' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};
const TERRAIN = 'Le terrain est à 300 000 €.';
const calc = (entree: any, sorties: SortieDuTour[], mixite: boolean, textes = [DEMANDE, TERRAIN]) =>
  calculerVariantesSourcees(entree, { sorties, textes_utilisateur: textes, ...(mixite ? { mixite_lls: true } : {}) }) as any;

Deno.test('MX-V1 — interrupteur : « actif » seulement ; le modèle ne peut pas l’allumer (champ du serveur lu sans confiance)', () => {
  na.equal(mixiteLlsActif(() => undefined), false);
  na.equal(mixiteLlsActif(() => 'oui'), false);
  na.equal(mixiteLlsActif((k) => (k === 'COPILOT_URBA_MIXITE' ? 'actif' : undefined)), true);
  na.equal(urbaMixiteActif(() => undefined), false);
  na.equal(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [], mixite_lls: 'actif' } }).mixite_lls, undefined);
  na.equal(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [], mixite_lls: true } }).mixite_lls, true);
});

Deno.test('MX-V2 — éteint : variantes IDENTIQUES à l’octet, que la synthèse porte `mixite` ou non', () => {
  const avant = calc(ENTREE, [SYN_AVANT, MARCHE, COUT], false);
  na.equal(JSON.stringify(calc(ENTREE, [SYN_LUE, MARCHE, COUT], false)), JSON.stringify(avant));
  na.ok(avant.provenance.ecartees.some((e: any) => e.champ === 'mixite_sociale'), 'constat d’avant : 60 % non lu → écarté, aucun logement social');
  for (const v of avant.variantes) na.equal(v.surfaces?.logements_sociaux ?? 0, 0);
});

Deno.test('MX-V3 — allumé, règle LUE (Ascain UC 2) : part lue appliquée, arrondi lu, bilans bloqués sans prix bailleur, question €/m² ou €/logement + prix d’équilibre', () => {
  const r = calc(ENTREE, [SYN_LUE, MARCHE, COUT], true);
  const v = r.provenance.valeurs.find((x: any) => x.champ === 'mixite_sociale');
  na.equal(v.origine, 'lue_reglement'); na.match(v.reference, /Article UC 2, p\. 27/);
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'mixite_sociale.a_partir_de_logements' && x.valeur === '4 logements'));
  for (const x of r.variantes.filter((y: any) => y.disponible)) {
    const n = x.surfaces.logements;
    na.equal(x.surfaces.logements_sociaux, n < 4 ? 0 : Math.ceil(n * 0.6 - 1e-9), `${x.code} : 60 % arrondi à l’entier supérieur (lu)`);
    if (x.surfaces.logements_sociaux > 0) { na.notEqual(x.bilan?.statut, 'ok', `${x.code} : aucun bilan au prix du libre`); na.equal(x.statut_chiffrage, 'surfaces_seules'); }
  }
  na.match(r.question_validation, /Quel prix de vente HT le bailleur social vous paiera-t-il pour ces logements — en € HT par m² habitable \(SHAB\) ou en € HT par logement \?/);
  na.match(r.question_validation, /mixité lue au règlement, Article UC 2, p\. 27/);
  const eqs = r.variantes.filter((x: any) => x.bilan?.prix_lls_equilibre_m2_ht_eur);
  if (eqs.length) na.match(r.question_validation, /prix d’équilibre calculé par le moteur/);
  na.ok(r.contraintes_non_verifiees.some((c: string) => /^Mixité sociale LUE au règlement \(Article UC 2, p\. 27\) : 60 % des logements, dès 4 logements/.test(c)));
  na.ok(r.contraintes_non_verifiees.some((c: string) => /aucun prix bailleur n’est supposé/.test(c)));
  na.ok(r.variantes.some((x: any) => x.hypotheses_variante.some((h: string) => /arrondis à l’entier supérieur, comme le dit le règlement \(Article UC 2, p\. 27\)/.test(h))));
  // Part différente passée par le modèle : remplacée par la part lue.
  const autre = calc({ ...ENTREE, mixite_sociale: { part_lls_pct: 25 } }, [SYN_LUE, MARCHE, COUT], true);
  na.ok(autre.provenance.ecartees.some((e: any) => e.champ === 'mixite_sociale' && /différente de la part lue au règlement/.test(e.raison)));
});

Deno.test('MX-V4 — allumé : prix bailleur ÉCRIT par l’utilisateur repris (€ HT/m² SHAB, puis € HT par logement converti par variante)', () => {
  const m2 = calc(ENTREE, [SYN_LUE, MARCHE, COUT], true, [DEMANDE, TERRAIN, 'Le bailleur social nous paie 2 100 € HT/m² pour les logements sociaux.']);
  na.ok(m2.provenance.valeurs.some((x: any) => x.champ === 'prix_lls_eur_m2_ht' && x.origine === 'declaree_utilisateur'));
  const lls = m2.variantes.filter((x: any) => x.disponible && x.surfaces.logements_sociaux > 0);
  na.ok(lls.length > 0);
  for (const x of lls) { na.notEqual(x.bilan, null); na.equal(x.bilan.manques.some((m: string) => /logements sociaux/.test(m)), false, `${x.code} : prix bailleur fourni`); }
  na.doesNotMatch(m2.question_validation, /bailleur social vous paiera/);
  const parLog = calc(ENTREE, [SYN_LUE, MARCHE, COUT], true, [DEMANDE, TERRAIN, 'Prix bailleur : 150 000 € HT par logement social.']);
  na.ok(parLog.provenance.valeurs.some((x: any) => x.champ === 'prix_lls_eur_logement_ht' && x.valeur === '150 000 € HT par logement'));
  for (const x of parLog.variantes.filter((y: any) => y.disponible && y.surfaces.logements_sociaux > 0)) na.equal(x.bilan.manques.some((m: string) => /logements sociaux/.test(m)), false);
  // TTC jamais repris ; une phrase sans bailleur ni logement social non plus.
  na.equal(prixBailleurDesTextes(['Le bailleur paie 2 500 € TTC/m².']), null);
  na.equal(prixBailleurDesTextes(['Prix de vente 6 500 €/m².']), null);
  na.deepEqual(prixBailleurDesTextes(['Le bailleur paie 2 100 € HT/m².', 'Finalement le bailleur social paie 2 250 € HT le m².'])?.valeur, 2250);
});

Deno.test('MX-V5 — allumé, règle « à vérifier » : la part du modèle n’est jamais appliquée (ni « confirmée »), celle écrite par l’utilisateur l’est (déclarée, non vérifiée)', () => {
  const r = calc(ENTREE, [SYN_A_VERIFIER, MARCHE, COUT], true);
  const e = r.provenance.ecartees.find((x: any) => x.champ === 'mixite_sociale');
  na.match(e.raison, /règle à vérifier/); na.match(e.raison, /jamais « confirmée »/);
  for (const v of r.variantes) na.equal(v.surfaces?.logements_sociaux ?? 0, 0);
  na.ok(r.contraintes_non_verifiees.some((c: string) => /jamais « confirmée » : à vérifier au règlement et au document graphique/.test(c)));
  const dite = calc(ENTREE, [SYN_A_VERIFIER, MARCHE, COUT], true, [DEMANDE, TERRAIN, 'UC 2 impose 60 % de logements sociaux dès 4 logements.']);
  na.ok(dite.provenance.valeurs.some((v: any) => v.champ === 'mixite_sociale' && v.origine === 'declaree_utilisateur'));
  na.ok(dite.variantes.some((v: any) => (v.surfaces?.logements_sociaux ?? 0) > 0));
  na.match(JSON.stringify(dite.question_validation), /part déclarée par l’utilisateur, non vérifiée/);
});

Deno.test('MX-C1 — arrondi : règle lue (supérieur, inférieur, le plus proche) ; clé absente = calcul et hypothèse d’avant', () => {
  na.deepEqual([logementsSociauxExiges(7, 60), logementsSociauxExiges(7, 60, 'superieur'), logementsSociauxExiges(7, 60, 'inferieur'), logementsSociauxExiges(7, 60, 'plus_proche'), logementsSociauxExiges(5, 60, 'inferieur')], [5, 5, 4, 4, 3]);
  const base = { surface_terrain_m2: 1000, programmes: [{ nom: 'P', nb_logements: 7 }] } as any;
  const avant = calculerCapacite({ ...base, mixite_sociale: { part_lls_pct: 60 } });
  na.ok(avant.hypotheses.includes('Logements sociaux exigés : arrondis à l’entier SUPÉRIEUR (prudent) ; la règle d’arrondi du règlement n’est pas lue ici.'));
  const inf = calculerCapacite({ ...base, mixite_sociale: { part_lls_pct: 60, arrondi_regle: 'inferieur', article: 'Article UX 2', page: 3 } });
  na.equal(inf.programmes[0].logements_sociaux_exiges, 4);
  na.ok(inf.hypotheses.some((h) => /arrondis à l’entier inférieur, comme le dit le règlement \(Article UX 2, p\. 3\)/.test(h)));
  const h = calculerCapacite({ ...base, mixite_sociale: { part_lls_pct: 60, arrondi_regle: null } });
  na.ok(h.hypotheses.some((x) => /^\[H\] Logements sociaux exigés : arrondis à l’entier SUPÉRIEUR/.test(x)));
});

// ── calculer_bilan_financier (mode programme) ──
const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100 }; // valeurs de TEST
const sources = (sorties: SortieDuTour[], textes: string[] = ['Fais le bilan.']) => ({ sorties, textes_utilisateur: textes });
const moteur = (i: any) => calculateChatBilan(i, null, {}) as any;

Deno.test('MX-B1 — bilan, règle LUE : 60 % appliqué (part du modèle remplacée), bilan bloqué sans prix bailleur avec prix d’équilibre ; seuil non atteint : aucun LLS', async () => {
  na.equal(mixiteLueDuTour(sources([SYN_LUE]))?.part_lls_pct, 60);
  na.equal(mixiteLueDuTour(sources([SYN_A_VERIFIER])), null);
  const r: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16, part_lls_pct: 30 }, sources([SYN_LUE]), moteur);
  na.equal(r.data.programme.logements_lls, 10, '16 × 60 % = 9,6 → 10 (arrondi supérieur lu)');
  na.ok(r.data.bloquant_lls, 'bilan bloquant sans prix bailleur');
  na.ok(r.data.bloquant_lls.prix_lls_equilibre_m2_ht_eur !== undefined);
  na.match(r.data.question_unique, /bailleur social/);
  na.match(r.data.mixite_sociale.texte, /^Mixité sociale LUE au règlement \(Article UC 2, p\. 27\) : 60 % dès 4 logements/);
  na.match(r.data.mixite_sociale.texte, /part passée par l’assistant \(30 %\) remplacée/);
  const petit: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 3 }, sources([SYN_LUE]), moteur);
  na.equal(petit.data.programme.logements_lls ?? 0, 0);
  na.match(petit.data.mixite_sociale.texte, /seuil non atteint/);
  // Nombre de logements calculé par le moteur (non donné) : même règle.
  const sansNb: any = await bilanAvecMixite({ ...BILAN }, sources([SYN_LUE]), moteur);
  na.equal(sansNb.data.programme.logements_lls, Math.ceil(sansNb.data.programme.logements * 0.6 - 1e-9));
});

Deno.test('MX-B2 — bilan, prix bailleur écrit (€/m² puis €/logement) : bilan calculé avec les LLS au prix bailleur', async () => {
  const m2: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources([SYN_LUE], ['Le bailleur social paie 2 100 € HT/m².']), moteur);
  na.equal(m2.status, 'ok'); na.equal(m2.data.programme.logements_lls, 10);
  na.match(m2.data.mixite_sociale.texte, /prix bailleur 2100 € HT\/m² SHAB déclarée par l’utilisateur, non vérifiée/);
  const log: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources([SYN_LUE], ['Prix bailleur : 150 000 € HT par logement social.']), moteur);
  na.equal(log.status, 'ok');
  const p = log.data.programme;
  na.match(log.data.mixite_sociale.texte, new RegExp(`soit ${String(Math.round(150000 * p.logements_lls / p.shab_lls_m2 * 100) / 100).replace('.', ',')} € HT/m² SHAB`));
});

Deno.test('MX-B3 — bilan, part NON lue : celle du modèle → aucun bilan, une question (jamais « confirmée ») ; écrite par l’utilisateur → appliquée, déclarée', async () => {
  let appels = 0;
  const r: any = await bilanAvecMixite({ ...BILAN, part_lls_pct: 60 }, sources([SYN_AVANT]), (i) => { appels++; return moteur(i); });
  na.equal(appels, 0, 'aucun calcul sur une part non vérifiée');
  na.equal(r.status, 'partial'); na.match(r.data.question_unique, /ni lue au règlement par la synthèse d’urbanisme de ce tour, ni écrite par vous/);
  na.doesNotMatch(JSON.stringify(r), /confirmée(?! »)/);
  const dite: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16, part_lls_pct: 60 }, sources([SYN_A_VERIFIER], ['60 % de logements sociaux, c’est la règle.']), moteur);
  na.equal(dite.data.programme.logements_lls, 10);
  na.match(dite.data.mixite_sociale.texte, /^Mixité sociale déclarée par l’utilisateur, non vérifiée/);
  // Ni part, ni règle : appel inchangé (même objet que le moteur seul).
  na.deepEqual(await bilanAvecMixite({ ...BILAN }, sources([SYN_AVANT]), moteur), moteur({ ...BILAN }));
});

// ── Mission : M13 ──
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const ctx = (m03: Record<string, unknown>): ContexteExecution => ({ ligne: { code: 'M13' } as never, montrerPartiel: () => Promise.resolve(), livres: new Map<CodeModule, ResultatModule>([
  ['M01', livre({ idu: '64065000AP0350', code_insee: '64065', lat: null, lng: null })], ['M03', livre(m03)],
  ['M05', livre({ prixNeufM2: 5200, refPrixNeuf: 'double de test', transactionsNeuf: 12 })], ['M06', livre({ sdp_m2: 1190, shab_m2: 1011.5, logements: 16 })],
]) });
const m13 = (on: boolean) => executeursReels({ appeler: () => Promise.reject(new Error('aucun outil')), adresse: null, m13Chiffrage: false, urbaMixite: on }).M13!;

Deno.test('MX-M1 — M13 : éteint, bilan d’avant ; allumé + mixité LUE et seuil atteint, AUCUN bilan sans prix bailleur (panne dite) ; règle non lue : avertissement « prix du libre »', async () => {
  const avant = await m13(false)(ctx({ mixite: MIXITE_UC2 }));
  const sansMx = await m13(false)(ctx({}));
  na.deepEqual(avant, sansMx, 'éteint : M03 qui porterait `mixite` ne change rien');
  await na.rejects(m13(true)(ctx({ mixite: MIXITE_UC2 })), (e: any) => /logement\(s\) social\(aux\) sur \d+ exigé\(s\) par la règle de mixité lue au règlement \(Article UC 2, p\. 27/.test(e.message) && /n’est jamais supposé/.test(e.message));
  const nonLue = await m13(true)(ctx({ mixite: { ...MIXITE_UC2, statut: 'non_trouvee', part_pct: null, citation: null } }));
  na.match(JSON.stringify(nonLue.blocs), /Mixité sociale non trouvée dans les pages lues du règlement : le bilan compte TOUS les logements au prix du libre tant que la règle n’est pas vérifiée/);
  na.equal(nonLue.donnees!.charge_fonciere_admissible_eur, sansMx.donnees!.charge_fonciere_admissible_eur, 'même bilan, seul l’avertissement s’ajoute');
});
