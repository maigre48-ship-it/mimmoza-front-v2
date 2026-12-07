// supabase/functions/copilot-chat/chat-fiabilite-1.test.ts — CHAT-FIABILITE-1 (banc de fiabilité, défaut n° 1, FIA-R03).
// Le bloc d'étude de risques (buildRiskStudyBlock) et le résumé de l'outil (summarizeRisks, summarizePprDedicated)
// n'affirment rien de plus fort que la donnée : PPRI au point / sur la commune / non testé, donnée indisponible,
// constats globaux sur une couverture partielle, feux de forêt départementaux, test PPR au point.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

/** Paris 16e, 29 avenue Georges Mandel (essai réel du 07/12) : PPRI de Paris sur la commune, non retourné au point. */
// deno-lint-ignore no-explicit-any
function paris(modif: (r: any) => void = () => {}): any {
  const r: any = {
    success: true,
    meta: { commune_nom: 'Paris', commune_insee: '75116', departement: '75', location_source: 'coordinates' },
    scores: { global: 93, naturels: 90, technologiques: 95, pollution: 100, geotechniques: null,
      criteres_mesures: 8, criteres_total: 9, coverage: 'partial', categories_non_mesurees: [] },
    categories: [],
    insights: [
      { type: 'warning', category: 'confiance', message: 'Score calculé sur 8 critère(s) sur 9. À interpréter avec prudence.' },
      { type: 'positive', category: 'global', message: 'Niveau de risque global TRÈS FAIBLE (score sécurité: 93/100)' },
      { type: 'warning', category: 'inondation', message: 'PPRI approuvé ou en révision sur la commune ; non retourné par la recherche au point (périmètre numérisé) — à vérifier sur la carte du PPRI' },
    ],
    data: {
      inondation: { zone_inondable: true, ppri: true, ppri_au_point: false, nb_arretes_inondation: 9, risk_level: 'faible', coverage: 'ok' },
      seisme: { zone: 1, libelle: 'Très faible', risk_level: 'faible' },
      argiles: { niveau_alea: null, risk_level: 'inconnu', coverage: 'no_data', disponible: false, detail: 'non disponible' },
      radon: { classe_potentiel: 1, libelle: 'Faible', risk_level: 'faible' },
      feux_foret: { zone_risque: false, obligation_debroussaillement: false, risk_level: 'nul', coverage: 'ok' },
      gaspar: { catnat_count: 20, catnat_truncated: false, ppr_count: 3, ppr_truncated: false, coverage: 'ok' },
    },
  };
  modif(r);
  return r;
}
const ligne = (bloc: string, debut: string) => bloc.split('\n').find((l) => l.startsWith(debut)) ?? '';
const inond = (r: any) => ligne(index.buildRiskStudyBlock(r), '- Inondation :');

Deno.test('Défaut n° 1 (FIA-R03) : PPRI communal non retourné au point → jamais « zone inondable » sur la ligne de faits', () => {
  const l = inond(paris());
  na.equal(l, '- Inondation : PPRI sur la commune ; le point testé n’est pas dans son périmètre numérisé — à vérifier ; 9 arrêté(s) CatNat inondation sur la commune (historique communal, ne localise pas la parcelle) — ne pas écrire « la parcelle est en zone inondable » ni « hors zone »');
  // Hors consigne citée entre guillemets, la ligne n'affirme pas « zone inondable ».
  na.ok(!/zone inondable/i.test(l.replace(/«[^«»]*»/g, '')), l);
  // La consigne voisine (CHAT-QUALITE-1) reste, et ne contredit plus la ligne.
  na.match(index.buildRiskStudyBlock(paris()), /- PPRI : PPRI sur la commune, non retourné au point/);
});

Deno.test('PPRI retourné au point (coordonnées) → « dans le périmètre du PPRI au point testé (centre de la parcelle) »', () => {
  const r = paris((x) => { x.data.inondation.ppri_au_point = true; x.data.inondation.nb_arretes_inondation = 0; });
  na.equal(inond(r), '- Inondation : dans le périmètre du PPRI au point testé (centre de la parcelle) — zone réglementaire à vérifier — ne pas étendre à toute la parcelle');
  na.match(index.summarizeRisks(r).faits.inondation.consigne, /au point testé \(centre de la parcelle\)/);
});

