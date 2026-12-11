// src/spaces/copilot/rendu/relecturePlan.ts
// =============================================================================
// RELECTURE-PLANS-1 (décision d'Albé du 03/12/2026) — relecture visuelle d'un plan importé, côté site. Module PUR
// (node --test : relecturePlan.test.ts) : aucune dépendance au navigateur ni à Supabase.
//
//   · `sourcesRelecturePlans` : pour chaque carte « plan reconnu » (même ordre que cartesPlanDesOutils), la pièce jointe
//     à relire (chemin du stockage lu dans l'ENTRÉE de l'outil, PDF ou image) ;
//   · `planResumeDeNiveau` : résumé d'un niveau de la carte, envoyé avec l'image (pièces, surfaces, murs, ouvertures) ;
//   · `pageParDefaut` : page du PDF qui correspond au niveau (certaine pour 1 page, ou autant de pages que de niveaux) ;
//   · décisions de l'utilisateur pièce par pièce (accepter / refuser) : RIEN n'est appliqué sans un clic ;
//   · `messageCorrectionsValidees` : le seul effet des corrections acceptées est un message lisible envoyé au chat ;
//   · `lireReponseRelecture` : réponse de relire-plan-v1 validée sans confiance, messages d'erreur en français ;
//   · mémoire locale du résultat (une relecture payée n'est pas relancée en rouvrant la conversation).
// RELECTURE-PLANS-2 :
//   · la carte porte l'IDENTIFIANT de chaque pièce et la PAGE du document de chaque niveau : le résumé désigne les pièces
//     par leurs identifiants (`p1, p2…` seulement pour une carte plus ancienne), la page relue est celle du niveau ;
//   · `correctionsPourProjet` : corrections ACCEPTÉES → corrections du plan, écrites dans une NOUVELLE version du projet
//     par import-plans-v1 (provenance « corrigé par l'utilisateur après relecture Sonnet ») ; `lireReponseApplication`
//     relit la réponse sans confiance ;
//   · mémoire SERVEUR (table plan_relectures, si elle existe) : `depuisLigneServeur` ; la mémoire locale reste le repli.
// LECTURE-PLANS-16 (relecture v2) :
//   · contrôles de la page (type de feuille, niveaux, cotes, ouvertures douteuses, alertes du code) relus sans confiance
//     et mis en phrases (`phrasesControles`) ; contexte envoyé avec la relecture (`contexteDeCarte`) ;
//   · relecture par TUILES et relecture des DXF : DÉSACTIVÉES par défaut (décision d'Albé du 09/12 : « on fait ce qui
//     coûte le moins ») — RELECTURE_PAR_TUILES_ACTIVE, RELECTURE_DXF_ACTIVE ;
//   · un lot de tuiles retrouvé seul dans la mémoire du serveur n'est pas pris pour la relecture de la page.
// =============================================================================
import { validerCartePlan, type CartePlan, type NiveauCarte } from './cartePlan.ts';
import type { ControlesValides, CorrectionPiece, InfosTuiles, PlanResume, RelectureValidee, TypeFeuille, VerdictAffiche } from '../../../../supabase/functions/_shared/plans/relecture.ts';

export type { ControlesValides, CorrectionPiece, InfosTuiles, PlanResume, RelectureValidee, VerdictAffiche };

/**
 * LECTURE-PLANS-16 — relecture par tuiles (4 px/mm, coût par page plus élevé : A0 ≈ 5 appels). DÉSACTIVÉE : décision
 * d'Albé du 09/12 (« on fait ce qui coûte le moins »). L'activer demande AUSSI le secret RELECTURE_TUILES_ACTIVE=1.
 */
export const RELECTURE_PAR_TUILES_ACTIVE = false;
/**
 * LECTURE-PLANS-16 — relecture d'un DXF à partir de son rendu raster dans le navigateur (relecturePlanDxf.ts). DÉSACTIVÉE
 * (même décision : chaque DXF lu ajouterait une relecture débitée) ; l'activer ajoute une relecture aux DXF importés.
 */
export const RELECTURE_DXF_ACTIVE = false;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
const txt = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, ' ');

/** Une relecture lancée automatiquement seulement pour un plan lu il y a moins de 15 minutes (pas en relisant l'historique). */
export const FENETRE_AUTOMATIQUE_MS = 15 * 60 * 1000;

