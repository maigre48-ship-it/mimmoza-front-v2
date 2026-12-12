// src/spaces/copilot/rendu/coutTravauxBilan.ts
// =============================================================================
// BILAN-COUT-UI-1 (12/12/2026) — lecture, pour l'AFFICHAGE, des hypothèses de coût des travaux que l'outil
// `calculer_bilan_financier` renvoie quand l'interrupteur COPILOT_BILAN_HYPOTHESES_COUT est « actif »
// (CHIFFRAGE-1 : `data.cout_travaux`, voir supabase/functions/_shared/finance/hypothesesCout.ts).
//
// Règles (les mêmes que calendrierBilan.ts) :
//   · AUCUN calcul financier ici : montants, €/m², taux et écarts sont RECOPIÉS de la sortie du moteur ; ce module ne
//     fait que les mettre en forme (séparateurs, signe, unité) ;
//   · données absentes (interrupteur éteint) ou illisibles → `null` : la carte du bilan reste celle d'avant ;
//   · un élément facultatif illisible (aléas, écart) est omis, jamais deviné ;
//   · l'encart n'existe JAMAIS sans la mention « à valider » : celle du moteur, sinon MENTION_COUT_TRAVAUX ;
//   · SOURCES-BILAN-1 : la légende de la marque [H] est celle du moteur (`cout_travaux.legende_hypothese`), recopiée ;
//     le libellé de la marque n'est écrit qu'à UN endroit (MARQUE_H, supabase/functions/_shared/texte/client.ts).
// Module PUR (aucun réseau, aucune horloge, aucun DOM) : testé par node --test, imports relatifs.
// =============================================================================
import { eurosEntiers } from './calendrierBilan.ts';

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const nombre = (v: number, decimales: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimales }).format(v);

export const TITRE_COUT_TRAVAUX = 'Coût des travaux — hypothèses';
/** Même texte que MENTION_ECONOMISTE du moteur (hypothesesCout.ts) ; un test vérifie l'égalité. */
export const MENTION_COUT_TRAVAUX = 'Estimation — à valider par un économiste de la construction.';
/** Origine du coût, dite en clair d'après `cout_travaux.mode` (valeurs du moteur ; autre valeur → encart absent). */
export const ORIGINE_DU_COUT: Readonly<Record<string, string>> = {
  ratio_defaut: 'Ratio par défaut du moteur de bilan',
  ratio_donne: 'Coût au m² transmis',
  montant: 'Montant de travaux transmis',
  dpgf: 'Chiffrage par corps d’état (DPGF de la maquette)',
};
const PREFIXE_COEFFICIENT = 'Coefficient régional : ';
const DEBUT_PERIMETRE = 'À périmètre égal';

export interface LigneCout {
  readonly cle: 'base' | 'm2' | 'origine' | 'source' | 'coefficient' | 'aleas' | 'ecart';
  readonly libelle: string;
  /** Valeur écrite sur la carte. */
  readonly valeur: string;
  /** Nombre du moteur, tel quel (exports chiffrés) ; null pour un texte. */
  readonly nombre: number | null;
  readonly unite: string;
  readonly detail: string | null;
  /** Écart en pourcentage, écrit par le moteur (ligne « écart » seulement). */
  readonly part: string | null;
  /** true : texte long, écrit sous le libellé (pleine largeur) plutôt qu'à droite. */
  readonly long: boolean;
}
export interface CoutTravauxAffiche {
  readonly mode: string;
  /** true seulement pour le ratio par défaut du moteur (`mode: 'ratio_defaut'`). */
  readonly hypothese: boolean;
  readonly lignes: readonly LigneCout[];
  readonly mention: string;
  /** SOURCES-BILAN-1 : légende de la marque d'hypothèse ([H]) écrite par le moteur ; null si la sortie n'en porte pas. */
  readonly legende: string | null;
}

/** « +12 345 € » / « −152 930 € » / « 0 € » : signe écrit, montant du moteur. */
const eurosSignes = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${eurosEntiers(Math.abs(v))}`;
const pctSigne = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${nombre(Math.abs(v), 1)} %`;

/**
 * `data` de la sortie de `calculer_bilan_financier` → encart « Coût des travaux — hypothèses ».
 * `null` quand `cout_travaux` est absent ou illisible (interrupteur éteint) : carte d'avant.
 */
