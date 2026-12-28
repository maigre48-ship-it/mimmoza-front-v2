// supabase/functions/_shared/permis/pagesPermis.ts — M10-M19-PERMIS-1 (18/12/2026)
// =============================================================================
// Pages SVG (A4, millimètres) du dossier préparatoire au permis (M19) et du contrôle PMR (M10), dans le vocabulaire
// fermé que _shared/fichiers/pdfPlanches.ts sait mettre en PDF vectoriel (rect, line, text, g, title). Module PUR et
// déterministe : même entrée → mêmes pages. Utilisé par mission-plans-v1 seulement (aucun poids pour copilot-chat).
//   · pagesTexte : mise en page de paragraphes (titres, texte, puces, lignes « libellé : valeur ») avec coupure aux
//     mots selon les métriques Helvetica et passage à la page ;
//   · coupeDePrincipe : coupe schématique (terrain supposé plat, niveaux à la hauteur d'étage de référence, hauteur à
//     l'égout, hauteur maximale — lue ou plafond calculé, selon le libellé passé — en pointillé) — brouillon de la pièce PC3, jamais une coupe cotée d'architecte.
// =============================================================================

import { enWinAnsi, largeurTexte } from '../fichiers/pdfPlanches.ts';

export const A4 = { l: 210, h: 297 } as const;
const MARGE = 15;
const HAUT = 20;
const BAS = 280;

export type StyleLigne = 'titre' | 'sous_titre' | 'texte' | 'puce' | 'petit' | 'alerte';
export interface Paragraphe { readonly style: StyleLigne; readonly texte: string }

const STYLES: Readonly<Record<StyleLigne, { taille: number; gras: boolean; couleur: string; avant: number; retrait: number }>> = {
  titre: { taille: 5.2, gras: true, couleur: '#1b2a41', avant: 2, retrait: 0 },
  sous_titre: { taille: 3.8, gras: true, couleur: '#1b2a41', avant: 4, retrait: 0 },
  texte: { taille: 3.1, gras: false, couleur: '#222222', avant: 1.2, retrait: 0 },
  puce: { taille: 3.0, gras: false, couleur: '#222222', avant: 0.8, retrait: 4 },
  petit: { taille: 2.6, gras: false, couleur: '#555555', avant: 1, retrait: 0 },
  alerte: { taille: 3.1, gras: true, couleur: '#b0001f', avant: 1.2, retrait: 0 },
};

const echappe = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v: number) => String(Math.round(v * 100) / 100);

/** Coupe un texte en lignes de largeur ≤ `largeurMm` (métriques Helvetica). Un mot trop long est coupé net. */
export function couperLignes(texte: string, tailleMm: number, largeurMm: number, gras = false): string[] {
  const mots = texte.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const larg = (s: string) => largeurTexte(enWinAnsi(s), gras) * tailleMm;
  const out: string[] = [];
  let cour = '';
  for (let mot of mots) {
    while (larg(mot) > largeurMm && mot.length > 1) {
      let k = mot.length - 1;
      while (k > 1 && larg(mot.slice(0, k)) > largeurMm) k--;
      if (cour) { out.push(cour); cour = ''; }
      out.push(mot.slice(0, k));
      mot = mot.slice(k);
    }
    const essai = cour ? `${cour} ${mot}` : mot;
    if (larg(essai) <= largeurMm) cour = essai;
    else { out.push(cour); cour = mot; }
  }
  if (cour) out.push(cour);
  return out;
}

