// Tests du devis de mission et de la règle de remboursement (lot MC-0).
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/mission.test.ts
// Deno : deno test --no-lock -A supabase/functions/_shared/billing/mission.test.ts (node:test est pris en charge)
import assert from 'node:assert/strict';
import test from 'node:test';
import { MODULES_MISSION, PACKS_MISSION, eurDepuisJetons, type CodeModule } from './catalogue.ts';
import { calculerDevisMission, decisionModule, dependantsDe, reglerMission, repartir, type ChoixModule, type SuiviModule } from './mission.ts';

const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);
const choix = (...codes: string[]): ChoixModule[] => codes.map((code) => ({ code }));
/** Catalogue où tout est disponible : pour tester les modules « bientôt » sans attendre leurs prérequis. */
const TOUT_DISPONIBLE = {
  modules: MODULES_MISSION.map((m) => ({ ...m, statutOffre: 'disponible' as const })),
  packs: PACKS_MISSION.map((p) => ({ ...p, statutOffre: 'disponible' as const })),
};
const FAISABILITE = choix('M01', 'M03', 'M04', 'M05', 'M06', 'M13');

// ── Dépendances ───────────────────────────────────────────────────────────────

test('dépendances : bilan seul → parcelle, PLU et programme ajoutés, expliqués, dans l’ordre topologique', () => {
  const d = calculerDevisMission(choix('M13'), { maintenant: T0 });
  assert.deepEqual(d.lignes.map((l) => [l.code, l.origine, l.niveau]), [
    ['M01', 'ajoute_dependance', 0], ['M03', 'ajoute_dependance', 1], ['M06', 'ajoute_dependance', 2], ['M13', 'coche', 3],
  ]);
  assert.equal(d.lignes.find((l) => l.code === 'M06')!.explication, 'Ajouté car M13 en a besoin.');
  assert.deepEqual(d.lignes.find((l) => l.code === 'M13')!.depend_de, ['M06']);
  // Cas d'Albé : bilan sans chiffrage → coût des travaux au ratio, prix de vente saisi (substituts proposés, rien d'ajouté).
  assert.ok(d.informations.some((i) => i.includes('M12a') && i.includes('ratio')));
  assert.ok(d.informations.some((i) => i.includes('M05') && i.includes('saisie')));
  assert.equal(d.total_jetons, 90 + 190 + 490 + 390);
});

test('dépendances : DPGF seule → BIM, maquette 3D, programme, PLU, parcelle ajoutés (catalogue tout disponible)', () => {
  const d = calculerDevisMission(choix('M12b'), { maintenant: T0, catalogue: TOUT_DISPONIBLE });
  assert.deepEqual(d.lignes.map((l) => l.code), ['M01', 'M03', 'M06', 'M07', 'M09', 'M12b']);
  assert.ok(d.informations.some((i) => i.startsWith('M12b : M11 est conseillé')));
});

test('dépendances : amont substituable choisi complet → ajouté (M12a et M07)', () => {
  const d = calculerDevisMission(choix('M13'), { maintenant: T0, catalogue: TOUT_DISPONIBLE, amontComplet: ['M12a'] });
  assert.ok(d.lignes.some((l) => l.code === 'M12a' && l.origine === 'ajoute_dependance'));
  assert.ok(d.lignes.some((l) => l.code === 'M07'));
});

test('dépendances : un module « bientôt » est écarté avec sa raison, et ses amonts ne sont pas facturés', () => {
  const d = calculerDevisMission(choix('M08', 'M04'), { maintenant: T0 });
  assert.deepEqual(d.lignes.map((l) => l.code), ['M01', 'M04']);
  assert.deepEqual(d.indisponibles, [{ code: 'M08', raison: 'bientôt disponible' }]);
});

test('dépendances : amont impossible ici → l’aval obligatoire est écarté, nommant l’amont', () => {
  const d = calculerDevisMission(choix('M06', 'M04'), {
    maintenant: T0, etats: { M03: { etat: 'impossible', raison: 'règlement PLU illisible' } },
  });
  assert.deepEqual(d.lignes.map((l) => l.code), ['M01', 'M04']);
  assert.match(d.indisponibles[0].raison, /^demande M03 \(impossible ici : règlement PLU illisible\)$/);
});

