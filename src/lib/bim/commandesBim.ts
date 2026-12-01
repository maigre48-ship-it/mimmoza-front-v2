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
export type ActionBim = 'maquette-ifc' | 'chiffrer-lots' | 'chiffrer-dpgf' | 'appliquer-prix' | 'telecharger-dpgf' | 'telecharger-ifc' | 'voir-maquette'
  // BIM-16 — tout piloté par le chat.
  | 'controle-pmr' | 'plans' | 'prix-ouvrage' | 'structure' | 'regenerer' | 'contexte-reel';
export const ACTIONS_BIM: readonly ActionBim[] = ['maquette-ifc', 'chiffrer-lots', 'chiffrer-dpgf', 'appliquer-prix', 'telecharger-dpgf', 'telecharger-ifc', 'voir-maquette',
  'controle-pmr', 'plans', 'prix-ouvrage', 'structure', 'regenerer', 'contexte-reel'];
export const LIBELLES_ACTION_BIM: Readonly<Record<ActionBim, string>> = {
  'maquette-ifc': 'Produire la maquette BIM (IFC)',
  'chiffrer-lots': 'Chiffrer les travaux par corps d’état',
  'chiffrer-dpgf': 'Produire la DPGF détaillée',
  'appliquer-prix': 'Appliquer mes prix',
  'telecharger-dpgf': 'Télécharger la DPGF Excel',
  'telecharger-ifc': 'Télécharger l’IFC',
  'voir-maquette': 'Voir les lots sur la maquette',
  'controle-pmr': 'Contrôler l’accessibilité PMR',
  plans: 'Plans tirés de la maquette BIM',
  'prix-ouvrage': 'Changer le prix d’un ouvrage',
  structure: 'Choisir le système structurel',
  regenerer: 'Régénérer le BIM',
  'contexte-reel': 'Contexte réel de la vue 3D',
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
export function commandeBim(action: unknown, reglages: ReglagesBim = {}, prixCsv: string | null = null, options: OptionsBim16 = {}): Issue<CommandeBim> {
  if (typeof action !== 'string' || !(ACTIONS_BIM as readonly string[]).includes(action)) {
    return { ok: false, erreur: `action « ${String(action)} » inconnue (actions : ${ACTIONS_BIM.join(', ')})` };
  }
  const a = action as ActionBim;
  if (a === 'voir-maquette') return { ok: false, erreur: 'voir la maquette n’est pas une commande du Studio (visionneuse du site)' };
  let id: string; let params: Record<string, string | number | boolean> = {};
  const b16 = commandeBim16(a, options);
  if (b16) { if (!b16.ok) return b16; id = b16.valeur.id; params = b16.valeur.params; }
  else if (a === 'maquette-ifc') id = 'bim-maquette-ifc';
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
      || (/\bmaquette\b/.test(t) && lotsDepuisTexte(brut ?? '').length > 0)
      || pertinentBim16(brut ?? '');
  });
}

/** Action déduite de la phrase de l'utilisateur quand le modèle n'en donne pas (sans IA). Pur. */
export function actionDepuisDemande(demande: string): ActionBim | null {
  const t = sansAccents(demande ?? '');
  const a16 = actionBim16(demande ?? '');
  if (a16) return a16;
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

/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * BIM-16 (30/11/2026) — « TOUT PILOTÉ PAR LE CHAT » : contrôle PMR, plans tirés de la maquette BIM (planches, PDF / DXF /
 * PNG / IFC), prix d'UN ouvrage, système structurel (BIM-15), régénération après une modification du programme, contexte
 * réel de la vue 3D, lots isolés sur la maquette. Commandes du pont : bim-controle-pmr, bim-plans, bim-prix-ouvrage,
 * bim-structure, bim-regenerer, contexte-reel (catalogue pontCommandesStudio.ts, copies identiques Studio / site).
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Coût en jetons des gestes BIM : la grille de facturation (src/lib/billing/grille.ts, actionCosts.ts, featureBilling.ts)
 * ne prévoit AUCUNE ligne BIM — calcul local du Studio, rien n'est débité en plus du message à Mimmo. Annoncé tel quel.
 */
export const COUT_JETONS_BIM = 0;
export const PHRASE_COUT_BIM = 'aucun jeton en plus du message (calcul local du Studio)';

export const PLANCHES_BIM = ['garde', 'masse', 'niveaux', 'logements', 'coupes', 'facades', 'toiture', 'fondations', 'techniques', 'vrd', 'nomenclatures', 'accessibilite'] as const;
export type PlancheBim = (typeof PLANCHES_BIM)[number];
/** Pièces graphiques d'un dossier de permis de construire tirées de la maquette (PC2 masse, plans de niveaux, PC3 coupes, PC5 façades et toiture). */
export const PLANCHES_PERMIS: readonly PlancheBim[] = ['garde', 'masse', 'niveaux', 'coupes', 'facades', 'toiture'];
export const FORMATS_PLANS_BIM = ['pdf', 'dxf', 'png', 'ifc'] as const;
export const SYSTEMES_STRUCTURELS = ['refends', 'dalle-epaisse', 'auto'] as const;
export type SystemeStructurel = (typeof SYSTEMES_STRUCTURELS)[number];

export interface OptionsBim16 {
  planches?: readonly string[] | string | null; lots?: readonly string[] | string | null; formats?: readonly string[] | string | null;
  papier?: string | null; echelle?: string | number | null;
  ouvrage?: string | null; prix?: number | string | null; unite?: string | null;
  systeme?: string | null; plans?: boolean | null;
  voisins?: boolean | null; relief?: boolean | null; rayon?: number | null;
}

const liste = (v: readonly string[] | string | null | undefined): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[,;]/) : []).map((x) => x.trim()).filter(Boolean);

