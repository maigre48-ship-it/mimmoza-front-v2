// src/spaces/copilot/rendu/export/ficheRelectureDocument.ts
// =============================================================================
// FICHE-DOCUMENT-1 — Fiche de relecture pour un professionnel (M03) : RÉSUMÉ dans le fil + DOCUMENT à télécharger.
//
// Interrupteur serveur COPILOT_FICHE_RELECTURE_DOCUMENT (éteint par défaut) : le bloc de texte de la fiche
// (_shared/urbanisme/ficheRelecture.ts, markdownFiche) arrive avec l'identifiant ID_BLOC_FICHE_DOCUMENT. Ce module PUR
// (testé par node --test) relit ce texte — et lui seul : aucun appel réseau, aucune autre source — pour produire :
//   · le résumé affiché dans le fil (document et zone, règles lues / ambiguës, points non résolus, points BLOQUANTS
//     pour le chiffrage, mention « à valider par un professionnel ») ;
//   · le DocumentExport de la fiche complète (règles avec article, page et lien, points non résolus, hypothèses,
//     risques, case « Visa » vide par ligne, version et dates), mis en page par documentExportPdf / documentExportWord.
// Le texte ne se relit pas (forme inattendue) → null : le fil affiche alors la fiche entière, comme avant.
// Jamais « conforme » (sansConforme sur chaque texte du document).
// =============================================================================
import { ID_BLOC_FICHE_DOCUMENT, VERSION_FICHE_RELECTURE } from '../../../../../supabase/functions/_shared/urbanisme/ficheRelecture.ts';
import { dateFr, nomFichierSur, sansConforme, type DocumentExport, type ElementDocument, type SectionDocument } from './documentExport.ts';

export { ID_BLOC_FICHE_DOCUMENT, VERSION_FICHE_RELECTURE };

/** En-tête et pied de chaque page du document. */
export const BANDEAU_FICHE = 'Mimmoza · Fiche de relecture · À valider par un professionnel';
export const MENTION_RESUME = 'À valider par un professionnel : cette fiche liste ce qui doit être vérifié, elle ne valide rien. Mimmoza ne déclare aucune conformité.';

export type CategorieFiche = 'regle' | 'non_resolu' | 'enveloppe' | 'risque' | 'document';
/** Titres des catégories écrits par markdownFiche (ficheRelecture.ts, LIB_CATEGORIE). */
const CATEGORIES: Readonly<Record<string, CategorieFiche>> = {
  'Règles chiffrées lues': 'regle', 'Points non résolus': 'non_resolu', 'Enveloppe constructible (calcul Mimmoza)': 'enveloppe',
  'Risques et servitudes': 'risque', 'Document d’urbanisme': 'document',
};

export interface LienFiche { readonly libelle: string; readonly url: string }
export interface LigneFiche {
  readonly id: string;
  readonly bloquant: boolean;
  readonly sujet: string;
  readonly retenu: string | null;
  readonly source: string | null;
  readonly lien: LienFiche | null;
  readonly aVerifier: string;
}
export interface CategorieLue { readonly categorie: CategorieFiche; readonly titre: string; readonly lignes: readonly LigneFiche[] }
export interface FicheLue {
  readonly version: string;
  readonly titre: string;
  readonly mention: string;
  readonly zone: string | null;
  /** JJ/MM/AAAA, telle qu'écrite dans la fiche. */
  readonly dateConsultation: string | null;
  /** Sujets bloquant le chiffrage (vide : hauteur et emprise lues). */
  readonly bloquants: readonly string[];
  readonly categories: readonly CategorieLue[];
  /** Ligne « Relu par : … » de la fiche. */
  readonly relecture: string | null;
}

const RE_LIEN = /^(?:(.*?) — )?\[([^\]]+)\]\(([^)\s]+)\)$/;
const vide = (s: string): string | null => (s.trim() && s.trim() !== '—' ? s.trim() : null);

