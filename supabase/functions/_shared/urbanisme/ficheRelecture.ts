// supabase/functions/_shared/urbanisme/ficheRelecture.ts
// =============================================================
// FAISA-URBA-1 (U8 « relecture d'un professionnel ») — FICHE DE RELECTURE de la synthèse d'urbanisme.
//
// Module PUR (aucun réseau, aucun modèle). À partir d'une synthèse (synthese.ts, version urba-2), liste POINT PAR POINT
// ce qu'un professionnel (architecte, géomètre, juriste en urbanisme) doit relire avant toute décision : chaque règle
// chiffrée lue (valeur retenue par Mimmoza, article, page, lien direct vers la page du règlement), chaque point non
// résolu (où le lire : page du règlement, plan de zonage au Géoportail), les hypothèses de l'enveloppe, les risques non
// vérifiés et la version du document. Chaque ligne porte une case « Visa » vide : la fiche ne valide RIEN elle-même.
//
// Aucune règle n'est inventée : la fiche ne reprend que ce que la synthèse a lu ou n'a pas pu lire. Elle ne dit jamais
// « conforme » ; elle dit quels points BLOQUENT le chiffrage (hauteur / niveaux, emprise) tant qu'ils ne sont pas lus.
// =============================================================

import { articleLisible, couper, libelleLien, vocabulaireClient } from '../texte/client.ts';

export const VERSION_FICHE_RELECTURE = 'fiche-relecture-1';
/**
 * FICHE-DOCUMENT-1 : identifiant du bloc de texte de la fiche quand COPILOT_FICHE_RELECTURE_DOCUMENT est allumé. Le site
 * (src/spaces/copilot/rendu/ficheRelectureDocument.ts, même valeur) affiche alors un résumé et un bouton de téléchargement.
 * Il porte la version du format du texte : à changer si markdownFiche change de forme.
 */
export const ID_BLOC_FICHE_DOCUMENT = `${VERSION_FICHE_RELECTURE}-document`;
export const MENTION_FICHE =
  'Fiche de relecture établie automatiquement par Mimmoza : elle liste ce qui doit être vérifié, elle ne valide rien. ' +
  'Chaque valeur est à valider par un professionnel (architecte, géomètre, juriste en urbanisme) ; le service instructeur ' +
  'de la commune fait foi. Mimmoza ne déclare aucune conformité.';

export type CategoriePoint = 'regle' | 'non_resolu' | 'enveloppe' | 'risque' | 'document';
export interface PointRelecture {
  /** Numéro d'ordre stable dans la fiche (R1, N1, E1, K1, D1). */
  id: string;
  categorie: CategoriePoint;
  sujet: string;
  /** Ce que Mimmoza a retenu (valeur et mesure), ou null quand rien n'a été lu. */
  retenu: string | null;
  /** Article et page, ou source publique. */
  source: string | null;
  /** Lien direct (page du règlement, plan de zonage au Géoportail, rapport). */
  lien: string | null;
  /** Ce que le professionnel vérifie, en une phrase. */
  a_verifier: string;
  /** Point sans lequel aucune surface de plancher n'est chiffrable (hauteur / niveaux, emprise). */
  bloquant_chiffrage: boolean;
}
export interface FicheRelecture {
  version: typeof VERSION_FICHE_RELECTURE;
  titre: string;
  parcelle: string | null;
  zone: string | null;
  document: string | null;
  date_consultation: string | null;
  points: PointRelecture[];
  /** Sujets bloquant le chiffrage (vide : hauteur et emprise lues). */
  bloquants: string[];
  mention: string;
  markdown: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as Obj[] : []);
// TEXTES-CLIENT-1 : coupe à la fin d'un mot, avec « … » (avant : au milieu d'un mot, sans signe).
const txt = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? couper(v.trim().replace(/\s+/g, ' '), max) : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fr = (v: number) => String(v).replace('.', ',');
/** Une cellule de tableau Markdown ne peut contenir ni « | » ni retour à la ligne. */
const cellule = (s: string | null) => vocabulaireClient(s ?? '—').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() || '—';

/** Lien vers une page du règlement (« …pdf#page=411 »), à partir de l'URL du document ; null sans URL ou sans page. */
export function lienPage(urlReglement: string | null, page: number | null): string | null {
  if (!urlReglement || page === null || !(page > 0)) return null;
  return `${urlReglement.replace(/#.*$/, '')}#page=${page}`;
}

