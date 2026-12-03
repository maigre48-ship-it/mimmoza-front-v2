// supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts
// CALCULS-NAVIGATEUR-1 — PREUVE D'ÉGALITÉ et SÉCURITÉ de la lecture de plan faite dans le navigateur.
//   Voie SERVEUR    : import-plans-v1 télécharge le PDF et le lit avec le paquet importPlans (executerAnalyserPlan).
//   Voie NAVIGATEUR : le cœur du Web Worker (src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts) lit le MÊME PDF
//                     avec le MÊME paquet et le MÊME pdf.js ; le résultat passe en JSON (comme le dépôt
//                     `<chemin>.lecture-plan.json`) ; import-plans-v1 le revalide et calcule lui-même la suite.
//   Les deux réponses (plan, carte et son SVG, maquette, version ProjectGraph v2 enregistrée) sont comparées À L'IDENTIQUE,
//   à deux différences près, documentées : la phrase d'origine en tête du message et `data.lecture_navigateur`.
// Plans SYNTHÉTIQUES (aidePlanArchicad.ts, copie du Studio) ; aucun réseau ; aucune donnée de tiers.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { type ModuleImportPlans, traiterImportPlans } from '../handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import type { PortMoteur, TravailMoteurLu } from '../../_shared/moteur/fileMoteur.ts';
import { appliquerAdresse, cheminLectureNavigateur, examinerLectureNavigateur, TAILLE_MAX_LECTURE_NAVIGATEUR } from '../../_shared/plansNavigateur/contrat.ts';
import { lirePlanCoeur, type PaquetLecture, type PdfjsLecture } from '../../../../src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts';
import { corpsResultatSeul } from '../../../../src/spaces/copilot/plans-navigateur/lecturePlanPiece.ts';
import { svgSur, validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';
import { ecrirePdf, planNiveauArchicad } from './aidePlanArchicad.ts';

// pdf.js 6.2 (version du site) crée un DOMMatrix au chargement (rendu canvas, inutilisé par la lecture vectorielle) :
// sous Linux sans le module natif de canvas, on en pose un neutre AVANT de le charger. Sous Windows, rien n'est posé.
const g = globalThis as any;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
if (typeof g.Path2D === 'undefined') g.Path2D = class {};
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const PDF = `${UID}/${CONV}/20261203-101500-planche-r2.pdf`;
const APPAREIL = { memoireGo: 8, coeurs: 8, worker: true };

const PLANCHE = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11 }));

async function projet(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF lecture navigateur' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-03T10:00:00Z') });
  return ((await r.json()) as any).projet.id;
}

class FileFactice implements PortMoteur {
  appels = 0;
  async demander(a: Parameters<PortMoteur['demander']>[0]) {
    this.appels += 1;
    const job = { id: 'dddddddd-0000-4000-8000-000000000001', operation: a.operation, statut: 'en_attente' as const, progression: 0, etape: null, erreur: null, resultat: null, params: a.params, projet_id: a.projetId, conversation_id: a.conversationId ?? null, cree_le: '2026-12-03T10:00:00Z' } as unknown as TravailMoteurLu;
    return { deja: false, job };
  }
  async travauxRecents() { return []; }
  async travauxConversation() { return []; }
}

function deps(base: BaseFactice, projetId: string, o: { pdf?: Uint8Array | null; lecture?: string | null; moteur?: FileFactice; taille?: number | null } = {}) {
  const telecharges: string[] = [];
  const d: any = {
    userId: UID, db: fauxClient(base, UID),
    telecharger: async (c: string) => { telecharges.push(c); return c === PDF && o.pdf ? o.pdf : null; },
    compterPagesPdf: async (oct: Uint8Array) => (await pdfjs.getDocument({ data: oct.slice(), isEvalSupported: false }).promise).numPages,
    pdfjs,
    module: paquet as unknown as ModuleImportPlans,
    projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
    accepterV2: true,
    maintenant: () => new Date('2026-12-03T10:15:00Z'),
    taille: async (c: string) => (c === PDF ? (o.taille !== undefined ? o.taille : o.pdf?.length ?? null) : null),
    lireLectureNavigateur: async (c: string) => (c === PDF && o.lecture ? new TextEncoder().encode(o.lecture) : null),
    ...(o.moteur ? { moteur: o.moteur } : {}),
  };
  return { d, telecharges };
}
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

