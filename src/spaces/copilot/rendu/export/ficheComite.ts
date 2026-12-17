// src/spaces/copilot/rendu/export/ficheComite.ts
// =============================================================================
// BANQUE-FICHE-1 (lot BANQUE-002 de l'audit AUDIT-BANQUE-1, § 3 défaut de forme n° 1) — Fiche de synthèse pour le
// comité de crédit, en tête du dossier de financement (après la couverture, avant la section 1), sur UNE page.
// Module PUR : il ne calcule rien de neuf. Il REPREND des valeurs déjà produites par l'assemblage du dossier
// (dossierBanque.ts) : lignes du tableau de synthèse (section 1), lignes du tableau « Indicateurs du comité de crédit »
// (section 7, dossierBanqueFinancement.ts), écart du prix de sortie au marché (section 5), points de vigilance
// (section 11), et les pièces DÉCLARÉES par l'utilisateur (piecesDeclarees.ts, annexes A et B).
// Règles : une valeur absente est « non renseignée » (accordée) ou « non déclarée » ; aucun point de vigilance n'est
// créé (3 à 5 sont repris de la section 11) ; seuils = « seuil de vigilance Mimmoza » (SEUILS_COMITE,
// SEUILS_ECART_PRIX_SORTIE) ; jamais « conforme », « purgé » ni « norme bancaire » ; aucune question ouverte.
// Le rendu est celui du modèle générique (champ `fiche` du DocumentExport : documentExportPdf.ts, documentExportWord.ts).
// BANQUE-GARANTIES-1 : tableau « Porteur et références » (2 lignes : références de l'état des opérations, comptes du
// dernier exercice, déclarés) ; ligne GFA de l'état des pièces complétée (forme, coût déclaré, attestation jointe, marge
// indicative « hors bilan calculé ») ; point « prix de revient sous-estimé » de la section 11 repris en une ligne sous
// les indicateurs (toujours visible, hors des 5 points, pour ne pas en évincer un autre ; la fiche tient sur une page).
// =============================================================================
import type { EcartPrixSortie, ReferenceEcln } from '../../../../../supabase/functions/_shared/marche/prixNeuf.ts';
import { libelleReferenceEcart, type TypeMarcheRetenu } from './etudeMarcheDocument.ts';
import { LIB_SEUIL_MIMMOZA, LIB_VENTES_SUPPOSEES, montantPrecommercialisationRetenu, rapprochementCredit, SEUIL_ECART_CREDIT_SOLLICITE_PCT, SEUIL_ECART_RYTHME_VENTES_POINTS, SEUILS_COMITE, SEUILS_ECART_PRIX_SORTIE, type RapprochementCredit } from './dossierBanqueFinancement.ts';
import {
  delaisRecours, etatCommercialisation, LIB_NATURE_FONCIER, LIB_STATUT_GFA, LIB_STATUT_PERMIS, LIB_STATUT_RECOURS, pieceRenseignee, type ClePiece, type PiecesDeclarees,
} from './piecesDeclarees.ts';
import type { ImpactGfa } from './dossierBanquePieces.ts';
import {
  dateFr, estNonRenseigne, eur, grouper, nonRenseignePour, pct, sansConforme, type ElementDocument, type Feu, type SectionDocument,
} from './documentExport.ts';

export const TITRE_FICHE_COMITE = 'Fiche de synthèse pour le comité de crédit';
/** Nombre de points de vigilance repris de la section 11 : 5 au plus (3 au moins quand la section en compte assez). */
export const POINTS_FICHE_MAX = 5;
export const POINTS_FICHE_MIN = 3;
export const LIB_DECLARE = 'déclaré';
/** BANQUE-GARANTIES-1 : préfixe du point « postes non chiffrés » de la section 11 (même texte que dossierBanque.ts). */
const PREFIXE_PRIX_REVIENT = 'Prix de revient sous-estimé';
const NON_RENSEIGNE_LECTURE = 'non renseigné';
const nonDeclare = (f = false, p = false) => `non déclaré${f ? 'e' : ''}${p ? 's' : ''}`;
const declare = (f = false, p = false) => `${LIB_DECLARE}${f ? 'e' : ''}${p ? 's' : ''}`;