const CLES_HAUTEUR = new Set(['hauteur_max_m', 'niveaux_max']);
const SUJETS_HAUTEUR = /^(?:Hauteur maximale|Nombre de niveaux maximal)\b/;
const SUJETS_EMPRISE = /^Emprise au sol maximale\b/;

const VERIF_REGLE: Record<string, string> = {
  hauteur_max_m: 'Point de mesure (égout, acrotère, faîtage), sous-secteur, hauteur graphique éventuelle et règles relatives à la voie.',
  niveaux_max: 'Notation R+n, combles et attique : comptés ou non dans le gabarit.',
  emprise_sol_max_pct: 'Assiette du calcul (terrain, unité foncière), éléments exclus de l’emprise, majorations éventuelles.',
  recul_voie_m: 'Point de mesure (alignement, axe), voies concernées, emplacements réservés et marges de recul graphiques.',
  recul_limites_m: 'Limites latérales ou de fond, formule H/2 ou (H − n), bandes de constructibilité, vues.',
  pleine_terre_min_pct: 'Ce qui compte comme pleine terre (dalle, toiture végétalisée), coefficient de biotope éventuel.',
  stationnement_par_logement: 'Logements sociaux, proximité d’une gare (plafonds de la loi), places visiteurs et vélos.',
};

const LIB_STATUT: Record<string, string> = {
  extraite: 'lue', a_verifier: 'à vérifier', ambigue: 'ambiguë (plusieurs valeurs)', non_reglementee: 'non réglementée selon le texte lu',
};

function retenuDe(r: Obj): string | null {
  const unite = txt(r.unite, 20) ?? '';
  if (r.statut === 'non_reglementee') return 'non réglementée (texte lu)';
  const v = num(r.valeur);
  if (v !== null) return `${fr(v)} ${unite}${txt(r.mesure, 60) ? ` (${txt(r.mesure, 60)})` : ''}${txt(r.formule, 60) ? ` ; formule ${txt(r.formule, 60)}` : ''}`.trim();
  const vals = arr(r.valeurs).map((x) => num(x.valeur)).filter((x): x is number => x !== null);
  if (vals.length) return `aucune retenue — valeurs citées : ${[...new Set(vals)].map(fr).join(' / ')} ${unite}`.trim();
  return txt(r.formule, 60) ? `aucune retenue — formule ${txt(r.formule, 60)}` : null;
}

