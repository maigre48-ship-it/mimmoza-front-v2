// supabase/functions/_shared/plans/relecture.ts
// =============================================================================
// RELECTURE-PLANS-1 (décision d'Albé du 03/12/2026) — RELECTURE VISUELLE d'un plan importé par Sonnet. Module PUR :
// aucune dépendance réseau ni Deno ; lu par l'Edge Function relire-plan-v1 ET par le site (types, résumé du plan).
// -----------------------------------------------------------------------------
// Entrée : l'IMAGE de la page (PNG rendu dans le navigateur par pdf.js, côté long ≤ 1568 px) et le RÉSUMÉ de la lecture
// automatique (pièces : id, nom lu, surface écrite, aire mesurée, statut ; murs et ouvertures en nombre), l'échelle,
// le niveau.
// Sortie de Sonnet : un appel FORCÉ à l'outil `rendre_relecture` (JSON du schéma SCHEMA_REPONSE), puis validation
// STRICTE ici : un verdict par pièce `ok | nom_a_corriger | surface_a_corriger | piece_manquante | piece_en_trop |
// contour_douteux`, la valeur VUE, le texte LU tel qu'il est écrit sur l'image et une justification courte.
// Garde-fous contre l'invention :
//   · un nom ou une surface proposés doivent figurer dans le texte lu recopié de l'image (sinon : rejeté) ;
//   · une pièce inconnue, un doublon, une valeur hors bornes ou une proposition sans justification : rejetés ;
//   · une pièce que Sonnet ne cite pas reste « non relue » (jamais « ok » par défaut).
// Rien n'est appliqué ici : ce sont des PROPOSITIONS que l'utilisateur valide une à une sur le site.
// Coût : même règle que le chat (tarif du modèle réel × USD_VERS_EUR × MARGE_CHAT ÷ JETON_VALEUR_EUR, plancher 1 jeton),
// plafond calculé AVANT l'appel (entrée estimée au plus haut + sortie maximale).
// LECTURE-PLANS-16 (relecture v2, écart n° 5 de l'AUDIT-LECTURE-2) — QUESTIONS ÉLARGIES, même en mode page entière :
// type de feuille, niveaux écrits sur la page, présence de cotes, ouvertures douteuses (bloc `controles` de la sortie).
// Le modèle SIGNALE ; le code valide (indice recopié de l'image exigé, sinon rejet) et DÉCIDE des alertes
// (`decisionsControles`). Une réponse sans bloc `controles` (relecture antérieure) reste valide, sans contrôles.
// Le contexte facultatif (`contexte` : libellés des niveaux de la carte, format) n'entre PAS dans l'empreinte : une page
// déjà relue n'est jamais refacturée. Relecture par TUILES : relectureTuiles.ts (option désactivée par défaut).
// =============================================================================
import { JETON_VALEUR_EUR, MARGE_CHAT, USD_VERS_EUR, eurDepuisJetons } from '../billing/catalogue.ts';
import { tauxDebit } from '../registre/tarifs.ts';

export const VERSION_RELECTURE = 'relecture-plans-1';
/** Côté long maximal de l'image envoyée (px). */
export const COTE_LONG_MAX_PX = 1568;
/** Côté court minimal utile (px) : en dessous, le plan est illisible. */
export const COTE_COURT_MIN_PX = 200;
/** Taille maximale de l'image en base64 (limite d'une image de l'API : 5 Mo). */
export const MAX_BASE64 = 5 * 1024 * 1024;
/** Sortie maximale demandée au modèle (jetons du fournisseur). */
export const MAX_JETONS_SORTIE = 4096;
export const MAX_PIECES = 80;
/** Plafond absolu d'une relecture en jetons Mimmoza : au-delà, l'appel n'est pas fait. */
export const PLAFOND_ABSOLU_JETONS = 20;
export const NOM_OUTIL_REPONSE = 'rendre_relecture';
/**
 * LECTURE-PLANS-16 (décision d'Albé du 09/12 : « on fait ce qui coûte le moins ») : les contrôles tiennent dans le MÊME
 * appel ; les listes sont plafonnées pour borner la sortie (les ouvertures douteuses étaient la question la plus
 * coûteuse : jusqu'à 30 × ~60 jetons de sortie ; ramenées à 5).
 */
export const MAX_NIVEAUX_LUS = 6;
export const MAX_OUVERTURES_DOUTEUSES = 5;

export const VERDICTS = ['ok', 'nom_a_corriger', 'surface_a_corriger', 'piece_manquante', 'piece_en_trop', 'contour_douteux'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** Pièce du résumé envoyé à Sonnet. */
export interface PieceResumee {
  readonly id: string;
  readonly nom: string | null;
  /** Surface écrite sur le plan (m²), si la lecture l'a trouvée. */
  readonly surfaceEcrite: number | null;
  /** Aire mesurée sur le contour reconnu (m²), si le contour est isolé. */
  readonly aireMesuree: number | null;
  /** Nature de la valeur retenue (mesure, lu, deduit, hypothese) ou autre statut court. */
  readonly statut: string;
  readonly contourIsole: boolean;
}
export interface PlanResume {
  readonly niveau: { readonly id: string; readonly libelle: string };
  readonly echelle: { readonly metresParUnite: number | null; readonly nature: string | null } | null;
  readonly pieces: readonly PieceResumee[];
  readonly murs: number;
  readonly ouvertures: number;
}
/** LECTURE-PLANS-16 : contexte facultatif de la relecture (hors empreinte). */
export interface ContexteRelecture {
  /** Libellés de TOUS les niveaux de la carte (la page peut en porter plusieurs). */
  readonly niveauxCarte: readonly string[];
  /** Format de la source rendue en image. */
  readonly format: 'pdf' | 'image' | 'dxf' | null;
}
export interface EntreeRelecture {
  readonly imagePngBase64: string;
  readonly largeurPx: number;
  readonly hauteurPx: number;
  readonly plan: PlanResume;
  /** Page du PDF relue (1 = première), pour mémoire. */
  readonly page: number | null;
  /** LECTURE-PLANS-16 : contexte facultatif (absent pour un appel antérieur). */
  readonly contexte?: ContexteRelecture;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
const controle = (s: string): boolean => { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 32 && c !== 9 && c !== 10 && c !== 13) return true; } return false; };
const txt = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.length <= max && !controle(v) ? v.trim() : null);
const nombre = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const ent = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
const r2 = (v: number) => Math.round(v * 100) / 100;