export interface EntreesFiche {
  readonly titreProjet: string;
  readonly editeLe: string;
  /** Pré-dossier (ni bilan complet ni parcelle) : dit dans le sous-titre de la fiche. */
  readonly preDossier?: boolean;
  /** Lignes [libellé, valeur, source] du tableau de synthèse (section 1), déjà accordées. */
  readonly synthese: readonly (readonly string[])[];
  /** Lignes du tableau « Indicateurs du comité de crédit » (section 7) : [indicateur, valeur, calcul, seuil, lecture] ; null = pas de bilan complet. */
  readonly indicateurs: readonly (readonly string[])[] | null;
  /** Écart du prix de sortie au marché (section 5) et alerte éventuelle (alerteEcartPrixSortie, seuils D2). */
  readonly ecart: EcartPrixSortie | null;
  readonly alerteEcart: string | null;
  /** BANQUE-MARCHE-RACCORD-1 (facultatif) : repère départemental ECLN de la section 5, pour nommer la référence de l'écart. */
  readonly ecln?: ReferenceEcln | null;
  /** BANQUE-COHERENCE-1 (facultatif) : type de bien retenu pour le marché et substitution éventuelle (dite dans la valeur). */
  readonly typeMarche?: TypeMarcheRetenu | null;
  /** Prix de sortie retenu au bilan, déjà mis en forme (« 5 200 €/m² ») ; null = non renseigné. */
  readonly prixRetenu: string | null;
  /** Pièces effectives (déclarées par l'utilisateur ; objet vide = aucune). */
  readonly pieces: PiecesDeclarees;
  /** Points de vigilance de la section 11, dans leur ordre. */
  readonly vigilance: readonly string[];
  /** Date (JJ/MM/AAAA) du calcul du bilan, si connue. */
  readonly dateCalcul: string | null;
  /** Annexes A et B présentes (pièces déclarées). */
  readonly annexes: boolean;
  /** BANQUE-GARANTIES-1 (facultatif) : renvoi aux annexes quand il diffère de « annexes A et B » (ex. « annexes A à C »). */
  readonly renvoiAnnexes?: string;
  /** BANQUE-GARANTIES-1 (facultatif) : attestation de GFA jointe (pièces jointes) et impact indicatif du coût de GFA déclaré. */
  readonly garanties?: { readonly attestationGfaJointe: boolean; readonly impactGfa: ImpactGfa | null };
  /** BANQUE-DECISIONS-1 (facultatif) : encours maximal du crédit calculé en section 7, rapproché du crédit sollicité déclaré. */
  readonly creditMaxCalcule?: number | null;
}

/** Valeur de la ligne `libelle` (début du libellé) du tableau de synthèse ; absente → forme accordée de « non renseigné ». */
function valeurSynthese(lignes: readonly (readonly string[])[], libelle: string): string {
  const l = lignes.find((x) => x[0] === libelle || x[0].startsWith(libelle));
  return l && l[1] ? l[1] : nonRenseignePour(libelle);
}

/**
 * Question ouverte du chat ou du moteur → constat (aucun « ? » dans la fiche). Forme connue : la base du prix
 * (« … non précisée : TTC ou HT ? comparé tel quel » → « … non précisée, comparé tel quel »). Pure, idempotente.
 */
export function sansQuestionOuverte(t: string): string {
  return t.replace(/\s*:\s*TTC ou HT\s*\?\s*/g, ', ').replace(/\s*\?/g, '');
}

