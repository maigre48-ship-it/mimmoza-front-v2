// src/lib/variantes/varianteFacade.ts
// =============================================================================
// VIS-83 (28/11/2026) — VARIANTES DE FAÇADE (Studio) côté site et serveur. Module PUR (site + Edge, Deno).
//
// Le Studio compare 2 à 4 variantes de la façade en 3D temps réel et en RETIENT une (commande `variantes-facade`,
// action `retenir`). La variante retenue voyage au format `mimmozia.variante-facade-retenue` v1 (même forme que
// mimmozia-studio › src/core/variantes/variantes.ts › varianteRetenue) :
//   · joint au compte rendu (`variante-facade-retenue.json`, branchement pontCommandesEcoute du Studio), ou
//   · publié dans le stockage local PARTAGÉ (même origine) sous `mimmoza.studio.variante-facade-retenue:<projet>`.
// Le site en fait une TRACE « Habiller le projet » (thème Matières, choisi) : le STYLE passe alors par le chemin VIS-71
// existant (habillageDesTraces → styleFacadeDuProjet → fiche.habillage_batiments.details.style_facade) sans rien changer
// au serveur ; les MATIÈRES par zone (`variante_facade.matieres`, liste blanche VIS-32) sont posées dans
// fiche.habillage_batiments.details.matieres par `ficheAvecVarianteRetenue` (branchement studio.ts › lancerRendu).
// =============================================================================
import { lireMatieresBrief, PARTIES_CATALOGUE, type MatieresBrief } from '../../spaces/copilot/studio3d/matieresParPartie.ts';
import { paramsTraceHabillage, ORIGINE_TRACE_HABILLAGE, TYPE_TRACE_HABILLAGE } from '../studio/habillageProjet.ts';
import { estStyleFacade, ficheAvecStyleFacade, libelleStyleFacade, styleDepuisTexte, STYLES_FACADE_KIT } from '../studio/styleFacade.ts';

export const FORMAT_VARIANTE_RETENUE = 'mimmozia.variante-facade-retenue';
export const VERSION_VARIANTE_RETENUE = 1;
export const CLE_VARIANTE_RETENUE = 'mimmoza.studio.variante-facade-retenue';
export const NOM_FICHIER_VARIANTE = 'variante-facade-retenue.json';
export const STYLE_AVANT = 'tel_que_dessine';
export const LETTRES_VARIANTES = ['A', 'B', 'C', 'D'] as const;
export type LettreVariante = typeof LETTRES_VARIANTES[number];

/** Références proposées par le Studio, par zone (copie de matieresZones.ts › CHOIX_PAR_ZONE ; test croisé avec la liste blanche). */
export const REFERENCES_VARIANTES_PAR_ZONE: Readonly<Record<'facade' | 'soubassement' | 'menuiseries' | 'garde_corps' | 'toiture', readonly string[]>> = {
  facade: ['av-enduit-blanc', 'av-enduit-beige', 'av-enduit-creme', 'av-bardage-bois-clair', 'av-bardage-bois-brun', 'av-bardage-bois-noirci', 'av-zinc-facade', 'av-brique-rouge', 'av-brique-claire', 'av-pierre-calcaire', 'av-pierre-de-taille', 'av-beton-clair', 'av-beton-brut', 'av-panneaux-metalliques'],
  soubassement: ['av-pierre-calcaire', 'av-pierre-grise', 'av-beton-clair', 'av-beton-brut', 'av-brique-rouge'],
  menuiseries: ['av-aluminium-noir', 'av-aluminium-gris', 'av-aluminium-blanc', 'av-aluminium-bronze', 'av-bois-peint-blanc'],
  garde_corps: ['av-garde-corps-verre', 'av-acier', 'av-acier-noir', 'rg-bois-balcon'],
  toiture: ['av-tuiles-terre-cuite', 'av-ardoise', 'av-zinc-anthracite', 'av-toiture-vegetalisee', 'av-membrane-sombre'],
};

export interface VarianteRetenue {
  readonly format: typeof FORMAT_VARIANTE_RETENUE;
  readonly v: typeof VERSION_VARIANTE_RETENUE;
  readonly variante: LettreVariante;
  readonly style_facade: string | null;
  readonly matieres: MatieresBrief;
  readonly resume: string;
  readonly empreinte_modele: string | null;
  readonly le: string;
}

