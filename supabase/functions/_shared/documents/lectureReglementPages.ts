// supabase/functions/_shared/documents/lectureReglementPages.ts
// =============================================================
// URBA-2 — lecture CIBLÉE d'un règlement déjà extrait (pages de texte) : SORTIE de plu-reglement-v1 (action « gpu »)
// à partir des pages, SANS réseau ni base. Code déplacé TEL QUEL depuis plu-reglement-v1/index.ts (actionGpu, après
// la lecture des pages en cache) pour que le rejeu hors ligne (scripts/urbanisme/essai-reel-urba.ts) suive EXACTEMENT
// le même chemin que la fonction Edge : scanné → zonage_seul ; PLUi à indices → zone mère + fiches d'indices ;
// chapitre trop long → selection_trop_longue ; zone non repérée ; sinon « pret » avec dispositions communes.
// =============================================================

import { assemblerTexte, estimerTokensTexte, listeArticles, plagesLisibles, resumeChapitres, selectionnerPages, semblerScanne, titresArticles } from './lectureCiblee.ts';
import { decouperCodeZone, enteteDecoupage } from './reglementIndices.ts';
import { joindreDispositionsCommunes, type ChampsDispositionsCommunes } from './dispositionsCommunes.ts';
import type { ZoneAuPoint } from './gpuReglement.ts';

/**
 * Ajoute au texte de la zone les pages des dispositions communes qui traitent du stationnement et de la
 * mixité (lot C8). En cas d'erreur du repérage : le texte de la zone seul, comme avant.
 */
export function avecDispositionsCommunes(
  pages: string[], texteZone: string, chapitres: Array<{ zone: string; debut: number; fin: number }>, pagesLues: number[], maxCar: number,
  avertir: (m: string) => void = () => {},
): { texte: string; champs: Partial<ChampsDispositionsCommunes> } {
  try {
    return joindreDispositionsCommunes(pages, texteZone, { chapitres, pagesLues, maxCaracteres: maxCar });
  } catch (e) {
    avertir(`dispositions communes non repérées : ${e instanceof Error ? e.message : String(e)}`);
    return { texte: texteZone, champs: {} };
  }
}

/**
 * Pages du règlement → réponse de plu-reglement-v1 (statuts « zonage_seul », « pret », « selection_trop_longue »,
 * « zone_non_reperee »). `base` : champs zone / document communs ; `meta` : source, fichier, url, autres pièces.
 */
