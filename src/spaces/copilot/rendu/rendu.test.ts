// src/spaces/copilot/rendu/rendu.test.ts
// Tests UI-2 : extraction, adaptateurs (données réelles → blocs), actions, workspace, format, registre fermé.
// DONNÉES SYNTHÉTIQUES, nommées comme telles. Lancement : node --test src/spaces/copilot/rendu/rendu.test.ts (inclus dans npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TYPES_BLOCS, encoderBlocsDansTexte, lireAction, validerBloc, validerMessageBlocs, type MessageBlocs,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { calculerBilanUnique } from '../../../../supabase/functions/_shared/finance/bilan/moteur.ts';
import type { EntreesBilan } from '../../../../supabase/functions/_shared/finance/bilan/types.ts';
import { extraireRendus, texteBulleUtilisateur } from './extraction.ts';
import { syntheseDepuisBilanEnregistre, syntheseDepuisBilanUnique, syntheseDepuisChatBilan } from './adaptateurs/bilan.ts';
import { confianceDepuisVolume, etudeMarcheDepuisDvf } from './adaptateurs/marche.ts';
import {
  apercuBimDepuisLivrables, apercuPlanDepuisLivrables, documentsDepuisLivrables, galerieDepuisTravaux, grilleDepuisSources,
  idSur, logementsDuGraphe, progressionDepuisVJobs, variantesDepuisVersions, videoDepuisTravail, visiteDepuisTravail, type TravailLu,
} from './adaptateurs/livrables.ts';
import { ACTIONS_LOCALES, actionDisponible, construireAction, messageDAction } from './actions.ts';
import { EVENEMENT_WORKSPACE, ouvrirDansWorkspace } from './workspace.ts';
import { afficherChiffre, eurosCourts, indiceMeilleureMarge } from './format.ts';
import { COMPOSANT_PAR_TYPE } from './registreTypes.ts';
import { MESSAGES_SYNTHETIQUES } from './demo/donneesSynthetiques.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
const valide = (b: unknown) => { const r = validerBloc(b); assert.equal(r.erreur, null, JSON.stringify(r.erreur)); return r.bloc; };

// ── Extraction / compatibilité ───────────────────────────────────────────────

test('ancien message Markdown : texte inchangé, aucun rendu', () => {
  const t = '## Synthèse\n\nTexte **ancien**.\n\n```mimmoza-chart\n{"type":"bar"}\n```';
  const r = extraireRendus({ role: 'assistant', text: t, toolCalls: [{ id: 'a', status: 'success', output: { status: 'ok', data: {} } }] });
  assert.equal(r.texteVisible, t);
  assert.equal(r.rendus.length, 0);
  assert.equal(r.erreurs.length, 0);
});

test('blocs du texte, de la sortie d’outil et du flux : validés, texte nettoyé, bloc refusé → fallback', () => {
  const m: MessageBlocs = { version: 1, projetId: 'synthetique-p', blocs: [{ type: 'texte', markdown: 'Bloc synthétique.' }] };
  const mauvais = { version: 1, blocs: [{ type: 'synthese_financiere', ca: { valeur: 1 } }] };
  const r = extraireRendus({
    role: 'assistant', text: `Intro.\n\n${encoderBlocsDansTexte(m)}`, blocs: m,
    toolCalls: [{ id: 't1', status: 'success', output: { status: 'ok', data: { mimmoza_blocs: mauvais } } }, { id: 't2', status: 'running', output: { mimmoza_blocs: m } }],
  });
  // Intégration MPP 2 (règle changée, demande de l'agent B) : une réponse en blocs « texte » est rendue par ses blocs
  // seuls, et le message reçu par le flux n'est pas relu une seconde fois dans le texte.
  assert.equal(r.texteVisible, '');
  assert.equal(r.rendus.length, 2, 'outil (t1), flux ; copie du texte non relue ; t2 en cours ignoré');
  assert.equal(r.rendus[0].blocs[0].type, 'bloc_invalide');
  assert.equal(r.rendus[1].blocs[0].type, 'texte');
  assert.equal(r.erreurs.length, 1);
  assert.equal(extraireRendus({ role: 'assistant', text: 'x\n```mimmoza-blocs\n{"version":1,' }).texteVisible, 'x');
  assert.equal(extraireRendus({ role: 'user', text: encoderBlocsDansTexte(m) }).rendus.length, 0, 'jamais de blocs dans une bulle utilisateur');
});

