// supabase/functions/copilot-chat/agent/mission-m06-m13-robustes.ts
// =============================================================================
// FIABILITE-M06-M13-1 — « jamais rembourser quand on peut répondre prudemment » (mission à la carte, M06 et M13).
//
// Interrupteur COPILOT_MISSION_M06_M13_ROBUSTES=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume,
// secret individuel ou liste COPILOT_INTERRUPTEURS). Éteint : rien de ce module n'est atteint, la mission est identique
// à l'octet près.
//
// Exécutions réelles (base de production, 09/12 → 15/12/2026) et causes, voir docs/mon-petit-promoteur/FIABILITE-M06-M13-1.md :
//  · 15/12 15 h 15 (« 64065000AI0001, 64065000AI0002 ») — M06 remboursé « enveloppe constructible non calculée (règle de
//    hauteur relative à la voie…) ». Cause exacte : la synthèse n'a porté que sur AI0001 (66 m², bande de terrain) ; les
//    reculs (10 m) y plafonnent l'emprise à 0 m², donc surface de plancher 0. Le message citait un point « non pris en
//    compte » qui n'était PAS la cause. → `causePanneM06` dit la vraie règle limitante et propose l'unité foncière
//    (le regroupement des parcelles est fait par COPILOT_MISSION_MULTI_PARCELLES, allumé depuis : mission du soir livrée).
//  · 15/12 9 h 19 (« Ascain, parcelles AI0001 et AI0002 ») — M01 géocodé « Chemin des Parcelles, Aubigny-sur-Nère »
//    (corrigé par M01-COMMUNE-1), puis règlement non lu (« zone Ub non repérée ») → M06 remboursé sans question. Trou
//    restant aujourd'hui : quand M03 lit QUELQUES valeurs (recul, pleine terre…) mais ni hauteur ni emprise, M06 ne pose
//    pas la question de MISSION-M06-1 (réservée à « aucune règle chiffrée ») et tombe en panne. → `avecReglesPartiellesM06`
//    pose la même question (hauteur ET emprise déclarées, « je ne sais pas » possible), textes exacts.
//  · 09/12 (Saint-Cloud) — M13 remboursé « aucune vente d'appartement NEUF » : corrigé AVANT ce lot par le préalable
//    « élargir puis demander » et le repli ECLN (COPILOT_MISSION_REPLI_ECLN, allumé). Rejoué en test, sans code ici :
//    le prix de l'ancien décoté n'est PAS utilisé (décision d'Albé du 09/12 : jamais de coefficient « ancien + prime »).
//
// Jamais de chiffre inventé : aucune hauteur ni emprise n'est supposée ; si rien n'est calculable, la panne remboursée
// reste, avec sa cause exacte.
// =============================================================================

import { lireEnv, valeurInterrupteur, type Lire } from '../../_shared/config/interrupteurs.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
import { HAUTEUR_ETAGE_M } from '../../_shared/urbanisme/hauteurEtage.ts';
import { reglesDeclareesOuQuestion } from './mission-carte-saisie.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const textes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);
const m2 = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
const fr = (v: number) => String(v).replace('.', ',');
const sansPoint = (t: string) => t.trim().replace(/[.\s]+$/, '');

export const INTERRUPTEUR_M06_M13_ROBUSTES = 'COPILOT_MISSION_M06_M13_ROBUSTES';

/** Interrupteur de FIABILITE-M06-M13-1 (seule la valeur exacte « actif » l'allume). */
export function m06M13RobustesActif(lire?: Lire): boolean {
  return (lire ? valeurInterrupteur(lire, INTERRUPTEUR_M06_M13_ROBUSTES) : lireEnv(INTERRUPTEUR_M06_M13_ROBUSTES)) === 'actif';
}

/**
 * Raison exacte de la panne de M06 quand la synthèse d'urbanisme (données de M03) ne donne aucune surface de plancher
 * positive. Pur. Remplace, interrupteur allumé, « enveloppe constructible non calculée (…premier point non pris en
 * compte…) », qui citait un point secondaire comme cause. Le module reste remboursé : aucun programme n'est calculable.
 */
