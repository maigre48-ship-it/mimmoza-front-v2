// src/spaces/copilot/rendu/export/dossierBanquePieces.ts
// =============================================================================
// BANQUE-PIECES-1 — Place des pièces DÉCLARÉES par l'utilisateur (piecesDeclarees.ts) dans le dossier de financement :
//   · « Annexe A — Maîtrise foncière, autorisations et commercialisation » : chaque valeur avec « déclaré par
//     l'utilisateur le … — justificatif à joindre » ; date INDICATIVE de fin des délais de recours et de retrait
//     calculée par le code ; taux de pré-commercialisation calculé (montant réservé ÷ CA TTC du bilan) comparé au
//     seuil de vigilance Mimmoza ; apport et crédit sollicité dans un tableau à part, DÉCLARÉS, jamais additionnés ni
//     comparés aux montants du moteur de bilan ; incohérences signalées ;
//   · « Annexe B — Porteur et références » : société, SCCV dédiée, dirigeants, état des opérations, garanties proposées ;
//   · section 12 « Données manquantes » : seul ce qui reste vraiment manquant, puis les justificatifs à joindre.
// Sans aucune pièce déclarée, rien ne change (dossierBanque.ts garde exactement sa sortie d'avant). Module PUR.
// BANQUE-INTEGRATION-1 : seuil et formule du taux de pré-commercialisation définis UNE fois dans
// dossierBanqueFinancement.ts (SEUILS_COMITE) et réexportés ici ; annexes A et B non numérotées, après la section 12.
// BANQUE-LOTS-1 : annexe A, pièce « Pré-commercialisation » — tableau « Grille de prix et état de commercialisation »
// (lots déclarés, totaux et taux CALCULÉS), « déclaré par l'utilisateur le … — état notarié des réservations à
// joindre » ; avec une grille, le taux de la grille remplace celui du montant global déclaré (qui reste un repli) ;
// écarts grille ↔ bilan (surfaces, prix moyen au m², taux) signalés au-delà du seuil de vigilance Mimmoza.
// BANQUE-GARANTIES-1 (blocs H, I et C du barème) :
//   · annexe B « Porteur et références » complétée : SIREN, bénéficiaires effectifs, rôle du porteur dans l'état des
//     opérations, comptes des derniers exercices (déclarés ; liasse fiscale jointe ou à joindre, d'après les pièces
//     jointes) ; les garanties proposées passent dans l'annexe C ;
//   · « Annexe C — Garanties » (nouvelle, non numérotée, après B) : GFA (statut, garant, forme, coût déclaré, état de
//     l'attestation dans les pièces jointes) et sûretés proposées, toutes DÉCLARATIVES, jamais présumées ; la GFA quitte
//     l'annexe A ;
//   · impact INDICATIF du coût de GFA déclaré sur la marge (impactIndicatifGfa) : ligne d'information séparée, « indicatif,
//     hors bilan calculé » ; aucun montant du bilan calculé n'est modifié ; pas de double compte si le bilan porte déjà
//     un poste de GFA.
// BANQUE-GFA-CHAT-1 : coût de GFA déclaré en % du CA HT (base du moteur de bilan) OU en € ; l'ancienne saisie en % du CA
// TTC n'est plus convertie (base ambiguë) : « à ressaisir », sans impact calculé. Quand le bilan calculé porte un poste
// de GFA (l'utilisateur a relancé le calcul avec ses valeurs), l'impact dit « déjà au bilan » (aucun double compte).
// =============================================================================
import { dateFr, eur, grouper, pct, type ElementDocument, type SectionDocument } from './documentExport.ts';
import { SEUIL_PRECOMMERCIALISATION_PCT, tauxPrecommercialisation } from './dossierBanqueFinancement.ts';
import type { LigneAnnexe, TypePieceJointe } from './piecesJointes.ts';
import { valeursDejaAuBilan } from './recalculBilanBanque.ts';
import {
  CLES_GARANTIES, LIB_FORME_GFA, LIB_ROLE_OPERATION, LIB_STATUT_GFA, regimeDelaisRecours,
  etatCommercialisation, LIB_FINANCEMENT_ACQUEREUR, LIB_STATUT_LOT, mentionGrille, type LotDeclare,
  aucunePiece, champsDeLaPiece, definitionPiece, delaisRecours, detailsManquants, estDateIso, incoherences, LIB_GARANTIES, LIB_STATUT_OPERATION,
  MENTION_DATE_RECOURS, mentionDeclaration, PIECES, pieceRenseignee, REFERENCES_DELAIS_RECOURS, valeurLisible, type ClePiece, type PiecesDeclarees,
} from './piecesDeclarees.ts';

export const TITRE_SECTION_PIECES = 'Annexe A — Maîtrise foncière, autorisations et commercialisation';
export const TITRE_SECTION_PORTEUR = 'Annexe B — Porteur et références';
/** BANQUE-GARANTIES-1 : rubrique « Garanties » (GFA et sûretés proposées). */
export const TITRE_SECTION_GARANTIES = 'Annexe C — Garanties';
/** Libellé imposé de toute valeur indicative tirée du coût de GFA déclaré. */
export const LIB_INDICATIF_HORS_BILAN = 'indicatif, hors bilan calculé';
/**
 * Seuil de vigilance Mimmoza sur la pré-commercialisation (décision d'Albé du 08/12/2026) et taux calculé : RÉEXPORTS
 * de dossierBanqueFinancement.ts (SEUILS_COMITE.preCommercialisationSurCaTtcMinPct), seule définition.
 */
export { SEUIL_PRECOMMERCIALISATION_PCT, tauxPrecommercialisation };
// BANQUE-GARANTIES-1 : la GFA est présentée dans l'annexe C (rubrique « Garanties »), plus dans l'annexe A.
const PIECES_ANNEXE: readonly ClePiece[] = ['foncier', 'permis', 'recours', 'precommercialisation', 'contact', 'demarrage'];
const PIECES_MONTANTS: readonly ClePiece[] = ['apport', 'credit'];
const estIncoherencePorteur = (x: string) => /^(?:SCCV|Société de promotion|Comptes de la société)/.test(x);
const estIncoherenceGaranties = (x: string) => x.startsWith('Garantie financière');

/** Pièces effectives : celles du formulaire, et la date de démarrage passée au constructeur si le formulaire n'en a pas. */
export function piecesEffectives(pieces: PiecesDeclarees | null | undefined, dateDemarrage: string | null | undefined): PiecesDeclarees {
  const p = pieces ?? {};
  return !p.dateDemarrage && estDateIso(dateDemarrage) ? { ...p, dateDemarrage } : p;
}

