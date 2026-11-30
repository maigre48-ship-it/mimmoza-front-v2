// src/lib/bim/commandesBim.ts — BIM-04 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// Gestes BIM pilotés par le chat (outil de l'agent `bim_cout_travaux`, carte du chat, écran « BIM & coût des travaux »
// de l'Espace 3D) → commandes du pont chat → Studio (catalogue pontCommandesStudio.ts : bim-maquette-ifc, bim-chiffrer,
// bim-appliquer-prix, bim-telecharger). UN SEUL point de traduction, partagé par le serveur (Deno) et le site :
// mêmes refus motivés partout. Module PUR (testé par node --test), sans dépendance navigateur.
// Unités côté commande : aléas et TVA en POURCENTS (3 = 3 %) ; le Studio les convertit en fractions du contrat.
// ─────────────────────────────────────────────────────────────────────────────

import { validerCommandeChat } from '../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import { LOTS, type CodeLot } from './contratChiffrage.ts';

export const OUTIL_BIM_TRAVAUX = 'bim_cout_travaux';

/** `voir-maquette` : ouvre la visionneuse IFC du site (lots en surbrillance) — PAS une commande du Studio. */
export type ActionBim = 'maquette-ifc' | 'chiffrer-lots' | 'chiffrer-dpgf' | 'appliquer-prix' | 'telecharger-dpgf' | 'telecharger-ifc' | 'voir-maquette';
export const ACTIONS_BIM: readonly ActionBim[] = ['maquette-ifc', 'chiffrer-lots', 'chiffrer-dpgf', 'appliquer-prix', 'telecharger-dpgf', 'telecharger-ifc', 'voir-maquette'];
export const LIBELLES_ACTION_BIM: Readonly<Record<ActionBim, string>> = {
  'maquette-ifc': 'Produire la maquette BIM (IFC)',
  'chiffrer-lots': 'Chiffrer les travaux par corps d’état',
  'chiffrer-dpgf': 'Produire la DPGF détaillée',
  'appliquer-prix': 'Appliquer mes prix',
  'telecharger-dpgf': 'Télécharger la DPGF Excel',
  'telecharger-ifc': 'Télécharger l’IFC',
  'voir-maquette': 'Voir les lots sur la maquette',
};
export const TAUX_TVA_ADMIS = [0, 5.5, 10, 20] as const;
export const ALEAS_MAX_PCT = 20;
export const MAX_LIGNES_PRIX = 500;
const UNITES = ['U', 'ml', 'm2', 'm3', 'kg', 'ens', 'forfait'];

export interface ReglagesBim { departement?: string | null; aleasPct?: number | null; tvaPct?: number | null }

export type Issue<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const nombre = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim()) { const n = Number(v.trim().replace(/\s|%/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }
  return null;
};

/** Réglages du chiffrage (département, aléas %, TVA %) → paramètres de la commande `bim-chiffrer`. */
export function validerReglagesBim(r: ReglagesBim): Issue<Record<string, string | number>> {
  const out: Record<string, string | number> = {};
  if (r.departement != null && String(r.departement).trim() !== '') {
    const d = String(r.departement).trim().toUpperCase();
    if (!/^(\d{2}|\d{3}|2A|2B)$/.test(d) || d === '00' || d === '20') return { ok: false, erreur: `département « ${String(r.departement)} » invalide (ex. 64, 2A, 974)` };
    out.departement = d;
  }
  if (r.aleasPct != null) {
    const a = nombre(r.aleasPct);
    if (a === null || a < 0 || a > ALEAS_MAX_PCT) return { ok: false, erreur: `aléas de ${String(r.aleasPct)} % hors bornes (0 à ${ALEAS_MAX_PCT} %)` };
    out.aleas = a;
  }
  if (r.tvaPct != null) {
    const t = nombre(r.tvaPct);
    if (t === null || !(TAUX_TVA_ADMIS as readonly number[]).includes(t)) return { ok: false, erreur: `TVA de ${String(r.tvaPct)} % non admise (0, 5,5, 10 ou 20 %)` };
    out.tva = t;
  }
  return { ok: true, valeur: out };
}

export interface LignePrix { ouvrage: string; unite: string; prixHT: number }

/**
 * Prix de l'utilisateur au format CSV « ouvrage;unité;prix HT » (séparateur ; , ou tabulation, en-tête facultatif,
 * virgule décimale admise). Refus motivé à la première ligne illisible : rien n'est appliqué à moitié.
 */
export function lirePrixCsv(texte: string): Issue<{ lignes: LignePrix[]; csv: string }> {
  if (typeof texte !== 'string' || !texte.trim()) return { ok: false, erreur: 'fichier de prix vide' };
  if (texte.length > 200_000) return { ok: false, erreur: 'fichier de prix trop gros' };
  const brutes = texte.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lignes: LignePrix[] = [];
  const vus = new Set<string>();
  for (let i = 0; i < brutes.length; i++) {
    const sep = brutes[i].includes(';') ? ';' : brutes[i].includes('\t') ? '\t' : ',';
    const cols = brutes[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) return { ok: false, erreur: `ligne ${i + 1} : trois colonnes attendues (ouvrage ; unité ; prix HT)` };
    const prix = nombre(sep === ',' && cols.length > 3 ? `${cols[2]}.${cols[3]}` : cols[2]);
    if (i === 0 && prix === null) continue; // en-tête
    const ouvrage = cols[0].toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{0,79}$/.test(ouvrage)) return { ok: false, erreur: `ligne ${i + 1} : identifiant d’ouvrage « ${cols[0].slice(0, 40)} » invalide (lettres, chiffres, - _ .)` };
    const unite = cols[1].replace('²', '2').replace('³', '3');
    if (!UNITES.includes(unite)) return { ok: false, erreur: `ligne ${i + 1} : unité « ${cols[1]} » inconnue (${UNITES.join(', ')})` };
    if (prix === null || prix < 0 || prix > 1e7) return { ok: false, erreur: `ligne ${i + 1} : prix « ${cols[2]} » invalide` };
    if (vus.has(ouvrage)) return { ok: false, erreur: `ligne ${i + 1} : ouvrage « ${ouvrage} » en double` };
    vus.add(ouvrage); lignes.push({ ouvrage, unite, prixHT: Math.round(prix * 100) / 100 });
    if (lignes.length > MAX_LIGNES_PRIX) return { ok: false, erreur: `plus de ${MAX_LIGNES_PRIX} prix` };
  }
  if (lignes.length === 0) return { ok: false, erreur: 'aucun prix lisible' };
  const csv = lignes.map((l) => `${l.ouvrage};${l.unite};${l.prixHT}`).join('\n');
  if (csv.length > 16000) return { ok: false, erreur: 'trop de prix pour un envoi (16 000 caractères au plus) : découpez le fichier' };
  return { ok: true, valeur: { lignes, csv } };
}

