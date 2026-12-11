// supabase/functions/import-plans-v1/tests/lecture-site-2-scans-moteur.test.ts
// LECTURE-SITE-2 — voie A de MOTEUR-SCANS-1 (Studio 579f151, journal § 6) DERRIÈRE L'INTERRUPTEUR scansVersMoteur
// (index.ts : IMPORT_PLANS_SCANS_VERS_MOTEUR=actif, éteint par défaut) :
//   · éteint (absent ou false), ou service moteur pas en service : le motif « Plan scanné : … » est rendu tel quel ;
//   · allumé : un scan non lu en ligne part au service moteur comme une planche lourde (libellé « Plan scanné »),
//     projet requis (422 projet_requis), corrections de relecture refusées (422 corrections_plan_scanne), résultat du
//     moteur relu et enregistré (« Plan lu par le service moteur (plan scanné) »).
// File FACTICE en mémoire ; PNG FICTIF ; résultat du moteur SIMULÉ (lecture d'un DXF fictif par le vrai paquet) ; aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { ENTETE_RELECTURE, type ModuleImportPlans, RAISON_PLAN_SCANNE, traiterImportPlans } from '../handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import { type PortMoteur, type TravailMoteurLu } from '../../_shared/moteur/fileMoteur.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';

const P = paquet as any;
const MOTIF = 'Plan scanné : lecture complète dans le Studio ou par le service moteur.';
const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const IMAGE = `${UID}/${CONV}/20261211-090000-photo-plan.png`;

/** PNG FICTIF valide (gris 8 bits, 32 × 32, CRC justes). */
function png(): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const morceau = (type: string, donnees: Uint8Array) => {
    const t = new Uint8Array(4 + donnees.length); t.set(new TextEncoder().encode(type)); t.set(donnees, 4);
    const out = new Uint8Array(12 + donnees.length); const v = new DataView(out.buffer);
    v.setUint32(0, donnees.length); out.set(t, 4); v.setUint32(8 + donnees.length, crc(t));
    return out;
  };
  const ihdr = new Uint8Array(13); const v = new DataView(ihdr.buffer);
  v.setUint32(0, 32); v.setUint32(4, 32); ihdr[8] = 8; ihdr[9] = 0;
  const brut = new Uint8Array(32 * 33); for (let y = 0; y < 32; y += 1) brut.fill(y < 2 ? 0 : 255, y * 33 + 1, y * 33 + 33);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), morceau('IHDR', ihdr), morceau('IDAT', new Uint8Array(deflateSync(brut))), morceau('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
}

/** DXF FICTIF (deux pièces) : sert à SIMULER le résultat qu'écrirait le service moteur après lecture du scan. */
function dxfFictif(): Uint8Array {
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

/** File du moteur en mémoire (idempotence par clé, comme moteur_job_demander). */
class FileFactice implements PortMoteur {
  jobs: (TravailMoteurLu & { cle: string; version_id: string })[] = [];
  appels = 0;
  async demander(a: Parameters<PortMoteur['demander']>[0]) {
    this.appels += 1;
    const deja = this.jobs.find((j) => j.cle === a.cle && j.statut !== 'echec' && j.statut !== 'annule');
    if (deja) return { deja: true, job: deja };
    const job = { id: `eeeeeeee-0000-4000-8000-${String(this.jobs.length + 1).padStart(12, '0')}`, operation: a.operation, statut: 'en_attente' as const, progression: 0, etape: null, erreur: null, resultat: null, params: a.params, projet_id: a.projetId, conversation_id: a.conversationId ?? null, cle: a.cle, version_id: a.versionId, cree_le: new Date(1796000000000 + this.jobs.length).toISOString() };
    this.jobs.unshift(job);
    return { deja: false, job };
  }
  async travauxRecents(projetId: string, operation: string) { return this.jobs.filter((j) => j.projet_id === projetId && j.operation === operation); }
  async travauxConversation(c: string) { return this.jobs.filter((j) => j.conversation_id === c); }
}

async function projetAvecV1(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF scan' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-11T09:00:00Z') });
  return ((await r.json()) as any).projet.id;
}

function deps(base: BaseFactice, projetId: string | null, file: FileFactice, o: { scansVersMoteur?: boolean; moteurEnService?: boolean } = {}) {
  return {
    userId: UID, db: fauxClient(base, UID),
    telecharger: async (c: string) => (c === IMAGE ? png() : null),
    compterPagesPdf: async () => 1,
    module: P as ModuleImportPlans,
    projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
    accepterV2: true,
    maintenant: () => new Date('2026-12-11T09:05:00Z'),
    moteur: file,
    ...(o.scansVersMoteur !== undefined ? { scansVersMoteur: o.scansVersMoteur } : {}),
    ...(o.moteurEnService !== undefined ? { moteurEnService: o.moteurEnService } : {}),
  };
}
const requete = (corps: unknown, relecture = false) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(relecture ? { [ENTETE_RELECTURE]: 'validee' } : {}) }, body: JSON.stringify(corps) });

