// src/spaces/copilot/studio3d/bim/dpgfPresentation.ts — C2-BIM-CHIFFRAGE-2 (03/12/2026)
// =============================================================================
// PRÉSENTATION de la DPGF à l'écran (fonctions PURES, testées) : textes du tableau par lot, des totaux, de la sélection
// de lots de la maquette, nom du fichier CSV. Une ligne à renseigner s'affiche « à renseigner », JAMAIS « 0 € » ;
// un total qui ne compte pas toutes les lignes est dit « partiel ».
// =============================================================================
import { LIBELLES_PROVENANCE_PRIX, LIBELLES_SOURCE_QUANTITE, LIBELLES_STATUT, type Dpgf, type LigneDpgf, type LotDpgf } from '../../../../lib/bim/dpgf';
import { ligneSaisissable, type SaisiesDpgf } from '../../../../lib/bim/saisiesDpgf';
import type { CodeLot, Unite } from '../../../../lib/bim/contratChiffrage';

export const A_RENSEIGNER = 'à renseigner';

const ESPACES = /[  ]/g;
/** Montant en euros, 2 décimales, espaces ordinaires (lisible et stable d'un navigateur à l'autre). */
export const eur2 = (x: number): string => `${x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(ESPACES, ' ')} €`;
export const nbFr = (x: number, max = 3): string => x.toLocaleString('fr-FR', { maximumFractionDigits: max }).replace(ESPACES, ' ');
export const uniteTexte = (u: Unite | string | null): string => (u === null ? '' : u === 'm2' ? 'm²' : u === 'm3' ? 'm³' : u);
const pluriel = (n: number, un: string, plusieurs: string): string => `${n} ${n > 1 ? plusieurs : un}`;

export interface VueLigneDpgf {
  readonly id: string;
  readonly numero: string;
  readonly designation: string;
  readonly quantite: string;
  readonly origineQuantite: string;
  readonly prixUnitaire: string;
  readonly provenancePrix: string;
  readonly sourcePrix: string;
  readonly montant: string;
  readonly statut: string;
  readonly aRenseigner: boolean;
  /** Complétée par une saisie de l'utilisateur dans la DPGF (modifiable, effaçable). */
  readonly saisie: boolean;
  readonly motif: string | null;
  /** Valeurs brutes pour les cases de saisie (format français, sans séparateur de milliers ; '' = vide). */
  readonly valeurPrix: string;
  readonly valeurQuantite: string;
  readonly unite: Unite | null;
  /** Cases de saisie à proposer sur la ligne. */
  readonly champs: { readonly prix: boolean; readonly quantite: boolean; readonly unite: boolean };
  /** C2-BIM-CHIFFRAGE-3 : règle de calcul de la quantité venue du métré, sur une ligne à renseigner (sinon null). */
  readonly regleQuantite: string | null;
}

/** C2-BIM-CHIFFRAGE-3 : quantité donnée par le métré de la maquette (mesurée ou estimée), pas par une saisie. */
const quantiteDuModele = (l: LigneDpgf, s: SaisiesDpgf[string] | undefined): boolean =>
  (l.sourceQuantite === 'mesure' || l.sourceQuantite === 'estime') && l.quantite !== null && s?.quantite === undefined;
/** INTEGRATION-11 (D7, décision d'Albé du 07/12) : seule une quantité MESURÉE sur la maquette est verrouillée ; une
 * quantité ESTIMÉE (règle dite) garde sa case de saisie (datée), sa règle restant affichée tant qu'elle n'est pas changée. */
const quantiteVerrouillee = (l: LigneDpgf, s: SaisiesDpgf[string] | undefined): boolean =>
  l.sourceQuantite === 'mesure' && l.quantite !== null && s?.quantite === undefined;

export function vueLigneDpgf(l: LigneDpgf, saisies: SaisiesDpgf = {}): VueLigneDpgf {
  const saisissable = ligneSaisissable(l, saisies);
  const s = saisies[l.id];
  return {
    id: l.id, numero: l.numero, designation: l.designation,
    quantite: l.quantite === null ? A_RENSEIGNER : `${nbFr(l.quantite)}${l.unite ? ` ${uniteTexte(l.unite)}` : ''}`,
    origineQuantite: l.sourceQuantite ? LIBELLES_SOURCE_QUANTITE[l.sourceQuantite] : 'quantité inconnue du modèle',
    prixUnitaire: l.prixUnitaireHT === null ? A_RENSEIGNER : `${eur2(l.prixUnitaireHT)}${l.unite ? ` / ${uniteTexte(l.unite)}` : ''}`,
    provenancePrix: l.provenancePrix ? LIBELLES_PROVENANCE_PRIX[l.provenancePrix] : 'aucun prix connu',
    sourcePrix: l.sourcePrix,
    montant: l.montantHT === null ? A_RENSEIGNER : eur2(l.montantHT),
    statut: l.statut === 'chiffree' && s ? 'complétée par vous' : LIBELLES_STATUT[l.statut],
    valeurPrix: l.prixUnitaireHT === null ? '' : String(l.prixUnitaireHT).replace('.', ','),
    valeurQuantite: l.quantite === null ? '' : String(l.quantite).replace('.', ','),
    unite: l.unite,
    aRenseigner: l.statut !== 'chiffree', saisie: !!s && l.statut === 'chiffree', motif: l.motif,
    champs: {
      prix: saisissable,
      // C2-BIM-CHIFFRAGE-3 : quantité et unité du métré affichées avec leur source ; INTEGRATION-11 (D7) : la quantité
      // estimée reste saisissable, la mesurée non ; l'unité du métré ne se change pas.
      quantite: saisissable && !quantiteVerrouillee(l, s),
      unite: saisissable && (l.unite === null || s?.unite !== undefined),
    },
    regleQuantite: l.statut !== 'chiffree' && quantiteDuModele(l, s) && l.regle ? l.regle : null,
  };
}