/** Ligne de la section 12 (pièces que Mimmoza ne produit pas) → pièces du formulaire qui la couvrent. */
const COUVERTURE_LIGNES: readonly (readonly ClePiece[])[] = [['foncier'], ['permis', 'recours'], ['precommercialisation'], ['gfa'], ['promoteur'], ['demarrage']];
const LIB_MANQUANTE: Readonly<Record<ClePiece, string>> = {
  foncier: 'Maîtrise foncière : non renseignée', permis: 'Permis de construire (dépôt, obtention) : non renseigné', recours: 'Affichage du permis et situation des recours : non renseignés',
  precommercialisation: 'Taux de pré-commercialisation : non renseigné', gfa: 'Garantie financière d’achèvement : non renseignée', promoteur: 'Porteur et références (société, SCCV, opérations) : non renseignés',
  contact: 'Contact du porteur de projet : non renseigné', demarrage: 'Date prévue de démarrage des travaux : non renseignée', // D3 (08/12/2026)
  apport: 'Apport en fonds propres prévu : non renseigné', credit: 'Montant de crédit sollicité : non renseigné',
};
const ligneDetails = (p: PiecesDeclarees, c: ClePiece): string[] => {
  if (!pieceRenseignee(p, c)) return [LIB_MANQUANTE[c]];
  const d = detailsManquants(p, c);
  return d.length ? [`${definitionPiece(c).libelle} : ${d.join(', ')} non renseigné(s)`] : [];
};

/**
 * Section 12 avec pièces déclarées : chaque ligne « non produite » n'est gardée que pour ce qui manque encore ; une pièce
 * déclarée incomplète laisse ses détails manquants ; apport, crédit et contact absents sont ajoutés. `lignes` =
 * PIECES_BANCAIRES_NON_PRODUITES (passée en argument : pas de dépendance circulaire avec dossierBanque.ts).
 */
export function manquesAvecPieces(manquesDuProjet: readonly string[], lignes: readonly string[], p: PiecesDeclarees): string[] {
  const res = manquesDuProjet.map((m) => (pieceRenseignee(p, 'apport') && m.startsWith('Fonds propres apportés')
    ? 'Fonds propres : un apport est déclaré par l’utilisateur (annexe A) mais n’est pas repris dans le calcul du bilan, où l’encours est porté par le crédit'
    : m));
  lignes.forEach((ligne, i) => {
    const couvre = COUVERTURE_LIGNES[i] ?? [];
    if (!couvre.length || couvre.every((c) => !pieceRenseignee(p, c))) { res.push(ligne); return; }
    for (const c of couvre) res.push(...ligneDetails(p, c));
  });
  for (const c of ['contact', 'apport', 'credit'] as const) res.push(...ligneDetails(p, c));
  return res;
}

/** Justificatifs à joindre, pour chaque pièce déclarée qui en demande un. */
export const justificatifsAJoindre = (p: PiecesDeclarees): string[] =>
  PIECES.filter((x) => x.justificatif && pieceRenseignee(p, x.cle)).map((x) => `${x.libelle} (${mentionDeclaration(p, x.cle)}) : ${x.justificatif}`);

const statutLigne = (p: PiecesDeclarees, c: ClePiece) => `${mentionDeclaration(p, c)} — ${definitionPiece(c).justificatif ? 'justificatif à joindre' : 'aucun justificatif attendu'}`;
const lignesPiece = (p: PiecesDeclarees, c: ClePiece): string[][] =>
  champsDeLaPiece(c).flatMap((f) => { const v = valeurLisible(p, f.cle); return v === null ? [] : [[f.libelle.replace(/\s*\((€|%|€ TTC)\)$/, ''), v, statutLigne(p, c)]]; });

// ── BANQUE-LOTS-1 — Grille de prix : taux, montant retenu, écarts avec le bilan ──
const surfaceLisible = (x: number) => `${grouper(x, Number.isInteger(x) ? 0 : Number.isInteger(x * 10) ? 1 : 2)} m²`;
/** Taux de pré-commercialisation de la GRILLE : montant réservé (lots réservés + actés) ÷ CA TTC du bilan ; null sans grille. */
export function tauxGrille(p: PiecesDeclarees | null | undefined, caTtc: number | null | undefined): number | null {
  if (!p?.lots?.length) return null;
  const m = etatCommercialisation(p.lots).montantReserveTtc;
  return m === null ? null : tauxPrecommercialisation(m, caTtc);
}
/**
 * Montant réservé RETENU pour la pré-commercialisation : celui de la grille (calculé) quand elle existe, sinon le
 * montant global déclaré (repli, comme avant BANQUE-LOTS-1). Sert au raccord de dossierBanqueFinancement.ts.
 */
export function montantReserveRetenu(p: PiecesDeclarees | null | undefined): { montant: number | undefined; origine: 'grille' | 'declare' | null } {
  if (p?.lots?.length) { const m = etatCommercialisation(p.lots).montantReserveTtc; if (m !== null) return { montant: m, origine: 'grille' }; }
  return typeof p?.reservationsMontant === 'number' ? { montant: p.reservationsMontant, origine: 'declare' } : { montant: undefined, origine: null };
}
/** Écarts tolérés avant signalement (seuil de vigilance Mimmoza, BANQUE-LOTS-1) : 1 % (surfaces, prix au m²) et 1 point (taux). */
export const SEUILS_ECART_GRILLE: { readonly surfacePct: number; readonly prixM2Pct: number; readonly tauxPoints: number } = Object.freeze({ surfacePct: 1, prixM2Pct: 1, tauxPoints: 1 });
/** Données du bilan Mimmoza utiles à la comparaison (toutes facultatives : absentes, la comparaison est dite non faite). */
export interface BilanPourGrille { readonly caTtc?: number | null; readonly shabM2?: number | null }
/**
 * Comparaisons grille ↔ bilan, faites par le code. `ecarts` : écarts au-delà du seuil de vigilance Mimmoza, signalés,
 * jamais corrigés ; `nonFaites` : comparaisons impossibles (donnée non renseignée), dites telles quelles.
 * Taux : le taux de la grille FAIT FOI ; le taux du montant global déclaré (ou la part déclarée) n'est qu'un repli.
 */
