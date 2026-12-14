// supabase/functions/_shared/marche/neuf-ecln-1.test.ts — NEUF-ECLN-1 (14/12/2026)
// Repère départemental ECLN ajouté À CÔTÉ du segment neuf (VEFA) « insuffisant » de l'étude de marché.
// Sous-interrupteur COPILOT_ETUDE_MARCHE_NEUF_ECLN (avec COPILOT_ETUDE_MARCHE_SEGMENTS) : éteint → segments identiques
// (même référence) ; allumé → `neuf_repere_ecln` (données ECLN versionnées du dépôt, ecln.ts), segment inchangé ; chat :
// repère cité avec sa nature, jamais un prix de sortie (mode strict des variantes : refusé) ; Bilan : affiché, pris
// seulement sur choix explicite, jamais pour le score. Aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { segmenterVentesDvf, type SegmentsDvf, type StatSegmentDvf } from './segmentsDvf.ts';
import { INTERRUPTEUR_NEUF_ECLN, limiteRepereEcln, neufEclnActif, segmentsAvecRepereEcln } from './neufEcln.ts';
import { CONSIGNE_PRIX_DE_SORTIE, CONSIGNE_REPERE_ECLN, etudeMarcheSegmentee, INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE, LIBELLE_REPERE_ECLN } from './etudeMarcheSegments.ts';
import { DONNEES_ECLN } from './ecln.ts';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { filtreFonction, versVueDvf } from './__fixtures__/vue-dvf.ts';
import { prixNeufDansSortie, calculerVariantesSourcees } from '../../copilot-chat/agent/variantes-sources.ts';
import { LIBELLE_BOUTON_REPERE_ECLN, prixNeufSegmenteEtude, referenceMarchePourBilan, texteRepereEclnChoisi } from '../../../../src/spaces/promoteur/shared/prixNeufEtude.ts';

const ON = (k: string) => (k === INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE || k === INTERRUPTEUR_NEUF_ECLN ? 'actif' : undefined);
const env = (m: Record<string, string>) => (k: string) => m[k];
// Segments RÉELS d'Ascain (extrait réel, vue dvf simulée) : neuf 0 / 0.
const ASCAIN = segmenterVentesDvf(versVueDvf(extraitReel('ascain-64065-extrait.csv')).filter(filtreFonction), { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' })!;
// Segment neuf publié : valeur FICTIVE (test de logique : aucun extrait réel de la vue n'atteint 10 VEFA).
const OK_FICTIF: StatSegmentDvf = { transactions: 12, statut: 'ok', mediane: 5500, fourchette: { nature: 'q1_q3', bas: 5000, haut: 6000 }, du: '2025-01-01', au: '2025-12-01' };
const avecNeuf = (s: SegmentsDvf, a: StatSegmentDvf, m: StatSegmentDvf): SegmentsDvf => ({ ...s, parType: { ...s.parType, neuf: { Appartement: a, Maison: m } } });
const P64 = DONNEES_ECLN.departements['64'];

Deno.test('NE1 — interrupteur : allumé seulement si SEGMENTS ET NEUF_ECLN valent « actif » ; éteint → même référence', () => {
  na.equal(neufEclnActif(ON), true);
  for (const m of [{}, { [INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE]: 'actif' }, { [INTERRUPTEUR_NEUF_ECLN]: 'actif' },
    { [INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE]: 'actif', [INTERRUPTEUR_NEUF_ECLN]: 'oui' }, { [INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE]: 'desactive', [INTERRUPTEUR_NEUF_ECLN]: 'actif' }]) {
    na.equal(neufEclnActif(env(m)), false);
    na.equal(segmentsAvecRepereEcln(ASCAIN, { lire: env(m), codeCommuneOuDepartement: '64065' }), ASCAIN);
  }
  na.equal(segmentsAvecRepereEcln(null, { lire: ON, codeCommuneOuDepartement: '64065' }), null);
});

Deno.test('NE1 — allumé, Ascain (neuf 0 / 0) : repère ECLN 64 pour les deux types, segment neuf INCHANGÉ, limite ajoutée', () => {
  const r = segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '64065' }) as any;
  na.deepEqual(r.parType, ASCAIN.parType, 'segments (neuf et ancien) inchangés : pas de médiane ECLN dans le segment DVF');
  na.deepEqual(r.limites.slice(0, ASCAIN.limites.length), ASCAIN.limites);
  na.equal(r.limites.length, ASCAIN.limites.length + 1);
  const e = r.neuf_repere_ecln;
  na.equal(e.nature, 'repere_departemental_ecln');
  na.match(e.usage, /ni un prix DVF de la commune ni un prix de sortie validé/);
  const a = e.parType.Appartement, m = e.parType.Maison;
  na.equal(a.prix_moyen_eur_m2, P64.collectif.prixM2);
  na.equal(a.reservations, P64.collectif.reservations);
  na.deepEqual(a.departement, { code: '64', libelle: 'Pyrénées-Atlantiques' });
  na.equal(a.libelle, LIBELLE_REPERE_ECLN);
  na.equal(a.trimestre, DONNEES_ECLN.source.trimestre);
  na.equal(a.indicatif, P64.collectif.reservations < 10);
  na.equal(m.prix_moyen_eur_m2, P64.individuel.prixM2);
  na.equal(m.indicatif, P64.individuel.reservations < 10);
  na.match(r.limites.at(-1), /^Neuf \(VEFA\) insuffisant dans DVF pour appartements et maisons : repère départemental \(ECLN, SDES\) ajouté à côté/);
  na.match(r.limites.at(-1), /Ce n’est PAS un prix DVF de la commune ni un prix de sortie validé : repère à confirmer localement\.$/);
});

