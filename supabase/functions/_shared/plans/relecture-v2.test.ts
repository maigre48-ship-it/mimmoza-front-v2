// supabase/functions/_shared/plans/relecture-v2.test.ts
// LECTURE-PLANS-16 — relecture v2 : contrôles élargis validés par le code (jamais une valeur sans indice recopié),
// alertes décidées par le code, coût de la page entière AVANT / APRÈS, grille de tuiles (A3, A1, A0, budget), fusion
// des tuiles et des lots. Réponses du modèle SIMULÉES, plan FICTIF ; aucun appel réseau, aucune dépense.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import {
  construireDemande, estimerJetonsEntree, MAX_JETONS_SORTIE, MAX_OUVERTURES_DOUTEUSES, plafondRelecture, rangNiveau, texteDemande,
  validerEntreeRelecture, validerReponse, type PlanResume, type RelectureValidee,
} from './relecture.ts';
import {
  COTE_TUILE_PX, construireDemandeTuiles, FORMATS_ISO, fusionnerRelectures, grillePapier, grillePixels, jetonsImageApi, lotsDeTuiles,
  MAX_TUILES_PAR_APPEL, MAX_TUILES_PAR_PAGE, plafondTuiles, RECOUVREMENT_PX, RESOLUTION_TUILE_PX_PAR_MM, validerEntreeTuiles, validerReponseTuiles,
  type EntreeRelectureTuiles,
} from './relectureTuiles.ts';
import { PLAN, pngFactice } from './relecture.fixtures.ts';

const ok = (piece_id: string) => ({ piece_id, verdict: 'ok', valeur_vue: null, texte_lu: null, justification: 'Étiquette concordante.' });
const CTRL_OK = {
  type_feuille: { type: 'plan_de_niveau', texte_lu: 'PLAN DU REZ-DE-CHAUSSÉE éch. 1/100', justification: 'Cartouche en bas à droite.' },
  niveaux: [{ nom: 'Rez-de-chaussée', texte_lu: 'PLAN DU REZ-DE-CHAUSSÉE éch. 1/100' }],
  cotes: { presentes: true, exemple_lu: '3,45', justification: 'Cote du séjour.' },
  ouvertures_douteuses: [{ piece_id: 'p2', description: 'Arc de porte sans baie', justification: 'Mur nord de la chambre, arc dessiné sans ouverture.' }],
};
const rep = (controles: unknown, extra: Record<string, unknown> = {}) => validerReponse({ lisible: true, pieces: [ok('p1')], remarque: null, controles, ...extra }, PLAN);

Deno.test('contrôles : valeurs recopiées acceptées, niveau concordant, aucune alerte pour un plan cohérent', () => {
  const v = rep(CTRL_OK);
  na.equal(v.ok, true); if (!v.ok) return;
  const c = v.relecture.controles!;
  na.equal(c.feuille.type, 'plan_de_niveau');
  na.deepEqual(c.niveaux.lus.map((n) => [n.nom, n.rang]), [['Rez-de-chaussée', 0]]);
  na.equal(c.niveaux.concordance, 'concorde');
  na.equal(c.cotes.etat, 'presentes');
  na.equal(c.ouverturesDouteuses.length, 1);
  na.deepEqual(c.alertes, []);
  na.equal(v.relecture.rejetees.length, 0);
});

Deno.test('contrôles : alertes DÉCIDÉES par le code (façade, autre niveau, cotes sans échelle, ouvertures non lues)', () => {
  const plan: PlanResume = { ...PLAN, echelle: null, ouvertures: 0 };
  const v = validerReponse({ lisible: true, pieces: [], controles: {
    type_feuille: { type: 'facade', texte_lu: 'FAÇADE SUD', justification: 'Titre en haut.' },
    niveaux: [{ nom: 'R+1', texte_lu: 'Plancher R+1' }, { nom: 'R+2', texte_lu: 'Plancher R+2' }],
    cotes: { presentes: true, exemple_lu: '2,70', justification: null },
    ouvertures_douteuses: [{ piece_id: null, description: 'Baie sans arc ni allège', justification: 'Façade, troisième travée à gauche.' }],
  } }, plan, { niveauxCarte: ['Rez-de-chaussée'], format: 'pdf' });
  na.equal(v.ok, true); if (!v.ok) return;
  const a = v.relecture.controles!.alertes;
  na.equal(a.length, 5, a.join('\n'));
  na.match(a[0], /« façade » \(écrit : « FAÇADE SUD »\)/);
  na.match(a[1], /« R\+1 », « R\+2 » ; la lecture a classé ce plan en « Rez-de-chaussée »/);
  na.match(a[2], /porte 2 niveaux écrits .* en a retenu 1/);
  na.match(a[3], /cotes .*« 2,70 ».* pas établi l’échelle/);
  na.match(a[4], /1 ouverture\(s\) signalée\(s\)/);
  na.equal(v.relecture.controles!.niveaux.concordance, 'different');
});

