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
// =============================================================================
import { validerCartePlan, type CartePlan, type NiveauCarte } from './cartePlan.ts';
import type { CorrectionPiece, PlanResume, RelectureValidee, VerdictAffiche } from '../../../../supabase/functions/_shared/plans/relecture.ts';

export type { CorrectionPiece, PlanResume, RelectureValidee, VerdictAffiche };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
const txt = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/[  ]/g, ' ');

/** Une relecture lancée automatiquement seulement pour un plan lu il y a moins de 15 minutes (pas en relisant l'historique). */
export const FENETRE_AUTOMATIQUE_MS = 15 * 60 * 1000;

export interface SourceRelecture {
  /** Identifiant de l'appel de l'outil de lecture (clé de la mémoire locale). */
  readonly appelId: string;
  /** Chemin dans le stockage des pièces jointes (dossier de l'utilisateur). */
  readonly chemin: string;
  readonly type: 'pdf' | 'image';
  /** Plan lu à l'instant : relecture lancée sans clic (décision du 03/12 : relecture systématique). */
  readonly recent: boolean;
}

const RE_RELISIBLE = /\.(pdf|png|jpe?g)$/i;
const nomAffiche = (chemin: string) => (chemin.split('/').pop() ?? '').replace(/^\d{8}-\d{6}-/, '');

/** Pièce jointe à relire pour une carte (le nom de la carte est celui du fichier sans l'horodatage du stockage). */
export function sourcePourCarte(input: unknown, carte: CartePlan): Omit<SourceRelecture, 'appelId' | 'recent'> | null {
  const pj = obj(input)?.['pieces_jointes'];
  const chemins = (Array.isArray(pj) ? pj : []).filter((c): c is string => typeof c === 'string' && c.length <= 400 && RE_RELISIBLE.test(c));
  const chemin = chemins.find((c) => nomAffiche(c) === carte.fichier) ?? (chemins.length === 1 ? chemins[0] : null);
  if (!chemin) return null;
  return { chemin, type: /\.pdf$/i.test(chemin) ? 'pdf' : 'image' };
}

/** Sources alignées sur cartesPlanDesOutils (même parcours, même filtre) ; null quand aucune image n'est relisible (DXF…). */
export function sourcesRelecturePlans(
  toolCalls: readonly { readonly id?: string; readonly status: string; readonly output?: unknown; readonly input?: unknown }[],
  creeLe: string | number | null | undefined,
  maintenantMs: number,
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
    const s = tc.id ? sourcePourCarte(tc.input, c) : null;
    out.push(s && tc.id ? { ...s, appelId: tc.id, recent } : null);
  }
  return out;
}

/** Résumé d'un niveau de la carte pour la relecture (identifiants p1, p2… dans l'ordre des pièces affichées). */
export function planResumeDeNiveau(carte: CartePlan, niveau: NiveauCarte): PlanResume {
  return {
    niveau: { id: niveau.id, libelle: niveau.libelle },
    echelle: carte.echelle ? { metresParUnite: carte.echelle.valeur, nature: carte.echelle.nature } : null,
    pieces: niveau.pieces.slice(0, 80).map((p, k) => ({
      id: `p${k + 1}`,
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

// ── Réponse du serveur ───────────────────────────────────────────────────────

export interface CoutRelecture { readonly jetons: number; readonly jetonsReserves: number; readonly eurHT: number }
export type ResultatRelecture =
  | { readonly ok: true; readonly relecture: RelectureValidee; readonly cout: CoutRelecture }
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
  return {
    version: 'relecture-plans-1', lisible: r['lisible'], pieces: pieces as CorrectionPiece[], ajouts: ajouts as CorrectionPiece[],
    rejetees: Array.isArray(r['rejetees']) ? (r['rejetees'] as unknown[]).map(obj).filter((x): x is Obj => !!x).map((x) => ({ indice: nb(x['indice']) ?? 0, raison: txt(x['raison'], 200) ?? '' })) : [],
    remarque: txt(r['remarque'], 600),
  };
}

/** Réponse HTTP de relire-plan-v1 → résultat affichable. */
export function lireReponseRelecture(statut: number, corps: unknown): ResultatRelecture {
  const c = obj(corps);
  if (statut === 200 && c?.['ok'] === true) {
    const relecture = relectureSure(c['relecture']);
    const k = obj(c['cout']);
    const jetons = nb(k?.['jetons']), reserves = nb(k?.['jetons_reserves']), eur = nb(k?.['eur_ht']);
    if (relecture && jetons !== null && reserves !== null && eur !== null) return { ok: true, relecture, cout: { jetons, jetonsReserves: reserves, eurHT: eur } };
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
export interface RelectureMemorisee { readonly page: number; readonly relecture: RelectureValidee; readonly cout: CoutRelecture; readonly decisions: Decisions; readonly envoye: boolean }

export const cleMemoire = (appelId: string, niveauId: string) => `mimmoza.relecture-plan.v1:${appelId}:${niveauId}`;

export function lireMemoire(m: Memoire | null | undefined, cle: string): RelectureMemorisee | null {
  try {
    const v = obj(JSON.parse(m?.getItem(cle) ?? 'null'));
    const relecture = relectureSure(v?.['relecture']);
    const k = obj(v?.['cout']);
    const page = nb(v?.['page']);
    if (!v || !relecture || !k || page === null) return null;
    const decisions: Record<string, Decision> = {};
    for (const [id, d] of Object.entries(obj(v['decisions']) ?? {})) if (d === 'accepte' || d === 'refuse') decisions[id] = d;
    return { page, relecture, cout: { jetons: nb(k['jetons']) ?? 0, jetonsReserves: nb(k['jetonsReserves']) ?? 0, eurHT: nb(k['eurHT']) ?? 0 }, decisions, envoye: v['envoye'] === true };
  } catch { return null; }
}

export function ecrireMemoire(m: Memoire | null | undefined, cle: string, v: RelectureMemorisee): void {
  try { m?.setItem(cle, JSON.stringify(v)); } catch { /* mémoire pleine ou interdite : sans conséquence */ }
}