// ── Image ────────────────────────────────────────────────────────────────────

const RE_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Largeur et hauteur d'un PNG en base64 (signature + en-tête IHDR) ; null si ce n'est pas un PNG. Ne décode que 33 octets. */
export function dimensionsPng(base64: string): { largeur: number; hauteur: number } | null {
  if (typeof base64 !== 'string' || base64.length < 44 || base64.length % 4 !== 0 || !RE_BASE64.test(base64)) return null;
  let b: string;
  try { b = atob(base64.slice(0, 44)); } catch { return null; }
  const o = (i: number) => b.charCodeAt(i);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (sig.some((x, i) => o(i) !== x)) return null;
  if (b.slice(12, 16) !== 'IHDR') return null;
  const u32 = (i: number) => ((o(i) << 24) >>> 0) + (o(i + 1) << 16) + (o(i + 2) << 8) + o(i + 3);
  const largeur = u32(16), hauteur = u32(20);
  return largeur > 0 && hauteur > 0 ? { largeur, hauteur } : null;
}

/** Jetons d'entrée d'une image (règle publique d'Anthropic : largeur × hauteur ÷ 750), sans plafond : estimation haute. */
export const jetonsImage = (largeur: number, hauteur: number): number => Math.ceil((largeur * hauteur) / 750);

// ── Entrée ───────────────────────────────────────────────────────────────────

function lirePlanResume(v: unknown): { ok: true; plan: PlanResume } | { ok: false; message: string } {
  const p = obj(v);
  if (!p) return { ok: false, message: 'plan : objet attendu' };
  const n = obj(p['niveau']);
  const nid = txt(n?.['id'], 80), nlib = txt(n?.['libelle'], 120);
  if (!nid || !nlib) return { ok: false, message: 'plan.niveau : id et libelle attendus' };
  const murs = ent(p['murs'], 100_000), ouvertures = ent(p['ouvertures'], 100_000);
  if (murs === null || ouvertures === null) return { ok: false, message: 'plan.murs et plan.ouvertures : entiers attendus' };
  let echelle: PlanResume['echelle'] = null;
  if (p['echelle'] !== undefined && p['echelle'] !== null) {
    const e = obj(p['echelle']);
    if (!e) return { ok: false, message: 'plan.echelle : objet attendu' };
    const m = e['metresParUnite'];
    if (m !== null && nombre(m, 1e-9, 1e6) === null) return { ok: false, message: 'plan.echelle.metresParUnite : nombre positif ou null' };
    echelle = { metresParUnite: m === null ? null : m as number, nature: txt(e['nature'], 40) };
  }
  if (!Array.isArray(p['pieces']) || p['pieces'].length > MAX_PIECES) return { ok: false, message: `plan.pieces : liste de ${MAX_PIECES} pièces au plus` };
  const pieces: PieceResumee[] = [];
  const ids = new Set<string>();
  for (const x of p['pieces']) {
    const q = obj(x);
    const id = txt(q?.['id'], 80);
    if (!q || !id || ids.has(id)) return { ok: false, message: 'plan.pieces : chaque pièce a un id unique' };
    ids.add(id);
    const nom = q['nom'] === null || q['nom'] === undefined ? null : txt(q['nom'], 120);
    if (q['nom'] !== null && q['nom'] !== undefined && nom === null) return { ok: false, message: `pièce ${id} : nom illisible` };
    const se = q['surfaceEcrite'] ?? null, am = q['aireMesuree'] ?? null;
    if ((se !== null && nombre(se, 0, 100_000) === null) || (am !== null && nombre(am, 0, 100_000) === null)) return { ok: false, message: `pièce ${id} : surface hors bornes` };
    pieces.push({ id, nom, surfaceEcrite: se as number | null, aireMesuree: am as number | null, statut: txt(q['statut'], 40) ?? 'inconnu', contourIsole: q['contourIsole'] === true });
  }
  return { ok: true, plan: { niveau: { id: nid, libelle: nlib }, echelle, pieces, murs, ouvertures } };
}

/** LECTURE-PLANS-16 : contexte facultatif relu sans confiance ; null si absent, message si invalide. */
export function lireContexte(v: unknown): { ok: true; contexte: ContexteRelecture | null } | { ok: false; message: string } {
  if (v === undefined || v === null) return { ok: true, contexte: null };
  const c = obj(v);
  if (!c) return { ok: false, message: 'contexte : objet attendu' };
  const nv = c['niveaux_carte'] ?? [];
  if (!Array.isArray(nv) || nv.length > 30) return { ok: false, message: 'contexte.niveaux_carte : liste de 30 libellés au plus' };
  const niveauxCarte: string[] = [];
  for (const x of nv) { const t = txt(x, 120); if (!t) return { ok: false, message: 'contexte.niveaux_carte : libellés attendus' }; niveauxCarte.push(t); }
  const f = c['format'];
  if (f !== undefined && f !== null && f !== 'pdf' && f !== 'image' && f !== 'dxf') return { ok: false, message: 'contexte.format : pdf, image ou dxf' };
  return { ok: true, contexte: { niveauxCarte, format: (f ?? null) as ContexteRelecture['format'] } };
}

