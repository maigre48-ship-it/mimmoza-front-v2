// src/spaces/copilot/exports/exportBilanPdf.test.ts
// EXPORT-PDF-BILAN-1 — PDF « bilan promoteur » de la réponse du chat (opérations FICTIVES, sorties RÉELLES du moteur).
//   · interrupteur VITE_EXPORT_PDF_BILAN : seule « actif » allume ; éteint → fenêtre d'impression d'avant (HTML identique) ;
//   · contenu : montants des tableaux du modèle Word présents dans le PDF, TRI s'il existe, encart contrôle, mentions ;
//   · forme : A4, aucune police < 9 pt, pagination « Page i / n », nombre de pages raisonnable, tableau court jamais coupé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerBilanProgramme } from '../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { exportTestResponse } from './responseExport.fixture.ts';
import { buildResponseReport, cellText } from './responseExportModel.ts';
import {
  INTERRUPTEUR_EXPORT_PDF_BILAN, MENTION_BILAN_PDF, POLICE_MIN_PT, construirePdfBilan, donneesBilan, exportPdfBilanSiteActif,
  pdfBilanDeReponse, reponseAvecBilan, tableauRentabilite,
} from './exportBilanPdf.ts';
import { textePdfRecette } from '../rendu/export/documentExportPdf.ts';
import { TITRE_CONTROLE_COUT } from '../rendu/controleCoutBilan.ts';
import { buildCopilotResponsePrintHtml, exportCopilotResponseToPdf } from '../utils/exportCopilotPdf.ts';

const QUAND = '2026-12-17T22:00:00Z';
const OPTS = { generatedAt: '17 décembre 2026' };
type Sortie = { status: string; data: Record<string, unknown> };
const figer = (v: unknown) => JSON.parse(JSON.stringify(v)) as Sortie;
/** Opération FICTIVE : R+4, zone A, 16 places en sous-sol. */
const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1190, prix_vente_m2_eur: 4804, foncier_eur: 400_000, niveaux: 5, zone_abc: 'A', places_sous_sol: 16, fonds_propres_eur: 300_000 };
const COMPLET = figer(calculerBilanProgramme(E, null, { controleCout: true, hypothesesCout: true, durees: true, tresorerie: true }));
const NU = figer(calculerBilanProgramme(E, null, {}));
const reponse = (output: unknown, texte = 'Bilan (opération fictive). Le résultat est indiqué ci-dessous.') =>
  ({ id: 'm1', role: 'assistant', text: texte, createdAt: '2026-12-17T21:00:00Z', status: 'complete', toolCalls: [{ id: 'tc', name: 'calculer_bilan_financier', status: 'success', output }] }) as never;

