// supabase/functions/copilot-chat/chat-qualite-1-risques.test.ts — CHAT-QUALITE-1, complément demandé par RISQUES-4
// (journal RISQUES-4 § 6). Le chat relaie les nouveaux champs de risk-study-v1 et ppr-detail-v1, sans toucher à ces
// fonctions, et reste compatible avec leurs versions antérieures (champs absents = comportement actuel).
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

const LIBELLE_PARTIEL = 'Pollution : partiellement mesuré (1/2 critères) — non disponible : Sites pollués (SIS) ; niveau au moins « faible » sur les critères mesurés. Pas de note de catégorie.';
const NOTE_INSEE = 'CatNat et PPR lus au niveau de la commune de Paris (75056), pas de l’arrondissement.';
const DETAIL_INONDATION = 'PPRI sur la commune (PPRi de Paris - Révision), non retourné au point interrogé.';

/** Réponse risk-study au format RISQUES-4 (cas réel Paris 16e, 29 avenue Georges Mandel). */
// deno-lint-ignore no-explicit-any
function reponseRisques4(): any {
  return {
    success: true,
    meta: { commune_nom: 'Paris', commune_insee: '75116', departement: '75' },
    scores: {
      global: 62, naturels: 55, technologiques: 80, pollution: null, geotechniques: 60,
      criteres_mesures: 9, criteres_total: 10, coverage: 'partial', categories_non_mesurees: [],
      categories_partielles: [LIBELLE_PARTIEL],
    },
    categories: [
      { name: 'Naturels', score: 55, level: 'moyen', coverage: 'ok', criteres_mesures: 4, criteres_total: 4, mesure: 'complete',
        criteres_non_mesures: [], niveau_minimal: null, libelle: 'Naturels : risque moyen (sécurité 55/100, 4/4 critères mesurés).' },
      { name: 'Pollution', score: null, level: 'inconnu', coverage: 'partial', criteres_mesures: 1, criteres_total: 2, mesure: 'partielle',
        criteres_non_mesures: ['Sites pollués (SIS)'], niveau_minimal: 'faible', libelle: LIBELLE_PARTIEL },
    ],
    data: {
      inondation: { zone_inondable: true, ppri: true, ppri_au_point: false, nb_arretes_inondation: 9, risk_level: 'moyen', detail: DETAIL_INONDATION },
      seisme: { zone: 1, libelle: 'Très faible', risk_level: 'faible' },
      argiles: { niveau_alea: 'Exposition moyenne', risk_level: 'moyen' },
      radon: { classe_potentiel: 1, libelle: 'Faible', risk_level: 'faible' },
      gaspar: { catnat_count: 20, catnat_truncated: false, ppr_count: 3, ppr_truncated: false, coverage: 'ok', note_insee: NOTE_INSEE },
    },
  };
}

/** Même réponse au format ANTÉRIEUR (sans aucun champ RISQUES-4). */
// deno-lint-ignore no-explicit-any
function reponseAncienne(): any {
  const r = reponseRisques4();
  delete r.scores.categories_partielles;
  r.categories = r.categories.map((c: any) => {
    const { mesure: _m, libelle: _l, criteres_non_mesures: _c, niveau_minimal: _n, ...reste } = c;
    return reste;
  });
  delete r.data.inondation.ppri_au_point; delete r.data.inondation.detail; delete r.data.inondation.nb_arretes_inondation;
  delete r.data.gaspar.note_insee;
  return r;
}

Deno.test('RISQUES-4 → chat : catégories (mesure, libellé) et categories_partielles relayées', () => {
  const s = index.summarizeRisks(reponseRisques4());
  na.deepEqual(s.confiance.categories_partielles, [LIBELLE_PARTIEL]);
  const pollution = s.categories.find((c: any) => c.nom === 'Pollution');
  na.equal(pollution.mesure, 'partielle');
  na.equal(pollution.libelle, LIBELLE_PARTIEL);
  na.deepEqual(pollution.criteres_non_mesures, ['Sites pollués (SIS)']);
  na.equal(pollution.niveau_minimal, 'faible');
  na.match(s.consigne_categories, /partiellement mesuré/);
});

