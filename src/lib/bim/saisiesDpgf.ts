// src/lib/bim/saisiesDpgf.ts — C2-BIM-CHIFFRAGE-2 (03/12/2026)
// ─────────────────────────────────────────────────────────────────────────────
// SAISIES DE L'UTILISATEUR DANS LA DPGF (logique PURE, testée) de l'écran « BIM & coût des travaux ».
//   · seules les lignes « prix à renseigner » / « quantité et prix à renseigner » (ou déjà complétées par une saisie)
//     se saisissent ici ; une ligne chiffrée par le modèle se change dans « Vos prix » (le modèle est rechiffré) ;
//   · chaque saisie est DATÉE (AAAA-MM-JJ, fournie par l'appelant : la fonction reste pure) ; provenance « utilisateur » ;
//   · refus EXPLIQUÉ en français (nombre illisible, négatif, nul, trop grand, quantité mesurée, unité inconnue) :
//     rien n'est deviné, rien n'est mis à 0 ;
//   · persistance : le stockage du navigateur déjà utilisé par « Vos prix » (localStorage), clé par modèle
//     `mimmoza.bim.saisies-dpgf.v1.<architectureId>` — aucune table, aucune migration ;
//   · dpgfAvecSaisies : n'applique que les saisies qui visent une ligne à renseigner du chiffrage COURANT ; les autres
//     (version précédente du modèle) sont gardées en mémoire mais comptées à part et DITES.
// ─────────────────────────────────────────────────────────────────────────────

import { construireDpgf, PRIX_SAISI_MAX, QUANTITE_SAISIE_MAX, UNITES_DPGF, type Dpgf, type LigneDpgf, type PrixGrilleSource, type SaisieDpgf } from './dpgf.ts';
import type { Chiffrage, Quantitatif, Unite } from './contratChiffrage.ts';

export const cleSaisiesDpgf = (architectureId: string): string => `mimmoza.bim.saisies-dpgf.v1.${architectureId}`;
export const MAX_SAISIES_DPGF = 2000;