Deno.test('NE1 — allumé : type « ok » sans repère ; tout « ok » → même référence ; département absent / code illisible → aucune valeur, dit', () => {
  const unOk = avecNeuf(ASCAIN, OK_FICTIF, ASCAIN.parType.neuf.Maison);
  const r = segmentsAvecRepereEcln(unOk, { lire: ON, codeCommuneOuDepartement: '64' }) as any;
  na.deepEqual(Object.keys(r.neuf_repere_ecln.parType), ['Maison']);
  const tousOk = avecNeuf(ASCAIN, OK_FICTIF, OK_FICTIF);
  na.equal(segmentsAvecRepereEcln(tousOk, { lire: ON, codeCommuneOuDepartement: '64065' }), tousOk);
  const dom = segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '97411' }) as any;
  na.equal(dom.neuf_repere_ecln.parType.Appartement.statut, 'departement_absent');
  na.equal(dom.neuf_repere_ecln.parType.Appartement.prix_moyen_eur_m2, null);
  na.match(dom.limites.at(-1), /aucune valeur ECLN pour département \(974\) \(département absent des données\)/);
  const illisible = segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: null }) as any;
  na.equal(illisible.neuf_repere_ecln.parType.Appartement.statut, 'non_lisible');
  na.equal(illisible.neuf_repere_ecln.parType.Appartement.prix_moyen_eur_m2, null);
  // Secret statistique : jamais estimé (données de TEST passées à la fonction pure de limite).
  na.match(limiteRepereEcln({ Maison: { ...dom.neuf_repere_ecln.parType.Appartement, statut: 'secret', departement: { code: '48', libelle: 'Lozère' } } }), /aucune valeur ECLN pour Lozère \(48\) \(secret statistique\)/);
});

const chat = (segments: unknown, typeProjet: unknown = 'collectif') =>
  etudeMarcheSegmentee({ marche_dvf: { perimetre: 'commune', perimetre_label: 'commune 64065', nb_transactions: 44 } } as any, { core: { dvf: { segments_dvf: segments } } }, typeProjet) as any;