/** Rang d'un point de vigilance pour la fiche (plus petit = plus important pour un comité). */
const PRIORITES: readonly RegExp[] = [
  /^Programme déclaré par le porteur, non vérifié/, // M17-RESERVE-1 : programme non vérifié par une faisabilité (absent sinon)
  /à confirmer avant envoi|à compléter avant envoi/,
  /^Indicateurs : marge/,
  /^Bilan : résultat prévisionnel/,
  /^Indicateurs : fonds propres/,
  /^(?:Indicateurs : pré-commercialisation|Pré-commercialisation)/,
  /^Marché : prix de sortie retenu/,
  /^Appels de fonds VEFA/, // BANQUE-INTEGRATION-3 : vigilance VEFA (BANQUE-TABLEUR-1), même texte que la section 11 et le classeur
  /^Commercialisation : le calcul suppose/, // BANQUE-COHERENCE-1 : hypothèse de rythme de ventes ; aussi en ligne d'indicateur
  /^Sensibilités/,
  /^Financement/,
  /^Bilan : Garantie financière d’achèvement/,
  /^Risque constaté/,
  /^Bilan : .* poste à 0 €/,
  /^Marché/,
  /^Urbanisme : \d+ point/,
];
const rang = (v: string) => { const i = PRIORITES.findIndex((re) => re.test(v)); return i < 0 ? PRIORITES.length : i; };

/** 5 points de vigilance au plus, REPRIS de la section 11 (priorité du comité, puis ordre de la section). Pure. */
export function pointsDeVigilanceFiche(vigilance: readonly string[]): string[] {
  return vigilance.map((v, i) => ({ v, i, r: rang(v) })).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, POINTS_FICHE_MAX)
    .map((x) => sansQuestionOuverte(sansConforme(x.v)));
}

/** Feu d'un indicateur du comité, lu dans la colonne « Lecture » de la section 7 (aucun nouveau calcul). */
function feuIndicateur(valeur: string, lecture: string): { texte: string; feu: Feu } {
  if (estNonRenseigne(valeur) || /^non /.test(valeur)) return { texte: NON_RENSEIGNE_LECTURE, feu: 'neutre' };
  if (lecture === 'au-delà du seuil de vigilance') return { texte: `au-dessus du ${LIB_SEUIL_MIMMOZA}`, feu: 'favorable' };
  if (lecture === 'sous le seuil de vigilance') return { texte: `sous le ${LIB_SEUIL_MIMMOZA}`, feu: 'vigilance' };
  return { texte: 'aucun seuil de vigilance défini', feu: 'neutre' };
}