export interface CommandeBim { action: ActionBim; libelle: string; id: string; params: Record<string, string | number | boolean> }

/** Geste BIM → commande du catalogue du pont, validée (refus motivé en français). */
export function commandeBim(action: unknown, reglages: ReglagesBim = {}, prixCsv: string | null = null): Issue<CommandeBim> {
  if (typeof action !== 'string' || !(ACTIONS_BIM as readonly string[]).includes(action)) {
    return { ok: false, erreur: `action « ${String(action)} » inconnue (actions : ${ACTIONS_BIM.join(', ')})` };
  }
  const a = action as ActionBim;
  if (a === 'voir-maquette') return { ok: false, erreur: 'voir la maquette n’est pas une commande du Studio (visionneuse du site)' };
  let id: string; let params: Record<string, string | number | boolean> = {};
  if (a === 'maquette-ifc') id = 'bim-maquette-ifc';
  else if (a === 'chiffrer-lots' || a === 'chiffrer-dpgf') {
    const r = validerReglagesBim(reglages);
    if (!r.ok) return r;
    id = 'bim-chiffrer'; params = { niveau: a === 'chiffrer-lots' ? 'lot' : 'dpgf', ...r.valeur };
  } else if (a === 'appliquer-prix') {
    id = 'bim-appliquer-prix';
    // BIM-10 : « #remplacer » en tête = les prix envoyés REMPLACENT ceux du Studio (seul : retour à la grille Mimmoza).
    const remplacer = !!prixCsv && prixCsv.trimStart().startsWith('#remplacer');
    const corps = remplacer ? prixCsv!.trimStart().slice('#remplacer'.length) : prixCsv;
    if (corps && corps.trim()) { const p = lirePrixCsv(corps); if (!p.ok) return p; params = { prix: remplacer ? `#remplacer\n${p.valeur.csv}` : p.valeur.csv }; }
    else if (remplacer) params = { prix: '#remplacer' };
  } else { id = 'bim-telecharger'; params = { fichier: a === 'telecharger-dpgf' ? 'dpgf-xlsx' : 'ifc' }; }
  const v = validerCommandeChat(id, params);
  if (!v.ok) return { ok: false, erreur: (v as { erreur: string }).erreur };
  return { ok: true, valeur: { action: a, libelle: LIBELLES_ACTION_BIM[a], id: v.id, params: v.params } };
}

const sansAccents = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");

