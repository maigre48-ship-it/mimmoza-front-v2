// supabase/functions/copilot-chat/agent/orch3-correctifs.test.ts
// ORCH-3 (02/12/2026) — défauts du premier essai réel du nouveau Mimmo en production (Ascain, « que puis-je construire …
// génère 3 variantes ») : variantes rédigées sans le Studio, R+2 sous 7 m à l'égout, seuil de mixité contredit dans une
// variante, calculs de tête (emprise, stationnement), PPRI cité depuis la mémoire, article de mixité non visible.
// Valeurs : celles du règlement d'Ascain citées dans la réponse réelle (2 283 m², 7 m à l'égout, 40 %, 35 %, 2 / 1 places
// + 1 visiteur pour 3, 60 % dès 4 logements) — elles servent à tester l'ARITHMÉTIQUE du code, pas à valider la règle.
// Deno : deno test --no-lock --no-check -A supabase/functions/copilot-chat/agent/orch3-correctifs.test.ts
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties d'outils dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AVIS_VARIANTES_REDIGEES, calculerCapacite, consigneConstruire, demandeQueConstruire, demandeVariantes, executerCalculerCapacite,
  HAUTEUR_ETAGE_M, niveauxDuGabaritTexte, niveauxSousHauteur, OUTIL_CALCULER_CAPACITE_DEF, OUTILS_CONSTRUIRE, variantesDuStudio, variantesRedigees,
} from './capacite.ts';
import { configAgent, consigneAgent, NOMS_OUTILS_BIM17 } from './agent-bim17.ts';
import { formaterBlocMemoire } from './memoire.ts';
import { situationFiscale } from '../../_shared/dispositifs/situation-fiscale.ts';
import { HYPOTHESES_VOLUME } from '../../../../src/spaces/copilot/studio3d/volumeParcelle.ts';

const MESSAGE_REEL = 'Que puis-je construire au 64065000AI0002 à Ascain ? géères 3 variantes';
const REGLES = {
  surface_terrain_m2: 2283, source_surface: 'contenance cadastrale',
  hauteur_max_m: { valeur: 7, mesure: 'egout', article: 'UC 10', page: '28' },
  emprise_sol_max_pct: { valeur: 40, article: 'UC 9', page: '28' },
  pleine_terre_min_pct: { valeur: 35, article: 'UC 13', page: '32' },
  stationnement: { places_par_logement: 2, places_par_logement_social: 1, visiteurs_une_place_pour_n_logements: 3, article: 'UC 12', page: '31' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: '24' },
} as const;

Deno.test('ORCH-3 défaut 2 — gabarit déduit par le code : 7 m à l’égout → R+1 (2 niveaux), même hauteur d’étage que la 3D', () => {
  na.equal(HAUTEUR_ETAGE_M, HYPOTHESES_VOLUME.hauteurEtageM, 'même convention que le moteur de volume du Dossier 3D');
  na.equal(HAUTEUR_ETAGE_M, 3, 'même convention que l’enveloppe URBA-1 (HAUTEUR_ETAGE_M = 3)');
  na.equal(niveauxSousHauteur(7), 2); na.equal(niveauxSousHauteur(9), 3); na.equal(niveauxSousHauteur(6), 2); na.equal(niveauxSousHauteur(2.9), 0);
  na.equal(niveauxDuGabaritTexte('R+2'), 3); na.equal(niveauxDuGabaritTexte('r + 1'), 2); na.equal(niveauxDuGabaritTexte('RDC'), 1); na.equal(niveauxDuGabaritTexte('R+1+C'), 2); na.equal(niveauxDuGabaritTexte('duplex'), null);
  const c = calculerCapacite({ ...REGLES } as any);
  na.equal(c.gabarit.niveaux_max, 2);
  na.equal(c.gabarit.gabarit_max, 'R+1');
  na.match(c.gabarit.calcul!, /7 m à l’égout du toit ÷ 3 m par niveau = 2,33 → 2 niveaux/);
  na.equal(c.gabarit.source, 'UC 10, p. 28');
  // Une règle de niveaux plus basse plafonne ; plus haute ne change rien.
  na.equal(calculerCapacite({ ...REGLES, niveaux_max: { valeur: 1 } } as any).gabarit.gabarit_max, 'R (rez-de-chaussée seul)');
  na.equal(calculerCapacite({ ...REGLES, niveaux_max: { valeur: 5 } } as any).gabarit.niveaux_max, 2);
  na.equal(calculerCapacite({ ...REGLES, hauteur_max_m: { valeur: 9, mesure: 'egout' } } as any).gabarit.gabarit_max, 'R+2');
});