/** Fiche de relecture d'une synthèse d'urbanisme (objet de synthese.ts, ou son JSON). Pure, déterministe. */
export function ficheRelecture(synthese: unknown): FicheRelecture {
  const s = obj(synthese);
  const parcelle = obj(s.parcelle), zone = obj(s.zone), doc = obj(s.document), env = obj(s.enveloppe);
  const urlReglement = txt(doc.url_reglement, 500);
  const carteGpu = txt(doc.lien_carte_gpu, 500);
  const idu = txt(parcelle.idu, 20);
  const points: PointRelecture[] = [];
  const bloquants = new Set<string>();

  // ── Règles chiffrées : chaque valeur lue est relue (même « lue », elle reste à valider) ──
  const regles = arr(s.regles);
  let n = 0;
  for (const r of regles) {
    const cle = txt(r.cle, 40) ?? '';
    const c = obj(r.citation);
    const page = num(c.page);
    const statut = txt(r.statut, 20) ?? '';
    const retenu = retenuDe(r);
    const lu = num(r.valeur) !== null && statut === 'extraite';
    points.push({
      id: `R${++n}`, categorie: 'regle', sujet: `${txt(r.libelle, 120) ?? cle} — ${LIB_STATUT[statut] ?? statut}`,
      retenu, source: [txt(c.article, 120) ? articleLisible(txt(c.article, 120)!) : null, page !== null ? `p. ${page}` : null].filter(Boolean).join(', ') || null,
      lien: txt(c.lien, 500) ?? lienPage(urlReglement, page),
      a_verifier: `${lu ? 'Valeur et conditions d’application' : 'Valeur à lire et à trancher'} : ${VERIF_REGLE[cle] ?? 'conditions d’application.'}`,
      bloquant_chiffrage: false,
    });
  }
  // Bloquants : ni hauteur ni niveaux LUS, ou emprise non lue (et non « non réglementée »).
  const lue = (cle: string) => regles.some((r) => r.cle === cle && num(r.valeur) !== null && r.statut === 'extraite');
  const nonRegl = (cle: string) => regles.some((r) => r.cle === cle && r.statut === 'non_reglementee');
  const hauteurLue = [...CLES_HAUTEUR].some(lue);
  const empriseLue = lue('emprise_sol_max_pct') || nonRegl('emprise_sol_max_pct');
  if (!hauteurLue) bloquants.add('Hauteur maximale ou nombre de niveaux');
  if (!empriseLue) bloquants.add('Emprise au sol maximale');

  // ── Points non résolus : où les lire ──
  n = 0;
  for (const p of arr(s.non_resolues)) {
    const sujet = txt(p.sujet, 160) ?? 'point non résolu';
    const raison = txt(p.raison, 400) ?? '';
    const page = num(p.page);
    const auPlan = /document graphique|sur le plan|au plan/i.test(raison);
    const bloque = (!hauteurLue && SUJETS_HAUTEUR.test(sujet)) || (!empriseLue && SUJETS_EMPRISE.test(sujet));
    points.push({
      id: `N${++n}`, categorie: 'non_resolu', sujet, retenu: null,
      source: [txt(p.article, 120) ? articleLisible(txt(p.article, 120)!) : null, page !== null ? `p. ${page}` : null].filter(Boolean).join(', ') || null,
      lien: auPlan && carteGpu ? carteGpu : lienPage(urlReglement, page) ?? (auPlan ? carteGpu : null),
      a_verifier: `${couper(vocabulaireClient(raison), 380)}${auPlan && carteGpu ? ' — voir le plan de zonage (lien dans la colonne « Source »).' : ''}`,
      bloquant_chiffrage: bloque,
    });
  }

  // ── Enveloppe : hypothèses et manques (jamais une surface de projet) ──
  n = 0;
  if (Object.keys(env).length) {
    const sdp = num(env.surface_plancher_brute_m2);
    points.push({
      id: `E${++n}`, categorie: 'enveloppe', sujet: `Enveloppe constructible indicative — ${txt(env.statut, 20) ?? 'statut inconnu'}`,
      retenu: sdp !== null ? `${fr(sdp)} m² de surface de plancher BRUTE (plafond théorique)` : 'aucune surface de plancher calculée',
      source: 'calcul Mimmoza (enveloppe constructible indicative)', lien: null,
      a_verifier: 'Reculs, prospects, bandes et pleine terre réellement applicables à la géométrie du terrain ; ce plafond n’est ni une SDP de projet ni une surface vendable.',
      bloquant_chiffrage: false,
    });
    for (const h of Array.isArray(env.hypotheses) ? env.hypotheses : []) {
      const t = txt(h, 300); if (!t) continue;
      points.push({ id: `E${++n}`, categorie: 'enveloppe', sujet: 'Hypothèse de calcul', retenu: t, source: 'calcul Mimmoza', lien: null, a_verifier: 'Hypothèse acceptable pour ce terrain ?', bloquant_chiffrage: false });
    }
    for (const m of Array.isArray(env.manquants) ? env.manquants : []) {
      const t = txt(m, 300); if (!t) continue;
      points.push({ id: `E${++n}`, categorie: 'enveloppe', sujet: 'Non pris en compte dans l’enveloppe', retenu: null, source: 'calcul Mimmoza', lien: null, a_verifier: t, bloquant_chiffrage: false });
    }
  }

  // ── Risques : seulement ceux que Mimmoza n'a pas pu vérifier, ou constatés (à relire) ──
  n = 0;
  const dejaListes = new Set(points.filter((p) => p.categorie === 'non_resolu').map((p) => p.sujet));
  for (const k of arr(s.risques)) {
    const statut = txt(k.statut, 30) ?? '';
    if (statut !== 'a_verifier' && statut !== 'constate') continue;
    // Un risque non vérifié déjà listé en point non résolu (même libellé) n'est pas répété.
    if (statut === 'a_verifier' && dejaListes.has(txt(k.libelle, 160) ?? '')) continue;
    points.push({
      id: `K${++n}`, categorie: 'risque', sujet: `${txt(k.libelle, 160) ?? txt(k.sujet, 60) ?? 'risque'} — ${statut === 'constate' ? 'constaté' : 'non vérifié'}`,
      retenu: txt(k.detail, 260), source: txt(k.source, 200), lien: null,
      a_verifier: statut === 'constate' ? 'Portée sur le projet (zonage réglementaire, prescriptions, coût).' : 'À vérifier auprès de la source officielle (Géorisques, préfecture, mairie).',
      bloquant_chiffrage: false,
    });
  }

  // ── Document : version, procédures ──
  n = 0;
  const libDoc = [txt(doc.libelle_type, 120) ?? txt(doc.type, 40), txt(doc.territoire, 120), txt(doc.date_approbation, 20) ? `approuvé le ${txt(doc.date_approbation, 20)!.split('-').reverse().join('/')}` : null].filter(Boolean).join(' — ') || null;
  const motifs = (Array.isArray(obj(s.procedure).motifs) ? obj(s.procedure).motifs as unknown[] : []).map((m) => txt(m, 300)).filter((m): m is string => !!m);
  points.push({
    id: `D${++n}`, categorie: 'document', sujet: 'Document d’urbanisme lu et version en vigueur', retenu: libDoc,
    source: txt(doc.source, 200), lien: urlReglement,
    a_verifier: couper(`Version opposable à la date du dépôt, procédures en cours (modification, révision, sursis à statuer).${motifs.length ? ` Signalé : ${motifs.join(' ; ')}` : ''}`, 500),
    bloquant_chiffrage: false,
  });

  const titre = `Fiche de relecture — synthèse d’urbanisme${idu ? ` ${idu}` : ''}${txt(parcelle.commune, 80) ? `, ${txt(parcelle.commune, 80)}` : ''}`;
  const fiche: Omit<FicheRelecture, 'markdown'> = {
    version: VERSION_FICHE_RELECTURE, titre, parcelle: idu, zone: txt(zone.code, 40), document: libDoc,
    date_consultation: txt(s.date_consultation, 40), points, bloquants: [...bloquants], mention: MENTION_FICHE,
  };
  return { ...fiche, markdown: markdownFiche(fiche) };
}