export interface SaisieDateeDpgf extends SaisieDpgf { readonly le: string }
export type SaisiesDpgf = Readonly<Record<string, SaisieDateeDpgf>>;
export type ChampSaisieDpgf = 'prix' | 'quantite' | 'unite';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,159}$/;
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Lecture sans confiance du brouillon gardé dans le navigateur. */
export function lireSaisiesDpgf(s: { getItem(k: string): string | null } | null, architectureId: string): SaisiesDpgf {
  let v: unknown;
  try { v = JSON.parse(s?.getItem(cleSaisiesDpgf(architectureId)) ?? 'null'); } catch { return {}; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, SaisieDateeDpgf> = {};
  for (const [id, x] of Object.entries(v as Record<string, unknown>).slice(0, MAX_SAISIES_DPGF)) {
    if (!ID.test(id) || !x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (typeof o.le !== 'string' || !DATE.test(o.le)) continue;
    const prix = fini(o.prixUnitaireHT) && o.prixUnitaireHT > 0 && o.prixUnitaireHT <= PRIX_SAISI_MAX ? o.prixUnitaireHT : undefined;
    const quantite = fini(o.quantite) && o.quantite > 0 && o.quantite <= QUANTITE_SAISIE_MAX ? o.quantite : undefined;
    const unite = typeof o.unite === 'string' && (UNITES_DPGF as readonly string[]).includes(o.unite) ? o.unite as Unite : undefined;
    if (prix === undefined && quantite === undefined && unite === undefined) continue;
    out[id] = { le: o.le, ...(prix !== undefined ? { prixUnitaireHT: prix } : {}), ...(quantite !== undefined ? { quantite } : {}), ...(unite ? { unite } : {}) };
  }
  return out;
}

export function ecrireSaisiesDpgf(s: { setItem(k: string, v: string): void } | null, architectureId: string, saisies: SaisiesDpgf): void {
  try { s?.setItem(cleSaisiesDpgf(architectureId), JSON.stringify(saisies)); } catch { /* stockage plein ou interdit : la saisie reste à l'écran */ }
}

/** Nombre écrit à la française (« 1 234,50 », « 45 € ») ; '' → null (case vidée). */
export function lireNombreFr(texte: string): { ok: true; valeur: number | null } | { ok: false } {
  const t = texte.trim().replace(/[\s  €]/g, '').replace(',', '.');
  if (t === '') return { ok: true, valeur: null };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false };
  return { ok: true, valeur: Number(t) };
}

/** Une ligne se saisit ici si elle est à renseigner, ou si elle a été complétée par une saisie de la DPGF. */
export function ligneSaisissable(l: Pick<LigneDpgf, 'id' | 'statut'>, saisies: SaisiesDpgf): boolean {
  return l.statut !== 'chiffree' || saisies[l.id] !== undefined;
}

export type ResultatSaisieDpgf = { ok: true; saisies: SaisiesDpgf } | { ok: false; erreur: string };

/**
 * Saisie d'une cellule de la DPGF. `aujourdhui` = AAAA-MM-JJ (date de la saisie). Vider la case retire la valeur saisie.
 * Refus motivé, en français ; les saisies ne changent pas en cas de refus.
 */
export function saisirDpgf(
  saisies: SaisiesDpgf, ligne: Pick<LigneDpgf, 'id' | 'statut' | 'designation' | 'unite' | 'quantite' | 'sourceQuantite'>,
  champ: ChampSaisieDpgf, texte: string, aujourdhui: string,
): ResultatSaisieDpgf {
  const nom = `« ${ligne.designation} »`;
  if (!DATE.test(aujourdhui)) return { ok: false, erreur: 'date de saisie illisible : rechargez la page puis recommencez' };
  if (!ID.test(ligne.id)) return { ok: false, erreur: `la ligne ${nom} n’a pas d’identifiant utilisable : la saisie n’est pas possible` };
  if (!ligneSaisissable(ligne, saisies)) {
    return { ok: false, erreur: `la ligne ${nom} est déjà chiffrée par le modèle : pour changer son prix, utilisez « Vos prix » (le modèle sera rechiffré)` };
  }
  const avant: Record<string, unknown> = { ...(saisies[ligne.id] ?? {}) };
  delete avant.le;
  if (champ === 'unite') {
    const u = texte.trim();
    if (u === '') delete avant.unite;
    else if (!(UNITES_DPGF as readonly string[]).includes(u)) return { ok: false, erreur: `unité « ${u.slice(0, 12)} » inconnue (U, ml, m², m³, kg, ens ou forfait)` };
    else if (ligne.unite !== null && saisies[ligne.id]?.unite === undefined && ligne.unite !== u) return { ok: false, erreur: `l’unité de la ligne ${nom} vient du métré de la maquette (${ligne.unite}) : elle ne se change pas ici` };
    else avant.unite = u;
  } else {
    const n = lireNombreFr(texte);
    const quoi = champ === 'prix' ? 'Le prix unitaire' : 'La quantité';
    if (!n.ok) return { ok: false, erreur: `${quoi} « ${texte.trim().slice(0, 20)} » n’est pas un nombre (exemple : ${champ === 'prix' ? '1 250,50' : '12,5'})` };
    const v = n.valeur;
    const cle = champ === 'prix' ? 'prixUnitaireHT' : 'quantite';
    if (champ === 'quantite' && ligne.sourceQuantite === 'mesure' && ligne.quantite !== null) {
      return { ok: false, erreur: `la quantité de la ligne ${nom} est mesurée sur la maquette : elle ne se change pas ici` };
    }
    // C2-BIM-CHIFFRAGE-3 : une quantité ESTIMÉE par le métré de la maquette (règle dite) ne se change pas ici non plus —
    // on la corrige dans le modèle, qui est rechiffré ; seule une quantité déjà saisie dans la DPGF reste modifiable.
    if (champ === 'quantite' && ligne.sourceQuantite === 'estime' && ligne.quantite !== null && saisies[ligne.id]?.quantite === undefined) {
      return { ok: false, erreur: `la quantité de la ligne ${nom} vient du métré de la maquette (estimée, règle dite) : elle ne se change pas ici — corrigez le modèle dans le Studio puis rechiffrez` };
    }
    if (v === null) delete avant[cle];
    else if (v < 0) return { ok: false, erreur: `${quoi} ne peut pas être ${champ === 'quantite' ? 'négative' : 'négatif'}` };
    else if (v === 0) return { ok: false, erreur: `${quoi} ne peut pas être ${champ === 'quantite' ? 'nulle' : 'nul'} : laissez la case vide tant que ${champ === 'prix' ? 'le prix n’est pas connu' : 'la quantité n’est pas connue'}` };
    else if (v > (champ === 'prix' ? PRIX_SAISI_MAX : QUANTITE_SAISIE_MAX)) return { ok: false, erreur: `${quoi} dépasse ${(champ === 'prix' ? PRIX_SAISI_MAX : QUANTITE_SAISIE_MAX).toLocaleString('fr-FR')} : vérifiez l’unité et la saisie` };
    else avant[cle] = champ === 'prix' ? Math.round(v * 100) / 100 : Math.round(v * 1000) / 1000;
  }
  const reste: Record<string, SaisieDateeDpgf> = { ...saisies };
  if (Object.keys(avant).length === 0) delete reste[ligne.id];
  else reste[ligne.id] = { ...(avant as SaisieDpgf), le: aujourdhui };
  if (Object.keys(reste).length > MAX_SAISIES_DPGF) return { ok: false, erreur: `trop de saisies (plus de ${MAX_SAISIES_DPGF})` };
  return { ok: true, saisies: reste };
}

export interface DpgfAvecSaisies {
  readonly dpgf: Dpgf;
  /** Saisies gardées qui ne visent aucune ligne à renseigner du chiffrage courant (autre version du modèle). */
  readonly orphelines: readonly string[];
}

/** DPGF du chiffrage courant avec les saisies qui le concernent (les autres sont comptées, pas appliquées). */
export function dpgfAvecSaisies(c: Chiffrage, o: { grille?: readonly PrixGrilleSource[] | null; saisies?: SaisiesDpgf | null; quantitatif?: Quantitatif | null } = {}): DpgfAvecSaisies {
  // C2-BIM-CHIFFRAGE-3 : quantitatif reçu du Studio (quantité, unité et source des lignes sans prix) ; absent → comme avant.
  const q = o.quantitatif ?? null;
  const base = construireDpgf(c, { grille: o.grille ?? null, quantitatif: q });
  const cibles = new Set(base.lots.flatMap((l) => l.lignes.filter((x) => x.statut !== 'chiffree').map((x) => x.id)));
  const appliquees: Record<string, SaisieDateeDpgf> = {};
  const orphelines: string[] = [];
  for (const [id, s] of Object.entries(o.saisies ?? {})) (cibles.has(id) ? (appliquees[id] = s) : orphelines.push(id));
  if (Object.keys(appliquees).length === 0) return { dpgf: base, orphelines };
  return { dpgf: construireDpgf(c, { grille: o.grille ?? null, saisies: appliquees, quantitatif: q }), orphelines };
}