Deno.test('RISQUES-4 → bloc d’étude : « partiellement mesuré », jamais « NON MESURÉ » pour une catégorie partielle', () => {
  const b: string = index.buildRiskStudyBlock(reponseRisques4());
  const ligne = b.split('\n').find((l) => l.startsWith('- Pollution'))!;
  na.ok(ligne.includes('partiellement mesuré'), ligne);
  na.ok(!ligne.includes('NON MESURÉ'), ligne);
  na.ok(b.includes('Catégories PARTIELLEMENT MESURÉES'));
});

Deno.test('RISQUES-4 → PPRI : ppri_au_point, detail et note INSEE relayés ; jamais « aucun PPRI »', () => {
  const s = index.summarizeRisks(reponseRisques4());
  na.equal(s.faits.inondation.ppri_au_point, false);
  na.equal(s.faits.inondation.detail, DETAIL_INONDATION);
  na.equal(s.faits.inondation.nb_arretes_inondation, 9);
  na.equal(s.faits.gaspar_note_insee, NOTE_INSEE);
  na.match(s.faits.inondation.consigne, /PPRI sur la commune, non retourné au point — à vérifier sur la carte du PPRI/);
  na.match(s.faits.inondation.consigne, /N’écris jamais « aucun PPRI »/);
  const b: string = index.buildRiskStudyBlock(reponseRisques4());
  na.ok(b.includes('PPRI sur la commune, non retourné au point'));
  na.ok(b.includes(NOTE_INSEE));
  na.ok(b.includes(DETAIL_INONDATION));
});

Deno.test('Compatibilité : risk-study antérieur → aucun champ RISQUES-4 inventé, catégorie sans note = NON MESURÉ comme avant', () => {
  const s = index.summarizeRisks(reponseAncienne());
  na.ok(!('categories_partielles' in s.confiance));
  na.ok(!('consigne_categories' in s));
  for (const c of s.categories) for (const k of ['mesure', 'libelle', 'criteres_non_mesures', 'niveau_minimal']) na.ok(!(k in c), k);
  na.ok(!('ppri_au_point' in s.faits.inondation) && !('detail' in s.faits.inondation) && !('gaspar_note_insee' in s.faits));
  const b: string = index.buildRiskStudyBlock(reponseAncienne());
  na.ok(b.includes('- Pollution : NON MESURÉ (aucune source disponible)'));
  // ppri vrai, même sans ppri_au_point : jamais « aucun PPRI ».
  na.match(s.faits.inondation.consigne, /jamais « aucun PPRI »/);
});

Deno.test('RISQUES-4 → get_ppr_detail : portée du test relayée, « formellement incluse » interdite', () => {
  const portee = 'un point (centre de la parcelle) dans le périmètre numérisé du PPR — ni toute la parcelle, ni la zone réglementaire';
  const r = index.summarizePprDedicated({ status: 'ok', summary: '3 PPR', stats: { nb_ppr: 3, portee_test_perimetre: portee }, items: [] });
  na.equal(r.data.portee_test_perimetre, portee);
  na.match(r.data.consigne_perimetre, /N’écris jamais « formellement incluse »/);
  na.match(r.data.consigne_perimetre, /zone réglementaire reste à lire dans le PPR/);
  // Version antérieure de ppr-detail-v1 : rien d'ajouté.
  const a = index.summarizePprDedicated({ status: 'ok', summary: '3 PPR', stats: { nb_ppr: 3 }, items: [] });
  na.ok(!('portee_test_perimetre' in a.data) && !('consigne_perimetre' in a.data));
});

Deno.test('Textes ajoutés : jamais « conforme »', () => {
  const textes = [JSON.stringify(index.summarizeRisks(reponseRisques4())), index.buildRiskStudyBlock(reponseRisques4()),
    JSON.stringify(index.summarizePprDedicated({ status: 'ok', stats: { portee_test_perimetre: 'x' }, items: [] }))];
  for (const t of textes) na.ok(!/conforme/i.test(t));
});
