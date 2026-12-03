// supabase/functions/_shared/plans/relecture.test.ts
// RELECTURE-PLANS-1 — module pur de la relecture visuelle : demande, validation stricte, rejet des inventions, coût.
// Plan FICTIF (aucun plan de tiers). Deno : deno test --no-lock --no-check -A <ce fichier>
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre de la demande construite */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import {
  CONSIGNE_SYSTEME, construireDemande, debitRelecture, decisionSolde, dimensionsPng, estimerJetonsEntree, extraireSortieOutil,
  jetonsImage, lireSurface, MAX_JETONS_SORTIE, nombresDuTexte, NOM_OUTIL_REPONSE, plafondRelecture, propositions,
  resumerNiveauPlanReconnu, usageReel, validerEntreeRelecture, validerReponse, type EntreeRelecture,
} from './relecture.ts';
import { JETON_VALEUR_EUR, MARGE_CHAT, USD_VERS_EUR } from '../billing/catalogue.ts';
import { PLAN, pngFactice } from './relecture.fixtures.ts';

const corps = (extra: Record<string, unknown> = {}) => ({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1, ...extra });
const entree = (): EntreeRelecture => { const v = validerEntreeRelecture(corps()); if (!v.ok) throw new Error(v.message); return v.entree; };

Deno.test('dimensions lues dans l’en-tête PNG ; un JPEG ou un texte est refusé', () => {
  na.deepEqual(dimensionsPng(pngFactice(1568, 1109)), { largeur: 1568, hauteur: 1109 });
  na.equal(dimensionsPng(btoa('\xff\xd8\xff\xe0' + 'x'.repeat(50))), null);
  na.equal(dimensionsPng('pas du base64 !'), null);
});

Deno.test('entrée : validation stricte (image, côté long, plan, pièces, page)', () => {
  na.equal(validerEntreeRelecture(corps()).ok, true);
  const refus = (c: unknown, motif: RegExp) => { const v = validerEntreeRelecture(c); na.equal(v.ok, false); if (!v.ok) na.match(v.message, motif); };
  refus(null, /corps JSON/);
  refus(corps({ image_png_base64: '' }), /PNG/);
  refus(corps({ image_png_base64: pngFactice(2000, 1000) }), /côté long/);
  refus(corps({ image_png_base64: pngFactice(1568, 100) }), /côté court/);
  refus(corps({ image_png_base64: btoa('GIF89a' + 'x'.repeat(60)) }), /PNG/);
  refus(corps({ plan: { ...PLAN, pieces: [PLAN.pieces[0], PLAN.pieces[0]] } }), /id unique/);
  refus(corps({ plan: { ...PLAN, murs: -1 } }), /entiers/);
  refus(corps({ plan: { ...PLAN, pieces: [{ ...PLAN.pieces[0], surfaceEcrite: 'vingt' }] } }), /hors bornes/);
  refus(corps({ page: 0 }), /page/);
  refus(corps({ image_png_base64: 'A'.repeat(5 * 1024 * 1024 + 4) }), /trop lourde/);
});

Deno.test('demande : image en premier, résumé des pièces, sortie forcée par l’outil, consigne anti-invention', () => {
  const d = construireDemande(entree(), 'claude-sonnet-4-6') as any;
  na.equal(d.model, 'claude-sonnet-4-6');
  na.equal(d.max_tokens, MAX_JETONS_SORTIE);
  na.deepEqual(d.tool_choice, { type: 'tool', name: NOM_OUTIL_REPONSE });
  na.equal(d.tools.length, 1);
  na.equal(d.messages[0].content[0].type, 'image');
  na.equal(d.messages[0].content[0].source.media_type, 'image/png');
  const texte = d.messages[0].content[1].text as string;
  for (const m of ['"id":"p1"', '"surface_ecrite_m2":24.1', '"aire_mesuree_m2":11.2', '"murs":14', '"ouvertures":6']) na.ok(texte.includes(m), m);
  na.match(CONSIGNE_SYSTEME, /Ne jamais inventer/);
  na.match(CONSIGNE_SYSTEME, /VISIBLE/);
  na.equal(d.temperature, undefined);
});

const ok = (piece_id: string) => ({ piece_id, verdict: 'ok', valeur_vue: null, texte_lu: null, justification: 'Étiquette concordante.' });

