// supabase/functions/copilot-chat/agent/lecture-reponses.test.ts
// LECTURE-REPONSES-1 — réponses aux questions d'un plan lu dans le NAVIGATEUR : bloc ```mimmoza-plan-reponses``` relu sans
// confiance dans le message reçu, réponses passées TELLES QUELLES à analyser_plan (dossier de l'utilisateur du JWT),
// état honnête quand la lecture faite sur l'appareil n'a pas servi, interrupteur éteint = rien ne change. Données SYNTHÉTIQUES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  completerSortieLectureReponses, CONSEILS_LECTURE_REPONSES, depotLectureExisteSupabase, entreeAvecReponsesDuBloc, LANGUE_BLOC_PLAN_REPONSES,
  lectureReponsesActive, lireBlocPlanReponses, reponsesConformes,
} from './lecture-reponses.ts';
import { executerAnalyserPlanDistant } from './outil-analyser-plan.ts';
import { examinerLectureNavigateur, FORMAT_LECTURE_NAVIGATEUR } from '../../_shared/plansNavigateur/contrat.ts';

const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
const UID = '0b0b0b0b-0000-4000-8000-000000000001';
const AUTRE = '0d0d0d0d-0000-4000-8000-000000000009';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const CHEMIN = `${UID}/${CONV}/20261203-101500-planche-a0.pdf`;
const bloc = (j: unknown) => `Pour le plan « planche-a0.pdf » — Quelle est la hauteur sous plafond ? Réponse : 2,60 m\n\n\`\`\`${LANGUE_BLOC_PLAN_REPONSES}\n${typeof j === 'string' ? j : JSON.stringify(j)}\n\`\`\``;
const BON = { v: 1, chemin: CHEMIN, reponses: { hauteurSousPlafondM: 2.6, nombreNiveaux: 2 }, lecture: 'relue' };

Deno.test('interrupteur COPILOT_LECTURE_REPONSES : « actif » strict, éteint par défaut', () => {
  na.equal(lectureReponsesActive(() => undefined), false);
  na.equal(lectureReponsesActive(() => 'oui'), false);
  na.equal(lectureReponsesActive(() => 'Actif'), false);
  na.equal(lectureReponsesActive((k) => (k === 'COPILOT_LECTURE_REPONSES' ? 'actif' : undefined)), true);
});

Deno.test('bloc relu sans confiance : forme exacte, schéma d’analyser_plan, chemin du bucket', () => {
  na.deepEqual(lireBlocPlanReponses(bloc(BON)), { chemin: CHEMIN, reponses: { hauteurSousPlafondM: 2.6, nombreNiveaux: 2 }, lecture: 'relue' });
  na.equal(lireBlocPlanReponses(bloc({ ...BON, lecture: 'inconnue' }))?.lecture, 'absente', 'état inconnu → « absente »');
  na.equal(lireBlocPlanReponses('Bonjour'), null);
  na.equal(lireBlocPlanReponses(null), null);
  na.equal(lireBlocPlanReponses(`${bloc(BON)}\n${bloc(BON)}`), null, 'deux blocs : refusé');
  na.equal(lireBlocPlanReponses(bloc('{pas du json')), null);
  na.equal(lireBlocPlanReponses(bloc({ ...BON, v: 2 })), null);
  na.equal(lireBlocPlanReponses(bloc({ ...BON, chemin: `${UID}/../${CONV}/20261203-101500-x.pdf` })), null);
  na.equal(lireBlocPlanReponses(bloc({ ...BON, chemin: `${UID}/${CONV}/20261203-101500-x.png` })), null, 'ni PDF ni DXF');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, chemin: 'autre/chose.pdf' })), null);
  na.equal(lireBlocPlanReponses(bloc({ ...BON, reponses: {} })), null, 'aucune réponse');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, reponses: { hauteurSousPlafondM: 12 } })), null, 'hors bornes');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, reponses: { nombreNiveaux: 2.5 } })), null, 'entier attendu');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, reponses: { formeToit: 'coupole' } })), null, 'hors énumération');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, reponses: { adresse: '1 rue X' } })), null, 'clé inconnue');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, reponses: JSON.parse('{"__proto__":{"x":1}}') })), null, 'clé dangereuse');
  na.equal(lireBlocPlanReponses(bloc({ ...BON, bourrage: 'x'.repeat(5000) })), null, 'bloc trop long');
  na.deepEqual(reponsesConformes({ formeToit: 'deux_pans', denominateurEchelle: 100, indexNiveauPlan: -1, epaisseurDalleM: 0.2 }),
    { formeToit: 'deux_pans', denominateurEchelle: 100, indexNiveauPlan: -1, epaisseurDalleM: 0.2 });
  na.equal(reponsesConformes({ denominateurEchelle: 99 }), null);
});