Deno.test('contrôles : toute valeur sans indice recopié est REJETÉE (jamais acceptée)', () => {
  const v = rep({
    type_feuille: { type: 'plan_de_niveau', texte_lu: 'PLAN DE MASSE', justification: 'Titre.' },
    niveaux: [
      { nom: 'R+1', texte_lu: 'Séjour 24,10 m²' },          // niveau absent du texte lu
      { nom: 'Séjour', texte_lu: 'Séjour 24,10 m²' },       // pas un nom de niveau
      { nom: 'RDC', texte_lu: null },                        // sans texte lu
    ],
    cotes: { presentes: true, exemple_lu: 'oui', justification: 'Probable.' },
    ouvertures_douteuses: [
      { piece_id: 'p9', description: 'Porte ambiguë', justification: 'Quelque part au nord du plan.' },
      { piece_id: null, description: 'x', justification: 'y' },
    ],
  });
  na.equal(v.ok, true); if (!v.ok) return;
  const c = v.relecture.controles!;
  na.equal(c.feuille.type, 'indetermine');
  na.equal(c.niveaux.lus.length, 0); na.equal(c.niveaux.concordance, 'non_lu');
  na.equal(c.cotes.etat, 'non_dit');
  na.equal(c.ouverturesDouteuses.length, 0);
  na.deepEqual(v.relecture.rejetees.map((r) => r.raison), [
    'contrôles : type de feuille contredit par le texte lu', 'contrôles : niveau absent du texte lu',
    'contrôles : « Séjour » n’est pas un nom de niveau reconnaissable', 'contrôles : niveau sans nom ou texte lu',
    'contrôles : cotes présentes sans cote recopiée', 'contrôles : ouverture douteuse dans une pièce inconnue du résumé',
    'contrôles : ouverture douteuse sans description ou justification',
  ]);
  const t = rep({ type_feuille: { type: 'coupe', texte_lu: 'Séjour', justification: 'x' }, niveaux: [], cotes: { presentes: false, exemple_lu: null, justification: 'non' }, ouvertures_douteuses: [] });
  if (t.ok) na.deepEqual(t.relecture.rejetees.map((r) => r.raison), ['contrôles : type de feuille absent du texte lu', 'contrôles : absence de cotes sans justification']);
});

Deno.test('contrôles : réponse antérieure sans bloc → aucun contrôle ; image illisible → rien n’est retenu ; listes plafonnées', () => {
  const v = validerReponse({ lisible: true, pieces: [ok('p1')] }, PLAN);
  na.equal(v.ok, true); if (v.ok) na.equal('controles' in v.relecture, false);
  const i = validerReponse({ lisible: false, pieces: [], controles: CTRL_OK }, PLAN);
  if (i.ok) { na.equal(i.relecture.controles!.feuille.type, 'indetermine'); na.equal(i.relecture.controles!.cotes.etat, 'non_dit'); }
  const beaucoup = Array.from({ length: 12 }, (_, k) => ({ piece_id: null, description: `Porte douteuse n° ${k}`, justification: 'Visible au centre de la page.' }));
  const b = rep({ ...CTRL_OK, ouvertures_douteuses: beaucoup });
  if (b.ok) na.equal(b.relecture.controles!.ouverturesDouteuses.length, MAX_OUVERTURES_DOUTEUSES);
});

Deno.test('rang des niveaux écrits à la française', () => {
  const cas: [string, number | string | null][] = [['RDC', 0], ['Rez-de-chaussée', 0], ['R+1', 1], ['R + 2', 2], ['1er étage', 1], ['2ème étage', 2], ['Étage 3', 3],
    ['Sous-sol', -1], ['R-1', -1], ['Niveau 0', 0], ['Combles', 'combles'], ['Séjour', null], ['Plan', null]];
  for (const [t, r] of cas) na.equal(rangNiveau(t), r, t);
});

