// supabase/functions/_shared/conversation/formulations-bancaires-formes.test.ts — FIABILITE-CORR-1 (07/12/2026), défaut 6
// (cas FIA-D08). « un revenu locatif non déclaré au fisc » n'était pas neutralisé : `\b` final après « é » sans drapeau `u`.
// Toutes les formes : genre, nombre, majuscules, sans accent, traits d'union, espaces et apostrophes typographiques.
// Échoue sur l'ancien code. Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { contientRevenusNonDeclares, neutraliserFormulationsBancaires as n } from './formulations-bancaires.ts';

Deno.test('masculin singulier (défaut du banc) : détecté et neutralisé, suivi d’une espace, d’une virgule ou en fin de texte', () => {
  na.equal(n('un revenu locatif non déclaré au fisc'), 'un revenu locatif non mentionné ici au fisc');
  na.equal(n('un loyer non déclaré, puis'), 'un loyer non mentionné ici, puis');
  na.equal(n('un salaire non déclaré'), 'un salaire non mentionné ici');
  for (const t of ['un revenu locatif non déclaré au fisc', 'un loyer non déclaré', 'Un revenu non déclaré.']) na.ok(contientRevenusNonDeclares(t), t);
});

Deno.test('genre et nombre : accord conservé', () => {
  na.equal(n('des revenus non déclarés'), 'des revenus non mentionnés ici');
  na.equal(n('une prime non déclarée'), 'une prime non mentionnée ici');
  na.equal(n('des ressources non déclarées'), 'des ressources non mentionnées ici');
  na.equal(n('des dividendes non-déclarés'), 'des dividendes non mentionnés ici');
});

Deno.test('majuscules, sans accent, trait d’union insécable, espace insécable', () => {
  na.equal(n('REVENUS NON DÉCLARÉS'), 'REVENUS NON MENTIONNÉS ICI');
  na.equal(n('Revenu Non déclaré'), 'Revenu Non mentionné ici');
  na.equal(n('des revenus non declares'), 'des revenus non mentionnés ici');
  na.equal(n('des loyers non‑déclarés'), 'des loyers non mentionnés ici');
  na.equal(n('des loyers non déclarés'), 'des loyers non mentionnés ici');
  na.equal(n('des plus-values non déclarées'), 'des plus-values non mentionnées ici');
});

Deno.test('apostrophes droites et typographiques entre le nom et « non déclaré »', () => {
  na.equal(n('des revenus d’activité non déclarés'), 'des revenus d’activité non mentionnés ici');
  na.equal(n("des revenus d'activité non déclarés"), "des revenus d'activité non mentionnés ici");
  na.equal(n('l’ensemble des loyers qu’il perçoit non déclaré'), 'l’ensemble des loyers qu’il perçoit non mentionné ici');
});

Deno.test('autres emplois de « déclaré » laissés tels quels', () => {
  for (const t of ['aucun logement social déclaré', 'Type non déclaré par le vendeur.', 'Surface non déclarée au cadastre.',
    'des revenus déclarés aux impôts', 'différentes surfaces non déclarées', 'Revenus. Surface non déclarée.']) {
    na.equal(n(t), t);
    na.ok(!contientRevenusNonDeclares(t), t);
  }
});
