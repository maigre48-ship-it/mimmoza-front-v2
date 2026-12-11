// supabase/functions/_shared/plans/relectureTuiles.ts
// =============================================================================
// LECTURE-PLANS-16 (relecture v2, écart n° 5 de l'AUDIT-LECTURE-2) — RELECTURE PAR TUILES. Module PUR (aucune dépendance
// réseau ni Deno), lu par relire-plan-v1 ET par le site (grille, lots, fusion des lots).
// -----------------------------------------------------------------------------
// Pourquoi : la page entière part en 1 568 px de côté long ; sur un A0 (1 189 mm) cela fait 1,3 px/mm, et le modèle
// réduit encore l'image (palier standard : 1 568 jetons visuels au plus, soit ~1 318 × 932 px pour une page ISO) :
// un texte de 2,5 mm y fait 3 px. Illisible.
// Comment : la page est découpée en TUILES lisibles qui se recouvrent ; un appel relit un LOT de tuiles (une image par
// tuile) ; le modèle répond tuile par tuile (il SIGNALE) ; le CODE valide chaque tuile avec les mêmes garde-fous que la
// page entière (validerReponse) puis FUSIONNE et DÉCIDE (fusionnerRelectures) : propositions identiques regroupées,
// propositions contradictoires écartées (pièce « non relue », raison dite), contrôles réunis, alertes recalculées.
// Option DÉSACTIVÉE par défaut (coût par page plus élevé : décision d'Albé en attente) : le serveur refuse le mode
// tuiles sans RELECTURE_TUILES_ACTIVE=1, le site ne le propose pas sans RELECTURE_PAR_TUILES_ACTIVE.
// =============================================================================
import {
  CONSIGNE_SYSTEME, MAX_BASE64, MAX_OUVERTURES_DOUTEUSES, NOM_OUTIL_REPONSE, PLAFOND_ABSOLU_JETONS, SCHEMA_REPONSE, VERSION_RELECTURE,
  debitRelecture, decisionsControles, dimensionsPng, jetonsImage, lireContexte, normaliser, texteDemande, validerReponse,
  type ContexteRelecture, type ControlesValides, type CorrectionPiece, type EntreeRelecture, type InfosTuiles, type NiveauLu,
  type OuvertureDouteuse, type PlanResume, type RelectureValidee, type TypeFeuille,
} from './relecture.ts';
import { eurDepuisJetons } from '../billing/catalogue.ts';

// ── Grandeurs nommées (justification) ────────────────────────────────────────

/**
 * Hauteur de texte VISÉE : 1,8 mm, la plus petite hauteur normalisée d'écriture (ISO 3098 / NF E 04-505 : 1,8 · 2,5 ·
 * 3,5 mm) employée sur les plans pour les cotes et les étiquettes de pièces. Tout texte d'au moins 1,8 mm doit rester lisible.
 */
export const HAUTEUR_TEXTE_VISEE_MM = 1.8;
/** Hauteur minimale d'un caractère, en pixels, pour une lecture sûre par le modèle (≈ 7 px de hauteur de capitale). */
export const PX_MIN_PAR_CARACTERE = 7;
/** Résolution des tuiles : ⌈7 px ÷ 1,8 mm⌉ = 4 px/mm (un texte de 2,5 mm y fait 10 px ; la page entière en A0 : 1,1 à 1,3 px/mm). */
export const RESOLUTION_TUILE_PX_PAR_MM = Math.ceil(PX_MIN_PAR_CARACTERE / HAUTEUR_TEXTE_VISEE_MM);
/**
 * Côté d'une tuile : 1 092 px, le plus grand carré que l'API ne réduit pas sur le palier standard (39 × 39 carrés de
 * 28 px = 1 521 jetons visuels ≤ 1 568) ; le palier haute résolution (modèles 4.7 et suivants) le garde aussi tel quel.
 * À 4 px/mm, une tuile couvre 273 × 273 mm de papier.
 */
export const COTE_TUILE_PX = 1092;
/**
 * Recouvrement entre tuiles voisines : 40 mm de papier (160 px à 4 px/mm). Une étiquette de pièce (nom + surface,
 * ~16 caractères de 2,5 mm sur une ligne, deux lignes) mesure moins de 40 mm : elle est ENTIÈRE dans au moins une tuile.
 */