/** Action BIM-16 → commande du pont (validée) ; null si l'action n'est pas une action BIM-16. Pur. */
export function commandeBim16(a: ActionBim, o: OptionsBim16): Issue<{ id: string; params: Record<string, string | number | boolean> }> | null {
  const p: Record<string, string | number | boolean> = {};
  let id: string;
  if (a === 'controle-pmr') id = 'bim-controle-pmr';
  else if (a === 'plans') {
    id = 'bim-plans';
    const pl = liste(o.planches).map((x) => sansAccents(x));
    const inconnues = pl.filter((x) => !(PLANCHES_BIM as readonly string[]).includes(x));
    if (inconnues.length) return { ok: false, erreur: `planche(s) inconnue(s) : ${inconnues.join(', ')} (admises : ${PLANCHES_BIM.join(', ')})` };
    if (pl.length) p.planches = [...new Set(pl)].join(',');
    const lots = liste(o.lots).map((x) => x.padStart(2, '0'));
    if (lots.some((x) => !['01', '14', '15', '16'].includes(x))) return { ok: false, erreur: 'lots des plans techniques : 01, 14, 15 ou 16' };
    if (lots.length) p.lots = [...new Set(lots)].join(',');
    const fm = liste(o.formats).map((x) => sansAccents(x));
    if (fm.some((x) => !(FORMATS_PLANS_BIM as readonly string[]).includes(x))) return { ok: false, erreur: `formats admis : ${FORMATS_PLANS_BIM.join(', ')}` };
    if (fm.length) p.formats = [...new Set(fm)].join(',');
    if (o.papier) p.papier = String(o.papier).toUpperCase() === 'AUTO' ? 'auto' : String(o.papier).toUpperCase();
    if (o.echelle != null && String(o.echelle) !== '') p.echelle = String(o.echelle).replace(/^1\s*\/\s*/, '');
  } else if (a === 'prix-ouvrage') {
    id = 'bim-prix-ouvrage';
    const ouvrage = typeof o.ouvrage === 'string' ? o.ouvrage.replace(/\s+/g, ' ').trim() : '';
    if (!ouvrage) return { ok: false, erreur: 'quel ouvrage ? (ex. « voile béton intérieur », « béton des poteaux »)' };
    const prix = nombre(o.prix);
    if (prix === null || prix < 0 || prix > 1e7) return { ok: false, erreur: 'prix unitaire HT manquant ou invalide (ex. 180)' };
    p.ouvrage = ouvrage.slice(0, 80); p.prix = Math.round(prix * 100) / 100;
    if (o.unite) { const u = String(o.unite).replace('²', '2').replace('³', '3'); if (!UNITES.includes(u)) return { ok: false, erreur: `unité « ${o.unite} » inconnue (${UNITES.join(', ')})` }; p.unite = u; }
  } else if (a === 'structure') {
    id = 'bim-structure';
    if (!o.systeme || !(SYSTEMES_STRUCTURELS as readonly string[]).includes(o.systeme)) return { ok: false, erreur: 'système structurel : refends, dalle-epaisse ou auto' };
    p.systeme = o.systeme;
  } else if (a === 'regenerer') { id = 'bim-regenerer'; if (o.plans === true) p.plans = true; }
  else if (a === 'contexte-reel') {
    id = 'contexte-reel';
    if (typeof o.voisins === 'boolean') p.voisins = o.voisins;
    if (typeof o.relief === 'boolean') p.relief = o.relief;
    if (typeof o.rayon === 'number') { if (o.rayon < 50 || o.rayon > 500) return { ok: false, erreur: 'rayon du voisinage : 50 à 500 m' }; p.rayon = Math.round(o.rayon); }
    if (Object.keys(p).length === 0) return { ok: false, erreur: 'que faut-il afficher ou masquer : les voisins IGN, le relief et la photo aérienne ?' };
  } else return null;
  const v = validerCommandeChat(id, p);
  return v.ok ? { ok: true, valeur: { id: v.id, params: v.params } } : { ok: false, erreur: (v as { erreur: string }).erreur };
}