Deno.test('ORCH-3 défauts 2-3 — un programme R+2 sous 7 m, ou qui contredit le seuil de mixité, est marqué INCOHÉRENT', () => {
  const c = calculerCapacite({ ...REGLES, programmes: [
    { nom: 'variante 1 réelle', gabarit: 'R+2', nb_logements: 12, nb_logements_sociaux: 8 },
    { nom: 'variante 2 réelle', nb_logements: 5, nb_logements_sociaux: 0 },
    { nom: 'trois logements', gabarit: 'R+1', nb_logements: 3 },
    { nom: 'absurde', nb_logements: 4, nb_logements_sociaux: 6 },
  ] } as any);
  const [v1, v2, v3] = c.programmes;
  na.equal(c.programmes.length, 3, 'au plus 3 programmes vérifiés');
  na.equal(v1.incoherent, true); na.match(v1.raisons[0], /R\+2 demande 3 niveaux : la hauteur permet R\+1/);
  na.equal(v1.logements_sociaux_exiges, 8, '60 % de 12 = 7,2 → 8 (entier supérieur)');
  na.equal(v2.incoherent, true, '5 logements « sans contrainte LLS » alors que la règle s’applique dès 4');
  na.equal(v2.logements_sociaux_exiges, 3); na.match(v2.raisons.join(' '), /0 logements sociaux prévus, 3 exigés \(60 % dès 4 logements\)/);
  na.equal(v3.incoherent, false); na.equal(v3.logements_sociaux_exiges, 0, 'sous le seuil de 4 logements');
  const absurde = calculerCapacite({ ...REGLES, programmes: [{ nom: 'x', nb_logements: 4, nb_logements_sociaux: 6 }] } as any).programmes[0];
  na.equal(absurde.incoherent, true); na.match(absurde.raisons[0], /6 logements sociaux pour 4 logements/);
  const vide = calculerCapacite({ ...REGLES, programmes: [{ nom: 'vide' }] } as any).programmes[0];
  na.equal(vide.incoherent, false, 'rien à vérifier n’est pas une incohérence');
});

Deno.test('ORCH-3 défaut 4 — emprise, pleine terre et stationnement calculés par le code (plus de calcul de tête)', () => {
  const c = calculerCapacite({ ...REGLES, programmes: [{ nom: 'P12', nb_logements: 12, nb_logements_sociaux: 8 }, { nom: 'P3', nb_logements: 3 }] } as any);
  na.equal(c.emprise.emprise_max_m2, 913, '2 283 × 40 % = 913,2 → 913');
  na.equal(c.emprise.pleine_terre_min_m2, 799, '2 283 × 35 % = 799,05 → 799');
  na.equal(c.emprise.emprise_retenue_m2, 913); na.equal(c.emprise.limitee_par, 'emprise au sol');
  na.equal(c.surface_plancher_brute_max_m2, 1826, '913 × 2 niveaux, BRUTE');
  na.equal(c.programmes[0].stationnement_places, 20, '4 libres × 2 + 8 sociaux × 1 + 4 visiteurs');
  na.equal(c.programmes[1].stationnement_places, 7, '3 × 2 + 1 visiteur (3 / 3)');
  na.equal(c.a_citer.emprise_max, '913 m²'); na.equal(c.a_citer.gabarit_max, 'R+1 (2 niveaux)');
  na.ok(c.hypotheses.some((h) => /Reculs .* NON appliqués/.test(h)), 'reculs non appliqués : dit');
  // Pleine terre plus contraignante que l'emprise : c'est elle qui limite.
  const pt = calculerCapacite({ surface_terrain_m2: 1000, emprise_sol_max_pct: { valeur: 80 }, pleine_terre_min_pct: { valeur: 40 } });
  na.equal(pt.emprise.emprise_retenue_m2, 600); na.equal(pt.emprise.limitee_par, 'pleine terre');
  // Outil : la surface est obligatoire, jamais estimée.
  na.equal(executerCalculerCapacite({}).status, 'error');
  const r = executerCalculerCapacite({ ...REGLES, programmes: [{ nom: 'R+2', gabarit: 'R+2', nb_logements: 12 }] } as any);
  na.equal(r.status, 'ok'); na.match(String((r.data as any).consigne), /INCOHÉRENT.*R\+2/);
  na.ok(/calculer_/.test(OUTIL_CALCULER_CAPACITE_DEF.name), 'nom en calculer_ : la garde « calcul posé » (garde-calcul.ts) reconnaît le moteur');
});