/** Validation STRICTE du corps reçu par relire-plan-v1 : { image_png_base64, plan, page?, contexte? }. */
export function validerEntreeRelecture(corps: unknown): { ok: true; entree: EntreeRelecture } | { ok: false; message: string } {
  const c = obj(corps);
  if (!c) return { ok: false, message: 'corps JSON attendu' };
  const img = c['image_png_base64'];
  if (typeof img !== 'string' || !img) return { ok: false, message: 'image_png_base64 : image PNG en base64 attendue' };
  if (img.length > MAX_BASE64) return { ok: false, message: 'image trop lourde (5 Mo au plus en base64)' };
  if (!RE_BASE64.test(img)) return { ok: false, message: 'image_png_base64 : base64 invalide' };
  const d = dimensionsPng(img);
  if (!d) return { ok: false, message: 'image_png_base64 : ce n’est pas une image PNG' };
  if (Math.max(d.largeur, d.hauteur) > COTE_LONG_MAX_PX) return { ok: false, message: `image : côté long de ${COTE_LONG_MAX_PX} px au plus` };
  if (Math.min(d.largeur, d.hauteur) < COTE_COURT_MIN_PX) return { ok: false, message: `image : côté court de ${COTE_COURT_MIN_PX} px au moins` };
  const pr = lirePlanResume(c['plan']);
  if (!pr.ok) return pr;
  let page: number | null = null;
  if (c['page'] !== undefined && c['page'] !== null) {
    if (typeof c['page'] !== 'number' || !Number.isInteger(c['page']) || c['page'] < 1 || c['page'] > 500) return { ok: false, message: 'page : entier de 1 à 500' };
    page = c['page'];
  }
  const cx = lireContexte(c['contexte']);
  if (!cx.ok) return cx;
  return { ok: true, entree: { imagePngBase64: img, largeurPx: d.largeur, hauteurPx: d.hauteur, plan: pr.plan, page, ...(cx.contexte ? { contexte: cx.contexte } : {}) } };
}

/**
 * Résumé d'un niveau d'un `PlanReconnu` du Studio (src/core/importPlans/types.ts : pièces avec id, nom, surface
 * calculée, surface écrite, surface retenue, contour). Lecture structurelle sans confiance ; null si inutilisable.
 */
export function resumerNiveauPlanReconnu(plan: unknown, niveauId?: string): PlanResume | null {
  const p = obj(plan);
  const niveaux = Array.isArray(p?.['niveaux']) ? p!['niveaux'] as unknown[] : [];
  const n = obj(niveauId ? niveaux.find((x) => obj(x)?.['id'] === niveauId) : niveaux[0]);
  if (!n) return null;
  const val = (v: unknown): { valeur: unknown; nature: unknown } | null => { const o = obj(v); return o ? { valeur: o['valeur'], nature: o['nature'] } : null; };
  const pieces: PieceResumee[] = [];
  for (const x of (Array.isArray(n['pieces']) ? n['pieces'] : []).slice(0, MAX_PIECES)) {
    const q = obj(x);
    const id = txt(q?.['id'], 80);
    if (!q || !id) continue;
    const ecrite = val(q['surfaceEcrite']), mesuree = val(q['surface']), retenue = val(q['surfaceRetenue']);
    const contour = Array.isArray(q['contour']) && q['contour'].length >= 3;
    pieces.push({
      id, nom: txt(val(q['nom'])?.valeur, 120),
      surfaceEcrite: nombre(ecrite?.valeur, 0, 100_000),
      aireMesuree: contour ? nombre(mesuree?.valeur, 0, 100_000) : null,
      statut: txt(retenue?.nature, 40) ?? 'inconnu', contourIsole: contour,
    });
  }
  const ech = obj(obj(p?.['echelle'])?.['metresParUnite']);
  return {
    niveau: { id: txt(n['id'], 80) ?? 'niveau', libelle: txt(n['libelle'], 120) ?? 'Niveau' },
    echelle: ech ? { metresParUnite: nombre(ech['valeur'], 1e-9, 1e6), nature: txt(ech['nature'], 40) } : null,
    pieces,
    murs: Array.isArray(n['murs']) ? n['murs'].length : 0,
    ouvertures: Array.isArray(n['ouvertures']) ? n['ouvertures'].length : 0,
  };
}

// ── Demande à Sonnet ─────────────────────────────────────────────────────────

export const CONSIGNE_SYSTEME = [
  'Tu relis un plan d’architecte (une page) pour contrôler une lecture automatique.',
  'Tu reçois l’IMAGE de la page et le RÉSUMÉ de ce que la lecture automatique y a trouvé (pièces, surfaces, nombre de murs et d’ouvertures).',
  'Règles absolues :',
  '1. Ne jamais inventer. Ne citer QUE ce qui est VISIBLE sur l’image : texte écrit, cloisons, portes, cotes.',
  '2. Pour chaque proposition de nom ou de surface, recopier dans « texte_lu » le texte EXACT tel qu’il est écrit sur l’image (par exemple « Séjour 24,10 m² »). Si le texte n’est pas lisible, ne rien proposer : verdict « ok » ou pièce non citée.',
  '3. Ne jamais déduire une surface d’un calcul ou d’une estimation : seule une surface ÉCRITE sur l’image peut être proposée.',
  '4. Un verdict par pièce du résumé, avec son identifiant exact. « ok » si ce que tu vois concorde, ou si tu ne peux rien affirmer.',
  '5. « piece_manquante » seulement pour une pièce dont le nom est écrit sur l’image et absente du résumé (piece_id null).',
  '6. « piece_en_trop » seulement si rien sur l’image ne correspond à cette pièce ; « contour_douteux » si les cloisons visibles ne correspondent pas à la surface mesurée.',
  '7. Justification : une phrase courte, factuelle, en français, qui dit OÙ l’élément est visible sur l’image.',
  '8. Si l’image est illisible (floue, coupée, pas un plan), répondre « lisible »: false et aucune pièce.',
  '9. « controles » : type de feuille prouvé par le titre recopié (sinon « indetermine ») ; niveaux ÉCRITS sur la page (« RDC », « R+1 »…), texte recopié ; cotes : true seulement avec une cote recopiée dans « exemple_lu », null si incertain ; au plus 5 ouvertures douteuses (porte ou fenêtre ambiguë), les plus nettes.',
  `Réponds uniquement en appelant l’outil ${NOM_OUTIL_REPONSE}.`,
].join('\n');