test('bulle utilisateur : le bloc d’action est masqué, une pastille le signale', () => {
  const t = messageDAction({ action: 'developper_variante', objet: { type: 'variante', id: 'synth-var-b' } }, { projetId: 'synthetique-p', versionProjet: 'synthetique-v' }, 'Variante B')!;
  assert.deepEqual(texteBulleUtilisateur(t), { visible: 'Développer cette variante — Variante B', action: true });
  assert.deepEqual(texteBulleUtilisateur('Bonjour'), { visible: 'Bonjour', action: false });
});

// ── Adaptateurs : bilan ──────────────────────────────────────────────────────

/** Opération SYNTHÉTIQUE (même forme que moteur.test.ts). */
const ENTREES_SYNTH: EntreesBilan = {
  foncier: { prixEur: 1_000_000, fraisAcquisitionPct: 10, droitsPct: 0, tvaPct: 0 },
  surfaces: { sdpM2: 1000 },
  construction: { base: { mode: 'montant', montantHT: 2_000_000 }, vrdPct: 0, exterieursPct: 0, aleasPct: 0 },
  honoraires: { moePct: 0, betPct: 0, assuranceDoPct: 0, geometreEur: 0, etudeSolEur: 0, spsCtOpcEur: 0, diversEur: 0 },
  commercial: { commercialisationPctCa: 0, commercialisationFixeEur: 0, taxeAmenagementEurM2Sdp: 0 },
  recettes: [{ type: 'libre', montantEur: 4_000_000, encaissement: 'livraison' }],
  planning: { moisActe: 0, moisDebutTravaux: 0, dureeTravauxMois: 2, moisDebutCommercialisation: 0, dureeCommercialisationMois: 1 },
  financement: { tauxCreditPct: 0, fraisDossierEur: 0 },
};

test('moteur de bilan unique → synthèse valide, cohérente, chiffres recopiés avec provenance et référence', () => {
  const r = calculerBilanUnique(ENTREES_SYNTH);
  const b = syntheseDepuisBilanUnique(r, { ref: 'bilan-unique:v1:synthetique', livrableId: 'synth-liv-bilan' });
  assert.ok(b);
  const v = valide(b);
  assert.equal(v.type, 'synthese_financiere');
  assert.equal(b.ca.valeur, r.indicateurs.caHT.valeur);
  assert.equal(b.marge.valeur, r.indicateurs.margeNette.valeur);
  assert.equal(b.tauxMarge.valeur, r.indicateurs.margeSurCaPct.valeur);
  assert.equal(b.ca.ref, 'bilan-unique:v1:synthetique#indicateurs.caHT');
  assert.equal(b.ca.source, r.indicateurs.caHT.source);
  assert.deepEqual(b.repartitionCouts.map((p) => p.cle), ['construction', 'foncier', 'honoraires', 'autres']);
  const total = b.repartitionCouts.reduce((s, p) => s + p.montant.valeur, 0);
  assert.ok(Math.abs(total - b.prixRevient.valeur) <= 1, `répartition ${total} = coût ${b.prixRevient.valeur}`);
  assert.equal(syntheseDepuisBilanUnique({ ...r, moteur: 'autre' } as unknown as typeof r, { ref: 'x' }), null);
});

test('moteur unique avec frais de structure : coût = PR + structure, marge nette cohérente', () => {
  const r = calculerBilanUnique({ ...ENTREES_SYNTH, commercial: { ...ENTREES_SYNTH.commercial, fraisStructurePctCa: 3 } });
  assert.ok(r.indicateurs.totalStructure.valeur > 0);
  const b = syntheseDepuisBilanUnique(r, { ref: 'bilan-unique:v1:synthetique-structure' });
  assert.ok(b);
  valide(b);
  assert.match(b.prixRevient.formule ?? '', /structure/);
  assert.equal(b.marge.valeur, r.indicateurs.margeNette.valeur);
});

