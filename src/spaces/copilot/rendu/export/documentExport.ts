// src/spaces/copilot/rendu/export/documentExport.ts
// =============================================================================
// DOSSIER-BANQUE-1 — Modèle GÉNÉRIQUE d'un document exporté (PDF, Word) : titre, sections, paragraphes, puces, tableaux,
// encadrés, emplacements de visuels. Les assembleurs PURS (dossierBanque.ts, brochure.ts) produisent ce modèle ; les
// rendus (documentExportPdf.ts, documentExportWord.ts) le mettent en page avec la mécanique et la charte de l'étude de
// marché (MARCHE-1 : jsPDF + jspdf-autotable, docx). Module PUR (testé par node --test).
// Règles de texte communes : une donnée absente s'écrit « non renseignée », jamais remplacée ; aucune source n'expose
// un nom de fichier ou d'outil interne (sourceLisible) ; le mot « conforme » n'est jamais écrit (sansConforme).
// =============================================================================
import type { RefMedia } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { dateFr, grouper } from './etudeMarcheDocument.ts';
import type { CouvertureDocument } from './couverture.ts';

export { dateFr, grouper };

export type ElementDocument =
  | { readonly type: 'paragraphe'; readonly texte: string; readonly ton?: 'normal' | 'discret' | 'italique' | 'fort' }
  | { readonly type: 'puces'; readonly items: readonly string[]; readonly discret?: boolean }
  | { readonly type: 'tableau'; readonly titre?: string; readonly tete: readonly string[]; readonly lignes: readonly (readonly string[])[]; readonly derniereLigneTotal?: boolean }
  | { readonly type: 'encadre'; readonly ton: 'alerte' | 'info'; readonly lignes: readonly string[] }
  /** Visuel du projet : `media` présent = fichier réel du projet (résolu à l'export) ; absent = emplacement prévu. */
  | { readonly type: 'visuel'; readonly id: string; readonly legende: string; readonly media: RefMedia | null };

export interface SectionDocument { readonly titre: string; readonly elements: readonly ElementDocument[] }

export interface DocumentExport {
  /** « Dossier de financement » ou « Brochure commerciale » (propriétés du fichier). */
  readonly sujet: string;
  readonly titre: string;
  readonly sousTitre: string;
  /** Lignes affichées sous le titre (statut, avertissements majeurs). */
  readonly bandeau: readonly string[];
  readonly sections: readonly SectionDocument[];
  /** Données manquantes signalées (aussi présentes dans une section du document). */
  readonly manques: readonly string[];
  readonly mention: string;
  readonly nomFichier: string;
  /** COUVERTURE-1 : page de couverture (dossier de financement) ; absente = pas de couverture. */
  readonly couverture?: CouvertureDocument;
}

/** Image résolue par l'exporteur du navigateur (jamais par les modules purs). */
export interface ImageResolue { readonly dataUrl: string; readonly format: 'JPEG' | 'PNG'; readonly largeur: number; readonly hauteur: number; readonly octets?: Uint8Array }

export const NON_RENSEIGNE = 'non renseignée';
export const eur = (n: number | null | undefined): string => (typeof n === 'number' && Number.isFinite(n) ? `${grouper(n)} €` : NON_RENSEIGNE);
export const m2 = (n: number | null | undefined, decimales = 0): string => (typeof n === 'number' && Number.isFinite(n) ? `${grouper(n, Number.isInteger(n) ? 0 : decimales || 1)} m²` : NON_RENSEIGNE);
export const pct = (n: number | null | undefined): string => (typeof n === 'number' && Number.isFinite(n) ? `${grouper(n, Number.isInteger(n) ? 0 : 1)} %` : NON_RENSEIGNE);
export const nombre = (n: number | null | undefined): string => (typeof n === 'number' && Number.isFinite(n) ? grouper(n, Number.isInteger(n) ? 0 : 2) : NON_RENSEIGNE);