export const RECOUVREMENT_MM = 40;
/** Recouvrement en pixels quand la taille en millimètres est inconnue (image, DXF) : celui de 4 px/mm. */
export const RECOUVREMENT_PX = RECOUVREMENT_MM * RESOLUTION_TUILE_PX_PAR_MM;
/** Budget de tuiles par page : 20, soit un A0 entier à 4 px/mm (5 × 4). Au-delà, la résolution est réduite (jamais le budget dépassé). */
export const MAX_TUILES_PAR_PAGE = 20;
/** Résolution plancher quand le budget oblige à réduire (en dessous, la relecture par tuiles n'apporte plus rien). */
export const PX_PAR_MM_MIN = 1.5;
/** Tuiles par appel (un lot = une demande au modèle) : 4 images de 1 092 px ≈ 6 400 jetons d'image ; corps HTTP borné. */
export const MAX_TUILES_PAR_APPEL = 4;
/** Sortie maximale d'un appel par tuiles (réponse tuile par tuile, plus longue qu'une page entière). */
export const MAX_JETONS_SORTIE_TUILES = 8192;
/** Somme des images d'un appel (base64). */
export const MAX_BASE64_APPEL_TUILES = 12 * 1024 * 1024;
/** Plus petit côté accepté pour une tuile (bord de page étroit). */
export const COTE_TUILE_MIN_PX = 32;
export const MM_PAR_POINT = 25.4 / 72;

// ── Grille ───────────────────────────────────────────────────────────────────

export interface Tuile { readonly indice: number; readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number }
export interface Grille {
  readonly largeurPx: number; readonly hauteurPx: number;
  /** Résolution du papier (px/mm) ; null quand la taille en mm est inconnue (image). */
  readonly pxParMm: number | null;
  /** Hauteur en px d'un texte de 1,8 mm (null sans taille en mm). */
  readonly texteViseePx: number | null;
  readonly colonnes: number; readonly lignes: number;
  readonly tuiles: readonly Tuile[];
  /** Résolution réduite pour tenir dans le budget de tuiles. */
  readonly reduite: boolean;
}

/** Positions de départ sur un axe : tuiles de `cote`, recouvrement ≥ `recouvrement`, dernière tuile au ras du bord. */
export function positionsAxe(longueur: number, cote = COTE_TUILE_PX, recouvrement = RECOUVREMENT_PX): { debut: number; taille: number }[] {
  const L = Math.max(1, Math.round(longueur));
  if (L <= cote) return [{ debut: 0, taille: L }];
  const n = Math.ceil((L - recouvrement) / (cote - recouvrement));
  return Array.from({ length: n }, (_, i) => ({ debut: Math.round((i * (L - cote)) / (n - 1)), taille: cote }));
}

function grilleDe(largeurPx: number, hauteurPx: number, pxParMm: number | null, recouvrement: number, reduite: boolean): Grille {
  const xs = positionsAxe(largeurPx, COTE_TUILE_PX, recouvrement), ys = positionsAxe(hauteurPx, COTE_TUILE_PX, recouvrement);
  const tuiles: Tuile[] = [];
  for (const y of ys) for (const x of xs) tuiles.push({ indice: tuiles.length, x: x.debut, y: y.debut, largeur: x.taille, hauteur: y.taille });
  return {
    largeurPx: Math.round(largeurPx), hauteurPx: Math.round(hauteurPx), pxParMm,
    texteViseePx: pxParMm === null ? null : Math.round(HAUTEUR_TEXTE_VISEE_MM * pxParMm * 10) / 10,
    colonnes: xs.length, lignes: ys.length, tuiles, reduite,
  };
}
const nbTuiles = (l: number, h: number, rec: number) => positionsAxe(l, COTE_TUILE_PX, rec).length * positionsAxe(h, COTE_TUILE_PX, rec).length;

/**
 * Grille d'une page dont la taille papier est connue (PDF : points × 25,4 / 72). 4 px/mm ; si le budget de tuiles est
 * dépassé, la résolution descend par pas de 0,25 px/mm (plancher 1,5) ; null si même le plancher dépasse le budget.
 */