test('calculer_bilan_financier (chat_bilan_vente_v1) → synthèse ; partiel, en cours ou incohérent → null', () => {
  const data = { kind: 'chat_bilan_vente_v1', titre: 'Bilan synthétique', base_montants: 'HT', postes: [{ label: 'Foncier', montant_eur: 500_000 }, { label: 'Travaux', montant_eur: 1_200_000 }],
    recettes_eur: 2_000_000, cout_total_eur: 1_700_000, resultat_eur: 300_000, marge_sur_ca_pct: 15, reserves: ['Valeurs synthétiques.'] };
  const b = syntheseDepuisChatBilan({ id: 'tc-synth', name: 'calculer_bilan_financier', status: 'success', output: { status: 'ok', data } });
  assert.ok(b);
  valide(b);
  assert.equal(b.repartitionCouts[0].montant.source, 'saisi');
  assert.equal(b.ca.source, 'calcule');
  assert.equal(b.reference.moteur, 'chat-bilan-vente');
  assert.equal(syntheseDepuisChatBilan({ id: 'x', name: 'calculer_bilan_financier', status: 'success', output: { status: 'partial', data: { missing: ['Foncier'] } } }), null);
  assert.equal(syntheseDepuisChatBilan({ id: 'x', name: 'calculer_bilan_financier', status: 'running' }), null);
  assert.equal(syntheseDepuisChatBilan({ id: 'x', name: 'calculer_bilan_financier', status: 'success', output: { status: 'ok', data: { ...data, resultat_eur: 999 } } }), null);
});

test('get_bilan_promoteur → synthèse « bilan enregistré » ; brouillon signalé ; convention différente → null', () => {
  const data = { study_id: 'synthetique-etude', titre: 'Opération synthétique', bilan_finalise: false, prix_foncier_eur: 900_000,
    prix_revient_total_eur: 4_000_000, ca_previsionnel_eur: 5_000_000, marge_nette_eur: 1_000_000, taux_marge_nette_pct: 20 };
  const b = syntheseDepuisBilanEnregistre({ id: 'tc', name: 'get_bilan_promoteur', status: 'success', output: { status: 'ok', data } });
  assert.ok(b);
  valide(b);
  assert.equal(b.statut, 'brouillon');
  assert.equal(b.livrableId, 'bilan:synthetique-etude');
  assert.equal(syntheseDepuisBilanEnregistre({ id: 'tc', name: 'get_bilan_promoteur', status: 'success', output: { status: 'ok', data: { ...data, marge_nette_eur: 800_000 } } }), null);
  assert.equal(syntheseDepuisBilanEnregistre({ id: 'tc', name: 'get_bilan_promoteur', status: 'success', output: { status: 'empty' } }), null);
});

// ── Adaptateurs : marché ─────────────────────────────────────────────────────

test('DVF (fonction dédiée) → étude de marché sourcée et datée ; vide → null', () => {
  const data = { summary: 'Synthèse DVF synthétique.', empty: false,
    stats: { transactions_count: 42, price_median_eur_m2: 5120.4, price_q1_eur_m2: 4380, price_q3_eur_m2: 5900, evolution_pct: 2.4 },
    comparables: [{ date: '2026-05-12', price_m2: 5240, surface_m2: 64, type_local: 'Appartement', distance_m: 180.4, commune: 'Synthétique' }, { date: '2025-11-03', price_m2: 4890 }] };
  const b = etudeMarcheDepuisDvf({ id: 'tc-dvf', name: 'get_dvf_comparables', status: 'success', output: { status: 'ok', source: 'dvf-comparables-v1', data } }, 'Commune synthétique');
  assert.ok(b);
  valide(b);
  assert.equal(b.prixM2?.statistique, 'median');
  assert.equal(b.transactions, 42);
  assert.equal(b.confiance, 'elevee');
  assert.equal(b.sources[0].date, '2026-05-12');
  assert.equal(b.comparables?.[0].distanceM, 180);
  assert.equal(etudeMarcheDepuisDvf({ id: 'x', name: 'get_dvf_comparables', status: 'success', output: { status: 'ok', data: { empty: true, comparables: [] } } }), null);
  assert.equal(etudeMarcheDepuisDvf({ id: 'x', name: 'get_dvf_comparables', status: 'success', output: { status: 'not_configured' } }), null);
});

