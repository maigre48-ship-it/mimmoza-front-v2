// src/spaces/copilot/rendu/export/exporterDossierProjet.ts
// DOSSIER-BANQUE-1 — téléchargement du dossier de financement ou de la brochure (PDF ou Word) depuis le chat. Généré
// DANS LE NAVIGATEUR, sans appel serveur de calcul ; les bibliothèques (jspdf, docx) ne sont chargées qu'au clic.
// Visuels : fichiers du projet (stockage Supabase, URL signée) lus et intégrés ; un visuel illisible garde son
// emplacement (aucune image de remplacement).
import type { RefMedia } from '@shared/conversation/blocs';
import { resoudreMediaSupabase } from '../medias';
import { brochureDepuisProjet, modeleBrochure, type ComplementsBrochure } from './brochure';
import type { DocumentExport, ImageResolue } from './documentExport';
import { dossierBanqueDepuisProjet } from './dossierBanque';
import { couvertureAvecOptionsBanque, couvertureDossierBanque, couvertureSansVisuel, ID_IMAGE_COUVERTURE, optionsCouvertureBanque, type CleIllustration } from './couverture';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet';
import { clePiecesConversation, complementsAvecContactDeclare, lirePiecesStockees } from './piecesDeclarees';
import type { DossierComplet } from './dossierComplet';
import { clePiecesJointesConversation, etatPiecesJointes, tableDesAnnexes, type PieceJointe, type StockagePiecesJointes } from './piecesJointes';
import type { OptionsFinancement } from './dossierBanqueFinancement';

export type NatureDocumentProjet = 'dossier_banque' | 'brochure';

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** BANQUE-PIECES-1 : stockage du navigateur, null s'il est indisponible (navigation privée stricte, hors navigateur). */
const stockageNavigateur = (): Storage | null => { try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; } };

/** Image du projet → JPEG ou PNG (redessinée sur un canevas si besoin, ex. WebP), avec ses dimensions. */
async function lireImage(media: RefMedia): Promise<ImageResolue | null> {
  const url = await resoudreMediaSupabase(media);
  return url ? lireImageUrl(url) : null;
}

/** COUVERTURE-1 : même lecture pour une URL déjà connue (illustration générique du dossier public du site). */
async function lireImageUrl(url: string): Promise<ImageResolue | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error('image')); img.src = url; });
    const largeur = Math.min(img.naturalWidth, 1800);
    const hauteur = Math.round((img.naturalHeight * largeur) / Math.max(1, img.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = largeur; canvas.height = hauteur;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, largeur, hauteur);
    ctx.drawImage(img, 0, 0, largeur, hauteur);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const binaire = atob(dataUrl.split(',')[1] ?? '');
    const octets = new Uint8Array(binaire.length);
    for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
    return { dataUrl, format: 'JPEG', largeur, hauteur, octets };
  } catch {
    return null;
  }
}

async function imagesDu(d: DocumentExport): Promise<Map<string, ImageResolue>> {
  const res = new Map<string, ImageResolue>();
  const visuels = d.sections.flatMap((s) => s.elements).filter((e): e is Extract<typeof e, { type: 'visuel' }> => e.type === 'visuel' && e.media !== null);
  await Promise.all(visuels.map(async (v) => { const i = await lireImage(v.media!); if (i) res.set(v.id, i); }));
  return res;
}

/**
 * Construit le document depuis la conversation (jusqu'au message affiché) et le télécharge. BROCHURE-2 : la brochure
 * est mise en page par brochurePdf.ts / brochureWord.ts (version publique, rubriques vides masquées) avec les
 * compléments saisis par l'utilisateur ; le DocumentExport renvoyé porte la liste des manques pour l'interface.
 */