/** Schéma JSON de la réponse (entrée de l'outil forcé). */
export const SCHEMA_REPONSE = {
  type: 'object',
  additionalProperties: false,
  required: ['lisible', 'pieces', 'controles'],
  properties: {
    lisible: { type: 'boolean', description: 'false si l’image n’est pas un plan lisible.' },
    pieces: {
      type: 'array',
      maxItems: MAX_PIECES + 20,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['piece_id', 'verdict', 'valeur_vue', 'texte_lu', 'justification'],
        properties: {
          piece_id: { type: ['string', 'null'], description: 'Identifiant exact d’une pièce du résumé ; null pour une pièce manquante.' },
          verdict: { type: 'string', enum: [...VERDICTS] },
          valeur_vue: { type: ['string', 'null'], description: 'Nom vu (nom_a_corriger, piece_manquante) ou surface écrite vue, en m² (surface_a_corriger).' },
          surface_vue: { type: ['string', 'null'], description: 'Surface écrite vue pour une pièce manquante, sinon null.' },
          texte_lu: { type: ['string', 'null'], description: 'Texte recopié EXACTEMENT depuis l’image, qui contient la valeur vue.' },
          justification: { type: 'string', description: 'Phrase courte : où l’élément est visible sur l’image.' },
        },
      },
    },
    remarque: { type: ['string', 'null'], description: 'Remarque générale courte, ou null.' },
    controles: {
      type: 'object',
      additionalProperties: false,
      required: ['type_feuille', 'niveaux', 'cotes', 'ouvertures_douteuses'],
      properties: {
        type_feuille: {
          type: 'object', additionalProperties: false, required: ['type', 'texte_lu', 'justification'],
          properties: { type: { type: 'string', enum: ['plan_de_niveau', 'plan_de_masse', 'situation', 'facade', 'coupe', 'detail', 'notice', 'autre', 'indetermine'] }, texte_lu: { type: ['string', 'null'] }, justification: { type: ['string', 'null'] } },
        },
        niveaux: {
          type: 'array', maxItems: MAX_NIVEAUX_LUS,
          items: { type: 'object', additionalProperties: false, required: ['nom', 'texte_lu'], properties: { nom: { type: 'string' }, texte_lu: { type: 'string' } } },
        },
        cotes: {
          type: 'object', additionalProperties: false, required: ['presentes', 'exemple_lu', 'justification'],
          properties: { presentes: { type: ['boolean', 'null'] }, exemple_lu: { type: ['string', 'null'] }, justification: { type: ['string', 'null'] } },
        },
        ouvertures_douteuses: {
          type: 'array', maxItems: MAX_OUVERTURES_DOUTEUSES,
          items: { type: 'object', additionalProperties: false, required: ['piece_id', 'description', 'justification'], properties: { piece_id: { type: ['string', 'null'] }, description: { type: 'string' }, justification: { type: 'string' } } },
        },
      },
    },
  },
} as const;

/** Texte utilisateur : résumé de la lecture automatique (JSON compact). */
export function texteDemande(e: EntreeRelecture): string {
  const resume = {
    niveau: e.plan.niveau.libelle,
    page: e.page,
    echelle_m_par_unite: e.plan.echelle?.metresParUnite ?? null,
    murs: e.plan.murs,
    ouvertures: e.plan.ouvertures,
    pieces: e.plan.pieces.map((p) => ({ id: p.id, nom: p.nom, surface_ecrite_m2: p.surfaceEcrite, aire_mesuree_m2: p.aireMesuree, statut: p.statut, contour_isole: p.contourIsole })),
  };
  const contexte = e.contexte ? `\nNiveaux retenus par la lecture pour tout le document : ${JSON.stringify(e.contexte.niveauxCarte)}${e.contexte.format ? ` (source ${e.contexte.format})` : ''}.` : '';
  return `Résumé de la lecture automatique de cette page :\n${JSON.stringify(resume)}${contexte}\n\nRelis l’image et rends un verdict pour chaque pièce, selon les règles, puis le bloc « controles ».`;
}

/** Corps de la requête à l'API Messages d'Anthropic (sortie forcée par l'outil, aucun autre outil). */
export function construireDemande(e: EntreeRelecture, modele: string): Obj {
  return {
    model: modele,
    max_tokens: MAX_JETONS_SORTIE,
    system: CONSIGNE_SYSTEME,
    tools: [{ name: NOM_OUTIL_REPONSE, description: 'Rend la relecture du plan, pièce par pièce.', input_schema: SCHEMA_REPONSE }],
    tool_choice: { type: 'tool', name: NOM_OUTIL_REPONSE },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: e.imagePngBase64 } },
        { type: 'text', text: texteDemande(e) },
      ],
    }],
  };
}

// ── Coût ─────────────────────────────────────────────────────────────────────

/** Débit en jetons Mimmoza, MÊME règle que le chat (copilot-chat debitJetons, sans recherche web). */
export function debitRelecture(modele: string, jetonsEntree: number, jetonsSortie: number): number {
  const r = tauxDebit(modele);
  const eur = ((Math.max(0, jetonsEntree) * r.in + Math.max(0, jetonsSortie) * r.out) / 1_000_000) * USD_VERS_EUR;
  return Math.max(1, Math.ceil((eur * MARGE_CHAT) / JETON_VALEUR_EUR));
}

/** Entrée estimée AU PLUS HAUT : texte (1 jeton pour 3 caractères), schéma de l'outil, image, marge fixe de 500. */
export function estimerJetonsEntree(e: EntreeRelecture): number {
  const texte = CONSIGNE_SYSTEME.length + texteDemande(e).length + JSON.stringify(SCHEMA_REPONSE).length;
  return Math.ceil(texte / 3) + jetonsImage(e.largeurPx, e.hauteurPx) + 500;
}

export interface Plafond { readonly modele: string; readonly jetonsEntreeMax: number; readonly jetonsSortieMax: number; readonly jetons: number; readonly eurHT: number; readonly depasse: boolean }

/** Plafond d'une relecture, calculé AVANT l'appel : c'est le montant réservé sur le solde. */
export function plafondRelecture(e: EntreeRelecture, modele: string): Plafond {
  const jetonsEntreeMax = estimerJetonsEntree(e);
  const jetons = debitRelecture(modele, jetonsEntreeMax, MAX_JETONS_SORTIE);
  return { modele, jetonsEntreeMax, jetonsSortieMax: MAX_JETONS_SORTIE, jetons, eurHT: eurDepuisJetons(jetons), depasse: jetons > PLAFOND_ABSOLU_JETONS };
}