Deno.test('ORCH-3 défaut 6 — chaque règle porte son article ; sans article : « à vérifier », le chiffre n’est pas changé', () => {
  const c = calculerCapacite({ ...REGLES } as any);
  const mix = c.regles_citees.find((r) => r.regle === 'Mixité sociale')!;
  na.equal(mix.source, 'UC 2, p. 24'); na.match(mix.valeur, /^60 % de logements locatifs sociaux dès 4 logements$/);
  const sans = calculerCapacite({ surface_terrain_m2: 2283, mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4 } });
  na.match(sans.regles_citees[0].source, /article non cité : à vérifier/);
  na.match(sans.regles_citees[0].valeur, /^60 %/, 'le pourcentage passé est rendu tel quel');
});

Deno.test('ORCH-3 défaut 1 — intention lue sans IA : le message réel (avec sa faute de frappe) est reconnu', () => {
  na.ok(demandeQueConstruire(MESSAGE_REEL)); na.ok(demandeVariantes(MESSAGE_REEL));
  na.ok(demandeQueConstruire('J’ai trouvé un terrain de 2 400 m². Que pourrais-je construire dessus ?'));
  na.ok(demandeVariantes('Propose-moi des variantes.')); na.ok(demandeVariantes('génère trois variantes'));
  na.ok(!demandeVariantes('Développe la variante B.'), 'développer une variante : règle 18, pas ce parcours');
  na.ok(!demandeVariantes('propose des variantes de façade'), 'variantes de façade : outil VIS-85');
  na.ok(!demandeQueConstruire('bonjour') && !demandeVariantes('bonjour'));
  for (const o of ['calculer_capacite', 'studio_preparer_3d', 'proposer_mission', 'get_parcel_plu', 'get_risks_georisques', 'get_ppr_detail']) na.ok(OUTILS_CONSTRUIRE.includes(o), o);
});

