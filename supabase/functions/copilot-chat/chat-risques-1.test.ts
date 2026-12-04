// supabase/functions/copilot-chat/chat-risques-1.test.ts
// CHAT-RISQUES-1 — une donnée de risques ABSENTE ne doit jamais se lire comme une absence de risque, ni dans le
// résultat de l'outil (summarizeRisks) ni dans le bloc « Étude de risques » (buildRiskStudyBlock).
// Cas réel : Paris 16e, Géorisques /rga renvoie un corps vide hors zone d'exposition → RISQUES-3 renvoie
// argiles { niveau_alea: null, risk_level: 'inconnu', disponible: false, detail }. Le chat taisait la ligne argiles.
// Compatibilité : risk-study AVANT RISQUES-3 (sans `disponible`) doit continuer à fonctionner.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { executerOutilCommandeImage } from './agent/commande-image.ts';

// index.ts appelle Deno.serve à l'import : on le neutralise le temps de l'import (Deno comme Node).
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const DETAIL_PARIS = 'Aléa retrait-gonflement des argiles : non disponible (Géorisques n’a renvoyé aucune valeur pour ce point) — à vérifier, ce n’est pas une absence de risque.';

/** Réponse risk-study complète, toutes sources mesurées (Ascain-like). `modif` ajuste `data`. */
// deno-lint-ignore no-explicit-any
function reponse(modif: (d: any) => void = () => {}): any {
  const data: any = {
    inondation: { zone_inondable: true, ppri: true, risk_level: 'moyen', coverage: 'ok' },
    seisme: { zone: 4, libelle: 'Moyen', risk_level: 'fort', coverage: 'ok' },
    argiles: { niveau_alea: 'Exposition moyenne', risk_level: 'moyen', coverage: 'ok' },
    radon: { classe_potentiel: 3, libelle: 'Significatif', risk_level: 'fort', coverage: 'ok' },
    icpe: { count: 4, truncated: false, coverage: 'ok', seveso_haut_count: 0, seveso_bas_count: 0, risk_level: 'faible' },
    sis: { count: 0, truncated: false, coverage: 'ok', risk_level: 'nul' },
    cavites: { count: 2, truncated: false, coverage: 'ok', risk_level: 'faible' },
    mouvements_terrain: { count: 1, truncated: false, coverage: 'ok', risk_level: 'faible' },
    feux_foret: { zone_risque: false, obligation_debroussaillement: false, risk_level: 'nul', coverage: 'ok' },
    gaspar: { catnat_count: 7, catnat_truncated: false, ppr_count: 2, ppr_truncated: false, coverage: 'ok' },
  };
  modif(data);
  return {
    success: true,
    meta: { commune_nom: 'Ascain', commune_insee: '64065', departement: '64' },
    scores: { global: 60, naturels: 50, technologiques: 80, pollution: 90, geotechniques: 55, criteres_mesures: 9, criteres_total: 9, coverage: 'ok', categories_non_mesurees: [] },
    categories: [], insights: [], data,
  };
}

const argilesParisRisques3 = (d: any) => {
  d.argiles = { niveau_alea: null, code_exposition: null, risk_level: 'inconnu', coverage: 'no_data', disponible: false, motif_indisponible: 'vide', detail: DETAIL_PARIS };
};
const lignesArgiles = (bloc: string) => bloc.split('\n').filter((l) => /argiles/i.test(l));
const sansConforme = (t: string) => na.ok(!/\bconforme\b/i.test(t), `« conforme » interdit : ${t}`);