Deno.test('NE1 chat — sans repère dans la réponse : sortie identique ; avec : ligne « insuffisant » + repere_ecln, consigne ajoutée', () => {
  const sans = chat(ASCAIN);
  na.equal('consigne_repere_ecln' in sans.marche_dvf, false);
  na.equal('repere_ecln' in sans.marche_dvf.prix_de_sortie_neuf.lignes[0], false);
  const segE = segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '64065' })!;
  const avec = chat(segE);
  // Tout est identique sauf la ligne du prix de sortie, la limite ajoutée et la consigne.
  const neutre = (x: any) => { const c = structuredClone(x); delete c.marche_dvf.prix_de_sortie_neuf; delete c.marche_dvf.limites; delete c.marche_dvf.consigne_repere_ecln; return c; };
  na.deepEqual(neutre(avec), neutre(sans));
  na.equal(avec.marche_dvf.consigne_prix_de_sortie, CONSIGNE_PRIX_DE_SORTIE);
  na.equal(avec.marche_dvf.consigne_repere_ecln, CONSIGNE_REPERE_ECLN);
  const l = avec.marche_dvf.prix_de_sortie_neuf.lignes[0];
  na.equal(l.type, 'Appartement'); na.equal(l.statut, 'insuffisant'); na.equal(l.transactions, 0);
  na.equal('mediane_eur_m2' in l, false, 'aucune médiane : le repère n’est pas un prix de sortie');
  na.equal(l.repere_ecln.prix_moyen_eur_m2, P64.collectif.prixM2);
  na.equal(l.repere_ecln.a_citer, `repère départemental (ECLN) — à confirmer localement : ${String(P64.collectif.prixM2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €/m² TTC hors parking, prix moyen des logements neufs réservés, Pyrénées-Atlantiques (64), ECLN ${DONNEES_ECLN.source.trimestre}, ${P64.collectif.reservations} réservation(s) — source SDES`);
  na.match(l.a_faire, /jamais comme prix de sortie ni comme prix DVF de la commune/);
  na.match(l.a_faire, /demande à l’utilisateur s’il le retient \(en écrivant le prix retenu\) ou s’il saisit son propre prix/);
  na.match(CONSIGNE_REPERE_ECLN, /tant qu’il n’a pas répondu, ne l’utilise dans aucun calcul/);
  // Type inconnu : deux lignes, chacune avec son repère (maisons : indicatif si < 10 réservations).
  const deux = chat(segE, null).marche_dvf.prix_de_sortie_neuf.lignes;
  na.deepEqual(deux.map((x: any) => [x.type, x.repere_ecln.prix_moyen_eur_m2, x.repere_ecln.indicatif]),
    [['Appartement', P64.collectif.prixM2, P64.collectif.reservations < 10], ['Maison', P64.individuel.prixM2, P64.individuel.reservations < 10]]);
  // Département sans valeur : texte d'ecln.ts relayé, pas de a_citer.
  const dom = chat(segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '97411' })).marche_dvf.prix_de_sortie_neuf.lignes[0];
  na.equal(dom.repere_ecln.prix_moyen_eur_m2, null); na.equal('a_citer' in dom.repere_ecln, false);
  na.match(dom.a_faire, /Aucun repère départemental ECLN : dis-le/);
});

Deno.test('NE1 variantes (mode strict) — le repère ECLN n’est JAMAIS accepté comme prix de sortie lu ; seulement s’il est écrit par l’utilisateur', () => {
  const segE = segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '64065' })!;
  const sortie = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: chat(segE) } };
  const v = P64.collectif.prixM2;
  na.equal(prixNeufDansSortie(sortie.output, v), false);
  // Garde explicite : même sous un objet qui afficherait assez de « transactions », la nature ECLN refuse.
  na.equal(prixNeufDansSortie({ prix_de_sortie_neuf: { lignes: [{ transactions: 50, repere_ecln: { nature: 'repere_departemental_ecln', prix_moyen_eur_m2: v } }] } }, v), false);
  na.equal(prixNeufDansSortie({ prix_de_sortie_neuf: { lignes: [{ transactions: 50, mediane_eur_m2: v }] } }, v), true, 'témoin : un vrai segment neuf suffisant reste accepté');
  const entree: any = { surface_terrain_m2: 1487, prix_vente_neuf_eur_m2: { valeur: v, base: 'TTC', source: 'get_etude_marche' }, cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'utilisateur' } };
  const calc = (textes: string[]) => calculerVariantesSourcees(entree, { sorties: [sortie], textes_utilisateur: textes, essais_reels: { prix_neuf_strict: true } }) as any;
  const sansConfirmation = calc(['Propose trois programmes.', 'Coût des travaux : 2 145 € le m².', 'Oui.']);
  na.ok(sansConfirmation.provenance?.ecartees?.some((x: any) => x.champ === 'prix_vente_neuf_eur_m2') ?? sansConfirmation.resolution?.ecartees?.some((x: any) => x.champ === 'prix_vente_neuf_eur_m2'), 'repère non confirmé : écarté');
  const confirme = calc(['Propose trois programmes.', 'Coût des travaux : 2 145 € le m².', `Je retiens ${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} € le m² comme prix de sortie.`]);
  const valeurs = confirme.provenance?.valeurs ?? confirme.resolution?.valeurs;
  na.ok(valeurs.some((x: any) => x.champ === 'prix_vente_neuf_eur_m2' && x.origine === 'declaree_utilisateur'), 'repère confirmé par écrit : déclaré par l’utilisateur, non vérifié');
});

