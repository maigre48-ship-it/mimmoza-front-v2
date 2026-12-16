// src/spaces/copilot/rendu/export/recalculBilanBanque.ts
// =============================================================================
// BANQUE-GFA-CHAT-1 — « Recalculer le bilan avec ces valeurs » (formulaire « Compléter le dossier banque »).
// Règle du produit : UN SEUL moteur de bilan (supabase/functions/_shared/finance, outil calculer_bilan_financier du chat),
// jamais de second calcul dans le navigateur. Ce module ne calcule donc RIEN : il rédige, à partir des valeurs DÉCLARÉES
// (piecesDeclarees.ts), le message que l'utilisateur relit puis envoie lui-même à l'assistant pour qu'il relance le bilan
// avec ces valeurs (entrées du moteur : fonds_propres_eur, garantie_financiere_achevement_eur ou _pct_ca_ht,
// commission_engagement_pct + plafond_credit_eur, frais_bancaires_eur, frais_structure_eur, frais_structure_pct_ca_ht).
// Seules les valeurs renseignées sont citées, telles que saisies (aucun arrondi, aucune conversion). Une valeur ambiguë
// n'est pas transmise et le motif est dit (GFA en € ET en % du CA HT ; ancienne saisie en % du CA TTC ; commission sans
// crédit sollicité). Le dossier reprend ensuite naturellement la nouvelle sortie de l'outil (donneesProjet.ts).
// Module PUR.
// =============================================================================
import { grouper } from './documentExport.ts';
import type { PiecesDeclarees } from './piecesDeclarees.ts';

/** Nombre à la française SANS arrondi (« 1 250 000 », « 1,25 ») : la valeur transmise est exactement celle saisie. */
export function nombreExact(n: number): string {
  const dec = (String(n).split('.')[1] ?? '').length;
  return grouper(n, Math.min(dec, 10));
}
const euros = (n: number) => `${nombreExact(n)} €`;
const pourcent = (n: number) => `${nombreExact(n)} %`;
const fini = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Une valeur reprise dans le message (clé de la pièce déclarée → texte). */
export interface ValeurRecalcul { readonly cle: string; readonly texte: string }
export interface MessageRecalculBilan {
  /** Message à placer dans la zone de saisie du chat ; null : aucune valeur à reprendre. */
  readonly texte: string | null;
  readonly valeurs: readonly ValeurRecalcul[];
  /** Valeurs déclarées NON transmises, avec le motif (à corriger dans le formulaire). */
  readonly ecartees: readonly string[];
}

/** Libellé du bouton (formulaire). */
export const LIB_BOUTON_RECALCUL = 'Recalculer le bilan avec ces valeurs';

/** Valeurs déclarées reprises dans le message, dans l'ordre du formulaire. Pure. */
export function valeursPourRecalcul(p: PiecesDeclarees | null | undefined): { valeurs: ValeurRecalcul[]; ecartees: string[] } {
  const valeurs: ValeurRecalcul[] = [];
  const ecartees: string[] = [];
  if (!p) return { valeurs, ecartees };
  if (fini(p.apportFondsPropres)) valeurs.push({ cle: 'apportFondsPropres', texte: `apport en fonds propres : ${euros(p.apportFondsPropres)}` });
  // GFA : une seule forme (le moteur refuse les deux) ; l'ancienne saisie en % du CA TTC n'est jamais convertie.
  if (fini(p.gfaCoutEur) && fini(p.gfaCoutPctCaHt)) {
    ecartees.push('garantie financière d’achèvement : coût déclaré à la fois en € et en % du CA HT — gardez une seule forme dans le formulaire');
  } else if (fini(p.gfaCoutEur)) valeurs.push({ cle: 'gfaCoutEur', texte: `garantie financière d’achèvement : ${euros(p.gfaCoutEur)} (montant total)` });
  else if (fini(p.gfaCoutPctCaHt)) valeurs.push({ cle: 'gfaCoutPctCaHt', texte: `garantie financière d’achèvement : ${pourcent(p.gfaCoutPctCaHt)} du CA HT` });
  else if (fini(p.gfaCoutPct)) ecartees.push(`garantie financière d’achèvement : ancienne saisie en % du CA TTC (${pourcent(p.gfaCoutPct)}) — à ressaisir en % du CA HT ou en €`);
  // Commission d'engagement : assise sur le plafond du crédit = crédit sollicité déclaré.
  if (fini(p.creditCommissionPct)) {
    if (fini(p.creditSollicite)) {
      valeurs.push({ cle: 'creditCommissionPct', texte: `commission d’engagement : ${pourcent(p.creditCommissionPct)} du plafond du crédit, plafond du crédit : ${euros(p.creditSollicite)} (crédit sollicité)` });
    } else ecartees.push('commission d’engagement : montant du crédit sollicité non renseigné (plafond sur lequel elle porte)');
  }
  if (fini(p.creditFraisBancairesEur)) valeurs.push({ cle: 'creditFraisBancairesEur', texte: `frais bancaires (dossier, garanties) : ${euros(p.creditFraisBancairesEur)} HT au total` });
  if (fini(p.fraisStructureEur)) valeurs.push({ cle: 'fraisStructureEur', texte: `frais de structure : forfait de ${euros(p.fraisStructureEur)} HT` });
  if (fini(p.fraisStructurePctCaHt)) valeurs.push({ cle: 'fraisStructurePctCaHt', texte: `frais de structure : ${pourcent(p.fraisStructurePctCaHt)} du CA HT${fini(p.fraisStructureEur) ? ' (en plus du forfait)' : ''}` });
  return { valeurs, ecartees };
}

