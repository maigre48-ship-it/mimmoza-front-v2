// supabase/functions/_shared/urbanisme/ruptures.ts
// =============================================================
// URBA-RUPTURES-1 (09/12/2026) — corrections des ruptures 4, 5 et 6 du banc « Parcours complet » (PARCOURS-BANC-4),
// derrière l'interrupteur COPILOT_URBA_RUPTURES (ÉTEINT par défaut ; lu par plu-reglement-v1, jamais par ce module).
//   · R4 — terrain déjà bâti (Paris 11e BL0012) : bâtiments BD TOPO sur la parcelle → alerte d'information ;
//   · R5 — nombre de niveaux écrit dans une prescription graphique (« R+2+A », Castelnau-le-Lez CM0412) → chiffre
//     `niveaux_max` contrôlable (aucune hauteur en mètres n'en est déduite) ; périmètre d'attente (PAPAG) → alerte ;
//   · R6 — servitude PM1 sans aléa dans son nom : rattachée au PPRI quand le GPU publie sur la parcelle une information
//     « PPR » (typeinf 21) dont le LIBELLÉ dit l'inondation (risques.ts, option `recouperPm1`).
// Le retrait non chiffré (R4, enveloppe à 0 m²) est traité dans enveloppe.ts (option `urbaRuptures`).
// Module PUR : aucun réseau, aucune horloge. Rien n'est inventé : une source absente donne « non vérifié ».
//
// Sources citées :
//   · Standard CNIG PLU v2024-01 (https://cnig.gouv.fr/IMG/pdf/231220_standard_cnig_plu_v2024-01.pdf, lu le 09/12/2026) :
//     prescription 05-07 « Secteur de projet en attente d'un projet d'aménagement global » (L151-41 5°, R151-32), p. 30 ;
//     prescription 39-02 « hauteur maximale » (R151-39), p. 34 ; information 21-00 « Projet de plan de prévention des
//     risques » (L562-2 du code de l'environnement, R151-53 9°), p. 37 — le code 21 ne dit PAS l'aléa : l'inondation est
//     lue dans le libellé publié, jamais déduite du code.
//   · Code de l'urbanisme, art. L151-41 5° (cité par la fiche « PAPAG » de la DDTM de l'Aude, mise à jour le 22/05/2018,
//     https://www.centres-bourgs.logement.gouv.fr/IMG/pdf/fiche_papag.pdf, lue le 09/12/2026) : « pour une durée au plus
//     de 5 ans », interdiction des « constructions ou installations d'une superficie supérieure à un seuil défini par le
//     règlement » ; « l'adaptation, le changement de destination, la réfection ou l'extension limitée » des
//     constructions existantes restent autorisés.
//   · BD TOPO® (IGN), couche BDTOPO_V3:batiment, WFS de la Géoplateforme (lecture : ../extension/bdtopoParcelle.ts,
//     même règle « sur la parcelle » que le Studio : la moitié au moins de l'emprise dans le contour cadastral).
// =============================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { anneauParcelle, batimentsSurParcelle, contourEnLambert93, lireBatimentsWfs, MENTION_BDTOPO, type BatimentBdTopo } from '../extension/bdtopoParcelle.ts';
import type { AlerteGabarit, ChiffresUrbanisme } from './chiffres.ts';
import { lireNotationNiveaux } from './chiffres.ts';
import type { ContrainteGraphique } from './graphiques.ts';
import type { Geometrie } from './enveloppe.ts';

export const INTERRUPTEUR_URBA_RUPTURES = 'COPILOT_URBA_RUPTURES';
/** Lecture de l'interrupteur (valeur exacte « actif », comme COPILOT_URBA_CHIFFRES) : le lecteur est injecté. */
export const urbaRupturesActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_URBA_RUPTURES) === 'actif';

export const SOURCE_CNIG_PLU = 'Standard CNIG PLU v2024-01 (cnig.gouv.fr, 231220_standard_cnig_plu_v2024-01.pdf)';

export type CodeAlerteUrbanisme = 'terrain_deja_bati' | 'bati_non_verifie' | 'perimetre_attente';

export interface AlerteUrbanisme {
  code: CodeAlerteUrbanisme;
  /** « information » : fait constaté par une source ; « a_verifier » : point qui peut bloquer le projet. */
  nature: 'information' | 'a_verifier';
  message: string;
  source: string;
  /** Détails lus (identifiants, valeurs), jamais complétés. */
  details: string[];
}

// ── R4 : terrain déjà bâti ────────────────────────────────────────────────────