test('DVF (repli SmartScore) → prix moyen si pas de médiane ; règle de confiance', () => {
  const b = etudeMarcheDepuisDvf({ id: 'tc2', name: 'get_dvf_comparables', status: 'success', output: { status: 'ok', source: 'smartscore', data: { prix: { transactions_count: 8, price_mean_eur_m2: 3100 }, comparables: [] } } });
  assert.ok(b);
  valide(b);
  assert.equal(b.prixM2?.statistique, 'moyen');
  assert.equal(b.confiance, 'faible');
  assert.deepEqual([confianceDepuisVolume(null), confianceDepuisVolume(10), confianceDepuisVolume(30)], ['faible', 'moyenne', 'elevee']);
});

// ── Adaptateurs : livrables ──────────────────────────────────────────────────

const TRAVAUX: TravailLu[] = [
  { id: 'synth-job-img', type: 'image', statut: 'termine', cree_le: '2026-11-30T10:00:00Z', version_id: 'synthetique-v2',
    resultat: { image_path: 'u/synth-job-img/', images: [{ vue: 'trois_quarts_gauche', libelle: 'Trois-quarts gauche', jpeg_path: 'u/synth-job-img/tqg.jpg', png_path: null, largeur: 2880, hauteur: 1620 }, { vue: 'x', libelle: 'Mauvais', jpeg_path: '../evasion.jpg' }] } },
  { id: 'synth-job-film', type: 'film', statut: 'en_cours', progression: 35, cree_le: '2026-11-30T11:00:00Z', resultat: null },
  { id: 'synth-job-visite', type: 'visite360', statut: 'termine', cree_le: '2026-11-29T11:00:00Z', resultat: { visite_id: 'synth-visite-1', manifest_path: 'synth-visite-1/manifest.json' } },
  { id: 'synth-job-echec', type: 'image', statut: 'echec', cree_le: '2026-11-01T11:00:00Z', erreur: 'Machine absente (synthétique)', resultat: null },
];

test('studio_jobs → galerie (rendu fidèle, chemin évasif écarté), film en cours, visite prête', () => {
  const g = galerieDepuisTravaux(TRAVAUX);
  assert.ok(g);
  valide(g);
  assert.equal(g.images.length, 1);
  assert.equal(g.images[0].nature, 'rendu_fidele');
  assert.equal(g.images[0].media.seau, 'studio-rendus');
  const f = videoDepuisTravail(TRAVAUX[1]);
  assert.ok(f); valide(f);
  assert.equal(f.statut, 'en_cours'); assert.equal(f.media, null); assert.equal(f.progression, 35);
  const v = visiteDepuisTravail(TRAVAUX[2]);
  assert.ok(v); valide(v);
  assert.equal(v.visiteId, 'synth-visite-1');
  assert.equal(videoDepuisTravail({ id: 'f2', type: 'film', statut: 'termine', resultat: {} })?.statut, 'indisponible', 'terminé sans fichier : jamais « prêt »');
});

test('grille : statuts réels, « à actualiser » si la version source diffère, rien sans source', () => {
  const bim = [
    { chemin: 'u/bim/c/2026-11-30_ab/maquette.ifc', nom: 'maquette.ifc', sorte: 'ifc', version: '2026-11-30_ab', date: '2026-11-30', taille: 1200 },
    { chemin: 'u/bim/c/2026-11-30_ab/plan-rdc.pdf', nom: 'plan-rdc.pdf', sorte: 'plan-pdf', version: '2026-11-30_ab', date: '2026-11-30', taille: 300 },
    { chemin: 'u/bim/c/2026-11-30_ab/plan-rdc.svg', nom: 'plan-rdc.svg', sorte: 'plan-autre', version: '2026-11-30_ab', date: '2026-11-30', taille: 30 },
    { chemin: 'u/bim/c/2026-11-30_ab/dpgf.xlsx', nom: 'dpgf.xlsx', sorte: 'dpgf', version: '2026-11-30_ab', date: '2026-11-30', taille: 90 },
  ];
  const g = grilleDepuisSources({ travaux: TRAVAUX, bim, bilan: { id: 'synthetique-etude', versionSource: 'synthetique-v3' }, versionCourante: 'synthetique-v3' });
  assert.ok(g);
  valide(g);
  const parType = Object.fromEntries(g.livrables.map((l) => [l.type, l]));
  assert.equal(parType.bilan.statut, 'pret');
  assert.equal(parType.perspectives.statut, 'a_actualiser', 'rendu issu de la version 2');
  assert.equal(parType.film.statut, 'en_cours');
  assert.equal(parType.visite.statut, 'pret');
  assert.equal(parType.bim.format, 'IFC');
  assert.equal(grilleDepuisSources({}), null);
  const bimBloc = apercuBimDepuisLivrables(bim); assert.ok(bimBloc); valide(bimBloc);
  const plan = apercuPlanDepuisLivrables(bim); assert.ok(plan); valide(plan);
  assert.equal(plan.media.chemin.endsWith('.svg'), true);
  const docs = documentsDepuisLivrables(bim); assert.ok(docs); valide(docs);
  assert.deepEqual(docs.documents.map((d) => d.format).sort(), ['IFC', 'PDF', 'XLSX']);
  assert.equal(apercuBimDepuisLivrables([]), null);
});