Deno.test('ORCH-3 défauts 1, 4, 5, 6 — consignes : variantes du Studio seulement, risques par l’outil, capacité par le code', () => {
  const v = consigneConstruire(true);
  na.match(v, /PRIME sur la règle 4sexdecies-bis/);
  na.match(v, /studio_preparer_3d \(idu de la parcelle\)/); na.match(v, /generer-variantes, puis studio_attendre/);
  na.match(v, /n’écris AUCUNE variante à la place/); na.match(v, /proposer_mission \(type « conception », idu\)/);
  na.match(v, /get_risks_georisques et get_ppr_detail/); na.match(v, /MÉMOIRE DU PROJET n’est JAMAIS la source d’un risque/);
  na.match(v, /calculer_capacite/); na.match(v, /AUCUN calcul de tête/); na.match(v, /article non retrouvé dans les pages lues : à vérifier/);
  na.doesNotMatch(consigneConstruire(false), /generer-variantes, puis/);
  const c = consigneAgent(configAgent('advanced', () => undefined));
  na.match(c, /17\. VARIANTES : .*generer-variantes TOUT DE SUITE/, 'règle 17 d’ORCH-2 conservée');
  na.match(c, /AUCUNE 3D préparée \(programme absent\) → d’abord studio_preparer_3d/);
  na.match(c, /Tu n’écris JAMAIS de variantes toi-même/);
  na.match(c, /19\. RISQUES ET MÉMOIRE/); na.match(c, /calculer_capacite, jamais de tête/);
  const m = formaterBlocMemoire([{ genre: 'fait', cle: 'k', contenu: 'PPRI indicatif', confiance: 'a_verifier', epingle: false } as any]);
  na.match(m, /Un RISQUE \(PPRI, PPR…\) ou une RÈGLE d'urbanisme ne se cite JAMAIS depuis la mémoire/);
});

Deno.test('ORCH-3 défaut 1 — garde : des variantes rédigées sans generer-variantes sont signalées (le texte réel du 02/12)', () => {
  const texteReel = '## Variante 1 — Petit collectif locatif social\n…\n## Variante 2 — Opération mixte\n…\n## Variante 3 — Programme artisanal\n…';
  na.ok(variantesRedigees(texteReel));
  na.ok(variantesRedigees('**Scénario A** …\n**Scénario B** …'));
  na.ok(!variantesRedigees('La variante B (équilibrée) du Studio est la meilleure.'), 'une variante du Studio citée n’est pas une liste rédigée');
  na.ok(variantesDuStudio([{ name: 'studio_commande', input: { commande: 'generer-variantes' }, status: 'success' }]));
  na.ok(!variantesDuStudio([{ name: 'studio_commande', input: { commande: 'generer-variantes' }, status: 'error' }]));
  na.ok(!variantesDuStudio([{ name: 'get_parcel_plu', input: {}, status: 'success' }]));
  na.match(AVIS_VARIANTES_REDIGEES, /Contrôle Mimmoza : les variantes ci-dessus sont rédigées par l’assistant/);
});

Deno.test('ORCH-3 — branchement dans index.ts (interrupteur, outils du tour, consigne, exécution, garde)', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  for (const m of [
    "from './agent/capacite.ts'",
    'OUTIL_CALCULER_CAPACITE_DEF,',
    '.filter((tool) => (mimmoBim17Actif() && agentDisponible(ctx.vertical)) || tool.name !== OUTIL_CALCULER_CAPACITE)',
    'const construireAuTour = mimmoBim17Actif() && agentDisponible(ctx.vertical) && !filmAuTour && (demandeQueConstruire(userText) || variantesDemandees);',
    '...(construireAuTour ? [...NOMS_OUTILS_BIM17, ...OUTILS_CONSTRUIRE] : []),',
    'if (construireAuTour) system = `${system}\\n\\n${consigneConstruire(variantesDemandees)}`;',
    'case OUTIL_CALCULER_CAPACITE: return executerCalculerCapacite(input) as ToolResult;',
    'if (construireAuTour && variantesDemandees && !variantesDuStudio(toolCallsLog) && variantesRedigees(finalText)) {',
  ]) na.ok(src.includes(m), `index.ts : ${m}`);
  // Interrupteur éteint : calculer_capacite retiré (filtre), aucune consigne ni outil ajouté (construireAuTour exige mimmoBim17Actif()).
  na.ok(!NOMS_OUTILS_BIM17.has('calculer_capacite'), 'la famille BIM-17 d’origine est inchangée (agentAuTour inchangé)');
  na.ok(src.indexOf('const construireAuTour') < src.indexOf('if (construireAuTour) system'));
});

Deno.test('ORCH-3 défaut 7 — réduction d’impôt : la TMI n’est pas demandée, l’impôt à absorber l’est', () => {
  const red = situationFiscale({ mecanique: 'reduction_impot', tmiFournie: false, reductionAnnuelleEur: 2800 });
  na.equal(red.tmi_utile, false);
  na.match(red.avertissement_tmi!, /30 % retenu par défaut, SANS EFFET/); na.match(red.avertissement_tmi!, /Ne demande PAS la TMI/);
  na.doesNotMatch(red.avertissement_tmi!, /demande-la/);
  na.equal(red.impot_a_absorber!.verdict, 'non_verifie');
  na.match(red.impot_a_absorber!.question_utile!, /impôt sur le revenu annuel .* atteint-il 2 800 € \?/);
  const part = situationFiscale({ mecanique: 'reduction_impot', tmiFournie: true, reductionAnnuelleEur: 2800, impotAnnuelEur: 2000 });
  na.equal(part.impot_a_absorber!.absorbee_eur, 2000); na.equal(part.impot_a_absorber!.perdue_eur, 800); na.equal(part.impot_a_absorber!.verdict, 'partiellement_perdue');
  na.equal(part.avertissement_tmi, null); na.equal(part.impot_a_absorber!.question_utile, null);
  na.equal(situationFiscale({ mecanique: 'reduction_impot', tmiFournie: true, reductionAnnuelleEur: 2800, impotAnnuelEur: 5000 }).impot_a_absorber!.verdict, 'absorbee');
  const am = situationFiscale({ mecanique: 'amortissement', tmiFournie: false, reductionAnnuelleEur: 8000 });
  na.equal(am.tmi_utile, true); na.match(am.avertissement_tmi!, /demande-la/, 'amortissement : la TMI reste décisive'); na.equal(am.impot_a_absorber, null);
});