Deno.test('Point testé = centre de la COMMUNE (parcel_id / commune_insee) → rien n’est dit de la parcelle', () => {
  for (const src of ['parcel', 'insee']) {
    for (const auPoint of [true, false]) {
      const r = paris((x) => { x.meta.location_source = src; x.data.inondation.ppri_au_point = auPoint; x.data.inondation.nb_arretes_inondation = 0; });
      const l = inond(r);
      na.equal(l, '- Inondation : PPRI sur la commune ; le point testé est le centre de la commune, pas la parcelle — position de la parcelle à vérifier sur la carte du PPRI — ne pas écrire « la parcelle est en zone inondable » ni « hors zone »', `${src} ${auPoint}`);
      const c: string = index.summarizeRisks(r).faits.inondation.consigne;
      na.match(c, /centre de la commune, pas la parcelle/);
      na.ok(!/point de la parcelle|non retourné au point/.test(c), c);
    }
  }
});

Deno.test('PPRI sur la commune, point non testé (risk-study antérieur, sans ppri_au_point) → « point non testé »', () => {
  const r = paris((x) => { delete x.data.inondation.ppri_au_point; delete x.data.inondation.nb_arretes_inondation; });
  na.equal(inond(r), '- Inondation : PPRI sur la commune ; point non testé — position de la parcelle à vérifier sur la carte du PPRI — ne pas écrire « la parcelle est en zone inondable » ni « hors zone »');
});

Deno.test('Aucun PPRI, donnée disponible → ligne inchangée ; donnée indisponible → « non disponible »', () => {
  const catnat = paris((x) => { x.data.inondation = { zone_inondable: true, ppri: false, risk_level: 'faible', coverage: 'ok' }; });
  na.equal(inond(catnat), '- Inondation : historique communal : arrêté(s) CatNat inondation sur la commune (nombre non transmis) ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle est en zone inondable »');
  const rien = paris((x) => { x.data.inondation = { zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'ok' }; });
  na.equal(inond(rien), '- Inondation : aucun PPRI ni arrêté CatNat inondation recensé sur la commune (donnée communale) ; exposition de la parcelle non déterminée — ne pas écrire « hors zone »');
  const muet = paris((x) => { x.data.inondation = { zone_inondable: null, ppri: null, risk_level: 'inconnu', coverage: 'no_data' }; });
  na.equal(inond(muet), "- Inondation : non disponible (GASPAR n'a pas répondu) — ne pas conclure « hors zone »");
});

Deno.test('Couverture partielle : « Niveau de risque global TRÈS FAIBLE » jamais relayé (outil et bloc), score global annoncé partiel', () => {
  const s = index.summarizeRisks(paris());
  const t = JSON.stringify(s.insights);
  na.ok(!/TRÈS FAIBLE/i.test(t), t);
  na.ok(!s.insights.some((i: any) => /^Niveau de risque global/.test(i.message)), t);
  na.ok(s.insights.some((i: any) => i.categorie === 'global' && /93\/100 calculé sur 8 critère\(s\) sur 9 \(couverture partielle\)/.test(i.message)), t);
  const b: string = index.buildRiskStudyBlock(paris());
  na.ok(!/TRÈS FAIBLE/.test(b), b);
  na.match(ligne(b, '- Scores de sécurité'), /^- Scores de sécurité : global 93\/100 \(sur 8\/9 critères — couverture partielle, pas un niveau de risque global\) · /);
  // Couverture complète : constat et ligne inchangés.
  const ok = paris((x) => { x.scores.coverage = 'ok'; x.scores.criteres_mesures = 9; });
  na.ok(JSON.stringify(index.summarizeRisks(ok).insights).includes('Niveau de risque global TRÈS FAIBLE (score sécurité: 93/100)'));
  na.match(ligne(index.buildRiskStudyBlock(ok), '- Scores de sécurité'), /^- Scores de sécurité : global 93\/100 · /);
});