test('v_jobs → progression (statuts normalisés, erreur en détail, ordre de création)', () => {
  const b = progressionDepuisVJobs([
    { id: 'synth-j2', job_type: 'studio', sous_type: 'film', statut: 'echec', erreur: 'Échec synthétique', cree_le: '2026-11-30T02:00:00Z' },
    { id: 'synth-j1', job_type: 'studio', sous_type: 'image', statut: 'en_cours', progression: 120, etape: 'Rendu', cree_le: '2026-11-30T01:00:00Z' },
    { id: 'synth-j3', job_type: 'mission', sous_type: 'etude', statut: 'statut_inconnu', cree_le: '2026-11-30T03:00:00Z' },
  ]);
  assert.ok(b); valide(b);
  assert.deepEqual(b.etapes.map((e) => e.statut), ['en_cours', 'echec', 'echec']);
  assert.equal(b.etapes[0].progression, 100);
  assert.equal(b.etapes[1].detail, 'Échec synthétique');
  assert.equal(progressionDepuisVJobs([]), null);
});

test('projet_versions → variantes : logements lus dans le graphe, marge seulement si fournie (jamais estimée)', () => {
  const versions = [
    { id: 'synthetique-v-a', n: 1, branche: 'principale', libelle: 'Variante A', graphe: { units: [{ kind: 'dwelling' }, { kind: 'dwelling' }, { kind: 'parking' }] } },
    { id: 'synthetique-v-b', n: 2, branche: 'variante-b', libelle: null, graphe: null },
  ];
  const b = variantesDepuisVersions(versions, new Map([['synthetique-v-a', { marge: { valeur: 14.2, unite: 'PCT', source: 'calcule', ref: 'synthetique:a' } as const }]]));
  assert.ok(b); valide(b);
  assert.equal(b.variantes[0].logements, 2);
  assert.equal(b.variantes[1].logements, null);
  assert.equal(b.variantes[1].marge, null);
  assert.equal(b.variantes[1].nom, 'variante-b');
  assert.equal(logementsDuGraphe({ units: 'x' }), null);
  assert.equal(idSur('é/ x'), 'e/_x');
});

// ── Actions et workspace ─────────────────────────────────────────────────────

test('actions : projet obligatoire pour l’orchestrateur ; locales sans message ; aucune action hors liste', () => {
  const p = { action: 'developper_variante' as const, objet: { type: 'variante' as const, id: 'synth-var-b' } };
  assert.equal(messageDAction(p, {}), null);
  assert.equal(actionDisponible(p, {}), false);
  assert.equal(actionDisponible({ action: 'ouvrir_livrable' }, {}), true);
  assert.equal(messageDAction({ action: 'ouvrir_livrable', objet: { type: 'livrable', id: 'x' } }, { projetId: 'p' }), null);
  const t = messageDAction(p, { projetId: 'synthetique-p', versionProjet: 'synthetique-v' }, 'Variante B', 'synthetique-v-b')!;
  const l = lireAction(t);
  assert.deepEqual(l.action, { action: 'developper_variante', projetId: 'synthetique-p', versionProjet: 'synthetique-v-b', objet: p.objet });
  assert.equal(construireAction({ ...p, action: 'supprimer' as never }, { projetId: 'p' }), null);
  assert.ok(ACTIONS_LOCALES.has('telecharger'));
});