export function grillePapier(largeurMm: number, hauteurMm: number, budget = MAX_TUILES_PAR_PAGE): Grille | null {
  if (!(largeurMm > 0 && hauteurMm > 0)) return null;
  for (let k = RESOLUTION_TUILE_PX_PAR_MM; k >= PX_PAR_MM_MIN - 1e-9; k -= 0.25) {
    const l = largeurMm * k, h = hauteurMm * k, rec = RECOUVREMENT_MM * k;
    if (nbTuiles(l, h, rec) <= budget) return grilleDe(l, h, k, rec, k < RESOLUTION_TUILE_PX_PAR_MM);
  }
  return null;
}

/**
 * Grille d'une image (ou d'un rendu DXF) dont seule la taille en pixels est connue : jamais d'agrandissement ;
 * si le budget est dépassé, l'image est RÉDUITE (`echelle` < 1) jusqu'à tenir. Rend l'échelle à appliquer au rendu.
 */
export function grillePixels(largeurPx: number, hauteurPx: number, budget = MAX_TUILES_PAR_PAGE): { echelle: number; grille: Grille } {
  let e = 1;
  while (e > 0.05 && nbTuiles(largeurPx * e, hauteurPx * e, RECOUVREMENT_PX) > budget) e *= 0.95;
  return { echelle: e, grille: grilleDe(largeurPx * e, hauteurPx * e, null, RECOUVREMENT_PX, e < 1) };
}

/** Lots d'appels : tuiles par paquets de MAX_TUILES_PAR_APPEL, dans l'ordre de la grille. */
export function lotsDeTuiles<T>(tuiles: readonly T[], parAppel = MAX_TUILES_PAR_APPEL): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < tuiles.length; i += parAppel) out.push(tuiles.slice(i, i + parAppel));
  return out;
}

// ── Entrée (corps reçu par relire-plan-v1, mode tuiles) ──────────────────────

