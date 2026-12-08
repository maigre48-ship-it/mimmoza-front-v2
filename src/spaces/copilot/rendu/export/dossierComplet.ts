// src/spaces/copilot/rendu/export/dossierComplet.ts
// BANQUE-PJ-1 — « Dossier complet (.zip) » : le dossier de financement en PDF (terminé par sa table des annexes), la
// table des annexes en PDF séparé, chaque pièce jointe SANS modification (« annexe-NN-… ») et « empreintes-sha256.txt ».
// Pourquoi une archive et pas un PDF unique : fusionner des PDF demande une bibliothèque de lecture/écriture de PDF
// (pdf-lib) qui n'est pas installée ; jspdf ne sait qu'écrire, pdfjs-dist ne sait que lire (une fusion par
// rastérisation des pages rendrait des pièces floues, lourdes, au texte non sélectionnable et d'empreinte différente).
// Décision laissée à Albé (journal BANQUE-PJ-1). Aucun appel réseau : tout est fait dans le navigateur.
import { archiveZip, type EntreeZip } from './archiveZip';
import type { DocumentExport, ImageResolue } from './documentExport';
import { construirePdfDocument } from './documentExportPdf';
import {
  documentTableDesAnnexes, empreinteSha256, etatPiecesJointes, sectionTableDesAnnexes, tableDesAnnexes, texteEmpreintes, TITRE_SECTION_PIECES_JOINTES,
  type LigneAnnexe, type PieceJointe,
} from './piecesJointes';

/** Pièce et son contenu relu dans le stockage (null = illisible). */
export interface PieceAvecContenu { readonly piece: PieceJointe; readonly contenu: Uint8Array | null }

export interface DossierComplet {
  readonly nomFichier: string;
  readonly octets: Uint8Array;
  /** Dossier augmenté de sa table des annexes (tel qu'imprimé dans le PDF de l'archive). */
  readonly document: DocumentExport;
  readonly table: readonly LigneAnnexe[];
  /** Pièces écartées, avec la raison (contenu illisible ou modifié depuis l'ajout) — à dire à l'écran. */
  readonly ecartees: readonly string[];
  readonly nonJointes: readonly string[];
}

export const NOM_FICHIER_EMPREINTES = 'empreintes-sha256.txt';

/**
 * BANQUE-INTEGRATION-3 (raccord BANQUE-TABLEUR-1 § 10) : fichiers produits par Mimmoza à joindre à l'archive en plus du
 * dossier — aujourd'hui le classeur Excel « Dossier banque — bilan et trésorerie », placé après la table des annexes et
 * compté dans les empreintes. Absent : archive inchangée.
 */
export interface OptionsDossierComplet { readonly classeur?: { readonly nom: string; readonly octets: Uint8Array } | null }
const octetsPdf = (d: DocumentExport, images: ReadonlyMap<string, ImageResolue>): Uint8Array => new Uint8Array(construirePdfDocument(d, images).output('arraybuffer'));

/**
 * Assemble l'archive. Une pièce dont le contenu est absent ou dont l'empreinte ne correspond plus est ÉCARTÉE et
 * signalée (jamais remise en silence). La table des annexes ne liste que les pièces effectivement remises.
 */
export async function assemblerDossierComplet(d: DocumentExport, images: ReadonlyMap<string, ImageResolue>, pieces: readonly PieceAvecContenu[], editeLe: string, date: Date = new Date(), options: OptionsDossierComplet = {}): Promise<DossierComplet> {
  const remises: { piece: PieceJointe; contenu: Uint8Array }[] = [];
  const ecartees: string[] = [];
  for (const { piece, contenu } of pieces) {
    if (!contenu) { ecartees.push(`« ${piece.nom} » : contenu illisible dans ce navigateur, pièce non remise.`); continue; }
    if ((await empreinteSha256(contenu)) !== piece.empreinteSha256) { ecartees.push(`« ${piece.nom} » : contenu différent de celui joint (empreinte), pièce non remise.`); continue; }
    remises.push({ piece, contenu });
  }
  const table = tableDesAnnexes(remises.map((r) => r.piece));
  const nonJointes = etatPiecesJointes(remises.map((r) => r.piece)).nonJointes;
  // BANQUE-INTEGRATION-3 : le dossier porte déjà sa table des annexes (option `annexesJointes` de dossierBanque.ts) →
  // elle est REMPLACÉE, à la même place, par celle des pièces effectivement remises ; sinon ajoutée en dernier (et au sommaire).
  const section = sectionTableDesAnnexes(table, nonJointes);
  const deja = d.sections.findIndex((x) => x.titre === TITRE_SECTION_PIECES_JOINTES);
  const document: DocumentExport = deja >= 0
    ? { ...d, sections: d.sections.map((x, i) => (i === deja ? section : x)) }
    : { ...d, sections: [...d.sections, section], ...(d.sommaire ? { sommaire: [...d.sommaire, TITRE_SECTION_PIECES_JOINTES] } : {}) };
  const nomDossier = `${d.nomFichier}.pdf`;
  const entrees: EntreeZip[] = [
    { nom: nomDossier, octets: octetsPdf(document, images) },
    { nom: 'table-des-annexes.pdf', octets: octetsPdf(documentTableDesAnnexes(table, nonJointes, d.titre, editeLe), new Map()) },
    ...(options.classeur ? [{ nom: options.classeur.nom, octets: options.classeur.octets }] : []),
  ];
  const contenuDe = new Map(remises.map((r) => [r.piece.id, r.contenu]));
  for (const l of table) entrees.push({ nom: l.nomArchive, octets: contenuDe.get(l.id)! });
  const empreintes = await Promise.all(entrees.map(async (e) => ({ nom: e.nom, empreinteSha256: await empreinteSha256(e.octets) })));
  entrees.push({ nom: NOM_FICHIER_EMPREINTES, octets: new TextEncoder().encode(texteEmpreintes(empreintes)) });
  return { nomFichier: `${d.nomFichier}-dossier-complet.zip`, octets: archiveZip(entrees, date), document, table, ecartees, nonJointes };
}