Deno.test('entrée d’analyser_plan : réponses du bloc TELLES QUELLES, seulement pour ce plan et dans le dossier du JWT', () => {
  const b = lireBlocPlanReponses(bloc(BON))!;
  const modele = { pieces_jointes: [CHEMIN], reponses: { hauteurSousPlafondM: 2.65, nombreNiveaux: 2 }, adresse: '3 rue Fictive' };
  na.deepEqual(entreeAvecReponsesDuBloc(modele, b, UID), { pieces_jointes: [CHEMIN], reponses: { hauteurSousPlafondM: 2.6, nombreNiveaux: 2 }, adresse: '3 rue Fictive' });
  na.deepEqual(entreeAvecReponsesDuBloc({ pieces_jointes: [CHEMIN] }, b, UID).reponses, { hauteurSousPlafondM: 2.6, nombreNiveaux: 2 }, 'le modèle les a oubliées');
  const autrePlan = { pieces_jointes: [`${UID}/${CONV}/20261203-101500-autre.pdf`], reponses: { nombreNiveaux: 3 } };
  na.equal(entreeAvecReponsesDuBloc(autrePlan, b, UID), autrePlan, 'autre plan : entrée du modèle inchangée');
  na.equal(entreeAvecReponsesDuBloc(modele, b, AUTRE), modele, 'plan hors du dossier de l’utilisateur du JWT : ignoré');
  na.equal(entreeAvecReponsesDuBloc(modele, null, UID), modele);
});

Deno.test('de bout en bout : seules les réponses du bloc retrouvent la lecture redéposée (revalidation d’import-plans-v1)', async () => {
  const b = lireBlocPlanReponses(bloc({ ...BON, reponses: { nombreNiveaux: 2, hauteurSousPlafondM: 2.6 } }))!;
  // Lecture redéposée par le site, faite avec les mêmes réponses (ordre des clés différent : comparaison canonique).
  const depot = { format: FORMAT_LECTURE_NAVIGATEUR, chemin: CHEMIN, options: { reponses: { hauteurSousPlafondM: 2.6, nombreNiveaux: 2 } }, plan: {}, lecteur: {} };
  let corps: any = null;
  const faux = (async (_u: string, i: RequestInit) => { corps = JSON.parse(String(i.body)); return new Response(JSON.stringify({ ok: true, resultat: { status: 'ok', data: {} } }), { status: 200 }); }) as typeof fetch;
  const modele = { pieces_jointes: [CHEMIN], reponses: { hauteurSousPlafondM: 2.65 } };
  await executerAnalyserPlanDistant(entreeAvecReponsesDuBloc(modele, b, UID), { url: 'https://x.supabase.co', apikey: 'publique', authHeader: 'Bearer jwt', conversationId: CONV, fetch: faux });
  na.deepEqual(corps.reponses, { nombreNiveaux: 2, hauteurSousPlafondM: 2.6 });
  // Le plan reconnu est vide ici : on vérifie seulement l'étape des réponses (le refus suivant porte sur le plan, pas sur elles).
  const x: any = examinerLectureNavigateur(depot, { chemin: CHEMIN, reponses: corps.reponses });
  na.notEqual(x.raison, 'lecture faite avec d’autres réponses', 'réponses du bloc : étape des réponses franchie');
  na.match(x.raison, /plan reconnu refusé/, 'refus suivant : le plan (vide ici), pas les réponses');
  na.equal((examinerLectureNavigateur(depot, { chemin: CHEMIN, reponses: modele.reponses }) as any).raison, 'lecture faite avec d’autres réponses', 'réponses réécrites par le modèle : refusées');
});