/** Fiche de synthèse du comité (une page). Pure. */
export function ficheComite(e: EntreesFiche): SectionDocument {
  const p = e.pieces;
  const s = e.synthese;
  const v = (lib: string) => valeurSynthese(s, lib);
  const el: ElementDocument[] = [{ type: 'paragraphe', ton: 'discret', texte: sousTitreFiche(e) }];

  // ── Demande et porteur (montants et noms DÉCLARÉS) ──
  const montantDeclare = (x: number | undefined) => (typeof x === 'number' && Number.isFinite(x) ? `${eur(x)} (${declare()})` : nonDeclare());
  const duree = p.creditDureeMois; // BANQUE-INTEGRATION-3 : champ déclaratif « Durée du crédit sollicité (mois) »
  const net = (t: string | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
  const societe = net(p.promoteurSociete), forme = net(p.promoteurForme), sccv = net(p.sccvNom);
  const formeDejaDite = !!forme && societe.toLowerCase().split(/[\s,.()]+/).includes(forme.toLowerCase());
  const demande: string[][] = [
    ['Crédit sollicité', montantDeclare(p.creditSollicite), 'Société de promotion', societe ? `${societe}${forme && !formeDejaDite ? ` (${forme})` : ''} (${declare(true)})` : nonDeclare(true)],
    ['Apport en fonds propres', montantDeclare(p.apportFondsPropres), 'SCCV de l’opération', sccv ? `${sccv} (${declare(true)})` : nonDeclare(true)],
  ];
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : sous le crédit sollicité déclaré, l'encours maximal CALCULÉ (section 7) et
  // l'écart chiffré, sans jugement. Au-delà du seuil, le point de vigilance de la section 11 est REPRIS ici (même constat)
  // et n'occupe pas l'une des 5 places des points (comme le prix de revient sous-estimé) : la fiche tient sur une page.
  const rapCredit = rapprochementCredit(p.creditSollicite, e.creditMaxCalcule);
  if (rapCredit) demande.push(['Encours maximal calculé', `${eur(rapCredit.encoursMax)} (section 7)`, 'Écart au crédit sollicité', ecartCreditFiche(rapCredit)]);
  if (typeof duree === 'number' && Number.isFinite(duree) && duree > 0) demande.push(['Durée du crédit', `${grouper(duree)} mois (${declare(true)})`, '', '']);
  el.push({ type: 'tableau', titre: 'Demande et porteur', tete: ['Demande', 'Valeur', 'Porteur', 'Valeur déclarée'], lignes: demande });
  // BANQUE-GARANTIES-1 (bloc H) : références et comptes du porteur, DÉCLARÉS (annexe B), deux lignes compactes (une page).
  for (const [lib, val] of lignesPorteurFiche(p)) el.push({ type: 'paragraphe', ton: 'discret', texte: `${lib} : ${val}` });

  // ── Opération et chiffres clés (repris du tableau de synthèse, section 1) ──
  el.push({ type: 'tableau', titre: 'Opération et chiffres clés', tete: ['Opération', 'Valeur', 'Chiffres clés', 'Montant'], lignes: [
    ['Commune', v('Commune'), 'Chiffre d’affaires HT', v('Chiffre d’affaires HT')],
    ['Parcelle', v('Parcelle (référence cadastrale)'), 'Chiffre d’affaires TTC', v('Chiffre d’affaires TTC')],
    ['Surface de plancher (SDP)', v('Surface de plancher (SDP)'), 'Prix de revient (coût total HT)', v('Coût total HT (prix de revient)')],
    ['Surface habitable (SHAB)', v('Surface habitable vendable (SHAB)'), 'Résultat avant impôt', v('Résultat avant impôt')],
    ['Nombre de logements', v('Nombre de logements'), 'Marge sur CA HT', v('Marge sur chiffre d’affaires HT')],
  ] });

  // ── Indicateurs du comité et prix de sortie, avec feux ──
  const ind: string[][] = [], feux: Feu[] = [];
  const S = SEUILS_COMITE;
  const seuilMin = (x: number | null) => (x === null ? 'aucun seuil défini' : `${pct(x)} minimum`);
  const ligneInd = (libelle: string, re: RegExp, seuil: number | null) => {
    const l = e.indicateurs?.find((x) => re.test(x[0]));
    const valeur = l ? l[1] : nonRenseignePour(libelle);
    const f = l ? feuIndicateur(valeur, l[4] ?? '—') : { texte: NON_RENSEIGNE_LECTURE, feu: 'neutre' as Feu };
    ind.push([libelle, valeur, seuilMin(seuil), f.texte]);
    feux.push(f.feu);
  };
  ligneInd('Marge / CA HT', /^Marge \/ chiffre d’affaires HT/, S.margeSurCaHtMinPct);
  ligneInd('Fonds propres / prix de revient', /^Fonds propres \/ prix de revient/, S.fondsPropresSurPrixRevientMinPct);
  // Pré-commercialisation : ligne de la section 7 ; sans bilan complet, part du CA DÉCLARÉE comparée au même seuil
  // (même règle que la vigilance de la section 11, dossierBanqueFinancement.ts).
  const preco = e.indicateurs?.find((x) => /^Pré-commercialisation/.test(x[0]));
  const partDeclaree = typeof p.reservationsPctCa === 'number' && Number.isFinite(p.reservationsPctCa) ? p.reservationsPctCa : null;
  if (preco || partDeclaree === null) ligneInd('Pré-commercialisation / CA TTC', /^Pré-commercialisation/, S.preCommercialisationSurCaTtcMinPct);
  else {
    const sous = partDeclaree < S.preCommercialisationSurCaTtcMinPct;
    ind.push(['Pré-commercialisation / CA', `${pct(partDeclaree)} (${declare()}, taux non calculé)`, seuilMin(S.preCommercialisationSurCaTtcMinPct), sous ? `sous le ${LIB_SEUIL_MIMMOZA}` : `au-dessus du ${LIB_SEUIL_MIMMOZA}`]);
    feux.push(sous ? 'vigilance' : 'favorable');
  }
  // BANQUE-COHERENCE-1 : hypothèse de rythme de ventes du calcul, à côté du constaté (ligne de la section 7, aucun calcul).
  const rythme = e.indicateurs?.find((x) => x[0] === LIB_VENTES_SUPPOSEES);
  if (rythme && /^écart de/.test(rythme[4] ?? '')) {
    const au = / : au-delà du seuil de vigilance$/.test(rythme[4]), sous = / : en deçà du seuil de vigilance$/.test(rythme[4]);
    ind.push(['Ventes supposées au démarrage des travaux (hypothèse du calcul)', rythme[1],
      // Fusion BANQUE-DECISIONS-1 × BANQUE-COHERENCE-1 : la fiche doit tenir sur UNE page avec la ligne « Encours maximal
      // calculé » ET cette ligne ; seuil compacté sur 2 lignes (AVANT : « +10 points maximum au-dessus du constaté », 4 lignes).
      SEUIL_ECART_RYTHME_VENTES_POINTS === null ? 'aucun seuil défini' : `constaté + ${SEUIL_ECART_RYTHME_VENTES_POINTS} points maximum`,
      rythme[4].replace(/ : au-delà du seuil de vigilance$/, ` : au-dessus du ${LIB_SEUIL_MIMMOZA}`).replace(/ : en deçà du seuil de vigilance$/, ` : sous le ${LIB_SEUIL_MIMMOZA}`)]);
    feux.push(au ? 'vigilance' : sous ? 'favorable' : 'neutre');
  }
  // Prix de sortie / marché (D2) : écart calculé en section 5 ; au-dessus du seuil = vigilance.
  const ec = e.ecart;
  if (ec && ec.statut === 'calcule' && ec.ecartPct !== null && ec.referenceUtilisee) {
    const neuf = ec.referenceUtilisee === 'neuf';
    const seuil = neuf ? SEUILS_ECART_PRIX_SORTIE.neufMaxPct : SEUILS_ECART_PRIX_SORTIE.ancienMaxPct;
    ind.push(['Prix de sortie / marché', `${ec.ecartPct > 0 ? '+' : ''}${grouper(ec.ecartPct, 1)} % par rapport ${libelleReferenceEcart(ec, e.ecln, e.typeMarche)}${ec.baseRetenue === null ? ', base du prix non précisée' : ''}`,
      `+${seuil} % maximum (${neuf ? 'neuf' : 'ancien'})`, e.alerteEcart ? `au-dessus du ${LIB_SEUIL_MIMMOZA}` : `sous le ${LIB_SEUIL_MIMMOZA}`]);
    feux.push(e.alerteEcart ? 'vigilance' : 'favorable');
  } else {
    ind.push(['Prix de sortie / marché', nonRenseignePour('Écart'), `+${SEUILS_ECART_PRIX_SORTIE.neufMaxPct} % (neuf) ou +${SEUILS_ECART_PRIX_SORTIE.ancienMaxPct} % (ancien) maximum`, NON_RENSEIGNE_LECTURE]);
    feux.push('neutre');
  }
  // BANQUE-INTEG-NUIT : en-tête court (« Seuil de vigilance Mimmoza » prenait 3 lignes dans une colonne étroite) ; la note
  // sous le tableau dit que ce sont des seuils de vigilance Mimmoza. Marge pour que la fiche tienne sur UNE page.
  el.push({ type: 'tableau', titre: 'Indicateurs du comité', tete: ['Indicateur', 'Valeur', 'Seuil Mimmoza', 'Lecture'], lignes: ind, feux, colonneFeu: 3 });
  el.push({ type: 'paragraphe', ton: 'discret', texte: `Prix de sortie retenu au bilan : ${e.prixRetenu ?? nonRenseignePour('prix')} ; marché (section 5) : ancien ${v('Prix de marché — ancien')}, neuf ${v('Prix de marché — neuf (VEFA)')}. Les seuils sont des seuils de vigilance Mimmoza, pas des exigences de la banque.` });
  // BANQUE-GARANTIES-1 (bloc C) : postes attendus par la banque non chiffrés — point de la section 11 résumé en une ligne.
  const prixRevient = e.vigilance.find((x) => x.startsWith(PREFIXE_PRIX_REVIENT));
  if (prixRevient) el.push({ type: 'paragraphe', ton: 'fort', texte: resumePrixRevient(prixRevient) });

  // ── État des pièces (déclaré / non déclaré) ──
  const pieces: string[][] = [], feuxP: Feu[] = [];
  const piece = (lib: string, cle: ClePiece, detail: () => string, f = false, pl = false) => {
    const ok = pieceRenseignee(p, cle);
    pieces.push([lib, ok ? declare(f, pl) : nonDeclare(f, pl), ok ? detail() || '—' : '—']);
    feuxP.push(ok ? 'neutre' : 'vigilance');
  };
  piece('Maîtrise foncière', 'foncier', () => [p.foncierNature ? LIB_NATURE_FONCIER[p.foncierNature] : null, p.foncierDateSignature ? `signé le ${dateFr(p.foncierDateSignature)}` : null].filter(Boolean).join(', '), true);
  piece('Permis de construire', 'permis', () => {
    const r = delaisRecours(p);
    const statut = [p.permisStatut ? LIB_STATUT_PERMIS[p.permisStatut] : null, p.permisDateObtention ? `le ${dateFr(p.permisDateObtention)}` : null].filter(Boolean).join(' ');
    const recours = p.recoursStatut === 'recours' || p.recoursStatut === 'retrait' ? LIB_STATUT_RECOURS[p.recoursStatut]
      : r.dateIndicative ? `date indicative de fin des délais de recours et de retrait : ${dateFr(r.dateIndicative)} (attestation de non-recours à joindre)`
      : p.permisStatut === 'obtenu' ? 'date indicative de fin des délais de recours non calculée (date d’affichage ou d’obtention non renseignée)' : null;
    return [statut, recours].filter(Boolean).join(' ; ');
  });
  // BANQUE-GARANTIES-1 (bloc I) : forme, coût déclaré, attestation jointe et marge indicative, seulement s'ils sont connus.
  piece('Garantie financière d’achèvement', 'gfa', () => [p.gfaStatut ? LIB_STATUT_GFA[p.gfaStatut] : null, net(p.gfaGarant) || null, ...detailsGfaFiche(p, e.garanties)].filter(Boolean).join(' — '), true);
  // BANQUE-INTEGRATION-3 : avec une grille de prix déclarée, le détail reprend la grille (même montant que le taux de la
  // section 7) ; sans grille, inchangé (nombre et montant global déclarés).
  piece('Préventes (réservations)', 'precommercialisation', () => {
    const retenu = montantPrecommercialisationRetenu(p);
    if (retenu.origine === 'grille' && p.lots?.length) {
      const g = etatCommercialisation(p.lots), nb = g.nbReserves + g.nbActes;
      return `${nb} lot${nb > 1 ? 's' : ''} réservé${nb > 1 ? 's' : ''} ou acté${nb > 1 ? 's' : ''} sur ${g.nbLots} (grille de prix), ${eur(retenu.montant)} TTC`;
    }
    return [typeof p.reservationsNombre === 'number' ? `${p.reservationsNombre} réservation${p.reservationsNombre > 1 ? 's' : ''}` : null,
      typeof p.reservationsMontant === 'number' ? `${eur(p.reservationsMontant)} TTC` : null].filter(Boolean).join(', ');
  }, true, true);
  el.push({ type: 'tableau', titre: 'État des pièces', tete: ['Pièce', 'État', 'Détail déclaré'], lignes: pieces, feux: feuxP, colonneFeu: 1 });

  // ── Principaux points de vigilance (repris de la section 11, aucun créé) ──
  // BANQUE-GARANTIES-1 : le point « prix de revient sous-estimé », déjà repris ci-dessus, n'occupe pas l'une des 5 places.
  const creditRepris = !!rapCredit?.vigilance && e.vigilance.includes(rapCredit.vigilance);
  const points = pointsDeVigilanceFiche(e.vigilance.filter((x) => !x.startsWith(PREFIXE_PRIX_REVIENT) && !(creditRepris && x === rapCredit!.vigilance)));
  el.push({ type: 'paragraphe', ton: 'fort', texte: `Principaux points de vigilance (${points.length + (prixRevient ? 1 : 0) + (creditRepris ? 1 : 0)} sur ${e.vigilance.length} ; liste complète en section 11)` });
  el.push(points.length ? { type: 'puces', items: points } : { type: 'paragraphe', texte: 'Aucun point relevé automatiquement ; l’analyse du comité reste nécessaire.' });

  // BANQUE-RECETTE-1 : sans bilan complet, la fiche ne dit pas « montants repris des sections 7 et 8 » (il n'y en a pas).
  const origine = e.indicateurs
    ? `Montants : calcul Mimmoza${e.dateCalcul ? ` du ${e.dateCalcul}` : ''}, repris sans recalcul (sections 1, 7 et 8).`
    : `Montants : calcul Mimmoza non abouti, aucun montant avancé${e.dateCalcul ? ` ; surfaces du calcul du ${e.dateCalcul} (sections 1 et 6)` : ''}.`;
  el.push({ type: 'paragraphe', ton: 'discret', texte: `${origine} Valeurs « déclarées » : saisies par l’utilisateur, non vérifiées par Mimmoza${e.annexes ? ` (justificatifs à joindre : ${e.renvoiAnnexes ?? 'annexes A et B'})` : ''}.${points.some((x) => x.includes('[H]')) ? ' [H] = hypothèse par défaut, à remplacer par une donnée de l’opération.' : ''}` });
  return { titre: TITRE_FICHE_COMITE, elements: el };
}

/**
 * BANQUE-GARANTIES-1 — deux lignes « Porteur et références » de la fiche : décompte de l'état des opérations DÉCLARÉ
 * (logements des opérations réalisées, s'ils sont tous connus) et comptes du dernier exercice déclaré. Aucun calcul
 * nouveau hors décompte ; absent : « non déclarées » / « non déclarés ». Pure.
 */
export function lignesPorteurFiche(p: PiecesDeclarees): [string, string][] {
  const ops = p.operations ?? [];
  let refs = nonDeclare(true, true);
  if (ops.length) {
    const n = (st: string) => ops.filter((o) => o.statut === st).length;
    const real = ops.filter((o) => o.statut === 'realise');
    const lg = real.length && real.every((o) => typeof o.logements === 'number') ? ` (${grouper(real.reduce((a, o) => a + (o.logements ?? 0), 0))} logements)` : '';
    const sans = ops.length - n('realise') - n('en_cours') - n('projete');
    refs = `${n('realise')} réalisée${n('realise') > 1 ? 's' : ''}${lg}, ${n('en_cours')} en cours, ${n('projete')} projetée${n('projete') > 1 ? 's' : ''}${sans ? `, ${sans} sans statut` : ''} (${declare(true, true)})`;
  }
  const dernier = [...(p.comptesSociete ?? [])].sort((a, b) => (b.exercice ?? 0) - (a.exercice ?? 0))[0];
  let comptes = nonDeclare(false, true);
  if (dernier) {
    const m = (x: number | undefined, lib: string, nr: string) => (typeof x === 'number' && Number.isFinite(x) ? `${lib} ${eur(x)}` : `${lib} ${nr}`);
    comptes = `${typeof dernier.exercice === 'number' ? `exercice ${dernier.exercice}` : 'exercice non renseigné'} : ${m(dernier.caEur, 'CA', 'non renseigné')}, ${m(dernier.resultatEur, 'résultat', 'non renseigné')}, ${m(dernier.fondsPropresEur, 'fonds propres', 'non renseignés')} (${declare(false, true)})`;
  }
  return [['Porteur — références (état des opérations)', refs], ['Porteur — comptes de la société (dernier exercice)', comptes]];
}

const FORME_GFA_COURTE = { ouverture_credit: 'ouverture de crédit', cautionnement: 'cautionnement' } as const;
/** Détails GFA de la fiche (forme, coût déclaré, attestation jointe, marge indicative) : seulement ce qui est connu. Pure. */
export function detailsGfaFiche(p: PiecesDeclarees, g: EntreesFiche['garanties']): string[] {
  const d: string[] = [];
  if (p.gfaForme) d.push(FORME_GFA_COURTE[p.gfaForme]);
  // Montant déclaré prioritaire (c'est lui que retient l'information indicative) ; sinon le pourcentage déclaré du CA HT.
  // BANQUE-GFA-CHAT-1 : l'ancienne saisie en % du CA TTC est dite « à ressaisir » ; coût dans le bilan → « déjà au bilan ».
  const cout = typeof p.gfaCoutEur === 'number' ? eur(p.gfaCoutEur) : typeof p.gfaCoutPctCaHt === 'number' ? `${pct(p.gfaCoutPctCaHt)} du CA HT` : '';
  const imp = g?.impactGfa;
  if (cout) d.push(`coût déclaré ${cout}${imp?.etat === 'calcule' ? ` (marge indicative ${pct(imp.margeIndicativePct)}, hors bilan calculé)` : imp?.etat === 'deja_au_bilan' ? ' (déjà au bilan)' : ''}`);
  else if (imp?.etat === 'deja_au_bilan') d.push(`coût ${eur(imp.posteGfaEur)} (déjà au bilan)`);
  else if (typeof p.gfaCoutPct === 'number') d.push(`coût à ressaisir (ancienne saisie ${pct(p.gfaCoutPct)} du CA TTC)`);
  if (g?.attestationGfaJointe) d.push('attestation jointe');
  return d;
}

/**
 * BANQUE-GARANTIES-1 — résumé d'une ligne du point « prix de revient sous-estimé » de la section 11 (nombre de postes
 * repris du texte, aucun nouveau calcul). Pure.
 */
export function resumePrixRevient(point: string): string {
  const n = /^Prix de revient sous-estimé : (\d+) poste/.exec(point)?.[1];
  if (!n) return sansQuestionOuverte(sansConforme(point));
  const s = Number(n) > 1 ? 's' : '';
  return `Prix de revient sous-estimé : ${n} poste${s} attendu${s} par la banque non chiffré${s} au bilan, marge surestimée d’autant (section 11).`;
}

/**
 * BANQUE-DECISIONS-1 — cellule « Écart au crédit sollicité » de la fiche : écart chiffré du crédit sollicité (déclaré) à
 * l'encours maximal calculé, et rappel du seuil s'il est dépassé (constat, jamais un jugement). Pure.
 */
export function ecartCreditFiche(r: RapprochementCredit): string {
  if (r.ecartPct === null) return 'aucun crédit tiré par le calcul';
  const e = `${r.ecartPct > 0 ? '+' : r.ecartPct < 0 ? '−' : ''}${pct(Math.abs(r.ecartPct))}`;
  return Math.abs(r.ecartPct) > SEUIL_ECART_CREDIT_SOLLICITE_PCT ? `${e}, au-delà du seuil de ${pct(SEUIL_ECART_CREDIT_SOLLICITE_PCT)}` : e;
}

/** Sous-titre de la fiche (nom du projet, mention pré-dossier, date d'édition). Pure. */
export const sousTitreFiche = (e: Pick<EntreesFiche, 'titreProjet' | 'editeLe' | 'preDossier'>): string =>
  `${e.titreProjet} · ${e.preDossier ? 'pré-dossier de financement · ' : ''}édition du ${dateFr(e.editeLe)}`;

/** Tous les textes de la fiche (contrôles des tests). */
export function textesFiche(f: SectionDocument): string[] {
  const t: string[] = [f.titre];
  for (const x of f.elements) {
    if (x.type === 'paragraphe') t.push(x.texte);
    else if (x.type === 'puces') t.push(...x.items);
    else if (x.type === 'tableau') t.push(...(x.titre ? [x.titre] : []), ...x.tete, ...x.lignes.flat());
    else if (x.type === 'encadre') t.push(...x.lignes);
    else t.push(x.legende);
  }
  return t;
}