// Coût de la page entière : AVANT = commit ab40fb50 (mesuré : entrée estimée 3 872 jetons, plafond 3 / 2 jetons).
const ENTREE_MAX_AVANT = 3872;
Deno.test('coût page entière AVANT / APRÈS : contrôles dans le MÊME appel, plafond inchangé, entrée estimée +15 % au plus', () => {
  const v = validerEntreeRelecture({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1 });
  if (!v.ok) throw new Error(v.message);
  const d = construireDemande(v.entree, 'claude-sonnet-4-6') as any;
  na.equal(d.tools.length, 1); na.equal(d.max_tokens, MAX_JETONS_SORTIE);
  const apres = estimerJetonsEntree(v.entree);
  na.ok(apres <= ENTREE_MAX_AVANT * 1.15, `entrée estimée ${apres} pour ${ENTREE_MAX_AVANT} avant`);
  na.equal(plafondRelecture(v.entree, 'claude-sonnet-4-6').jetons, 3);
  na.equal(plafondRelecture(v.entree, 'claude-sonnet-5-5').jetons, 2);
  // Le contexte (niveaux de la carte) n'entre pas dans l'empreinte mais figure dans la demande.
  const c = validerEntreeRelecture({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1, contexte: { niveaux_carte: ['RDC', 'R+1'], format: 'pdf' } });
  if (c.ok) na.match(texteDemande(c.entree), /\["RDC","R\+1"\]/);
  na.equal(validerEntreeRelecture({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, contexte: { format: 'dwg' } }).ok, false);
});

// ── Tuiles ───────────────────────────────────────────────────────────────────

Deno.test('grille de tuiles : 4 px/mm, recouvrement ≥ 40 mm, A3 = 4, A1 = 12, A0 = 20 tuiles, budget jamais dépassé', () => {
  const attendu: Record<string, number> = { A4: 2, A3: 4, A1: 12, A0: 20 };
  for (const [f, n] of Object.entries(attendu)) {
    const [l, h] = FORMATS_ISO[f];
    const g = grillePapier(l, h)!;
    na.equal(g.tuiles.length, n, f); na.equal(g.pxParMm, RESOLUTION_TUILE_PX_PAR_MM); na.equal(g.reduite, false);
    na.equal(g.texteViseePx, 7.2);
    for (const t of g.tuiles) { na.ok(t.largeur <= COTE_TUILE_PX && t.hauteur <= COTE_TUILE_PX); na.ok(t.x + t.largeur <= g.largeurPx && t.y + t.hauteur <= g.hauteurPx); }
    // Couverture complète et recouvrement entre colonnes voisines.
    const xs = [...new Set(g.tuiles.map((t) => t.x))].sort((a, b) => a - b);
    na.equal(xs[0], 0); na.equal(xs.at(-1)! + Math.min(COTE_TUILE_PX, g.largeurPx), g.largeurPx);
    for (let i = 1; i < xs.length; i++) na.ok(xs[i - 1] + COTE_TUILE_PX - xs[i] >= RECOUVREMENT_PX, `${f} recouvrement`);
  }
  // Planche plus grande que l'A0 (2 A0) : résolution réduite pour tenir dans le budget, jamais plus de 20 tuiles.
  const g = grillePapier(1682, 1189)!;
  na.ok(g.tuiles.length <= MAX_TUILES_PAR_PAGE); na.equal(g.reduite, true); na.ok(g.pxParMm! < 4 && g.pxParMm! >= 1.5);
  // Image sans taille papier : jamais agrandie ; réduite si besoin.
  na.deepEqual(grillePixels(800, 600).grille.tuiles, [{ indice: 0, x: 0, y: 0, largeur: 800, hauteur: 600 }]);
  const gp = grillePixels(12000, 9000); na.ok(gp.echelle < 1 && gp.grille.tuiles.length <= MAX_TUILES_PAR_PAGE);
  na.deepEqual(lotsDeTuiles([0, 1, 2, 3, 4, 5, 6, 7, 8]).map((l) => l.length), [4, 4, 1]);
});