/** Le solde couvre-t-il le plafond ? (le solde ne doit jamais devenir négatif). */
export function decisionSolde(solde: number | null, plafond: number): { ok: true } | { ok: false; manque: number; message: string } {
  const s = typeof solde === 'number' && Number.isFinite(solde) ? solde : 0;
  if (s >= plafond) return { ok: true };
  return { ok: false, manque: plafond - s, message: messageSoldeInsuffisant(plafond, s) };
}
export const messageSoldeInsuffisant = (plafond: number, solde: number | null): string =>
  `Solde insuffisant : la relecture de ce plan demande jusqu’à ${plafond} jeton${plafond > 1 ? 's' : ''}` +
  (solde !== null ? ` et votre solde est de ${solde} jeton${solde > 1 ? 's' : ''}.` : '.') + ' Rechargez vos jetons pour lancer la relecture.';

// ── Réponse ──────────────────────────────────────────────────────────────────

/** Entrée de l'outil forcé dans la réponse de l'API Messages ; null si absente. */
export function extraireSortieOutil(reponse: unknown): unknown {
  const r = obj(reponse);
  const contenu = Array.isArray(r?.['content']) ? r!['content'] as unknown[] : [];
  for (const b of contenu) {
    const o = obj(b);
    if (o?.['type'] === 'tool_use' && o['name'] === NOM_OUTIL_REPONSE) return o['input'] ?? null;
  }
  return null;
}

/** Jetons réellement consommés (champ usage), cache compris ; null si absents. */
export function usageReel(reponse: unknown): { entree: number; sortie: number } | null {
  const u = obj(obj(reponse)?.['usage']);
  if (!u) return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  if (typeof u['input_tokens'] !== 'number' || typeof u['output_tokens'] !== 'number') return null;
  return { entree: n(u['input_tokens']) + n(u['cache_read_input_tokens']) + n(u['cache_creation_input_tokens']), sortie: n(u['output_tokens']) };
}

export type VerdictAffiche = Verdict | 'non_relue';
export interface CorrectionPiece {
  /** Identifiant de la ligne (id de la pièce, ou « manquante-N »). */
  readonly id: string;
  readonly pieceId: string | null;
  readonly nomActuel: string | null;
  readonly verdict: VerdictAffiche;
  /** Nom vu (nom_a_corriger, piece_manquante). */
  readonly nomVu: string | null;
  /** Surface écrite vue (m²). */
  readonly surfaceVueM2: number | null;
  readonly texteLu: string | null;
  readonly justification: string | null;
}
export interface RelectureValidee {
  readonly version: typeof VERSION_RELECTURE;
  readonly lisible: boolean;
  /** Une ligne par pièce du résumé, dans l'ordre (« non_relue » si Sonnet ne l'a pas citée). */
  readonly pieces: readonly CorrectionPiece[];
  /** Pièces manquantes proposées. */
  readonly ajouts: readonly CorrectionPiece[];
  /** Propositions écartées par la validation (avec la raison) : jamais montrées comme des corrections. */
  readonly rejetees: readonly { readonly indice: number; readonly raison: string }[];
  readonly remarque: string | null;
  /** LECTURE-PLANS-16 : contrôles de la page validés par le code (absents pour une relecture antérieure). */
  readonly controles?: ControlesValides;
  /** LECTURE-PLANS-16 : relecture par tuiles (absent : page entière). */
  readonly tuiles?: InfosTuiles;
  /** LECTURE-PLANS-16 : pièces dont les tuiles se contredisent (aucune proposition retenue pour elles). */
  readonly conflits?: readonly string[];
}

// ── LECTURE-PLANS-16 : contrôles de la page ─────────────────────────────────

export const TYPES_FEUILLE = ['plan_de_niveau', 'plan_de_masse', 'situation', 'facade', 'coupe', 'detail', 'notice', 'autre', 'indetermine'] as const;
export type TypeFeuille = (typeof TYPES_FEUILLE)[number];
export const LIBELLE_FEUILLE: Readonly<Record<TypeFeuille | 'mixte', string>> = {
  plan_de_niveau: 'plan de niveau', plan_de_masse: 'plan de masse', situation: 'plan de situation', facade: 'façade', coupe: 'coupe',
  detail: 'détail', notice: 'notice ou tableau', autre: 'autre feuille', indetermine: 'type non établi', mixte: 'planche mixte',
};
/** Indice EXIGÉ dans le texte recopié (forme normalisée) pour accepter un type de feuille. */
const INDICES_FEUILLE: Readonly<Record<Exclude<TypeFeuille, 'autre' | 'indetermine'>, RegExp>> = {
  plan_de_niveau: /\b(plan|niveau|rdc|rez|etage|sous sol|combles|attique|entresol|r [0-9])\b/,
  plan_de_masse: /\bmasse\b/,
  situation: /\b(situation|localisation)\b/,
  facade: /\b(facade|facades|elevation|elevations)\b/,
  coupe: /\b(coupe|coupes|section)\b/,
  detail: /\b(detail|details)\b/,
  notice: /\b(notice|descriptif|nomenclature|tableau)\b/,
};
/** Types que contredit un indice d'un autre type (« PLAN DE MASSE » n'est pas un plan de niveau). */
const CONTRAIRES: Readonly<Partial<Record<TypeFeuille, readonly TypeFeuille[]>>> = { plan_de_niveau: ['plan_de_masse', 'situation', 'facade', 'coupe'] };
const MOTS_NIVEAU_NOMMES = ['combles', 'attique', 'mezzanine', 'entresol', 'toiture', 'terrasse'];