export interface TuileRecue extends Tuile { readonly imagePngBase64: string }
export interface EntreeRelectureTuiles {
  readonly mode: 'tuiles';
  readonly tuiles: readonly TuileRecue[];
  readonly grille: { readonly largeurPx: number; readonly hauteurPx: number; readonly pxParMm: number | null; readonly total: number };
  readonly lot: { readonly numero: number; readonly sur: number };
  readonly plan: PlanResume;
  readonly page: number | null;
  readonly contexte?: ContexteRelecture;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
const entier = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const RE_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Validation STRICTE du corps d'un appel par tuiles :
 * { mode: 'tuiles', tuiles: [{ indice, x, y, image_png_base64 }], grille: { largeur_px, hauteur_px, px_par_mm, total },
 *   lot: { numero, sur }, plan, page?, contexte? }. Le résumé du plan est validé par la règle de la page entière.
 */
export function validerEntreeTuiles(
  corps: unknown,
  validerPlan: (c: unknown) => { ok: true; plan: PlanResume; page: number | null } | { ok: false; message: string },
): { ok: true; entree: EntreeRelectureTuiles } | { ok: false; message: string } {
  const c = obj(corps);
  if (!c || c['mode'] !== 'tuiles') return { ok: false, message: 'mode « tuiles » attendu' };
  const g = obj(c['grille']);
  const L = entier(g?.['largeur_px'], 1, 40_000), H = entier(g?.['hauteur_px'], 1, 40_000), total = entier(g?.['total'], 1, MAX_TUILES_PAR_PAGE);
  const k = g?.['px_par_mm'];
  if (L === null || H === null || total === null) return { ok: false, message: `grille : largeur_px, hauteur_px et total (1 à ${MAX_TUILES_PAR_PAGE}) attendus` };
  if (k !== null && k !== undefined && !(typeof k === 'number' && k >= 0.5 && k <= 20)) return { ok: false, message: 'grille.px_par_mm : nombre de 0,5 à 20 ou null' };
  const lot = obj(c['lot']);
  const sur = entier(lot?.['sur'], 1, MAX_TUILES_PAR_PAGE), numero = entier(lot?.['numero'], 1, MAX_TUILES_PAR_PAGE);
  if (sur === null || numero === null || numero > sur) return { ok: false, message: 'lot : numero et sur attendus (1 ≤ numero ≤ sur)' };
  const brutes = c['tuiles'];
  if (!Array.isArray(brutes) || brutes.length < 1 || brutes.length > MAX_TUILES_PAR_APPEL) return { ok: false, message: `tuiles : 1 à ${MAX_TUILES_PAR_APPEL} tuiles par appel` };
  const tuiles: TuileRecue[] = [];
  const vus = new Set<number>();
  let somme = 0;
  for (const b of brutes) {
    const t = obj(b);
    const indice = entier(t?.['indice'], 0, total - 1), x = entier(t?.['x'], 0, L), y = entier(t?.['y'], 0, H);
    const img = t?.['image_png_base64'];
    if (indice === null || x === null || y === null) return { ok: false, message: 'tuile : indice, x et y entiers dans la grille attendus' };
    if (vus.has(indice)) return { ok: false, message: `tuile ${indice} envoyée deux fois` };
    vus.add(indice);
    if (typeof img !== 'string' || !img || img.length > MAX_BASE64 || !RE_BASE64.test(img)) return { ok: false, message: `tuile ${indice} : image PNG en base64 attendue (5 Mo au plus)` };
    somme += img.length;
    const d = dimensionsPng(img);
    if (!d) return { ok: false, message: `tuile ${indice} : ce n’est pas une image PNG` };
    if (Math.max(d.largeur, d.hauteur) > COTE_TUILE_PX) return { ok: false, message: `tuile ${indice} : côté de ${COTE_TUILE_PX} px au plus` };
    if (Math.min(d.largeur, d.hauteur) < COTE_TUILE_MIN_PX) return { ok: false, message: `tuile ${indice} : côté de ${COTE_TUILE_MIN_PX} px au moins` };
    if (x + d.largeur > L || y + d.hauteur > H) return { ok: false, message: `tuile ${indice} : hors de la page` };
    tuiles.push({ indice, x, y, largeur: d.largeur, hauteur: d.hauteur, imagePngBase64: img });
  }
  if (somme > MAX_BASE64_APPEL_TUILES) return { ok: false, message: 'tuiles trop lourdes pour un appel (12 Mo au plus en base64)' };
  const p = validerPlan(c);
  if (!p.ok) return p;
  const cx = lireContexte(c['contexte']);
  if (!cx.ok) return cx;
  return {
    ok: true,
    entree: {
      mode: 'tuiles', tuiles, grille: { largeurPx: L, hauteurPx: H, pxParMm: typeof k === 'number' ? k : null, total }, lot: { numero, sur },
      plan: p.plan, page: p.page, ...(cx.contexte ? { contexte: cx.contexte } : {}),
    },
  };
}

/** Empreinte (SHA-256 hex) d'un LOT de tuiles : version, mode, page, résumé, grille et rectangles (pas les pixels). */
export async function empreinteTuiles(e: EntreeRelectureTuiles): Promise<string> {
  const texte = JSON.stringify({
    v: VERSION_RELECTURE, mode: 'tuiles', page: e.page, plan: e.plan,
    grille: [e.grille.largeurPx, e.grille.hauteurPx, e.grille.pxParMm, e.grille.total],
    tuiles: e.tuiles.map((t) => [t.indice, t.x, t.y, t.largeur, t.hauteur]),
  });
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ── Demande au modèle ────────────────────────────────────────────────────────

export const CONSIGNE_TUILES = [
  'MODE TUILES : tu reçois plusieurs TUILES (morceaux d’une même page, qui se recouvrent), chacune précédée de son numéro et de sa position.',
  'Réponds TUILE PAR TUILE : pour chaque tuile, les verdicts des seules pièces dont le nom ou la surface sont lisibles SUR CETTE TUILE, et les contrôles de ce qu’elle montre.',
  'Une pièce invisible sur une tuile n’y est pas citée. Une étiquette coupée par le bord d’une tuile n’y est pas lue : elle est entière sur la tuile voisine.',
  'Les mêmes règles absolues s’appliquent à chaque tuile : rien d’inventé, tout recopié de l’image.',
].join('\n');

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- « controles » retiré du schéma par déstructuration (valeur ignorée)
const { controles: _c, ...PROPRIETES_PAGE } = SCHEMA_REPONSE.properties;
/** Schéma de sortie du mode tuiles : une entrée par tuile, chacune au format de la page entière. */
export const SCHEMA_REPONSE_TUILES = {
  type: 'object',
  additionalProperties: false,
  required: ['tuiles'],
  properties: {
    tuiles: {
      type: 'array',
      maxItems: MAX_TUILES_PAR_APPEL,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['tuile', 'lisible', 'pieces', 'controles'],
        properties: { tuile: { type: 'integer', description: 'Numéro de la tuile.' }, ...PROPRIETES_PAGE, controles: SCHEMA_REPONSE.properties.controles },
      },
    },
  },
} as const;

const legende = (t: Tuile, g: EntreeRelectureTuiles['grille']) =>
  `Tuile ${t.indice} : x ${t.x}–${t.x + t.largeur} px, y ${t.y}–${t.y + t.hauteur} px, sur une page de ${g.largeurPx} × ${g.hauteurPx} px${g.pxParMm ? ` (${g.pxParMm} px/mm)` : ''}.`;

/** Entrée de la page « équivalente » (pour réutiliser le texte de la demande). */
const commeUnePage = (e: EntreeRelectureTuiles): EntreeRelecture => ({ imagePngBase64: '', largeurPx: 0, hauteurPx: 0, plan: e.plan, page: e.page, ...(e.contexte ? { contexte: e.contexte } : {}) });

export function construireDemandeTuiles(e: EntreeRelectureTuiles, modele: string): Obj {
  const contenu: unknown[] = [];
  for (const t of e.tuiles) {
    contenu.push({ type: 'text', text: legende(t, e.grille) });
    contenu.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: t.imagePngBase64 } });
  }
  contenu.push({ type: 'text', text: `${texteDemande(commeUnePage(e))}\nRéponds tuile par tuile (tuiles ${e.tuiles.map((t) => t.indice).join(', ')}).` });
  return {
    model: modele,
    max_tokens: MAX_JETONS_SORTIE_TUILES,
    system: `${CONSIGNE_SYSTEME}\n${CONSIGNE_TUILES}`,
    tools: [{ name: NOM_OUTIL_REPONSE, description: 'Rend la relecture du plan, tuile par tuile.', input_schema: SCHEMA_REPONSE_TUILES }],
    tool_choice: { type: 'tool', name: NOM_OUTIL_REPONSE },
    messages: [{ role: 'user', content: contenu }],
  };
}

