// supabase/functions/import-plans-v1/tests/import-plans.test.ts
// Intégration MPP 2 — test de BOUT EN BOUT synthétique de l'import de plans :
//   DXF de test (généré ici, FICTIF) → Edge import-plans-v1 (handler, paquet du Studio, faux client en mémoire de
//   projet-core-v1) → outil analyser_plan de copilot-chat (fetch injecté vers le handler) → carte du chat (validateur
//   du front) → version du projet (enregistrée seulement avec l'option v2, sinon raison dite).
// Aucun réseau, aucune base réelle, aucune donnée personnelle.
// Deno : deno test --no-lock --no-check -A <ce fichier>
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { MAX_PAGES_PDF_PAR_APPEL, type ModuleImportPlans, traiterImportPlans } from '../handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import { executerAnalyserPlanDistant } from '../../copilot-chat/agent/outil-analyser-plan.ts';
import { cartesPlanDesOutils, svgSur, validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';
import { extraireRendus } from '../../../../src/spaces/copilot/rendu/extraction.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const AUTRE = '0a0a0a0a-0000-4000-8000-000000000099';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const CHEMIN = `${UID}/${CONV}/20261201-101500-plan-rdc.dxf`;
const CHEMIN_PDF = `${UID}/${CONV}/20261201-101501-permis.pdf`;

/** DXF ASCII FICTIF : RDC 12 × 8 m, façades 0,20 m (polylignes fermées, calque A-MUR), une cloison, deux pièces étiquetées. */
function dxfSynthetique(): Uint8Array {
  const L: string[] = [];
  const p = (...xs: (string | number)[]) => { L.push(...xs.map(String)); };
  p(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const n of ['A-MUR', 'A-CLOISON', 'A-TEXTE', 'A-COTATION']) p(0, 'LAYER', 2, n, 70, 0, 62, 7, 6, 'CONTINUOUS');
  p(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const rect = (c: string, x0: number, y0: number, x1: number, y1: number) => { p(0, 'LWPOLYLINE', 8, c, 90, 4, 70, 1); for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) p(10, x!, 20, y!); };
  rect('A-MUR', 0, 0, 12, 0.2); rect('A-MUR', 0, 7.8, 12, 8); rect('A-MUR', 0, 0.2, 0.2, 7.8); rect('A-MUR', 11.8, 0.2, 12, 7.8);
  rect('A-CLOISON', 6.95, 0.2, 7.05, 7.8);
  const texte = (x: number, y: number, h: number, t: string) => p(0, 'TEXT', 8, 'A-TEXTE', 10, x, 20, y, 40, h, 1, t);
  texte(3, 4, 0.3, 'Séjour 51,60 m²'); texte(9, 4, 0.3, 'Chambre 35,90 m²'); texte(4, -1.5, 0.5, 'PLAN DU REZ-DE-CHAUSSEE');
  p(0, 'LINE', 8, 'A-COTATION', 10, 0, 20, -0.8, 11, 12, 21, -0.8); texte(5.8, -0.7, 0.25, '12,00');
  p(0, 'ENDSEC', 0, 'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}

async function projetAvecV1(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF plan' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-01T10:00:00Z') });
  const j: any = await r.json();
  na.equal(r.status, 201, JSON.stringify(j));
  return j.projet.id;
}

function dependances(base: BaseFactice, projetId: string | null, o: { accepterV2: boolean; pages?: number; fichiers?: Map<string, Uint8Array> }) {
  const fichiers = o.fichiers ?? new Map([[CHEMIN, dxfSynthetique()]]);
  return {
    userId: UID, db: fauxClient(base, UID),
    // Comme la RLS du bucket : seul le dossier de l'utilisateur est lisible.
    telecharger: async (c: string) => (c.startsWith(`${UID}/`) ? fichiers.get(c) ?? null : null),
    compterPagesPdf: async () => o.pages ?? 1,
    module: paquet as unknown as ModuleImportPlans,
    projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
    accepterV2: o.accepterV2,
    maintenant: () => new Date('2026-12-01T10:15:00Z'),
  };
}
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