export function ecartsGrilleBilan(p: PiecesDeclarees | null | undefined, bilan: BilanPourGrille = {}): { ecarts: string[]; nonFaites: string[] } {
  const lots = p?.lots ?? [];
  const ecarts: string[] = []; const nonFaites: string[] = [];
  if (!lots.length) return { ecarts, nonFaites };
  const e = etatCommercialisation(lots);
  const tauxPct = tauxGrille(p, bilan.caTtc);
  const shab = typeof bilan.shabM2 === 'number' && Number.isFinite(bilan.shabM2) && bilan.shabM2 > 0 ? bilan.shabM2 : null;
  const ca = typeof bilan.caTtc === 'number' && Number.isFinite(bilan.caTtc) && bilan.caTtc > 0 ? bilan.caTtc : null;
  const S = SEUILS_ECART_GRILLE;
  const ecartPct = (a: number, b: number) => Math.round(((a - b) / b) * 1000) / 10;
  const signe = (x: number) => `${x > 0 ? '+' : ''}${grouper(x, Number.isInteger(x) ? 0 : 1)} %`;
  if (!shab) nonFaites.push('Surfaces : SHAB du bilan non renseignée — comparaison avec la grille non faite');
  else if (e.surfaceTotaleM2 === null) nonFaites.push(`Surfaces : surface habitable non renseignée pour ${e.lotsSansSurface} lot(s) — comparaison avec la SHAB du bilan non faite`);
  else {
    const x = ecartPct(e.surfaceTotaleM2, shab);
    if (Math.abs(x) > S.surfacePct) ecarts.push(`Grille de prix : somme des surfaces habitables des lots (${surfaceLisible(e.surfaceTotaleM2)}) différente de la SHAB du bilan Mimmoza (${surfaceLisible(shab)}) : écart de ${signe(x)}, au-delà du seuil de vigilance Mimmoza de ${S.surfacePct} %.`);
  }
  const prixBilan = shab && ca ? Math.round(ca / shab) : null;
  if (prixBilan === null) nonFaites.push('Prix au m² : CA TTC ou SHAB du bilan non renseigné — comparaison avec la grille non faite');
  else if (e.prixMoyenM2Ttc === null) nonFaites.push('Prix au m² : aucun lot avec prix et surface — comparaison avec le bilan non faite');
  else {
    const x = ecartPct(e.prixMoyenM2Ttc, prixBilan);
    const base = e.lotsPrixEtSurface < e.nbLots ? ` (moyenne sur ${e.lotsPrixEtSurface} lot(s) sur ${e.nbLots} ayant un prix et une surface)` : '';
    if (Math.abs(x) > S.prixM2Pct) ecarts.push(`Grille de prix : prix moyen TTC au m² des lots (${eur(e.prixMoyenM2Ttc)}/m²${base}) différent du prix moyen TTC au m² retenu au bilan Mimmoza (CA TTC ÷ SHAB : ${eur(prixBilan)}/m²) : écart de ${signe(x)}, au-delà du seuil de vigilance Mimmoza de ${S.prixM2Pct} %.`);
  }
  if (tauxPct !== null) {
    const tauxGlobal = tauxPrecommercialisation(p?.reservationsMontant, bilan.caTtc);
    const repli = tauxGlobal !== null ? { v: tauxGlobal, lib: `taux calculé sur le montant global des réservations déclaré (${eur(p?.reservationsMontant)})` }
      : typeof p?.reservationsPctCa === 'number' ? { v: p.reservationsPctCa, lib: 'part du chiffre d’affaires déclarée' } : null;
    if (repli && Math.abs(repli.v - tauxPct) > S.tauxPoints)
      ecarts.push(`Pré-commercialisation : taux calculé sur la grille de prix (${pct(tauxPct)}) différent de plus de ${S.tauxPoints} point du ${repli.lib} (${pct(repli.v)}) — le taux de la grille fait foi.`);
  }
  if (e.lotsReservesSansPrix) ecarts.push(`Pré-commercialisation : ${e.lotsReservesSansPrix} lot(s) réservé(s) ou acté(s) sans prix déclaré — montant réservé et taux sous-évalués d’autant.`);
  return { ecarts, nonFaites };
}


export interface ContexteCalcule {
  /** Chiffre d'affaires TTC du bilan complet du moteur (null : pas de bilan complet). */
  readonly caTtc?: number | null;
  /** BANQUE-LOTS-1 : SHAB du programme du bilan (comparaison avec la grille ; absente : comparaison dite non faite). */
  readonly shabM2?: number | null;
  /** BANQUE-INTEGRATION-1 : l'apport déclaré sert au ratio fonds propres / prix de revient de la section 7. */
  readonly apportDeclareUtilise?: boolean;
  /** BANQUE-GFA-CHAT-1 : données d'entrée du dernier bilan calculé, pour dire quels montants déclarés y sont repris. */
  readonly chiffresEntreeBilan?: Readonly<Record<string, unknown>> | null;
}

