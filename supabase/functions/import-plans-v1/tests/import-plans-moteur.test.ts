// supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts
// Intégration MPP 3 (LECTURE-PLANS-2 § 7) — planches LOURDES : import-plans-v1 met un travail « analyser-plan » dans la
// file du service moteur au lieu d'analyser dans l'edge, et dit l'état honnêtement (en file / en cours / terminé / échec).
// File FACTICE en mémoire (mêmes règles que moteur_job_demander : une clé = un travail vivant) ; DXF FICTIF ; aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { SEUIL_MOTEUR_PDF, type ModuleImportPlans, traiterImportPlans } from '../handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import { cleIdempotenceMoteur, OPERATION_ANALYSER_PLAN, type PortMoteur, type TravailMoteurLu } from '../../_shared/moteur/fileMoteur.ts';
import { executerAnalyserPlanDistant } from '../../copilot-chat/agent/outil-analyser-plan.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const LOURD = `${UID}/${CONV}/20261201-213000-planche-a0.pdf`;
const DXF = `${UID}/${CONV}/20261201-213001-plan-rdc.dxf`;

function dxfSynthetique(): Uint8Array {
  const L: string[] = [];
  const p = (...xs: (string | number)[]) => { L.push(...xs.map(String)); };
  p(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const n of ['A-MUR', 'A-CLOISON', 'A-TEXTE']) p(0, 'LAYER', 2, n, 70, 0, 62, 7, 6, 'CONTINUOUS');
  p(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const rect = (c: string, x0: number, y0: number, x1: number, y1: number) => { p(0, 'LWPOLYLINE', 8, c, 90, 4, 70, 1); for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) p(10, x!, 20, y!); };
  rect('A-MUR', 0, 0, 12, 0.2); rect('A-MUR', 0, 7.8, 12, 8); rect('A-MUR', 0, 0.2, 0.2, 7.8); rect('A-MUR', 11.8, 0.2, 12, 7.8);
  rect('A-CLOISON', 6.95, 0.2, 7.05, 7.8);
  const texte = (x: number, y: number, h: number, t: string) => p(0, 'TEXT', 8, 'A-TEXTE', 10, x, 20, y, 40, h, 1, t);
  texte(3, 4, 0.3, 'Séjour 51,60 m²'); texte(9, 4, 0.3, 'Chambre 35,90 m²'); texte(4, -1.5, 0.5, 'PLAN DU REZ-DE-CHAUSSEE');
  p(0, 'ENDSEC', 0, 'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}

/** File du moteur en mémoire (règles de moteur_job_demander : idempotence par clé, sauf échec / annulation). */
class FileFactice implements PortMoteur {
  jobs: (TravailMoteurLu & { cle: string; version_id: string })[] = [];
  appels = 0;
  panne: string | null = null;
  async demander(a: Parameters<PortMoteur['demander']>[0]) {
    this.appels += 1;
    if (this.panne) throw new Error(this.panne);
    const deja = this.jobs.find((j) => j.cle === a.cle && j.statut !== 'echec' && j.statut !== 'annule');
    if (deja) return { deja: true, job: deja };
    const job = { id: `dddddddd-0000-4000-8000-${String(this.jobs.length + 1).padStart(12, '0')}`, operation: a.operation, statut: 'en_attente' as const, progression: 0, etape: null, erreur: null, resultat: null, params: a.params, projet_id: a.projetId, conversation_id: a.conversationId ?? null, cle: a.cle, version_id: a.versionId, cree_le: new Date(1796000000000 + this.jobs.length).toISOString() };
    this.jobs.unshift(job);
    return { deja: false, job };
  }
  async travauxRecents(projetId: string, operation: string) { return this.jobs.filter((j) => j.projet_id === projetId && j.operation === operation); }
  async travauxConversation(c: string) { return this.jobs.filter((j) => j.conversation_id === c); }
}

async function projetAvecV1(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF planche' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-01T10:00:00Z') });
  return ((await r.json()) as any).projet.id;
}