Deno.test('scans vers moteur — interrupteur ÉTEINT (absent, false) ou moteur pas en service : motif « plan scanné » tel quel, file non sollicitée', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  for (const o of [{}, { scansVersMoteur: false }, { scansVersMoteur: true, moteurEnService: false }]) {
    const file = new FileFactice();
    const r = await traiterImportPlans(requete({ pieces_jointes: [IMAGE], conversation_id: CONV }), deps(base, projetId, file, o));
    const j: any = await r.json();
    na.equal(r.status, 200, JSON.stringify(o));
    na.ok(j.resultat.message.includes(MOTIF), j.resultat.message);
    na.equal(file.appels, 0, `file non sollicitée (${JSON.stringify(o)})`);
    na.equal(j.service_moteur, undefined);
    na.equal(validerCartePlan(j.mimmoza_plan)?.statut, 'non-exploitable');
  }
});

Deno.test('scans vers moteur — ALLUMÉ : sans projet → 422 projet_requis (libellé « Plan scanné ») ; corrections → 422 corrections_plan_scanne', async () => {
  const base = nouvelleBase();
  const file = new FileFactice();
  const r = await traiterImportPlans(requete({ pieces_jointes: [IMAGE], conversation_id: CONV }), deps(base, null, file, { scansVersMoteur: true }));
  const j: any = await r.json();
  na.equal(r.status, 422);
  na.equal(j.code, 'projet_requis');
  na.match(j.message, /^Plan scanné \(lecture complète par le service moteur\) : il doit être lu par le service moteur/);
  na.doesNotMatch(j.message, /trop lourd/);
  const projetId = await projetAvecV1(base);
  const correction = { niveauId: 'n0', texteLu: 'Cellier', justification: 'essai', pieceId: null, genre: 'piece_manquante', nom: 'Cellier' };
  const rc = await traiterImportPlans(requete({ pieces_jointes: [IMAGE], conversation_id: CONV, corrections: [correction] }, true), deps(base, projetId, file, { scansVersMoteur: true }));
  const jc: any = await rc.json();
  na.equal(rc.status, 422, JSON.stringify(jc).slice(0, 300));
  na.equal(jc.code, 'corrections_plan_scanne');
  na.equal(file.appels, 0);
});

Deno.test('scans vers moteur — ALLUMÉ : scan EN FILE (libellé « Plan scanné »), puis résultat du moteur relu et enregistré', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const file = new FileFactice();
  const d = deps(base, projetId, file, { scansVersMoteur: true });
  const r1 = await traiterImportPlans(requete({ pieces_jointes: [IMAGE], conversation_id: CONV }), d);
  const j1: any = await r1.json();
  na.equal(r1.status, 200);
  na.equal(j1.resultat.status, 'partial');
  na.match(j1.resultat.message, /^Plan scanné \(lecture complète par le service moteur\) : lecture mise EN FILE/);
  na.equal(j1.service_moteur.etat, 'en_file');
  na.equal(j1.service_moteur.raison_orientation, RAISON_PLAN_SCANNE);
  na.equal(file.jobs.length, 1);
  na.deepEqual(file.jobs[0]!.params, { pieces_jointes: [IMAGE] });
  // Redemande : même travail suivi (idempotence), rien de nouveau en file.
  const j1b: any = await (await traiterImportPlans(requete({ pieces_jointes: [IMAGE], conversation_id: CONV }), d)).json();
  na.match(j1b.resultat.message, /toujours EN FILE/);
  na.equal(file.jobs.length, 1);
  // Le moteur termine (résultat SIMULÉ : vrai paquet sur un DXF fictif) → relu et enregistré comme une lecture faite ici.
  const octets = dxfFictif();
  const analyse = await P.executerAnalyserPlan({ pieces_jointes: [IMAGE] }, {
    lireFichier: async () => ({ nom: 'photo-plan.dxf', octets, mime: null }), pdfjs: null, maintenant: () => '2026-12-11T09:06:00.000Z',
    projet: { nom: 'Projet FICTIF scan', id: projetId }, precedent: null,
  });
  Object.assign(file.jobs[0]!, { statut: 'termine', progression: 100, resultat: { statut: 'applique', donnees: { analysePlan: analyse } } });
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [IMAGE], conversation_id: CONV }), d);
  const j2: any = await r2.json();
  na.equal(r2.status, 200);
  na.match(j2.resultat.message, /^Plan lu par le service moteur \(plan scanné\)\. /);
  na.equal(j2.enregistrement.enregistre, true, JSON.stringify(j2.enregistrement).slice(0, 300));
  na.equal(j2.resultat.data.service_moteur.etat, 'termine');
  na.ok(validerCartePlan(j2.mimmoza_plan), 'carte rendue depuis le résultat du moteur');
  na.equal(file.jobs.length, 1);
});