/** Annexe A (null sans aucune pièce de l'annexe : le dossier reste celui d'avant). */
export function sectionPiecesDeclarees(p: PiecesDeclarees, ctx: ContexteCalcule = {}): SectionDocument | null {
  if (aucunePiece(p) || ![...PIECES_ANNEXE, ...PIECES_MONTANTS].some((c) => pieceRenseignee(p, c))) return null;
  const el: ElementDocument[] = [{ type: 'encadre', ton: 'info', lignes: [
    'Informations déclarées par l’utilisateur dans Mimmoza, non vérifiées : chacune est à justifier par la pièce indiquée.',
    'Mimmoza ne produit ni ne contrôle ces pièces ; elles ne modifient aucun calcul du bilan.',
  ] }];
  const alertes: string[] = [];
  for (const c of PIECES_ANNEXE) {
    if (!pieceRenseignee(p, c)) continue;
    const def = definitionPiece(c);
    const lignes = lignesPiece(p, c);
    if (c === 'recours') {
      const dl = delaisRecours(p);
      if (dl.finRecoursTiers) lignes.push(['Fin indicative du délai de recours des tiers', dateFr(dl.finRecoursTiers), 'calcul Mimmoza : début d’affichage déclaré + 2 mois']);
      if (dl.finRetrait) lignes.push(['Fin indicative du délai de retrait', dateFr(dl.finRetrait), 'calcul Mimmoza : date d’obtention déclarée + 3 mois']);
      lignes.push(['Date indicative de fin des délais de recours et de retrait', dl.dateIndicative ? dateFr(dl.dateIndicative) : 'non calculée', dl.dateIndicative ? `calcul Mimmoza — ${MENTION_DATE_RECOURS}` : dl.manques.join(' ; ')]);
      el.push({ type: 'tableau', titre: def.libelle, tete: ['Élément', 'Valeur', 'Statut'], lignes });
      // BANQUE-GARANTIES-1 : régime applicable selon la date de délivrance déclarée (le calcul ne change pas).
      el.push({ type: 'puces', discret: true, items: [regimeDelaisRecours(p).texte, ...REFERENCES_DELAIS_RECOURS,
        'Calcul indicatif : il ne tient compte ni d’un affichage interrompu ou irrégulier, ni des règles de computation des délais (jours fériés, délais francs), ni d’un recours éventuel ; seule une attestation de non-recours et de non-retrait fait foi.'] });
      if (def.justificatif) el.push({ type: 'paragraphe', ton: 'discret', texte: `Justificatif à joindre : ${def.justificatif}.` });
      continue;
    }
    if (c === 'precommercialisation' && p.lots?.length) {
      el.push(...elementsGrille(p, ctx, lignes, alertes));
      continue;
    }
    if (c === 'precommercialisation') {
      const taux = tauxPrecommercialisation(p.reservationsMontant, ctx.caTtc);
      if (taux !== null) {
        lignes.push(['Taux de pré-commercialisation calculé', pct(taux), `calcul Mimmoza : montant des réservations déclaré (${eur(p.reservationsMontant)}) ÷ chiffre d’affaires TTC du bilan Mimmoza (${eur(ctx.caTtc)})`]);
        lignes.push([`Seuil de vigilance Mimmoza`, pct(SEUIL_PRECOMMERCIALISATION_PCT), taux < SEUIL_PRECOMMERCIALISATION_PCT ? 'taux calculé inférieur au seuil' : 'taux calculé égal ou supérieur au seuil']);
        if (taux < SEUIL_PRECOMMERCIALISATION_PCT) alertes.push(`Pré-commercialisation : ${pct(taux)} du chiffre d’affaires TTC du bilan, inférieure au seuil de vigilance Mimmoza de ${pct(SEUIL_PRECOMMERCIALISATION_PCT)}.`);
        if (typeof p.reservationsPctCa === 'number' && Math.abs(p.reservationsPctCa - taux) > 1) alertes.push(`Pré-commercialisation : part déclarée (${pct(p.reservationsPctCa)}) différente du taux calculé sur le bilan (${pct(taux)}).`);
      } else {
        lignes.push(['Taux de pré-commercialisation calculé', 'non calculé', typeof p.reservationsMontant !== 'number' ? 'montant des réservations non renseigné' : 'chiffre d’affaires TTC du bilan non renseigné']);
        // BANQUE-INTEGRATION-1 : sans taux calculé, la part DÉCLARÉE sert de repli, marquée « déclaré ».
        if (typeof p.reservationsPctCa === 'number') lignes.push(['Seuil de vigilance Mimmoza', pct(SEUIL_PRECOMMERCIALISATION_PCT),
          `appliqué à la part du chiffre d’affaires déclarée (déclaré, taux non calculé) : ${p.reservationsPctCa < SEUIL_PRECOMMERCIALISATION_PCT ? 'inférieure au seuil' : 'égale ou supérieure au seuil'}`]);
      }
    }
    el.push({ type: 'tableau', titre: def.libelle, tete: ['Élément', 'Valeur', 'Statut'], lignes });
    if (def.justificatif) el.push({ type: 'paragraphe', ton: 'discret', texte: `Justificatif à joindre : ${def.justificatif}.` });
  }
  const montants = PIECES_MONTANTS.filter((c) => pieceRenseignee(p, c)).flatMap((c) => lignesPiece(p, c));
  if (montants.length) {
    el.push({ type: 'tableau', titre: 'Financement demandé — montants DÉCLARÉS par l’utilisateur', tete: ['Élément', 'Montant déclaré', 'Statut'], lignes: montants });
    // BANQUE-GFA-CHAT-1 : montants que le dernier bilan reprend À L'IDENTIQUE (bilan relancé par l'utilisateur avec ces valeurs).
    const dejaAuBilan = valeursDejaAuBilan(p, ctx.chiffresEntreeBilan, new Set(PIECES_MONTANTS.flatMap((c) => champsDeLaPiece(c).map((f) => f.cle))));
    const repris = dejaAuBilan.libelles;
    const clesReprises = new Set<string>([...dejaAuBilan.cles, ...(dejaAuBilan.cles.includes('creditCommissionPct') ? ['creditSollicite'] : [])]);
    const restants = PIECES_MONTANTS.filter((c) => pieceRenseignee(p, c)).flatMap((c) => champsDeLaPiece(c)).filter((f) => valeurLisible(p, f.cle) !== null && !clesReprises.has(f.cle));
    if (repris.length) el.push({ type: 'paragraphe', ton: 'discret', texte: `Repris tels quels dans le bilan calculé (relancé par l’utilisateur avec ces valeurs) : ${repris.join(', ')}.` });
    if (!repris.length || restants.length) el.push({ type: 'paragraphe', ton: 'discret', texte: `${repris.length ? 'Autres montants déclarés' : 'Montants déclarés par l’utilisateur'} : ils ne proviennent pas du moteur de bilan Mimmoza, n’y sont pas intégrés et ne sont additionnés ni comparés à aucun montant calculé du dossier${ctx.apportDeclareUtilise
      ? ', à une exception près : faute d’apport saisi dans le bilan, l’apport déclaré sert au seul ratio « fonds propres / prix de revient » des indicateurs du comité (section 7), marqué « déclaré », sans modifier le calcul de trésorerie.'
      : '.'}` });
  }
  if (alertes.length) el.push({ type: 'encadre', ton: 'alerte', lignes: alertes });
  const inc = incoherences(p).filter((x) => !estIncoherencePorteur(x) && !estIncoherenceGaranties(x));
  if (inc.length) el.push({ type: 'encadre', ton: 'alerte', lignes: [`Incohérences signalées (${inc.length}), non corrigées — à vérifier avec les pièces :`, ...inc] });
  return { titre: TITRE_SECTION_PIECES, elements: el };
}

/** BANQUE-GARANTIES-1 — pièces jointes connues du dossier (table des annexes) : numéros d'annexe par type ; null = information absente. */
export type PiecesJointesConnues = readonly Pick<LigneAnnexe, 'numero' | 'type'>[] | null | undefined;
/** « annexe 3 » / « annexes 4 et 5 » si des fichiers de ce type sont joints, sinon null. Pure. */
export function annexesJointesDuType(jointes: PiecesJointesConnues, type: TypePieceJointe): string | null {
  const n = (jointes ?? []).filter((l) => l.type === type).map((l) => l.numero);
  if (!n.length) return null;
  return n.length === 1 ? `annexe ${n[0]}` : `annexes ${n.slice(0, -1).join(', ')} et ${n.at(-1)}`;
}

