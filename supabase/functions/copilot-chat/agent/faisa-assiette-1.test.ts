// supabase/functions/copilot-chat/agent/faisa-assiette-1.test.ts
// FAISA-ASSIETTE-1 (15/12/2026, copilot-chat v389) — mission de faisabilité sur l'assiette AI0001 + AI0002 d'Ascain choisie
// dans le chat : UN terrain consolidé, prix d'acquisition donné (100 000 €) reporté avec l'écart à la charge foncière,
// source du prix de vente qualifiée « ancien », bas de devis réaliste. Interrupteur COPILOT_FAISA_ASSIETTE (ÉTEINT par
// défaut) : éteint, le rapport et le devis sont inchangés. Aucun réseau, aucun modèle, aucune dépense.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/faisa-assiette-1.test.ts
import * as na from 'node:assert/strict';
import {
  MENTION_PRIX_ANCIEN, appliquerFaisaAssiette, assietteDeLaMission, faisaAssietteActif, lireMontant, prixAcquisitionDeLaDemande, sourcePrixQualifiee,
} from './faisa-assiette.ts';
import { calculerChargeFonciere, hypothesesVides, fusionnerHypotheses, brouillonVide, type BrouillonRapport } from './rapport.ts';
import { etatInitial, normaliserRapport } from './mission.ts';
import { calculerDevis } from './devis.ts';
import type { MissionRow } from './types.ts';

type Obj = Record<string, unknown>;
const AI1 = '64065000AI0001', AI2 = '64065000AI0002';

// Constat du 15/12 : programme 12 logements R+2 (7 LLS + 5 libres, 60 % LLS), 595 m² SHAB, 700 m² SDP, prix libre 3 500 €/m²
// (source : médiane DVF de la commune), prix de l'assiette donné dans le chat : 100 000 €.
const COMMUNES = fusionnerHypotheses(hypothesesVides(), {
  programme: { nb_logements: 12, shab_m2: 595, sdp_m2: 700, gabarit: 'R+2' },
  prix_vente_libre_eur_m2_shab: 3500, source_prix: 'get_etude_marche — médiane DVF Ascain',
  part_lls_pct: 60, prix_cession_lls_eur_m2_shab: 2000,
  cout_travaux_eur_m2_sdp: 2200, source_couts: 'get_couts_construction',
  honoraires_pct_travaux: 12, aleas_pct_travaux: 5, commercialisation_pct_ca: 5, frais_financiers_pct_ca: 3,
  frais_acquisition_pct_foncier: 8, marge_cible_pct_ca: 10, taxes_urbanisme_eur: null, vrd_eur: null, demolition_eur: null,
});

/** Brouillon tel que la mission du 15/12 l'a laissé : deux fiches, bilan sur AI0002 seulement. */
function brouillonAscain(): BrouillonRapport {
  const b = brouillonVide();
  b.hypotheses_communes = COMMUNES;
  b.terrains[AI2] = { idu: AI2, commune: 'Ascain', surface_m2: 2283, zonage: 'UB', verdict: 'prioritaire', potentiel_logements: 12,
    proprietaire: { nom: 'COMMUNE D ASCAIN', forme: 'Commune', source: 'DGFiP' }, points_forts: ['Surface suffisante'], sources: ['cadastre'] };
  b.terrains[AI1] = { idu: AI1, commune: 'Ascain', surface_m2: 66, zonage: 'UB', verdict: 'a_etudier', potentiel_logements: 12,
    proprietaire: { nom: 'COMMUNE D ASCAIN', forme: 'Commune', source: 'DGFiP' }, points_bloquants: ['Parcelle très petite'], sources: ['cadastre'] };
  b.bilans[AI2] = calculerChargeFonciere(COMMUNES, {}, 2283);
  return b;
}
const FINAL = {
  titre: 'Faisabilité — Ascain', synthese: 'Synthèse. À faire valider par un professionnel.',
  classement: [{ idu: AI2, justification: 'Grande parcelle' }, { idu: AI1, justification: 'Trop petite seule' }], limites: [],
};
const mission = (o: Partial<MissionRow> = {}): MissionRow => ({
  id: 'f0f0f0f0-0000-4000-8000-000000000001', user_id: 'u', type: 'faisabilite', statut: 'en_cours',
  objectif: 'Faisabilité de 12 logements R+2 (60 % LLS) sur l’assiette AI0001 + AI0002 à Ascain (2 349 m²), prix foncier 100 000 €.',
  criteres: { communes: ['Ascain'], parcel_ids: [AI1, AI2], programme: '12 logements R+2' },
  etapes_faites: 8, etapes_max: 20, jetons_reserves: 140, jetons_consommes: 24, ...o,
} as unknown as MissionRow);
const etat = (b: BrouillonRapport) => ({ ...etatInitial(), brouillon: b });