/** INTEGRATION-11 : illustration de couverture choisie par l'utilisateur (null = automatique ; sans effet si le projet a un visuel). */
/**
 * BANQUE-RACCORD-1 (BANQUE-FORME-1 § 6) : `sansIllustration` — dossier banque sans visuel réel : couverture sans
 * illustration générique. Par défaut : vrai quand l'utilisateur n'a CHOISI aucune illustration (liste « Automatique ») ;
 * une illustration choisie dans la liste reste imprimée, avec sa mention.
 */
export interface OptionsExportDossier { readonly illustration?: CleIllustration | null; readonly sansIllustration?: boolean }

/**
 * BANQUE-INTEGRATION-3 (raccord BANQUE-PJ-1 § 6.2) : table des annexes des pièces JOINTES de la conversation, pour qu'elle
 * figure aussi dans le PDF simple et le Word. Aucune pièce jointe (ou stockage illisible) : null, dossier inchangé.
 */
const annexesDesPieces = (pj: readonly PieceJointe[]): OptionsFinancement['annexesJointes'] =>
  (pj.length ? { table: tableDesAnnexes(pj), nonJointes: etatPiecesJointes(pj).nonJointes } : null);

async function stockagePiecesJointes(stockage?: StockagePiecesJointes): Promise<StockagePiecesJointes> {
  return stockage ?? (await (await import('./piecesJointesIndexedDb')).stockagePiecesJointesNavigateur()).stockage;
}

async function piecesJointesListees(messages: readonly MessageProjet[], stockage?: StockagePiecesJointes): Promise<PieceJointe[]> {
  try { return await (await stockagePiecesJointes(stockage)).lister(clePiecesJointesConversation(messages)); } catch { return []; }
}

/** BANQUE-PJ-1 : préparation commune (document, images, compléments) de l'export simple et du « Dossier complet ». */
async function preparerDocument(nature: NatureDocumentProjet, messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure, options: OptionsExportDossier, annexesJointes: OptionsFinancement['annexesJointes'] = null) {
  const donnees = donneesProjetDepuisConversation(messages);
  const edite = new Date().toISOString().slice(0, 10);
  // BANQUE-PIECES-1 : pièces déclarées de CETTE conversation (stockage du navigateur, écrit par « Compléter le dossier
  // banque ») ; la brochure n'en reprend que le contact, et seulement si elle n'a pas déjà le sien.
  const pieces = lirePiecesStockees(stockageNavigateur(), clePiecesConversation(messages));
  const complements = complementsAvecContactDeclare(complementsSaisis, pieces);
  // BANQUE-INTEGRATION-3 : avec des pièces jointes, la table des annexes entre dans le dossier (option `annexesJointes`) ;
  // sans pièce jointe, appel inchangé (dossier identique à BANQUE-PIECES-1).
  let d = nature !== 'dossier_banque' ? brochureDepuisProjet(donnees, edite, complements)
    : annexesJointes ? dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null, annexesJointes })
    : dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null });
  const images = await imagesDu(d);
  // COUVERTURE-1 : visuel réel du projet, sinon (ou s'il est illisible) illustration générique AVEC sa mention.
  if (d.couverture) {
    let c = couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null });
    // BANQUE-RACCORD-1 : porteur = société de promotion DÉCLARÉE, à défaut SCCV ; sans visuel réel ni illustration choisie,
    // couverture sans illustration générique. (`d.couverture` n'existe que pour le dossier banque : brochure inchangée.)
    if (nature === 'dossier_banque') c = couvertureAvecOptionsBanque(c, optionsCouvertureBanque(pieces, options.illustration, options.sansIllustration));
    let img = c.image.source === 'projet' ? await lireImage(c.image.media) : null;
    if (!img) { c = couvertureSansVisuel(c); img = c.image.source === 'illustration' ? await lireImageUrl(c.image.chemin) : null; }
    if (img) images.set(ID_IMAGE_COUVERTURE, img);
    // BANQUE-INTEGRATION-3 (raccord BANQUE-FICHE-1 n° 1) : la couverture reconstruite garde le titre du document
    // (« Pré-dossier de financement » pour un projet insuffisant), à l'export simple comme au « Dossier complet ».
    d = { ...d, couverture: { ...c, titre: d.couverture.titre } };
  }
  return { d, images, donnees, edite, complements, pieces };
}