const fr = (n: number, p = 1) => String(Math.round(n * 10 ** p) / 10 ** p).replace('.', ',');

function aireL93(a: readonly (readonly [number, number])[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const [x0, y0] = a[i]!, [x1, y1] = a[(i + 1) % a.length]!; s += x0 * y1 - x1 * y0; }
  return Math.abs(s) / 2;
}
/** Emprise d'un bâtiment : anneau extérieur moins les trous (anneaux suivants). */
const empriseBatiment = (b: BatimentBdTopo) => Math.max(0, aireL93(b.anneaux[0]!) - b.anneaux.slice(1).reduce((s, r) => s + aireL93(r), 0));

/**
 * Bâtiments BD TOPO sur la parcelle (réponse WFS brute, Lambert-93) → alerte « terrain déjà bâti ». Réponse absente :
 * alerte « bâti non vérifié » (aucune affirmation). Réponse lue sans bâtiment sur la parcelle : null (la BD TOPO peut
 * ignorer un bâtiment récent : on ne dit pas « terrain nu »).
 */
export function alerteTerrainBati(p: { batimentsWfs: unknown; geometrie: Geometrie | null; dateConsultation: string }): AlerteUrbanisme | null {
  const src = `BD TOPO® (IGN), couche BDTOPO_V3:batiment, WFS de la Géoplateforme, consultée le ${p.dateConsultation.slice(0, 10).split('-').reverse().join('/')} — ${MENTION_BDTOPO}`;
  const anneau = anneauParcelle(p.geometrie);
  if (p.batimentsWfs === undefined || p.batimentsWfs === null || !anneau) {
    return { code: 'bati_non_verifie', nature: 'a_verifier', message: `Bâti existant non vérifié (${!anneau ? 'contour cadastral inconnu' : 'BD TOPO non lue'}) : un terrain déjà bâti demande d'étudier démolition, surélévation ou réhabilitation — à vérifier sur place.`, source: src, details: [] };
  }
  const lu = lireBatimentsWfs(p.batimentsWfs);
  const contour = contourEnLambert93(anneau);
  const sur = batimentsSurParcelle(lu.batiments, contour).filter((b) => !b.legere);
  if (!sur.length) return null;
  const empriseTotale = sur.reduce((s, b) => s + empriseBatiment(b), 0);
  const details = sur.map((b) => [
    b.id, `emprise ${fr(empriseBatiment(b), 0)} m²`,
    b.hauteurM !== null ? `hauteur ${fr(b.hauteurM)} m` : 'hauteur non publiée',
    b.etages !== null ? `${b.etages} étage(s) publiés` : 'nombre d’étages non publié',
    b.usage ? `usage « ${b.usage} »` : null, b.dateModification ? `fiche modifiée le ${b.dateModification.slice(0, 10).split('-').reverse().join('/')}` : null,
  ].filter(Boolean).join(', '));
  details.push(...lu.avertissements);
  return {
    code: 'terrain_deja_bati', nature: 'information',
    message: `Terrain déjà bâti : ${sur.length} bâtiment(s) de la BD TOPO sur la parcelle (emprise cumulée ≈ ${fr(empriseTotale, 0)} m²). Démolition, surélévation ou réhabilitation à étudier ; l'enveloppe théorique ne tient pas compte de l'existant.`,
    source: src, details,
  };
}

// ── R5 : périmètre d'attente (PAPAG) ──────────────────────────────────────────

const RE_PAPAG = /\bPAPAG\b|p[ée]rim[eè]tre\s+d.attente|attente\s+d.un\s+projet\s+d.am[ée]nagement|projet\s+d.am[ée]nagement\s+global/i;