export function causePanneM06(u: Obj): string {
  const emp = nb(u.emprise_max_m2), h = nb(u.hauteur_max_m), nv = nb(u.niveaux), s = nb(u.surface_terrain_m2);
  const zone = typeof u.zone === 'string' && u.zone.trim() ? ` (zone ${u.zone.trim().slice(0, 40)})` : '';
  const manquants = textes(u.manquants).slice(0, 3);
  const nonPris = manquants.length ? ` Points non pris en compte par la synthèse (ils ne sont pas la cause) : ${manquants.map(sansPoint).join(' ; ')}.` : '';
  if (emp !== null && emp <= 0) {
    const regle = textes(u.limites).find((l) => /emprise b[âa]tie est plafonn[ée]e/i.test(l));
    return `aucune surface constructible sur le terrain étudié${s !== null ? ` (${m2(s)})` : ''}${zone} : l’emprise bâtie y est nulle — ${regle ? sansPoint(regle) : 'emprise plafond de 0 m²'}. Aucun programme n’est calculé. Si le projet réunit plusieurs parcelles, désignez-les toutes (unité foncière) : l’enveloppe sera recalculée sur l’ensemble.${nonPris}`;
  }
  if (emp !== null && h !== null && (nv === null || nv <= 0)) {
    return `hauteur maximale retenue (${fr(h)} m) inférieure à un niveau de ${fr(HAUTEUR_ETAGE_M)} m${zone} : aucun niveau entier, aucun programme calculé — à vérifier au règlement (point de mesure de la hauteur).${nonPris}`;
  }
  if (emp === null && h === null && !((nv ?? 0) > 0)) {
    return `ni hauteur maximale (ou nombre de niveaux) ni emprise au sol maximale lues dans le règlement${zone} : aucun programme calculé, aucune valeur n’est supposée.${nonPris}`;
  }
  if (emp === null) return `emprise au sol maximale non lue dans le règlement${zone} : aucun programme calculé, aucune emprise n’est supposée.${nonPris}`;
  if (h === null && !((nv ?? 0) > 0)) return `hauteur maximale (ou nombre de niveaux) non lue dans le règlement${zone} : aucun programme calculé, aucune hauteur n’est supposée.${nonPris}`;
  return `surface de plancher non calculée par la synthèse d’urbanisme${zone} (emprise plafond ${m2(emp)}${h !== null ? `, hauteur ${fr(h)} m` : ''}) : aucun programme calculé.${nonPris}`;
}

/**
 * Préalable de M06 enrichi (interrupteurs COPILOT_MISSION_M06_QUESTION ET COPILOT_MISSION_M06_M13_ROBUSTES) : quand le
 * préalable d'avant ne donne rien ET que M03 n'a lu ni emprise ni hauteur (ni niveaux) — alors qu'il a lu d'autres
 * valeurs, sans quoi la question de MISSION-M06-1 est déjà posée — M06 pose la même question (hauteur ET emprise
 * déclarées, ou « je ne sais pas ») au lieu de tomber en panne. Valeurs déclarées marquées « non vérifiées ».
 */
export function avecReglesPartiellesM06(base: Prealable): Prealable {
  return async (c) => {
    const r = await base(c);
    if (r !== undefined || !c.livres.has('M03')) return r;
    const u = obj(c.livres.get('M03')?.donnees);
    const sdp = nb(u.sdp_brute_m2);
    if ((sdp !== null && sdp > 0) || u.a_completer === true) return r;
    if (nb(u.emprise_max_m2) !== null || nb(u.hauteur_max_m) !== null || (nb(u.niveaux) ?? 0) > 0) return r;
    const manquants = textes(u.manquants).slice(0, 2).map(sansPoint);
    const motif = manquants.length ? `non lus : ${manquants.join(' ; ')}` : null;
    return reglesDeclareesOuQuestion(c, { ...u, ...(motif ? { motif_a_completer: motif } : {}) }, { partielle: true });
  };
}
