// supabase/functions/_shared/urbanisme/reglesBase.ts
// =============================================================================
// Partie de regles.ts atteinte par copilot-chat (via chiffres.ts) : définitions des règles, découpe des pages en
// tronçons d'article, phrases. Déplacée TELLE QUELLE de regles.ts (allègement de copilot-chat, piste 1, 14/12) ;
// regles.ts l'importe et la réexporte : rien ne change pour ses autres lecteurs. Module PUR.
// =============================================================================
import { couper } from '../texte/client.ts';
import type { CleRegle, PageLue, RegleExtraite, Theme } from './regles.ts';

export const DEFINITIONS_REGLES: ReadonlyArray<{ cle: CleRegle; libelle: string; unite: string; theme: Theme; sens: 'max' | 'min' }> = [
  { cle: 'hauteur_max_m', libelle: 'Hauteur maximale', unite: 'm', theme: 'hauteur', sens: 'max' },
  { cle: 'niveaux_max', libelle: 'Nombre de niveaux maximal', unite: 'niveaux', theme: 'hauteur', sens: 'max' },
  { cle: 'emprise_sol_max_pct', libelle: 'Emprise au sol maximale', unite: '%', theme: 'emprise', sens: 'max' },
  { cle: 'recul_voie_m', libelle: 'Recul par rapport aux voies et emprises publiques', unite: 'm', theme: 'voies', sens: 'min' },
  { cle: 'recul_limites_m', libelle: 'Retrait par rapport aux limites séparatives', unite: 'm', theme: 'limites', sens: 'min' },
  { cle: 'pleine_terre_min_pct', libelle: 'Pleine terre minimale', unite: '%', theme: 'espaces', sens: 'min' },
  { cle: 'stationnement_par_logement', libelle: 'Stationnement (places par logement)', unite: 'places/logement', theme: 'stationnement', sens: 'min' },
];

export const DEF = new Map(DEFINITIONS_REGLES.map((d) => [d.cle, d]));

// ── Articles et thèmes ────────────────────────────────────────────────────────

export const RE_ARTICLE = /(?:^|[\s.;:])(?:ARTICLE|Article|ART\.?|Art\.)\s+((?:[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})\s*[-–.]?\s*)?(\d{1,2}(?:\s*[.-]\s*\d{1,2}){0,2})\b/g;

export const NUMEROTATION_R123_9: Record<number, Theme> = { 6: 'voies', 7: 'limites', 8: 'interbat', 9: 'emprise', 10: 'hauteur', 12: 'stationnement', 13: 'espaces' };

/** Thème d'un titre (texte qui suit « Article UC 10 », ou en-tête de fiche). */
export function themeDuTitre(titre: string): Theme | null {
  const t = titre.toLowerCase();
  // URBA-3 : « Clôtures en limite séparative », « Saillies » (Paris UG.2.1.6, UG.2.1.7) ne sont pas des règles d'implantation.
  if (/^\s*(?:cl[ôo]tures?|saillies?|devantures?)/.test(t)) return null;
  if (/hauteur/.test(t)) return 'hauteur';
  if (/emprise au sol/.test(t)) return 'emprise';
  if (/(?:voies|emprises) (?:et emprises )?publiques|alignement|par rapport aux voies/.test(t)) return 'voies';
  if (/limites? s[ée]paratives?/.test(t)) return 'limites';
  if (/m[êe]me (?:propri[ée]t[ée]|terrain|unit[ée] fonci[èe]re)|les unes par rapport aux autres/.test(t)) return 'interbat';
  if (/stationnement/.test(t)) return 'stationnement';
  if (/espaces? libres|pleine terre|\bplantations|espaces? verts|biotope|nature en ville/.test(t)) return 'espaces';
  return null;
}

export interface Troncon { page: number; article: string | null; theme: Theme | null; origine: RegleExtraite['theme_origine']; texte: string; /** URBA-3 : sous-section « Règles alternatives ». */ alternatif?: boolean }

/**
 * URBA-3 — règlements « modernisés » (après 2016) sans « Article » : sections numérotées « 2.5 - Hauteur des
 * constructions », « CHAPITRE 3 - LA NATURE EN VILLE » (PLU-H de la Métropole de Lyon). Seul un titre qui donne un
 * THÈME ouvre un tronçon ; une sous-section sans thème (« 2.2.1 - Règle générale ») garde celui de sa section ; une
 * section de premier ou deuxième niveau sans thème (« 2.3 - … », « CHAPITRE 4 - … ») le referme.
 */
export const RE_SECTION = /(?:^|\n)[ \t]*(?:(CHAPITRE\s+\d{1,2})|(\d{1,2}(?:\.\d{1,2}){1,3}))[ \t]*[-–—][ \t]*([^\n]{3,140})|(?:^|\n)[ \t]*([1-9]?(?:AU|U|A|N)[A-Za-z]{0,5}\.\d{1,2}(?:\.\d{1,2}){0,3})\.?[ \t]+([A-ZÀ-ÝÉ][^\n]{3,140})|(?:^|\n)[ \t]*(\d{1,2})°[ \t]+([A-ZÀ-ÝÉ][^\n]{3,140})/g;