/** Rang d'un niveau écrit (« RDC » → 0, « R+1 » → 1, « 2e étage » → 2, « Sous-sol » → -1, « Combles »…) ; null si ce n'est pas un niveau. */
export function rangNiveau(texte: string): number | string | null {
  const s = texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /\br\s*\+\s*(\d{1,2})\b/.exec(s))) return Number(m[1]);
  if ((m = /\br\s*-\s*(\d)\b/.exec(s))) return -Number(m[1]);
  if ((m = /\bsous[- ]?sol\b(?:\s*(\d))?/.exec(s))) return -(m[1] ? Number(m[1]) : 1);
  if (/\b(rdc|rez[- ]de[- ](chaussee|jardin)|rez)\b/.test(s)) return 0;
  if ((m = /\b(\d{1,2})\s*(?:er|ere|e|eme|em)?\s*etage\b/.exec(s))) return Number(m[1]);
  if ((m = /\betage\s*(\d{1,2})\b/.exec(s))) return Number(m[1]);
  if ((m = /\bniveau\s*(-?\d{1,2})\b/.exec(s))) return Number(m[1]);
  if ((m = /^\s*r\s*(\d)\s*$/.exec(s))) return Number(m[1]);
  const mots = s.replace(/[^a-z0-9]+/g, ' ').split(' ');
  for (const k of MOTS_NIVEAU_NOMMES) if (mots.includes(k)) return k;
  return null;
}

export interface NiveauLu { readonly nom: string; readonly texteLu: string; readonly rang: number | string }
export interface OuvertureDouteuse { readonly pieceId: string | null; readonly description: string; readonly texteLu: string | null; readonly justification: string }
export interface ControlesValides {
  readonly feuille: { readonly type: TypeFeuille | 'mixte'; readonly types?: readonly TypeFeuille[]; readonly texteLu: string | null; readonly justification: string | null };
  readonly niveaux: { readonly lus: readonly NiveauLu[]; readonly concordance: 'concorde' | 'different' | 'non_lu' | 'indetermine' };
  readonly cotes: { readonly etat: 'presentes' | 'absentes' | 'non_dit'; readonly exempleLu: string | null; readonly justification: string | null };
  readonly ouverturesDouteuses: readonly OuvertureDouteuse[];
  /** Alertes DÉCIDÉES par le code (jamais rédigées par le modèle). */
  readonly alertes: readonly string[];
}
/** Relecture par tuiles : quelles tuiles de la grille ont été relues dans cet appel (lot) ou dans la fusion. */
export interface InfosTuiles {
  readonly indices: readonly number[];
  readonly total: number;
  readonly pxParMm: number | null;
  readonly lot: number;
  readonly lots: number;
}

const FEUILLES_SANS_PIECES: readonly string[] = ['plan_de_masse', 'situation', 'facade', 'coupe', 'detail', 'notice'];

/**
 * Décisions du CODE sur les contrôles validés : concordance du niveau et alertes. Recalculées après toute fusion
 * (tuiles, lots) : le modèle ne rédige jamais une alerte.
 */
export function decisionsControles(c: Omit<ControlesValides, 'alertes' | 'niveaux'> & { niveaux: { lus: readonly NiveauLu[] } }, plan: PlanResume, contexte?: ContexteRelecture | null): ControlesValides {
  const alertes: string[] = [];
  const types = c.feuille.type === 'mixte' ? (c.feuille.types ?? []) : [c.feuille.type];
  const horsPlan = types.filter((t) => FEUILLES_SANS_PIECES.includes(t));
  if (horsPlan.length && plan.pieces.length > 0) {
    alertes.push(`La relecture voit une feuille de type ${horsPlan.map((t) => `« ${LIBELLE_FEUILLE[t]} »`).join(', ')}${c.feuille.texteLu ? ` (écrit : « ${c.feuille.texteLu} »)` : ''} : les pièces lues sur cette page sont à vérifier.`);
  }
  const rangPlan = rangNiveau(plan.niveau.libelle);
  const lus = c.niveaux.lus;
  const concordance: ControlesValides['niveaux']['concordance'] = !lus.length ? 'non_lu' : rangPlan === null ? 'indetermine' : lus.some((n) => n.rang === rangPlan) ? 'concorde' : 'different';
  if (concordance === 'different') alertes.push(`Niveau écrit sur la page : ${lus.map((n) => `« ${n.nom} »`).join(', ')} ; la lecture a classé ce plan en « ${plan.niveau.libelle} ».`);
  const nbCarte = contexte?.niveauxCarte.length ?? null;
  if (nbCarte !== null && nbCarte > 0 && lus.length > nbCarte) alertes.push(`La page porte ${lus.length} niveaux écrits (${lus.map((n) => n.nom).join(', ')}) ; la lecture en a retenu ${nbCarte}.`);
  if (c.cotes.etat === 'presentes' && (plan.echelle?.metresParUnite ?? null) === null) alertes.push(`Des cotes sont écrites sur le plan (« ${c.cotes.exempleLu} ») mais la lecture n’a pas établi l’échelle.`);
  if (c.ouverturesDouteuses.length > 0 && plan.ouvertures === 0) alertes.push(`${c.ouverturesDouteuses.length} ouverture(s) signalée(s) par la relecture alors que la lecture n’en a reconnu aucune.`);
  return { feuille: c.feuille, niveaux: { lus, concordance }, cotes: c.cotes, ouverturesDouteuses: c.ouverturesDouteuses, alertes };
}

/**
 * Validation STRICTE du bloc `controles` de la sortie. Toute valeur sans indice recopié de l'image est rejetée
 * (raison dans `rejetees`, indice -1) et remplacée par « non établi ».
 */