test('dépendances : module déjà produit → 0 jeton, ses amonts ne sont pas refaits', () => {
  const d = calculerDevisMission(choix('M13'), { maintenant: T0, etats: { M06: { etat: 'deja_fait' } } });
  assert.deepEqual(d.lignes.map((l) => [l.code, l.tarif, l.prix_jetons]), [['M06', 'deja_fait', 0], ['M13', 'plein', 390]]);
});

test('entrées invalides : code inconnu, quantité sur un module sans unité, quantité hors bornes', () => {
  const d = calculerDevisMission([{ code: 'M99' }, { code: 'M05', quantite: 2 }, { code: 'M14', quantite: 21 }], { maintenant: T0 });
  assert.equal(d.erreurs.length, 3);
  assert.equal(d.lignes.length, 0);
  assert.equal(d.total_jetons, 0);
});

// ── Packs ─────────────────────────────────────────────────────────────────────

test('packs : les 6 modules de la faisabilité → pack à 119 € (1 190 jetons) au lieu de 150 €', () => {
  const d = calculerDevisMission(FAISABILITE, { maintenant: T0 });
  assert.deepEqual(d.packs_appliques.map((p) => [p.code, p.prix_jetons, p.somme_modules_jetons]), [['faisabilite', 1190, 1500]]);
  assert.equal(d.total_jetons, 1190);
  assert.equal(d.total_eur, 119);
  assert.equal(d.economie_jetons, 310);
  assert.ok(d.lignes.every((l) => l.pack === 'faisabilite'));
});

test('packs : M01 + M03 + M04 → Pack express 29 € (D-MC9)', () => {
  const d = calculerDevisMission(choix('M04', 'M03'), { maintenant: T0 });
  assert.deepEqual(d.packs_appliques.map((p) => p.code), ['express']);
  assert.equal(d.total_eur, 29);
});

test('packs : les packs « bientôt » ne s’appliquent pas ; avec le catalogue complet, M17 inclus → pack Faisabilité, 425 €', () => {
  const sel = [...choix('M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M07', 'M12a', 'M13b', 'M17'), { code: 'M14', quantite: 1 }];
  // INTÉGRATION 14 (ouverture de la grille 2026-12-b, décision d’Albé du 07/12) : M17 est « disponible » et inclus (0 €).
  assert.equal(calculerDevisMission(sel, { maintenant: T0 }).lignes.length, 7); // M17 en plus ; le reste est « bientôt »
  const d = calculerDevisMission(sel, { maintenant: T0, catalogue: TOUT_DISPONIBLE });
  // M17 inclus n’est plus au tarif plein : le pack Dossier banque ne s’applique plus (et 479 € > 456 € de modules) ;
  // le pack Faisabilité couvre M01…M13, le reste au tarif plein.
  assert.deepEqual(d.packs_appliques.map((p) => p.code), ['faisabilite']);
  assert.equal(d.total_eur, 425);
  assert.equal(d.somme_modules_jetons, 4560);
});

test('packs : Commercialisation ne s’applique plus (M18 inclus), 7 vues, amonts obligatoires ajoutés', () => {
  const sel = [{ code: 'M07' }, { code: 'M14', quantite: 7 }, ...choix('M15', 'M16', 'M18')];
  const d = calculerDevisMission(sel, { maintenant: T0, catalogue: TOUT_DISPONIBLE });
  // INTÉGRATION 14 (grille 2026-12-b) : M18 inclus (0 €) n’est plus au tarif plein → le pack Commercialisation ne
  // s’applique plus ; tout est au tarif plein, M18 compris pour 0 (M01, M03, M06 toujours ajoutés hors pack).
  assert.deepEqual(d.packs_appliques.map((p) => p.code), []);
  // Grille 2026-12-c (11/12/2026) : M15 Film 60 s à 149 € HT = 1 490 jetons.
  assert.equal(d.total_jetons, 90 + 190 + 490 + 490 + 0 + 8880 + 1490 + 14900);
  assert.equal(d.lignes.find((l) => l.code === 'M18')!.tarif, 'inclus');
  assert.equal(d.lignes.find((l) => l.code === 'M14')!.prix_base_jetons, 8880); // 590 + 2 × 149
});

