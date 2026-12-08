// src/spaces/copilot/rendu/export/banquePj1.test.ts
// BANQUE-PJ-1 — pièces jointes du dossier banque (stockage du navigateur, interface testée avec l'implémentation en
// mémoire), refus au-delà de la taille, empreinte SHA-256, table des annexes, absence de pièce, « Dossier complet (.zip) »
// avec 2 pièces FICTIVES générées ici (un PDF jsPDF, une image PNG). Données FICTIVES.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePj1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { archiveZip, crc32 } from './archiveZip.ts';
import { assemblerDossierComplet, NOM_FICHIER_EMPREINTES } from './dossierComplet.ts';
import {
  clePiecesJointesConversation, documentTableDesAnnexes, empreinteSha256, etatPiecesJointes, formatDepuisOctets, horodatageLisible, joindreFichier,
  PHRASE_STOCKAGE_NAVIGATEUR, refusTaille, retirerPiece, sectionTableDesAnnexes, stockageMemoire, tableDesAnnexes, TAILLE_MAX_PIECE_JOINTE_MO,
  TAILLE_MAX_PIECE_JOINTE_OCTETS, TAILLE_MAX_TOTALE_PIECES_OCTETS, tailleLisible, TITRE_SECTION_PIECES_JOINTES, TYPES_ATTENDUS, TYPES_PIECES_JOINTES,
  type FichierRecu, type StockagePiecesJointes,
} from './piecesJointes.ts';
import { MESSAGE_STOCKAGE_INDISPONIBLE, stockagePiecesJointesNavigateur } from './piecesJointesIndexedDb.ts';
import { PiecesJointesBanque } from '../../components/PiecesJointesBanque.tsx';

const EDITE = '2026-12-08';
const CONV = 'mimmoza.banque.pj.v1:conv-test';
const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex');
const fichier = (nom: string, octets: Uint8Array, taille = octets.byteLength): FichierRecu & { lu: number } => {
  const f = { nom, taille, lu: 0, lire: async () => { f.lu++; return octets; } };
  return f;
};
/** PDF fictif généré par jsPDF. */
const pdfFictif = (texte: string) => { const d = new jsPDF(); d.text(texte, 20, 20); return new Uint8Array(d.output('arraybuffer')); };
/** Image PNG fictive 1 × 1 pixel. */
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
/** Texte lisible d'un PDF jsPDF (flux décompressés). */
function textePdf(o: Uint8Array): string {
  const brut = Buffer.from(o).toString('latin1');
  let t = brut;
  for (const m of brut.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) { try { t += inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { /* flux non compressé */ } }
  return t;
}
const conversation = (): MessageProjet[] => [
  { id: 'conv-test', role: 'user', text: 'Prépare le dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success',
    output: JSON.parse(JSON.stringify(calculateChatBilan({ titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 }))) }] },
] as MessageProjet[];
const INTERDITS = /conforme|purg[ée]|norme bancaire/i;

test('types attendus : 11 pièces du banquier dans l’ordre, « Autre pièce » facultative', () => {
  assert.deepEqual(TYPES_ATTENDUS.map((t) => t.libelle), [
    'Promesse ou compromis de vente', 'Arrêté de permis de construire', 'Constat d’affichage du permis', 'Attestation de non-recours', 'Extrait Kbis',
    'Statuts', 'Liasses fiscales', 'Attestation de garantie financière d’achèvement (GFA)', 'État des réservations', 'Notice descriptive', 'Plans',
  ]);
  assert.equal(TYPES_PIECES_JOINTES.length, 12);
  assert.equal(TYPES_PIECES_JOINTES.at(-1)!.type, 'autre');
  assert.equal(TYPES_PIECES_JOINTES.at(-1)!.attendue, false);
  assert.equal(clePiecesJointesConversation(conversation()), CONV);
  assert.equal(clePiecesJointesConversation([]), 'mimmoza.banque.pj.v1:conversation');
});