export function validerControles(brut: unknown, plan: PlanResume, lisible: boolean, rejeter: (indice: number, raison: string) => void, contexte?: ContexteRelecture | null): ControlesValides {
  const r = obj(brut);
  const R = (raison: string) => rejeter(-1, `contrôles : ${raison}`);
  if (!r) R('bloc illisible');
  const ok = !!r && lisible;
  if (r && !lisible) R('image déclarée illisible');
  // Type de feuille.
  let feuille: ControlesValides['feuille'] = { type: 'indetermine', texteLu: null, justification: null };
  const tf = ok ? obj(r!['type_feuille']) : null;
  if (tf && tf['type'] !== 'indetermine') {
    const type = tf['type'] as TypeFeuille;
    const texteLu = txt(tf['texte_lu'], 200), justification = txt(tf['justification'], 400);
    if (!TYPES_FEUILLE.includes(type)) R('type de feuille inconnu');
    else if (!texteLu) R('type de feuille sans texte lu');
    else {
      const n = normaliser(texteLu);
      const indice = type === 'autre' ? n.length >= 3 : INDICES_FEUILLE[type as keyof typeof INDICES_FEUILLE].test(n);
      const contredit = (CONTRAIRES[type] ?? []).some((t) => INDICES_FEUILLE[t as keyof typeof INDICES_FEUILLE].test(n));
      if (!indice) R('type de feuille absent du texte lu');
      else if (contredit) R('type de feuille contredit par le texte lu');
      else if (type === 'autre' && (!justification || justification.length < 12)) R('feuille « autre » sans justification');
      else feuille = { type, texteLu, justification };
    }
  }
  // Niveaux écrits.
  const lus: NiveauLu[] = [];
  const brutsNiveaux = ok && Array.isArray(r!['niveaux']) ? (r!['niveaux'] as unknown[]).slice(0, MAX_NIVEAUX_LUS) : [];
  for (const x of brutsNiveaux) {
    const q = obj(x);
    const nom = txt(q?.['nom'], 60), texteLu = txt(q?.['texte_lu'], 200);
    if (!nom || !texteLu) { R('niveau sans nom ou texte lu'); continue; }
    if (!nomDansTexte(nom, texteLu)) { R('niveau absent du texte lu'); continue; }
    const rang = rangNiveau(nom);
    if (rang === null) { R(`« ${nom} » n’est pas un nom de niveau reconnaissable`); continue; }
    if (lus.some((n) => n.rang === rang)) continue;
    lus.push({ nom, texteLu, rang });
  }
  // Cotes.
  let cotes: ControlesValides['cotes'] = { etat: 'non_dit', exempleLu: null, justification: null };
  const ct = ok ? obj(r!['cotes']) : null;
  if (ct && ct['presentes'] === true) {
    const ex = txt(ct['exemple_lu'], 120);
    if (!ex || nombresDuTexte(ex).length === 0) R('cotes présentes sans cote recopiée');
    else cotes = { etat: 'presentes', exempleLu: ex, justification: txt(ct['justification'], 400) };
  } else if (ct && ct['presentes'] === false) {
    const j = txt(ct['justification'], 400);
    if (!j || j.length < 12) R('absence de cotes sans justification');
    else cotes = { etat: 'absentes', exempleLu: null, justification: j };
  }
  // Ouvertures douteuses.
  const ouvertures: OuvertureDouteuse[] = [];
  const ids = new Set(plan.pieces.map((p) => p.id));
  for (const x of ok && Array.isArray(r!['ouvertures_douteuses']) ? (r!['ouvertures_douteuses'] as unknown[]).slice(0, MAX_OUVERTURES_DOUTEUSES) : []) {
    const q = obj(x);
    const pieceId = q?.['piece_id'] === null || q?.['piece_id'] === undefined ? null : txt(q['piece_id'], 80);
    const description = txt(q?.['description'], 200), justification = txt(q?.['justification'], 400);
    if (!description || description.length < 8 || !justification || justification.length < 12) { R('ouverture douteuse sans description ou justification'); continue; }
    if (pieceId !== null && !ids.has(pieceId)) { R('ouverture douteuse dans une pièce inconnue du résumé'); continue; }
    if (ouvertures.some((o) => o.pieceId === pieceId && normaliser(o.description) === normaliser(description))) continue;
    ouvertures.push({ pieceId, description, texteLu: null, justification });
  }
  return decisionsControles({ feuille, niveaux: { lus }, cotes, ouverturesDouteuses: ouvertures }, plan, contexte);
}

