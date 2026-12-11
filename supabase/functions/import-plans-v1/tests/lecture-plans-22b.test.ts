// supabase/functions/import-plans-v1/tests/lecture-plans-22b.test.ts
// LECTURE-PLANS-22B — cohérence du correctif du 422 (LECTURE-PLANS-16 § 4, décision d'Albé du 09/12) avec LECTURE-PLANS-22
// (service moteur non en service → refus `planche_lourde` explicite) :
//   · planche LOURDE + corrections + plan déjà lu dans le navigateur → 200, version corrigée enregistrée, aucune file ;
//   · planche LOURDE + corrections SANS lecture navigateur → refus 422 `planche_lourde` avec le message de LECTURE-PLANS-22 ;
//   · service moteur en service, SANS lecture navigateur → refus 422 `corrections_planche_lourde` (inchangé) ;
//   · corrections inapplicables au plan lu dans le navigateur → rien n'est enregistré, la raison est dite.
// Plans SYNTHÉTIQUES (aidePlanArchicad.ts) ; paquet importPlans réel ; faux client en mémoire ; aucun réseau, aucune dépense.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { ENTETE_RELECTURE, type ModuleImportPlans, traiterImportPlans } from '../handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import type { PortMoteur, TravailMoteurLu } from '../../_shared/moteur/fileMoteur.ts';
import { lirePlanCoeur, type PaquetLecture, type PdfjsLecture } from '../../../../src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts';
import { ecrirePdf, planNiveauArchicad } from './aidePlanArchicad.ts';

const g = globalThis as any;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
if (typeof g.Path2D === 'undefined') g.Path2D = class {};
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const PDF = `${UID}/${CONV}/20261209-121500-planche-lourde-22b.pdf`;

async function projet(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF LP-22B' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-09T12:00:00Z') });
  return ((await r.json()) as any).projet.id;
}
class FileFactice implements PortMoteur {
  appels = 0;
  async demander(a: Parameters<PortMoteur['demander']>[0]) {
    this.appels += 1;
    return { deja: false, job: { id: 'dddddddd-0000-4000-8000-000000000001', operation: a.operation, statut: 'en_attente', progression: 0, etape: null, erreur: null, resultat: null, params: a.params, projet_id: a.projetId, conversation_id: null, cree_le: '2026-12-09T12:00:00Z' } as unknown as TravailMoteurLu };
  }
  async travauxRecents() { return []; }
  async travauxConversation() { return []; }
}
function deps(base: BaseFactice, projetId: string, o: { pdf: Uint8Array; lecture?: string; moteur: FileFactice; moteurEnService: boolean }) {
  return {
    userId: UID, db: fauxClient(base, UID),
    telecharger: async (c: string) => (c === PDF ? o.pdf : null),
    compterPagesPdf: async (oct: Uint8Array) => (await pdfjs.getDocument({ data: oct.slice(), isEvalSupported: false }).promise).numPages,
    pdfjs, module: paquet as unknown as ModuleImportPlans,
    projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
    accepterV2: true, maintenant: () => new Date('2026-12-09T12:15:00Z'),
    taille: async (c: string) => (c === PDF ? o.pdf.length : null),
    lireLectureNavigateur: async (c: string) => (c === PDF && o.lecture ? new TextEncoder().encode(o.lecture) : null),
    moteur: o.moteur, moteurEnService: o.moteurEnService,
  } as any;
}
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_RELECTURE]: 'validee' }, body: JSON.stringify(corps) });
async function lectureNavigateur(octets: Uint8Array): Promise<any> {
  const r = await lirePlanCoeur({ chemin: PDF, octets, appareil: { memoireGo: 8, coeurs: 8, worker: true }, verifierCapacite: false },
    { paquet: paquet as unknown as PaquetLecture, pdfjs: pdfjs as PdfjsLecture });
  na.equal(r.ok, true);
  return (r as any).lecture;
}
const LOURDE = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11, octetsImage: 11 * 1024 * 1024 }));
const LECTURE = await lectureNavigateur(LOURDE);
const correction = (niveauId: string) => ({ niveauId, texteLu: 'Cellier', justification: 'Petite pièce (essai).', pieceId: null, genre: 'piece_manquante', nom: 'Cellier' });

Deno.test('LP-22B — service moteur NON en service : planche lourde lue dans le navigateur + correction → 200, version corrigée, aucune file', async () => {
  const base = nouvelleBase(); const p = await projet(base); const f = new FileFactice();
  const r = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [correction(LECTURE.plan.niveaux[0].id)] }),
    deps(base, p, { pdf: LOURDE, lecture: JSON.stringify(LECTURE), moteur: f, moteurEnService: false }));
  const j: any = await r.json();
  na.equal(r.status, 200, JSON.stringify(j).slice(0, 300));
  na.equal(j.resultat.data.corrections.appliquees.length, 1);
  na.ok(j.resultat.data.lecture_navigateur, 'la lecture navigateur reprise est dite');
  na.equal(j.enregistrement.enregistre, true, JSON.stringify(j.enregistrement).slice(0, 300));
  na.equal(j.enregistrement.version.n, 2);
  na.equal(f.appels, 0, 'service moteur non sollicité');
});

Deno.test('LP-22B — service moteur NON en service : planche lourde + correction SANS lecture navigateur → 422 `planche_lourde` (message de LP-22)', async () => {
  const base = nouvelleBase(); const p = await projet(base); const f = new FileFactice();
  const r = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [correction('n0')] }),
    deps(base, p, { pdf: LOURDE, moteur: f, moteurEnService: false }));
  const j: any = await r.json();
  na.equal(r.status, 422);
  na.equal(j.code, 'planche_lourde');
  na.match(j.message, /n’est pas en service : rien n’est lu ni mis en attente/);
  na.match(j.message, /Chrome ou Edge/);
  na.equal(f.appels, 0);
});

Deno.test('LP-22B — service moteur en service : planche lourde + correction SANS lecture navigateur → 422 `corrections_planche_lourde` (inchangé)', async () => {
  const base = nouvelleBase(); const p = await projet(base); const f = new FileFactice();
  const r = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [correction('n0')] }),
    deps(base, p, { pdf: LOURDE, moteur: f, moteurEnService: true }));
  const j: any = await r.json();
  na.equal(r.status, 422);
  na.equal(j.code, 'corrections_planche_lourde');
  na.equal(f.appels, 0);
});

Deno.test('LP-22B — planche lourde lue dans le navigateur + correction inapplicable → rien n’est enregistré, la raison est dite', async () => {
  const base = nouvelleBase(); const p = await projet(base); const f = new FileFactice();
  const r = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [correction('niveau-inexistant')] }),
    deps(base, p, { pdf: LOURDE, lecture: JSON.stringify(LECTURE), moteur: f, moteurEnService: true }));
  const j: any = await r.json();
  na.equal(r.status, 200);
  na.equal(j.resultat.status, 'partial');
  na.match(j.resultat.message, /Aucune correction n’a pu être appliquée : niveau « niveau-inexistant »/);
  na.equal(j.enregistrement.enregistre, false);
  na.equal(f.appels, 0);
});
