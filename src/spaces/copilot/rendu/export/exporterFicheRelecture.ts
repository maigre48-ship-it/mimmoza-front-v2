// src/spaces/copilot/rendu/export/exporterFicheRelecture.ts
// FICHE-DOCUMENT-1 — téléchargement de la fiche de relecture (PDF ou Word) depuis le résumé du fil. Généré DANS LE
// NAVIGATEUR à partir du texte de la fiche déjà reçu, sans appel serveur ; jspdf / docx chargés seulement au clic.
import { documentFiche, type FicheLue } from './ficheRelectureDocument';

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Date locale du jour, AAAA-MM-JJ. */
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function exporterFicheRelecture(format: 'pdf' | 'docx', fiche: FicheLue): Promise<void> {
  const d = documentFiche(fiche, aujourdhui());
  if (format === 'pdf') {
    const { construirePdfDocument } = await import('./documentExportPdf');
    telecharger(construirePdfDocument(d).output('blob'), `${d.nomFichier}.pdf`);
    return;
  }
  const [{ construireWordDocument }, { Packer }] = await Promise.all([import('./documentExportWord'), import('docx')]);
  telecharger(await Packer.toBlob(construireWordDocument(d)), `${d.nomFichier}.docx`);
}
