// supabase/functions/import-plans-v1/tests/lecture-site-2.test.ts
// LECTURE-SITE-2 — paquet importPlans du Studio lecture-plans-24 (aa9bec3) côté site :
//   · import-plans-v1 passe `lectureRaster: false` EXPLICITEMENT au paquet (aucun calcul raster dans la fonction en ligne) ;
//   · un PDF SCANNÉ et une image (PNG) ne sont pas lus : motif « Plan scanné : lecture complète dans le Studio ou par le
//     service moteur. » (MOTIF_PLAN_SCANNE_HORS_LIGNE du paquet) dans le message du résultat, la carte du chat
//     (validerCartePlan) et la sortie de l'outil analyser_plan du chat (executerAnalyserPlanDistant) ;
//   · rien n'est enregistré, le service moteur n'est pas sollicité ; le message ne dit pas « Non enregistré : … le plan est lu »
//     (qui contredirait « non lu ») : la raison reste dans `enregistrement`.
// PDF et PNG FICTIFS écrits ici (une image grise, aucun dessin vectoriel) ; vrai pdf.js ; aucun réseau, aucune base réelle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { type DependancesAnalyse, type ModuleImportPlans, MOTIF_PLAN_SCANNE_DEFAUT, traiterImportPlans } from '../handler.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';
import { executerAnalyserPlanDistant } from '../../copilot-chat/agent/outil-analyser-plan.ts';
import type { PortMoteur } from '../../_shared/moteur/fileMoteur.ts';

const g = globalThis as any;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const P = paquet as any;
const MOTIF = 'Plan scanné : lecture complète dans le Studio ou par le service moteur.';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const SCAN = `${UID}/${CONV}/20261211-090000-scan-rdc.pdf`;
const IMAGE = `${UID}/${CONV}/20261211-090000-photo-plan.png`;

/** PDF FICTIF « scanné » : une page A4 portant UNE image grise 64 × 64 (aucun trait, aucun texte). */
function pdfScanne(): Uint8Array {
  const pixels = new Uint8Array(64 * 64);
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = (i % 64) < 2 || Math.floor(i / 64) < 2 ? 0 : 255;
  const contenu = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
  const tete = (o: string) => new TextEncoder().encode(o);
  const morceaux: Uint8Array[] = [];
  const offsets: number[] = [];
  let lg = 0;
  const pousser = (b: Uint8Array) => { morceaux.push(b); lg += b.length; };
  pousser(tete('%PDF-1.5\n'));
  const objets: (string | [string, Uint8Array])[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>',
    `<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`,
    ['<< /Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 4096 >>\nstream\n', pixels],
  ];
  objets.forEach((o, i) => {
    offsets.push(lg);
    if (typeof o === 'string') pousser(tete(`${i + 1} 0 obj\n${o}\nendobj\n`));
    else { pousser(tete(`${i + 1} 0 obj\n${o[0]}`)); pousser(o[1]); pousser(tete('\nendstream\nendobj\n')); }
  });
  const debutXref = lg;
  pousser(tete(`xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${debutXref}\n%%EOF\n`));
  const out = new Uint8Array(lg);
  let k = 0;
  for (const m of morceaux) { out.set(m, k); k += m.length; }
  return out;
}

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

const moteurInterdit: PortMoteur = {
  travauxRecents: async () => { throw new Error('file moteur appelée'); },
  demander: async () => { throw new Error('file moteur appelée'); },
} as unknown as PortMoteur;

