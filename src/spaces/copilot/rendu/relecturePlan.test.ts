// src/spaces/copilot/rendu/relecturePlan.test.ts
// RELECTURE-PLANS-1 — logique pure de la revue des corrections (site). Données FICTIVES.
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { cartesPlanDesOutils, validerCartePlan } from './cartePlan.ts';
import {
  aDecider, cleMemoire, correctionsAcceptees, decider, dimensionsCible, ecrireMemoire, FENETRE_AUTOMATIQUE_MS, libelleCout, lireMemoire,
  lireReponseRelecture, messageCorrectionsValidees, pageParDefaut, planResumeDeNiveau, relectureSure, sourcesRelecturePlans, type Memoire,
} from './relecturePlan.ts';
import { validerReponse } from '../../../../supabase/functions/_shared/plans/relecture.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const carteBrute = (fichier: string) => ({
  statut: 'partiel', fichier, resume: 'Plan fictif', echelle: { valeur: 0.01, nature: 'lu' }, nombreNiveaux: 1,
  niveaux: [{ id: 'n0', libelle: 'Rez-de-chaussée', murs: 12, ouvertures: 5, pieces: [
    { nom: 'Séjour', surface: 24.1, nature: 'lu', isolee: true },
    { nom: 'Chambre', surface: 11.2, nature: 'mesure', isolee: true },
    { nom: null, surface: null, nature: 'hypothese', isolee: false },
  ] }],
  incertitudes: [], questions: [],
});
const appel = (id: string, fichiers: string[], fichier: string, status = 'success') => ({ id, status, name: 'analyser_plan', input: { pieces_jointes: fichiers }, output: { mimmoza_plan: carteBrute(fichier) } });
const T0 = Date.parse('2026-12-03T10:00:00Z');

test('sources alignées sur les cartes ; chemin retrouvé par le nom ; DXF sans relecture ; récence', () => {
  const calls = [
    appel('a1', [`${UID}/c/20261203-095900-rdc.pdf`, `${UID}/c/20261203-095901-etage.pdf`], 'etage.pdf'),
    { id: 'x', status: 'success', name: 'autre', output: { rien: 1 } },
    appel('a2', [`${UID}/c/20261203-095900-plan.dxf`], 'plan.dxf'),
    appel('a3', [`${UID}/c/20261203-095900-scan.jpg`], 'scan.jpg'),
    appel('a4', [`${UID}/c/20261203-095900-encours.pdf`], 'encours.pdf', 'running'),
  ];
  na.equal(cartesPlanDesOutils(calls).length, 3);
  const s = sourcesRelecturePlans(calls, '2026-12-03T09:59:30Z', T0);
  na.equal(s.length, 3);
  na.deepEqual(s[0], { chemin: `${UID}/c/20261203-095901-etage.pdf`, type: 'pdf', appelId: 'a1', recent: true });
  na.equal(s[1], null);
  na.deepEqual(s[2], { chemin: `${UID}/c/20261203-095900-scan.jpg`, type: 'image', appelId: 'a3', recent: true });
  // Historique : plus de 15 minutes → pas de lancement automatique.
  na.equal(sourcesRelecturePlans(calls, T0 - FENETRE_AUTOMATIQUE_MS - 1, T0)[0]?.recent, false);
  na.equal(sourcesRelecturePlans(calls, undefined, T0)[0]?.recent, false);
});

test('résumé du niveau envoyé à la relecture : surface écrite (lu) ≠ aire mesurée (mesure)', () => {
  const c = validerCartePlan(carteBrute('rdc.pdf'))!;
  const p = planResumeDeNiveau(c, c.niveaux[0]);
  na.deepEqual(p.pieces.map((x) => [x.id, x.nom, x.surfaceEcrite, x.aireMesuree, x.statut, x.contourIsole]), [
    ['p1', 'Séjour', 24.1, null, 'lu', true], ['p2', 'Chambre', null, 11.2, 'mesure', true], ['p3', null, null, null, 'hypothese', false],
  ]);
  na.deepEqual(p.echelle, { metresParUnite: 0.01, nature: 'lu' });
  na.equal(p.murs, 12); na.equal(p.ouvertures, 5);
});