const lotA0 = (indices: number[], numero = 1, sur = 5): EntreeRelectureTuiles => {
  const g = grillePapier(1189, 841)!;
  const v = validerEntreeTuiles({
    mode: 'tuiles', grille: { largeur_px: g.largeurPx, hauteur_px: g.hauteurPx, px_par_mm: g.pxParMm, total: g.tuiles.length }, lot: { numero, sur },
    tuiles: indices.map((i) => ({ indice: i, x: g.tuiles[i].x, y: g.tuiles[i].y, image_png_base64: pngFactice(g.tuiles[i].largeur, g.tuiles[i].hauteur) })),
    plan: PLAN, page: 1,
  }, (c: any) => ({ ok: true, plan: c.plan, page: c.page }));
  if (!v.ok) throw new Error(v.message);
  return v.entree;
};

Deno.test('entrée par tuiles : validation stricte (taille, position, doublon, nombre par appel)', () => {
  const vp = (c: any) => ({ ok: true as const, plan: c.plan as PlanResume, page: 1 });
  const base = { mode: 'tuiles', grille: { largeur_px: 4756, hauteur_px: 3364, px_par_mm: 4, total: 20 }, lot: { numero: 1, sur: 5 }, plan: PLAN };
  const refus = (c: unknown, m: RegExp) => { const v = validerEntreeTuiles(c, vp); na.equal(v.ok, false); if (!v.ok) na.match(v.message, m); };
  refus({ ...base, tuiles: [{ indice: 0, x: 0, y: 0, image_png_base64: pngFactice(1568, 1092) }] }, /1092 px au plus/);
  refus({ ...base, tuiles: [{ indice: 0, x: 4000, y: 0, image_png_base64: pngFactice(1092, 1092) }] }, /hors de la page/);
  refus({ ...base, tuiles: [0, 0].map((i) => ({ indice: i, x: 0, y: 0, image_png_base64: pngFactice(1092, 1092) })) }, /deux fois/);
  refus({ ...base, tuiles: [0, 1, 2, 3, 4].map((i) => ({ indice: i, x: 0, y: 0, image_png_base64: pngFactice(1092, 1092) })) }, /1 à 4 tuiles/);
  refus({ ...base, tuiles: [{ indice: 20, x: 0, y: 0, image_png_base64: pngFactice(1092, 1092) }] }, /indice/);
  const d = construireDemandeTuiles(lotA0([0, 1, 2, 3]), 'claude-sonnet-4-6') as any;
  na.equal(d.messages[0].content.filter((b: any) => b.type === 'image').length, 4);
  na.match(d.system, /MODE TUILES/);
});

const tuile = (n: number, pieces: unknown[], controles: unknown = null, extra: Record<string, unknown> = {}) => ({ tuile: n, lisible: true, pieces, remarque: null, ...(controles ? { controles } : {}), ...extra });