/** Entrée estimée AU PLUS HAUT d'un lot : textes ÷ 3, images (largeur × hauteur ÷ 750), marge fixe de 500. */
export function estimerJetonsEntreeTuiles(e: EntreeRelectureTuiles): number {
  const texte = CONSIGNE_SYSTEME.length + CONSIGNE_TUILES.length + texteDemande(commeUnePage(e)).length + 80 + JSON.stringify(SCHEMA_REPONSE_TUILES).length
    + e.tuiles.reduce((s, t) => s + legende(t, e.grille).length, 0);
  return Math.ceil(texte / 3) + e.tuiles.reduce((s, t) => s + jetonsImage(t.largeur, t.hauteur), 0) + 500;
}

export function plafondTuiles(e: EntreeRelectureTuiles, modele: string) {
  const jetonsEntreeMax = estimerJetonsEntreeTuiles(e);
  const jetons = debitRelecture(modele, jetonsEntreeMax, MAX_JETONS_SORTIE_TUILES);
  return { modele, jetonsEntreeMax, jetonsSortieMax: MAX_JETONS_SORTIE_TUILES, jetons, eurHT: eurDepuisJetons(jetons), depasse: jetons > PLAFOND_ABSOLU_JETONS };
}

// ── Réponse : validation tuile par tuile, puis fusion par le code ────────────

/**
 * Sortie de l'outil en mode tuiles : chaque tuile est validée comme une page (mêmes garde-fous), puis FUSIONNÉE.
 * `ok: false` (rien à débiter) si aucune tuile n'est exploitable.
 */