test('packs : non appliqués si un de leurs modules n’est pas au tarif plein', () => {
  const d = calculerDevisMission(FAISABILITE, { maintenant: T0, etats: { M05: { etat: 'a_actualiser' } } });
  assert.deepEqual(d.packs_appliques.map((p) => p.code), ['express']);
  assert.equal(d.lignes.find((l) => l.code === 'M05')!.prix_jetons, 145); // 290 × 50 %
});

// ── Arrondis ──────────────────────────────────────────────────────────────────

test('arrondis : répartition du pack au plus fort reste, somme exacte, entiers', () => {
  assert.deepEqual(repartir(1190, [90, 190, 50, 290, 490, 390]), [71, 151, 40, 230, 389, 309]);
  for (const [total, poids] of [[290, [90, 190, 50]], [4790, [90, 190, 50, 290, 490, 390, 490, 790, 290, 990, 1490]], [7, [1, 1, 1]]] as const) {
    const parts = repartir(total, poids);
    assert.equal(parts.reduce((s, p) => s + p, 0), total);
    assert.ok(parts.every((p) => Number.isInteger(p) && p >= 0));
  }
});

test('arrondis : actualisation à 50 % arrondie au jeton supérieur pour un calcul, prix plein pour un rendu ; euros au centime', () => {
  const d = calculerDevisMission(choix('M01', 'M03'), { maintenant: T0, etats: { M01: { etat: 'a_actualiser' }, M03: { etat: 'reduit', raison: 'zonage seul' } } });
  assert.deepEqual(d.lignes.map((l) => [l.code, l.tarif, l.prix_jetons]), [['M01', 'actualisation', 45], ['M03', 'reduit', 90]]);
  assert.equal(d.total_eur, 13.5);
  const r = calculerDevisMission([{ code: 'M14', quantite: 2 }], { maintenant: T0, catalogue: TOUT_DISPONIBLE, etats: { M14: { etat: 'a_actualiser' }, M07: { etat: 'deja_fait' } } });
  assert.equal(r.lignes.find((l) => l.code === 'M14')!.prix_jetons, 2980);
  assert.equal(eurDepuisJetons(1189), 118.9);
  assert.equal(eurDepuisJetons(3), 0.3); // pas de 0.30000000000000004
});

// ── Plafond, échéance, déterminisme ─────────────────────────────────────────

test('plafond : plafond = total du devis = jetons_max ; échéance 24 h ; pas de délai garanti ; mentions', () => {
  const d = calculerDevisMission(FAISABILITE, { maintenant: T0 });
  assert.equal(d.plafond_jetons, 1190);
  assert.equal(d.jetons_max, 1190);
  assert.equal(d.expire_le, '2026-12-02T12:00:00.000Z');
  assert.equal(d.delai_garanti, false);
  assert.equal(d.paiement_direct_conseille, false);
  assert.deepEqual(d.mentions.map((m) => m.slice(0, 3)), ['M03', 'M06']);
  // Grille 2026-12-c : le film seul (275 € avec ses amonts) passe sous 500 € ; la visite 360° (M16, 1 490 €) reste au-dessus.
  assert.equal(calculerDevisMission([{ code: 'M15' }], { maintenant: T0, catalogue: TOUT_DISPONIBLE }).paiement_direct_conseille, false);
  assert.equal(calculerDevisMission([{ code: 'M16' }], { maintenant: T0, catalogue: TOUT_DISPONIBLE }).paiement_direct_conseille, true);
});