function avecInterrupteur<T>(valeur: string | undefined, f: () => T): T {
  const avant = process.env.COPILOT_FAISA_ASSIETTE;
  if (valeur === undefined) delete process.env.COPILOT_FAISA_ASSIETTE; else process.env.COPILOT_FAISA_ASSIETTE = valeur;
  try { return f(); } finally { if (avant === undefined) delete process.env.COPILOT_FAISA_ASSIETTE; else process.env.COPILOT_FAISA_ASSIETTE = avant; }
}

Deno.test('interrupteur : seule la valeur exacte « actif » allume ; absent = éteint', () => {
  na.equal(faisaAssietteActif(() => undefined), false);
  na.equal(faisaAssietteActif(() => 'ACTIF'), false);
  na.equal(faisaAssietteActif((k) => (k === 'COPILOT_FAISA_ASSIETTE' ? 'actif' : undefined)), true);
});

Deno.test('ÉTEINT : rapport du 15/12 inchangé (deux terrains concurrents, aucun prix d’acquisition)', () => {
  const r = avecInterrupteur(undefined, () => normaliserRapport({ ...FINAL }, etat(brouillonAscain()), 24, [], mission()));
  const t = r.terrains as Obj[];
  na.deepEqual(t.map((x) => x.idu), [AI2, AI1]);
  na.equal(r.prix_acquisition, undefined);
  na.equal(r.assiette, undefined);
});

Deno.test('ALLUMÉ : l’assiette devient UN terrain (surface somme, parcelles, bilan recalculé), le classement une ligne', () => {
  const r = avecInterrupteur('actif', () => normaliserRapport({ ...FINAL }, etat(brouillonAscain()), 24, [], mission()));
  const t = r.terrains as Obj[];
  na.equal(t.length, 1);
  const a = t[0];
  na.equal(a.idu, AI2);                       // parcelle principale : celle du bilan
  na.equal(a.rang, 1);
  na.equal(a.surface_m2, 2349);               // 2 283 + 66
  const as = a.assiette as Obj;
  na.deepEqual(as.idus, [AI1, AI2]);
  na.equal(as.libelle, 'AI0001 + AI0002');
  na.deepEqual(as.parcelles, [{ idu: AI1, surface_m2: 66 }, { idu: AI2, surface_m2: 2283 }]);
  const bilan = a.bilan as Obj;
  const attendu = calculerChargeFonciere(COMMUNES, {}, 2349);
  na.equal(bilan.charge_fonciere_admissible_ht, attendu.charge_fonciere_admissible_ht);
  na.equal(bilan.charge_fonciere_eur_m2_terrain, attendu.charge_fonciere_eur_m2_terrain);
  na.equal(a.charge_fonciere_admissible, attendu.charge_fonciere_admissible_ht);
  na.deepEqual((a.points_bloquants as string[]), ['Parcelle très petite']);
  na.equal((r.classement as Obj[]).length, 1);
  na.match(String((r.classement as Obj[])[0].justification), /^Assiette AI0001 \+ AI0002/);
  na.ok((r.limites as string[]).some((l) => /Assiette AI0001 \+ AI0002 étudiée comme UN SEUL terrain .*2 349 m² = AI0001 66 m² \+ AI0002 2 283 m²/.test(l)));
  // La suite « Concevoir » porte toute l'assiette.
  const suite = r.suite_proposee as { terrains: Obj[] };
  na.deepEqual(suite.terrains[0].parcel_ids, [AI1, AI2]);
});