/** Identifiants aléatoires (uuid) remplacés par leur rang d'apparition : seules les valeurs générées au hasard diffèrent. */
function sansUuid(v: unknown): unknown {
  const vus = new Map<string, string>();
  return JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (u) => {
    if (!vus.has(u)) vus.set(u, `uuid-${vus.size}`);
    return vus.get(u)!;
  }));
}
const PREFIXE_NAVIGATEUR = 'Plan lu sur l’appareil de l’utilisateur (planche lue dans son navigateur, résultat revalidé par le serveur). ';

async function lectureNavigateur(octets: Uint8Array, reponses?: Record<string, unknown>): Promise<string> {
  const r = await lirePlanCoeur({ chemin: PDF, octets, appareil: APPAREIL, verifierCapacite: false, ...(reponses ? { reponses } : {}) },
    { paquet: paquet as unknown as PaquetLecture, pdfjs: pdfjs as PdfjsLecture });
  na.equal(r.ok, true);
  return JSON.stringify((r as any).lecture);
}

async function deuxVoies(corps: Record<string, unknown>, reponsesNavigateur?: Record<string, unknown>) {
  const b1 = nouvelleBase(); const p1 = await projet(b1);
  const s = deps(b1, p1, { pdf: PLANCHE });
  const j1: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, ...corps }), s.d)).json();
  const b2 = nouvelleBase(); const p2 = await projet(b2);
  const n = deps(b2, p2, { pdf: PLANCHE, lecture: await lectureNavigateur(PLANCHE, reponsesNavigateur) });
  const j2: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, ...corps }), n.d)).json();
  return { j1, j2, b1, b2, s, n };
}

Deno.test('lecture navigateur — résultat IDENTIQUE à la lecture serveur (plan, carte SVG, maquette, version v2 enregistrée)', async () => {
  const { j1, j2, b1, b2, s, n } = await deuxVoies({});
  na.equal(j1.ok, true, JSON.stringify(j1).slice(0, 300));
  na.deepEqual(s.telecharges, [PDF], 'voie serveur : le PDF est téléchargé');
  na.deepEqual(n.telecharges, [], 'voie navigateur : le PDF n’est PAS téléchargé par le serveur');
  na.ok(j1.resultat.data.plan?.niveaux?.length >= 1, 'un niveau lu');
  na.equal(j1.enregistrement.enregistre, true, 'version enregistrée (voie serveur)');
  na.ok(j2.resultat.message.startsWith(PREFIXE_NAVIGATEUR));
  na.ok(typeof j2.resultat.data.lecture_navigateur?.duree_ms === 'number');
  const j2n = structuredClone(j2);
  j2n.resultat.message = j2n.resultat.message.slice(PREFIXE_NAVIGATEUR.length);
  delete j2n.resultat.data.lecture_navigateur;
  na.deepEqual(sansUuid(j2n), sansUuid(j1), 'réponses identiques (hors phrase d’origine et data.lecture_navigateur)');
  na.deepEqual(j2.mimmoza_plan, j1.mimmoza_plan, 'carte et SVG identiques octet pour octet');
  const v1: any = b1.projet_versions.find((v: any) => v.n === 2), v2: any = b2.projet_versions.find((v: any) => v.n === 2);
  na.ok(v1?.graphe && v2?.graphe, 'version 2 (graphe) dans les deux projets');
  na.match(String(v1.graphe.schemaVersion), /^2\./);
  na.deepEqual(sansUuid(v2.graphe), sansUuid(v1.graphe), 'version ProjectGraph v2 identique');
});