/** Relit le Markdown d'une fiche de relecture (markdownFiche). Pure ; null si la forme n'est pas reconnue. */
export function lireFiche(markdown: string): FicheLue | null {
  if (typeof markdown !== 'string' || !markdown.trim()) return null;
  const lignes = markdown.split('\n').map((l) => l.trim());
  const titre = lignes.find((l) => l.startsWith('### '))?.slice(4).trim();
  const mention = lignes.find((l) => /^\*[^*].*[^*]\*$/.test(l))?.slice(1, -1).trim();
  if (!titre || !mention) return null;
  let zone: string | null = null, dateConsultation: string | null = null, bloquants: string[] | null = null, relecture: string | null = null;
  const categories: { categorie: CategorieFiche; titre: string; lignes: LigneFiche[] }[] = [];
  for (const l of lignes) {
    const z = /^Zone (.+?) · sources consultées le (.+?)\.$/.exec(l);
    if (z) { zone = z[1] === 'non identifiée' ? null : z[1]; dateConsultation = /^\d{2}\/\d{2}\/\d{4}$/.test(z[2]) ? z[2] : null; continue; }
    const b = /^\*\*Bloque le chiffrage tant que ce n’est pas lu :\*\* (.+?)\. Aucune surface de plancher/.exec(l);
    if (b) { bloquants = b[1].split(' ; ').map((x) => x.trim()).filter(Boolean); continue; }
    if (/^\*\*Hauteur \(ou niveaux\) et emprise lues\*\*/.test(l)) { bloquants = []; continue; }
    if (l.startsWith('Relu par :')) { relecture = l; continue; }
    if (l.startsWith('#### ')) {
      const t = l.slice(5).trim();
      const c = CATEGORIES[t];
      if (!c) return null;
      categories.push({ categorie: c, titre: t, lignes: [] });
      continue;
    }
    if (!l.startsWith('| ') || l.startsWith('| N° |')) continue;
    const cellules = l.replace(/^\| /, '').replace(/ \|$/, '').split(' | ');
    const cat = categories[categories.length - 1];
    if (!cat || cellules.length !== 6) return null;
    const [num, sujet, retenu, source, aVerifier] = cellules;
    const id = /^([RNEKD]\d+)( \(bloquant\))?$/.exec(num);
    if (!id) return null;
    const m = RE_LIEN.exec(source);
    cat.lignes.push({
      id: id[1], bloquant: !!id[2], sujet, retenu: vide(retenu),
      source: m ? vide(m[1] ?? '') : vide(source),
      lien: m ? { libelle: m[2], url: m[3].replace(/%29/g, ')') } : null,
      aVerifier: vide(aVerifier) ?? '—',
    });
  }
  if (!categories.length || bloquants === null) return null;
  return { version: VERSION_FICHE_RELECTURE, titre, mention, zone, dateConsultation, bloquants, categories, relecture };
}

/**
 * Fiche à résumer pour un bloc de texte du fil : seulement s'il porte ID_BLOC_FICHE_DOCUMENT ET que son texte se relit ;
 * sinon null (BlocTexteRendu affiche le texte entier, comme avant). Pure.
 */
export function ficheDuBloc(bloc: { readonly id?: string; readonly markdown: string }): FicheLue | null {
  return bloc.id === ID_BLOC_FICHE_DOCUMENT ? lireFiche(bloc.markdown) : null;
}

export interface ResumeFiche {
  readonly titre: string;
  readonly document: string | null;
  readonly zone: string | null;
  readonly dateConsultation: string | null;
  readonly reglesLues: number;
  readonly reglesAmbigues: number;
  /** Règles dont la valeur est « à vérifier » ou « non réglementée selon le texte lu ». */
  readonly reglesAutres: number;
  readonly nonResolus: number;
  readonly bloquants: readonly string[];
  /** Points non résolus marqués « bloquant » : où les lire. */
  readonly pointsBloquants: readonly LigneFiche[];
}

const lignesDe = (f: FicheLue, c: CategorieFiche) => f.categories.filter((x) => x.categorie === c).flatMap((x) => x.lignes);

/** Résumé de la fiche (comptes tirés des lignes ; aucune valeur ajoutée). Pure. */
export function resumerFiche(f: FicheLue): ResumeFiche {
  const regles = lignesDe(f, 'regle');
  const lues = regles.filter((r) => / — lue$/.test(r.sujet)).length;
  const ambigues = regles.filter((r) => / — ambiguë\b/.test(r.sujet)).length;
  const nonResolus = lignesDe(f, 'non_resolu');
  return {
    titre: f.titre, document: lignesDe(f, 'document')[0]?.retenu ?? null, zone: f.zone, dateConsultation: f.dateConsultation,
    reglesLues: lues, reglesAmbigues: ambigues, reglesAutres: regles.length - lues - ambigues, nonResolus: nonResolus.length,
    bloquants: f.bloquants, pointsBloquants: [...nonResolus, ...regles].filter((l) => l.bloquant),
  };
}

const pl = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
/** Un libellé de lien ne peut contenir ni « [ » ni « ] » ; une adresse, ni « ( » ni « ) » ni espace. */
const lienMd = (l: LienFiche) => `[${l.libelle.replace(/[[\]]/g, '')}](${l.url.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20')})`;