Deno.test('ALLUMÉ : prix d’acquisition 100 000 € reporté avec l’écart à la charge foncière admissible', () => {
  const r = avecInterrupteur('actif', () => normaliserRapport({ ...FINAL }, etat(brouillonAscain()), 24, [], mission()));
  const p = r.prix_acquisition as Obj;
  const cf = calculerChargeFonciere(COMMUNES, {}, 2349).charge_fonciere_admissible_ht!;
  na.equal(p.valeur_eur, 100000);
  na.equal(p.idu, AI2);
  na.equal(p.charge_fonciere_admissible_ht, cf);
  na.equal(p.ecart_eur, cf - 100000);
  na.match(String(p.source), /objectif de la mission/);
  na.equal((r.terrains as Obj[])[0].prix_acquisition_eur, 100000);
  na.ok((r.limites as string[]).some((l) => l.startsWith('Prix d’acquisition indiqué : 100 000 €')));
});

Deno.test('ALLUMÉ : prix de vente libre issu d’une médiane DVF → source qualifiée « ancien, à confirmer pour du neuf », valeur inchangée', () => {
  const r = avecInterrupteur('actif', () => normaliserRapport({ ...FINAL }, etat(brouillonAscain()), 24, [], mission()));
  const h = r.hypotheses_communes as Obj;
  na.equal(h.prix_vente_libre_eur_m2_shab, 3500);
  na.ok(String(h.source_prix).startsWith('get_etude_marche — médiane DVF Ascain — '));
  na.ok(String(h.source_prix).includes(MENTION_PRIX_ANCIEN));
  na.ok((r.limites as string[]).some((l) => /3 500 €\/m² SHAB .*à confirmer pour du neuf/.test(l)));
});

Deno.test('source du prix : neuf / VEFA gardée ; DVF, médiane ou absente qualifiée ; déjà qualifiée inchangée ; sans prix rien', () => {
  na.equal(sourcePrixQualifiee('get_dvf_comparables — ventes neuves (VEFA) 2024-2026', 4800), null);
  na.equal(sourcePrixQualifiee('Prix du neuf saisi par l’utilisateur', 4800), null);
  na.ok(sourcePrixQualifiee('médiane DVF commune', 3500)!.endsWith(MENTION_PRIX_ANCIEN));
  na.ok(sourcePrixQualifiee(null, 3500)!.startsWith('Source non précisée'));
  na.equal(sourcePrixQualifiee(`x — ${MENTION_PRIX_ANCIEN}`, 3500), null);
  na.equal(sourcePrixQualifiee('Barème interne', 3500), null);
  na.equal(sourcePrixQualifiee('médiane DVF', null), null);
});

Deno.test('assiette : critères parcel_ids SANS mot « assiette » = terrains à comparer (rien n’est consolidé)', () => {
  const m = { type: 'faisabilite', objectif: 'Compare AI0001 et AI0002 à Ascain', criteres: { parcel_ids: [AI1, AI2] } };
  na.equal(assietteDeLaMission(m, [AI1, AI2]), null);
  na.deepEqual(assietteDeLaMission({ ...m, criteres: { assiette: [AI1, AI2] } }, []), [AI1, AI2]);
  // Références courtes dans l'objectif, rapprochées des fiches déposées.
  na.deepEqual(assietteDeLaMission({ type: 'faisabilite', objectif: 'Faisabilité sur l’assiette AI0001+AI0002', criteres: { communes: ['Ascain'] } }, [AI2, AI1]), [AI2, AI1]);
  // Conception : hors champ (la conception a déjà son assiette).
  na.equal(assietteDeLaMission({ type: 'conception', objectif: 'assiette', criteres: { parcel_ids: [AI1, AI2] } }, []), null);
});

