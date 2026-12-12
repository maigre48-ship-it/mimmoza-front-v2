// supabase/functions/copilot-chat/agent/faisa-suite-1-mesures.test.ts
// FAISA-SUITE-1 — À VALIDER PAR ALBÉ : valeurs MESURÉES le 12/12/2026 (nouveaux goldens) des nombres de logements selon
// l'endroit, sur les parcelles de référence d'Ascain (fixtures réelles mission-m06-1 ; Lyon 3e EM0156 et Bayonne BC0009 :
// aucune hauteur lue, donc aucun nombre nulle part), et de l'écart de bilan quand la variante retenue devient le programme.
// Prix (5 500 €/m²) et foncier (400 000 €) : valeurs d'essai du test existant faisa-variantes-1, déclarées, non vérifiées.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculerVariantesSourcees } from './variantes-sources.ts';
import { entreesDepuisProgramme } from '../../_shared/finance/bilan/programme.ts';
import { calculerBilanProgramme } from '../../_shared/finance/chatBilan.ts';
import { nombreLogementsUnique } from '../../_shared/programme/nombreLogements.ts';
import { HYPOTHESES_VOLUME } from '../../../../src/spaces/copilot/studio3d/volumeParcelle.ts';

const F = new URL('./__fixtures__/mission-m06-1/', import.meta.url);
const AVANT = JSON.parse(readFileSync(new URL('eteint-avant.json', F), 'utf8')).missions as Record<string, any>;
const synthese = (idu: string) => JSON.parse(readFileSync(new URL(`urbanisme/${idu}.json`, F), 'utf8')).synthese;
const variantes = (idu: string): any => calculerVariantesSourcees({}, { sorties: [{ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: synthese(idu) } }], textes_utilisateur: ['Propose trois programmes.'] });
/** [SDP, logements de la variante, logements du bilan sur la SDP seule, ⌊SDP ÷ 70⌋ (volume 3D), SDP visée par le volume 3D = logements × 70]. */
const ligne = (v: any) => [v.surfaces.sdp_m2, v.surfaces.logements, entreesDepuisProgramme({ sdpM2: v.surfaces.sdp_m2, foncierEur: null }).programme.logements,
  Math.floor(v.surfaces.sdp_m2 / HYPOTHESES_VOLUME.sdpParLogementM2), v.surfaces.logements * HYPOTHESES_VOLUME.sdpParLogementM2];

Deno.test('FS1 mesures · AVANT : nombres de logements selon l’endroit — Ascain AP0350 (M06 : 16) et AI0002 (M06 : 5)', () => {
  na.equal(HYPOTHESES_VOLUME.sdpParLogementM2, 70);
  na.deepEqual(AVANT['ascain-AP0350'].donneesLivrees.M06, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
  na.deepEqual(variantes('64065000AP0350').variantes.map(ligne), [[714, 7, 9, 10, 490], [952, 11, 13, 13, 770], [1190, 17, 16, 17, 1190]]);
  na.deepEqual(AVANT['ascain-AI0002'].donneesLivrees.M06, { sdp_m2: 416, shab_m2: 353.6, logements: 5 });
  na.deepEqual(variantes('64065000AI0002').variantes.map(ligne), [[250, 2, 3, 3, 140], [333, 4, 4, 4, 280], [416, 5, 5, 5, 350]]);
});

Deno.test('FS1 mesures · Lyon 3e EM0156 et Bayonne BC0009 : aucun nombre de logements nulle part (hauteur non lue) — M06 non livré, variantes non chiffrables', () => {
  for (const [cle, idu] of [['lyon3-EM0156', '69383000EM0156'], ['bayonne-BC0009', '64102000BC0009']]) {
    na.equal(AVANT[cle].donneesLivrees?.M06 ?? null, null, cle);
    const r = variantes(idu);
    na.equal(r.plafond.sdp_brute_m2, null, cle);
    for (const v of r.variantes) { na.equal(v.surfaces, null, cle); na.match(String(v.motif_indisponible), /hauteur maximale \(ou nombre de niveaux\) non lue/, cle); }
  }
});

Deno.test('FS1 mesures · APRÈS (règle unique) : un seul nombre par programme — celui de la variante retenue, sinon celui de M06', () => {
  const ap = variantes('64065000AP0350').variantes;
  na.deepEqual(ap.map((v: any) => nombreLogementsUnique({ sdpM2: v.surfaces.sdp_m2, shabM2: v.surfaces.shab_vendue_m2, typologies: v.surfaces.typologies, variante: v.code })!.logements), [7, 11, 17]);
  na.equal(nombreLogementsUnique({ sdpM2: 1190 })!.logements, 16, 'sans variante retenue : M06, moteur de bilan, volume 3D et dossier Studio disent 16');
  na.equal(nombreLogementsUnique({ sdpM2: 416 })!.logements, 5);
});

Deno.test('FS1 mesures · écart de bilan, Ascain AP0350 variante B : SDP seule (aujourd’hui) contre programme de la variante retenue', () => {
  const avant: any = calculerBilanProgramme({ sdp_m2: 952, prix_vente_m2_eur: 5500, foncier_eur: 400_000 });
  const apres: any = calculerBilanProgramme({ sdp_m2: 952, surface_habitable_m2: 745, nombre_logements: 11, prix_vente_m2_eur: 5500, foncier_eur: 400_000 });
  const chiffres = (r: any) => [r.data.programme.logements, r.data.programme.shab_m2, r.data.recettes_eur, r.data.cout_total_eur, r.data.resultat_eur, r.data.marge_sur_ca_pct];
  na.deepEqual(chiffres(avant), [13, 809.2, 3_708_833, 2_965_292, 743_541, 20]);
  na.deepEqual(chiffres(apres), [11, 745, 3_414_583, 2_952_841, 461_742, 13.5]);
});