/** Annexe B « Porteur et références » (null si la pièce n'est pas déclarée). */
export function sectionPorteur(p: PiecesDeclarees, ctx: { readonly piecesJointes?: PiecesJointesConnues } = {}): SectionDocument | null {
  if (!pieceRenseignee(p, 'promoteur')) return null;
  const statut = statutLigne(p, 'promoteur');
  const el: ElementDocument[] = [{ type: 'encadre', ton: 'info', lignes: ['Informations déclarées par l’utilisateur, non vérifiées par Mimmoza : à justifier par les pièces indiquées.'] }];
  const societe = lignesPiece(p, 'promoteur');
  if (societe.length) el.push({ type: 'tableau', titre: 'Société de promotion et SCCV dédiée', tete: ['Élément', 'Valeur déclarée', 'Statut'], lignes: societe });
  if (p.sccvAssocies?.length) el.push({ type: 'tableau', titre: 'Associés de la SCCV', tete: ['Associé', 'Parts déclarées', 'Statut'],
    lignes: p.sccvAssocies.map((a) => [a.nom, typeof a.partsPct === 'number' ? pct(a.partsPct) : 'non renseignées', statut]) });
  // BANQUE-GARANTIES-1 : bénéficiaires effectifs (déclarés), définition rappelée ; jamais déduits des associés.
  if (p.beneficiairesEffectifs?.length) {
    el.push({ type: 'tableau', titre: 'Bénéficiaires effectifs', tete: ['Bénéficiaire effectif', 'Part du capital ou des droits de vote', 'Statut'],
      lignes: p.beneficiairesEffectifs.map((b) => [b.nom, typeof b.partPct === 'number' ? pct(b.partPct) : 'non renseignée', statut]) });
    el.push({ type: 'paragraphe', ton: 'discret', texte: 'Bénéficiaire effectif : personne physique qui détient, directement ou indirectement, plus de 25 % du capital ou des droits de vote, ou qui exerce un pouvoir de contrôle par tout autre moyen (art. R. 561-1 du code monétaire et financier). Justificatif : extrait du registre des bénéficiaires effectifs.' });
  } else el.push({ type: 'paragraphe', ton: 'discret', texte: 'Bénéficiaires effectifs (personnes physiques détenant plus de 25 % du capital ou des droits de vote) : non renseignés.' });
  const ops = p.operations ?? [];
  if (ops.length) {
    el.push({ type: 'tableau', titre: 'État des opérations', tete: ['Opération', 'Commune', 'Logements', 'Chiffre d’affaires', 'Livraison', 'Statut', 'Rôle du porteur'],
      lignes: ops.map((o) => [o.nom, o.commune ?? 'non renseignée', typeof o.logements === 'number' ? grouper(o.logements) : 'non renseigné',
        typeof o.caEur === 'number' ? eur(o.caEur) : 'non renseigné', typeof o.anneeLivraison === 'number' ? String(o.anneeLivraison) : 'non renseignée', o.statut ? LIB_STATUT_OPERATION[o.statut] : 'non renseigné',
        o.role ? LIB_ROLE_OPERATION[o.role] : 'non renseigné']) });
    const n = (s: string) => ops.filter((o) => o.statut === s).length;
    const sansStatut = ops.filter((o) => !o.statut).length;
    el.push({ type: 'paragraphe', ton: 'discret', texte: `Décompte (calcul Mimmoza sur l’état déclaré) : ${n('realise')} opération(s) réalisée(s), ${n('en_cours')} en cours, ${n('projete')} projetée(s)${sansStatut ? `, ${sansStatut} sans statut` : ''} — ${statut}.` });
  }
  // BANQUE-GARANTIES-1 : comptes des derniers exercices (déclarés), liasse fiscale jointe ou à joindre.
  const liasses = annexesJointesDuType(ctx.piecesJointes, 'liasses_fiscales');
  const etatLiasse = liasses ? `liasse fiscale jointe (${liasses})` : 'liasse fiscale à joindre';
  const comptes = [...(p.comptesSociete ?? [])].sort((a, b) => (b.exercice ?? 0) - (a.exercice ?? 0));
  if (comptes.length) {
    el.push({ type: 'tableau', titre: 'Comptes de la société de promotion (derniers exercices)', tete: ['Exercice', 'Chiffre d’affaires', 'Résultat', 'Fonds propres', 'Statut'],
      lignes: comptes.map((c) => [typeof c.exercice === 'number' ? String(c.exercice) : 'non renseigné', typeof c.caEur === 'number' ? eur(c.caEur) : 'non renseigné',
        typeof c.resultatEur === 'number' ? eur(c.resultatEur) : 'non renseigné', typeof c.fondsPropresEur === 'number' ? eur(c.fondsPropresEur) : 'non renseignés', `${mentionDeclaration(p, 'promoteur')} — ${etatLiasse}`]) });
    if (comptes.length < 2) el.push({ type: 'paragraphe', ton: 'discret', texte: `Comptes : ${comptes.length} exercice déclaré ; les deux derniers exercices sont attendus.` });
  } else el.push({ type: 'paragraphe', ton: 'discret', texte: `Comptes de la société (chiffre d’affaires, résultat, fonds propres des deux derniers exercices) : non renseignés — ${etatLiasse}.` });
  if (p.garanties) el.push({ type: 'paragraphe', ton: 'discret', texte: `Garanties proposées par le porteur : voir ${TITRE_SECTION_GARANTIES.replace(' — ', ' « ')} ».` });
  el.push({ type: 'paragraphe', ton: 'discret', texte: `Justificatif à joindre : ${definitionPiece('promoteur').justificatif}.` });
  const inc = incoherences(p).filter(estIncoherencePorteur);
  if (inc.length) el.push({ type: 'encadre', ton: 'alerte', lignes: [`Incohérences signalées (${inc.length}), non corrigées — à vérifier avec les pièces :`, ...inc] });
  return { titre: TITRE_SECTION_PORTEUR, elements: el };
}

/** Grille de prix : cellule « Statut » (désistement compris). */
const statutLot = (l: LotDeclare) => {
  const s = l.statut ? LIB_STATUT_LOT[l.statut] : 'non renseigné';
  return l.dateDesistement ? `${s} (désistement du ${dateFr(l.dateDesistement)})` : s;
};
/**
 * BANQUE-LOTS-1 — pièce « Pré-commercialisation » avec grille : valeurs déclarées, taux de la grille (fait foi), repli
 * du montant global déclaré (affiché, non retenu), seuil de vigilance Mimmoza, grille par lot, état de commercialisation.
 */