/** Lots nommés en mots (« le lot plomberie », « l'électricité ») — pas les numéros seuls (« lot 12 » d'une grille de vente). Pur. */
export function lotsNommes(brut: string): CodeLot[] {
  const t = sansAccents(brut).replace(/œ/g, 'oe');
  return [...new Set(SYNONYMES_LOTS.filter(([re]) => re.test(t)).map(([, c]) => c))].sort();
}

const RE_STRUCTURE = /dalles? epaisses?|\brefends?\b|systeme (structurel|porteur)|structure (en|auto)|\bporteurs?\b.{0,20}\b(refends?|dalles?)/;
const RE_CONTEXTE = /\bvoisin\w*|\brelief\b|photo aerienne|\bortho\w*|contexte reel|\bign\b|bd topo/;
const RE_PMR = /\bpmr\b|accessibilit\w*|\bhandicap\w*|fauteuil roulant|personnes? a mobilite reduite/;
const RE_PLANS = /\bplans?\b(?! de (financement|tresorerie|masse salariale))|\bplanches?\b/;
const RE_REGENERER = /\b(regener\w*|remets? a jour|mets? a jour|actualis\w*|refai\w*|recalcul\w*)\b.{0,40}\b(bim|maquette|chiffrage|livrables?|tout|ifc)\b|\b(j'ai|on a)\b.{0,15}\b(modifi\w*|change\w*)\b.{0,25}\bprogramme\b/;
const RE_PRIX_OUVRAGE = /\bprix\b.{0,60}\d|\d.{0,10}(€|eur|euros?)\b.{0,30}\b(pour|le|la|du|de)\b/;
const RE_MONTRER = /\b(montre|voir|vois|affiche|isole|masque|cache|allume|surligne)\w*/;

/** Le tour parle d'un geste BIM-16 (outil proposé au modèle). Pur. */
export function pertinentBim16(brut: string): boolean {
  const t = sansAccents(brut);
  return RE_STRUCTURE.test(t) || RE_PMR.test(t) || /\bchiffr\w*\b.{0,20}\b(projet|batiment|operation|immeuble|maquette|programme)\b/.test(t) || (RE_CONTEXTE.test(t) && /\b(3d|vue|maquette|affiche|montre|masque|cache|charge)\w*/.test(t))
    || (RE_PLANS.test(t) && /\b(permis|pc|bim|maquette|dxf|png|pdf|planches?|architecte|coupes?|facades?|niveaux?)\b/.test(t))
    || RE_REGENERER.test(t) || (/\b(mon|mes|mets|met|fixe|passe|change)\b/.test(t) && RE_PRIX_OUVRAGE.test(t))
    || (RE_MONTRER.test(t) && /\blots?\b/.test(t) && lotsNommes(brut).length > 0);
}

/** Action BIM-16 déduite de la phrase (sans IA), avant les règles BIM-04. Pur. */
export function actionBim16(demande: string): ActionBim | null {
  const t = sansAccents(demande);
  if (RE_STRUCTURE.test(t)) return 'structure';
  if (RE_CONTEXTE.test(t)) return 'contexte-reel';
  if (/notice/.test(t) && /accessibilit|pmr/.test(t)) return 'plans';
  if (RE_PMR.test(t)) return 'controle-pmr';
  if (RE_REGENERER.test(t)) return 'regenerer';
  if (RE_PLANS.test(t) && !/\bdpgf\b|excel|\bifc\b(?!.{0,20}plans?)/.test(t)) return 'plans';
  if (/\b(mon|mes|mets|met|fixe|passe|change)\b/.test(t) && RE_PRIX_OUVRAGE.test(t) && !/\bcsv\b|fichier|bordereau|import/.test(t)) return 'prix-ouvrage';
  if (RE_MONTRER.test(t) && lotsNommes(demande).length > 0 && !/\bprix\b/.test(t)) return 'voir-maquette';
  return null;
}

const MOTS_PLANCHES: readonly [RegExp, PlancheBim][] = [
  [/page de garde|\bgarde\b/, 'garde'], [/plan de masse|\bmasse\b/, 'masse'], [/plans? (de|des) niveaux?|plans? d'etage|\bniveaux\b/, 'niveaux'],
  [/plans? (de|des) logements?|\blogements? (au|a) 1\/50/, 'logements'], [/\bcoupes?\b/, 'coupes'], [/\bfacades?\b|\belevations?\b/, 'facades'],
  [/\btoiture\b|plan de toit/, 'toiture'], [/\bfondations?\b/, 'fondations'], [/plans? techniques?|\bfluides\b/, 'techniques'], [/\bvrd\b|reseaux exterieurs/, 'vrd'],
  [/nomenclatures?|tableau des (menuiseries|surfaces)/, 'nomenclatures'], [/notice d'accessibilite|accessibilite|\bpmr\b/, 'accessibilite'],
];

/** Réglages lus dans la phrase quand le modèle ne les donne pas (sans IA). Pur. */
export function optionsDepuisDemande(action: ActionBim, demande: string): OptionsBim16 & { isoler?: boolean } {
  const t = sansAccents(demande).replace(/³/g, '3').replace(/²/g, '2');
  if (action === 'plans') {
    const o: OptionsBim16 = {};
    const pl = /\bpermis\b|\bpc\b/.test(t) ? [...PLANCHES_PERMIS] : MOTS_PLANCHES.filter(([re]) => re.test(t)).map(([, x]) => x);
    if (/notice/.test(t) && /accessibilit|pmr/.test(t) && !pl.includes('accessibilite')) pl.push('accessibilite');
    if (pl.length) o.planches = pl;
    const fm = [/\bpdf\b/.test(t) && 'pdf', /\bdxf\b|autocad/.test(t) && 'dxf', /\bpng\b|\bimages?\b/.test(t) && 'png', /\bifc\b/.test(t) && 'ifc'].filter(Boolean) as string[];
    if (fm.length) o.formats = fm;
    if (/\ba1\b/.test(t)) o.papier = 'A1'; else if (/\ba3\b/.test(t)) o.papier = 'A3';
    if (/1\s*\/\s*50\b|\bau 50(e|eme)?\b/.test(t)) o.echelle = '50';
    return o;
  }
  if (action === 'prix-ouvrage') {
    const m = t.match(/(\d[\d\s]*(?:[.,]\d+)?)\s*(?:€|eur\b|euros?\b)/) ?? t.match(/\b(?:a|=)\s*(\d[\d\s]*(?:[.,]\d+)?)\b/);
    const prix = m ? nombre(m[1]!.replace(/\s/g, '')) : null;
    const unite = /m3\b|metres? cubes?|\/\s*m3/.test(t) ? 'm3' : /m2\b|metres? carres?/.test(t) ? 'm2' : /\bml\b|metres? lineaires?/.test(t) ? 'ml' : /\bkg\b|kilo/.test(t) ? 'kg' : /\bforfait\b/.test(t) ? 'forfait' : /\b(l'unite|par unite|piece)\b/.test(t) ? 'U' : null;
    const om = t.match(/\bprix\s+(?:unitaire\s+)?(?:du|de la|de l'|des|de|d'|pour le|pour la|pour les|pour)\s*(.+?)\s+(?:a|=|:)\s*\d/) ?? t.match(/\b(?:mets?|fixe|passe|change)\s+(?:le |la |les |l')?(.+?)\s+(?:a|=)\s*\d/);
    const ouvrage = om ? om[1]!.replace(/\b(mon|ma|mes|le|la|les)\b/g, ' ').replace(/\s+/g, ' ').trim() : null;
    return { ouvrage, prix, unite };
  }
  if (action === 'structure') return { systeme: /dalles? epaisses?/.test(t) ? 'dalle-epaisse' : /\brefends?\b/.test(t) ? 'refends' : /\bauto\w*/.test(t) ? 'auto' : null };
  if (action === 'regenerer') return { plans: /\bplans?\b/.test(t) };
  if (action === 'contexte-reel') {
    const masquer = /\b(masque|cache|enleve|retire|sans|desactive|eteins|supprime)\w*/.test(t);
    const voisins = /\bvoisin\w*|bd topo|batiments? (autour|alentour)/.test(t);
    const relief = /\brelief\b|photo aerienne|\bortho\w*/.test(t);
    const tout = !voisins && !relief;
    const r = t.match(/\brayon\b.{0,15}?(\d{2,3})\s*m\b/);
    return { ...(voisins || tout ? { voisins: !masquer } : {}), ...(relief || tout ? { relief: !masquer } : {}), ...(r ? { rayon: Number(r[1]) } : {}) };
  }
  if (action === 'voir-maquette') return { isoler: /\b(isole|seul|seuls|seule|seulement|uniquement|rien que|que le|que les|masque le reste|cache le reste|sans le reste)\b/.test(t) };
  return {};
}