export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure = {}, options: OptionsExportDossier = {}): Promise<DocumentExport> {
  const annexesJointes = nature === 'dossier_banque' ? annexesDesPieces(await piecesJointesListees(messages)) : null;
  const { d, images, donnees, edite, complements } = await preparerDocument(nature, messages, complementsSaisis, options, annexesJointes);
  if (nature === 'brochure') {
    const m = modeleBrochure(donnees, edite, complements);
    if (format === 'pdf') {
      const { construirePdfBrochure } = await import('./brochurePdf');
      telecharger(construirePdfBrochure(m, images).output('blob'), `${m.nomFichier}.pdf`);
      return d;
    }
    const [{ construireWordBrochure }, { Packer }] = await Promise.all([import('./brochureWord'), import('docx')]);
    telecharger(await Packer.toBlob(construireWordBrochure(m, images)), `${m.nomFichier}.docx`);
    return d;
  }
  if (format === 'pdf') {
    const { construirePdfDocument } = await import('./documentExportPdf');
    telecharger(construirePdfDocument(d, images).output('blob'), `${d.nomFichier}.pdf`);
    return d;
  }
  const [{ construireWordDocument }, { Packer }] = await Promise.all([import('./documentExportWord'), import('docx')]);
  telecharger(await Packer.toBlob(construireWordDocument(d, images)), `${d.nomFichier}.docx`);
  return d;
}

/**
 * BANQUE-PJ-1 — « Dossier complet (.zip) » : dossier de financement en PDF terminé par sa table des annexes, table des
 * annexes en PDF, pièces jointes de CETTE conversation telles quelles (stockage du navigateur) et empreintes SHA-256.
 * Pas de PDF unique : la fusion demanderait pdf-lib, non installé (décision d'Albé, journal BANQUE-PJ-1). `stockage` :
 * celui du composant (repli en mémoire compris) ; par défaut, le stockage du navigateur.
 */
export async function exporterDossierComplet(messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure = {}, options: OptionsExportDossier = {}, stockage?: StockagePiecesJointes): Promise<DossierComplet> {
  const s = await stockagePiecesJointes(stockage);
  const conversation = clePiecesJointesConversation(messages);
  const pj = await s.lister(conversation);
  // La table du dossier est remplacée par assemblerDossierComplet par celle des pièces effectivement remises.
  const { d, images, edite, donnees, pieces } = await preparerDocument('dossier_banque', messages, complementsSaisis, options, annexesDesPieces(pj));
  const avecContenu = await Promise.all(pj.map(async (piece) => ({ piece, contenu: await s.lireContenu(conversation, piece.id).catch(() => null) })));
  // BANQUE-INTEGRATION-3 (raccord BANQUE-TABLEUR-1 § 10) : le classeur Excel part avec le dossier (mêmes données et pièces).
  const [{ assemblerDossierComplet }, { construireClasseurBilanTresorerie, nomFichierBilanTresorerie }] = await Promise.all([import('./dossierComplet'), import('./bilanTresorerieExcel')]);
  const { classeur } = construireClasseurBilanTresorerie(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null });
  const octetsClasseur = new Uint8Array(await classeur.xlsx.writeBuffer() as ArrayBuffer);
  const r = await assemblerDossierComplet(d, images, avecContenu, edite, new Date(), { classeur: { nom: nomFichierBilanTresorerie(donnees, edite), octets: octetsClasseur } });
  const copie = new Uint8Array(r.octets.byteLength); copie.set(r.octets);
  telecharger(new Blob([copie.buffer], { type: 'application/zip' }), r.nomFichier);
  return r;
}