Deno.test('argiles indisponibles (RISQUES-3, Paris) : relayées dans l’outil ET écrites dans le bloc, jamais tues', () => {
  const s = index.summarizeRisks(reponse(argilesParisRisques3));
  na.equal(s.faits.argiles.disponible, false);
  na.equal(s.faits.argiles.detail, DETAIL_PARIS);
  na.equal(s.faits.argiles.niveau_alea, null);
  na.ok(s.donnees_non_disponibles, 'la liste des données non disponibles doit exister');
  na.ok(s.donnees_non_disponibles.liste.some((x: string) => x.startsWith('Retrait-gonflement argiles') && x.includes(DETAIL_PARIS)));
  na.equal(s.donnees_non_disponibles.liste.length, 1, JSON.stringify(s.donnees_non_disponibles.liste));

  const bloc = index.buildRiskStudyBlock(reponse(argilesParisRisques3));
  const l = lignesArgiles(bloc);
  na.equal(l.length, 1, bloc);
  na.match(l[0]!, /^- Retrait-gonflement argiles : NON DISPONIBLE — ne pas écrire « aléa nul », « aucun » ni « faible »/);
  na.ok(l[0]!.includes(DETAIL_PARIS));
  na.ok(!/argiles : aléa/.test(bloc));
  sansConforme(bloc); sansConforme(JSON.stringify(s));
});

Deno.test('argiles disponibles (RISQUES-3) : niveau écrit, aucune mention « non disponible »', () => {
  const r = reponse((d) => { d.argiles = { niveau_alea: 'Exposition forte', code_exposition: '3', risk_level: 'fort', coverage: 'ok', disponible: true, motif_indisponible: null, detail: 'Aléa retrait-gonflement des argiles : Exposition forte.' }; });
  const s = index.summarizeRisks(r);
  na.equal(s.faits.argiles.disponible, true);
  na.equal(s.donnees_non_disponibles, undefined);
  const bloc = index.buildRiskStudyBlock(r);
  na.deepEqual(lignesArgiles(bloc), ['- Retrait-gonflement argiles : aléa Exposition forte']);
});

Deno.test('risk-study AVANT RISQUES-3 (sans `disponible`) : forme des faits inchangée, aucune clé ajoutée', () => {
  const s = index.summarizeRisks(reponse());
  na.deepEqual(s.faits.argiles, { niveau_alea: 'Exposition moyenne', niveau_risque: 'moyen' });
  na.equal(s.donnees_non_disponibles, undefined);
  const bloc = index.buildRiskStudyBlock(reponse());
  na.ok(!/NON MESURÉ|NON DISPONIBLE|NON CONFIRMÉ/.test(bloc), bloc);
  na.deepEqual(lignesArgiles(bloc), ['- Retrait-gonflement argiles : aléa Exposition moyenne']);
});

Deno.test('risk-study AVANT RISQUES-3, argiles muettes (niveau_alea null) : « NON MESURÉ », jamais tues', () => {
  const r = reponse((d) => { d.argiles = { niveau_alea: null, risk_level: 'inconnu', coverage: 'no_data' }; });
  const s = index.summarizeRisks(r);
  na.deepEqual(s.faits.argiles, { niveau_alea: null, niveau_risque: 'inconnu' });
  na.ok(s.donnees_non_disponibles.liste.some((x: string) => x.startsWith('Retrait-gonflement argiles')));
  const l = lignesArgiles(index.buildRiskStudyBlock(r));
  na.equal(l.length, 1);
  na.match(l[0]!, /NON MESURÉ .* ne pas écrire « aléa nul », « aucun » ni « faible »/);
});

Deno.test('radon et feux de forêt muets : écrits « NON MESURÉ » (ils étaient tus)', () => {
  const r = reponse((d) => {
    d.radon = { classe_potentiel: null, libelle: 'Inconnu', risk_level: 'inconnu', coverage: 'no_data' };
    d.feux_foret = { zone_risque: null, obligation_debroussaillement: null, risk_level: 'inconnu', coverage: 'no_data' };
  });
  const bloc = index.buildRiskStudyBlock(r);
  na.match(bloc, /- Radon : NON MESURÉ .*ne pas écrire « faible » ni « aucun »/);
  na.match(bloc, /- Feux de forêt : NON MESURÉ .*ne pas conclure « hors zone »/);
  const liste: string[] = index.summarizeRisks(r).donnees_non_disponibles.liste;
  na.ok(liste.some((x) => x.startsWith('Radon')));
  na.ok(liste.some((x) => x.startsWith('Feux de forêt')));
});