/** Lecture défensive (JSON du compte rendu, du stockage partagé, ou d'une trace). Pur. */
export function lireVarianteRetenue(brut: unknown): VarianteRetenue | null {
  let o: unknown = brut;
  if (typeof brut === 'string') { try { o = JSON.parse(brut); } catch { return null; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const x = o as Record<string, unknown>;
  if (x.format !== FORMAT_VARIANTE_RETENUE || x.v !== VERSION_VARIANTE_RETENUE) return null;
  if (!(LETTRES_VARIANTES as readonly unknown[]).includes(x.variante) || typeof x.le !== 'string' || !Number.isFinite(Date.parse(x.le))) return null;
  return {
    format: FORMAT_VARIANTE_RETENUE, v: VERSION_VARIANTE_RETENUE, variante: x.variante as LettreVariante,
    style_facade: estStyleFacade(x.style_facade) ? x.style_facade : null,
    matieres: lireMatieresBrief(x.matieres).matieres,
    resume: typeof x.resume === 'string' ? x.resume.replace(/\s+/g, ' ').slice(0, 300) : '',
    empreinte_modele: typeof x.empreinte_modele === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(x.empreinte_modele) ? x.empreinte_modele : null,
    le: new Date(Date.parse(x.le)).toISOString(),
  };
}

/** Octets du fichier joint au compte rendu → variante (null si ce n'est pas elle). Pur. */
export function varianteDuFichier(f: { nom: string; octets: ArrayBuffer | null }): VarianteRetenue | null {
  if (f.nom !== NOM_FICHIER_VARIANTE || !f.octets || f.octets.byteLength > 16_384) return null;
  try { return lireVarianteRetenue(new TextDecoder().decode(new Uint8Array(f.octets))); } catch { return null; }
}

/** Variante publiée par le Studio dans le stockage partagé (même origine). */
export function varianteRetenuePartagee(s: { getItem(k: string): string | null } | null, projetId: string): VarianteRetenue | null {
  try { return s ? lireVarianteRetenue(s.getItem(`${CLE_VARIANTE_RETENUE}:${projetId}`)) : null; } catch { return null; }
}

export const phraseVariante = (v: VarianteRetenue): string =>
  `Variante ${v.variante} retenue dans le Studio${v.style_facade ? ` — style de façade « ${libelleStyleFacade(v.style_facade)} »` : ''}${v.resume ? ` (${v.resume})` : ''}`;

/**
 * `params` de la trace écrite par le site (copilot_action_runs) : trace « Habiller le projet », thème Matières, CHOISI
 * (le style suit le chemin VIS-71 existant), plus `variante_facade` (lettre, matières par zone) pour la fiche. Pur.
 */
export function paramsTraceVariante(v: VarianteRetenue): Record<string, unknown> {
  return {
    ...paramsTraceHabillage('matieres', 'choisi', { resume: phraseVariante(v), le: v.le, styleFacade: v.style_facade }),
    variante_facade: { variante: v.variante, matieres: v.matieres, empreinte_modele: v.empreinte_modele },
  };
}

/** Trace complète (même forme que pontCommandesSite.ts › TraceStudio). Pur. */
export function traceVarianteRetenue(v: VarianteRetenue, messageId: string): { messageId: string; actionKind: 'run_step'; params: Record<string, unknown>; outcome: 'done'; decidedBy: 'auto'; message: string; createdAt: string } {
  return { messageId, actionKind: 'run_step', params: paramsTraceVariante(v), outcome: 'done', decidedBy: 'auto', message: phraseVariante(v).slice(0, 1500), createdAt: v.le };
}

/** Matières de la DERNIÈRE variante retenue (traces dans n'importe quel ordre), liste blanche. Pur. */
export function matieresVarianteDesTraces(traces: readonly unknown[]): { matieres: MatieresBrief; le: string } | null {
  let best: { matieres: MatieresBrief; le: string } | null = null;
  for (const p of traces) {
    if (!p || typeof p !== 'object') continue;
    const t = p as Record<string, unknown>;
    if (t.origine !== ORIGINE_TRACE_HABILLAGE || t.type !== TYPE_TRACE_HABILLAGE || t.theme !== 'matieres' || typeof t.le !== 'string') continue;
    // Un choix plus récent du thème Matières SANS variante (carte « Habiller le projet ») annule les matières de la variante.
    const vf = t.variante_facade && typeof t.variante_facade === 'object' ? t.variante_facade as Record<string, unknown> : null;
    if (best && best.le >= t.le) continue;
    best = { matieres: vf && t.mode === 'choisi' ? lireMatieresBrief(vf.matieres).matieres : {}, le: t.le };
  }
  return best && Object.keys(best.matieres).length ? best : null;
}

/**
 * Fiche du travail avec la variante retenue : style (si le chemin VIS-71 ne l'a pas déjà posé) et matières par zone
 * fusionnées dans `habillage_batiments.details.matieres` (la variante l'emporte zone par zone). Pur.
 */
export function ficheAvecVarianteRetenue<F extends Record<string, unknown>>(fiche: F, traces: readonly unknown[], style?: string | null): F {
  let f = style && estStyleFacade(style) ? ficheAvecStyleFacade(fiche, style) : fiche;
  const m = matieresVarianteDesTraces(traces);
  if (!m) return f;
  const h = f.habillage_batiments;
  const base = h && typeof h === 'object' && !Array.isArray(h) ? h as Record<string, unknown> : { clauses: [], balcons: null };
  const d = base.details && typeof base.details === 'object' && !Array.isArray(base.details) ? base.details as Record<string, unknown> : {};
  const avant = d.matieres && typeof d.matieres === 'object' && !Array.isArray(d.matieres) ? d.matieres as Record<string, unknown> : {};
  const fusion: Record<string, unknown> = { ...avant };
  for (const p of PARTIES_CATALOGUE) if (m.matieres[p]) fusion[p] = m.matieres[p];
  f = { ...f, habillage_batiments: { ...base, details: { ...d, matieres: fusion } } };
  return f;
}

/* ───────────── Le chat : plusieurs styles dans une phrase (même lecture que le Studio, stylesDepuisDemande) ───────────── */

const sansAccents = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[_-]+/g, ' ');
const MOTIFS: readonly [RegExp, string][] = [
  [/\b(tel(le)? que dessine(e)?|sans kit|sans habillage|facade actuelle|avant travaux)\b/g, STYLE_AVANT],
  [/\b((contemporain |moderne )?(en )?(bois (et|&) zinc|zinc (et|&) bois)|bardage bois|ossature bois|bois et metal|metal patine|corten)\b/g, 'contemporain_bois_zinc'],
  [/\b(haussmann\w*( moderne)?|pierre de taille|parisien\w*)\b/g, 'haussmannien_moderne'],
  [/\b(neo ?basque|basque|labourdin\w*)\b/g, 'neo_basque'],
  [/\b(mediterran\w*|provencal\w*|provence|genoise)\b/g, 'mediterraneen'],
  [/\b(beton brut|brutalis\w*|beton banche|beton apparent)\b/g, 'beton_brut'],
  [/\b(traditionnel\w*( sobre)?|classique|regional)\b/g, 'traditionnel_sobre'],
  [/\b(contemporain\w*( sobre)?|sobre|epure\w*|minimal\w*|moderne)\b/g, 'contemporain_sobre'],
];

/** Styles cités, dans l'ordre, sans doublon, 4 au plus. Pur. */
export function stylesDepuisDemande(texte: string | null | undefined): string[] {
  if (!texte) return [];
  const t = sansAccents(texte);
  const pris: { debut: number; fin: number; id: string }[] = [];
  for (const [re, id] of MOTIFS) {
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const debut = m.index, fin = m.index + m[0].length;
      if (!pris.some((p) => debut < p.fin && fin > p.debut)) pris.push({ debut, fin, id });
    }
  }
  const out: string[] = [];
  for (const p of pris.sort((a, b) => a.debut - b.debut)) if (!out.includes(p.id)) out.push(p.id);
  return out.slice(0, 4);
}

export const libelleStyleVariante = (id: string): string => (id === STYLE_AVANT ? 'telle que dessinée' : libelleStyleFacade(id));
export { styleDepuisTexte, STYLES_FACADE_KIT };
