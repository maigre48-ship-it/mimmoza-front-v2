// src/spaces/copilot/rendu/relecturePlan16.test.ts
// LECTURE-PLANS-16 — logique pure du site pour la relecture v2 : options désactivées par défaut (décision d'Albé du
// 09/12), DXF relisible seulement sur option, contrôles relus sans confiance et mis en phrases, lot de tuiles de la
// mémoire du serveur non pris pour la page, coût cumulé ; image d'un DXF tirée de SES entités (paquet importPlans réel,
// DXF synthétique). Données FICTIVES ; aucun réseau.
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan16.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { validerCartePlan } from './cartePlan.ts';
import {
  contexteDeCarte, controlesSurs, cumulerCouts, depuisLigneServeur, lireReponseRelecture, phrasesControles, planResumeDeNiveau, relectureSure,
  RELECTURE_DXF_ACTIVE, RELECTURE_PAR_TUILES_ACTIVE, sourcesRelecturePlans,
} from './relecturePlan.ts';
import { boiteDxf, dessinDxf, lirePageDxf, pxParUniteLisible, TEXTE_DXF_VISE_PX, type PaquetDxf } from './relecturePlanDxf.ts';
import { validerReponse } from '../../../../supabase/functions/_shared/plans/relecture.ts';
import * as paquet from '../../../../supabase/functions/_shared/importPlans/importPlans.mjs';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const carteBrute = (fichier: string) => ({
  statut: 'partiel', fichier, resume: 'Plan fictif', echelle: null, nombreNiveaux: 2,
  niveaux: [
    { id: 'n0', libelle: 'Rez-de-chaussée', murs: 8, ouvertures: 0, pieces: [{ id: 'n0/p1', nom: 'Séjour', surface: 24.1, nature: 'lu', isolee: true }] },
    { id: 'n1', libelle: 'R+1', murs: 8, ouvertures: 2, pieces: [{ id: 'n1/p1', nom: 'Chambre', surface: 11.2, nature: 'mesure', isolee: true }] },
  ],
  incertitudes: [], questions: [],
});
const carte = validerCartePlan(carteBrute('plan.dxf'))!;
const plan = planResumeDeNiveau(carte, carte.niveaux[0]!);

test('options désactivées par défaut ; DXF relisible seulement si l’option est passée', () => {
  na.equal(RELECTURE_PAR_TUILES_ACTIVE, false);
  na.equal(RELECTURE_DXF_ACTIVE, false);
  const calls = [{ id: 'a1', status: 'success', input: { pieces_jointes: [`${UID}/c/20261209-100000-plan.dxf`] }, output: { mimmoza_plan: carteBrute('plan.dxf') } }];
  na.equal(sourcesRelecturePlans(calls, null, 0)[0], null);
  na.deepEqual(sourcesRelecturePlans(calls, null, 0, { dxf: true })[0], { chemin: `${UID}/c/20261209-100000-plan.dxf`, type: 'dxf', appelId: 'a1', recent: false });
  na.deepEqual(contexteDeCarte(carte, 'dxf'), { niveaux_carte: ['Rez-de-chaussée', 'R+1'], format: 'dxf' });
});

const relectureAvecControles = () => {
  const v = validerReponse({ lisible: true, pieces: [], controles: {
    type_feuille: { type: 'facade', texte_lu: 'FAÇADE NORD', justification: null },
    niveaux: [{ nom: 'R+1', texte_lu: 'Plancher haut R+1' }],
    cotes: { presentes: true, exemple_lu: '2,50', justification: null },
    ouvertures_douteuses: [{ piece_id: null, description: 'Baie sans arc', justification: 'Troisième travée depuis la gauche.' }],
  } }, plan, { niveauxCarte: ['Rez-de-chaussée', 'R+1'], format: 'dxf' });
  if (!v.ok) throw new Error(v.erreur);
  return v.relecture;
};