const LIB_CATEGORIE: Record<CategoriePoint, string> = {
  regle: 'Règles chiffrées lues', non_resolu: 'Points non résolus', enveloppe: 'Enveloppe constructible (calcul Mimmoza)',
  risque: 'Risques et servitudes', document: 'Document d’urbanisme',
};

/** Markdown de la fiche : un tableau par catégorie, case « Visa » vide, mention en tête et en pied. Pure. */
export function markdownFiche(f: Omit<FicheRelecture, 'markdown'>): string {
  // UI-CAPTURES-1 : italique en *…* — le convertisseur du chat ne lit pas _…_ (les tirets bas restaient affichés).
  const l: string[] = [`### ${f.titre}`, '', `*${f.mention}*`, ''];
  if (f.zone || f.date_consultation) l.push(`Zone ${f.zone ?? 'non identifiée'} · sources consultées le ${f.date_consultation ? f.date_consultation.slice(0, 10).split('-').reverse().join('/') : 'date inconnue'}.`, '');
  l.push(f.bloquants.length
    ? `**Bloque le chiffrage tant que ce n’est pas lu :** ${f.bloquants.join(' ; ')}. Aucune surface de plancher n’est fiable sans ces valeurs.`
    : '**Hauteur (ou niveaux) et emprise lues** : le chiffrage repose sur elles — à valider en priorité.', '');
  for (const cat of Object.keys(LIB_CATEGORIE) as CategoriePoint[]) {
    const ps = f.points.filter((p) => p.categorie === cat);
    if (!ps.length) continue;
    l.push(`#### ${LIB_CATEGORIE[cat]}`, '', '| N° | Point | Retenu par Mimmoza | Source | À vérifier | Visa |', '|---|---|---|---|---|---|');
    for (const p of ps) {
      // TEXTES-CLIENT-1 : lien au libellé descriptif (« règlement, page 405 », « plan de zonage sur le Géoportail… ») ;
      // la page n'est pas répétée quand le libellé du lien la donne déjà.
      const lib = p.lien ? libelleLien(p.lien) : '';
      const srcTexte = p.source && /^règlement, page/.test(lib) ? p.source.replace(/,? ?p\. \d+$/, '') : p.source;
      const src = p.lien ? `${srcTexte ? `${cellule(srcTexte)} — ` : ''}[${lib}](${p.lien.replace(/\)/g, '%29')})` : cellule(p.source);
      l.push(`| ${p.id}${p.bloquant_chiffrage ? ' (bloquant)' : ''} | ${cellule(p.sujet)} | ${cellule(p.retenu)} | ${src} | ${cellule(p.a_verifier)} | ☐ |`);
    }
    l.push('');
  }
  // UI-CAPTURES-1 : pointillés et non tirets bas — « __ » est lu comme du gras par le convertisseur du chat.
  l.push('Relu par : ……………………………… (nom, qualité) · le …… / …… / ………… · signature : ………………………', '', `*${f.mention}*`);
  return l.join('\n');
}