function deps(base: BaseFactice, projetId: string | null, file: FileFactice | null, o: { tailles?: Record<string, number>; fichiers?: Map<string, Uint8Array>; module?: ModuleImportPlans; accepterV2?: boolean } = {}) {
  const telecharges: string[] = [];
  return {
    telecharges,
    d: {
      userId: UID, db: fauxClient(base, UID),
      telecharger: async (c: string) => { telecharges.push(c); return o.fichiers?.get(c) ?? null; },
      compterPagesPdf: async () => 1,
      module: o.module ?? (paquet as unknown as ModuleImportPlans),
      projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
      accepterV2: o.accepterV2 ?? false,
      maintenant: () => new Date('2026-12-01T21:30:00Z'),
      taille: async (c: string) => o.tailles?.[c] ?? null,
      ...(file ? { moteur: file } : {}),
    },
  };
}
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

Deno.test('moteur — PDF de plus de 10 Mo : travail « analyser-plan » EN FILE, rien téléchargé ni analysé ici, état dit honnêtement', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const file = new FileFactice();
  const { d, telecharges } = deps(base, projetId, file, { tailles: { [LOURD]: SEUIL_MOTEUR_PDF + 1 } });
  const r = await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV, adresse: '1 rue FICTIVE' }), d);
  const j: any = await r.json();
  na.equal(r.status, 200, JSON.stringify(j));
  na.deepEqual(telecharges, [], 'la planche lourde n’est pas téléchargée dans l’edge');
  na.equal(file.jobs.length, 1);
  const job = file.jobs[0]!;
  na.equal(job.operation, OPERATION_ANALYSER_PLAN);
  na.deepEqual(job.params, { pieces_jointes: [LOURD], adresse: '1 rue FICTIVE' });
  na.equal(job.conversation_id, CONV);
  const courante = (base.projects.find((p: any) => p.id === projetId) as any).version_courante_id;
  na.equal(job.version_id, courante);
  na.equal(job.cle, await cleIdempotenceMoteur(courante, OPERATION_ANALYSER_PLAN, { pieces_jointes: [LOURD], adresse: '1 rue FICTIVE' }), 'clé calculée comme le service moteur');
  na.equal(j.resultat.status, 'partial');
  na.match(j.resultat.message, /EN FILE/);
  na.match(j.resultat.message, /PC moteur/);
  na.match(j.resultat.message, /PDF de 10 Mo/);
  na.equal(j.service_moteur.etat, 'en_file');
  na.equal(j.mimmoza_plan, null);
  na.equal(base.projet_versions.length, 1, 'aucune version');

  // Redemander (mêmes fichiers) : MÊME travail, aucun nouveau ; puis en cours ; puis échec.
  const r2: any = await (await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV, adresse: '1 rue FICTIVE' }), d)).json();
  na.equal(file.jobs.length, 1);
  na.equal(file.appels, 1, 'travail retrouvé sans nouvel appel');
  na.match(r2.resultat.message, /toujours EN FILE/);
  Object.assign(job, { statut: 'en_cours', progression: 42, etape: 'analyse du plan (pdf.js, reconnaissance)' });
  const r3: any = await (await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV, adresse: '1 rue FICTIVE' }), d)).json();
  na.match(r3.resultat.message, /EN COURS/);
  na.match(r3.resultat.message, /42 %/);
  na.equal(r3.service_moteur.etat, 'en_cours');
  Object.assign(job, { statut: 'echec', erreur: 'Fichier illisible : PDF chiffré.' });
  const r4: any = await (await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV, adresse: '1 rue FICTIVE' }), d)).json();
  na.equal(r4.resultat.status, 'error');
  na.match(r4.resultat.message, /ÉCHOUÉ/);
  na.match(r4.resultat.message, /PDF chiffré/);
  na.equal(file.jobs.length, 1, 'un échec n’est pas relancé en boucle');
});