/** Markdown du résumé affiché dans le fil (rendu par le convertisseur assaini du chat). Pure. */
export function markdownResume(r: ResumeFiche): string {
  const l: string[] = [`### ${r.titre}`, ''];
  l.push(`**Document :** ${r.document ?? 'non identifié'} · **Zone :** ${r.zone ?? 'non identifiée'}${r.dateConsultation ? ` · sources consultées le ${r.dateConsultation}` : ''}.`, '');
  const comptes = [pl(r.reglesLues, 'règle chiffrée lue', 'règles chiffrées lues'), pl(r.reglesAmbigues, 'ambiguë', 'ambiguës')];
  if (r.reglesAutres) comptes.push(pl(r.reglesAutres, 'autre règle à vérifier', 'autres règles à vérifier'));
  comptes.push(pl(r.nonResolus, 'point non résolu', 'points non résolus'));
  l.push(`**Lecture :** ${comptes.join(' · ')}.`, '');
  if (r.bloquants.length) {
    l.push(`**Bloque le chiffrage tant que ce n’est pas lu :** ${r.bloquants.join(' ; ')}.`, '');
    for (const p of r.pointsBloquants) l.push(`- ${p.sujet}${p.source ? ` — ${p.source}` : ''}${p.lien ? ` — ${lienMd(p.lien)}` : ''}`);
    if (r.pointsBloquants.length) l.push('');
  } else {
    l.push('**Hauteur (ou niveaux) et emprise lues** : le chiffrage repose sur elles — à valider en priorité.', '');
  }
  l.push(`*${MENTION_RESUME}*`);
  return l.join('\n');
}

const TETE = ['N°', 'Point', 'Retenu par Mimmoza', 'Source (article, page)', 'À vérifier', 'Visa'] as const;
const S = (t: string) => sansConforme(t);
const aaaammjjVersFr = (iso: string) => dateFr(iso);

/**
 * Document de la fiche complète (PDF / Word), daté du jour d'établissement `dateIso` (AAAA-MM-JJ). Pure.
 * Chaque ligne garde son numéro, sa source (article, page) et sa case « Visa » vide ; les liens directs sont listés en
 * fin de document (adresse complète, à recopier ou cliquer).
 */
export function documentFiche(f: FicheLue, dateIso: string): DocumentExport {
  const sections: SectionDocument[] = [];
  const liens: string[] = [];
  for (const c of f.categories) {
    if (!c.lignes.length) continue;
    const lignes = c.lignes.map((p) => {
      if (p.lien) liens.push(S(`${p.id} — ${p.lien.libelle} : ${p.lien.url}`));
      const source = [p.source, p.lien ? `${p.lien.libelle} (lien en fin de fiche)` : null].filter(Boolean).join(' — ') || '—';
      return [`${p.id}${p.bloquant ? ' (bloquant)' : ''}`, p.sujet, p.retenu ?? '—', source, p.aVerifier, ''].map(S);
    });
    sections.push({ titre: S(c.titre), elements: [{ type: 'tableau', tete: [...TETE], lignes }] });
  }
  if (liens.length) sections.push({ titre: 'Liens directs (règlement, plan de zonage)', elements: [{ type: 'puces', items: liens }] });
  const relecture: ElementDocument[] = [
    { type: 'paragraphe', texte: 'Chaque ligne porte une case « Visa » vide : le professionnel la vise après vérification. La fiche ne valide rien elle-même.', ton: 'discret' },
    { type: 'paragraphe', texte: S(f.relecture ?? 'Relu par : ……………………………… (nom, qualité) · le …… / …… / ………… · signature : ………………………') },
  ];
  sections.push({ titre: 'Relecture', elements: relecture });
  const bandeau = [
    f.bloquants.length
      ? `Bloque le chiffrage tant que ce n’est pas lu : ${f.bloquants.join(' ; ')}. Aucune surface de plancher n’est fiable sans ces valeurs.`
      : 'Hauteur (ou niveaux) et emprise lues : le chiffrage repose sur elles — à valider en priorité.',
    MENTION_RESUME,
  ].map(S);
  const sousTitre = [
    `Zone ${f.zone ?? 'non identifiée'}`,
    `sources consultées le ${f.dateConsultation ?? 'date inconnue'}`,
    `fiche établie le ${aaaammjjVersFr(dateIso)}`,
    `version ${f.version}`,
  ].join(' · ');
  return {
    sujet: 'Fiche de relecture', titre: S(f.titre), sousTitre, bandeau, sections, manques: [], mention: S(f.mention),
    nomFichier: `Fiche-relecture-${nomFichierSur(f.titre.replace(/^Fiche de relecture — synthèse d’urbanisme\s*/, ''))}-${dateIso}`,
    entetePied: BANDEAU_FICHE,
  };
}