Deno.test('lecture navigateur — adresse de l’appel appliquée par le serveur : identique à une lecture serveur avec adresse', async () => {
  const { j1, j2 } = await deuxVoies({ adresse: '12 rue FICTIVE, 75000 Paris' });
  na.equal(j1.ok, true);
  const j2n = structuredClone(j2);
  j2n.resultat.message = j2n.resultat.message.slice(PREFIXE_NAVIGATEUR.length);
  delete j2n.resultat.data.lecture_navigateur;
  na.deepEqual(sansUuid(j2n), sansUuid(j1));
  na.ok(!j1.mimmoza_plan.questions.some((q: any) => q.cle === 'adresse'), 'plus de question d’adresse');
});

Deno.test('lecture navigateur — réponses de l’utilisateur : identique si lue avec les mêmes réponses ; sinon voie habituelle', async () => {
  const rep = { hauteurSousPlafondM: 2.7, nombreNiveaux: 3 };
  const { j1, j2 } = await deuxVoies({ reponses: rep }, rep);
  const j2n = structuredClone(j2);
  j2n.resultat.message = j2n.resultat.message.slice(PREFIXE_NAVIGATEUR.length);
  delete j2n.resultat.data.lecture_navigateur;
  na.deepEqual(sansUuid(j2n), sansUuid(j1));
  // Lecture faite SANS réponses, appel AVEC réponses : refusée, le serveur relit le PDF lui-même.
  const b = nouvelleBase(); const p = await projet(b);
  const n = deps(b, p, { pdf: PLANCHE, lecture: await lectureNavigateur(PLANCHE) });
  const j: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV, reponses: rep }), n.d)).json();
  na.deepEqual(n.telecharges, [PDF], 'voie habituelle reprise');
  na.equal(j.resultat.data.lecture_navigateur, undefined);
});

Deno.test('lecture navigateur — planche LOURDE (> 10 Mo) : le service moteur n’est pas sollicité quand le plan est lu dans le navigateur', async () => {
  const lourde = ecrirePdf(planNiveauArchicad({ ailes: 1, graine: 11, octetsImage: 11 * 1024 * 1024 }));
  na.ok(lourde.length > 10 * 1024 * 1024);
  // Sans lecture navigateur : file du moteur (comportement d'avant, inchangé).
  const b0 = nouvelleBase(); const p0 = await projet(b0);
  const f0 = new FileFactice();
  const s = deps(b0, p0, { pdf: lourde, moteur: f0 });
  const j0: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV }), s.d)).json();
  na.equal(f0.appels, 1, 'sans lecture navigateur : travail mis en file');
  na.ok(j0.service_moteur);
  // Avec lecture navigateur : ni téléchargement, ni moteur ; plan rendu.
  const b = nouvelleBase(); const p = await projet(b);
  const f = new FileFactice();
  const n = deps(b, p, { pdf: lourde, moteur: f, lecture: await lectureNavigateur(lourde) });
  const j: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV }), n.d)).json();
  na.equal(f.appels, 0, 'service moteur non sollicité');
  na.deepEqual(n.telecharges, []);
  na.ok(j.mimmoza_plan && validerCartePlan(j.mimmoza_plan), 'carte valide');
  na.equal(j.enregistrement.enregistre, true);
});

Deno.test('lecture navigateur — voie « résultat seul » : le PDF n’est jamais téléversé, le serveur fait tout le reste', async () => {
  const b = nouvelleBase(); const p = await projet(b);
  const n = deps(b, p, { pdf: null, taille: null });
  const lecture = JSON.parse(await lectureNavigateur(PLANCHE));
  const j: any = await (await traiterImportPlans(requete(corpsResultatSeul(lecture, { conversationId: CONV })), n.d)).json();
  na.equal(j.ok, true, JSON.stringify(j).slice(0, 300));
  na.deepEqual(n.telecharges, []);
  na.equal(j.enregistrement.enregistre, true);
});

