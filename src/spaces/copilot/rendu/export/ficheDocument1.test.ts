// src/spaces/copilot/rendu/export/ficheDocument1.test.ts
// FICHE-DOCUMENT-1 — côté FRONT : relecture du texte de la fiche (markdownFiche), résumé du fil, document PDF / Word,
// et affichage du bloc de texte (sans identifiant : STRICTEMENT identique). Synthèses RÉELLES figées (Lyon 3e EM0156,
// Ascain AP0350), rejeu hors ligne : aucun réseau.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { ficheRelecture } from '../../../../../supabase/functions/_shared/urbanisme/ficheRelecture.ts';
import {
  BANDEAU_FICHE, documentFiche, ficheDuBloc, ID_BLOC_FICHE_DOCUMENT, lireFiche, markdownResume, MENTION_RESUME, resumerFiche,
} from './ficheRelectureDocument.ts';
import { textesDuDocument, type DocumentExport } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import { markdownToSafeHtml } from '../../utils/exportCopilotPdf.ts';

type Obj = Record<string, unknown>;
const FIX = new URL('../../../../../supabase/functions/_shared/urbanisme/fixtures/parcours-integration-2/', import.meta.url);
const synthese = (nom: string): Obj => (JSON.parse(readFileSync(new URL(nom, FIX), 'utf8')) as { synthese: Obj }).synthese;
const LYON = () => ficheRelecture(synthese('synthese-lyon-EM0156.json'));
const ASCAIN = () => ficheRelecture(synthese('synthese-ascain-AP0350.json'));
const RE_CONFORME = /\bconformes?\b/i;
const pagesPdf = (d: DocumentExport) => { const pdf = construirePdfDocument(d); return Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n')); };

test('identifiant du bloc : même valeur que le serveur, porte la version du format', () => {
  assert.equal(ID_BLOC_FICHE_DOCUMENT, 'fiche-relecture-1-document');
});

test('relecture du texte (Lyon 3e, RÉEL) : toutes les lignes, liens et bloquants retrouvés, rien d’ajouté', () => {
  const f = LYON();
  const l = lireFiche(f.markdown)!;
  assert.ok(l);
  assert.equal(l.titre, f.titre);
  assert.equal(l.mention, f.mention);
  assert.equal(l.zone, f.zone);
  assert.equal(l.dateConsultation, '02/12/2026');
  assert.deepEqual(l.bloquants, f.bloquants);
  const lignes = l.categories.flatMap((c) => c.lignes);
  assert.deepEqual(lignes.map((x) => x.id), f.points.map((p) => p.id));
  for (const p of f.points) {
    const x = lignes.find((y) => y.id === p.id)!;
    assert.equal(x.bloquant, p.bloquant_chiffrage, p.id);
    assert.equal(x.lien?.url ?? null, p.lien, p.id);
  }
  assert.equal(lignes.find((x) => x.id === 'R1')!.retenu, '0 m (à l’alignement)');
  assert.match(lignes.find((x) => x.id === 'R1')!.source ?? '', /^§ 2\.1/);
  assert.match(l.relecture ?? '', /^Relu par :/);
});

test('résumé (Lyon 3e) : document et zone, 2 règles lues / 0 ambiguë / 12 points non résolus, bloquants avec leur lien, mention', () => {
  const f = LYON();
  const r = resumerFiche(lireFiche(f.markdown)!);
  assert.equal(r.reglesLues, 2); assert.equal(r.reglesAmbigues, 0); assert.equal(r.reglesAutres, 0); assert.equal(r.nonResolus, 12);
  assert.deepEqual(r.pointsBloquants.map((p) => p.id), ['N1', 'N2']);
  const md = markdownResume(r);
  assert.match(md, /\*\*Document :\*\* Plan local d'urbanisme intercommunal \(PLUi\) — PLUI GRAND LYON LA METROPOLE — approuvé le 03\/11\/2026 · \*\*Zone :\*\* UPr1/);
  assert.match(md, /2 règles chiffrées lues · 0 ambiguë · 12 points non résolus/);
  assert.match(md, /Bloque le chiffrage tant que ce n’est pas lu :\*\* Hauteur maximale ou nombre de niveaux ; Emprise au sol maximale/);
  assert.match(md, /- Emprise au sol maximale — § 2\.4 — Emprise au sol des constructions — \[règlement, page 410\]\(https:\/\/www\.geoportail-urbanisme\.gouv\.fr\/.*#page=410\)/);
  assert.ok(md.includes(MENTION_RESUME));
  assert.doesNotMatch(md.replace(/aucune conformité/g, ''), RE_CONFORME);
  assert.ok(md.length < f.markdown.length / 4, `résumé court : ${md.length} contre ${f.markdown.length}`);
});

test('résumé (Ascain, RÉEL) : hauteur et emprise lues → aucun bloquant', () => {
  const r = resumerFiche(lireFiche(ASCAIN().markdown)!);
  assert.deepEqual(r.bloquants, []);
  assert.ok(r.reglesLues >= 2);
  assert.match(markdownResume(r), /Hauteur \(ou niveaux\) et emprise lues/);
});

test('texte non reconnu → null (le fil garde la fiche entière)', () => {
  assert.equal(lireFiche(''), null);
  assert.equal(lireFiche('### Titre\n\nUn texte quelconque.'), null);
  const md = LYON().markdown;
  assert.equal(lireFiche(md.replace('| R1 |', '| R1 | cellule en trop |')), null);
  assert.equal(lireFiche(md.replace('#### Points non résolus', '#### Catégorie inconnue')), null);
});

test('document : en-tête / pied, une case Visa vide par ligne, article et page, liens complets, version et dates, jamais « conforme »', () => {
  for (const f of [LYON(), ASCAIN()]) {
    const l = lireFiche(f.markdown)!;
    const d = documentFiche(l, '2026-12-13');
    assert.equal(d.entetePied, BANDEAU_FICHE);
    assert.equal(BANDEAU_FICHE, 'Mimmoza · Fiche de relecture · À valider par un professionnel');
    assert.match(d.sousTitre, /sources consultées le \d{2}\/\d{2}\/\d{4} · fiche établie le 13\/12\/2026 · version fiche-relecture-1$/);
    const tableaux = d.sections.flatMap((s) => s.elements).filter((e) => e.type === 'tableau');
    const lignes = tableaux.flatMap((t) => (t.type === 'tableau' ? t.lignes : []));
    assert.equal(lignes.length, f.points.length);
    for (const t of tableaux) if (t.type === 'tableau') assert.equal(t.tete[t.tete.length - 1], 'Visa');
    for (const li of lignes) { assert.equal(li.length, 6); assert.equal(li[5], ''); }
    const textes = textesDuDocument(d).join('\n');
    for (const p of f.points) if (p.lien) assert.ok(textes.includes(`${p.id} — `) && textes.includes(p.lien), p.id);
    assert.doesNotMatch(textes.replace(/aucune conformité/g, ''), RE_CONFORME);
    assert.match(textes, /à valider par un professionnel/i);
    assert.match(d.nomFichier, /^Fiche-relecture-.+-2026-12-13$/);
  }
  const d = documentFiche(lireFiche(LYON().markdown)!, '2026-12-13');
  const r1 = d.sections[0].elements[0];
  assert.ok(r1.type === 'tableau' && /^§ 2\.1 .* — règlement, page 405 \(lien en fin de fiche\)$/.test(r1.lignes[0][3]), JSON.stringify(r1));
});

test('PDF : bandeau en tête et en pied de CHAQUE page ; sans bandeau, rendu d’avant (« MIMMOZA », titre en pied)', () => {
  const d = documentFiche(lireFiche(LYON().markdown)!, '2026-12-13');
  const pages = pagesPdf(d);
  assert.ok(pages.length >= 2);
  for (const p of pages) assert.equal(p.split('Fiche de relecture · ').length - 1, 2, 'en-tête + pied');
  assert.ok(!pages[0].includes('(MIMMOZA)'));
  const sans = pagesPdf({ ...d, entetePied: undefined });
  assert.ok(sans[0].includes('(MIMMOZA)'));
  assert.ok(sans.every((p) => !p.includes('Fiche de relecture · ')));
});

test('Word : bandeau en en-tête et en pied ; sans bandeau, aucun en-tête (rendu d’avant)', async () => {
  const d = documentFiche(lireFiche(LYON().markdown)!, '2026-12-13');
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)));
  const fichiers = Object.keys(zip.files);
  const entete = await zip.file(fichiers.find((n) => /^word\/header\d*\.xml$/.test(n))!)!.async('string');
  assert.match(entete, /Mimmoza · Fiche de relecture · À valider par un professionnel/);
  const pied = await zip.file(fichiers.find((n) => /^word\/footer\d*\.xml$/.test(n))!)!.async('string');
  assert.match(pied, /Mimmoza · Fiche de relecture · À valider par un professionnel — page /);
  const corps = await zip.file('word/document.xml')!.async('string');
  assert.ok(!corps.includes('>MIMMOZA<'));
  const sans = await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument({ ...d, entetePied: undefined })));
  assert.ok(!Object.keys(sans.files).some((n) => /^word\/header\d*\.xml$/.test(n)));
  assert.ok((await sans.file('word/document.xml')!.async('string')).includes('>MIMMOZA<'));
});