const etude = (segments: unknown, type = 'Appartement') => ({ raw_data: { specific: { marche_immobilier: { prix_m2_ancien_statut: 'insuffisant', prix_m2_ancien_type_local: type } }, core: { dvf: { segments_dvf: segments } } } });
const entrees = (m: unknown, o: Record<string, unknown> = {}) => ({ prixNeufEtude: null, medianePricesLS: null, prixMoyenEtude: 6904, medianeDvfLS: null, marcheEtude: m, prixVente: 5200, ...o });

Deno.test('NE1 Bilan — repère affiché à côté de « insuffisant » ; pris seulement sur choix explicite ; jamais pour le score ; sans repère : identique', () => {
  const sans = prixNeufSegmenteEtude(etude(ASCAIN));
  na.deepEqual(sans, { prix: undefined, detail: { statut: 'insuffisant', aSaisir: true, texte: 'Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF)' } });
  const segE = segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '64065' })!;
  const avec = prixNeufSegmenteEtude(etude(segE));
  na.equal(avec.prix, undefined);
  na.equal(avec.detail.texte, sans.detail.texte, '« insuffisant » inchangé');
  na.equal(avec.detail.repereEcln!.prix, P64.collectif.prixM2);
  na.equal(avec.detail.repereEcln!.texte, `Repère départemental (ECLN) — à confirmer localement : ${P64.collectif.prixM2.toLocaleString('fr-FR')} €/m² TTC hors parking, moyenne des appartements neufs réservés, Pyrénées-Atlantiques (64), ${DONNEES_ECLN.source.trimestre}, ${P64.collectif.reservations} réservations (SDES) — pas un prix DVF de la commune`);
  na.equal(LIBELLE_BOUTON_REPERE_ECLN, 'Prendre le repère ECLN comme référence');
  // Pas de choix : aucune référence (comme MARCHE-MELANGES-5).
  na.deepEqual(referenceMarchePourBilan(true, entrees(etude(segE))), { prix: null, prixPourScore: null, source: null, detail: avec.detail });
  // Choix explicite : référence = repère, JAMAIS pour le score.
  const choisi = referenceMarchePourBilan(true, entrees(etude(segE), { repereEclnCommeReference: true }));
  na.deepEqual([choisi.prix, choisi.prixPourScore, choisi.source], [P64.collectif.prixM2, null, 'repere_ecln_choisi']);
  na.match(texteRepereEclnChoisi(choisi.detail!), /repère départemental ECLN .*choisi par vous faute de prix du neuf DVF .* à confirmer localement, non utilisé pour le score$/);
  // Choix sans repère dans l'étude : rien.
  na.deepEqual(referenceMarchePourBilan(true, entrees(etude(ASCAIN), { repereEclnCommeReference: true })).source, null);
  // Prix de vente choisi : prioritaire (choix de l'utilisateur, MARCHE-MELANGES-5).
  na.equal(referenceMarchePourBilan(true, entrees(etude(segE), { repereEclnCommeReference: true, prixVenteCommeReference: true })).source, 'prix_vente_choisi');
  // Éteint (site) : expression d'avant, choix ignoré.
  na.deepEqual(referenceMarchePourBilan(false, entrees(etude(segE), { repereEclnCommeReference: true })), { prix: 6904, prixPourScore: 6904, source: 'avant' });
  // Département sans valeur : texte, pas de prix, choix sans effet.
  const dom = prixNeufSegmenteEtude(etude(segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '97411' })));
  na.equal(dom.detail.repereEcln!.prix, null);
  na.match(dom.detail.repereEcln!.texte, /^Repère départemental \(ECLN\) : aucun pour département \(974\)/);
  na.equal(referenceMarchePourBilan(true, entrees(etude(segmentsAvecRepereEcln(ASCAIN, { lire: ON, codeCommuneOuDepartement: '97411' })), { repereEclnCommeReference: true })).prix, null);
});
