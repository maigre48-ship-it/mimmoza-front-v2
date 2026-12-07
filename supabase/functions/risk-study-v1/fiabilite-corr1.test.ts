// supabase/functions/risk-study-v1/fiabilite-corr1.test.ts — FIABILITE-CORR-1 (07/12/2026) : seuil de couverture du
// score global et garde de « Aucun risque majeur identifié » (défauts 2, 3, 4 du banc de fiabilité, cas FIA-R07/R09/R13).
// Échoue sur l'ancien code (couvertureScoreGlobal / aucunRisqueMajeurAutorise absents ; index.ts sans seuil).
// Bout en bout (gestionnaire réel + bloc du chat) : evals/copilot/fiabilite (FIA-R07, R09, R13).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import {
  aucunRisqueMajeurAutorise, couvertureScoreGlobal, faitsReglementairesPresents, SEUIL_COUVERTURE_GLOBAL, type RiskLevel,
} from './scores.ts';

const NOMS = ['Inondation', 'Séisme', 'Feux de forêt', 'Mouvements de terrain', 'SEVESO / ICPE', 'Sites pollués (SIS)', 'Radon', 'Argiles (RGA)', 'Cavités souterraines'];
const criteres = (inconnus: string[]) => NOMS.map((name) => ({ name, level: (inconnus.includes(name) ? 'inconnu' : 'nul') as RiskLevel }));

Deno.test('seuil explicite : 7 critères sur 9, inondation / séisme / argiles majeurs', () => {
  na.equal(SEUIL_COUVERTURE_GLOBAL.criteresMin, 7);
  na.deepEqual([...SEUIL_COUVERTURE_GLOBAL.majeurs], ['Inondation', 'Séisme', 'Argiles (RGA)']);
});

Deno.test('panne Géorisques (1 critère sur 9 : feux de forêt) → score global NON calculable, motif explicite', () => {
  const c = couvertureScoreGlobal(criteres(NOMS.filter((n) => n !== 'Feux de forêt')));
  na.equal(c.calculable, false);
  na.equal(c.criteres_mesures, 1);
  na.match(c.motif ?? '', /^Score global non calculable — couverture partielle : 1 critère\(s\) mesuré\(s\) sur 9/);
  na.match(c.motif ?? '', /Inondation, Séisme, Argiles \(RGA\)/);
  na.doesNotMatch(c.motif ?? '', /très faible|aucun risque|\d+\/100/i);
});

Deno.test('Paris 16e : 8 critères sur 9 mais argiles non disponibles → non calculable (critère majeur manquant)', () => {
  const c = couvertureScoreGlobal(criteres(['Argiles (RGA)']));
  na.equal(c.criteres_mesures, 8);
  na.equal(c.calculable, false);
  na.deepEqual(c.majeurs_non_mesures, ['Argiles (RGA)']);
});

Deno.test('7 critères sur 9 avec les trois majeurs → calculable ; 6 sur 9 → non calculable ; 9 sur 9 → calculable', () => {
  na.equal(couvertureScoreGlobal(criteres(['Radon', 'Cavités souterraines'])).calculable, true);
  na.equal(couvertureScoreGlobal(criteres(['Radon', 'Cavités souterraines', 'SEVESO / ICPE'])).calculable, false);
  const tout = couvertureScoreGlobal(criteres([]));
  na.equal(tout.calculable, true); na.equal(tout.motif, null);
});

Deno.test('« Aucun risque majeur » interdit avec un PPR, un PPRI communal ou des arrêtés CatNat', () => {
  const base = { calculable: true, coverage: 'ok' as const, global: 90, seveso_haut: 0, sis: 0, ppr_count: 0, ppri_commune: false, catnat_count: 0 };
  na.equal(aucunRisqueMajeurAutorise(base), true);
  na.equal(aucunRisqueMajeurAutorise({ ...base, ppr_count: 1 }), false);
  na.equal(aucunRisqueMajeurAutorise({ ...base, ppri_commune: true }), false);
  na.equal(aucunRisqueMajeurAutorise({ ...base, catnat_count: 3 }), false);
  na.equal(aucunRisqueMajeurAutorise({ ...base, calculable: false }), false);
  na.equal(aucunRisqueMajeurAutorise({ ...base, coverage: 'partial' }), false);
  na.equal(aucunRisqueMajeurAutorise({ ...base, global: null }), false);
  na.deepEqual(faitsReglementairesPresents({ ppr_count: 1, ppri_commune: true, catnat_count: 3 }), ['1 PPR sur la commune', '3 arrêté(s) CatNat sur la commune']);
  na.deepEqual(faitsReglementairesPresents({ ppr_count: 0, ppri_commune: true, catnat_count: 0 }), ['un PPRI sur la commune']);
});

Deno.test('index.ts : score global soumis au seuil, plus de « TRÈS FAIBLE » ni « Aucun risque majeur » sans garde', () => {
  const src = Deno.readTextFileSync(new URL('./index.ts', import.meta.url));
  na.match(src, /global:\s+couvertureGlobale\.calculable \? toSecurity\(globalRiskScore\) : null,/);
  na.match(src, /couvertureScoreGlobal\(piliers\.flatMap\(p => p\.risks\)\)/);
  na.match(src, /if \(aucunRisqueMajeurAutorise\(\{/);
  na.doesNotMatch(src, /if \(scores\.coverage === 'ok' && scores\.global >= 80 && icpe\.seveso_haut_count === 0 && sis\.count === 0\)/);
  na.match(src, /global_non_calculable: couvertureGlobale\.motif/);
});