/** Découpe les pages en tronçons d'article, chacun avec son thème (titre, sinon numérotation R.123-9). */
export function tronconsArticles(pages: readonly PageLue[]): Troncon[] {
  const out: Troncon[] = [];
  let courant: { article: string | null; theme: Theme | null; origine: RegleExtraite['theme_origine']; alternatif?: boolean } = { article: null, theme: null, origine: 'titre' };
  let altSection = false, altNiveau = 0; // section entière d'exceptions (« UG.3.3 Dépassements admis … ») : ses sous-sections le restent
  // Les sections numérotées ne sont lues que si le texte ne contient AUCUN « Article » (sinon : comportement d'URBA-1).
  const sansArticles = !pages.some((p) => { RE_ARTICLE.lastIndex = 0; return RE_ARTICLE.test(p.texte); });
  RE_ARTICLE.lastIndex = 0;
  for (const p of pages) {
    const marques = [...p.texte.matchAll(RE_ARTICLE)];
    let pos = 0;
    const pousser = (fin: number) => { const t = p.texte.slice(pos, fin); if (t.trim()) out.push({ page: p.page, ...courant, texte: t }); };
    if (sansArticles) {
      for (const m of p.texte.matchAll(RE_SECTION)) {
        const idx = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
        // Forme parisienne « UG.3.2.1 Limitation générale des hauteurs » : m[4] (numéro), m[5] (titre).
        // Paragraphe « 3° Dispositions particulières applicables dans certains secteurs » : m[6], m[7] (jamais un thème).
        const titre = (m[3] ?? m[5] ?? m[7] ?? '').trim();
        const theme = m[6] ? null : themeDuTitre(titre);
        const num = m[2] ?? (m[4] ? m[4].replace(/^[^.]*\./, '') : '');
        const niveau = m[6] ? 9 : m[1] ? 1 : num.split('.').length + (m[4] ? 1 : 0);
        let alternatif = /r[èe]gles?\s+alternatives?|d[ée]rogations?|exceptions?|d[ée]passements?\s+admis|dispositions\s+particuli[èe]res/i.test(titre);
        if (!theme && niveau > 2) {
          // Sous-section sans thème : même thème ; « Règles alternatives » marque ses valeurs (et celles des
          // sous-sections suivantes) comme exceptions, jusqu'à une « Règle générale » ou une nouvelle section.
          const alt = altSection || (/r[èe]gle\s+g[ée]n[ée]rale|dispositions\s+g[ée]n[ée]rales/i.test(titre) ? false : alternatif ? true : !!courant.alternatif);
          if (alt === !!courant.alternatif) continue;
          pousser(idx);
          courant = { ...courant, alternatif: alt };
          pos = idx;
          continue;
        }
        pousser(idx);
        // Section à thème DANS une section d'exceptions (« UG.3.3.4 Adossements en limite séparative ») : reste une exception.
        const herite = altSection && niveau > altNiveau;
        if (herite) alternatif = true;
        else { altSection = alternatif; altNiveau = niveau; }
        courant = { article: `${m[1] ? m[1].replace(/\s+/g, ' ') : `§ ${m[2] ?? m[4]}`} — ${couper(titre, 60)}`, theme, origine: 'titre', alternatif };
        pos = idx;
      }
      pousser(p.texte.length);
      continue;
    }
    for (const m of marques) {
      const idx = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
      pousser(idx);
      const zone = (m[1] ?? '').replace(/[\s.–-]+$/, '').trim();
      const num = m[2].replace(/\s+/g, '');
      const titre = p.texte.slice(idx + m[0].trimStart().length, idx + m[0].trimStart().length + 120);
      const parTitre = themeDuTitre(titre.split(/\n/)[0] ?? '') ?? null;
      const n = Number(num.split(/[.-]/)[0]);
      // Numérotation R.123-9 seulement pour un article PRÉFIXÉ d'une zone (« ARTICLE UC 7 ») : les articles des
      // dispositions générales (« Article 7 — Adaptations mineures ») ne suivent pas cette numérotation.
      const parNum = zone && /^\d{1,2}$/.test(num) ? NUMEROTATION_R123_9[n] ?? null : null;
      courant = {
        article: `Article ${zone ? `${zone} ` : ''}${num}`,
        theme: parTitre ?? parNum,
        origine: parTitre ? 'titre' : parNum ? 'numerotation' : 'titre',
      };
      pos = idx;
    }
    pousser(p.texte.length);
  }
  return out;
}

/** Phrases d'un tronçon : coupe aux points, points-virgules, puces et doubles retours à la ligne. */
export function phrases(texte: string): string[] {
  return texte.split(/(?<=[.;!?])\s+(?=[A-ZÀ-ÝÉ«(0-9•▪◾])|\s*[•▪◾]\s*|\n{2,}|\s(?=\(\d\)\s)|\n(?=(?:La|Le|Les|En|Dans|Des|Une|Un|Il|Toute?s?|Pour|Sur|Au|Aux|Cette|Ces)\s)/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean); // URBA-3 : retours à la ligne du PDF → espaces (« peut être\nimposée »)
}
