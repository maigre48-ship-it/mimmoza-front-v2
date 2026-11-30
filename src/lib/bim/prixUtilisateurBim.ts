// src/lib/bim/prixUtilisateurBim.ts — BIM-10 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// ÉDITEUR DE MES PRIX (logique PURE, testée) de l'écran « BIM & coût des travaux » : tableau ouvrage / unité / prix de
// la grille (fourchette) / mon prix / écart, bordereau exportable (CSV « ouvrage;unite;prix_ht »), remise à zéro.
// La grille de référence est PUBLIÉE par le Studio (même origine) à chaque chiffrage :
//   `mimmoza.bim.grille-prix.v1.<architectureId>` et `…dernier` = { format: 'mimmoza-grille-prix', version: 1, … }.
// Envoi au Studio : commande `bim-appliquer-prix` (prix = CSV ; préfixe `#remplacer` = remplace au lieu de fusionner,
// `#remplacer` seul = retour à la grille Mimmoza). Brouillon gardé par modèle : `mimmoza.bim.mes-prix.v1.<architectureId>`.
// ─────────────────────────────────────────────────────────────────────────────

export const CLE_GRILLE_PRIX_PREFIXE = 'mimmoza.bim.grille-prix.v1.';
export const cleGrillePrix = (architectureId: string): string => `${CLE_GRILLE_PRIX_PREFIXE}${architectureId}`;
export const CLE_GRILLE_PRIX_DERNIER = `${CLE_GRILLE_PRIX_PREFIXE}dernier`;
export const cleMesPrix = (architectureId: string): string => `mimmoza.bim.mes-prix.v1.${architectureId}`;
export const MARQUEUR_REMPLACER = '#remplacer';
const UNITES = ['U', 'ml', 'm2', 'm3', 'kg', 'ens', 'forfait'] as const;

export interface PrixGrille { readonly ouvrage: string; readonly unite: string; readonly prixHT: number; readonly fourchette: readonly [number, number] | null; readonly source: string | null }
export interface GrillePubliee { readonly architectureId: string; readonly empreinteChiffrage: string | null; readonly emisLe: string | null; readonly grille: readonly PrixGrille[]; readonly utilisateur: readonly MonPrix[] }
export interface MonPrix { readonly ouvrage: string; readonly unite: string; readonly prixHT: number }
export type MesPrix = Readonly<Record<string, MonPrix>>;

const fini = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const texte = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const OUVRAGE = /^[a-z0-9][a-z0-9._-]{0,79}$/;

function lireMonPrix(v: unknown): MonPrix | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const ouvrage = texte(o.ouvrage, 80), unite = texte(o.unite, 10), prix = fini(o.prixHT);
  if (!ouvrage || !OUVRAGE.test(ouvrage) || !unite || !(UNITES as readonly string[]).includes(unite) || prix === null || prix < 0 || prix > 1e7) return null;
  return { ouvrage, unite, prixHT: prix };
}

/** Lecture sans confiance de la grille publiée par le Studio. */
export function lireGrillePubliee(v: unknown): GrillePubliee | null {
  try { if (typeof v === 'string') v = JSON.parse(v); } catch { return null; }
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.format !== 'mimmoza-grille-prix' || o.version !== 1 || !Array.isArray(o.grille)) return null;
  const grille: PrixGrille[] = [];
  for (const g of o.grille.slice(0, 2000)) {
    const p = lireMonPrix(g);
    if (!p) continue;
    const f = (g as Record<string, unknown>).fourchette;
    const fourchette = Array.isArray(f) && f.length === 2 && fini(f[0]) !== null && fini(f[1]) !== null && (f[0] as number) <= (f[1] as number) ? [f[0] as number, f[1] as number] as const : null;
    grille.push({ ...p, fourchette, source: texte((g as Record<string, unknown>).source, 300) });
  }
  const utilisateur = Array.isArray(o.utilisateur) ? o.utilisateur.map(lireMonPrix).filter((x): x is MonPrix => !!x) : [];
  return { architectureId: texte(o.architectureId, 120) ?? '', empreinteChiffrage: texte(o.empreinteChiffrage, 120), emisLe: texte(o.emisLe, 40), grille, utilisateur };
}

export interface LigneEditeur {
  readonly ouvrage: string; readonly designation: string | null; readonly unite: string;
  readonly prixGrille: number | null; readonly fourchette: readonly [number, number] | null;
  readonly monPrix: number | null;
  /** (mon prix − grille) / grille ; null sans les deux. */
  readonly ecart: number | null;
  readonly horsFourchette: boolean;
  readonly utiliseDansLeChiffrage: boolean;
}

