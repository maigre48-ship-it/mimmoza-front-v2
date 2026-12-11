// src/spaces/copilot/rendu/export/exporterBilanTresorerie.ts
// BANQUE-TABLEUR-1 — téléchargement du classeur « Dossier banque — bilan et trésorerie » (Excel) depuis le chat. Généré
// DANS LE NAVIGATEUR, sans appel serveur ; exceljs n'est chargé qu'au clic (import dynamique depuis DocumentsProjet.tsx).
// Mêmes données que le dossier PDF / Word : conversation + pièces déclarées (date prévue de démarrage des travaux).
import { construireClasseurBilanTresorerie, nomFichierBilanTresorerie } from './bilanTresorerieExcel';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet';
import { clePiecesConversation, lirePiecesStockees } from './piecesDeclarees';

const TYPE_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const stockageNavigateur = (): Storage | null => { try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; } };

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Construit le classeur et le télécharge ; renvoie le motif si la trésorerie n'a pas pu être reprise (null sinon). */
export async function exporterBilanTresorerie(messages: readonly MessageProjet[]): Promise<{ readonly tresorerieIndisponible: string | null }> {
  const donnees = donneesProjetDepuisConversation(messages);
  const edite = new Date().toISOString().slice(0, 10);
  const pieces = lirePiecesStockees(stockageNavigateur(), clePiecesConversation(messages));
  const { classeur, tresorerie } = construireClasseurBilanTresorerie(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null });
  const buffer = await classeur.xlsx.writeBuffer();
  telecharger(new Blob([new Uint8Array(buffer as ArrayBuffer)], { type: TYPE_XLSX }), nomFichierBilanTresorerie(donnees, edite));
  return { tresorerieIndisponible: tresorerie.etat === 'ok' ? null : tresorerie.motif };
}