Deno.test('« Aucun risque majeur identifié » retiré avec un PPRI, des PPR ou des arrêtés CatNat sur la commune ; gardé sinon', () => {
  const avec = (m: (x: any) => void) => paris((x) => {
    x.scores.coverage = 'ok'; x.scores.criteres_mesures = 9;
    x.insights = [{ type: 'positive', category: 'global', message: 'Aucun risque majeur identifié sur cette zone' }];
    m(x);
  });
  na.equal(index.summarizeRisks(avec(() => {})).insights, undefined);
  na.ok(!/aucun risque majeur/i.test(index.buildRiskStudyBlock(avec(() => {}))));
  const sansRien = avec((x) => {
    x.data.inondation = { zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'ok' };
    x.data.gaspar = { catnat_count: 0, ppr_count: 0, coverage: 'ok' };
  });
  na.equal(index.summarizeRisks(sansRien).insights[0].message, 'Aucun risque majeur identifié sur cette zone');
  const partiel = avec((x) => { x.scores.coverage = 'partial'; x.data.inondation.ppri = false; x.data.gaspar = { catnat_count: 0, ppr_count: 0, coverage: 'ok' }; });
  na.equal(index.summarizeRisks(partiel).insights, undefined);
});

Deno.test('Feux de forêt : évaluation départementale dite, jamais « hors zone » / « zone à risque » au point', () => {
  const hors = ligne(index.buildRiskStudyBlock(paris()), '- Feux de forêt');
  na.equal(hors, '- Feux de forêt : département hors de la liste des départements à risque (évaluation départementale, pas une mesure au point)');
  const r = paris((x) => { x.data.feux_foret = { zone_risque: true, obligation_debroussaillement: true, risk_level: 'moyen', coverage: 'ok' }; });
  const dans = ligne(index.buildRiskStudyBlock(r), '- Feux de forêt');
  na.ok(dans.startsWith('- Feux de forêt : département classé à risque (liste départementale Mimmoza, pas une mesure au point)'), dans);
  na.ok(!/débroussaillement obligatoire/.test(dans) && /à vérifier selon la distance aux bois et forêts/.test(dans), dans);
});

Deno.test('get_ppr_detail antérieur à RISQUES-4 : « parcelle_dans_perimetre » par PPR → consigne de portée jointe', () => {
  const items = [{ nom_ppr: 'PPRi - ASCAIN', parcelle_dans_perimetre: true }, { nom_ppr: 'PPR - ASCAIN', parcelle_dans_perimetre: false }];
  const r = index.summarizePprDedicated({ status: 'ok', summary: '2 PPR', stats: { nb_ppr: 2 }, items });
  na.match(r.data.consigne_perimetre, /N’écris jamais « formellement incluse »/);
  na.match(r.data.consigne_perimetre, /ce n’est pas une exclusion certaine/);
  na.ok(!('portee_test_perimetre' in r.data));
  // Sans test au point dans les items : rien d'ajouté (comportement antérieur).
  const a = index.summarizePprDedicated({ status: 'ok', summary: '2 PPR', stats: { nb_ppr: 2 }, items: [{ nom_ppr: 'PPR - ASCAIN' }] });
  na.ok(!('consigne_perimetre' in a.data));
});

Deno.test('Textes ajoutés : jamais « conforme » ni « formellement » (hors interdiction citée)', () => {
  const cas = [paris(), paris((x) => { x.data.inondation.ppri_au_point = true; }), paris((x) => { x.meta.location_source = 'parcel'; })];
  for (const r of cas) {
    for (const t of [index.buildRiskStudyBlock(r), JSON.stringify(index.summarizeRisks(r))]) {
      na.ok(!/conforme/i.test(t), t);
      na.ok(!/formellement/i.test(t), t);
    }
  }
});

Deno.test('Score global non calculé (risk-study ≥ 1.3.0) : jamais « renormalisé » sur la ligne des catégories non mesurées', () => {
  const r = paris((x) => { x.scores.global = null; x.scores.categories_non_mesurees = ['Géotechniques']; });
  const l = ligne(index.buildRiskStudyBlock(r), '- ⚠️ Catégories NON MESURÉES');
  na.ok(/Score global non calculé \(couverture insuffisante\)/.test(l) && !/renormalisé/.test(l), l);
  const avecNote = paris((x) => { x.scores.categories_non_mesurees = ['Géotechniques']; });
  na.match(ligne(index.buildRiskStudyBlock(avecNote), '- ⚠️ Catégories NON MESURÉES'), /renormalisé/);
});