/** Texte de chaque page (flux non compressés : jsPDF ne compresse qu'à la sortie). */
const pages = (doc: ReturnType<typeof construirePdfBilan>) =>
  Array.from({ length: doc.getNumberOfPages() }, (_, i) => (doc.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n'));
/** Chaînes dessinées : contenu des « (…) Tj » d'une page. */
/** Octets WinAnsi 0x80–0x9F (écrits tels quels par jsPDF) → caractères Unicode. */
const WIN_ANSI: Record<string, string> = { '\x80': '€', '\x85': '…', '\x91': '‘', '\x92': '’', '\x93': '“', '\x94': '”', '\x95': '•', '\x96': '–', '\x97': '—', '\x9c': 'œ', '\x8c': 'Œ' };
const textes = (page: string) => [...page.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1').replace(/[\x80-\x9f]/g, (c) => WIN_ANSI[c] ?? c));
const tout = (doc: ReturnType<typeof construirePdfBilan>) => pages(doc).map((p) => textes(p).join('\n')).join('\n');
/** Comparaison insensible aux espaces (insécables, coupures de ligne). */
const compact = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, '');

test('interrupteur VITE_EXPORT_PDF_BILAN : seule la valeur exacte « actif » allume ; éteint par défaut', () => {
  assert.equal(INTERRUPTEUR_EXPORT_PDF_BILAN, 'VITE_EXPORT_PDF_BILAN');
  for (const env of [undefined, null, {}, { VITE_EXPORT_PDF_BILAN: 'oui' }, { VITE_EXPORT_PDF_BILAN: 'ACTIF' }, { VITE_EXPORT_PDF_BILAN: true }]) assert.equal(exportPdfBilanSiteActif(env as never), false);
  assert.equal(exportPdfBilanSiteActif({ VITE_EXPORT_PDF_BILAN: 'actif' }), true);
});

test('éteint (défaut hors Vite) : exportCopilotResponseToPdf ouvre la fenêtre d’impression d’avant, avec le même HTML', async () => {
  const ecrits: string[] = [];
  const fenetre = { document: { write: (h: string) => ecrits.push(h), open: () => undefined, close: () => undefined }, onload: null as null | (() => void), print: () => undefined };
  const g = globalThis as unknown as { window?: unknown; fetch?: unknown };
  const avantWindow = g.window, avantFetch = g.fetch;
  g.window = { open: () => fenetre };
  g.fetch = async () => ({ ok: false });
  try {
    const params = { response: reponse(COMPLET) as never, question: 'Bilan ?' };
    assert.equal(await exportCopilotResponseToPdf(params), 'opened');
    const html = ecrits.at(-1)!;
    // Même document que le rendu pur d'avant (seule la date du jour varie : on la neutralise).
    const neutre = (h: string) => h.replace(/<div class="meta"><div class="type">[^<]*<\/div>[^<]*/, '').replace(/établi le [^<]*/, '');
    assert.equal(neutre(html), neutre(buildCopilotResponsePrintHtml(params, { logo: null })));
    // Allumé mais réponse sans bilan : fenêtre d'avant aussi.
    assert.equal(await exportCopilotResponseToPdf({ response: { role: 'assistant', text: 'Bonjour' } }, { pdfBilan: true }), 'opened');
  } finally { g.window = avantWindow; g.fetch = avantFetch; }
});

test('détection du bilan : seulement calculer_bilan_financier « ok » de vente', () => {
  assert.equal(reponseAvecBilan({ toolCalls: [] }), false);
  assert.equal(reponseAvecBilan({}), false);
  assert.equal(reponseAvecBilan({ toolCalls: [{ name: 'calculer_bilan_financier', output: { status: 'error', data: { invalid: ['x'] } } }] }), false);
  assert.equal(reponseAvecBilan({ toolCalls: [{ name: 'get_dvf_comparables', output: { status: 'ok', data: { kind: 'chat_bilan_vente_v1' } } }] }), false);
  assert.equal(reponseAvecBilan(reponse(COMPLET) as never), true);
  assert.equal(reponseAvecBilan(exportTestResponse()), true);
});

test('contenu : chaque montant des tableaux du bilan (modèle Word) est écrit dans le PDF', () => {
  const params = { response: reponse(COMPLET), question: 'Peux-tu chiffrer ce programme ?', controleCout: true };
  const report = buildResponseReport(params, QUAND);
  const { doc } = pdfBilanDeReponse(params, QUAND, OPTS);
  const txt = compact(tout(doc));
  const section = report.sections.find((s) => s.tables.some((t) => t.title === 'Résultats'))!;
  assert.ok(section, 'section bilan dans le modèle');
  let n = 0;
  for (const t of section.tables) for (const r of t.rows) for (const c of r) {
    if (typeof c !== 'number') continue;
    n++;
    assert.ok(txt.includes(compact(textePdfRecette(cellText(c)))), `${t.title} : ${cellText(c)} absent du PDF`);
  }
  assert.ok(n > 30, `assez de montants contrôlés (${n})`);
  for (const titre of ['Résultats du bilan', 'Dépenses par poste', 'Sensibilités', TITRE_CONTROLE_COUT, 'Hypothèses, provenance et réserves', 'Mentions', 'Commentaire de l’analyse']) {
    assert.ok(txt.includes(compact(textePdfRecette(titre))), `rubrique « ${titre} »`);
  }
  // Mentions : estimation, à valider ; source du moteur.
  assert.ok(txt.includes(compact(textePdfRecette('à valider par un économiste de la construction'))));
  assert.ok(txt.includes(compact(textePdfRecette(MENTION_BILAN_PDF.slice(0, 60)))));
  assert.ok(txt.includes(compact(textePdfRecette('Moteur de bilan unique Mimmoza'))));
});

test('rentabilité : TRI du moteur s’il existe, rien sinon', () => {
  const t = tableauRentabilite(donneesBilan(reponse(COMPLET) as never));
  assert.ok(t, 'trésorerie jointe → tableau');
  assert.deepEqual(t!.rows.map((r) => r[0]).slice(0, 2), ['TRI de l’opération', 'TRI des fonds propres']);
  const txt = compact(tout(pdfBilanDeReponse({ response: reponse(COMPLET), controleCout: true }, QUAND, OPTS).doc));
  assert.ok(txt.includes(compact(textePdfRecette('TRI de l’opération'))));
  const tri = (COMPLET.data.tresorerie as { tri_operation: { valeur_pct: number | null } }).tri_operation.valeur_pct;
  if (tri !== null) assert.ok(txt.includes(compact(textePdfRecette(cellText(tri)))), 'valeur du TRI');
  assert.equal(tableauRentabilite(donneesBilan(reponse(NU) as never)), null);
  assert.ok(!compact(tout(pdfBilanDeReponse({ response: reponse(NU) }, QUAND, OPTS).doc)).includes('TRI'));
});

test('contrôle du coût : encart seulement s’il est dans le modèle (site allumé ET contrôle reçu)', () => {
  const titre = compact(textePdfRecette(TITRE_CONTROLE_COUT));
  assert.ok(compact(tout(pdfBilanDeReponse({ response: reponse(COMPLET), controleCout: true }, QUAND, OPTS).doc)).includes(titre));
  assert.ok(!compact(tout(pdfBilanDeReponse({ response: reponse(COMPLET), controleCout: false }, QUAND, OPTS).doc)).includes(titre));
  assert.ok(!compact(tout(pdfBilanDeReponse({ response: reponse(NU), controleCout: true }, QUAND, OPTS).doc)).includes(titre));
});

test('forme : A4, police ≥ 9 pt partout, pagination « Page i / n », pages en nombre raisonnable', () => {
  for (const [nom, params] of [
    ['programme complet', { response: reponse(COMPLET), question: 'Bilan ?', controleCout: true }],
    ['programme nu', { response: reponse(NU) }],
    ['montants déclarés + DVF + DPE + web', { response: exportTestResponse(), question: 'Bilan ?' }],
  ] as const) {
    const { doc } = pdfBilanDeReponse(params as never, QUAND, OPTS);
    const n = doc.getNumberOfPages();
    assert.ok(n >= 1 && n <= 8, `${nom} : ${n} pages`);
    assert.equal(Math.round(doc.internal.pageSize.getWidth()), 210, nom);
    assert.equal(Math.round(doc.internal.pageSize.getHeight()), 297, nom);
    pages(doc).forEach((p, i) => {
      const tailles = [...p.matchAll(/\/F\d+ ([\d.]+) Tf/g)].map((m) => Number(m[1]));
      assert.ok(tailles.length > 0, `${nom} p${i + 1} : du texte`);
      assert.ok(Math.min(...tailles) >= POLICE_MIN_PT, `${nom} p${i + 1} : police ${Math.min(...tailles)} pt`);
      assert.ok(textes(p).includes(`Page ${i + 1} / ${n}`), `${nom} p${i + 1} : pagination`);
    });
  }
});

test('mise en page : un tableau court n’est jamais coupé entre deux pages', () => {
  // Commentaire long avant le bilan déclaré : les tableaux qui suivent tombent n'importe où sur la page.
  for (let k = 0; k < 40; k += 3) {
    const texte = Array.from({ length: k }, (_, i) => `Paragraphe de remplissage FICTIF numéro ${i + 1}, assez long pour occuper une ligne entière de la page du rapport.`).join('\n\n');
    const r = exportTestResponse();
    const { doc } = pdfBilanDeReponse({ response: { ...r, text: texte || r.text }, question: 'Bilan ?' } as never, QUAND, OPTS);
    // Le libellé de chaque ligne du tableau « Résultats » (court) est sur la même page que l'en-tête « Indicateur ».
    const ps = pages(doc).map(textes);
    const pageEntete = ps.findIndex((p) => p.includes('Indicateur') && p.includes(textePdfRecette('Recettes à l’équilibre')));
    assert.ok(pageEntete >= 0, `k=${k} : tableau Résultats entier sur une page`);
    const pageSens = ps.findIndex((p) => p.includes('Scénario') && p.filter((x) => x === 'Scénario').length >= 1);
    assert.ok(pageSens >= 0, `k=${k} : sensibilités`);
  }
});

test('le PDF se sérialise (fichier valide, %PDF, %%EOF)', () => {
  const { doc } = pdfBilanDeReponse({ response: reponse(COMPLET), question: 'Bilan ?', controleCout: true }, QUAND, OPTS);
  const brut = doc.output();
  assert.ok(brut.startsWith('%PDF-'));
  assert.ok(brut.trimEnd().endsWith('%%EOF'));
});