export interface SourceRelecture {
  /** Identifiant de l'appel de l'outil de lecture (clé de la mémoire locale). */
  readonly appelId: string;
  /** Chemin dans le stockage des pièces jointes (dossier de l'utilisateur). */
  readonly chemin: string;
  readonly type: 'pdf' | 'image' | 'dxf';
  /** Plan lu à l'instant : relecture lancée sans clic (décision du 03/12 : relecture systématique). */
  readonly recent: boolean;
  /** RELECTURE-PLANS-2 : entrée de la lecture (mêmes fichiers, adresse et réponses : mêmes identifiants de pièce). */
  readonly entree?: EntreeLecture;
}
/** Entrée de l'appel de lecture qui a produit la carte (relue sans confiance). */
export interface EntreeLecture { readonly pieces_jointes: readonly string[]; readonly adresse?: string; readonly reponses?: Readonly<Record<string, unknown>> }

/** Entrée de l'outil de lecture relue sans confiance ; null si elle est inutilisable. */
export function entreeLecture(input: unknown): EntreeLecture | null {
  const i = obj(input);
  const pj = i?.['pieces_jointes'];
  if (!Array.isArray(pj) || pj.length < 1 || pj.length > 12 || pj.some((c) => typeof c !== 'string' || c.length < 3 || c.length > 300)) return null;
  const adresse = txt(i!['adresse'], 300);
  const reponses = obj(i!['reponses']);
  return { pieces_jointes: pj as string[], ...(adresse ? { adresse } : {}), ...(reponses ? { reponses } : {}) };
}

const RE_RELISIBLE = /\.(pdf|png|jpe?g)$/i;
const RE_RELISIBLE_DXF = /\.(pdf|png|jpe?g|dxf)$/i;
const nomAffiche = (chemin: string) => (chemin.split('/').pop() ?? '').replace(/^\d{8}-\d{6}-/, '');

/** Pièce jointe à relire pour une carte (le nom de la carte est celui du fichier sans l'horodatage du stockage). */
export function sourcePourCarte(input: unknown, carte: CartePlan, o: { readonly dxf?: boolean } = {}): Omit<SourceRelecture, 'appelId' | 'recent'> | null {
  const pj = obj(input)?.['pieces_jointes'];
  const re = o.dxf ? RE_RELISIBLE_DXF : RE_RELISIBLE;
  const chemins = (Array.isArray(pj) ? pj : []).filter((c): c is string => typeof c === 'string' && c.length <= 400 && re.test(c));
  const chemin = chemins.find((c) => nomAffiche(c) === carte.fichier) ?? (chemins.length === 1 ? chemins[0] : null);
  if (!chemin) return null;
  return { chemin, type: /\.pdf$/i.test(chemin) ? 'pdf' : /\.dxf$/i.test(chemin) ? 'dxf' : 'image' };
}

/** Sources alignées sur cartesPlanDesOutils (même parcours, même filtre) ; null quand aucune image n'est relisible (DXF…). */
export function sourcesRelecturePlans(
  toolCalls: readonly { readonly id?: string; readonly status: string; readonly output?: unknown; readonly input?: unknown }[],
  creeLe: string | number | null | undefined,
  maintenantMs: number,
  /** RELECTURE-PLANS-2 : joindre l'entrée de la lecture (pour écrire les corrections dans le projet). */
  options: { readonly avecEntree?: boolean; readonly dxf?: boolean } = {},
): (SourceRelecture | null)[] {
  const t = typeof creeLe === 'number' ? creeLe : typeof creeLe === 'string' ? Date.parse(creeLe) : NaN;
  const recent = Number.isFinite(t) && maintenantMs - t >= -60_000 && maintenantMs - t <= FENETRE_AUTOMATIQUE_MS;
  const out: (SourceRelecture | null)[] = [];
  for (const tc of toolCalls) {
    if (tc.status === 'running') continue;
    const o = obj(tc.output);
    if (!o || o['mimmoza_plan'] === undefined) continue;
    const c = validerCartePlan(o['mimmoza_plan']);
    if (!c) continue;
    const s = tc.id ? sourcePourCarte(tc.input, c, { dxf: options.dxf ?? RELECTURE_DXF_ACTIVE }) : null;
    const entree = options.avecEntree ? entreeLecture(tc.input) : null;
    out.push(s && tc.id ? { ...s, appelId: tc.id, recent, ...(entree ? { entree } : {}) } : null);
  }
  return out;
}

/**
 * RELECTURE-PLANS-2 : la carte porte-t-elle des identifiants de pièce utilisables (toutes les pièces relues, uniques,
 * 80 caractères au plus) ? Sinon le résumé numérote les pièces (p1, p2…) et les corrections ne peuvent pas être
 * écrites dans le projet (seulement envoyées en message).
 */