Deno.test('fusion par le code : identiques regroupées, contradictions écartées, ok < proposition, manquantes dédoublonnées', () => {
  const e = lotA0([0, 1, 2, 3]);
  const v = validerReponseTuiles({ tuiles: [
    tuile(0, [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette, tuile 0.' },
      { piece_id: 'p2', verdict: 'nom_a_corriger', valeur_vue: 'Bureau', texte_lu: 'Bureau', justification: 'Étiquette, tuile 0.' },
      { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'WC', surface_vue: '1,60', texte_lu: 'WC 1,60 m²', justification: 'Recouvrement.' }],
      { type_feuille: { type: 'plan_de_niveau', texte_lu: 'PLAN RDC', justification: null }, niveaux: [{ nom: 'RDC', texte_lu: 'PLAN RDC' }], cotes: { presentes: false, exemple_lu: null, justification: 'Aucune cote sur cette tuile.' }, ouvertures_douteuses: [] }),
    tuile(1, [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,7', texte_lu: 'SÉJOUR 24,7 m²', justification: 'Même étiquette, tuile 1.' },
      { piece_id: 'p2', verdict: 'nom_a_corriger', valeur_vue: 'Chambre 2', texte_lu: 'Chambre 2', justification: 'Autre étiquette.' },
      ok('p3'),
      { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'WC', surface_vue: '1,60', texte_lu: 'WC 1,60 m²', justification: 'Recouvrement.' }],
      { type_feuille: { type: 'coupe', texte_lu: 'COUPE AA', justification: null }, niveaux: [], cotes: { presentes: true, exemple_lu: '2,50', justification: null }, ouvertures_douteuses: [] }),
    tuile(2, [{ piece_id: 'p3', verdict: 'surface_a_corriger', valeur_vue: '9,10', texte_lu: 'Cuisine 9,10 m²', justification: 'Étiquette, tuile 2.' }]),
    tuile(7, [ok('p1')]),
  ] }, e);
  na.equal(v.ok, true); if (!v.ok) return;
  const r = v.relecture;
  na.deepEqual(r.pieces.map((p) => p.verdict), ['surface_a_corriger', 'non_relue', 'surface_a_corriger']);
  na.equal(r.pieces[0].surfaceVueM2, 24.7);
  na.deepEqual(r.conflits, ['p2']);
  na.equal(r.ajouts.length, 1);
  na.ok(r.rejetees.some((x) => /tuile inconnue/.test(x.raison)));
  na.ok(r.rejetees.some((x) => /contradictoires entre tuiles pour « Chambre »/.test(x.raison)));
  na.equal(r.controles!.feuille.type, 'mixte'); na.deepEqual(r.controles!.feuille.types, ['plan_de_niveau', 'coupe']);
  na.equal(r.controles!.cotes.etat, 'presentes');
  na.ok(r.controles!.alertes.some((a) => /« coupe »/.test(a)));
  na.deepEqual(r.tuiles, { indices: [0, 1, 2, 3], total: 20, pxParMm: 4, lot: 1, lots: 5 });
  // Fusion des LOTS (site) : un conflit d'un lot reste un conflit ; deux lots qui se contredisent aussi.
  const autreLot = validerReponseTuiles({ tuiles: [tuile(4, [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '25,00', texte_lu: 'Séjour 25,00 m²', justification: 'Lot 2.' }, ok('p2')])] }, lotA0([4, 5, 6, 7], 2, 5));
  if (!autreLot.ok) throw new Error();
  const f: RelectureValidee = fusionnerRelectures([r, autreLot.relecture], PLAN, null);
  na.deepEqual(f.pieces.map((p) => p.verdict), ['non_relue', 'non_relue', 'surface_a_corriger']);
  na.deepEqual([...f.conflits!].sort(), ['p1', 'p2']);
  na.deepEqual(f.tuiles, { indices: [0, 1, 2, 3, 4, 5, 6, 7], total: 20, pxParMm: 4, lot: 2, lots: 5 });
  // Aucune tuile exploitable → rien à débiter.
  na.equal(validerReponseTuiles({ tuiles: [tuile(9, [])] }, e).ok, false);
  na.equal(validerReponseTuiles({ pieces: [] }, e).ok, false);
});

Deno.test('coût par page AVANT (page entière) / APRÈS (tuiles) pour A3, A1, A0 — barème du dépôt', () => {
  const lignes: string[] = [];
  for (const modele of ['claude-sonnet-4-6', 'claude-sonnet-5-5']) {
    const v = validerEntreeRelecture({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1 });
    if (!v.ok) throw new Error();
    const avant = plafondRelecture(v.entree, modele).jetons;
    for (const f of ['A3', 'A1', 'A0']) {
      const [l, h] = FORMATS_ISO[f];
      const g = grillePapier(l, h)!;
      const lots = lotsDeTuiles(g.tuiles);
      let plafond = 0;
      lots.forEach((lot, k) => {
        const e: EntreeRelectureTuiles = { mode: 'tuiles', tuiles: lot.map((t) => ({ ...t, imagePngBase64: '' })), grille: { largeurPx: g.largeurPx, hauteurPx: g.hauteurPx, pxParMm: g.pxParMm, total: g.tuiles.length }, lot: { numero: k + 1, sur: lots.length }, plan: PLAN, page: 1 };
        const p = plafondTuiles(e, modele);
        na.equal(p.depasse, false);
        plafond += p.jetons;
      });
      const pxmmAvant = Math.round((jetonsImageApi(1568, Math.round(1568 * h / l)).largeur / l) * 100) / 100;
      lignes.push(`${modele} ${f} : AVANT 1 appel, plafond ${avant} jeton(s), ${pxmmAvant} px/mm vus par le modèle ; APRÈS ${g.tuiles.length} tuiles en ${lots.length} appel(s), plafond ${plafond} jetons, ${g.pxParMm} px/mm`);
      na.ok(lots.length <= Math.ceil(MAX_TUILES_PAR_PAGE / MAX_TUILES_PAR_APPEL));
    }
  }
  console.log(lignes.join('\n'));
});