test('page par défaut et taille de rendu (côté long 1568 px)', () => {
  na.deepEqual(pageParDefaut(0, 1, 3), { page: 1, certaine: true });
  na.deepEqual(pageParDefaut(1, 3, 3), { page: 2, certaine: true });
  na.deepEqual(pageParDefaut(5, 3, 6), { page: 3, certaine: false });
  na.deepEqual(dimensionsCible(1191, 842, 1568, true), { largeur: 1568, hauteur: 1108, echelle: 1568 / 1191 });
  na.equal(dimensionsCible(4000, 3000).largeur, 1568);
  na.equal(dimensionsCible(4000, 3000).hauteur, 1176);
  na.deepEqual(dimensionsCible(800, 600), { largeur: 800, hauteur: 600, echelle: 1 });
});

const PLAN = planResumeDeNiveau(validerCartePlan(carteBrute('rdc.pdf'))!, validerCartePlan(carteBrute('rdc.pdf'))!.niveaux[0]);
const relecture = () => {
  const v = validerReponse({ lisible: true, pieces: [
    { piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.' },
    { piece_id: 'p2', verdict: 'ok', valeur_vue: null, texte_lu: null, justification: 'Concorde.' },
    { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'WC', surface_vue: '1,60', texte_lu: 'WC 1,60 m²', justification: 'Près de l’entrée.' },
  ] }, PLAN);
  if (!v.ok) throw new Error(v.erreur);
  return v.relecture;
};

test('rien n’est appliqué sans clic : décisions pièce par pièce, message des seules corrections acceptées', () => {
  const r = relecture();
  na.deepEqual(aDecider(r).map((c) => c.id), ['p1', 'manquante-1']);
  na.equal(messageCorrectionsValidees('rdc.pdf', 'Rez-de-chaussée', r, {}), null);
  let d = decider({}, 'p1', 'accepte');
  d = decider(d, 'manquante-1', 'refuse');
  na.deepEqual(correctionsAcceptees(r, d).map((c) => c.id), ['p1']);
  const m = messageCorrectionsValidees('rdc.pdf', 'Rez-de-chaussée', r, d)!;
  na.match(m, /Séjour → surface 24,7 m²/);
  na.match(m, /écrit sur le plan : « Séjour 24,70 m² »/);
  na.ok(!m.includes('WC'));
  // Un second clic sur la même décision la retire.
  na.deepEqual(decider(d, 'p1', 'accepte'), { 'manquante-1': 'refuse' });
});

test('réponse du serveur relue sans confiance ; erreurs en français', () => {
  const r = relecture();
  const ok = lireReponseRelecture(200, { ok: true, relecture: r, cout: { jetons: 1, jetons_reserves: 3, eur_ht: 0.1 } });
  na.equal(ok.ok, true);
  if (ok.ok) { na.deepEqual(ok.cout, { jetons: 1, jetonsReserves: 3, eurHT: 0.1 }); na.equal(libelleCout(ok.cout), 'Relecture : 1 jeton (0,10 € HT)'); }
  na.equal(lireReponseRelecture(200, { ok: true, relecture: { ...r, version: 'autre' }, cout: { jetons: 1, jetons_reserves: 3, eur_ht: 0.1 } }).ok, false);
  na.equal(relectureSure({ ...r, pieces: [{ id: 'p1', verdict: 'supprimer' }] }), null);
  const solde = lireReponseRelecture(402, { ok: false, code: 'solde_insuffisant', message: 'Solde insuffisant : …' });
  na.deepEqual(solde, { ok: false, code: 'solde_insuffisant', message: 'Solde insuffisant : …' });
  const s401 = lireReponseRelecture(401, { success: false, error: 'UNAUTHORIZED' });
  na.equal(s401.ok, false);
  if (!s401.ok) na.match(s401.message, /reconnectez-vous/);
});

test('mémoire locale : une relecture payée n’est pas relancée ; contenu altéré ignoré', () => {
  const stock = new Map<string, string>();
  const m: Memoire = { getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => { stock.set(k, v); } };
  const cle = cleMemoire('a1', 'n0');
  na.equal(lireMemoire(m, cle), null);
  ecrireMemoire(m, cle, { page: 2, relecture: relecture(), cout: { jetons: 1, jetonsReserves: 3, eurHT: 0.1 }, decisions: { p1: 'accepte' }, envoye: false });
  const lu = lireMemoire(m, cle)!;
  na.equal(lu.page, 2); na.deepEqual(lu.decisions, { p1: 'accepte' }); na.equal(lu.relecture.pieces.length, 3);
  stock.set(cle, '{"page":1,"relecture":{"version":"x"}}');
  na.equal(lireMemoire(m, cle), null);
  stock.set(cle, 'pas du json');
  na.equal(lireMemoire(m, cle), null);
  na.equal(lireMemoire(null, cle), null);
});