test('workspace : événement annulable ; non traité → false (repli du composant)', () => {
  const cible = new EventTarget();
  const cibleWs = { genre: 'bilan' as const, id: 'synth-liv-bilan', titre: 'Bilan' };
  assert.equal(ouvrirDansWorkspace(cibleWs, cible), false);
  let recu: unknown = null;
  cible.addEventListener(EVENEMENT_WORKSPACE, (e) => { recu = (e as CustomEvent).detail; e.preventDefault(); });
  assert.equal(ouvrirDansWorkspace(cibleWs, cible), true);
  assert.deepEqual(recu, cibleWs);
});

test('format : montants courts, pourcentages, meilleure marge unique', () => {
  assert.equal(eurosCourts(12_480_000), '12,48 M€');
  assert.equal(eurosCourts(845_000), '845 k€');
  assert.equal(afficherChiffre({ valeur: 19.6, unite: 'PCT', source: 'calcule', ref: 'x' }), '19,6 %');
  const m = (v: number) => ({ valeur: v, unite: 'PCT' as const, source: 'calcule' as const, ref: 'x' });
  assert.equal(indiceMeilleureMarge([m(14), m(19), null]), 1);
  assert.equal(indiceMeilleureMarge([m(14), m(14)]), -1);
  assert.equal(indiceMeilleureMarge([m(14)]), -1);
});

// ── Registre fermé et données synthétiques ───────────────────────────────────

function lister(d: string, acc: string[] = []): string[] {
  for (const n of readdirSync(d)) { const c = join(d, n); if (statSync(c).isDirectory()) lister(c, acc); else acc.push(c); }
  return acc;
}

test('registre fermé : un composant par type du contrat (+ fallback), fichiers présents et exportés', () => {
  assert.deepEqual(Object.keys(COMPOSANT_PAR_TYPE).sort(), [...TYPES_BLOCS, 'bloc_invalide'].sort());
  for (const { composant, fichier } of Object.values(COMPOSANT_PAR_TYPE)) {
    const f = join(ICI, fichier);
    assert.ok(existsSync(f), `fichier absent : ${fichier}`);
    assert.match(readFileSync(f, 'utf8'), new RegExp(`export function ${composant}\\b`), `${composant} non exporté par ${fichier}`);
  }
  const registre = readFileSync(join(ICI, 'RegistreBlocs.tsx'), 'utf8');
  for (const { composant } of Object.values(COMPOSANT_PAR_TYPE)) assert.match(registre, new RegExp(`\\b${composant}\\b`));
});

test('aucun rendu n’exécute de code venu du modèle ; HTML seulement via le Markdown assaini existant', () => {
  for (const f of lister(ICI).filter((x) => /\.(tsx?|css)$/.test(x) && !x.endsWith('.test.ts'))) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /\beval\s*\(|new Function\s*\(/, relative(ICI, f));
    if (/dangerouslySetInnerHTML/.test(s)) assert.match(s, /markdownToSafeHtml/, `${relative(ICI, f)} : HTML non assaini`);
  }
});

test('données synthétiques : jamais importées hors de la démonstration ; toutes valides sauf le repli voulu', () => {
  for (const f of lister(ICI).filter((x) => /\.tsx?$/.test(x) && !x.includes(`${join('rendu', 'demo')}`) && !x.endsWith('.test.ts'))) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /donneesSynthetiques/, relative(ICI, f));
  }
  const copilot = join(ICI, '..', 'components', 'CopilotMessage.tsx');
  if (existsSync(copilot)) assert.doesNotMatch(readFileSync(copilot, 'utf8'), /donneesSynthetiques|rendu\/demo/);
  for (const { titre, message } of MESSAGES_SYNTHETIQUES) {
    const r = validerMessageBlocs(JSON.parse(JSON.stringify(message)));
    assert.equal(r.ok, true, titre);
    const invalides = r.message!.blocs.filter((b) => b.type === 'bloc_invalide').length;
    assert.equal(invalides, titre.startsWith('Repli') ? 1 : 0, `${titre} : ${JSON.stringify(r.erreurs)}`);
  }
  const types = new Set(MESSAGES_SYNTHETIQUES.flatMap((m) => m.message.blocs.map((b) => b.type)));
  for (const t of TYPES_BLOCS) assert.ok(types.has(t), `démonstration sans ${t}`);
});