export function validerReponseTuiles(brut: unknown, e: EntreeRelectureTuiles): { ok: true; relecture: RelectureValidee } | { ok: false; erreur: string } {
  const r = obj(brut);
  if (!r || !Array.isArray(r['tuiles'])) return { ok: false, erreur: 'réponse : liste de tuiles attendue' };
  const envoyees = new Set(e.tuiles.map((t) => t.indice));
  const parties: RelectureValidee[] = [];
  const rejetees: { indice: number; raison: string }[] = [];
  const vues = new Set<number>();
  (r['tuiles'] as unknown[]).slice(0, MAX_TUILES_PAR_APPEL * 2).forEach((x, i) => {
    const q = obj(x);
    const n = q?.['tuile'];
    if (typeof n !== 'number' || !envoyees.has(n)) { rejetees.push({ indice: i, raison: 'tuile inconnue de cet appel' }); return; }
    if (vues.has(n)) { rejetees.push({ indice: i, raison: `tuile ${n} rendue deux fois` }); return; }
    const v = validerReponse(q, e.plan, e.contexte ?? null);
    if (!v.ok) { rejetees.push({ indice: i, raison: `tuile ${n} : ${v.erreur}` }); return; }
    vues.add(n);
    parties.push({ ...v.relecture, rejetees: v.relecture.rejetees.map((j) => ({ indice: j.indice, raison: `tuile ${n} : ${j.raison}` })) });
  });
  if (!parties.length) return { ok: false, erreur: 'aucune tuile exploitable' };
  const indices = e.tuiles.map((t) => t.indice);
  const f = fusionnerRelectures(parties, e.plan, e.contexte ?? null, { indices, total: e.grille.total, pxParMm: e.grille.pxParMm, lot: e.lot.numero, lots: e.lot.sur });
  return { ok: true, relecture: { ...f, rejetees: [...rejetees, ...f.rejetees] } };
}

const cleCorrection = (c: CorrectionPiece) => `${c.verdict}|${c.nomVu ? normaliser(c.nomVu) : ''}|${c.surfaceVueM2 ?? ''}`;

/**
 * FUSION par le code de plusieurs relectures d'une même page (tuiles d'un lot, ou lots d'une page). Règles :
 *  · pièce : propositions IDENTIQUES (verdict, valeur) regroupées ; propositions DIFFÉRENTES → aucune retenue, pièce
 *    « non relue », raison dans `rejetees`, identifiant dans `conflits` (une contradiction n'est jamais tranchée par le
 *    modèle) ; une proposition l'emporte sur « ok » (la tuile « ok » peut ne montrer qu'une partie de la pièce) ;
 *  · pièces manquantes : dédoublonnées par nom et surface (même étiquette vue dans le recouvrement) ;
 *  · contrôles : types de feuille réunis (plusieurs → « planche mixte »), niveaux réunis par rang, cotes présentes si
 *    une tuile en montre, absentes seulement si toutes le disent, ouvertures douteuses réunies ; alertes RECALCULÉES.
 */
export function fusionnerRelectures(parties: readonly RelectureValidee[], plan: PlanResume, contexte: ContexteRelecture | null, tuiles?: InfosTuiles): RelectureValidee {
  const rejetees = parties.flatMap((p) => p.rejetees);
  const conflits = new Set(parties.flatMap((p) => p.conflits ?? []));
  const pieces: CorrectionPiece[] = plan.pieces.map((p) => {
    const vide: CorrectionPiece = { id: p.id, pieceId: p.id, nomActuel: p.nom, verdict: 'non_relue', nomVu: null, surfaceVueM2: null, texteLu: null, justification: null };
    const obs = parties.map((x) => x.pieces.find((q) => q.pieceId === p.id)).filter((q): q is CorrectionPiece => !!q && q.verdict !== 'non_relue');
    const corr = obs.filter((q) => q.verdict !== 'ok');
    const cles = new Set(corr.map(cleCorrection));
    if (conflits.has(p.id)) return vide;
    if (cles.size > 1) {
      conflits.add(p.id);
      rejetees.push({ indice: -1, raison: `propositions contradictoires entre tuiles pour « ${p.nom ?? p.id} » : aucune retenue` });
      return vide;
    }
    if (corr.length) return corr[0];
    return obs[0] ?? vide;
  });
  const ajouts: CorrectionPiece[] = [];
  for (const a of parties.flatMap((p) => p.ajouts)) {
    if (ajouts.some((b) => normaliser(b.nomVu ?? '') === normaliser(a.nomVu ?? '') && b.surfaceVueM2 === a.surfaceVueM2)) continue;
    ajouts.push({ ...a, id: `manquante-${ajouts.length + 1}` });
  }
  const remarques = [...new Set(parties.map((p) => p.remarque).filter((x): x is string => !!x))];
  const remarque = remarques.length ? remarques.join(' ').slice(0, 600) : null;
  const avecControles = parties.map((p) => p.controles).filter((c): c is ControlesValides => !!c);
  const controles = avecControles.length ? fusionnerControles(avecControles, plan, contexte) : null;
  const infos = tuiles ?? fusionTuiles(parties);
  return {
    version: VERSION_RELECTURE, lisible: parties.some((p) => p.lisible), pieces, ajouts, rejetees, remarque,
    ...(controles ? { controles } : {}), ...(infos ? { tuiles: infos } : {}), ...(conflits.size ? { conflits: [...conflits] } : {}),
  };
}