const enTete = (titre: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${A4.l}mm" height="${A4.h}mm" viewBox="0 0 ${A4.l} ${A4.h}"><title>${echappe(titre)}</title><rect x="0" y="0" width="${A4.l}" height="${A4.h}" fill="#ffffff"/>`;
const piedDePage = (pied: string, n: number) =>
  `<line x1="${MARGE}" y1="286" x2="${A4.l - MARGE}" y2="286" stroke="#999999" stroke-width="0.2"/>`
  + `<text x="${MARGE}" y="290" font-size="2.3" fill="#555555">${echappe(pied)}</text>`
  + `<text x="${A4.l - MARGE}" y="290" font-size="2.3" fill="#555555" text-anchor="end">${n}</text>`;

/** Paragraphes → pages A4 (SVG). `premierNumero` : numéro de la première page. */
export function pagesTexte(paragraphes: readonly Paragraphe[], o: { readonly titre: string; readonly pied: string; readonly premierNumero?: number }): string[] {
  const pages: string[] = [];
  let corps = '', y = HAUT;
  const finir = () => { pages.push(`${enTete(o.titre)}${corps}${piedDePage(o.pied, (o.premierNumero ?? 1) + pages.length)}</svg>`); corps = ''; y = HAUT; };
  for (const p of paragraphes) {
    const st = STYLES[p.style];
    const largeur = A4.l - 2 * MARGE - st.retrait;
    const lignes = couperLignes(p.texte, st.taille, largeur, st.gras);
    const hl = st.taille * 1.35;
    // Un titre ne reste pas seul en bas de page.
    const besoin = st.avant + hl * (p.style === 'titre' || p.style === 'sous_titre' ? 3 : 1);
    if (y + besoin > BAS && y > HAUT) finir();
    y += st.avant;
    lignes.forEach((l, i) => {
      if (y + hl > BAS) finir();
      y += hl;
      if (p.style === 'puce' && i === 0) corps += `<text x="${n2(MARGE + 1)}" y="${n2(y)}" font-size="${st.taille}" fill="${st.couleur}">•</text>`;
      corps += `<text x="${n2(MARGE + st.retrait)}" y="${n2(y)}" font-size="${st.taille}"${st.gras ? ' font-weight="bold"' : ''} fill="${st.couleur}">${echappe(l)}</text>`;
    });
    if (p.style === 'titre') { y += 1.5; corps += `<line x1="${MARGE}" y1="${n2(y)}" x2="${A4.l - MARGE}" y2="${n2(y)}" stroke="#1b2a41" stroke-width="0.35"/>`; }
  }
  if (corps || !pages.length) finir();
  return pages;
}

export interface EntreeCoupe {
  readonly titre: string;
  /** Altitudes (m) et hauteurs d'étage des niveaux, du RDC au dernier. */
  readonly niveaux: readonly { readonly libelle: string; readonly altitude_m: number; readonly hauteur_etage_m: number }[];
  /** Profondeur du bâtiment dans la coupe (m). */
  readonly profondeur_m: number;
  readonly hauteur_max_plu_m: number | null;
  /**
   * TEXTES-PERMIS-1 : libellé de la ligne de hauteur maximale (même position : `hauteur_max_plu_m`). Absent : libellé
   * d'avant (« hauteur maximale lue au PLU : … »), réservé à une valeur LUE ; un plafond calculé passe son propre libellé.
   */
  readonly libelle_hauteur_max?: string;
  readonly pied: string;
  readonly numero: number;
}

/** Coupe de principe (brouillon de PC3), A4 paysage, échelle 1/100 ou 1/200 selon la hauteur. */
export function coupeDePrincipe(e: EntreeCoupe): string {
  const L = 297, H = 210;
  const hautBat = e.niveaux.length ? Math.max(...e.niveaux.map((n) => n.altitude_m + n.hauteur_etage_m)) : 0;
  const hMax = Math.max(hautBat, e.hauteur_max_plu_m ?? 0) + 2;
  const largeurM = e.profondeur_m + 16;
  const echelle = [100, 200, 500].find((x) => (hMax * 1000) / x <= 140 && (largeurM * 1000) / x <= 240) ?? 500;
  const k = 1000 / echelle; // mm de papier par mètre
  const sol = 175, x0 = (L - e.profondeur_m * k) / 2, x1 = x0 + e.profondeur_m * k;
  const Y = (m: number) => sol - m * k;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${L}mm" height="${H}mm" viewBox="0 0 ${L} ${H}"><title>${echappe(e.titre)}</title><rect x="0" y="0" width="${L}" height="${H}" fill="#ffffff"/>`;
  s += `<text x="15" y="20" font-size="5" font-weight="bold" fill="#1b2a41">${echappe('PC3 — Coupe de principe (brouillon)')}</text>`;
  s += `<text x="15" y="26" font-size="2.8" fill="#333333">${echappe(`${e.titre.slice(0, 110)} — échelle 1/${echelle} (imprimer à 100 %)`)}</text>`;
  // Terrain supposé plat.
  s += `<line x1="15" y1="${sol}" x2="${L - 15}" y2="${sol}" stroke="#5b4636" stroke-width="0.6"/>`;
  for (let x = 17; x < L - 15; x += 4) s += `<line x1="${x}" y1="${sol}" x2="${x - 3}" y2="${sol + 3}" stroke="#8a7560" stroke-width="0.2"/>`;
  s += `<text x="${L - 15}" y="${sol + 7}" font-size="2.4" fill="#5b4636" text-anchor="end">${echappe('terrain naturel supposé plat (altimétrie non relevée)')}</text>`;
  // Niveaux.
  for (const n of e.niveaux) {
    s += `<rect x="${n2(x0)}" y="${n2(Y(n.altitude_m + n.hauteur_etage_m))}" width="${n2(x1 - x0)}" height="${n2(n.hauteur_etage_m * k)}" fill="#eef2f7" stroke="#1d1d1d" stroke-width="0.4"/>`;
    s += `<rect x="${n2(x0)}" y="${n2(Y(n.altitude_m + n.hauteur_etage_m) - 0.25 * k / 2)}" width="${n2(x1 - x0)}" height="${n2(Math.max(0.6, 0.25 * k / 2))}" fill="#7a7a7a"/>`;
    s += `<text x="${n2(x0 + 2)}" y="${n2(Y(n.altitude_m + n.hauteur_etage_m / 2) + 1)}" font-size="2.6" fill="#1d1d1d">${echappe(n.libelle)}</text>`;
    s += `<text x="${n2(x0 - 3)}" y="${n2(Y(n.altitude_m) + 1)}" font-size="2.2" fill="#333333" text-anchor="end">${echappe(`+${n.altitude_m.toFixed(2).replace('.', ',')} m`)}</text>`;
  }
  // Hauteur à l'égout.
  const xc = x1 + 8;
  s += `<line x1="${n2(xc)}" y1="${sol}" x2="${n2(xc)}" y2="${n2(Y(hautBat))}" stroke="#333333" stroke-width="0.25"/>`;
  s += `<line x1="${n2(xc - 1.5)}" y1="${n2(Y(hautBat))}" x2="${n2(xc + 1.5)}" y2="${n2(Y(hautBat))}" stroke="#333333" stroke-width="0.3"/>`;
  s += `<text x="${n2(xc + 2)}" y="${n2((sol + Y(hautBat)) / 2)}" font-size="2.6" fill="#1d1d1d">${echappe(`${hautBat.toFixed(2).replace('.', ',')} m à l’égout`)}</text>`;
  if (e.hauteur_max_plu_m !== null) {
    const yp = Y(e.hauteur_max_plu_m);
    s += `<line x1="${n2(x0 - 20)}" y1="${n2(yp)}" x2="${n2(x1 + 40)}" y2="${n2(yp)}" stroke="#b0001f" stroke-width="0.3" stroke-dasharray="2 1.2"/>`;
    s += `<text x="${n2(x1 + 40)}" y="${n2(yp - 1.2)}" font-size="2.6" fill="#b0001f" text-anchor="end">${echappe(e.libelle_hauteur_max ?? `hauteur maximale lue au PLU : ${e.hauteur_max_plu_m.toFixed(2).replace('.', ',')} m`)}</text>`;
  }
  s += `<text x="${n2((x0 + x1) / 2)}" y="${sol + 7}" font-size="2.4" fill="#333333" text-anchor="middle">${echappe(`profondeur ${e.profondeur_m.toFixed(2).replace('.', ',')} m`)}</text>`;
  s += `<text x="15" y="192" font-size="2.4" fill="#555555">${echappe('Coupe schématique tirée des plans de principe : hauteur d’étage de référence, toiture et profil du terrain non dessinés. Brouillon à reprendre par l’architecte (profil du terrain naturel et fini, implantation altimétrique).')}</text>`;
  s += `<line x1="15" y1="199" x2="${L - 15}" y2="199" stroke="#999999" stroke-width="0.2"/><text x="15" y="203" font-size="2.3" fill="#555555">${echappe(e.pied)}</text><text x="${L - 15}" y="203" font-size="2.3" fill="#555555" text-anchor="end">${e.numero}</text>`;
  return `${s}</svg>`;
}
