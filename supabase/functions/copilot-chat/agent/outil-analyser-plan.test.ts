// supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts
// Intégration MPP 2 — outil analyser_plan (import de plans du Studio) dans copilot-chat : définition = celle du paquet du
// Studio, famille BIM-17 (même interrupteur), registre (validation bloquante), appel d'import-plans-v1 sous le JWT de
// l'UTILISATEUR (jamais la clé de service), carte retirée de ce que lit le modèle, plans exclus des documents du tour.
// Données SYNTHÉTIQUES.
// Deno : deno test --no-lock --no-check -A <ce fichier>
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONSIGNE_ANALYSER_PLAN, executerAnalyserPlanDistant, notePlansJoints, OUTIL_ANALYSER_PLAN, OUTIL_ANALYSER_PLAN_DEF, sortiePourModele,
} from './outil-analyser-plan.ts';
import { consigneAgent, NOMS_OUTILS_BIM17, OUTILS_BIM17 } from './agent-bim17.ts';
import { META_COPILOT } from '../../_shared/registre/meta-copilot.ts';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { estPlanCao, planifierLecture, validerCheminPieceJointe, validerReference } from '../../_shared/documents/piecesJointes.ts';

const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
const UID = '0b0b0b0b-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const CHEMIN = `${UID}/${CONV}/20261201-101500-plan-rdc.dxf`;

Deno.test('analyser_plan — définition identique à celle du paquet du Studio (nom, description, schéma)', () => {
  const s = (paquet as any).OUTIL_ANALYSER_PLAN;
  na.equal(OUTIL_ANALYSER_PLAN_DEF.name, s.name);
  na.equal(OUTIL_ANALYSER_PLAN_DEF.description, s.description);
  na.deepEqual(JSON.parse(JSON.stringify(OUTIL_ANALYSER_PLAN_DEF.input_schema)), JSON.parse(JSON.stringify(s.input_schema)));
});

Deno.test('analyser_plan — famille BIM-17 (interrupteur COPILOT_MIMMO_BIM17) et consigne de prompt', () => {
  na.ok(NOMS_OUTILS_BIM17.has(OUTIL_ANALYSER_PLAN));
  na.ok(OUTILS_BIM17.some((o) => o.name === OUTIL_ANALYSER_PLAN));
  // Le filtre de l'interrupteur s'applique à tout NOMS_OUTILS_BIM17 : sans « actif », l'outil n'est jamais proposé.
  na.match(index, /\.filter\(\(tool\) => mimmoBim17Actif\(\) \|\| !NOMS_OUTILS_BIM17\.has\(tool\.name\)\)/);
  na.ok(consigneAgent({ maxTours: 10, maxJetons: 60, maxCommandes: 8 }).includes(CONSIGNE_ANALYSER_PLAN));
  na.match(CONSIGNE_ANALYSER_PLAN, /ne complète jamais une dimension manquante/);
});

Deno.test('analyser_plan — registre : métadonnées du Studio, validation d’entrée bloquante, non idempotent', () => {
  const m = (META_COPILOT as any)[OUTIL_ANALYSER_PLAN];
  const s = (paquet as any).META_ANALYSER_PLAN;
  na.ok(m, 'entrée du registre attendue');
  na.deepEqual(m.alias, [...s.alias]);
  na.equal(m.effet, s.effet);
  na.equal(m.risque, s.risque);
  na.equal(m.confirmation, s.confirmation);
  na.equal(m.validationEntree, 'bloquante');
  na.equal(m.idempotence, 'non-idempotent');
  na.equal(m.journalisation, 'sans-entrees-sensibles');
  na.equal(m.famille, 'bim17');
});