Deno.test('GASPAR partiel (CatNat ou PPR sans réponse) : ni « 0 », ni « hors zone » confirmé', () => {
  const r = reponse((d) => {
    d.gaspar = { catnat_count: 0, catnat_truncated: false, ppr_count: 0, ppr_truncated: false, coverage: 'partial' };
    d.inondation = { zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'partial' };
  });
  const bloc = index.buildRiskStudyBlock(r);
  na.ok(!/Arrêtés CatNat : 0/.test(bloc), bloc);
  na.ok(!/hors zone \(donnée GASPAR confirmée\)/.test(bloc), bloc);
  na.match(bloc, /- Inondation : NON CONFIRMÉ/);
  na.match(bloc, /- Arrêtés CatNat : NON CONFIRMÉ/);
  na.match(bloc, /- PPR : NON CONFIRMÉ/);
  const liste: string[] = index.summarizeRisks(r).donnees_non_disponibles.liste;
  na.equal(liste.length, 3, JSON.stringify(liste));
  sansConforme(bloc);
});

Deno.test('GASPAR partiel avec des arrêtés CatNat : le décompte reste écrit', () => {
  const r = reponse((d) => { d.gaspar = { catnat_count: 5, catnat_truncated: false, ppr_count: 0, ppr_truncated: false, coverage: 'partial' }; });
  const bloc = index.buildRiskStudyBlock(r);
  na.match(bloc, /- Arrêtés CatNat : 5\n/);
  na.match(bloc, /- PPR : NON CONFIRMÉ/);
});

Deno.test('GASPAR muet : CatNat ET PPR « NON MESURÉ »', () => {
  const r = reponse((d) => {
    d.gaspar = { catnat_count: 0, ppr_count: 0, coverage: 'error' };
    d.inondation = { zone_inondable: null, ppri: null, risk_level: 'inconnu', coverage: 'no_data' };
  });
  const bloc = index.buildRiskStudyBlock(r);
  na.match(bloc, /- Arrêtés CatNat : NON MESURÉ/);
  na.match(bloc, /- PPR : NON MESURÉ .*« aucun PPR »/);
  na.ok(index.summarizeRisks(r).donnees_non_disponibles.liste.some((x: string) => x.startsWith('Arrêtés CatNat et PPR')));
});

Deno.test('ICPE / SIS / cavités / mouvements muets : nommés dans la liste de l’outil', () => {
  const muet = { count: 0, truncated: false, coverage: 'error', risk_level: 'inconnu' };
  const r = reponse((d) => { d.icpe = { ...muet }; d.sis = { ...muet }; d.cavites = { ...muet }; d.mouvements_terrain = { ...muet }; });
  const liste: string[] = index.summarizeRisks(r).donnees_non_disponibles.liste;
  for (const nom of ['ICPE', 'Sites pollués', 'Cavités', 'Mouvements de terrain']) na.ok(liste.some((x) => x.startsWith(nom)), nom);
  const s = JSON.stringify(index.summarizeRisks(r).donnees_non_disponibles);
  sansConforme(s);
});

Deno.test('commande-image « suivre » : data = réponse sans la clé ok (comportement inchangé après retrait de _ok)', async () => {
  const corps = { ok: true, etape: 'suivi', commande_id: 'c1', statut: 'soumise', texte: 'Rendu en cours.' };
  const r = await executerOutilCommandeImage({ operation: 'suivre', commande_id: 'c1' }, {
    appeler: async () => ({ statut: 200, corps }), texteRecu: 'où en est ma commande ?', tour: {}, conversationId: null,
  });
  na.equal(r.status, 'ok');
  na.deepEqual(r.data, { etape: 'suivi', commande_id: 'c1', statut: 'soumise', texte: 'Rendu en cours.' });
  na.equal(corps.ok, true, 'la réponse reçue ne doit pas être modifiée');
});
