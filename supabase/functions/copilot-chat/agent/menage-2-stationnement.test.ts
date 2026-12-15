// supabase/functions/copilot-chat/agent/menage-2-stationnement.test.ts
// MENAGE-2 (15/12/2026) — stationnement d'Ascain UC 12 derrière l'interrupteur COPILOT_STATIONNEMENT_LLS (éteint par défaut).
// « une place pour 60 m² de plancher, avec un minimum de 2 places par logement ; excepté pour les logements locatifs
// financés avec un prêt aidé par l'Etat pour lesquels 1 place/logt minimum est nécessaire ; et une place supplémentaire
// par tranche de 3 logements destinée au stationnement visiteur dans le cadre de toute opération d'aménagement de plus
// de 3 logements. » Avant : seul « 2 places par logement » était lu et appliqué.
import na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { complementsStationnement, extraireRegles, stationnementLlsActif, INTERRUPTEUR_STATIONNEMENT_LLS } from '../../_shared/urbanisme/regles.ts';
import { tronconsArticles } from '../../_shared/urbanisme/reglesBase.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { calculerCapacite } from './capacite.ts';
import { calculerVariantesSourcees, sourcesDeLEntree, CHAMP_SOURCES_TOUR, type SortieDuTour } from './variantes-sources.ts';

const DOC = { libelle: 'PLU Ascain', url: null };
const BASE = { pages: pagesAscainUC(), zone: 'UC', document: DOC };
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const syn = (data: unknown): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const MARCHE: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931 } } } }; // TEST
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // TEST
const ENTREE: Record<string, unknown> = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
};
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const stDe = (r: { regles: Array<{ cle: string }> }) => r.regles.find((x) => x.cle === 'stationnement_par_logement') as Record<string, unknown>;

Deno.test('MENAGE-2 · lecture : éteint = extraction d’avant à l’identique ; allumé = sociaux 1, visiteurs 1/3 au-delà de 3, 1 place / 60 m²', () => {
  const avant = extraireRegles(BASE);
  const eteint = extraireRegles({ ...BASE, lectureStationnementLls: false });
  na.equal(JSON.stringify(eteint), JSON.stringify(avant));
  na.equal('complements_stationnement' in stDe(avant), false);
  const allume = extraireRegles({ ...BASE, lectureStationnementLls: true });
  const st = stDe(allume);
  na.equal(st.valeur, 2);
  const c = st.complements_stationnement as Record<string, unknown>;
  na.equal(c.places_par_logement_social, 1);
  na.equal(c.visiteurs_une_place_pour_n_logements, 3);
  na.equal(c.visiteurs_au_dela_de_logements, 3);
  na.equal(c.une_place_pour_m2_sdp, 60);
  na.match((c.citation_social as { extrait: string }).extrait, /prêt aidé par l’Etat pour lesquels 1 place\/logt/);
  na.match((c.citation_visiteurs as { extrait: string }).extrait, /^o et une place supplémentaire par tranche de 3 logements .* de plus de 3 logements\.$/);
  // Le reste du résultat est inchangé.
  const { complements_stationnement: _c, ...reste } = st;
  na.equal(JSON.stringify({ ...allume, regles: allume.regles.map((r) => (r.cle === 'stationnement_par_logement' ? reste : r)) }), JSON.stringify(avant));
});

Deno.test('MENAGE-2 · lecture : hôtels, commerces et vélos ne sont pas lus comme des logements', () => {
  const tr = tronconsArticles([{ page: 1, texte: 'ARTICLE UA 12 - STATIONNEMENT\nHôtels : une place par chambre.\nVélos : 1 place par logement de plus de 2 pièces.\nCommerces : une place pour 30 m² de plancher.' }]);
  const c = complementsStationnement(tr, DOC);
  na.deepEqual([c.places_par_logement_social, c.visiteurs_une_place_pour_n_logements, c.une_place_pour_m2_sdp], [null, null, null]);
});