Deno.test('analyser_plan — appel d’import-plans-v1 avec le JWT de l’utilisateur et la clé PUBLIQUE, jamais la clé de service', async () => {
  const appels: any[] = [];
  const faux = (async (url: string, init: RequestInit) => {
    appels.push({ url, init });
    return new Response(JSON.stringify({ ok: true, resultat: { status: 'partial', source: 'import-plans', message: 'Plan lu.', data: { plan: { statut: 'partiel' }, enregistre: false } }, mimmoza_plan: { statut: 'partiel' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const r: any = await executerAnalyserPlanDistant({ pieces_jointes: [CHEMIN] }, { url: 'https://exemple.supabase.co/', apikey: 'cle-publique', authHeader: 'Bearer a.b.c', conversationId: CONV, fetch: faux });
  na.equal(appels.length, 1);
  na.equal(appels[0].url, 'https://exemple.supabase.co/functions/v1/import-plans-v1');
  const h = appels[0].init.headers as Record<string, string>;
  na.equal(h.Authorization, 'Bearer a.b.c');
  na.equal(h.apikey, 'cle-publique');
  na.deepEqual(JSON.parse(String(appels[0].init.body)), { pieces_jointes: [CHEMIN], conversation_id: CONV });
  na.equal(r.status, 'partial');
  na.deepEqual(r.mimmoza_plan, { statut: 'partiel' });
  // Sans session : aucun appel.
  const sans: any = await executerAnalyserPlanDistant({ pieces_jointes: [CHEMIN] }, { url: 'https://x.co', apikey: 'k', authHeader: '', conversationId: null, fetch: faux });
  na.equal(sans.status, 'error');
  na.equal(appels.length, 1);
  // Refus du service : message lisible.
  const refus = (async () => new Response(JSON.stringify({ ok: false, code: 'trop_de_pages', message: 'Au plus 4 pages' }), { status: 422 })) as unknown as typeof fetch;
  const e: any = await executerAnalyserPlanDistant({ pieces_jointes: [CHEMIN] }, { url: 'https://x.co', apikey: 'k', authHeader: 'Bearer a.b.c', conversationId: null, fetch: refus });
  na.equal(e.status, 'error');
  na.match(e.message, /Au plus 4 pages/);
  // Le module n'utilise pas la clé de service.
  na.doesNotMatch(readFileSync(new URL('./outil-analyser-plan.ts', import.meta.url), 'utf8'), /SERVICE_ROLE|service_role_key|getSupabaseServiceRoleKey/i);
});

Deno.test('analyser_plan — le modèle ne lit ni la carte (SVG) ni la maquette complète', () => {
  const sortie = { status: 'ok', source: 'import-plans', message: 'm', data: { plan: { statut: 'exploitable' }, modele: { niveaux: [{}, {}], volumes: ['gros'] } }, mimmoza_plan: { niveaux: [{ svg: '<svg>…</svg>' }] } };
  const m: any = sortiePourModele(sortie);
  na.equal(m.mimmoza_plan, undefined);
  na.doesNotMatch(JSON.stringify(m), /<svg/);
  na.deepEqual(m.data.modele.niveaux, 2);
  na.match(m.carte, /ne la recopie pas/);
  na.deepEqual(sortie.mimmoza_plan.niveaux.length, 1, 'la sortie d’origine (persistée, interface) est intacte');
  // Câblage : boucle d'outils ET rappel des résultats précédents.
  na.match(index, /if \(tu\.name === OUTIL_ANALYSER_PLAN\) contenuResultat = tronquerSortieOutil\(sortiePourModele\(output\), TOOL_OUTPUT_MAX_CHARS\);/);
  // BANQUE-CHAT-PREP-1 : les autres sorties rappelées passent par sansAffichage (partie `affichage` = écran seulement).
  na.match(index, /nom === OUTIL_ANALYSER_PLAN \? sortiePourModele\(row\.tool_output\) : sansAffichage\(row\.tool_output\)/);
  na.match(index, /case OUTIL_ANALYSER_PLAN: \{[\s\S]{0,900}?executerAnalyserPlanDistant\(input, \{[\s\S]{0,200}?authHeader: auth\.authHeader/);
});

Deno.test('Plans joints — jamais lus comme documents, chemins donnés au modèle seulement si l’outil est disponible', () => {
  const refs = [{ storagePath: CHEMIN, mediaType: 'image/vnd.dxf', name: 'plan-rdc.dxf' }, { storagePath: `${UID}/${CONV}/20261201-101500-reglement.pdf`, mediaType: 'application/pdf', name: 'reglement.pdf' }];
  const actif = notePlansJoints(refs, true);
  na.match(actif, /analyser_plan/);
  na.ok(actif.includes(CHEMIN));
  na.match(actif, /reglement\.pdf \(PDF\)/);
  const eteint = notePlansJoints(refs, false);
  na.ok(!eteint.includes(CHEMIN), 'sans l’outil, aucun chemin');
  na.match(eteint, /pas activée/);
  na.doesNotMatch(eteint, /reglement/, 'un PDF n’est signalé qu’avec l’outil');
  na.equal(notePlansJoints([refs[1]!], false), '');
  // Serveur : type accepté, taille plafonnée, jamais lu comme document, exclu des documents du tour.
  na.ok(estPlanCao('image/vnd.dxf') && estPlanCao('image/vnd.dwg') && !estPlanCao('application/pdf'));
  na.equal(validerReference({ storagePath: CHEMIN, mediaType: 'image/vnd.dxf', size: 1000 }, UID).ok, true);
  na.equal(validerReference({ storagePath: CHEMIN, mediaType: 'image/vnd.dwg', size: 1000 }, UID).ok, false, 'extension incohérente');
  na.equal(validerReference({ storagePath: CHEMIN, mediaType: 'image/vnd.dxf', size: 21 * 1048576 }, UID).ok, false);
  na.equal(planifierLecture({ mediaType: 'image/vnd.dxf', taille: 10, nom: 'p.dxf', pages: null, zone: null, message: '', budgetTokens: 1000 }).mode, 'refus');
  na.match(index, /refs: \(payload\.attachments \?\? \[\]\)\.filter\(estReferenceStockage\)\.filter\(\(a\) => !estPlanCao\(/);
  na.match(index, /const note = notePlansJoints\([\s\S]{0,200}?mimmoBim17Actif\(\) && agentDisponible\(payload\.context\.vertical\)\);/);
  // Chemin d'un outil : dossier de l'utilisateur seulement.
  na.equal(validerCheminPieceJointe(CHEMIN, UID).ok, true);
  na.equal(validerCheminPieceJointe(CHEMIN, '0b0b0b0b-0000-4000-8000-000000000009').ok, false);
  na.equal(validerCheminPieceJointe(`${UID}/../x`, UID).ok, false);
});
