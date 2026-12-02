// src/spaces/copilot/rendu/export/exporterEtudeMarche.ts
// MARCHE-1 — téléchargement de l'étude de marché (PDF ou Word) depuis le composant du chat. Généré DANS LE NAVIGATEUR,
// sans appel serveur ; les bibliothèques (jspdf, docx) ne sont chargées qu'au clic.
import type { BlocEtudeMarche } from '@shared/conversation/blocs';
import { documentDepuisBloc } from './etudeMarcheDocument';

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function exporterEtudeMarche(format: 'pdf' | 'docx', bloc: BlocEtudeMarche): Promise<void> {
  const d = documentDepuisBloc(bloc, new Date().toISOString().slice(0, 10));
  if (format === 'pdf') {
    const { construirePdfEtudeMarche } = await import('./etudeMarchePdf');
    telecharger(construirePdfEtudeMarche(d).output('blob'), `${d.nomFichier}.pdf`);
    return;
  }
  const [{ construireWordEtudeMarche }, { Packer }] = await Promise.all([import('./etudeMarcheWord'), import('docx')]);
  telecharger(await Packer.toBlob(construireWordEtudeMarche(d)), `${d.nomFichier}.docx`);
}