test('taille : limite nommée, refus clair au-delà, le fichier trop gros n’est jamais lu ; vide et format refusés', async () => {
  assert.equal(TAILLE_MAX_PIECE_JOINTE_MO, 20);
  assert.equal(TAILLE_MAX_PIECE_JOINTE_OCTETS, 20 * 1024 * 1024);
  assert.equal(refusTaille('a.pdf', TAILLE_MAX_PIECE_JOINTE_OCTETS), null);
  const refus = refusTaille('gros.pdf', TAILLE_MAX_PIECE_JOINTE_OCTETS + 1)!;
  assert.match(refus, /« gros\.pdf » pèse 20,0 Mo, au-delà de la limite de 20 Mo par pièce : il n’a pas été joint/);
  const s = stockageMemoire();
  const gros = fichier('gros.pdf', pdfFictif('x'), TAILLE_MAX_PIECE_JOINTE_OCTETS + 1);
  const r = await joindreFichier(s, CONV, 'plans', gros, '2026-12-08T21:00:00Z');
  assert.equal(r.ok, false); assert.equal(gros.lu, 0); assert.deepEqual(await s.lister(CONV), []);
  // taille annoncée fausse : la taille RÉELLE est recontrôlée après lecture
  const menteur = fichier('menteur.pdf', new Uint8Array(TAILLE_MAX_PIECE_JOINTE_OCTETS + 10).fill(0x25), 10);
  assert.equal((await joindreFichier(s, CONV, 'plans', menteur, '2026-12-08T21:00:00Z')).ok, false);
  const vide = await joindreFichier(s, CONV, 'kbis', fichier('vide.pdf', new Uint8Array(0)), '2026-12-08T21:00:00Z');
  assert.equal(vide.ok, false); assert.match(!vide.ok ? vide.erreur : '', /est vide/);
  const word = await joindreFichier(s, CONV, 'statuts', fichier('statuts.docx', new TextEncoder().encode('PK\u0003\u0004 pas un pdf')), '2026-12-08T21:00:00Z');
  assert.equal(word.ok, false); assert.match(!word.ok ? word.erreur : '', /n’est ni un PDF, ni une image JPEG ou PNG/);
  assert.equal(formatDepuisOctets(PNG), 'png');
  assert.equal(formatDepuisOctets(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(formatDepuisOctets(pdfFictif('x')), 'pdf');
  assert.equal(tailleLisible(512), '512 octets'); assert.equal(tailleLisible(2048), '2 ko'); assert.equal(tailleLisible(3 * 1024 * 1024 + 104858), '3,1 Mo');
  assert.deepEqual(await s.lister(CONV), []);
});

test('empreinte SHA-256 (Web Crypto) : valeur de référence et identique à node:crypto', async () => {
  assert.equal(await empreinteSha256(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const pdf = pdfFictif('Promesse FICTIVE');
  assert.equal(await empreinteSha256(pdf), sha(pdf));
  assert.equal(await empreinteSha256(pdf.subarray(10, 50)), sha(pdf.subarray(10, 50))); // vue partielle
});

test('ajout, horodatage, doublon, remplacement (type unique ou explicite), retrait, total plafonné, échec d’écriture sans perte', async () => {
  const s = stockageMemoire();
  const p1 = pdfFictif('Promesse FICTIVE v1');
  const r1 = await joindreFichier(s, CONV, 'promesse_compromis', fichier('promesse.pdf', p1), '2026-12-08T21:14:00Z');
  assert.ok(r1.ok); assert.equal(r1.pieces.length, 1);
  const piece = r1.pieces[0];
  assert.equal(piece.empreinteSha256, sha(p1)); assert.equal(piece.jointeLe, '2026-12-08T21:14:00Z'); assert.equal(piece.format, 'pdf'); assert.equal(piece.mime, 'application/pdf');
  assert.equal(horodatageLisible(piece.jointeLe), '08/12/2026 à 22 h 14'); // heure de Paris
  assert.deepEqual(await s.lireContenu(CONV, piece.id), p1);
  // autre conversation : rien
  assert.deepEqual(await s.lister('mimmoza.banque.pj.v1:autre'), []);
  // doublon (même empreinte, même type) refusé
  const dbl = await joindreFichier(s, CONV, 'plans', fichier('plan.png', PNG), '2026-12-08T21:15:00Z');
  assert.ok(dbl.ok);
  const dbl2 = await joindreFichier(s, CONV, 'plans', fichier('plan-copie.png', PNG), '2026-12-08T21:16:00Z');
  assert.equal(dbl2.ok, false); assert.match(!dbl2.ok ? dbl2.erreur : '', /déjà joint/);
  // type unique : un 2e fichier REMPLACE le premier
  const p2 = pdfFictif('Promesse FICTIVE v2');
  const r2 = await joindreFichier(s, CONV, 'promesse_compromis', fichier('promesse-v2.pdf', p2), '2026-12-08T21:20:00Z');
  assert.ok(r2.ok); assert.match(r2.ok ? r2.message : '', /« promesse\.pdf » remplacée par « promesse-v2\.pdf »/);
  assert.deepEqual(r2.pieces.filter((p) => p.type === 'promesse_compromis').map((p) => p.nom), ['promesse-v2.pdf']);
  assert.equal(await s.lireContenu(CONV, piece.id), null);
  // type multiple : ajout ; remplacement explicite par id
  const l1 = pdfFictif('Liasse 2024'); const l2 = pdfFictif('Liasse 2025'); const l2b = pdfFictif('Liasse 2025 corrigée');
  await joindreFichier(s, CONV, 'liasses_fiscales', fichier('liasse-2024.pdf', l1), '2026-12-08T21:21:00Z');
  const r3 = await joindreFichier(s, CONV, 'liasses_fiscales', fichier('liasse-2025.pdf', l2), '2026-12-08T21:22:00Z');
  assert.ok(r3.ok); assert.equal(r3.pieces.filter((p) => p.type === 'liasses_fiscales').length, 2);
  const id2025 = r3.pieces.find((p) => p.nom === 'liasse-2025.pdf')!.id;
  const r4 = await joindreFichier(s, CONV, 'liasses_fiscales', fichier('liasse-2025-v2.pdf', l2b), '2026-12-08T21:23:00Z', id2025);
  assert.ok(r4.ok); assert.deepEqual(r4.pieces.filter((p) => p.type === 'liasses_fiscales').map((p) => p.nom), ['liasse-2024.pdf', 'liasse-2025-v2.pdf']);
  // retrait
  const r5 = await retirerPiece(s, CONV, r4.pieces.find((p) => p.nom === 'liasse-2024.pdf')!.id);
  assert.ok(r5.ok); assert.deepEqual(r5.pieces.map((p) => p.nom), ['promesse-v2.pdf', 'liasse-2025-v2.pdf', 'plan.png']);
  assert.equal((await retirerPiece(s, CONV, 'inexistant')).ok, false);
  // total plafonné (pièces annoncées lourdes dans un stockage simulé)
  const lourd: StockagePiecesJointes = { ...stockageMemoire(), lister: async () => [{ ...r5.pieces[0], id: 'x', type: 'plans', taille: TAILLE_MAX_TOTALE_PIECES_OCTETS - 10 }] };
  const tot = await joindreFichier(lourd, CONV, 'kbis', fichier('kbis.pdf', pdfFictif('Kbis')), '2026-12-08T21:30:00Z');
  assert.equal(tot.ok, false); assert.match(!tot.ok ? tot.erreur : '', /limite totale de 150 Mo/);
  // échec d'écriture (quota) : refus dit, l'ancienne pièce reste
  const plein: StockagePiecesJointes = { ...s, nature: 'memoire', enregistrer: async () => { throw new Error('QuotaExceededError'); } };
  const r6 = await joindreFichier(plein, CONV, 'promesse_compromis', fichier('promesse-v3.pdf', pdfFictif('v3')), '2026-12-08T21:40:00Z');
  assert.equal(r6.ok, false); assert.match(!r6.ok ? r6.erreur : '', /n’a pas pu enregistrer « promesse-v3\.pdf ».*« promesse-v2\.pdf » reste jointe/);
  assert.deepEqual((await s.lister(CONV)).map((p) => p.nom).sort(), ['liasse-2025-v2.pdf', 'plan.png', 'promesse-v2.pdf']);
  // stockage illisible : aucune modification
  const casse: StockagePiecesJointes = { ...s, lister: async () => { throw new Error('x'); } };
  assert.equal((await joindreFichier(casse, CONV, 'kbis', fichier('k.pdf', pdfFictif('k')), EDITE)).ok, false);
});

test('IndexedDB indisponible : repli en mémoire et message affichable (rien de perdu en silence)', async () => {
  const a = await stockagePiecesJointesNavigateur(undefined);
  assert.equal(a.stockage.nature, 'memoire');
  assert.equal(a.indisponible, MESSAGE_STOCKAGE_INDISPONIBLE);
  assert.match(a.indisponible!, /restent jointes tant que cette page est ouverte, puis seront perdues/);
  assert.equal(await stockagePiecesJointesNavigateur(undefined), a); // même stockage partagé (composant et export)
});

test('table des annexes : numérotée, triée par type puis date, nom d’archive unique, empreinte courte ; section du dossier', async () => {
  const s = stockageMemoire();
  const kbis = pdfFictif('Kbis FICTIF'); const pc = pdfFictif('Arrêté FICTIF');
  await joindreFichier(s, CONV, 'kbis', fichier('Kbis SCCV.pdf', kbis), '2026-12-08T10:00:00Z');
  await joindreFichier(s, CONV, 'arrete_pc', fichier('Arrêté PC n°42.pdf', pc), '2026-12-08T11:00:00Z');
  await joindreFichier(s, CONV, 'plans', fichier('plan.png', PNG), '2026-12-08T12:00:00Z');
  const table = tableDesAnnexes(await s.lister(CONV));
  assert.deepEqual(table.map((l) => [l.numero, l.libelleType, l.nom, l.nomArchive]), [
    [1, 'Arrêté de permis de construire', 'Arrêté PC n°42.pdf', 'annexe-01-arrete-pc-Arrete-PC-n-42.pdf'],
    [2, 'Extrait Kbis', 'Kbis SCCV.pdf', 'annexe-02-kbis-Kbis-SCCV.pdf'],
    [3, 'Plans', 'plan.png', 'annexe-03-plans-plan.png'],
  ]);
  assert.equal(table[0].empreinteCourte, sha(pc).slice(0, 16)); assert.equal(table[0].empreinteSha256, sha(pc));
  assert.equal(table[0].dateLisible, '08/12/2026 à 12 h 00');
  assert.equal(table[2].tailleLisible, tailleLisible(PNG.byteLength));
  const etat = etatPiecesJointes(await s.lister(CONV));
  assert.equal(etat.texte, '3 pièces attendues jointes sur 11');
  const sec = sectionTableDesAnnexes(table, etat.nonJointes);
  assert.equal(sec.titre, TITRE_SECTION_PIECES_JOINTES);
  const tab = sec.elements[0];
  assert.equal(tab.type, 'tableau');
  assert.deepEqual(tab.type === 'tableau' ? tab.lignes[1] : null, ['Annexe 2', 'Extrait Kbis', 'Kbis SCCV.pdf', '08/12/2026 à 11 h 00', tailleLisible(kbis.byteLength), sha(kbis).slice(0, 16)]);
  const puces = sec.elements.find((e) => e.type === 'puces');
  assert.equal(puces?.type === 'puces' ? puces.items.length : 0, 8);
  assert.doesNotMatch(JSON.stringify(sec), INTERDITS);
});

test('absence de pièce : table vide, « Aucune pièce jointe », les 11 pièces attendues listées non jointes ; composant sobre', () => {
  assert.deepEqual(tableDesAnnexes([]), []);
  const etat = etatPiecesJointes([]);
  assert.equal(etat.texte, '0 pièce attendue jointe sur 11'); assert.equal(etat.nonJointes.length, 11);
  const sec = sectionTableDesAnnexes([], etat.nonJointes);
  assert.deepEqual(sec.elements[0], { type: 'paragraphe', texte: 'Aucune pièce jointe à ce dossier.' });
  const doc = documentTableDesAnnexes([], etat.nonJointes, 'Dossier de financement — FICTIF', EDITE);
  assert.equal(doc.bandeau[0], '0 pièce jointe.'); assert.match(doc.sousTitre, /08\/12\/2026/);
  const html = renderToStaticMarkup(h(PiecesJointesBanque, { messages: conversation(), stockage: stockageMemoire() }));
  assert.ok(html.includes(PHRASE_STOCKAGE_NAVIGATEUR));
  assert.equal((html.match(/Non jointe/g) ?? []).length, 11);
  assert.equal((html.match(/type="file"/g) ?? []).length, 12);
  assert.ok(html.includes('Dossier complet (.zip)'));
  assert.ok(html.includes('0 pièce attendue jointe sur 11'));
  assert.doesNotMatch(html, INTERDITS);
});

test('archive .zip sans bibliothèque : relue par JSZip, CRC et octets identiques, noms UTF-8', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const a = new TextEncoder().encode('bonjour'); const b = pdfFictif('b');
  const zip = archiveZip([{ nom: 'été.txt', octets: a }, { nom: 'b.pdf', octets: b }], new Date(2026, 11, 8, 21, 14, 30));
  const z = await JSZip.loadAsync(zip);
  assert.deepEqual(Object.keys(z.files), ['été.txt', 'b.pdf']);
  assert.deepEqual(await z.file('été.txt')!.async('uint8array'), a);
  assert.deepEqual(await z.file('b.pdf')!.async('uint8array'), b);
  assert.throws(() => archiveZip([{ nom: 'x', octets: a }, { nom: 'x', octets: a }]), /en double/);
  assert.deepEqual(archiveZip([{ nom: 'x', octets: a }], new Date(2026, 0, 1)), archiveZip([{ nom: 'x', octets: a }], new Date(2026, 0, 1)));
});

test('dossier complet (.zip) avec 2 pièces fictives : dossier PDF + table des annexes + pièces intactes + empreintes ; pièce altérée écartée', async () => {
  const s = stockageMemoire();
  const promesse = pdfFictif('Compromis de vente FICTIF');
  await joindreFichier(s, CONV, 'promesse_compromis', fichier('compromis.pdf', promesse), '2026-12-08T09:00:00Z');
  await joindreFichier(s, CONV, 'plans', fichier('plan masse.png', PNG), '2026-12-08T09:05:00Z');
  const d = dossierBanqueDepuisProjet(donneesProjetDepuisConversation(conversation()), EDITE);
  const pieces = await s.lister(CONV);
  const avecContenu = await Promise.all(pieces.map(async (piece) => ({ piece, contenu: await s.lireContenu(CONV, piece.id) })));
  const r = await assemblerDossierComplet(d, new Map(), avecContenu, EDITE, new Date(2026, 11, 8, 22, 0, 0));
  assert.equal(r.nomFichier, `${d.nomFichier}-dossier-complet.zip`);
  assert.deepEqual(r.ecartees, []);
  assert.equal(r.document.sections.length, d.sections.length + 1);
  assert.equal(r.document.sections.at(-1)!.titre, TITRE_SECTION_PIECES_JOINTES);
  assert.deepEqual(d.sections, r.document.sections.slice(0, -1)); // dossier inchangé, table ajoutée à la fin
  const z = await JSZip.loadAsync(r.octets);
  const noms = Object.keys(z.files);
  assert.deepEqual(noms, [`${d.nomFichier}.pdf`, 'table-des-annexes.pdf', 'annexe-01-promesse-compromis-compromis.pdf', 'annexe-02-plans-plan-masse.png', NOM_FICHIER_EMPREINTES]);
  assert.deepEqual(await z.file('annexe-01-promesse-compromis-compromis.pdf')!.async('uint8array'), promesse);
  assert.deepEqual(await z.file('annexe-02-plans-plan-masse.png')!.async('uint8array'), PNG);
  const dossierPdf = await z.file(`${d.nomFichier}.pdf`)!.async('uint8array');
  const tablePdf = await z.file('table-des-annexes.pdf')!.async('uint8array');
  assert.equal(Buffer.from(dossierPdf.subarray(0, 5)).toString(), '%PDF-');
  for (const t of [textePdf(dossierPdf), textePdf(tablePdf)]) {
    assert.match(t, /Table des annexes/); assert.match(t, /Annexe 1/); assert.match(t, /Annexe 2/); assert.match(t, /compromis\.pdf/);
    assert.ok(t.includes(sha(promesse).slice(0, 16)));
  }
  const empreintes = await z.file(NOM_FICHIER_EMPREINTES)!.async('string');
  const attendu = await Promise.all(noms.filter((n) => n !== NOM_FICHIER_EMPREINTES).map(async (n) => `${sha(await z.file(n)!.async('uint8array'))}  ${n}`));
  assert.equal(empreintes, attendu.join('\n') + '\n');
  assert.doesNotMatch(JSON.stringify(r.document.sections.at(-1)), INTERDITS);
  // contenu altéré ou illisible : pièce écartée, dite, absente de la table et de l'archive
  const altere = avecContenu.map((x, i) => (i === 0 ? { ...x, contenu: pdfFictif('autre contenu') } : { ...x, contenu: null }));
  const r2 = await assemblerDossierComplet(d, new Map(), altere, EDITE);
  assert.equal(r2.table.length, 0);
  assert.equal(r2.ecartees.length, 2);
  assert.match(r2.ecartees.join(' '), /« compromis\.pdf » : contenu différent de celui joint/);
  assert.match(r2.ecartees.join(' '), /« plan masse\.png » : contenu illisible/);
  assert.deepEqual(Object.keys((await JSZip.loadAsync(r2.octets)).files), [`${d.nomFichier}.pdf`, 'table-des-annexes.pdf', NOM_FICHIER_EMPREINTES]);
  // aucune pièce : l'archive porte quand même dossier + table (« Aucune pièce jointe »)
  const r3 = await assemblerDossierComplet(d, new Map(), [], EDITE);
  assert.equal(r3.nonJointes.length, 11);
  assert.match(textePdf(await (await JSZip.loadAsync(r3.octets)).file('table-des-annexes.pdf')!.async('uint8array')), /Aucune pi/);
});