// Le rendu React (BlocTexteRendu → FicheRelectureResume) importe @shared, non résolu par le lanceur node --test :
// la décision d'affichage est testée ici (ficheDuBloc), le rendu est vérifié par les captures (jour-13-12/fiche-document-1).
test('affichage : bloc SANS identifiant (ou autre identifiant, ou texte illisible) → null = rendu d’avant ; marqué → résumé', () => {
  const md = LYON().markdown;
  assert.equal(ficheDuBloc({ markdown: md }), null);
  assert.equal(ficheDuBloc({ id: 'autre', markdown: md }), null);
  assert.equal(ficheDuBloc({ id: ID_BLOC_FICHE_DOCUMENT, markdown: 'texte libre' }), null);
  const f = ficheDuBloc({ id: ID_BLOC_FICHE_DOCUMENT, markdown: md })!;
  assert.ok(f);
  const html = markdownToSafeHtml(markdownResume(resumerFiche(f)));
  const avant = markdownToSafeHtml(md);
  assert.match(html, /À valider par un professionnel/);
  assert.match(html, /<a [^>]*href="https:\/\/www\.geoportail-urbanisme\.gouv\.fr\/[^"]*#page=410"/);
  assert.ok(!html.includes('Pleine terre minimale'), 'les points non bloquants ne sont pas dans le fil');
  assert.ok(html.length < avant.length / 3, `${html.length} contre ${avant.length}`);
});
