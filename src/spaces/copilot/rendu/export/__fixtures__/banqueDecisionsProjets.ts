// src/spaces/copilot/rendu/export/__fixtures__/banqueDecisionsProjets.ts
// BANQUE-DECISIONS-1 — projets FICTIFS et lecteurs de livrables (PDF, Word, classeur) partagés par banqueDecisions1.test.ts
// (forme) et les banqueDecision*.test.ts (une décision d'Albé par fichier : un « git revert » d'une décision retire son
// test sans toucher aux autres). Données FICTIVES uniquement (marché DVF « Ville-Moyenne », bilan = vraie sortie du moteur).
import JSZip from 'jszip';
import { Packer } from 'docx';
import ExcelJS from 'exceljs';
import { calculateChatBilan } from '../../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche } from '../../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from '../../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from '../donneesProjet.ts';
import type { DocumentExport } from '../documentExport.ts';
import { construirePdfDocument } from '../documentExportPdf.ts';
import { construireWordDocument } from '../documentExportWord.ts';
import { construireClasseurBilanTresorerie } from '../bilanTresorerieExcel.ts';

export const EDITE = '2026-12-11';
export const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
export const bilan = (e: Record<string, unknown> = ENTREE): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] });
export const Q: MessageProjet = { role: 'user', text: 'Prépare le dossier banque.' };
export const marche = (): MessageProjet => {
  const c = VILLE_MOYENNE_FICTIVE;
  const etude = construireEtudeMarche(villeMoyenneFictive(), { centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 72,
    commune: { insee: c.insee, nom: c.nom }, source: SOURCE_FICTIVE });
  return { role: 'assistant', text: 'Marché.', status: 'complete', createdAt: '2026-12-02T10:05:00Z', toolCalls: [{ id: 'm', name: 'get_dvf_comparables', status: 'success',
    output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: JSON.parse(JSON.stringify(etude)) } } }] };
};
/** Marché DVF FICTIF + bilan complet du moteur : base du prix non précisée (défaut [H]), écart à l'ancien au-delà du seuil. */
export const avecMarche = (): DonneesProjet => donneesProjetDepuisConversation([Q, marche(), bilan()]);
/** Pré-dossier : bilan sans prix de vente, sans titre ni parcelle. */
export const sansTitre = (): DonneesProjet => donneesProjetDepuisConversation([Q, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
/** Texte brut des pages du PDF (flux jsPDF non compressés, police standard WinAnsi). */
export const textePdf = (d: DocumentExport): string => { const pdf = construirePdfDocument(d); return Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n')).join('\n'); };
/** Texte du document Word (balises retirées). */
export const texteWord = async (d: DocumentExport): Promise<string> => (await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string')).replace(/<[^>]+>/g, ' ');
/** Texte de toutes les cellules du classeur écrit puis relu. */
export const texteClasseur = async (p: DonneesProjet, options = {}): Promise<string> => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await construireClasseurBilanTresorerie(p, EDITE, options).classeur.xlsx.writeBuffer() as ArrayBuffer);
  return wb.worksheets.flatMap((f) => { const o: string[] = []; f.eachRow((r) => r.eachCell((c) => { o.push(typeof c.value === 'string' ? c.value : JSON.stringify(c.value)); })); return o; }).join('\n');
};