test('plafond : le règlement ne dépasse jamais le devis, l’excédent est absorbé', () => {
  const d = calculerDevisMission(FAISABILITE, { maintenant: T0 });
  const tous = d.lignes.map((l) => ({ code: l.code, statut: 'livre' as const }));
  assert.equal(reglerMission(d, tous).total_debite, 1190);
  const r = reglerMission({ ...d, plafond_jetons: 1000 }, tous);
  assert.equal(r.total_debite, 1000);
  assert.equal(r.perte_absorbee, 190);
});

test('déterminisme : même entrée, même devis', () => {
  const a = calculerDevisMission([...FAISABILITE].reverse(), { maintenant: T0 });
  const b = calculerDevisMission(FAISABILITE, { maintenant: T0 });
  assert.deepEqual(a, b);
});

// ── Règle de remboursement d'Albé ───────────────────────────────────────────

const VU = '2026-12-01T12:05:00Z';

test('remboursement : une partie du résultat visible → PAS de remboursement (échec, annulation, clôture en cours)', () => {
  for (const statut of ['echec', 'annule', 'retire'] as const) {
    assert.equal(decisionModule({ code: 'M05', statut, resultat_visible_le: VU }).action, 'debiter');
  }
  assert.equal(decisionModule({ code: 'M05', statut: 'en_cours', resultat_visible_le: VU }, true).action, 'debiter');
  assert.match(decisionModule({ code: 'M05', statut: 'echec', resultat_visible_le: VU }).raison, /pas de remboursement/);
});

test('remboursement : rien de visible → remboursé', () => {
  for (const statut of ['echec', 'annule'] as const) {
    assert.equal(decisionModule({ code: 'M05', statut, resultat_visible_le: null }).action, 'rembourser');
  }
  assert.equal(decisionModule({ code: 'M05', statut: 'en_cours' }, true).action, 'rembourser');
  assert.equal(decisionModule({ code: 'M05', statut: 'en_cours' }).action, 'attendre');
  assert.equal(decisionModule({ code: 'M05', statut: 'livre' }).action, 'debiter');
});

test('remboursement : les dépendants non démarrés d’un module arrêté sont remboursés (cascade), les démarrés suivent la règle', () => {
  const d = calculerDevisMission(FAISABILITE, { maintenant: T0 });
  assert.deepEqual(dependantsDe(d, 'M03'), ['M06', 'M13']);
  const suivis: SuiviModule[] = [
    { code: 'M01', statut: 'livre' },
    { code: 'M03', statut: 'echec', resultat_visible_le: VU },   // montré en partie : dû
    { code: 'M04', statut: 'echec' },                            // rien de visible : remboursé
    { code: 'M05', statut: 'en_cours', resultat_visible_le: VU }, // en cours, montré : dû à la clôture
    { code: 'M06', statut: 'en_attente' },                       // dépend de M03 : retiré, remboursé
  ];
  const r = reglerMission(d, suivis, { cloture: true });
  const par = Object.fromEntries(r.lignes.map((l) => [l.code, [l.action, l.jetons_debites, l.jetons_rembourses]]));
  assert.deepEqual(par, {
    M01: ['debiter', 71, 0], M03: ['debiter', 151, 0], M04: ['rembourser', 0, 40],
    M05: ['debiter', 230, 0], M06: ['rembourser', 0, 389], M13: ['rembourser', 0, 309],
  });
  assert.equal(r.lignes.find((l) => l.code === 'M13')!.statut, 'retire');
  assert.equal(r.total_debite + r.total_rembourse, 1190);
  // Mêmes chiffres que le scénario SQL S7 (mc0_scenarios.sql) : 71 + 151 + 230 = 452 débités.
  assert.equal(r.total_debite, 452);
});

test('remboursement : pendant la mission, un dépendant non démarré d’un module arrêté est déjà remboursable', () => {
  const d = calculerDevisMission(FAISABILITE, { maintenant: T0 });
  const r = reglerMission(d, [{ code: 'M01', statut: 'rembourse' }]);
  const rembourses = r.lignes.filter((l) => l.action === 'rembourser').map((l) => l.code as CodeModule);
  assert.deepEqual(rembourses, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
  assert.equal(r.total_debite, 0);
});
