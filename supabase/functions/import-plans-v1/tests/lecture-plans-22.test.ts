// supabase/functions/import-plans-v1/tests/lecture-plans-22.test.ts
// LECTURE-PLANS-22 — mise en production de la lecture côté site :
//   · dossier PDF de plus de 4 pages : sommaire (titres relevés, pages proposées), puis lecture des SEULES pages demandées
//     (vrai pdf.js, vrai paquet du Studio), pages lues / ignorées dites ; plafond de 20 pages ; 4 pages lues au plus ;
//   · formats : l'IFC n'est jamais conseillé (DWG : export DXF ou PDF vectoriel, décision d'Albé du 09/12) ;
//   · planche lourde sans service moteur en service : refus 422 explicite, ni téléchargement ni mise en file.
// PDF de test GÉNÉRÉS ici (FICTIFS) ; aucun réseau, aucune base réelle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { lireEntree, MAX_PAGES_LUES_PAR_APPEL, MAX_PAGES_PDF_PAR_APPEL, type ModuleImportPlans, traiterImportPlans } from '../handler.ts';
import { classerPage, corrigerConseilsFormat, dessinAuProrata, lignesDeTexte, pagesProposees, pdfjsRestreint, sommaireDossier } from '../dossierPdf.ts';
import type { PortMoteur } from '../../_shared/moteur/fileMoteur.ts';

const g = globalThis as any;
// pdf.js 6.2 (version du site) crée un DOMMatrix au chargement (rendu canvas, inutilisé par la lecture vectorielle).
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const DOSSIER = `${UID}/${CONV}/20261209-101500-dossier-pc.pdf`;