/**
 * Source lisible par un tiers (banque, acquéreur) : retire les noms de fichiers, de constantes et d'outils internes,
 * garde la référence réglementaire et la marque [H]. « défaut du moteur (…) » → « valeur par défaut du bilan Mimmoza ».
 */
export function sourceLisible(brut: string | null | undefined): string {
  if (!brut || !brut.trim()) return 'source non précisée';
  let s = brut.trim();
  const h = /^\[H\]\s*/.test(s);
  s = s.replace(/^\[H\]\s*/, '');
  let parDefaut = false;
  const avant = s;
  // « défaut du moteur (Page.tsx, CONSTANTE cle (note (imbriquée))) » : la parenthèse entière.
  s = s.replace(/d[ée]faut du moteur\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/gi, () => { parDefaut = true; return ''; });
  s = s.replace(/d[ée]faut du moteur/gi, () => { parDefaut = true; return ''; });
  s = s.replace(/[;,]?\s*même valeur dans le front[^;]*/gi, '');
  s = s.replace(/\bcahier BILAN-\d+\b/g, 'cahier des charges du bilan');
  s = s.replace(/,?\s*d[ée]cision D\d+[^;,)]*/g, '');
  s = s.replace(/,?\s*int[ée]gration \d+/g, '');
  // Chemins et fichiers (src/…/x.ts, Page.tsx), constantes (DEFAULT_ASSUMPTIONS), identifiants snake_case ou de fonction.
  s = s.replace(/[\w./-]*\.(?:tsx?|mjs|cjs|js|json|md)\b(?:\s+[A-Z][A-Z0-9_]{3,}\b)?(?:\s+[a-z][A-Za-z0-9]+(?=[\s);,]|$))?/g, () => { parDefaut = true; return ''; });
  s = s.replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g, '');
  s = s.replace(/\b[a-z]+(?:_[a-z0-9]+)+\b/g, '');
  s = s.replace(/\b[a-z]+(?:-[a-z0-9]+)*-v\d+(?:\.\d+)*\b/g, '');
  s = s.replace(/\bAlb[ée]\b(?:\s*,)?/g, '');
  // Nettoyage de ponctuation, seulement là où un élément a été retiré (un texte intact est rendu tel quel).
  if (s !== avant) {
    for (let i = 0; i < 4; i++) {
      s = s.replace(/\(\s*[,;:]?\s*\)/g, '').replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\s+([,)])/g, '$1')
        .replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, '').replace(/\s{2,}/g, ' ');
    }
    s = s.replace(/^\((.*)\)$/, '$1').trim();
  }
  const base = parDefaut ? `valeur par défaut du bilan Mimmoza${s ? ` — ${s}` : ''}` : (s || 'source non précisée');
  return sansConforme(`${h ? '[H] ' : ''}${base}`);
}

/** Le document ne qualifie jamais un projet de « conforme » : le mot est remplacé (« avis conforme » → « accord »). */
export function sansConforme(t: string): string {
  return t.replace(/\bavis conformes?\b/gi, 'accord').replace(/\bnon[- ]conformes?\b/gi, 'à vérifier').replace(/\bconformes?\b/gi, 'à vérifier');
}

/** Tous les textes d'un document (contrôles des tests, recherche). */
export function textesDuDocument(d: DocumentExport): string[] {
  const t: string[] = [d.sujet, d.titre, d.sousTitre, ...d.bandeau, d.mention, ...d.manques];
  for (const s of d.sections) {
    t.push(s.titre);
    for (const e of s.elements) {
      if (e.type === 'paragraphe') t.push(e.texte);
      else if (e.type === 'puces') t.push(...e.items);
      else if (e.type === 'tableau') t.push(...(e.titre ? [e.titre] : []), ...e.tete, ...e.lignes.flat());
      else if (e.type === 'encadre') t.push(...e.lignes);
      else t.push(e.legende);
    }
  }
  return t;
}

export const nomFichierSur = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'projet';
