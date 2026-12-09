// supabase/functions/relire-plan-v1/tests/corrections-planche-lourde.test.ts
// LECTURE-PLANS-16 — REPRODUCTION et CAUSE du refus 422 « corrections_planche_lourde » (écart n° 5 de l'AUDIT-LECTURE-2).
// Constat : la cause n'est NI la taille du corps NI le nombre de corrections. 200 corrections (le maximum) sur une
// planche légère passent ; UNE correction sur une planche lourde (PDF > 10 Mo) est refusée. Raison, dans
// import-plans-v1/handler.ts : avec des corrections, la lecture faite dans le navigateur est IGNORÉE (« seule la voie du
// module sait appliquer les corrections ») ; la planche lourde part donc vers le service moteur, qui ne sait pas les
// appliquer → 422. Or le plan lu dans le navigateur est disponible ET le paquet exporte `appliquerCorrections` : la
// correction s'applique à ce plan (prouvé ci-dessous). Le correctif (import-plans-v1, hors du périmètre de LECTURE-PLANS-16,
// et contraire à l'assertion « refus 422 inchangé » d'INTEGRATION-7) est décrit au journal, pour décision d'Albé.
// LECTURE-PLANS-22B (Autorisation d'Albé du 09/12 12 h 12) : le correctif est appliqué ; le second test vérifie désormais
// le SUCCÈS (200, version corrigée enregistrée, service moteur non sollicité).
// Plans SYNTHÉTIQUES (aidePlanArchicad.ts) ; paquet importPlans réel ; faux client en mémoire ; aucun réseau, aucune dépense.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { ENTETE_RELECTURE, MAX_CORRECTIONS, type ModuleImportPlans, traiterImportPlans } from '../../import-plans-v1/handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import type { PortMoteur, TravailMoteurLu } from '../../_shared/moteur/fileMoteur.ts';
import { lirePlanCoeur, type PaquetLecture, type PdfjsLecture } from '../../../../src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts';
import { ecrirePdf, planNiveauArchicad } from '../../import-plans-v1/tests/aidePlanArchicad.ts';

const g = globalThis as any;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
if (typeof g.Path2D === 'undefined') g.Path2D = class {};
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const PDF = `${UID}/${CONV}/20261209-101500-planche-lourde.pdf`;

async function projet(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF LP-16' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-09T10:00:00Z') });
  return ((await r.json()) as any).projet.id;
}
class FileFactice implements PortMoteur {
  appels = 0;
  async demander(a: Parameters<PortMoteur['demander']>[0]) {
    this.appels += 1;
    return { deja: false, job: { id: 'dddddddd-0000-4000-8000-000000000001', operation: a.operation, statut: 'en_attente', progression: 0, etape: null, erreur: null, resultat: null, params: a.params, projet_id: a.projetId, conversation_id: null, cree_le: '2026-12-09T10:00:00Z' } as unknown as TravailMoteurLu };
  }
  async travauxRecents() { return []; }
  async travauxConversation() { return []; }
}
const deps = (base: BaseFactice, projetId: string, pdf: Uint8Array, lecture: string, moteur: FileFactice) => ({
  userId: UID, db: fauxClient(base, UID),
  telecharger: async (c: string) => (c === PDF ? pdf : null),
  compterPagesPdf: async (oct: Uint8Array) => (await pdfjs.getDocument({ data: oct.slice(), isEvalSupported: false }).promise).numPages,
  pdfjs, module: paquet as unknown as ModuleImportPlans,
  projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
  accepterV2: true, maintenant: () => new Date('2026-12-09T10:15:00Z'),
  taille: async (c: string) => (c === PDF ? pdf.length : null),
  lireLectureNavigateur: async (c: string) => (c === PDF ? new TextEncoder().encode(lecture) : null),
  moteur,
} as any);
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_RELECTURE]: 'validee' }, body: JSON.stringify(corps) });
async function lectureNavigateur(octets: Uint8Array): Promise<any> {
  const r = await lirePlanCoeur({ chemin: PDF, octets, appareil: { memoireGo: 8, coeurs: 8, worker: true }, verifierCapacite: false },
    { paquet: paquet as unknown as PaquetLecture, pdfjs: pdfjs as PdfjsLecture });
  na.equal(r.ok, true);
  return (r as any).lecture;
}
const correction = (k: number) => ({ niveauId: 'n0', texteLu: `Cellier ${k}`, justification: 'Petite pièce (essai).', pieceId: null, genre: 'piece_manquante', nom: `Cellier ${k}` });

Deno.test('422 : ni la taille du corps ni le nombre de corrections — 200 corrections sur une planche LÉGÈRE passent', async () => {
  const legere = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11 }));
  const base = nouvelleBase(); const p = await projet(base); const f = new FileFactice();
  const corps = { pieces_jointes: [PDF], conversation_id: CONV, corrections: Array.from({ length: MAX_CORRECTIONS }, (_, k) => correction(k)) };
  na.ok(JSON.stringify(corps).length > 25_000, 'corps de plus de 25 Ko');
  const r = await traiterImportPlans(requete(corps), deps(base, p, legere, JSON.stringify(await lectureNavigateur(legere)), f));
  na.notEqual(r.status, 422, JSON.stringify(await r.clone().json()).slice(0, 300));
  na.equal(f.appels, 0);
});

Deno.test('LP-22B : UNE correction sur une planche LOURDE déjà lue dans le navigateur est appliquée à ce plan (plus de 422)', async () => {
  const lourde = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11, octetsImage: 11 * 1024 * 1024 }));
  const base = nouvelleBase(); const p = await projet(base); const f = new FileFactice();
  const lecture = await lectureNavigateur(lourde);
  // Sans correction : la lecture du navigateur est prise (200), le service moteur n'est pas sollicité.
  const r0 = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV }), deps(base, p, lourde, JSON.stringify(lecture), f));
  na.equal(r0.status, 200);
  // Avec UNE correction : LECTURE-PLANS-22B (Autorisation d'Albé du 09/12 12 h 12) — plus de 422 : la correction est
  // appliquée au plan lu dans le navigateur, une nouvelle version corrigée est enregistrée, le service moteur n'est pas sollicité.
  const r1 = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [{ ...correction(1), niveauId: lecture.plan.niveaux[0].id }] }), deps(base, p, lourde, JSON.stringify(lecture), f));
  const j1: any = await r1.json();
  na.equal(r1.status, 200, JSON.stringify(j1).slice(0, 300));
  na.equal(j1.enregistrement.enregistre, true, JSON.stringify(j1.enregistrement).slice(0, 300));
  na.equal(j1.enregistrement.version.n, 3); // n° 1 : création du projet ; n° 2 : import sans correction (r0) ; n° 3 : version corrigée
  na.equal(j1.resultat.data.corrections.appliquees.length, 1);
  na.equal(f.appels, 0, 'service moteur non sollicité');
  // La même correction s'applique au plan lu dans le navigateur, par le module du paquet (voie du correctif proposé).
  const c = (paquet as any).appliquerCorrections(lecture.plan, [{ ...correction(1), niveauId: lecture.plan.niveaux[0].id }], { modele: 'essai' });
  na.equal(c.appliquees.length, 1, JSON.stringify(c.refusees).slice(0, 300));
  na.ok(c.plan.niveaux[0].pieces.some((x: any) => x.nom.valeur === 'Cellier 1'));
});