/** Lignes du tableau : ouvrages du chiffrage d'abord, puis le reste de la grille, puis mes prix hors grille. */
export function lignesEditeur(grille: readonly PrixGrille[], mes: MesPrix, chiffrage: readonly { ouvrage: string; designation: string }[] = []): LigneEditeur[] {
  const designations = new Map<string, string>();
  for (const l of chiffrage) if (!designations.has(l.ouvrage)) designations.set(l.ouvrage, l.designation);
  const parOuvrage = new Map(grille.map((g) => [g.ouvrage, g]));
  const ouvrages = new Set<string>([...designations.keys(), ...parOuvrage.keys(), ...Object.keys(mes)]);
  const lignes = [...ouvrages].map((ouvrage): LigneEditeur => {
    const g = parOuvrage.get(ouvrage) ?? null, m = mes[ouvrage] ?? null;
    const prixGrille = g?.prixHT ?? null, monPrix = m?.prixHT ?? null;
    const ecart = prixGrille && monPrix !== null ? (monPrix - prixGrille) / prixGrille : null;
    const f = g?.fourchette ?? null;
    return { ouvrage, designation: designations.get(ouvrage) ?? null, unite: m?.unite ?? g?.unite ?? 'U', prixGrille, fourchette: f, monPrix, ecart,
      horsFourchette: !!(f && monPrix !== null && (monPrix < f[0] || monPrix > f[1])), utiliseDansLeChiffrage: designations.has(ouvrage) };
  });
  return lignes.sort((a, b) => Number(b.utiliseDansLeChiffrage) - Number(a.utiliseDansLeChiffrage) || a.ouvrage.localeCompare(b.ouvrage));
}

/** Saisie d'une cellule « mon prix » (vide = retour à la grille). Refus motivé, jamais de valeur devinée. */
export function saisirPrix(mes: MesPrix, ouvrage: string, unite: string, saisie: string): { ok: true; mes: MesPrix } | { ok: false; erreur: string } {
  if (!OUVRAGE.test(ouvrage)) return { ok: false, erreur: `ouvrage « ${ouvrage.slice(0, 40)} » invalide` };
  if (!(UNITES as readonly string[]).includes(unite)) return { ok: false, erreur: `unité « ${unite} » inconnue` };
  const t = saisie.trim().replace(/\s|€/g, '').replace(',', '.');
  if (t === '') { const reste: Record<string, MonPrix> = { ...mes }; delete reste[ouvrage]; return { ok: true, mes: reste }; }
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 1e7) return { ok: false, erreur: `prix « ${saisie.slice(0, 20)} » invalide (nombre en € HT)` };
  return { ok: true, mes: { ...mes, [ouvrage]: { ouvrage, unite, prixHT: Math.round(n * 100) / 100 } } };
}

/** Bordereau exportable (CSV relu par l'import du site et par le Studio). */
export function bordereauCsv(mes: MesPrix): string {
  const l = Object.values(mes).sort((a, b) => a.ouvrage.localeCompare(b.ouvrage));
  return ['ouvrage;unite;prix_ht', ...l.map((p) => `${p.ouvrage};${p.unite};${String(p.prixHT).replace('.', ',')}`)].join('\n');
}

/** Corps du paramètre `prix` de `bim-appliquer-prix` : remplace les prix du Studio par CEUX-CI (vide = grille Mimmoza). */
export function prixPourStudio(mes: MesPrix): string {
  const l = Object.values(mes).sort((a, b) => a.ouvrage.localeCompare(b.ouvrage)).map((p) => `${p.ouvrage};${p.unite};${p.prixHT}`);
  return [MARQUEUR_REMPLACER, ...l].join('\n');
}

export function mesPrixDepuisListe(l: readonly MonPrix[]): MesPrix {
  const out: Record<string, MonPrix> = {};
  for (const p of l) out[p.ouvrage] = p;
  return out;
}
export function lireMesPrix(s: { getItem(k: string): string | null } | null, architectureId: string): MesPrix | null {
  try {
    const v = JSON.parse(s?.getItem(cleMesPrix(architectureId)) ?? 'null');
    if (!v || typeof v !== 'object') return null;
    return mesPrixDepuisListe(Object.values(v).map(lireMonPrix).filter((x): x is MonPrix => !!x));
  } catch { return null; }
}
export function ecrireMesPrix(s: { setItem(k: string, v: string): void } | null, architectureId: string, mes: MesPrix): void {
  try { s?.setItem(cleMesPrix(architectureId), JSON.stringify(mes)); } catch { /* stockage plein */ }
}