Deno.test('réponse : corrections valides normalisées, pièce non citée = non relue (jamais ok par défaut)', () => {
  const v = validerReponse({
    lisible: true,
    pieces: [
      { piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70 m²', texte_lu: 'SÉJOUR 24,70 m²', justification: 'Étiquette au centre du séjour.' },
      { piece_id: 'p3', verdict: 'nom_a_corriger', valeur_vue: 'Cuisine', texte_lu: 'Cuisine 8,40 m²', justification: 'Étiquette en bas à droite.' },
      { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'WC', surface_vue: '1,60', texte_lu: 'WC 1,60 m²', justification: 'Petite pièce près de l’entrée.' },
    ],
    remarque: null,
  }, PLAN);
  na.equal(v.ok, true);
  if (!v.ok) return;
  const r = v.relecture;
  na.deepEqual(r.pieces.map((p) => p.verdict), ['surface_a_corriger', 'non_relue', 'nom_a_corriger']);
  na.equal(r.pieces[0].surfaceVueM2, 24.7);
  na.equal(r.pieces[2].nomVu, 'Cuisine');
  na.equal(r.ajouts.length, 1);
  na.equal(r.ajouts[0].surfaceVueM2, 1.6);
  na.equal(r.rejetees.length, 0);
  na.equal(propositions(r).length, 3);
});

Deno.test('réponse : toute proposition inventée ou sans élément visible est rejetée', () => {
  const v = validerReponse({
    lisible: true,
    pieces: [
      // surface absente du texte recopié (valeur calculée ou inventée)
      { piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '26', texte_lu: 'Séjour 24,10 m²', justification: 'Calculée.' },
      // nom absent du texte lu
      { piece_id: 'p3', verdict: 'nom_a_corriger', valeur_vue: 'Cellier', texte_lu: 'Cuisine', justification: 'Étiquette.' },
      // pièce inconnue
      { piece_id: 'p9', verdict: 'piece_en_trop', valeur_vue: null, texte_lu: null, justification: 'Aucune cloison à cet endroit.' },
      // sans texte lu
      { piece_id: 'p2', verdict: 'surface_a_corriger', valeur_vue: '12', texte_lu: null, justification: 'Vu.' },
      // pièce manquante sans texte lu
      { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'Bureau', texte_lu: null, justification: 'Probable.' },
      // verdict inconnu
      { piece_id: 'p2', verdict: 'a_supprimer', valeur_vue: null, texte_lu: null, justification: 'x' },
      // justification trop courte pour une pièce en trop
      { piece_id: 'p2', verdict: 'piece_en_trop', valeur_vue: null, texte_lu: null, justification: 'non' },
      // surface identique à la lecture : pas une correction
      ok('p2'),
      { piece_id: 'p2', verdict: 'contour_douteux', valeur_vue: null, texte_lu: null, justification: 'Doublon de la même pièce.' },
    ],
  }, PLAN);
  na.equal(v.ok, true);
  if (!v.ok) return;
  na.equal(propositions(v.relecture).length, 0);
  na.deepEqual(v.relecture.rejetees.map((r) => r.raison), [
    'surface absente du texte lu sur l’image', 'nom absent du texte lu sur l’image', 'pièce inconnue du résumé',
    'surface proposée illisible ou sans texte lu', 'pièce manquante sans nom, texte lu ou justification', 'verdict inconnu',
    'justification trop courte', 'pièce citée deux fois',
  ]);
  na.deepEqual(v.relecture.pieces.map((p) => p.verdict), ['non_relue', 'ok', 'non_relue']);
});

Deno.test('réponse : surface identique, nom identique, doublon de pièce manquante → rejetés', () => {
  const v = validerReponse({ lisible: true, pieces: [
    { piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,10', texte_lu: 'Séjour 24,10 m²', justification: 'Étiquette.' },
    { piece_id: 'p2', verdict: 'nom_a_corriger', valeur_vue: 'chambre', texte_lu: 'CHAMBRE', justification: 'Étiquette.' },
    { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'Séjour', texte_lu: 'Séjour', justification: 'Étiquette.' },
  ] }, PLAN);
  na.equal(v.ok, true);
  if (v.ok) na.deepEqual(v.relecture.rejetees.map((r) => r.raison), ['surface identique à la lecture', 'nom identique à la lecture', 'pièce déjà présente']);
});

Deno.test('réponse mal formée → ok: false ; image illisible → aucune proposition', () => {
  for (const b of [null, 'texte', [], { lisible: 'oui', pieces: [] }, { lisible: true }, { lisible: true, pieces: {} }]) na.equal(validerReponse(b, PLAN).ok, false);
  const v = validerReponse({ lisible: false, pieces: [{ piece_id: 'p1', verdict: 'nom_a_corriger', valeur_vue: 'X', texte_lu: 'X', justification: 'y' }] }, PLAN);
  na.equal(v.ok, true);
  if (v.ok) { na.equal(v.relecture.lisible, false); na.equal(propositions(v.relecture).length, 0); na.ok(v.relecture.pieces.every((p) => p.verdict === 'non_relue')); }
});

Deno.test('sortie de l’outil et usage extraits de la réponse de l’API', () => {
  const rep = { content: [{ type: 'text', text: 'x' }, { type: 'tool_use', name: NOM_OUTIL_REPONSE, input: { lisible: true, pieces: [] } }], usage: { input_tokens: 3000, output_tokens: 400, cache_read_input_tokens: 0 } };
  na.deepEqual(extraireSortieOutil(rep), { lisible: true, pieces: [] });
  na.equal(extraireSortieOutil({ content: [{ type: 'tool_use', name: 'autre', input: {} }] }), null);
  na.deepEqual(usageReel(rep), { entree: 3000, sortie: 400 });
  na.equal(usageReel({}), null);
});

Deno.test('nombres et surfaces lus à la française', () => {
  na.deepEqual(nombresDuTexte('Séjour 24,10 m² — 1 024,5'), [24.1, 1024.5]);
  na.equal(lireSurface('24,70 m²'), 24.7);
  na.equal(lireSurface('entre 20 et 30'), null);
  na.equal(lireSurface('0,2'), null);
});

Deno.test('coût : même règle que le chat ; plafond calculé avant l’appel', () => {
  const ref = (e: number, s: number, tin: number, tout: number) => Math.max(1, Math.ceil(((((e * tin + s * tout) / 1e6) * USD_VERS_EUR) * MARGE_CHAT) / JETON_VALEUR_EUR));
  na.equal(debitRelecture('claude-sonnet-4-6', 5_000, 800), ref(5_000, 800, 3, 15));
  na.equal(debitRelecture('claude-sonnet-5-5', 5_000, 800), ref(5_000, 800, 2, 10));
  na.equal(debitRelecture('claude-sonnet-4-6', 0, 0), 1);
  na.equal(jetonsImage(1568, 1109), Math.ceil(1568 * 1109 / 750));
  const e = entree();
  const p = plafondRelecture(e, 'claude-sonnet-4-6');
  na.ok(p.jetonsEntreeMax >= jetonsImage(1568, 1109) + 500);
  na.equal(p.jetonsEntreeMax, estimerJetonsEntree(e));
  na.equal(p.jetons, debitRelecture('claude-sonnet-4-6', p.jetonsEntreeMax, MAX_JETONS_SORTIE));
  na.equal(p.depasse, false);
  na.ok(p.jetons <= 4, `plafond ${p.jetons}`);
  // Modèle inconnu : tarif le plus haut connu (jamais moins cher).
  na.ok(plafondRelecture(e, 'modele-inconnu').jetons >= p.jetons);
});

Deno.test('solde insuffisant → refus avec le manque ; solde suffisant → ok', () => {
  na.deepEqual(decisionSolde(10, 3), { ok: true });
  na.deepEqual(decisionSolde(3, 3), { ok: true });
  const r = decisionSolde(1, 3);
  na.equal(r.ok, false);
  if (!r.ok) { na.equal(r.manque, 2); na.match(r.message, /Solde insuffisant/); na.match(r.message, /jusqu’à 3 jetons/); }
  na.equal(decisionSolde(null, 1).ok, false);
});

Deno.test('résumé d’un niveau du PlanReconnu du Studio', () => {
  const v = (valeur: unknown, nature = 'lu') => ({ valeur, nature, source: 't' });
  const r = resumerNiveauPlanReconnu({
    echelle: { metresParUnite: v(0.01) },
    niveaux: [{ id: 'n0', libelle: 'RDC', murs: [{}, {}], ouvertures: [{}], pieces: [
      { id: 'a', nom: v('Séjour'), contour: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], surface: v(24.05, 'mesure'), surfaceEcrite: v(24.1), surfaceRetenue: v(24.1) },
      { id: 'b', nom: v('WC'), contour: null, surface: v(0, 'hypothese'), surfaceEcrite: null, surfaceRetenue: v(1.6, 'hypothese') },
    ] }],
  });
  na.deepEqual(r, {
    niveau: { id: 'n0', libelle: 'RDC' }, echelle: { metresParUnite: 0.01, nature: 'lu' }, murs: 2, ouvertures: 1,
    pieces: [
      { id: 'a', nom: 'Séjour', surfaceEcrite: 24.1, aireMesuree: 24.05, statut: 'lu', contourIsole: true },
      { id: 'b', nom: 'WC', surfaceEcrite: null, aireMesuree: null, statut: 'hypothese', contourIsole: false },
    ],
  });
  na.equal(resumerNiveauPlanReconnu({ niveaux: [] }), null);
});