Deno.test('lecture navigateur — SÉCURITÉ : un résultat douteux n’est jamais cru (voie habituelle reprise)', async () => {
  const bonne = JSON.parse(await lectureNavigateur(PLANCHE));
  const essai = async (lecture: unknown, attendu: RegExp) => {
    const x = examinerLectureNavigateur(lecture, { chemin: PDF, reponses: {}, tailleFichier: PLANCHE.length });
    na.equal(x.ok, false); na.match((x as any).raison, attendu);
    const b = nouvelleBase(); const p = await projet(b);
    const n = deps(b, p, { pdf: PLANCHE, lecture: JSON.stringify(lecture) });
    const j: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV }), n.d)).json();
    na.deepEqual(n.telecharges, [PDF], 'voie habituelle : le serveur relit le PDF');
    na.equal(j.resultat.data.lecture_navigateur, undefined);
  };
  const modif = (f: (l: any) => void) => { const l = structuredClone(bonne); f(l); return l; };
  na.equal(examinerLectureNavigateur(bonne, { chemin: PDF, reponses: {}, tailleFichier: PLANCHE.length }).ok, true, 'la vraie lecture est recevable');
  await essai(modif((l) => { l.chemin = `${UID}/${CONV}/20261203-101500-autre.pdf`; }), /autre fichier/);
  await essai(modif((l) => { l.plan.fichier.nom = 'autre.pdf'; }), /nom de fichier/);
  await essai(modif((l) => { l.plan.fichier.octets += 1; }), /taille différente/);
  await essai(modif((l) => { l.options.reponses = { nombreNiveaux: 9 }; }), /autres réponses/);
  await essai(modif((l) => { l.plan.niveaux[0].murs[0].nature.valeur = '"><script>alert(1)</script>'; }), /murs inattendus/);
  await essai(modif((l) => { l.plan.niveaux[0].murs[0].a.x = '12'; }), /murs inattendus/);
  await essai(modif((l) => { l.plan.version = 'mimmoza.plan-reconnu/9'; }), /version/);
  await essai(modif((l) => { l.plan.diagnostic.lignes.push('x'.repeat(30_000)); }), /texte trop long/);
  await essai(JSON.parse(JSON.stringify(bonne).replace('"statut"', '"__proto__":{"admin":true},"statut"')), /clé interdite/);
  na.equal(examinerLectureNavigateur(bonne, { chemin: PDF, reponses: {}, octetsJson: TAILLE_MAX_LECTURE_NAVIGATEUR + 1 }).ok, false, 'taille plafonnée');
  // Un nom de pièce piégé est ACCEPTÉ comme texte, mais échappé dans le SVG recalculé par le serveur.
  const piegee = modif((l) => { const pc = l.plan.niveaux[0].pieces.find((x: any) => x.contour); pc.nom.valeur = '<script>alert(1)</script>'; });
  const b = nouvelleBase(); const p = await projet(b);
  const n = deps(b, p, { pdf: PLANCHE, lecture: JSON.stringify(piegee) });
  const j: any = await (await traiterImportPlans(requete({ pieces_jointes: [PDF], conversation_id: CONV }), n.d)).json();
  na.deepEqual(n.telecharges, []);
  const svg = j.mimmoza_plan.niveaux[0].svg as string;
  na.ok(!svg.includes('<script'), 'SVG échappé'); na.ok(svgSur(svg));
  // Autre utilisateur : le chemin d'un autre dossier est refusé avant toute lecture (règle du chat).
  const r = await traiterImportPlans(requete({ pieces_jointes: [`0a0a0a0a-0000-4000-8000-000000000099/${CONV}/20261203-101500-planche-r2.pdf`], lecture_navigateur: bonne }), deps(b, p).d);
  na.equal(r.status, 400);
});

Deno.test('lecture navigateur — appliquerAdresse ne touche pas un plan sans adresse demandée', () => {
  const plan = { resume: 'x ; 3 question(s).', questions: [{ id: 'q-adresse' }], adresse: null };
  na.equal(appliquerAdresse(plan, null), plan);
  na.equal(cheminLectureNavigateur(PDF), `${PDF}.lecture-plan.json`);
});