Deno.test('état honnête quand la lecture faite sur l’appareil n’a pas servi', async () => {
  const sortie = { status: 'ok', source: 'import-plans', message: 'Plan confié au service moteur.', data: { service_moteur: { etat: 'en_file' } } };
  const avec = { pieces_jointes: [CHEMIN], reponses: { nombreNiveaux: 2 } };
  const oui = async () => true; const non = async () => false;
  // Sans réponses, avec la lecture du navigateur retenue, ou plan jamais lu sur l'appareil : inchangé.
  na.equal(await completerSortieLectureReponses(sortie, { entree: { pieces_jointes: [CHEMIN] }, bloc: null, depotExiste: oui }), sortie);
  const retenue = { ...sortie, data: { lecture_navigateur: { duree_ms: 1 } } };
  na.equal(await completerSortieLectureReponses(retenue, { entree: avec, bloc: null, depotExiste: oui }), retenue);
  na.equal(await completerSortieLectureReponses(sortie, { entree: avec, bloc: null, depotExiste: non }), sortie);
  na.equal(await completerSortieLectureReponses(sortie, { entree: avec, bloc: null, depotExiste: async () => { throw new Error('x'); } }), sortie);
  // Réponses écrites, dépôt présent : il faut répondre avec les boutons de la carte.
  const t: any = await completerSortieLectureReponses(sortie, { entree: avec, bloc: null, depotExiste: oui });
  na.equal(t.data.lecture_reponses.cas, 'texte');
  na.equal(t.data.service_moteur.etat, 'en_file', 'état du service moteur conservé');
  na.match(t.message, /^Plan confié au service moteur\. La planche avait été lue sur l’appareil/);
  na.match(t.message, /boutons de la carte du plan/);
  // Bloc reçu : le cas suit l'état de la relecture dite par le site.
  for (const lecture of ['relue', 'echec', 'absente'] as const) {
    const r: any = await completerSortieLectureReponses(sortie, { entree: avec, bloc: { chemin: CHEMIN, reponses: avec.reponses, lecture }, depotExiste: oui });
    na.equal(r.data.lecture_reponses.cas, lecture);
    na.equal(r.data.lecture_reponses.conseil, CONSEILS_LECTURE_REPONSES[lecture]);
  }
  const e: any = await completerSortieLectureReponses(sortie, { entree: avec, bloc: { chemin: CHEMIN, reponses: avec.reponses, lecture: 'echec' }, depotExiste: non });
  na.equal(e.data.lecture_reponses.cas, 'echec', 'relecture tentée puis ratée : dit même sans dépôt');
  for (const c of Object.values(CONSEILS_LECTURE_REPONSES)) na.doesNotMatch(c, /analyser_plan|import-plans|lecture-plan|Worker|JSON/i, 'aucun nom interne');
});

Deno.test('présence du dépôt : liste du dossier sous la RLS de l’utilisateur, nom exact', async () => {
  const appels: any[] = [];
  const client = { storage: { from: (b: string) => ({ list: async (d: string, o: any) => { appels.push([b, d, o.search]); return { data: [{ name: '20261203-101500-planche-a0.pdf.lecture-plan.json' }], error: null }; } }) } };
  na.equal(await depotLectureExisteSupabase(client as any, 'copilot-pieces-jointes')(CHEMIN), true);
  na.deepEqual(appels[0], ['copilot-pieces-jointes', `${UID}/${CONV}`, '20261203-101500-planche-a0.pdf.lecture-plan.json']);
  const vide = { storage: { from: () => ({ list: async () => ({ data: [{ name: '20261203-101500-planche-a0.pdf.lecture-plan.json.bis' }], error: null }) }) } };
  na.equal(await depotLectureExisteSupabase(vide as any, 'b')(CHEMIN), false);
  const erreur = { storage: { from: () => ({ list: async () => ({ data: null, error: { message: 'x' } }) }) } };
  na.equal(await depotLectureExisteSupabase(erreur as any, 'b')(CHEMIN), false);
});

Deno.test('câblage index.ts : bloc lu interrupteur allumé seulement, identité du JWT, aucun appel d’outil en plus', () => {
  na.match(index, /if \(lectureReponsesActive\(\(k\) => Deno\.env\.get\(k\)\)\) \(effectiveContext as unknown as Record<string,unknown>\)\.plan_reponses_carte = lireBlocPlanReponses\(payload\.message\);/);
  na.ok(index.indexOf('.plan_reponses_carte = ') > index.indexOf('contextSnapshot = await createContextSnapshot(effectiveContext)'), 'après l’instantané : jamais persisté');
  na.match(index, /const blocReponses = reponsesActives \? \(brut\.plan_reponses_carte \?\? null\) as BlocPlanReponses \| null : null;/);
  na.match(index, /if \(blocReponses\) input = entreeAvecReponsesDuBloc\(input, blocReponses, auth\.userId\);\s*const sortiePlan = await executerAnalyserPlanDistant\(input, \{/);
  na.match(index, /entree: input, bloc: blocReponses,/);
  na.match(index, /if \(!reponsesActives\) return sortiePlan as unknown as ToolResult;/);
  na.match(index, /depotLectureExisteSupabase\(getUserClient\(auth\.authHeader\) as never, BUCKET_PIECES_JOINTES\)/);
  // Le bloc est posé APRÈS l'instantané, à côté des autres blocs de cartes (jamais persisté).
  na.ok(index.indexOf('.plan_reponses_carte = ') > index.indexOf('.scenario_carte = lireBlocScenario(payload.message)'));
  // Décision n° 11 (14/12) : + route interne mission de fond (D-PA-4) + bilan avec mixité (MIXITE-LLS-1, boucle du chat).
  na.equal((index.match(/(?<!function )\bexecuteTool\(/g) ?? []).length, 5);
});