export function lireCoutTravauxBilan(data: unknown): CoutTravauxAffiche | null {
  const k = estObj(data) ? data.cout_travaux : null;
  if (!estObj(k)) return null;
  const mode = typeof k.mode === 'string' ? k.mode : '';
  const origine = Object.prototype.hasOwnProperty.call(ORIGINE_DU_COUT, mode) ? ORIGINE_DU_COUT[mode] : null;
  const source = texte(k.source, 600);
  if (!origine || !source || !fini(k.base_travaux_eur) || k.base_travaux_eur <= 0 || !fini(k.cout_eur_m2_sdp) || k.cout_eur_m2_sdp <= 0) return null;
  const hypothese = mode === 'ratio_defaut';
  const lignes: LigneCout[] = [
    { cle: 'base', libelle: 'Coût des travaux retenu', valeur: `${eurosEntiers(k.base_travaux_eur)} HT`, nombre: k.base_travaux_eur, unite: '€ HT', detail: 'hors aléas', part: null, long: false },
    { cle: 'm2', libelle: 'Soit, au m² de surface de plancher', valeur: `${nombre(k.cout_eur_m2_sdp, 0)} €/m² SDP`, nombre: k.cout_eur_m2_sdp, unite: '€/m² SDP', detail: null, part: null, long: false },
    { cle: 'origine', libelle: 'Origine du coût', valeur: origine, nombre: null, unite: '', detail: null, part: null, long: false },
    { cle: 'source', libelle: 'Source', valeur: source, nombre: null, unite: '', detail: null, part: null, long: true },
  ];
  const coef = texte(k.coefficient_regional, 600);
  if (coef) lignes.push({ cle: 'coefficient', libelle: 'Coefficient régional', valeur: coef.startsWith(PREFIXE_COEFFICIENT) ? coef.slice(PREFIXE_COEFFICIENT.length) : coef, nombre: null, unite: '', detail: null, part: null, long: true });
  const al = estObj(k.aleas) ? k.aleas : null;
  if (al) {
    const src = texte(al.source, 300);
    if (fini(al.pct) && al.pct >= 0) lignes.push({ cle: 'aleas', libelle: 'Aléas travaux', valeur: `${nombre(al.pct, 2)} %`, nombre: al.pct, unite: '%', detail: src, part: null, long: false });
    else if (src) lignes.push({ cle: 'aleas', libelle: 'Aléas travaux', valeur: src, nombre: null, unite: '', detail: null, part: null, long: true });
  }
  const e = estObj(k.ecart_avec_ratio) ? k.ecart_avec_ratio : null;
  const reference = e ? texte(e.reference, 200) : null;
  if (e && reference && fini(e.ecart_eur) && fini(e.ecart_pct) && fini(e.reference_eur) && fini(e.dpgf_eur)) {
    // Phrase « À périmètre égal… » du moteur, recopiée telle quelle (aucune soustraction ici).
    const perimetre = (Array.isArray(k.phrases) ? k.phrases : []).map((p) => texte(p, 600)).find((p) => p?.startsWith(DEBUT_PERIMETRE)) ?? null;
    lignes.push({
      cle: 'ecart', libelle: `Écart avec le ${reference}`, valeur: `${eurosSignes(e.ecart_eur)} (${pctSigne(e.ecart_pct)})`, nombre: e.ecart_eur, unite: '€',
      detail: `${reference.charAt(0).toUpperCase()}${reference.slice(1)} : ${eurosEntiers(e.reference_eur)} ; chiffrage retenu dans le bilan : ${eurosEntiers(e.dpgf_eur)} ; l’autre valeur n’est pas comptée.${perimetre ? ` ${perimetre}` : ''}`,
      part: pctSigne(e.ecart_pct), long: false,
    });
  }
  return { mode, hypothese, lignes, mention: texte(k.mention, 300) ?? MENTION_COUT_TRAVAUX, legende: texte(k.legende_hypothese, 300) };
}

/** Tableau pour les exports de la réponse (Word, Excel, PowerPoint) : mêmes valeurs que la carte. */
export function tableauCoutTravauxBilan(a: CoutTravauxAffiche): { readonly title: string; readonly columns: string[]; readonly rows: (string | number)[][] } {
  return {
    title: TITRE_COUT_TRAVAUX, columns: ['Élément', 'Valeur', 'Unité', 'Précision'],
    rows: [
      ...a.lignes.map((l): (string | number)[] => [l.libelle, l.nombre ?? l.valeur, l.unite, l.part ? `${l.part} — ${l.detail ?? ''}` : l.cle === 'origine' && a.hypothese ? 'hypothèse à confirmer' : l.detail ?? '']),
      ['Mention', a.mention, '', ''],
    ],
  };
}