export interface VueLotDpgf {
  readonly code: CodeLot;
  readonly titre: string;
  readonly sousTotal: string;
  readonly resume: string;
  readonly lignesARenseigner: number;
  readonly lignes: readonly VueLigneDpgf[];
}

export function vueLotDpgf(l: LotDpgf, saisies: SaisiesDpgf = {}): VueLotDpgf {
  const chiffrees = l.lignes.length - l.lignesARenseigner;
  return {
    code: l.code, titre: `${l.code} · ${l.libelle}`,
    sousTotal: chiffrees === 0 ? A_RENSEIGNER : `${eur2(l.sousTotalHT)}${l.lignesARenseigner ? ' (partiel)' : ''}`,
    resume: `${pluriel(l.lignes.length, 'ligne', 'lignes')}${l.lignesARenseigner ? ` dont ${l.lignesARenseigner} à renseigner` : ''}`,
    lignesARenseigner: l.lignesARenseigner, lignes: l.lignes.map((x) => vueLigneDpgf(x, saisies)),
  };
}

export interface VueTotauxDpgf {
  readonly lignes: readonly { readonly libelle: string; readonly montant: string; readonly fort?: boolean }[];
  /** Texte d'alerte quand le total est partiel ; null quand toutes les lignes sont chiffrées. */
  readonly alertePartiel: string | null;
}

export function vueTotauxDpgf(d: Dpgf): VueTotauxDpgf {
  const p = d.complet ? '' : ' (partiel)';
  return {
    lignes: [
      { libelle: `Total HT${p}`, montant: eur2(d.totalHT), fort: true },
      { libelle: `Aléas et imprévus ${nbFr(d.aleas.taux * 100, 1)} %`, montant: eur2(d.aleas.montantHT) },
      { libelle: `Total HT avec aléas${p}`, montant: eur2(d.totalAvecAleasHT) },
      { libelle: `TVA ${nbFr(d.tauxTVA * 100, 1)} %`, montant: eur2(d.montantTVA) },
      { libelle: `Total TTC${p}`, montant: eur2(d.totalTTC), fort: true },
    ],
    alertePartiel: d.complet ? null
      : `Total partiel : ${pluriel(d.lignesARenseigner, 'ligne à renseigner n’est pas comptée', 'lignes à renseigner ne sont pas comptées')} — le coût réel des travaux est plus élevé. Saisissez leur prix (et leur quantité si elle manque) ou faites-les chiffrer par vos entreprises.`,
  };
}

export interface SelectionDpgf {
  readonly montantHT: number;
  readonly partiel: boolean;
  readonly texte: string;
}

/** Montant des lots sélectionnés sur la maquette, d'après la DPGF (saisies comprises). */
export function selectionDpgf(d: Dpgf, lots: readonly CodeLot[]): SelectionDpgf {
  const choisis = lots.length ? d.lots.filter((l) => lots.includes(l.code)) : d.lots;
  const montantC = choisis.reduce((s, l) => s + Math.round(l.sousTotalHT * 100), 0);
  const aRenseigner = choisis.reduce((s, l) => s + l.lignesARenseigner, 0);
  const absents = lots.filter((c) => !d.lots.some((l) => l.code === c));
  const quoi = lots.length ? `Sélection : ${lots.length > 1 ? 'lots' : 'lot'} ${lots.join(', ')}` : 'Tous les lots';
  const morceaux = [`${quoi} — ${eur2(montantC / 100)} HT (montants de la DPGF)`];
  if (aRenseigner) morceaux.push(`total partiel : ${pluriel(aRenseigner, 'ligne à renseigner non comptée', 'lignes à renseigner non comptées')}`);
  if (absents.length) morceaux.push(`${absents.length > 1 ? 'lots' : 'lot'} ${absents.join(', ')} sans ligne dans la DPGF (non chiffré${absents.length > 1 ? 's' : ''})`);
  return { montantHT: montantC / 100, partiel: aRenseigner > 0, texte: morceaux.join(' · ') };
}

/**
 * C2-BIM-CHIFFRAGE-3 : note de la DPGF quand le quantitatif du Studio est arrivé avec le chiffrage (null sinon : rien ne
 * change à l'écran). `ecartees` = lignes du métré reçues invalides, écartées.
 */
export function noteQuantitatif(recu: boolean, ecartees = 0): string | null {
  if (!recu) return null;
  const base = 'Quantités et unités des lignes à renseigner : métré de la maquette, avec leur source — une quantité estimée se corrige ici (saisie datée), une quantité mesurée ne se change pas ; le prix reste à saisir.';
  return ecartees > 0 ? `${base} ${pluriel(ecartees, 'ligne du métré reçue illisible a été écartée', 'lignes du métré reçues illisibles ont été écartées')} : leur quantité reste à renseigner.` : base;
}

/** Nom du fichier CSV : « dpgf-<projet>-<AAAA-MM-JJ>.csv » (caractères sûrs uniquement). */
export function nomFichierDpgf(nomProjet: string | null | undefined, date: string): string {
  const slug = (nomProjet ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `dpgf-${slug || 'projet'}-${/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : 'date-inconnue'}.csv`;
}

/** Date locale AAAA-MM-JJ (pour dater une saisie ou nommer un fichier). */
export function dateDuJour(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
