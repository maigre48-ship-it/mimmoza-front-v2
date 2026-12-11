// supabase/functions/import-plans-v1/tests/integration7-corrections-navigateur.test.ts
// INTEGRATION-7 — rencontre de RELECTURE-PLANS-2 (corrections validées) et de CALCULS-NAVIGATEUR-1 (plan lu dans le
// navigateur) dans import-plans-v1/handler.ts. Règle de la fusion : avec des corrections, la lecture navigateur est
// IGNORÉE (seul executerAnalyserPlan du paquet sait appliquer les corrections) ; une planche lourde garde le refus 422.
// LECTURE-PLANS-22B : sauf si elle a déjà été lue dans le navigateur — les corrections sont alors appliquées à ce plan.
// Plans SYNTHÉTIQUES (aidePlanArchicad.ts) ; paquet importPlans réel ; faux client en mémoire ; aucun réseau.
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
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';
import { ecrirePdf, planNiveauArchicad } from './aidePlanArchicad.ts';

const g = globalThis as any;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
if (typeof g.Path2D === 'undefined') g.Path2D = class {};
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const PDF = `${UID}/${CONV}/20261203-101500-planche-r2.pdf`;

async function projet(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF intégration 7' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-03T10:00:00Z') });
  return ((await r.json()) as any).projet.id;
}
class FileFactice implements PortMoteur {
  appels = 0;
  async demander(a: Parameters<PortMoteur['demander']>[0]) {
    this.appels += 1;
    return { deja: false, job: { id: 'dddddddd-0000-4000-8000-000000000001', operation: a.operation, statut: 'en_attente', progression: 0, etape: null, erreur: null, resultat: null, params: a.params, projet_id: a.projetId, conversation_id: null, cree_le: '2026-12-03T10:00:00Z' } as unknown as TravailMoteurLu };
  }
  async travauxRecents() { return []; }
  async travauxConversation() { return []; }
}
function deps(base: BaseFactice, projetId: string, o: { pdf: Uint8Array; lecture?: string; moteur?: FileFactice }) {
  const telecharges: string[] = [];
  const d: any = {
    userId: UID, db: fauxClient(base, UID),
    telecharger: async (c: string) => { telecharges.push(c); return c === PDF ? o.pdf : null; },
    compterPagesPdf: async (oct: Uint8Array) => (await pdfjs.getDocument({ data: oct.slice(), isEvalSupported: false }).promise).numPages,
    pdfjs, module: paquet as unknown as ModuleImportPlans,
    projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
    accepterV2: true, maintenant: () => new Date('2026-12-03T10:15:00Z'),
    taille: async (c: string) => (c === PDF ? o.pdf.length : null),
    lireLectureNavigateur: async (c: string) => (c === PDF && o.lecture ? new TextEncoder().encode(o.lecture) : null),
    ...(o.moteur ? { moteur: o.moteur } : {}),
  };
  return { d, telecharges };
}
const requete = (corps: unknown, valide: boolean) => new Request('https://local/import-plans-v1', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(valide ? { [ENTETE_RELECTURE]: 'validee' } : {}) }, body: JSON.stringify(corps),
});
async function lectureNavigateur(octets: Uint8Array): Promise<string> {
  const r = await lirePlanCoeur({ chemin: PDF, octets, appareil: { memoireGo: 8, coeurs: 8, worker: true }, verifierCapacite: false },
    { paquet: paquet as unknown as PaquetLecture, pdfjs: pdfjs as PdfjsLecture });
  na.equal(r.ok, true);
  return JSON.stringify((r as any).lecture);
}

Deno.test('INTEGRATION-7 — corrections validées + lecture navigateur recevable : le serveur relit le PDF et applique les corrections', async () => {
  const PLANCHE = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11 }));
  const base = nouvelleBase(); const p = await projet(base);
  const lecture = await lectureNavigateur(PLANCHE);
  // 1. Sans corrections : la lecture navigateur est prise (comportement CALCULS-NAVIGATEUR-1).
  const a = deps(base, p, { pdf: PLANCHE, lecture });
  const j1: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV }, false), a.d)).json();
  na.deepEqual(a.telecharges, [], 'sans corrections : PDF non téléchargé');
  na.ok(j1.resultat.data.lecture_navigateur, 'sans corrections : lecture navigateur utilisée');
  const carte = validerCartePlan(j1.mimmoza_plan)!;
  const niveau = carte.niveaux[0]!;
  // 2. Avec une correction validée (pièce manquante) ET le même dépôt navigateur : voie du module (RELECTURE-PLANS-2).
  const correction = { niveauId: niveau.id, texteLu: 'Cellier 3,20 m²', justification: 'Petite pièce (essai).', pieceId: null, genre: 'piece_manquante', nom: 'Cellier', surfaceM2: 3.2 };
  const b = deps(base, p, { pdf: PLANCHE, lecture });
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [correction], relecture: { modele: 'essai' } }, true), b.d);
  const j2: any = await r2.json();
  na.equal(r2.status, 200, JSON.stringify(j2).slice(0, 300));
  na.deepEqual(b.telecharges, [PDF], 'avec corrections : le serveur relit le PDF');
  na.equal(j2.resultat.data.lecture_navigateur, undefined, 'avec corrections : lecture navigateur ignorée');
  na.ok(j2.resultat.data.corrections, 'avec corrections : le module a traité les corrections');
  na.ok(!j2.resultat.message.startsWith('Plan lu sur l’appareil'), 'aucune phrase « lu sur l’appareil »');
});

// LECTURE-PLANS-22B (Autorisation d'Albé du 09/12 12 h 12) : l'ancien « refus 422 inchangé » devient un SUCCÈS — la planche
// lourde déjà lue dans le navigateur reçoit les corrections (appliquerCorrections du paquet), sans le service moteur.
// Le niveau de la correction est celui de la lecture (l'ancien « n0 » n'existe pas dans ce plan : il aurait été refusé).
Deno.test('INTEGRATION-7 — planche LOURDE + corrections + lecture navigateur : corrections appliquées au plan lu dans le navigateur, moteur non sollicité', async () => {
  const lourde = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11, octetsImage: 11 * 1024 * 1024 }));
  const base = nouvelleBase(); const p = await projet(base);
  const f = new FileFactice();
  const lecture = await lectureNavigateur(lourde);
  const n = deps(base, p, { pdf: lourde, moteur: f, lecture });
  const correction = { niveauId: JSON.parse(lecture).plan.niveaux[0].id, texteLu: 'Cellier', justification: 'essai', pieceId: null, genre: 'piece_manquante', nom: 'Cellier' };
  const r = await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, corrections: [correction] }, true), n.d);
  const j: any = await r.json();
  na.equal(r.status, 200, JSON.stringify(j).slice(0, 300));
  na.equal(j.resultat.data.corrections.appliquees.length, 1, 'la correction est appliquée');
  na.equal(j.enregistrement.enregistre, true, 'nouvelle version enregistrée');
  na.equal(f.appels, 0, 'service moteur non sollicité');
});