test('contrôles : relus sans confiance depuis la réponse du serveur, mis en phrases, alertes du code gardées', () => {
  const r = relectureAvecControles();
  const rep = lireReponseRelecture(200, JSON.parse(JSON.stringify({ ok: true, relecture: r, cout: { jetons: 1, jetons_reserves: 3, eur_ht: 0.1 } })));
  na.equal(rep.ok, true); if (!rep.ok) return;
  const c = rep.relecture.controles!;
  na.equal(c.feuille.type, 'facade');
  na.equal(c.alertes.length, 4);
  const p = phrasesControles(c);
  na.equal(p[0], 'Type de feuille : façade — écrit : « FAÇADE NORD ».');
  na.equal(p[1], 'Niveau(x) écrit(s) sur la page : R+1.');
  na.equal(p[2], 'Cotes : présentes (par exemple « 2,50 »).');
  na.match(p[3], /Baie sans arc/);
  // Contrôles mal formés → ignorés (la relecture reste lisible) ; relecture antérieure sans contrôles → inchangée.
  na.equal(controlesSurs({ feuille: { type: 'plan_volant' }, niveaux: {}, cotes: {} }), null);
  const sans = relectureSure({ ...r, controles: 'x' });
  na.ok(sans && !('controles' in sans));
});

test('mémoire du serveur : un LOT de tuiles n’est pas la relecture de la page ; coût des lots cumulé', () => {
  const r = { ...relectureAvecControles(), tuiles: { indices: [0, 1, 2, 3], total: 20, pxParMm: 4, lot: 1, lots: 5 } };
  const ligne = { id: 'l1', page: 1, relecture: r, decisions: {}, application: null, cout_jetons: 2, cout_jetons_reserves: 5, cout_eur_ht: '0.2', modele: 'claude-sonnet-4-6', cree_le: '2026-12-09T10:00:00Z' };
  na.equal(depuisLigneServeur(ligne), null);
  const complet = depuisLigneServeur({ ...ligne, relecture: { ...r, tuiles: { ...r.tuiles, lots: 1, lot: 1 } } });
  na.equal(complet?.relecture.tuiles?.total, 20);
  na.deepEqual(cumulerCouts([{ jetons: 2, jetonsReserves: 5, eurHT: 0.2 }, { jetons: 1, jetonsReserves: 5, eurHT: 0.1 }]), { jetons: 3, jetonsReserves: 10, eurHT: 0.3 });
});

// DXF synthétique (unités : m) : un mur, un arc de porte, deux textes.
const DXF = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', 'MURS', '10', '0', '20', '0', '11', '10', '21', '0',
  '0', 'LINE', '8', 'MURS', '10', '0', '20', '0', '11', '0', '21', '6',
  '0', 'ARC', '8', 'PORTES', '10', '5', '20', '0', '40', '0.9', '50', '0', '51', '90',
  '0', 'TEXT', '8', 'TEXTES', '10', '2', '20', '3', '40', '0.25', '1', 'SEJOUR',
  '0', 'TEXT', '8', 'TEXTES', '10', '2', '20', '2.5', '40', '0.18', '1', '24,10 m²',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');

test('DXF : image tirée de SES entités (traits, arc, textes), y retourné, échelle lisible fixée par les textes', () => {
  const page = lirePageDxf(new TextEncoder().encode(DXF), 'plan.dxf', paquet as unknown as PaquetDxf);
  na.ok(page.traits.length >= 2, `traits ${page.traits.length}`);
  na.ok(page.arcs.length >= 1, `arcs ${page.arcs.length}`);
  na.deepEqual(page.textes.map((t) => t.contenu).sort(), ['24,10 m²', 'SEJOUR']);
  na.ok(boiteDxf(page));
  const k = pxParUniteLisible(page)!;
  na.equal(Math.round(k * 0.18 * 10) / 10, TEXTE_DXF_VISE_PX);
  const d = dessinDxf(page, { coteLong: 1568 })!;
  na.equal(Math.max(d.largeurPx, d.hauteurPx), 1568);
  // Le point (0, 6) du DXF (le plus haut du dessin) est dessiné en haut de l'image, à la marge ; (0, 0) plus bas.
  const vertical = d.traits.find((t) => t[0] === t[2])!;
  const [, yBas, , yHaut] = page.traits.find((t) => t.a.x === t.b.x)!.a.y === 0 ? vertical : [0, vertical[3], 0, vertical[1]];
  na.equal(Math.round(yHaut), 16); na.ok(yBas > yHaut);
  na.ok(d.textes.every((t) => t.taille >= 1));
  na.equal(dessinDxf({ traits: [], arcs: [], textes: [] }), null);
});