/** Prescription « secteur de projet en attente » (CNIG 05-07, ou libellé explicite) → alerte, seuil cité s'il est écrit. */
export function alertesPerimetreAttente(graphiques: readonly ContrainteGraphique[]): AlerteUrbanisme[] {
  return graphiques.filter((g) => (g.codes ?? '').replace(/\s/g, '') === '05/07' || RE_PAPAG.test(`${g.libelle} ${g.texte ?? ''}`)).map((g) => {
    const seuil = /(\d+(?:[.,]\d+)?)\s*m(?:²|2)(?![a-z0-9])/i.exec(g.texte ?? '');
    return {
      code: 'perimetre_attente' as const, nature: 'a_verifier' as const,
      message: `Périmètre d'attente de projet d'aménagement global (« ${g.libelle} »${g.codes ? `, code ${g.codes}` : ''}) : constructibilité gelée, à vérifier en mairie. ` +
        `Code de l'urbanisme, art. L151-41 5° : pour 5 ans au plus, les constructions d'une superficie supérieure au seuil fixé par le règlement sont interdites ; adaptation, changement de destination, réfection ou extension limitée de l'existant restent possibles.` +
        (seuil ? ` Valeur écrite dans l'attribut « txt » du GPU : « ${g.texte} » (seuil probable, à confirmer au règlement).` : ' Seuil non écrit dans les attributs du GPU : à lire au règlement.') +
        ' Date d\'institution (et donc d\'échéance) non publiée au GPU : à demander en mairie.',
      source: `${g.source} ; ${SOURCE_CNIG_PLU}, prescription 05-07, p. 30`,
      details: [g.renvoi],
    };
  });
}

// ── R5 : niveaux écrits dans une prescription graphique ───────────────────────

/**
 * Complète `niveaux_max` à partir d'une prescription graphique dont un attribut porte la notation (« R+2+A ») quand le
 * règlement écrit n'a donné aucun nombre de niveaux. Plusieurs valeurs différentes : rien n'est retenu (raison donnée).
 * Aucune hauteur en mètres n'est déduite. Renvoie une COPIE.
 */
export function niveauxDepuisGraphiques(c: ChiffresUrbanisme, graphiques: readonly ContrainteGraphique[], lienCarte: string | null): ChiffresUrbanisme {
  if (c.niveaux_max) return c;
  const lus = graphiques.filter((g) => g.statut === 'valeur_lue' && g.valeur?.cle === 'niveaux_max' && !g.valeur.cote_ngf);
  if (!lus.length) return c;
  const valeurs = [...new Set(lus.map((g) => g.valeur!.valeur))];
  const sansAncien = c.non_chiffres.filter((n) => n.champ !== 'niveaux_max');
  if (valeurs.length > 1) {
    return { ...c, non_chiffres: [...sansAncien, { champ: 'niveaux_max', raison: `plusieurs nombres de niveaux reportés au plan sur la parcelle (${lus.map((g) => `« ${g.texte ?? g.valeur!.extrait} »`).join(' ; ')}) : à trancher sur le plan`, article: null, page: null, extrait: null, valeurs_citees: valeurs }] };
  }
  const g = lus[0]!;
  const notation = lireNotationNiveaux(`${g.texte ?? ''} ${g.libelle}`) ?? lireNotationNiveaux(g.valeur!.extrait);
  const memeValeur = !!notation && notation.niveaux === g.valeur!.valeur;
  const reserves = [
    `Valeur lue dans l'attribut « ${g.valeur!.lue_dans} » d'une prescription du Géoportail de l'urbanisme (« ${g.libelle} »${g.codes ? `, code ${g.codes}` : ''}), pas dans le règlement écrit : aucune hauteur en mètres n'en est déduite.`,
    ...(memeValeur && (notation!.attique || notation!.combles) ? [`« ${notation!.notation} » : le niveau « ${notation!.attique ? 'A' : 'C'} » est lu comme ${notation!.attique ? 'un attique' : 'des combles'} admis en plus — signification à vérifier dans la légende du plan et le règlement.`] : []),
    'Emprise exacte de la prescription à lire sur le plan de zonage.',
  ];
  return {
    ...c,
    niveaux_max: {
      valeur: g.valeur!.valeur,
      source: { document: `Géoportail de l'urbanisme — prescription « ${g.libelle} »${g.codes ? ` (code CNIG ${g.codes})` : ''}`, article: null, page: null, extrait: `${g.valeur!.lue_dans} = « ${g.texte ?? g.valeur!.extrait} »`, lien: lienCarte },
      origine: 'prescription_graphique',
      reserves,
      notation: memeValeur ? notation!.notation : g.valeur!.extrait,
      attique: !!(memeValeur && notation!.attique),
      combles: !!(memeValeur && notation!.combles),
    },
    non_chiffres: sansAncien,
  };
}

/** Alertes de la synthèse → alertes du contrôle de gabarit (« information » : elles ne comptent ni comme dépassement ni comme non contrôlé). */
export function alertesPourGabarit(a: readonly AlerteUrbanisme[]): AlerteGabarit[] {
  return a.filter((x) => x.code !== 'bati_non_verifie').map((x) => ({ champ: 'contexte' as const, nature: 'information' as const, message: x.message, valeur_projet: null, valeur_reglement: null, unite: '', source: null }));
}