/**
 * Message préparé pour le chat (jamais envoyé automatiquement). Il demande à l'assistant de relancer calculer_bilan_financier
 * en conservant les autres données du dernier bilan, avec les seules valeurs déclarées, sans en ajouter ni les modifier.
 * Pure.
 */
export function messageRecalculBilan(p: PiecesDeclarees | null | undefined): MessageRecalculBilan {
  const { valeurs, ecartees } = valeursPourRecalcul(p);
  if (!valeurs.length) return { texte: null, valeurs, ecartees };
  const texte = [
    'Relance le calcul du bilan de ce projet (calculer_bilan_financier) en conservant toutes les autres données du dernier bilan, avec ces valeurs que je déclare pour le dossier banque :',
    ...valeurs.map((v, i) => `- ${v.texte}${i === valeurs.length - 1 ? '.' : ' ;'}`),
    'Reprends ces valeurs telles quelles, sans en ajouter d’autres.',
  ].join('\n');
  return { texte, valeurs, ecartees };
}

/* ───────────────────────── Valeurs déjà reprises par le dernier bilan ───────────────────────── */

/** Pièce déclarée → entrée(s) de l'outil de bilan (mêmes unités). */
const CORRESPONDANCES: readonly { readonly cle: keyof PiecesDeclarees; readonly entrees: readonly (readonly [string, keyof PiecesDeclarees])[]; readonly libelle: string }[] = [
  { cle: 'apportFondsPropres', entrees: [['fonds_propres_eur', 'apportFondsPropres']], libelle: 'apport en fonds propres' },
  { cle: 'gfaCoutEur', entrees: [['garantie_financiere_achevement_eur', 'gfaCoutEur']], libelle: 'coût de la garantie financière d’achèvement' },
  { cle: 'gfaCoutPctCaHt', entrees: [['garantie_financiere_achevement_pct_ca_ht', 'gfaCoutPctCaHt']], libelle: 'coût de la garantie financière d’achèvement' },
  { cle: 'creditCommissionPct', entrees: [['commission_engagement_pct', 'creditCommissionPct'], ['plafond_credit_eur', 'creditSollicite']], libelle: 'commission d’engagement' },
  { cle: 'creditFraisBancairesEur', entrees: [['frais_bancaires_eur', 'creditFraisBancairesEur']], libelle: 'frais bancaires' },
  { cle: 'fraisStructureEur', entrees: [['frais_structure_eur', 'fraisStructureEur']], libelle: 'frais de structure (forfait)' },
  { cle: 'fraisStructurePctCaHt', entrees: [['frais_structure_pct_ca_ht', 'fraisStructurePctCaHt']], libelle: 'frais de structure (% du CA HT)' },
];

/**
 * Valeurs DÉCLARÉES que les données d'entrée du dernier bilan calculé (`data.chiffres_entree` de l'outil) portent à
 * l'identique : l'utilisateur a relancé le bilan avec elles. Comparaison stricte (aucune tolérance, aucun calcul).
 * `parmi` : limite aux champs donnés (ex. montants de l'annexe A). Pure.
 */
export function valeursDejaAuBilan(
  p: PiecesDeclarees | null | undefined, chiffresEntree: Readonly<Record<string, unknown>> | null | undefined, parmi: ReadonlySet<string> | null = null,
): { cles: string[]; libelles: string[] } {
  const cles: string[] = [];
  const libelles: string[] = [];
  if (!p || !chiffresEntree) return { cles, libelles };
  for (const c of CORRESPONDANCES) {
    if (!fini(p[c.cle]) || (parmi && !parmi.has(c.cle))) continue;
    if (c.entrees.every(([entree, champ]) => fini(p[champ]) && chiffresEntree[entree] === p[champ])) {
      cles.push(c.cle);
      if (!libelles.includes(c.libelle)) libelles.push(c.libelle);
    }
  }
  return { cles, libelles };
}

/* ───────────────────────── Pont vers la zone de saisie du chat ───────────────────────── */

/** Événement écouté par la page du chat (MimmozIAPage.tsx) : place un texte dans la zone de saisie, SANS l'envoyer. */
export const EVENEMENT_PREREMPLIR_SAISIE = 'mimmoza:preremplir-saisie';
export interface DemandePreremplissage { readonly texte: string; recu: boolean }

/** Brouillon après ajout du message : remplace un brouillon vide, sinon s'ajoute à la suite (rien n'est effacé). Pure. */
export function brouillonAvecMessage(brouillon: string, message: string): string {
  return brouillon.trim() ? `${brouillon.replace(/\s+$/, '')}\n\n${message}` : message;
}

/** Demande le préremplissage ; true si la page du chat l'a reçu (sinon l'appelant affiche le texte à copier). */
export function demanderPreremplissage(texte: string, cible: Pick<EventTarget, 'dispatchEvent'> | null = typeof window === 'undefined' ? null : window): boolean {
  if (!cible || typeof CustomEvent === 'undefined') return false;
  const detail: DemandePreremplissage = { texte, recu: false };
  cible.dispatchEvent(new CustomEvent<DemandePreremplissage>(EVENEMENT_PREREMPLIR_SAISIE, { detail }));
  return detail.recu;
}