Deno.test('MENAGE-2 · interrupteur : secret individuel ou liste COPILOT_INTERRUPTEURS, valeur exacte « actif »', () => {
  na.equal(INTERRUPTEUR_STATIONNEMENT_LLS, 'COPILOT_STATIONNEMENT_LLS');
  na.equal(stationnementLlsActif(() => undefined), false);
  na.equal(stationnementLlsActif((k) => (k === 'COPILOT_STATIONNEMENT_LLS' ? 'actif' : undefined)), true);
  na.equal(stationnementLlsActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_URBA_MIXITE, COPILOT_STATIONNEMENT_LLS' : undefined)), true);
  na.equal(stationnementLlsActif((k) => (k === 'COPILOT_STATIONNEMENT_LLS' ? 'oui' : undefined)), false);
});

Deno.test('MENAGE-2 · synthèse : urbaStationnementLls transmis à regles.ts (absent : aucun complément)', () => {
  const e = {
    dateConsultation: '2026-12-09T08:00:00.000Z', point: { lat: 43.35, lon: -1.62, idu: '64065000AB0001' },
    zonage: FICTIF.zonage('UC', '64065_PLU_20170712'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/reglement.pdf' }),
    servitudes: FICTIF.servitudes([]), ppr: FICTIF.ppr([]), risques: FICTIF.risques({}), monuments: FICTIF.monuments(false, null),
    parcelle: { surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) },
  };
  const sans = construireSynthese(e as never);
  const avec = construireSynthese({ ...e, urbaStationnementLls: true } as never);
  const { regles: rs, ...resteSans } = sans as unknown as { regles: Array<Record<string, unknown>> };
  const { regles: ra, ...resteAvec } = avec as unknown as { regles: Array<Record<string, unknown>> };
  na.equal(JSON.stringify(resteAvec), JSON.stringify(resteSans), 'hors règles : synthèse identique');
  na.equal(JSON.stringify(ra.map(({ complements_stationnement: _x, ...r }) => r)), JSON.stringify(rs));
  na.equal('complements_stationnement' in stDe(sans as never), false);
  na.equal((stDe(avec as never).complements_stationnement as Record<string, unknown>).places_par_logement_social, 1);
});

Deno.test('MENAGE-2 · calcul : clés absentes = calcul d’avant ; seuil des visiteurs ; 1 place / 60 m² quand plus exigeante', () => {
  const regle = { places_par_logement: 2, places_par_logement_social: 1, visiteurs_une_place_pour_n_logements: 3, article: 'Article UC 12', page: 31 };
  const prog = (n: number, sociaux: number, sdp?: number) => ({ nom: 'P', nb_logements: n, nb_logements_sociaux: sociaux, ...(sdp ? { sdp_m2: sdp } : {}) });
  const cap = (st: Record<string, unknown>, p: Record<string, unknown>) => calculerCapacite({ surface_terrain_m2: 1487, stationnement: st as never, programmes: [p as never] }).programmes[0];
  // Avant (clés absentes) : 3 logements → 1 visiteur.
  na.equal(cap(regle, prog(3, 0)).stationnement_places, 2 * 3 + 1);
  // Seuil lu « plus de 3 logements » : 3 logements → aucun visiteur ; 4 → ceil(4/3) = 2.
  const avecSeuil = { ...regle, visiteurs_au_dela_de_logements: 3 };
  na.equal(cap(avecSeuil, prog(3, 0)).stationnement_places, 6);
  na.match(cap(avecSeuil, prog(3, 0)).stationnement_detail!, /\+ 0 visiteur \(3 logements, pas plus de 3\)/);
  na.equal(cap(avecSeuil, prog(4, 0)).stationnement_places, 8 + 2);
  // 12 logements dont 7 sociaux (60 % arrondi), SDP 1 190 m² : libres 5 × 2 = 10 ; SDP 1 190 × 5/12 ÷ 60 = 8,3 → 9 < 10 → 10 + 7 + 4 = 21.
  const complet = { ...avecSeuil, une_place_pour_m2_sdp: 60 };
  na.equal(cap(complet, prog(12, 7, 1190)).stationnement_places, 21);
  // Grands logements : 4 libres sur 600 m² → 600 ÷ 60 = 10 > 8 → 10 + 0 + 1 (4 > 3 → ceil(4/3) = 2) = 12.
  const grands = cap(complet, prog(4, 0, 600));
  na.equal(grands.stationnement_places, 12);
  na.match(grands.stationnement_detail!, /600 m² de SDP ÷ 60 = 10 \(plus que 2 par logement\)/);
  // Sans SDP connue, la règle des 60 m² ne s'applique pas (minimum par logement seul).
  na.equal(cap(complet, prog(4, 0)).stationnement_places, 8 + 2);
});

Deno.test('MENAGE-2 · variantes : éteint = sortie d’avant (même si la synthèse porte les compléments) ; allumé = compléments lus appliqués', () => {
  const synAvant = ASCAIN.synthese;
  const cmp = extraireRegles({ ...BASE, lectureStationnementLls: true });
  const complements = stDe(cmp).complements_stationnement;
  const synAvec = { ...synAvant, regles: (synAvant.regles as Array<Record<string, unknown>>).map((r) => (r.cle === 'stationnement_par_logement' ? { ...r, complements_stationnement: complements } : r)) };
  const sources = (d: unknown, extra: Record<string, unknown> = {}) => ({ sorties: [syn(d), MARCHE, COUT], textes_utilisateur: [DEMANDE], ...extra }) as never;
  const avant = calculerVariantesSourcees(ENTREE, sources(synAvant));
  const eteint = calculerVariantesSourcees(ENTREE, sources(synAvec));
  na.equal(JSON.stringify(eteint), JSON.stringify(avant));
  const allume = calculerVariantesSourcees(ENTREE, sources(synAvec, { stationnement_lls: true })) as Record<string, any>;
  na.ok(!('erreur' in allume));
  const pl = (r: Record<string, any>) => (r.variantes as Array<Record<string, any>>).map((v) => v.surfaces?.stationnement_places ?? null);
  const plAvant = pl(avant as Record<string, any>), plApres = pl(allume);
  na.ok(plAvant.some((x) => x !== null));
  // Sans mixité au tour : aucun social ; visiteurs ajoutés (au-delà de 3 logements) et règle des 60 m² comparée.
  for (let i = 0; i < plAvant.length; i++) if (plAvant[i] !== null) na.ok(plApres[i] > plAvant[i], `variante ${i} : ${plApres[i]} > ${plAvant[i]}`);
  const vals = allume.provenance.valeurs as Array<{ champ: string; origine: string }>;
  na.ok(vals.some((v) => v.champ === 'stationnement.visiteurs_une_place_pour_n_logements' && v.origine === 'lue_reglement'));
  na.ok(vals.some((v) => v.champ === 'stationnement.places_par_logement_social' && v.origine === 'lue_reglement'));
  // Une valeur du modèle différente de la valeur lue est écartée.
  const contre = calculerVariantesSourcees({ ...ENTREE, stationnement: { places_par_logement: 2, places_par_logement_social: 2 } }, sources(synAvec, { stationnement_lls: true })) as Record<string, any>;
  na.ok((contre.provenance.ecartees as Array<{ champ: string }>).some((x) => x.champ === 'stationnement.places_par_logement_social'));
});

Deno.test('MENAGE-2 · sources posées par le serveur : stationnement_lls repris seulement s’il vaut true', () => {
  na.equal(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [] } }).stationnement_lls, undefined);
  na.equal(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [], stationnement_lls: 'oui' } }).stationnement_lls, undefined);
  na.equal(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [], stationnement_lls: true } }).stationnement_lls, true);
});