/** Le tour parle de BIM, de DPGF, d'IFC ou du coût des travaux (outil proposé au modèle). Pur. */
export function bimPertinent(textes: readonly string[]): boolean {
  return textes.some((brut) => {
    const t = sansAccents(brut ?? '');
    return /\bbim\b|\bifc\b|\bdpgf\b|maquette numerique|corps d'etat|\bquantitatif\b|\bmetre\b|mes prix|\bdevis (des )?travaux\b/.test(t)
      || /\b(cout\w*|chiffr\w*|estim\w*|prix|budget)\b.{0,30}\btravaux\b/.test(t)
      || /\btravaux\b.{0,20}\b(chiffr\w*|cout|couts)\b/.test(t)
      || (/\bmaquette\b/.test(t) && lotsDepuisTexte(brut ?? '').length > 0);
  });
}

/** Action déduite de la phrase de l'utilisateur quand le modèle n'en donne pas (sans IA). Pur. */
export function actionDepuisDemande(demande: string): ActionBim | null {
  const t = sansAccents(demande ?? '');
  if (/\b(montre|voir|affiche|surbrillance|allume)\w*\b.{0,40}\bmaquette\b|\bmaquette\b.{0,30}\b(en surbrillance|allum)/.test(t) && lotsDepuisTexte(demande).length > 0) return 'voir-maquette';
  if (/\btelecharg\w*|\bexport\w*|\bfichier\b/.test(t)) return /\bifc\b|maquette/.test(t) && !/\bdpgf\b|excel/.test(t) ? 'telecharger-ifc' : /\bdpgf\b|excel|xlsx|chiffrage/.test(t) ? 'telecharger-dpgf' : null;
  if (/mes prix|appliqu\w* .{0,15}prix|prix de mes entreprises|mes tarifs/.test(t)) return 'appliquer-prix';
  if (/\bdpgf\b|detaill\w*|par ouvrage/.test(t)) return 'chiffrer-dpgf';
  if (/\bifc\b|maquette bim|maquette numerique|\bbim\b(?!.{0,30}(cout|chiffr|prix))/.test(t) && !/\b(cout|chiffr\w*|prix)\b/.test(t)) return 'maquette-ifc';
  if (/\b(cout\w*|chiffr\w*|estim\w*|budget|corps d'etat|prix)\b/.test(t)) return 'chiffrer-lots';
  return null;
}

/** Mots usuels → lot (en plus des libellés du contrat). */
const SYNONYMES_LOTS: readonly [RegExp, CodeLot][] = [
  [/installation de chantier|\bchantier\b/, '00'], [/terrassement|\bvrd\b|voirie/, '01'], [/fondation/, '02'],
  [/gros (oe|œ)uvre|maconnerie|structure|beton/, '03'], [/charpente|couverture|zinguerie|toiture/, '04'], [/etancheite/, '05'],
  [/facade|ravalement|\bite\b|isolation (thermique )?par l'exterieur/, '06'], [/menuiseries? exterieures?|fenetres?|volets?|fermetures/, '07'],
  [/serrurerie|metallerie|garde[- ]corps/, '08'], [/cloisons?|doublages?|faux[- ]plafonds?|platrerie/, '09'], [/menuiseries? interieures?|portes? interieures?/, '10'],
  [/carrelage|faience|sols? durs?/, '11'], [/parquets?|sols? souples?/, '12'], [/peinture|revetements? muraux/, '13'], [/plomberie|sanitaires?/, '14'],
  [/chauffage|ventilation|climatisation|\bcvc\b/, '15'], [/electricite|courants? (forts?|faibles?)/, '16'], [/ascenseurs?/, '17'], [/espaces? verts?|amenagements? exterieurs?|jardin/, '18'],
];
const CODES: readonly string[] = LOTS.map((l) => l.code);

/** Lots cités (« le gros œuvre », « lots 03 et 06 », codes « 03,07 ») → codes du contrat, sans doublon, triés. Pur. */
export function lotsDepuisTexte(brut: unknown): CodeLot[] {
  const out = new Set<CodeLot>();
  const ajouter = (v: string) => { const t = sansAccents(v).replace(/œ/g, 'oe');
    for (const m of t.matchAll(/\blots?\s*(?:n°\s*)?((?:\d{1,2}\s*(?:,|et|\/|&|\s)\s*)*\d{1,2})\b/g)) for (const n of m[1].match(/\d{1,2}/g) ?? []) { const c = n.padStart(2, '0'); if (CODES.includes(c)) out.add(c as CodeLot); }
    if (/^\s*\d{1,2}(\s*[,;]\s*\d{1,2})*\s*$/.test(t)) for (const n of t.match(/\d{1,2}/g) ?? []) { const c = n.padStart(2, '0'); if (CODES.includes(c)) out.add(c as CodeLot); }
    for (const [re, c] of SYNONYMES_LOTS) if (re.test(t)) out.add(c);
  };
  if (Array.isArray(brut)) for (const x of brut) { if (typeof x === 'string' || typeof x === 'number') ajouter(String(x)); }
  else if (typeof brut === 'string') ajouter(brut);
  return [...out].sort();
}
