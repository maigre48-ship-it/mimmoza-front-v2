// supabase/functions/_shared/urbanisme/risques-portee-point.test.ts — FIABILITE-CORR-1 (07/12/2026), défaut 5 (cas FIA-P07).
// ficheRisques (synthèse d'urbanisme) écrivait « Parcelle DANS le périmètre de : … » à partir d'une recherche sur UN
// point : la portée du test est désormais dite (même règle que RISQUES-4 dans ppr-detail-v1). Échoue sur l'ancien code.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { ficheRisques } from './risques.ts';
import { FICTIF } from './fixtures/jeux.ts';

const DC = '2026-12-07T08:00:00.000Z';
const ppri = (items: Record<string, unknown>[]) => ficheRisques({ dateConsultation: DC, ppr: FICTIF.ppr(items) }).find((l) => l.sujet === 'ppri')!;

Deno.test('PPR retourné au point : « le point testé (centre de la parcelle) », jamais « Parcelle DANS le périmètre »', () => {
  const l = ppri([{ nom_ppr: 'PPRI (FICTIF)', risques: ['Inondation'], statut: 'approuvé', parcelle_dans_perimetre: true, recherche_au_point: 'retourne' }]);
  na.equal(l.statut, 'constate');
  na.doesNotMatch(l.detail, /Parcelle DANS le périmètre|parcelle est (?:incluse|dans)|formellement|\bconforme/i);
  na.match(l.detail, /point testé \(centre de la parcelle\) est situé DANS le périmètre numérisé/);
  na.match(l.detail, /ni que toute la parcelle est couverte, ni la zone réglementaire/);
});

Deno.test('PPR de la commune non retourné au point : « à vérifier », jamais absent ni « hors périmètre »', () => {
  const l = ppri([{ nom_ppr: 'PPRI (FICTIF)', risques: ['Inondation'], statut: 'approuvé', parcelle_dans_perimetre: null, recherche_au_point: 'non_retourne' }]);
  na.equal(l.statut, 'a_verifier');
  na.match(l.detail, /non retourné\(s\) par la recherche au point testé/);
  na.match(l.detail, /Ce n’est pas une absence/);
  na.doesNotMatch(l.detail, /aucun|hors (?:du )?périmètre/i);
});

Deno.test('test au point négatif (ancienne forme booléenne) : la portée reste celle d’un point', () => {
  const l = ppri([{ nom_ppr: 'PPRI (FICTIF)', risques: ['Inondation'], statut: 'approuvé', parcelle_dans_perimetre: false }]);
  na.equal(l.statut, 'non_constate');
  na.match(l.detail, /point testé \(centre de la parcelle\) est hors du périmètre numérisé/);
  na.doesNotMatch(l.detail, /parcelle hors du périmètre/);
});