function elementsGrille(p: PiecesDeclarees, ctx: ContexteCalcule, lignes: string[][], alertes: string[]): ElementDocument[] {
  const lots = p.lots ?? [];
  const e = etatCommercialisation(lots);
  const taux = tauxGrille(p, ctx.caTtc);
  const el: ElementDocument[] = [];
  const mention = mentionGrille(p);
  if (taux !== null) {
    lignes.push(['Taux de pré-commercialisation calculé (grille de prix)', pct(taux), `calcul Mimmoza : montant réservé de la grille (${eur(e.montantReserveTtc)}, lots réservés et actés) ÷ chiffre d’affaires TTC du bilan Mimmoza (${eur(ctx.caTtc)})`]);
    lignes.push(['Seuil de vigilance Mimmoza', pct(SEUIL_PRECOMMERCIALISATION_PCT), taux < SEUIL_PRECOMMERCIALISATION_PCT ? 'taux calculé inférieur au seuil' : 'taux calculé égal ou supérieur au seuil']);
    if (taux < SEUIL_PRECOMMERCIALISATION_PCT) alertes.push(`Pré-commercialisation : ${pct(taux)} du chiffre d’affaires TTC du bilan (grille de prix), inférieure au seuil de vigilance Mimmoza de ${pct(SEUIL_PRECOMMERCIALISATION_PCT)}.`);
  } else {
    lignes.push(['Taux de pré-commercialisation calculé (grille de prix)', 'non calculé', e.montantReserveTtc === null ? 'prix des lots réservés ou actés non renseignés' : 'chiffre d’affaires TTC du bilan non renseigné']);
  }
  const tauxGlobal = tauxPrecommercialisation(p.reservationsMontant, ctx.caTtc);
  if (tauxGlobal !== null) lignes.push(['Taux sur le montant global déclaré (repli, non retenu)', pct(tauxGlobal), 'la grille de prix déclarée fait foi ; le montant global ne sert qu’en l’absence de grille']);
  el.push({ type: 'tableau', titre: definitionPiece('precommercialisation').libelle, tete: ['Élément', 'Valeur', 'Statut'], lignes });
  // Grille par lot (valeurs déclarées telles quelles) et ligne de total (calcul Mimmoza).
  const nr = 'non renseigné';
  el.push({ type: 'tableau', titre: 'Grille de prix et état de commercialisation', tete: ['Lot', 'Typologie', 'Étage', 'Surface habitable', 'Annexes / stationnement', 'Prix TTC', 'Statut', 'Date de réservation', 'Financement de l’acquéreur'],
    lignes: [...lots.map((l) => [l.numero ?? nr, l.typologie ?? 'non renseignée', l.etage ?? nr, typeof l.surfaceM2 === 'number' ? surfaceLisible(l.surfaceM2) : 'non renseignée',
      l.annexes ?? 'non renseignées', typeof l.prixTtc === 'number' ? eur(l.prixTtc) : nr, statutLot(l), l.dateReservation ? dateFr(l.dateReservation) : 'non renseignée',
      l.financementAcquereur ? LIB_FINANCEMENT_ACQUEREUR[l.financementAcquereur] : nr]),
    ['Total', `${grouper(e.nbLots)} lot${e.nbLots > 1 ? 's' : ''}`, '', e.surfaceTotaleM2 !== null ? surfaceLisible(e.surfaceTotaleM2) : `incomplète (${e.lotsSansSurface} sans surface)`, '',
      e.montantGrilleTtc !== null ? `${eur(e.montantGrilleTtc)}${e.lotsSansPrix ? ` (${e.lotsSansPrix} sans prix)` : ''}` : nr, `${grouper(e.nbReserves + e.nbActes)} réservé(s) ou acté(s)`, '', `${grouper(e.nbFinancementObtenu)} obtenu(s)`]],
    derniereLigneTotal: true });
  const etat: string[][] = [
    ['Lots réservés', grouper(e.nbReserves), 'calcul Mimmoza sur la grille déclarée'],
    ['Lots actés (acte de vente signé)', grouper(e.nbActes), 'calcul Mimmoza sur la grille déclarée'],
    ['Lots optionnés', grouper(e.nbOptionnes), 'calcul Mimmoza sur la grille déclarée'],
    ['Lots libres', grouper(e.nbLibres), 'calcul Mimmoza sur la grille déclarée'],
    ...(e.nbSansStatut ? [['Lots sans statut', grouper(e.nbSansStatut), 'statut non renseigné']] : []),
    ['Part des lots réservés ou actés', pct(e.partLotsReservesActesPct), `calcul Mimmoza : (réservés + actés) ÷ ${grouper(e.nbLots)} lot(s) de la grille`],
    ['Montant réservé (lots réservés et actés)', eur(e.montantReserveTtc), e.lotsReservesSansPrix ? `calcul Mimmoza : somme des prix TTC déclarés ; ${e.lotsReservesSansPrix} lot(s) réservé(s) ou acté(s) sans prix, non compté(s)` : 'calcul Mimmoza : somme des prix TTC déclarés des lots réservés et actés'],
    ['Taux de pré-commercialisation', taux !== null ? pct(taux) : 'non calculé', taux !== null ? 'calcul Mimmoza : montant réservé ÷ chiffre d’affaires TTC du bilan' : 'chiffre d’affaires TTC du bilan ou prix des lots réservés non renseigné'],
    ['Prix moyen TTC au m² de la grille', e.prixMoyenM2Ttc !== null ? `${eur(e.prixMoyenM2Ttc)}/m²` : 'non calculé', e.prixMoyenM2Ttc !== null ? `calcul Mimmoza : somme des prix ÷ somme des surfaces (${e.lotsPrixEtSurface} lot(s) ayant les deux)` : 'aucun lot avec prix et surface'],
    ['Financement de l’acquéreur obtenu', `${grouper(e.nbFinancementObtenu)} sur ${grouper(e.nbReserves + e.nbActes)}`, 'lots réservés ou actés dont le financement est déclaré obtenu'],
    ['Désistements déclarés', grouper(e.nbDesistements), 'déclaré par l’utilisateur'],
  ];
  el.push({ type: 'tableau', titre: 'État de commercialisation (calcul Mimmoza sur la grille déclarée)', tete: ['Élément', 'Valeur', 'Statut'], lignes: etat });
  el.push({ type: 'paragraphe', ton: 'fort', texte: `Grille de prix et état de commercialisation : ${mention}.` });
  const ec = ecartsGrilleBilan(p, { caTtc: ctx.caTtc, shabM2: ctx.shabM2 });
  alertes.push(...ec.ecarts);
  if (ec.nonFaites.length) el.push({ type: 'puces', discret: true, items: ec.nonFaites });
  const def = definitionPiece('precommercialisation');
  if (def.justificatif) el.push({ type: 'paragraphe', ton: 'discret', texte: `Justificatif à joindre : ${def.justificatif}.` });
  return el;
}

// ── BANQUE-GARANTIES-1 — Annexe C « Garanties » et impact indicatif du coût de GFA déclaré ──

/** Données du bilan Mimmoza utiles au coût de GFA (toutes facultatives ; absentes : impact « non calculé », dit). */
export interface BilanPourGfa {
  readonly caTtc?: number | null; readonly caHt?: number | null; readonly resultat?: number | null; readonly margePct?: number | null;
  /** Montant du poste « Garantie financière d'achèvement » du bilan calculé (0 ou absent : poste non chiffré). */
  readonly posteGfaEur?: number | null;
}
export type ImpactGfa =
  | { readonly etat: 'sans_cout' }
  /** BANQUE-GFA-CHAT-1 : seule l'ancienne saisie en % du CA TTC existe — non convertie, à ressaisir. */
  | { readonly etat: 'a_ressaisir'; readonly ancienPctCaTtc: number }
  /** BANQUE-GFA-CHAT-1 : le bilan calculé porte déjà un poste de GFA chiffré (coût déclaré éventuel, pour comparaison). */
  | { readonly etat: 'deja_au_bilan'; readonly posteGfaEur: number; readonly coutEur: number | null; readonly origine: 'eur' | 'pct' | null }
  | { readonly etat: 'non_calcule'; readonly coutEur: number | null; readonly origine: 'eur' | 'pct'; readonly motif: string }
  | {
    readonly etat: 'calcule'; readonly coutEur: number; readonly origine: 'eur' | 'pct';
    readonly resultatBilan: number; readonly resultatIndicatif: number; readonly margeBilanPct: number; readonly margeIndicativePct: number; readonly ecartPoints: number;
  };
const fini = (x: number | null | undefined): x is number => typeof x === 'number' && Number.isFinite(x);
const arrondi1 = (x: number) => Math.round(x * 10) / 10;
/**
 * Coût de GFA DÉCLARÉ → montant en € : le montant déclaré s'il existe, sinon le pourcentage déclaré × CA HT du bilan
 * (BANQUE-GFA-CHAT-1 : base du moteur de bilan). L'ancienne saisie en % du CA TTC n'est JAMAIS convertie (origine null).
 * null : aucun coût déclaré utilisable, ou CA HT absent. Pure.
 */
export function coutGfaDeclare(p: PiecesDeclarees | null | undefined, caHt: number | null | undefined): { coutEur: number | null; origine: 'eur' | 'pct' | null } {
  if (fini(p?.gfaCoutEur)) return { coutEur: p.gfaCoutEur, origine: 'eur' };
  if (fini(p?.gfaCoutPctCaHt)) return { coutEur: fini(caHt) && caHt > 0 ? Math.round((p.gfaCoutPctCaHt * caHt) / 100) : null, origine: 'pct' };
  return { coutEur: null, origine: null };
}
/**
 * Impact INDICATIF du coût de GFA déclaré sur la marge du bilan calculé : résultat − coût, rapporté au CA HT. Ne modifie
 * aucun montant du bilan ; « déjà au bilan » si le bilan porte un poste de GFA chiffré (pas de double compte). Pure.
 */