/** PDF FICTIF de plusieurs pages : un titre par page ; les pages de « plan » portent 24 traits (murs) et une étiquette. */
function pdfMultipage(titres: readonly string[]): Uint8Array {
  const objets: string[] = [];
  const n = titres.length;
  // 1 catalogue, 2 pages, 3 police, puis (page, contenu) par page.
  objets.push('<< /Type /Catalog /Pages 2 0 R >>');
  objets.push(`<< /Type /Pages /Kids [${titres.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`);
  objets.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  titres.forEach((t, i) => {
    const c: string[] = [`BT /F1 14 Tf 1 0 0 1 60 40 Tm (${t}) Tj ET`];
    if (/^PLAN DU/.test(t)) {
      c.push('0.5 w');
      for (let k = 0; k < 12; k += 1) c.push(`${100 + 20 * k} 100 m ${100 + 20 * k} 300 l S`, `100 ${100 + 15 * k} m 340 ${100 + 15 * k} l S`);
      c.push('BT /F1 6 Tf 1 0 0 1 150 200 Tm (Sejour 24,50 m2) Tj ET');
    }
    const contenu = c.join('\n');
    objets.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    objets.push(`<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`);
  });
  let corps = '%PDF-1.5\n';
  const offsets: number[] = [];
  objets.forEach((o, i) => { offsets.push(corps.length); corps += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}`;
  corps += `${xref}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${corps.length}\n%%EOF\n`;
  return new TextEncoder().encode(corps);
}
const TITRES = ['PLAN DE MASSE', 'FACADE NORD ET FACADE SUD', 'PLAN DU REZ-DE-CHAUSSEE', 'COUPE AA', 'PLAN DU R+1', 'PLAN DE TOITURE'];

/** Texte des pages par pdf.js (même code que index.ts). */
async function textesPages(octets: Uint8Array, max: number): Promise<string[][]> {
  const doc = await pdfjs.getDocument({ data: octets.slice(), isEvalSupported: false }).promise;
  const out: string[][] = [];
  for (let p = 1; p <= Math.min(doc.numPages, max); p += 1) out.push(lignesDeTexte((await (await doc.getPage(p)).getTextContent()).items));
  return out;
}

function deps(fichiers: Map<string, Uint8Array>, o: { module?: ModuleImportPlans; moteur?: PortMoteur; moteurEnService?: boolean; taille?: number; telecharges?: string[] } = {}) {
  return {
    userId: UID, db: {} as any,
    telecharger: async (c: string) => { o.telecharges?.push(c); return c.startsWith(`${UID}/`) ? fichiers.get(c) ?? null : null; },
    compterPagesPdf: async (oct: Uint8Array) => (await pdfjs.getDocument({ data: oct.slice(), isEvalSupported: false }).promise).numPages,
    textesPagesPdf: textesPages,
    pdfjs, module: o.module ?? (paquet as unknown as ModuleImportPlans),
    projetDeConversation: async () => null,
    accepterV2: false,
    maintenant: () => new Date('2026-12-09T10:15:00Z'),
    ...(o.moteur ? { moteur: o.moteur } : {}),
    ...(o.moteurEnService !== undefined ? { moteurEnService: o.moteurEnService } : {}),
    ...(o.taille !== undefined ? { taille: async () => o.taille! } : {}),
  };
}
const requete = (corps: unknown) => new Request('https://local/import-plans-v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
const moteurInterdit: PortMoteur = {
  travauxRecents: async () => { throw new Error('file moteur appelée'); },
  demander: async () => { throw new Error('file moteur appelée'); },
} as unknown as PortMoteur;

Deno.test('LP-22 — bornes : 4 pages lues par appel, 20 pages par dossier ; `pages` validé', () => {
  na.equal(MAX_PAGES_LUES_PAR_APPEL, 4);
  na.equal(MAX_PAGES_PDF_PAR_APPEL, 20);
  na.equal(lireEntree({ pieces_jointes: [DOSSIER], pages: [3, 5] }, UID).ok, true);
  for (const pages of [[], [1, 2, 3, 4, 5], [0], [21], [2, 2], [1.5], '3']) na.equal(lireEntree({ pieces_jointes: [DOSSIER], pages }, UID).ok, false, JSON.stringify(pages));
  const dxf = lireEntree({ pieces_jointes: [`${UID}/${CONV}/20261209-101500-plan.dxf`], pages: [1] }, UID);
  na.equal(dxf.ok, false);
  na.match(!dxf.ok ? dxf.message : '', /PDF joint seul/);
});

Deno.test('LP-22 — classement des pages par leurs titres et pages proposées (un plan par niveau)', () => {
  const pages = [
    classerPage(1, ['Plan de masse', 'N']),
    classerPage(2, ['Façade', 'Façade', 'Plan du rez-de-chaussée']),
    classerPage(3, ['Plan de toiture', 'plan de coupe']),
    classerPage(4, ['Coupe', 'Coupes']),
    classerPage(5, ['plan du rez-de-chaussée', 'plan de coupe']),
    classerPage(6, ['Plan du R+1']),
    classerPage(7, ['Plan du 2e étage']),
    classerPage(8, ['Légende']),
  ];
  na.deepEqual(pages.map((p) => p.nature), ['plan de masse', 'plan de niveau', 'toiture', 'coupe', 'plan de niveau', 'plan de niveau', 'plan de niveau', 'inconnue']);
  na.deepEqual(pages.map((p) => p.niveau), [null, 'R+0', null, null, 'R+0', 'R+1', 'R+2', null]);
  na.deepEqual(pagesProposees(pages), [2, 6, 7], 'le rez-de-chaussée n’est proposé qu’une fois');
  const s = sommaireDossier('dossier.pdf', 8, null);
  na.match(s.message, /titres des pages n’ont pas pu être relevés/);
  na.equal((s.data['dossier_pdf'] as any).titres_releves, false);
  na.deepEqual(lignesDeTexte([{ str: 'PLAN DU', transform: [1, 0, 0, 1, 10, 40] }, { str: 'R+1', transform: [1, 0, 0, 1, 60, 40] }, { str: 'Séjour', transform: [1, 0, 0, 1, 10, 90] }]), ['PLAN DU R+1', 'Séjour']);
  na.equal(dessinAuProrata(700_000, 0, 17, 3), 123_529);
});

Deno.test('LP-22 — dossier de 6 pages sans `pages` : SOMMAIRE (rien n’est lu), puis lecture des seules pages demandées', async () => {
  const octets = pdfMultipage(TITRES);
  const fichiers = new Map([[DOSSIER, octets]]);
  let appels = 0;
  const vus: { numPages: number; titre1: string }[] = [];
  const espion: ModuleImportPlans = {
    ...(paquet as unknown as ModuleImportPlans),
    executerAnalyserPlan: async (e, d) => {
      appels += 1;
      const doc: any = await (d.pdfjs as any).getDocument({ data: octets.slice(), isEvalSupported: false }).promise;
      const t = await (await doc.getPage(1)).getTextContent();
      vus.push({ numPages: doc.numPages, titre1: t.items.map((x: any) => x.str).join(' ') });
      return (paquet as unknown as ModuleImportPlans).executerAnalyserPlan(e, d);
    },
  };
  const r1 = await traiterImportPlans(requete({ pieces_jointes: [DOSSIER] }), deps(fichiers, { module: espion }));
  const j1: any = await r1.json();
  na.equal(r1.status, 200, JSON.stringify(j1));
  na.equal(appels, 0, 'aucune page analysée pour le sommaire');
  na.equal(j1.resultat.status, 'partial');
  na.equal(j1.enregistrement.enregistre, false);
  const dossier = j1.resultat.data.dossier_pdf;
  na.equal(dossier.pages_total, 6);
  na.deepEqual(dossier.pages.map((p: any) => p.nature), ['plan de masse', 'façade', 'plan de niveau', 'coupe', 'plan de niveau', 'toiture']);
  na.deepEqual(dossier.proposition, [3, 5]);
  na.match(j1.resultat.message, /6 pages : au plus 4 pages sont lues/);
  na.match(j1.resultat.message, /p\. 3 \(« PLAN DU REZ-DE-CHAUSSEE »\), p\. 5 \(« PLAN DU R\+1 »\)/);
  na.match(j1.resultat.message, /Rien n’est encore lu ni enregistré/);

  const r2 = await traiterImportPlans(requete({ pieces_jointes: [DOSSIER], pages: [3, 5] }), deps(fichiers, { module: espion }));
  const j2: any = await r2.json();
  na.equal(r2.status, 200, JSON.stringify(j2));
  na.equal(appels, 1);
  na.equal(vus[0]!.numPages, 2, 'le paquet ne voit que 2 pages');
  na.match(vus[0]!.titre1, /^PLAN DU REZ-DE-CHAUSSEE /, 'sa page 1 est la page 3 du PDF');
  na.match(j2.resultat.message, /^Pages lues : 3, 5 sur 6 ; pages non lues : 1–2, 4, 6 \(non demandées\)\./);
  na.deepEqual(j2.resultat.data.pages_pdf.correspondance, [{ diagnostic: 'p.1', page: 3 }, { diagnostic: 'p.2', page: 5 }]);
  na.deepEqual(j2.resultat.data.pages_pdf.ignorees.map((x: any) => x.page), [1, 2, 4, 6]);

  const hors = await traiterImportPlans(requete({ pieces_jointes: [DOSSIER], pages: [3, 7] }), deps(fichiers, { module: espion }));
  na.equal(hors.status, 400);
  na.match(((await hors.json()) as any).message, /n’a que 6 pages \(page 7 demandée\)/);
});

Deno.test('LP-22 — plusieurs PDF au-delà de 4 pages : refus 422 qui dit quoi faire ; dossier de 4 pages : lu en entier comme avant', async () => {
  const a = `${UID}/${CONV}/20261209-101500-a.pdf`, b = `${UID}/${CONV}/20261209-101501-b.pdf`;
  const r = await traiterImportPlans(requete({ pieces_jointes: [a, b] }), deps(new Map([[a, pdfMultipage(TITRES.slice(0, 3))], [b, pdfMultipage(TITRES.slice(3))]])));
  const j: any = await r.json();
  na.equal(r.status, 422);
  na.equal(j.code, 'trop_de_pages');
  na.match(j.message, /6 pages reçues dans 2 fichiers/);
  na.match(j.message, /joignez un seul PDF/);
  const quatre = await traiterImportPlans(requete({ pieces_jointes: [DOSSIER] }), deps(new Map([[DOSSIER, pdfMultipage(TITRES.slice(1, 5))]])));
  const jq: any = await quatre.json();
  na.equal(quatre.status, 200);
  na.equal(jq.resultat.data.dossier_pdf, undefined, 'pas de sommaire à 4 pages');
  na.equal(jq.resultat.data.pages_pdf, undefined);
});

Deno.test('LP-22 — pdf.js restreint : le paquet voit les pages demandées, destroy relayé', async () => {
  const octets = pdfMultipage(TITRES);
  const r: any = pdfjsRestreint(pdfjs, [6, 1]);
  na.equal(r.OPS, pdfjs.OPS);
  const t = r.getDocument({ data: octets.slice(), isEvalSupported: false });
  const doc = await t.promise;
  na.equal(doc.numPages, 2);
  const txt = async (i: number) => (await (await doc.getPage(i)).getTextContent()).items.map((x: any) => x.str).join(' ');
  na.equal(await txt(1), 'PLAN DE TOITURE');
  na.equal(await txt(2), 'PLAN DE MASSE');
  await t.destroy();
});

Deno.test('LP-22 — DWG : jamais de conseil « IFC » (message, carte, questions) ; IFC refusé avec le bon conseil', async () => {
  const dwg = `${UID}/${CONV}/20261209-101500-plan.dwg`;
  const octets = new Uint8Array(4096); octets.set(new TextEncoder().encode('AC1032'));
  const r = await traiterImportPlans(requete({ pieces_jointes: [dwg] }), deps(new Map([[dwg, octets]])));
  const j: any = await r.json();
  na.equal(r.status, 200, JSON.stringify(j));
  const tout = JSON.stringify(j);
  na.match(j.resultat.message, /DWG/);
  na.doesNotMatch(tout, /IFC/, 'aucune mention de l’IFC');
  na.match(j.resultat.message, /exportez-le en DXF .* ou en PDF vectoriel/i);
  na.doesNotMatch(tout, /LibreDWG/);
  const choix = (j.mimmoza_plan?.questions ?? []).flatMap((q: any) => q.choix ?? []);
  na.ok(choix.includes('Je dépose un DXF') && choix.includes('Je dépose un PDF vectoriel'), JSON.stringify(choix));
  // Garde : le paquet copié conseille toujours l'IFC (il n'est pas régénéré ici) ; la correction porte bien dessus.
  const brut = (paquet as any).diagnosticDwg({ version: 'AC1032' });
  na.match(brut.motif, /IFC/);
  na.doesNotMatch(JSON.stringify(corrigerConseilsFormat(brut)), /IFC/);

  const ifc = await traiterImportPlans(requete({ pieces_jointes: [`${UID}/${CONV}/20261209-101500-maquette.ifc`] }), deps(new Map()));
  const ji: any = await ifc.json();
  na.equal(ifc.status, 400);
  na.match(ji.message, /IFC n’est pas lu/);
  na.match(ji.message, /PDF vectoriel .* ou DXF/);
  na.doesNotMatch(ji.message, /déposez un IFC|Je dépose un IFC/);
});

Deno.test('LP-22 — planche lourde (35 Mo) sans service moteur en service : 422 explicite, ni téléchargement ni file', async () => {
  const lourd = `${UID}/${CONV}/20261209-101500-panneau-a0.pdf`;
  const telecharges: string[] = [];
  const r = await traiterImportPlans(requete({ pieces_jointes: [lourd] }), deps(new Map([[lourd, new Uint8Array(1)]]), { moteur: moteurInterdit, moteurEnService: false, taille: 35 * 1048576, telecharges }));
  const j: any = await r.json();
  na.equal(r.status, 422);
  na.equal(j.code, 'planche_lourde');
  na.match(j.message, /PDF de 35 Mo/);
  na.match(j.message, /n’est pas en service : rien n’est lu ni mis en attente/);
  na.match(j.message, /Chrome ou Edge/);
  na.deepEqual(telecharges, [], 'les 35 Mo ne sont pas téléchargés');
  // Dessin lourd d'un PDF léger (orientation du paquet) : même refus, sans file.
  const dense = new Uint8Array(700 * 1024); dense.set(new TextEncoder().encode('%PDF-1.7\n'));
  const fauxPages = { ...deps(new Map([[lourd, dense]]), { moteur: moteurInterdit, moteurEnService: false }), compterPagesPdf: async () => 1 };
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [lourd] }), fauxPages);
  const j2: any = await r2.json();
  na.equal(r2.status, 422);
  na.equal(j2.code, 'planche_lourde');
  na.match(j2.message, /dessin vectoriel de 700 Ko/);
});

Deno.test('LP-22 — pages demandées d’un dossier dense : dessin estimé au prorata, lu ici si sous le seuil', async () => {
  const dense = new Uint8Array(700 * 1024); dense.set(new TextEncoder().encode('%PDF-1.7\n'));
  let lu = false;
  const module: ModuleImportPlans = {
    ...(paquet as unknown as ModuleImportPlans),
    executerAnalyserPlan: async () => { lu = true; return { status: 'partial', source: 'import-plans', message: 'Plan lu (FICTIF).', data: {} }; },
  };
  const base = { ...deps(new Map([[DOSSIER, dense]]), { module, moteur: moteurInterdit, moteurEnService: false }), compterPagesPdf: async () => 17 };
  const r = await traiterImportPlans(requete({ pieces_jointes: [DOSSIER], pages: [13, 14, 15] }), base);
  const j: any = await r.json();
  na.equal(r.status, 200, JSON.stringify(j));
  na.ok(lu, 'lu en edge : 700 Ko × 3/17 ≈ 124 Ko de dessin');
  na.match(j.resultat.message, /^Pages lues : 13–15 sur 17 ; pages non lues : 1–12, 16–17/);
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [DOSSIER], pages: [1, 2, 3, 4] }), { ...base, compterPagesPdf: async () => 4 });
  const j2: any = await r2.json();
  na.equal(r2.status, 422);
  na.match(j2.message, /dessin vectoriel d’environ 700 Ko pour 4 pages/);
});