/** Module = vrai paquet, dont les options passées à executerAnalyserPlan sont relevées. */
function moduleEspion(vues: DependancesAnalyse[]): ModuleImportPlans {
  return { ...(P as ModuleImportPlans), executerAnalyserPlan: (e, d) => { vues.push(d); return P.executerAnalyserPlan(e, d); } };
}
function deps(fichiers: Map<string, Uint8Array>, module: ModuleImportPlans) {
  return {
    userId: UID, db: {} as any,
    telecharger: async (c: string) => (c.startsWith(`${UID}/`) ? fichiers.get(c) ?? null : null),
    compterPagesPdf: async (oct: Uint8Array) => (await pdfjs.getDocument({ data: oct.slice(), isEvalSupported: false }).promise).numPages,
    pdfjs, module,
    projetDeConversation: async () => null,
    accepterV2: false,
    maintenant: () => new Date('2026-12-11T09:00:00Z'),
    moteur: moteurInterdit,
  };
}
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

Deno.test('LECTURE-SITE-2 — le paquet exporte MOTIF_PLAN_SCANNE_HORS_LIGNE (paquet lecture-plans-24)', () => {
  na.equal(P.MOTIF_PLAN_SCANNE_HORS_LIGNE, MOTIF);
  na.equal(MOTIF_PLAN_SCANNE_DEFAUT, MOTIF, 'repli du site identique au paquet');
});

for (const [titre, chemin, octets] of [['PDF scanné', SCAN, pdfScanne()], ['image PNG', IMAGE, png()]] as const) {
  Deno.test(`LECTURE-SITE-2 — ${titre} : lectureRaster false passé explicitement, motif « plan scanné » dans le message et la carte, rien d’enregistré`, async () => {
    const vues: DependancesAnalyse[] = [];
    const r = await traiterImportPlans(requete({ pieces_jointes: [chemin], conversation_id: CONV }), deps(new Map([[chemin, octets]]), moduleEspion(vues)));
    const j: any = await r.json();
    na.equal(r.status, 200, JSON.stringify(j).slice(0, 300));
    na.equal(vues.length, 1, 'le paquet est appelé une fois');
    na.equal(vues[0]!.lectureRaster, false, 'lectureRaster: false explicite');
    na.ok(j.resultat.message.includes(MOTIF), j.resultat.message);
    na.ok(j.resultat.message.includes('Si le plan existe en DXF ou en PDF issu du logiciel, déposez-le'), j.resultat.message);
    na.equal(j.enregistrement.enregistre, false);
    na.ok(!/le plan est lu|Non enregistré/.test(j.resultat.message), `message sans contradiction : ${j.resultat.message}`);
    na.equal(typeof j.enregistrement.raison, 'string', 'la raison reste dans enregistrement');
    // Carte du chat (site) : valide, « non exploitable », le motif dans le résumé et en incertitude bloquante.
    const carte = validerCartePlan(j.mimmoza_plan);
    na.ok(carte, 'carte valide');
    na.equal(carte!.statut, 'non-exploitable');
    na.equal(carte!.niveaux.length, 0);
    na.ok(carte!.resume.includes(MOTIF), carte!.resume);
    na.ok(carte!.incertitudes.some((u) => u.gravite === 'bloquante' && u.message.includes(MOTIF)));
  });
}

Deno.test('LECTURE-SITE-2 — outil analyser_plan du chat : le motif « plan scanné » passe tel quel dans la sortie de l’outil', async () => {
  const fichiers = new Map([[SCAN, pdfScanne()]]);
  const vues: DependancesAnalyse[] = [];
  const faux = (async (_u: string, init: RequestInit) => traiterImportPlans(requete(JSON.parse(String(init.body))), deps(fichiers, moduleEspion(vues)))) as unknown as typeof fetch;
  const s: any = await executerAnalyserPlanDistant({ pieces_jointes: [SCAN] }, { url: 'https://local', apikey: 'cle-publique-fictive', authHeader: 'Bearer jeton-fictif', conversationId: CONV, fetch: faux });
  na.equal(vues[0]!.lectureRaster, false);
  na.ok(['partial', 'not_found', 'error', 'ok'].includes(s.status));
  na.ok(s.message.includes(MOTIF), s.message);
  na.ok(validerCartePlan(s.mimmoza_plan)?.resume.includes(MOTIF), 'carte transmise à l’interface');
});