Deno.test('assiette : surface d’une parcelle inconnue → surface consolidée inconnue (jamais devinée), dite dans les limites', () => {
  const b = brouillonAscain();
  (b.terrains[AI1] as Obj).surface_m2 = null;
  const r = { terrains: [{ ...b.terrains[AI2], rang: 1 }, { ...b.terrains[AI1], rang: 2 }], classement: [], limites: [] } as Obj;
  const res = appliquerFaisaAssiette(r, mission(), b);
  na.equal(res.assiette?.surface_m2, null);
  na.equal((r.terrains as Obj[])[0].surface_m2, null);
  na.ok((r.limites as string[]).some((l) => l.includes('surface inconnue')));
});

Deno.test('prix d’acquisition : clés des critères, phrases de l’objectif, budget marqué comme tel, rien sinon', () => {
  na.deepEqual(prixAcquisitionDeLaDemande({ prix_acquisition_eur: 250000 }, ''), { valeur_eur: 250000, source: 'Indiqué par l’utilisateur (prix d’acquisition, critères de la mission)' });
  na.equal(prixAcquisitionDeLaDemande({ prix_foncier: '100 000 €' }, '')?.valeur_eur, 100000);
  na.equal(prixAcquisitionDeLaDemande({}, 'prix d’acquisition de 1,2 M€ pour l’assiette')?.valeur_eur, 1200000);
  na.equal(prixAcquisitionDeLaDemande({}, 'Le vendeur demande 350 k€ pour le terrain')?.valeur_eur, 350000);
  na.match(prixAcquisitionDeLaDemande({ budget_charge_fonciere_eur: 90000 }, '')!.source, /^Budget foncier/);
  na.equal(prixAcquisitionDeLaDemande({ surface_min_m2: 500 }, '12 logements, 2 349 m²'), null);
  na.equal(lireMontant('100 000 €'), 100000);
  na.equal(lireMontant(0), null);
});

Deno.test('prix d’acquisition sans assiette et plusieurs terrains : reporté sans écart (terrain non déterminé)', () => {
  const b = brouillonAscain();
  const r = { terrains: [{ ...b.terrains[AI2], rang: 1, bilan: b.bilans[AI2] }, { ...b.terrains[AI1], rang: 2 }], classement: [], limites: [] } as Obj;
  appliquerFaisaAssiette(r, { type: 'faisabilite', objectif: 'Compare les deux terrains, prix du terrain 80 000 €', criteres: {} }, b);
  const p = r.prix_acquisition as Obj;
  na.equal(p.valeur_eur, 80000);
  na.equal(p.ecart_eur, null);
  na.equal((r.terrains as Obj[]).length, 2);
});

Deno.test('devis : bas de fourchette réaliste = pire cas d’une étape (faisabilité 7 → 140 : 7, et non 56) ; défaut inchangé', () => {
  const avant = calculerDevis({ type: 'faisabilite', tier: 'sonnet', pireCasEtape: 7 });
  na.equal(avant.jetons_min, 56);
  na.equal(avant.jetons_max, 140);
  const apres = calculerDevis({ type: 'faisabilite', tier: 'sonnet', pireCasEtape: 7, minimumRealiste: true });
  na.equal(apres.jetons_min, 7);
  na.equal(apres.jetons_max, 140);
  na.ok(apres.jetons_min <= 24, 'le coût réel constaté (24 jetons) n’est plus sous le bas de fourchette');
  na.match(apres.explication, /mission courte/);
});