function fusionTuiles(parties: readonly RelectureValidee[]): InfosTuiles | null {
  const t = parties.map((p) => p.tuiles).filter((x): x is InfosTuiles => !!x);
  if (!t.length) return null;
  const indices = [...new Set(t.flatMap((x) => x.indices))].sort((a, b) => a - b);
  const lots = Math.max(...t.map((x) => x.lots));
  return { indices, total: Math.max(...t.map((x) => x.total)), pxParMm: t[0].pxParMm, lot: new Set(t.map((x) => x.lot)).size, lots };
}

function fusionnerControles(cs: readonly ControlesValides[], plan: PlanResume, contexte: ContexteRelecture | null): ControlesValides {
  const types: TypeFeuille[] = [];
  let texteLu: string | null = null, justification: string | null = null;
  for (const c of cs) {
    for (const t of c.feuille.type === 'mixte' ? (c.feuille.types ?? []) : [c.feuille.type]) {
      if (t === 'indetermine' || types.includes(t)) continue;
      types.push(t);
    }
    if (c.feuille.texteLu && c.feuille.type !== 'indetermine') {
      texteLu = texteLu ? (texteLu.includes(c.feuille.texteLu) ? texteLu : `${texteLu} / ${c.feuille.texteLu}`.slice(0, 200)) : c.feuille.texteLu;
      justification ??= c.feuille.justification;
    }
  }
  const feuille: ControlesValides['feuille'] = !types.length
    ? { type: 'indetermine', texteLu: null, justification: null }
    : types.length === 1 ? { type: types[0], texteLu, justification } : { type: 'mixte', types: [...types], texteLu, justification };
  const lus: NiveauLu[] = [];
  for (const n of cs.flatMap((c) => c.niveaux.lus)) if (!lus.some((m) => m.rang === n.rang)) lus.push(n);
  const presentes = cs.find((c) => c.cotes.etat === 'presentes');
  const cotes: ControlesValides['cotes'] = presentes ? presentes.cotes : cs.every((c) => c.cotes.etat === 'absentes') ? cs[0].cotes : { etat: 'non_dit', exempleLu: null, justification: null };
  const ouvertures: OuvertureDouteuse[] = [];
  for (const o of cs.flatMap((c) => c.ouverturesDouteuses)) {
    if (!ouvertures.some((x) => x.pieceId === o.pieceId && normaliser(x.description) === normaliser(o.description))) ouvertures.push(o);
  }
  return decisionsControles({ feuille, niveaux: { lus }, cotes, ouverturesDouteuses: ouvertures.slice(0, MAX_OUVERTURES_DOUTEUSES * MAX_TUILES_PAR_PAGE) }, plan, contexte);
}

// ── Coût par page AVANT / APRÈS (estimation, barème du dépôt) ────────────────

/** Jetons visuels FACTURÉS par l'API (carrés de 28 px) après sa réduction éventuelle (palier standard : 1 568 px, 1 568 jetons). */
export function jetonsImageApi(largeur: number, hauteur: number, palier: 'standard' | 'haute' = 'standard'): { largeur: number; hauteur: number; jetons: number } {
  const [coteMax, jetonsMax] = palier === 'standard' ? [1568, 1568] : [2576, 4784];
  let l = largeur, h = hauteur;
  const j = (a: number, b: number) => Math.ceil(a / 28) * Math.ceil(b / 28);
  if (Math.max(l, h) > coteMax) { const k = coteMax / Math.max(l, h); l = Math.floor(l * k); h = Math.floor(h * k); }
  while (j(l, h) > jetonsMax) { l = Math.floor(l * 0.99); h = Math.floor(h * 0.99); }
  return { largeur: l, hauteur: h, jetons: j(l, h) };
}

export const FORMATS_ISO: Readonly<Record<string, readonly [number, number]>> = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