Deno.test('moteur — travail TERMINÉ : le résultat du moteur est relu et enregistré comme une lecture faite ici (carte, version)', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const file = new FileFactice();
  const octets = dxfSynthetique();
  // Orientation forcée (module) : ce DXF léger « part » au moteur, pour éprouver le chemin complet sans PDF lourd.
  const module = { ...(paquet as any), orientationAnalyse: () => ({ cible: 'service-moteur', raison: 'dessin vectoriel de 900 Ko' }) } as ModuleImportPlans;
  const { d } = deps(base, projetId, file, { fichiers: new Map([[DXF, octets]]), module, accepterV2: true });
  const r1: any = await (await traiterImportPlans(requete({ pieces_jointes: [DXF], conversation_id: CONV }), d)).json();
  na.equal(r1.service_moteur.etat, 'en_file');
  na.match(r1.resultat.message, /dessin vectoriel de 900 Ko/);
  // Le moteur lit le plan (même paquet que le Studio) et écrit la sortie de l'outil dans moteur_jobs.resultat.
  const analyse = await (paquet as any).executerAnalyserPlan({ pieces_jointes: [DXF] }, {
    lireFichier: async () => ({ nom: 'plan-rdc.dxf', octets, mime: null }), pdfjs: null, maintenant: () => '2026-12-01T21:31:00.000Z',
    projet: { nom: 'Projet FICTIF planche', id: projetId }, precedent: null,
  });
  Object.assign(file.jobs[0]!, { statut: 'termine', progression: 100, resultat: { statut: 'applique', donnees: { analysePlan: analyse } } });
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [DXF], conversation_id: CONV }), d);
  const j2: any = await r2.json();
  na.equal(r2.status, 200);
  na.match(j2.resultat.message, /^Plan lu par le service moteur/);
  na.equal(j2.enregistrement.enregistre, true, JSON.stringify(j2.enregistrement).slice(0, 300));
  na.equal(j2.enregistrement.version.n, 2);
  na.equal(j2.resultat.data.service_moteur.etat, 'termine');
  na.ok(validerCartePlan(j2.mimmoza_plan), 'carte « plan reconnu » rendue depuis le résultat du moteur');
  na.equal(file.jobs.length, 1);
});

Deno.test('moteur — refus honnêtes : sans projet, file indisponible (migration absente) ; sans file branchée : comportement d’avant', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const file = new FileFactice();
  const sans: any = deps(base, null, file, { tailles: { [LOURD]: 30 * 1048576 } });
  const r1 = await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV }), sans.d);
  const j1: any = await r1.json();
  na.equal(r1.status, 422);
  na.equal(j1.code, 'projet_requis');
  na.match(j1.message, /service moteur/);
  na.equal(file.appels, 0);
  file.panne = 'Could not find the function public.moteur_job_demander';
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV }), deps(base, projetId, file, { tailles: { [LOURD]: 30 * 1048576 } }).d);
  const j2: any = await r2.json();
  na.equal(r2.status, 503);
  na.equal(j2.code, 'moteur_indisponible');
  na.match(j2.message, /Rien n’est lu/);
  // Sans file branchée (d.moteur absent) : plafond de 25 Mo comme avant.
  const big = new Uint8Array(26 * 1048576); big.set(new TextEncoder().encode('%PDF-1.7'));
  const r3 = await traiterImportPlans(requete({ pieces_jointes: [LOURD], conversation_id: CONV }), deps(base, projetId, null, { fichiers: new Map([[LOURD, big]]) }).d);
  na.equal(r3.status, 413);
});

Deno.test('moteur — outil analyser_plan : « en file » rendu au modèle tel quel ; index.ts : file sous le client UTILISATEUR', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const file = new FileFactice();
  const f = (async (_u: string, init: RequestInit) => traiterImportPlans(new Request('https://local/import-plans-v1', { method: 'POST', body: init.body as string }), deps(base, projetId, file, { tailles: { [LOURD]: 12 * 1048576 } }).d)) as unknown as typeof fetch;
  const sortie: any = await executerAnalyserPlanDistant({ pieces_jointes: [LOURD] }, { url: 'https://local', apikey: 'cle-publique', authHeader: 'Bearer a.b.c', conversationId: CONV, fetch: f });
  na.equal(sortie.status, 'partial');
  na.match(sortie.message, /EN FILE/);
  na.equal(sortie.data.service_moteur.etat, 'en_file');
  na.equal(sortie.mimmoza_plan, undefined);
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(index, /moteur: portMoteurSupabase\(client as unknown as ClientMoteur\)/);
  na.doesNotMatch(index.replace(/^\s*\/\/.*$/gm, ''), /SERVICE_ROLE|service_role/i);
});