export function impactIndicatifGfa(p: PiecesDeclarees | null | undefined, b: BilanPourGfa = {}): ImpactGfa {
  const c = coutGfaDeclare(p, b.caHt);
  if (fini(b.posteGfaEur) && b.posteGfaEur !== 0) return { etat: 'deja_au_bilan', posteGfaEur: b.posteGfaEur, coutEur: c.coutEur, origine: c.origine };
  if (c.origine === null) return fini(p?.gfaCoutPct) ? { etat: 'a_ressaisir', ancienPctCaTtc: p.gfaCoutPct } : { etat: 'sans_cout' };
  if (c.coutEur === null) return { etat: 'non_calcule', coutEur: null, origine: c.origine, motif: 'coût déclaré en % du CA HT, mais CA HT du bilan non renseigné : montant non calculé' };
  if (!fini(b.caHt) || b.caHt <= 0 || !fini(b.resultat)) return { etat: 'non_calcule', coutEur: c.coutEur, origine: c.origine, motif: 'bilan complet non calculé (CA HT ou résultat non renseigné)' };
  const resultatIndicatif = b.resultat - c.coutEur;
  const margeBilanPct = fini(b.margePct) ? b.margePct : arrondi1((b.resultat / b.caHt) * 100);
  const margeIndicativePct = arrondi1((resultatIndicatif / b.caHt) * 100);
  return { etat: 'calcule', coutEur: c.coutEur, origine: c.origine, resultatBilan: b.resultat, resultatIndicatif, margeBilanPct, margeIndicativePct, ecartPoints: arrondi1(margeIndicativePct - margeBilanPct) };
}
const points = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${grouper(Math.abs(x), Number.isInteger(x) ? 0 : 1)} point${Math.abs(x) > 1 ? 's' : ''}`;
/** BANQUE-GFA-CHAT-1 — libellé imposé quand le coût de GFA est déjà dans le bilan calculé. */
export const LIB_DEJA_AU_BILAN = 'déjà au bilan';
/** Écart (au-delà d'un euro et de 1 %) entre le poste de GFA du bilan et le coût déclaré, dit ; null sinon. */
const ecartPosteDeclare = (i: Extract<ImpactGfa, { etat: 'deja_au_bilan' }>): string | null =>
  i.coutEur !== null && Math.abs(i.coutEur - i.posteGfaEur) > Math.max(1, i.posteGfaEur * 0.01)
    ? `coût déclaré par l’utilisateur ${eur(i.coutEur)}${i.origine === 'pct' ? ' (pourcentage déclaré × CA HT du bilan)' : ''}, différent du poste du bilan — à vérifier`
    : null;
/** Ligne d'information de la section 7 (null sans impact calculé ni coût déjà au bilan). Ne cite aucun montant non déclaré ou non calculé. */
export function ligneInformationGfa(i: ImpactGfa): string | null {
  if (i.etat === 'deja_au_bilan') {
    const e = ecartPosteDeclare(i);
    return `Information : coût de la garantie financière d’achèvement ${LIB_DEJA_AU_BILAN} calculé (poste de ${eur(i.posteGfaEur)} ci-dessus) — aucun impact indicatif à ajouter${e ? ` ; ${e}` : ''}.`;
  }
  if (i.etat !== 'calcule') return null;
  return `Information (${LIB_INDICATIF_HORS_BILAN}) : avec le coût de garantie financière d’achèvement déclaré par l’utilisateur (${eur(i.coutEur)}${i.origine === 'pct' ? ', pourcentage déclaré appliqué au CA HT du bilan' : ''}), le résultat passerait de ${eur(i.resultatBilan)} à ${eur(i.resultatIndicatif)} et la marge de ${pct(i.margeBilanPct)} à ${pct(i.margeIndicativePct)} du CA HT (${points(i.ecartPoints)}). Le bilan et les indicateurs ci-dessus n’intègrent pas ce coût (détail : annexe C).`;
}
/** Écart entre le coût déclaré en € et le coût déclaré en % du CA HT (au-delà de 1 %), signalé. */
function ecartCoutsDeclares(p: PiecesDeclarees, caHt: number | null | undefined): string | null {
  if (!fini(p.gfaCoutEur) || !fini(p.gfaCoutPctCaHt) || !fini(caHt) || caHt <= 0) return null;
  const implicite = Math.round((p.gfaCoutPctCaHt * caHt) / 100);
  if (Math.abs(implicite - p.gfaCoutEur) <= Math.max(1, p.gfaCoutEur * 0.01)) return null;
  return `Garantie financière d’achèvement : coût déclaré en euros (${eur(p.gfaCoutEur)}) différent du coût déclaré en pourcentage (${pct(p.gfaCoutPctCaHt)} du CA HT du bilan, soit ${eur(implicite)}) — le montant en euros est retenu pour l’information indicative.`;
}

/** État de l'attestation de GFA dans les pièces jointes, selon le statut déclaré (jamais présumée). Pure. */
export function etatAttestationGfa(p: PiecesDeclarees, jointes: PiecesJointesConnues): { jointe: boolean; texte: string } {
  const a = annexesJointesDuType(jointes, 'attestation_gfa');
  if (a) return { jointe: true, texte: `jointe au dossier (${a})` };
  switch (p.gfaStatut) {
    case 'obtenue': return { jointe: false, texte: 'non jointe — attestation du garant à joindre (garantie déclarée obtenue)' };
    case 'accord_principe': return { jointe: false, texte: 'non jointe — accord de principe du garant à joindre ; attestation à joindre à l’obtention' };
    default: return { jointe: false, texte: 'non jointe — à joindre une fois la garantie obtenue' };
  }
}

export interface ContexteGaranties extends BilanPourGfa { readonly piecesJointes?: PiecesJointesConnues }
/** La rubrique « Garanties » a-t-elle quelque chose à dire (GFA ou sûretés déclarées) ? */
export const garantiesDeclarees = (p: PiecesDeclarees): boolean =>
  !!(p.gfaStatut || p.gfaGarant || p.gfaForme || fini(p.gfaCoutPct) || fini(p.gfaCoutPctCaHt) || fini(p.gfaCoutEur) || p.garanties);

/** Annexe C « Garanties » : GFA et sûretés proposées, déclaratives (null : rien de déclaré). */
export function sectionGaranties(p: PiecesDeclarees, ctx: ContexteGaranties = {}): SectionDocument | null {
  if (!garantiesDeclarees(p)) return null;
  const el: ElementDocument[] = [{ type: 'encadre', ton: 'info', lignes: [
    'Garanties déclarées par l’utilisateur, non vérifiées par Mimmoza : aucune garantie n’est présumée ; chacune est à justifier par l’acte ou l’attestation correspondant.',
  ] }];
  const statut = pieceRenseignee(p, 'gfa') ? statutLigne(p, 'gfa') : 'déclaré par l’utilisateur — justificatif à joindre';
  const gfa: string[][] = [
    ['Statut de la garantie', p.gfaStatut ? LIB_STATUT_GFA[p.gfaStatut] : 'non renseigné', p.gfaStatut ? statut : '—'],
    ['Garant (banque ou assureur)', p.gfaGarant ?? 'non renseigné', p.gfaGarant ? statut : '—'],
    ['Forme de la garantie', p.gfaForme ? LIB_FORME_GFA[p.gfaForme] : 'non renseignée', p.gfaForme ? statut : '—'],
  ];
  // BANQUE-GFA-CHAT-1 : % du CA HT ou € (bases du bilan) ; l'ancienne saisie en % du CA TTC est dite « à ressaisir », jamais convertie.
  if (fini(p.gfaCoutPctCaHt)) gfa.push(['Coût déclaré, en % du CA HT', pct(p.gfaCoutPctCaHt), statut]);
  if (fini(p.gfaCoutEur)) gfa.push(['Coût déclaré', eur(p.gfaCoutEur), statut]);
  if (fini(p.gfaCoutPct)) gfa.push(['Coût déclaré (ancienne saisie, en % du CA TTC)', `${pct(p.gfaCoutPct)} — à ressaisir`, 'base différente de celle du bilan (CA HT) : non convertie — à ressaisir en % du CA HT ou en € dans « Compléter le dossier banque »']);
  if (!fini(p.gfaCoutPctCaHt) && !fini(p.gfaCoutEur) && !fini(p.gfaCoutPct)) gfa.push(['Coût de la garantie', 'non renseigné', 'aucune valeur par défaut : coût à demander au garant']);
  const c = coutGfaDeclare(p, ctx.caHt);
  if (c.origine === 'pct') gfa.push(['Coût correspondant en euros', c.coutEur === null ? 'non calculé' : eur(c.coutEur), c.coutEur === null ? 'CA HT du bilan non renseigné' : `calcul Mimmoza : ${pct(p.gfaCoutPctCaHt)} déclaré × CA HT du bilan (${eur(ctx.caHt)})`]);
  const att = etatAttestationGfa(p, ctx.piecesJointes);
  gfa.push(['Attestation de garantie financière d’achèvement', att.texte, 'état des pièces jointes du dossier']);
  el.push({ type: 'tableau', titre: 'Garantie financière d’achèvement (GFA)', tete: ['Élément', 'Valeur', 'Statut'], lignes: gfa });
  // Impact indicatif sur la marge : ligne d'information séparée, jamais mêlée aux montants du bilan calculé.
  const i = impactIndicatifGfa(p, ctx);
  if (i.etat === 'calcule') {
    el.push({ type: 'tableau', titre: `Impact du coût de GFA déclaré sur la marge (${LIB_INDICATIF_HORS_BILAN})`, tete: ['Élément', 'Valeur', 'Calcul'], lignes: [
      ['Résultat avant impôt du bilan Mimmoza', eur(i.resultatBilan), 'calcul Mimmoza (bilan sans coût de GFA)'],
      ['Coût de GFA déclaré', eur(i.coutEur), i.origine === 'eur' ? 'déclaré par l’utilisateur' : 'pourcentage déclaré × CA HT du bilan'],
      ['Résultat indicatif après coût de GFA', eur(i.resultatIndicatif), `${LIB_INDICATIF_HORS_BILAN} : résultat du bilan − coût déclaré`],
      ['Marge sur CA HT : bilan → indicative', `${pct(i.margeBilanPct)} → ${pct(i.margeIndicativePct)} (${points(i.ecartPoints)})`, `${LIB_INDICATIF_HORS_BILAN} : résultat indicatif ÷ CA HT du bilan`],
    ] });
    el.push({ type: 'paragraphe', ton: 'discret', texte: 'Ligne d’information : le bilan calculé, ses indicateurs (section 7) et la fiche de synthèse gardent leurs montants ; pour intégrer ce coût au prix de revient, relancer le bilan avec ce coût (« Recalculer le bilan avec ces valeurs » dans « Compléter le dossier banque »).' });
  } else if (i.etat === 'non_calcule') {
    el.push({ type: 'paragraphe', ton: 'discret', texte: `Impact du coût de GFA déclaré sur la marge (${LIB_INDICATIF_HORS_BILAN}) : non calculé — ${i.motif}.` });
  } else if (i.etat === 'deja_au_bilan') {
    const e = ecartPosteDeclare(i);
    el.push({ type: 'paragraphe', ton: 'discret', texte: `Impact du coût de GFA sur la marge : ${LIB_DEJA_AU_BILAN} — le bilan calculé porte déjà un poste de garantie financière d’achèvement (${eur(i.posteGfaEur)}) : coût déclaré non ajouté, pour éviter un double compte${e ? ` ; ${e}` : ''}.` });
  } else if (i.etat === 'a_ressaisir') {
    el.push({ type: 'paragraphe', ton: 'discret', texte: `Impact du coût de GFA déclaré sur la marge : non calculé — ancienne saisie en % du CA TTC (${pct(i.ancienPctCaTtc)}), à ressaisir en % du CA HT ou en €.` });
  }
  // Sûretés proposées (déclaratives) : celles cochées, et celles qui ne le sont pas (rien n'est présumé).
  const g = p.garanties;
  if (g) {
    const items = [...CLES_GARANTIES.filter((k) => g[k]).map((k) => LIB_GARANTIES[k]), ...(g.autre ? [`Autre : ${g.autre}`] : [])];
    el.push({ type: 'paragraphe', ton: 'fort', texte: 'Garanties proposées par le porteur (déclaratives, non constituées à ce stade) :' }, { type: 'puces', items });
    const non = CLES_GARANTIES.filter((k) => !g[k]).map((k) => { const l = LIB_GARANTIES[k].replace(/ \(.*\)$/, ''); return l.charAt(0).toLowerCase() + l.slice(1); });
    if (non.length) el.push({ type: 'paragraphe', ton: 'discret', texte: `Non proposées ou non déclarées : ${non.join(' ; ')}.` });
  } else el.push({ type: 'paragraphe', ton: 'discret', texte: 'Sûretés proposées par le porteur (hypothèque, nantissement des parts de la SCCV, caution des dirigeants, garantie d’achèvement des VRD) : non renseignées — aucune n’est présumée.' });
  const def = definitionPiece('gfa');
  if (def.justificatif) el.push({ type: 'paragraphe', ton: 'discret', texte: `Justificatif à joindre : ${def.justificatif} ; pour chaque sûreté proposée, l’acte ou l’engagement correspondant.` });
  const inc = [...incoherences(p).filter(estIncoherenceGaranties), ...[ecartCoutsDeclares(p, ctx.caHt)].filter((x): x is string => !!x),
    ...(att.jointe && p.gfaStatut && p.gfaStatut !== 'obtenue' ? [`Garantie financière d’achèvement : attestation jointe alors que la garantie est déclarée « ${LIB_STATUT_GFA[p.gfaStatut].toLowerCase()} » — statut à vérifier.`] : [])];
  if (inc.length) el.push({ type: 'encadre', ton: 'alerte', lignes: [`Incohérences signalées (${inc.length}), non corrigées — à vérifier avec les pièces :`, ...inc] });
  return { titre: TITRE_SECTION_GARANTIES, elements: el };
}