Deno.test('import-plans-v1 — bout en bout : DXF → handler → outil → carte → version du projet (option v2 éteinte puis posée)', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);

  // 1. Option v2 ÉTEINTE (défaut de production) : plan lu, carte rendue, RIEN d'enregistré, raison dite.
  const r1 = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV }), dependances(base, projetId, { accepterV2: false }));
  const j1: any = await r1.json();
  na.equal(r1.status, 200, JSON.stringify(j1).slice(0, 400));
  na.equal(j1.enregistrement.enregistre, false);
  na.match(j1.enregistrement.raison, /PROJET_CORE_ACCEPTER_V2/);
  na.equal(base.projet_versions.length, 1, 'aucune version ajoutée');
  na.equal(j1.resultat.data.graphe, undefined, 'le graphe complet ne repart pas vers le chat');
  const carte = validerCartePlan(j1.mimmoza_plan);
  na.ok(carte, 'carte valide pour le front');
  na.equal(carte!.niveaux.length, 1);
  na.ok(carte!.niveaux[0]!.svg && svgSur(carte!.niveaux[0]!.svg), 'aperçu SVG sûr');
  na.deepEqual(carte!.niveaux[0]!.pieces.map((p) => [p.nom, p.surface, p.nature]), [['Séjour', 51.6, 'lu'], ['Chambre', 35.9, 'lu']]);
  na.ok(carte!.questions.some((q) => q.priorite === 'bloquante'), 'question bloquante (nombre de niveaux)');
  na.ok(carte!.incertitudes.length > 0);

  // 2. Outil du chat : fetch injecté vers le handler, JWT de l'utilisateur transmis ; carte pour l'interface.
  const vus: string[] = [];
  const fetchVersHandler = (async (_url: string, init: RequestInit) => {
    vus.push((init.headers as Record<string, string>).Authorization);
    return traiterImportPlans(new Request('https://local/import-plans-v1', { method: 'POST', body: init.body as string }), dependances(base, projetId, { accepterV2: true }));
  }) as unknown as typeof fetch;
  const sortie: any = await executerAnalyserPlanDistant({ pieces_jointes: [CHEMIN] }, { url: 'https://local', apikey: 'cle-publique', authHeader: 'Bearer a.b.c', conversationId: CONV, fetch: fetchVersHandler });
  na.deepEqual(vus, ['Bearer a.b.c']);
  na.equal(sortie.status, 'partial');
  na.match(sortie.message, /Enregistré comme version 2 du projet/);

  // 3. Version du projet (option v2 posée dans cet appel) : version 2, ProjectGraph v2, origine import, courante.
  na.equal(base.projet_versions.length, 2);
  const v2: any = base.projet_versions.find((v: any) => v.n === 2);
  na.equal(v2.origine, 'import');
  na.match(String(v2.schema_version), /^2\./);
  na.equal(sortie.data.enregistrement.version.n, 2);
  na.equal((base.projects.find((p: any) => p.id === projetId) as any).version_courante_id, v2.id);

  // 4. Carte du chat depuis la sortie persistée de l'outil (comme après rechargement).
  const message = { role: 'assistant' as const, text: 'J’ai lu votre plan.', status: 'complete', toolCalls: [{ id: 't1', name: 'analyser_plan', status: 'success', output: sortie }] };
  na.equal(cartesPlanDesOutils(message.toolCalls).length, 1);
  const rendus = extraireRendus(message);
  na.equal(rendus.plans.length, 1);
  na.equal(rendus.plans[0]!.fichier, carte!.fichier);
  na.equal(rendus.texteVisible, 'J’ai lu votre plan.');

  // 5. Rappel avec les réponses (questions de la carte) : nouvelle version 3, numérotée à la suite.
  const r3 = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV, reponses: { nombreNiveaux: 2, hauteurSousPlafondM: 2.5 } }), dependances(base, projetId, { accepterV2: true }));
  const j3: any = await r3.json();
  na.equal(j3.enregistrement.enregistre, true, JSON.stringify(j3.enregistrement).slice(0, 400));
  na.equal(j3.enregistrement.version.n, 3);
  na.equal(base.projet_versions.length, 3);
});

Deno.test('import-plans-v1 — refus : chemin d’un autre utilisateur, fichier absent, PDF de plus de 4 pages, conversation sans projet', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const autre = await traiterImportPlans(requete({ pieces_jointes: [`${AUTRE}/${CONV}/20261201-101500-plan.dxf`] }), dependances(base, projetId, { accepterV2: true }));
  na.equal(autre.status, 400);
  const absent = await traiterImportPlans(requete({ pieces_jointes: [`${UID}/${CONV}/20261201-101500-absent.dxf`] }), dependances(base, projetId, { accepterV2: true }));
  na.equal(absent.status, 404);
  const pdf = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN_PDF] }), dependances(base, projetId, { accepterV2: true, pages: MAX_PAGES_PDF_PAR_APPEL + 1, fichiers: new Map([[CHEMIN_PDF, new TextEncoder().encode('%PDF-1.7 FICTIF')]]) }));
  const jp: any = await pdf.json();
  na.equal(pdf.status, 422);
  na.equal(jp.code, 'trop_de_pages');
  const extension = await traiterImportPlans(requete({ pieces_jointes: [`${UID}/${CONV}/20261201-101500-note.txt`] }), dependances(base, projetId, { accepterV2: true }));
  na.equal(extension.status, 400);
  const sansProjet = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN] }), dependances(base, null, { accepterV2: true }));
  const js: any = await sansProjet.json();
  na.equal(sansProjet.status, 200);
  na.equal(js.enregistrement.enregistre, false);
  na.match(js.enregistrement.raison, /aucune conversation|non rattachée/);
  na.equal(base.projet_versions.length, 1);
});

Deno.test('import-plans-v1 — JWT exigé, clé de service jamais lue, paquet copié du Studio', () => {
  const index = sansCR(readFileSync(new URL('../index.ts', import.meta.url), 'utf8'));
  const handler = sansCR(readFileSync(new URL('../handler.ts', import.meta.url), 'utf8'));
  for (const src of [index, handler]) na.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /SERVICE_ROLE|service_role|getAdmin|SUPABASE_SECRET/i);
  na.match(index, /client\.auth\.getUser\(\)/);
  na.match(index, /SUPABASE_ANON_KEY|SUPABASE_PUBLISHABLE_KEY/);
  const config = sansCR(readFileSync(new URL('../../../config.toml', import.meta.url), 'utf8'));
  na.match(config, /\[functions\.import-plans-v1\]\n(?:#.*\n)*verify_jwt = true/);
  const manifeste = JSON.parse(sansCR(readFileSync(new URL('../../../../docs/copies-studio/EMPREINTES.json', import.meta.url), 'utf8')));
  na.ok(manifeste.copies.some((c: any) => c.cible === 'supabase/functions/_shared/importPlans/importPlans.mjs'), 'paquet inscrit au manifeste des copies');
});