export function lectureDepuisPages(p: {
  pages: string[];
  codeZone: string | null;
  zone: ZoneAuPoint | null;
  maxCar: number;
  base: Record<string, unknown>;
  source: string;
  nbPages: number | null;
  fichier: { nom: string; url: string };
  autresPieces: string[];
  demandees?: number[];
  avertir?: (m: string) => void;
}): Record<string, unknown> {
  const { pages, codeZone, zone, maxCar, base, source } = p;
  const avertir = p.avertir ?? (() => {});
  if (semblerScanne(pages)) {
    return { ...base, statut: 'zonage_seul', source, nb_pages: p.nbPages, message: 'Règlement publié sous forme scannée (aucun texte extractible) : lecture automatique impossible.' };
  }
  const sel = selectionnerPages(pages, codeZone, maxCar);
  const commun = {
    ...base, source, nb_pages: pages.length, fichier: p.fichier.nom, url_source: p.fichier.url,
    autres_pieces_reglement: p.autresPieces.slice(0, 6),
    chapitres: sel.chapitres.slice(0, 60),
  };
  // Pages choisies par l'utilisateur : lues telles quelles (bornées au budget).
  const demandees = (p.demandees ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= pages.length).slice(0, 300);
  if (demandees.length) {
    const texte = assemblerTexte(pages, demandees, maxCar);
    return {
      ...commun, statut: 'pret', zone_lue: codeZone, pages_retenues: demandees, pages_zone: plagesLisibles(demandees),
      pages_dispositions_generales: '', pages_lexique: '', pages_choisies_par_utilisateur: true,
      tronque: texte.includes('budget de lecture atteint'), tokens_estimes: estimerTokensTexte(texte.length), texte,
    };
  }
  // Lot C5 — règlement « à indices » (PLUi Est Ensemble…).
  const decoupage = decouperCodeZone(pages, zone?.zone ?? codeZone, sel.chapitres.map((c) => c.zone));
  if (decoupage.statut === 'ambigu' || decoupage.statut === 'non_decoupe') {
    avertir(`code de zone « ${decoupage.code} » non découpé : ${decoupage.motif}`);
  }
  if (decoupage.statut === 'decoupe') {
    const ch = sel.chapitres.find((c) => c.zone === decoupage.zoneMere) ?? null;
    const pagesChapitre: number[] = [];
    if (ch) for (let n = ch.debut; n <= Math.min(ch.fin, ch.debut + 11); n++) pagesChapitre.push(n);
    const numeros = Array.from(new Set([...pagesChapitre, ...(decoupage.pages ?? [])])).sort((a, b) => a - b);
    const entete = enteteDecoupage(decoupage);
    const corps = assemblerTexte(pages, numeros, Math.max(5_000, maxCar - entete.length - 2));
    const dc = avecDispositionsCommunes(pages, `${entete}\n\n${corps}`, sel.chapitres, numeros, maxCar, avertir);
    const texte = dc.texte;
    return {
      ...commun, statut: 'pret',
      zone_lue: decoupage.zoneMere, zone_complete: decoupage.code,
      reglement_a_indices: true,
      decoupage_zone: (decoupage.indices ?? []).map((x) => ({ famille: x.famille, libelle: x.libelle, indice: x.indice, pages: x.pages })),
      pages_retenues: numeros,
      pages_zone: plagesLisibles(pagesChapitre),
      pages_indices: plagesLisibles(decoupage.pages ?? []),
      pages_dispositions_generales: '', pages_lexique: '',
      tronque: corps.includes('budget de lecture atteint'),
      tokens_estimes: estimerTokensTexte(texte.length),
      texte,
      ...dc.champs,
    };
  }
  if (sel.statut === 'zone_trouvee' && sel.tronque) {
    const ch = sel.chapitres.find((c) => c.zone === sel.zoneRetenue)!;
    const articles = titresArticles(pages, ch.debut, ch.fin);
    return {
      ...commun, statut: 'selection_trop_longue', zone_lue: sel.zoneRetenue,
      pages_chapitre: `${ch.debut}-${ch.fin}`, articles,
      message: `Le chapitre de la zone ${sel.zoneRetenue} (p. ${ch.debut}-${ch.fin}) est trop long pour être lu en une fois. ` +
        (articles.length ? `Articles repérés : ${listeArticles(articles)}. ` : '') + 'Quels articles ou quelles pages lire ?',
    };
  }
  if (sel.statut !== 'zone_trouvee') {
    return {
      ...commun, statut: 'zone_non_reperee',
      message: `${codeZone ? `Chapitre de la zone ${codeZone} non repéré` : 'Zone inconnue'} dans ce fichier. ${resumeChapitres(sel.chapitres)} ` +
        'Quelle zone (ou quelles pages) lire ?',
    };
  }
  // Lot C8 : PLU classique.
  const dc = avecDispositionsCommunes(pages, assemblerTexte(pages, sel.pages, maxCar), sel.chapitres, sel.pages, maxCar, avertir);
  const texte = dc.texte;
  return {
    ...commun, statut: 'pret',
    zone_lue: sel.zoneRetenue,
    pages_retenues: sel.pages,
    pages_zone: plagesLisibles(sel.pagesZone),
    pages_dispositions_generales: plagesLisibles(sel.pagesDispositionsGenerales),
    pages_lexique: plagesLisibles(sel.pagesLexique),
    tronque: false,
    tokens_estimes: estimerTokensTexte(texte.length),
    texte,
    ...dc.champs,
  };
}