/** Forme comparable d'un texte : minuscules, sans accents, ponctuation réduite à des espaces. */
export function normaliser(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
/** Nombres écrits dans un texte (« 24,10 m² », « 1 024.5 ») ; virgule ou point décimal. */
export function nombresDuTexte(s: string): number[] {
  const out: number[] = [];
  for (const m of s.replace(/(\d)[\s\u00a0\u202f](?=\d{3}\b)/g, '$1').matchAll(/\d+(?:[.,]\d+)?/g)) out.push(Number(m[0].replace(',', '.')));
  return out;
}
/** Surface lue dans une valeur (« 24,10 », « 24.1 m² ») ; null si absente ou hors bornes (0,5 à 5 000 m²). */
export function lireSurface(v: unknown): number | null {
  if (typeof v === 'number') return nombre(v, 0.5, 5000);
  if (typeof v !== 'string') return null;
  const n = nombresDuTexte(v);
  return n.length === 1 ? nombre(n[0], 0.5, 5000) : null;
}
const nomDansTexte = (nom: string, texte: string) => { const n = normaliser(nom); return n.length >= 2 && ` ${normaliser(texte)} `.includes(` ${n} `); };
const surfaceDansTexte = (s: number, texte: string) => nombresDuTexte(texte).some((x) => Math.abs(x - s) < 0.005);

/**
 * Validation STRICTE de la sortie de l'outil. `ok: false` : sortie inutilisable (aucun jeton ne doit alors être débité
 * par l'appelant). Une proposition invalide est écartée (rejetees) sans faire échouer le reste.
 */
export function validerReponse(brut: unknown, plan: PlanResume, contexte?: ContexteRelecture | null): { ok: true; relecture: RelectureValidee } | { ok: false; erreur: string } {
  const r = obj(brut);
  if (!r) return { ok: false, erreur: 'réponse : objet attendu' };
  if (typeof r['lisible'] !== 'boolean') return { ok: false, erreur: 'réponse : lisible booléen attendu' };
  if (!Array.isArray(r['pieces']) || r['pieces'].length > MAX_PIECES + 20) return { ok: false, erreur: 'réponse : liste de pièces attendue' };
  const remarque = r['remarque'] === null || r['remarque'] === undefined ? null : txt(r['remarque'], 600);
  const parId = new Map(plan.pieces.map((p) => [p.id, p]));
  const verdicts = new Map<string, CorrectionPiece>();
  const ajouts: CorrectionPiece[] = [];
  const rejetees: { indice: number; raison: string }[] = [];
  const rejeter = (indice: number, raison: string) => { rejetees.push({ indice, raison }); };
  const lisible = r['lisible'];
  (r['pieces'] as unknown[]).forEach((x, i) => {
    if (!lisible) { rejeter(i, 'image déclarée illisible'); return; }
    const q = obj(x);
    if (!q) return rejeter(i, 'élément non objet');
    const verdict = q['verdict'];
    if (!VERDICTS.includes(verdict as Verdict)) return rejeter(i, 'verdict inconnu');
    const justification = txt(q['justification'], 400);
    const texteLu = q['texte_lu'] === null || q['texte_lu'] === undefined ? null : txt(q['texte_lu'], 300);
    const pieceId = q['piece_id'] === null || q['piece_id'] === undefined ? null : txt(q['piece_id'], 80);
    if (verdict === 'piece_manquante') {
      const nomVu = txt(q['valeur_vue'], 120);
      if (!nomVu || !texteLu || !justification) return rejeter(i, 'pièce manquante sans nom, texte lu ou justification');
      if (!nomDansTexte(nomVu, texteLu)) return rejeter(i, 'nom absent du texte lu sur l’image');
      if (plan.pieces.some((p) => p.nom && normaliser(p.nom) === normaliser(nomVu)) || ajouts.some((a) => normaliser(a.nomVu!) === normaliser(nomVu))) return rejeter(i, 'pièce déjà présente');
      let surfaceVueM2: number | null = null;
      if (q['surface_vue'] !== null && q['surface_vue'] !== undefined) {
        surfaceVueM2 = lireSurface(q['surface_vue']);
        if (surfaceVueM2 === null || !surfaceDansTexte(surfaceVueM2, texteLu)) return rejeter(i, 'surface de la pièce manquante absente du texte lu');
      }
      ajouts.push({ id: `manquante-${ajouts.length + 1}`, pieceId: null, nomActuel: null, verdict, nomVu, surfaceVueM2, texteLu, justification });
      return;
    }
    const piece = pieceId ? parId.get(pieceId) : undefined;
    if (!piece) return rejeter(i, 'pièce inconnue du résumé');
    if (verdicts.has(piece.id)) return rejeter(i, 'pièce citée deux fois');
    const base = { id: piece.id, pieceId: piece.id, nomActuel: piece.nom, texteLu };
    if (verdict === 'ok') { verdicts.set(piece.id, { ...base, verdict, nomVu: null, surfaceVueM2: null, justification }); return; }
    if (!justification) return rejeter(i, 'proposition sans justification');
    if (verdict === 'nom_a_corriger') {
      const nomVu = txt(q['valeur_vue'], 120);
      if (!nomVu || !texteLu) return rejeter(i, 'nom proposé sans texte lu');
      if (!nomDansTexte(nomVu, texteLu)) return rejeter(i, 'nom absent du texte lu sur l’image');
      if (piece.nom && normaliser(piece.nom) === normaliser(nomVu)) return rejeter(i, 'nom identique à la lecture');
      verdicts.set(piece.id, { ...base, verdict, nomVu, surfaceVueM2: null, justification });
      return;
    }
    if (verdict === 'surface_a_corriger') {
      const s = lireSurface(q['valeur_vue']);
      if (s === null || !texteLu) return rejeter(i, 'surface proposée illisible ou sans texte lu');
      if (!surfaceDansTexte(s, texteLu)) return rejeter(i, 'surface absente du texte lu sur l’image');
      if (piece.surfaceEcrite !== null && Math.abs(piece.surfaceEcrite - s) < 0.005) return rejeter(i, 'surface identique à la lecture');
      verdicts.set(piece.id, { ...base, verdict, nomVu: null, surfaceVueM2: r2(s), justification });
      return;
    }
    // piece_en_trop, contour_douteux : rien à recopier, mais une justification visible est exigée.
    if (justification.length < 12) return rejeter(i, 'justification trop courte');
    verdicts.set(piece.id, { ...base, verdict: verdict as Verdict, nomVu: null, surfaceVueM2: null, justification });
  });
  const pieces = plan.pieces.map((p) => verdicts.get(p.id) ?? { id: p.id, pieceId: p.id, nomActuel: p.nom, verdict: 'non_relue' as const, nomVu: null, surfaceVueM2: null, texteLu: null, justification: null });
  // LECTURE-PLANS-16 : contrôles seulement si le modèle a rendu le bloc (une réponse antérieure reste valide sans lui).
  const controles = r['controles'] !== undefined ? validerControles(r['controles'], plan, lisible, rejeter, contexte) : null;
  return { ok: true, relecture: { version: VERSION_RELECTURE, lisible, pieces, ajouts, rejetees, remarque, ...(controles ? { controles } : {}) } };
}

// ── RELECTURE-PLANS-2 : mémoire du serveur ───────────────────────────────────

/**
 * Empreinte (SHA-256 hex) d'une relecture : version, page relue et résumé VALIDÉ du niveau (ordre des clés fixé par
 * validerEntreeRelecture). Même fichier + même page + même lecture = même empreinte : la relecture mémorisée est rendue
 * sans nouveau débit. WebCrypto (Deno, Node ≥ 19, navigateurs).
 */
export async function empreinteRelecture(e: Pick<EntreeRelecture, 'plan' | 'page'>): Promise<string> {
  const texte = JSON.stringify({ v: VERSION_RELECTURE, page: e.page, plan: e.plan });
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Identifiant d'appel de l'outil de lecture (clé d'affichage de la mémoire), sans confiance. */
export const lireAppelId = (v: unknown): string | null => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(v) ? v : null);

/** Nombre de propositions à valider par l'utilisateur. */
export const propositions = (r: RelectureValidee): CorrectionPiece[] =>
  [...r.pieces.filter((p) => p.verdict !== 'ok' && p.verdict !== 'non_relue'), ...r.ajouts];