export function identifiantsStables(niveau: NiveauCarte): boolean {
  const ids = niveau.pieces.slice(0, 80).map((p) => p.id);
  return ids.length > 0 && ids.every((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80) && new Set(ids).size === ids.length;
}

/** Résumé d'un niveau de la carte pour la relecture (identifiants de la carte, sinon p1, p2… dans l'ordre affiché). */
export function planResumeDeNiveau(carte: CartePlan, niveau: NiveauCarte): PlanResume {
  const stables = identifiantsStables(niveau);
  return {
    niveau: { id: niveau.id, libelle: niveau.libelle },
    echelle: carte.echelle ? { metresParUnite: carte.echelle.valeur, nature: carte.echelle.nature } : null,
    pieces: niveau.pieces.slice(0, 80).map((p, k) => ({
      id: stables ? p.id as string : `p${k + 1}`,
      nom: p.nom,
      surfaceEcrite: p.nature === 'lu' ? p.surface : null,
      aireMesuree: p.nature === 'mesure' ? p.surface : null,
      statut: p.nature ?? 'inconnu',
      contourIsole: p.isolee,
    })),
    murs: niveau.murs,
    ouvertures: niveau.ouvertures,
  };
}

/** Page du PDF à relire pour le niveau d'indice `indexNiveau` ; `certaine` : correspondance sans ambiguïté. */
export function pageParDefaut(indexNiveau: number, nbPages: number, nbNiveaux: number): { page: number; certaine: boolean } {
  const n = Math.max(1, Math.floor(nbPages));
  if (n === 1) return { page: 1, certaine: true };
  return { page: Math.min(n, Math.max(1, indexNiveau + 1)), certaine: n === nbNiveaux };
}

/**
 * RELECTURE-PLANS-2 : page à relire pour un niveau. La page écrite dans la carte (page du document d'où vient le
 * niveau) fait foi quand elle existe dans le fichier ; sinon, correspondance par rang (pageParDefaut).
 */
export function pageDuNiveau(niveau: NiveauCarte, indexNiveau: number, nbPages: number, nbNiveaux: number): { page: number; certaine: boolean; source: 'carte' | 'rang' } {
  const n = Math.max(1, Math.floor(nbPages));
  if (typeof niveau.page === 'number' && niveau.page >= 1 && niveau.page <= n) return { page: niveau.page, certaine: true, source: 'carte' };
  return { ...pageParDefaut(indexNiveau, n, nbNiveaux), source: 'rang' };
}

/** Côté long de l'image envoyée à la relecture (px), comme COTE_LONG_MAX_PX du serveur. */
export const COTE_LONG_PX = 1568;

/** Taille de rendu : côté long ramené à `coteLong` (une image plus petite n'est pas agrandie, sauf `agrandir` : page PDF). */
export function dimensionsCible(largeur: number, hauteur: number, coteLong = COTE_LONG_PX, agrandir = false): { largeur: number; hauteur: number; echelle: number } {
  const m = Math.max(largeur, hauteur);
  if (!(m > 0)) return { largeur: 0, hauteur: 0, echelle: 0 };
  const echelle = !agrandir && m <= coteLong ? 1 : coteLong / m;
  return { largeur: Math.min(coteLong, Math.max(1, Math.floor(largeur * echelle))), hauteur: Math.min(coteLong, Math.max(1, Math.floor(hauteur * echelle))), echelle };
}

// ── Décisions de l'utilisateur ───────────────────────────────────────────────

export type Decision = 'accepte' | 'refuse';
export type Decisions = Readonly<Record<string, Decision>>;

/** Pose (ou retire, si elle est déjà posée) la décision d'une ligne. Pur. */
export function decider(d: Decisions, id: string, choix: Decision): Decisions {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- la clé est retirée par déstructuration (valeur ignorée)
  if (d[id] === choix) { const { [id]: _retire, ...reste } = d; return reste; }
  return { ...d, [id]: choix };
}

/** Lignes qui demandent une décision (les pièces conformes ou non relues n'en demandent pas). */
export const aDecider = (r: RelectureValidee): CorrectionPiece[] =>
  [...r.pieces.filter((p) => p.verdict !== 'ok' && p.verdict !== 'non_relue'), ...r.ajouts];

export const correctionsAcceptees = (r: RelectureValidee, d: Decisions): CorrectionPiece[] => aDecider(r).filter((c) => d[c.id] === 'accepte');

export const LIBELLE_VERDICT: Readonly<Record<VerdictAffiche, string>> = {
  ok: 'Conforme', nom_a_corriger: 'Nom à corriger', surface_a_corriger: 'Surface à corriger', piece_manquante: 'Pièce manquante',
  piece_en_trop: 'Pièce en trop', contour_douteux: 'Contour à vérifier', non_relue: 'Non relue',
};

/** Phrase de la proposition, pour l'affichage et pour le message. */
export function phraseCorrection(c: CorrectionPiece): string {
  const nom = c.nomActuel ?? 'Pièce sans nom';
  switch (c.verdict) {
    case 'nom_a_corriger': return `${nom} → nom « ${c.nomVu} »`;
    case 'surface_a_corriger': return `${nom} → surface ${c.surfaceVueM2 !== null ? fr(c.surfaceVueM2) : '?'} m²`;
    case 'piece_manquante': return `Pièce à ajouter : ${c.nomVu}${c.surfaceVueM2 !== null ? `, ${fr(c.surfaceVueM2)} m²` : ''}`;
    case 'piece_en_trop': return `${nom} : pièce en trop`;
    case 'contour_douteux': return `${nom} : contour à vérifier`;
    default: return nom;
  }
}

/** Message envoyé au chat pour les corrections ACCEPTÉES ; null si aucune. */
export function messageCorrectionsValidees(fichier: string, niveau: string, r: RelectureValidee, d: Decisions): string | null {
  const acc = correctionsAcceptees(r, d);
  if (!acc.length) return null;
  const lignes = acc.map((c) => `- ${phraseCorrection(c)}${c.texteLu ? ` (écrit sur le plan : « ${c.texteLu} »)` : ''}`);
  return `Corrections que je valide après relecture du plan « ${fichier} » (${niveau}) :\n${lignes.join('\n')}\nTiens-en compte pour la suite.`;
}

// ── RELECTURE-PLANS-2 : écrire les corrections acceptées dans le projet ──────

/** Correction du plan (forme lue par le module du Studio, appliquerCorrections). */
export interface CorrectionProjet {
  readonly niveauId: string;
  readonly pieceId: string | null;
  readonly genre: 'nom' | 'surface_ecrite' | 'piece_manquante' | 'piece_en_trop' | 'contour_douteux';
  readonly nomAttendu?: string | null;
  readonly nom?: string;
  readonly surfaceM2?: number;
  readonly texteLu: string | null;
  readonly justification: string | null;
}

/**
 * Corrections ACCEPTÉES → corrections du plan. Vide si la carte n'a pas d'identifiants de pièce stables (carte plus
 * ancienne) : les corrections ne peuvent alors qu'être envoyées en message.
 */
export function correctionsPourProjet(niveau: NiveauCarte, r: RelectureValidee, d: Decisions): CorrectionProjet[] {
  if (!identifiantsStables(niveau)) return [];
  const connues = new Map(niveau.pieces.map((p) => [p.id as string, p]));
  const out: CorrectionProjet[] = [];
  for (const c of correctionsAcceptees(r, d)) {
    const base = { niveauId: niveau.id, texteLu: c.texteLu, justification: c.justification };
    if (c.verdict === 'piece_manquante') {
      if (!c.nomVu) continue;
      out.push({ ...base, pieceId: null, genre: 'piece_manquante', nom: c.nomVu, ...(c.surfaceVueM2 !== null ? { surfaceM2: c.surfaceVueM2 } : {}) });
      continue;
    }
    const p = c.pieceId ? connues.get(c.pieceId) : undefined;
    if (!p) continue;
    const designee = { ...base, pieceId: c.pieceId, nomAttendu: p.nom };
    if (c.verdict === 'nom_a_corriger' && c.nomVu) out.push({ ...designee, genre: 'nom', nom: c.nomVu });
    else if (c.verdict === 'surface_a_corriger' && c.surfaceVueM2 !== null) out.push({ ...designee, genre: 'surface_ecrite', surfaceM2: c.surfaceVueM2 });
    else if (c.verdict === 'piece_en_trop') out.push({ ...designee, genre: 'piece_en_trop' });
    else if (c.verdict === 'contour_douteux') out.push({ ...designee, genre: 'contour_douteux' });
  }
  return out;
}

/** Résultat de l'écriture dans le projet, gardé avec la relecture. */
export interface ApplicationProjet {
  readonly enregistre: boolean;
  readonly versionN: number | null;
  readonly appliquees: number;
  readonly refusees: readonly string[];
  /** Phrase affichée (version enregistrée, ou raison du non-enregistrement). */
  readonly message: string;
  readonly date: string;
}
export type ResultatApplication = { readonly ok: true; readonly application: ApplicationProjet } | { readonly ok: false; readonly message: string };

/** Réponse HTTP de import-plans-v1 (corrections) → résultat affichable ; relue sans confiance. */
export function lireReponseApplication(statut: number, corps: unknown, maintenantIso: string): ResultatApplication {
  const c = obj(corps);
  if (statut !== 200 || c?.['ok'] !== true) {
    const message = txt(c?.['message'], 400) ?? (statut === 401 ? 'Votre session a expiré : reconnectez-vous pour enregistrer les corrections.' : 'Les corrections n’ont pas pu être enregistrées. Rien n’a été modifié.');
    return { ok: false, message };
  }
  const e = obj(c['enregistrement']);
  const data = obj(obj(c['resultat'])?.['data']);
  const corr = obj(data?.['corrections']);
  const appliquees = Array.isArray(corr?.['appliquees']) ? (corr!['appliquees'] as unknown[]).length : 0;
  const refusees = (Array.isArray(corr?.['refusees']) ? corr!['refusees'] as unknown[] : []).map((x) => txt(obj(x)?.['raison'], 300)).filter((x): x is string => !!x).slice(0, 20);
  const enregistre = e?.['enregistre'] === true;
  const versionN = nb(obj(e?.['version'])?.['n']);
  const raison = txt(e?.['raison'], 400);
  const s = (n: number) => (n > 1 ? 's' : '');
  const message = enregistre && versionN !== null
    ? `${appliquees} correction${s(appliquees)} enregistrée${s(appliquees)} dans la version ${versionN} du projet (les versions précédentes restent).`
    : `Corrections non enregistrées : ${raison ?? 'raison inconnue'}.`;
  return { ok: true, application: { enregistre: enregistre && versionN !== null, versionN, appliquees, refusees, message, date: maintenantIso } };
}

/** Corps envoyé à import-plans-v1 pour écrire les corrections (mêmes fichiers, adresse et réponses que la lecture). */
export function corpsApplication(entree: EntreeLecture, corrections: readonly CorrectionProjet[], o: { conversationId?: string | null; modele?: string | null; date?: string | null; relectureId?: string | null }): Record<string, unknown> {
  return {
    pieces_jointes: entree.pieces_jointes, ...(entree.adresse ? { adresse: entree.adresse } : {}), ...(entree.reponses ? { reponses: entree.reponses } : {}),
    ...(o.conversationId ? { conversation_id: o.conversationId } : {}),
    corrections,
    relecture: { modele: o.modele ?? null, date: o.date ?? null, relectureId: o.relectureId ?? null },
  };
}

// ── Réponse du serveur ───────────────────────────────────────────────────────

export interface CoutRelecture { readonly jetons: number; readonly jetonsReserves: number; readonly eurHT: number }
/** RELECTURE-PLANS-2 : relecture retrouvée dans la mémoire du serveur (aucun nouveau débit) ; identifiant de la ligne. */
export interface InfosServeur { readonly serveurId: string | null; readonly dejaRelue: boolean; readonly modele: string | null; readonly date: string | null; readonly decisions: Decisions }
export type ResultatRelecture =
  | { readonly ok: true; readonly relecture: RelectureValidee; readonly cout: CoutRelecture; readonly serveur?: InfosServeur }
  | { readonly ok: false; readonly code: string; readonly message: string };

const VERDICTS_AFFICHES: readonly VerdictAffiche[] = ['ok', 'nom_a_corriger', 'surface_a_corriger', 'piece_manquante', 'piece_en_trop', 'contour_douteux', 'non_relue'];

function correctionSure(v: unknown): CorrectionPiece | null {
  const c = obj(v);
  if (!c || !VERDICTS_AFFICHES.includes(c['verdict'] as VerdictAffiche)) return null;
  const id = txt(c['id'], 80);
  if (!id) return null;
  return {
    id, pieceId: txt(c['pieceId'], 80), nomActuel: txt(c['nomActuel'], 120), verdict: c['verdict'] as VerdictAffiche,
    nomVu: txt(c['nomVu'], 120), surfaceVueM2: nb(c['surfaceVueM2']), texteLu: txt(c['texteLu'], 300), justification: txt(c['justification'], 400),
  };
}

/** Relecture relue sans confiance (réponse du serveur ou mémoire locale) ; null si inutilisable. */
export function relectureSure(v: unknown): RelectureValidee | null {
  const r = obj(v);
  if (!r || r['version'] !== 'relecture-plans-1' || typeof r['lisible'] !== 'boolean' || !Array.isArray(r['pieces']) || !Array.isArray(r['ajouts'])) return null;
  const pieces = r['pieces'].slice(0, 100).map(correctionSure);
  const ajouts = r['ajouts'].slice(0, 40).map(correctionSure);
  if (pieces.some((p) => !p) || ajouts.some((p) => !p)) return null;
  const controles = controlesSurs(r['controles']);
  const tuiles = tuilesSures(r['tuiles']);
  const conflits = Array.isArray(r['conflits']) ? (r['conflits'] as unknown[]).map((x) => txt(x, 80)).filter((x): x is string => !!x).slice(0, 100) : [];
  return {
    version: 'relecture-plans-1', lisible: r['lisible'], pieces: pieces as CorrectionPiece[], ajouts: ajouts as CorrectionPiece[],
    rejetees: Array.isArray(r['rejetees']) ? (r['rejetees'] as unknown[]).map(obj).filter((x): x is Obj => !!x).map((x) => ({ indice: nb(x['indice']) ?? 0, raison: txt(x['raison'], 200) ?? '' })) : [],
    remarque: txt(r['remarque'], 600),
    ...(controles ? { controles } : {}), ...(tuiles ? { tuiles } : {}), ...(conflits.length ? { conflits } : {}),
  };
}

// ── LECTURE-PLANS-16 : contrôles de la page ──────────────────────────────────

const TYPES_FEUILLE_SITE: readonly string[] = ['plan_de_niveau', 'plan_de_masse', 'situation', 'facade', 'coupe', 'detail', 'notice', 'autre', 'indetermine'];
const LIBELLE_FEUILLE_SITE: Readonly<Record<string, string>> = {
  plan_de_niveau: 'plan de niveau', plan_de_masse: 'plan de masse', situation: 'plan de situation', facade: 'façade', coupe: 'coupe',
  detail: 'détail', notice: 'notice ou tableau', autre: 'autre feuille', indetermine: 'type non établi', mixte: 'planche mixte',
};

/** Contrôles relus sans confiance (réponse du serveur ou mémoire) ; null si absents ou inutilisables. */
export function controlesSurs(v: unknown): ControlesValides | null {
  const c = obj(v);
  if (!c) return null;
  const f = obj(c['feuille']), n = obj(c['niveaux']), k = obj(c['cotes']);
  const type = f?.['type'];
  if (!f || !n || !k || (type !== 'mixte' && !TYPES_FEUILLE_SITE.includes(type as string))) return null;
  const types = Array.isArray(f['types']) ? (f['types'] as unknown[]).filter((t): t is TypeFeuille => TYPES_FEUILLE_SITE.includes(t as string)).slice(0, 9) : undefined;
  const lus = (Array.isArray(n['lus']) ? n['lus'] as unknown[] : []).slice(0, 12).map(obj).filter((x): x is Obj => !!x)
    .map((x) => ({ nom: txt(x['nom'], 60), texteLu: txt(x['texteLu'], 200), rang: typeof x['rang'] === 'number' || typeof x['rang'] === 'string' ? x['rang'] as number | string : null }))
    .filter((x): x is { nom: string; texteLu: string; rang: number | string } => !!x.nom && !!x.texteLu && x.rang !== null);
  const conc = n['concordance'];
  const etat = k['etat'];
  return {
    feuille: { type: type as TypeFeuille | 'mixte', ...(types ? { types } : {}), texteLu: txt(f['texteLu'], 200), justification: txt(f['justification'], 400) },
    niveaux: { lus, concordance: conc === 'concorde' || conc === 'different' || conc === 'indetermine' ? conc : 'non_lu' },
    cotes: { etat: etat === 'presentes' || etat === 'absentes' ? etat : 'non_dit', exempleLu: txt(k['exempleLu'], 120), justification: txt(k['justification'], 400) },
    ouverturesDouteuses: (Array.isArray(c['ouverturesDouteuses']) ? c['ouverturesDouteuses'] as unknown[] : []).slice(0, 100).map(obj).filter((x): x is Obj => !!x)
      .map((x) => ({ pieceId: txt(x['pieceId'], 80), description: txt(x['description'], 200) ?? '', texteLu: txt(x['texteLu'], 200), justification: txt(x['justification'], 400) ?? '' }))
      .filter((x) => x.description && x.justification),
    alertes: (Array.isArray(c['alertes']) ? c['alertes'] as unknown[] : []).map((x) => txt(x, 600)).filter((x): x is string => !!x).slice(0, 20),
  };
}

function tuilesSures(v: unknown): InfosTuiles | null {
  const t = obj(v);
  if (!t || !Array.isArray(t['indices'])) return null;
  const total = nb(t['total']), lot = nb(t['lot']), lots = nb(t['lots']);
  if (total === null || lot === null || lots === null) return null;
  return { indices: (t['indices'] as unknown[]).filter((x): x is number => typeof x === 'number').slice(0, 40), total, pxParMm: nb(t['pxParMm']), lot, lots };
}

/** Phrases des contrôles pour l'affichage (le texte lu sur l'image est toujours cité). */
export function phrasesControles(c: ControlesValides): string[] {
  const out: string[] = [];
  const f = c.feuille;
  out.push(f.type === 'indetermine' ? 'Type de feuille : non établi (aucun titre lisible).'
    : `Type de feuille : ${f.type === 'mixte' ? `planche mixte (${(f.types ?? []).map((t) => LIBELLE_FEUILLE_SITE[t]).join(', ')})` : LIBELLE_FEUILLE_SITE[f.type]}${f.texteLu ? ` — écrit : « ${f.texteLu} »` : ''}.`);
  out.push(c.niveaux.lus.length ? `Niveau(x) écrit(s) sur la page : ${c.niveaux.lus.map((n) => n.nom).join(', ')}${c.niveaux.concordance === 'concorde' ? ' (concorde avec la lecture)' : ''}.` : 'Niveau : aucun nom de niveau lu sur la page.');
  out.push(c.cotes.etat === 'presentes' ? `Cotes : présentes (par exemple « ${c.cotes.exempleLu} »).` : c.cotes.etat === 'absentes' ? 'Cotes : aucune cote visible selon la relecture.' : 'Cotes : non établi.');
  if (c.ouverturesDouteuses.length) out.push(`Ouvertures douteuses : ${c.ouverturesDouteuses.map((o) => `${o.description} (${o.justification})`).join(' ; ')}.`);
  return out;
}

/** Contexte envoyé avec la relecture : libellés de tous les niveaux de la carte et format de la source (hors empreinte). */
export const contexteDeCarte = (carte: CartePlan, format: SourceRelecture['type']): { niveaux_carte: string[]; format: SourceRelecture['type'] } =>
  ({ niveaux_carte: carte.niveaux.slice(0, 30).map((n) => n.libelle), format });

/** Coût cumulé de plusieurs appels (lots de tuiles). */
export const cumulerCouts = (cs: readonly CoutRelecture[]): CoutRelecture =>
  ({ jetons: cs.reduce((s, c) => s + c.jetons, 0), jetonsReserves: cs.reduce((s, c) => s + c.jetonsReserves, 0), eurHT: Math.round(cs.reduce((s, c) => s + c.eurHT, 0) * 100) / 100 });

/** Réponse HTTP de relire-plan-v1 → résultat affichable. */
export function lireReponseRelecture(statut: number, corps: unknown): ResultatRelecture {
  const c = obj(corps);
  if (statut === 200 && c?.['ok'] === true) {
    const relecture = relectureSure(c['relecture']);
    const k = obj(c['cout']);
    const jetons = nb(k?.['jetons']), reserves = nb(k?.['jetons_reserves']), eur = nb(k?.['eur_ht']);
    if (relecture && jetons !== null && reserves !== null && eur !== null) {
      const mem = obj(c['memoire']);
      const serveur: InfosServeur | null = mem || c['deja_relue'] === true || typeof k?.['modele'] === 'string'
        ? { serveurId: txt(mem?.['id'], 80), dejaRelue: c['deja_relue'] === true, modele: txt(k?.['modele'], 80), date: txt(mem?.['cree_le'], 40), decisions: decisionsSures(mem?.['decisions']) }
        : null;
      return { ok: true, relecture, cout: { jetons, jetonsReserves: reserves, eurHT: eur }, ...(serveur ? { serveur } : {}) };
    }
    return { ok: false, code: 'reponse_illisible', message: 'La relecture a répondu dans un format inattendu.' };
  }
  const code = txt(c?.['code'], 60) ?? (statut === 401 ? 'non_authentifie' : 'erreur');
  const message = txt(c?.['message'], 400)
    ?? (statut === 401 ? 'Votre session a expiré : reconnectez-vous pour faire relire le plan.' : 'La relecture n’a pas pu être faite. Aucun jeton n’a été débité.');
  return { ok: false, code, message };
}

export const libelleCout = (c: CoutRelecture): string =>
  `Relecture : ${c.jetons} jeton${c.jetons > 1 ? 's' : ''} (${c.eurHT.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT)`;

// ── Mémoire locale ───────────────────────────────────────────────────────────

export interface Memoire { getItem(k: string): string | null; setItem(k: string, v: string): void }
export interface RelectureMemorisee {
  readonly page: number; readonly relecture: RelectureValidee; readonly cout: CoutRelecture; readonly decisions: Decisions; readonly envoye: boolean;
  /** RELECTURE-PLANS-2 : ligne de la mémoire du serveur (plan_relectures), si elle existe. */
  readonly serveurId?: string | null;
  /** RELECTURE-PLANS-2 : relecture retrouvée sans nouveau débit. */
  readonly dejaRelue?: boolean;
  readonly modele?: string | null;
  readonly date?: string | null;
  /** RELECTURE-PLANS-2 : corrections écrites dans le projet. */
  readonly application?: ApplicationProjet | null;
}

/** Décisions relues sans confiance. */
export function decisionsSures(v: unknown): Decisions {
  const out: Record<string, Decision> = {};
  for (const [id, d] of Object.entries(obj(v) ?? {}).slice(0, 200)) if ((d === 'accepte' || d === 'refuse') && id.length <= 160) out[id] = d;
  return out;
}
function applicationSure(v: unknown): ApplicationProjet | null {
  const a = obj(v);
  if (!a || typeof a['enregistre'] !== 'boolean') return null;
  const message = txt(a['message'], 600);
  if (!message) return null;
  return {
    enregistre: a['enregistre'], versionN: nb(a['versionN']), appliquees: nb(a['appliquees']) ?? 0,
    refusees: (Array.isArray(a['refusees']) ? a['refusees'] : []).map((x) => txt(x, 300)).filter((x): x is string => !!x).slice(0, 20),
    message, date: txt(a['date'], 40) ?? '',
  };
}

/**
 * RELECTURE-PLANS-2 : ligne de la table plan_relectures (mémoire du serveur) → relecture mémorisée ; null si elle est
 * inutilisable. Colonnes : id, page, relecture, decisions, cout_jetons, cout_jetons_reserves, cout_eur_ht, modele,
 * cree_le, application.
 */
export function depuisLigneServeur(v: unknown): RelectureMemorisee | null {
  const l = obj(v);
  const relecture = relectureSure(l?.['relecture']);
  const page = nb(l?.['page']);
  const jetons = nb(l?.['cout_jetons']), reserves = nb(l?.['cout_jetons_reserves']), eur = typeof l?.['cout_eur_ht'] === 'string' ? Number(l['cout_eur_ht']) : nb(l?.['cout_eur_ht']);
  if (!l || !relecture || page === null || jetons === null || reserves === null || eur === null || !Number.isFinite(eur)) return null;
  // LECTURE-PLANS-16 : un LOT de tuiles n'est pas la relecture de la page (les autres lots sont relus, sans débit, à la demande).
  if (relecture.tuiles && relecture.tuiles.lots > 1) return null;
  return {
    page, relecture, cout: { jetons, jetonsReserves: reserves, eurHT: eur }, decisions: decisionsSures(l['decisions']), envoye: false,
    serveurId: txt(l['id'], 80), dejaRelue: true, modele: txt(l['modele'], 80), date: txt(l['cree_le'], 40), application: applicationSure(l['application']),
  };
}

export const cleMemoire = (appelId: string, niveauId: string) => `mimmoza.relecture-plan.v1:${appelId}:${niveauId}`;

export function lireMemoire(m: Memoire | null | undefined, cle: string): RelectureMemorisee | null {
  try {
    const v = obj(JSON.parse(m?.getItem(cle) ?? 'null'));
    const relecture = relectureSure(v?.['relecture']);
    const k = obj(v?.['cout']);
    const page = nb(v?.['page']);
    if (!v || !relecture || !k || page === null) return null;
    const decisions = decisionsSures(v['decisions']);
    const application = applicationSure(v['application']);
    return {
      page, relecture, cout: { jetons: nb(k['jetons']) ?? 0, jetonsReserves: nb(k['jetonsReserves']) ?? 0, eurHT: nb(k['eurHT']) ?? 0 }, decisions, envoye: v['envoye'] === true,
      ...(txt(v['serveurId'], 80) ? { serveurId: txt(v['serveurId'], 80) } : {}),
      ...(v['dejaRelue'] === true ? { dejaRelue: true } : {}),
      ...(txt(v['modele'], 80) ? { modele: txt(v['modele'], 80) } : {}),
      ...(txt(v['date'], 40) ? { date: txt(v['date'], 40) } : {}),
      ...(application ? { application } : {}),
    };
  } catch { return null; }
}

export function ecrireMemoire(m: Memoire | null | undefined, cle: string, v: RelectureMemorisee): void {
  try { m?.setItem(cle, JSON.stringify(v)); } catch { /* mémoire pleine ou interdite : sans conséquence */ }
}
