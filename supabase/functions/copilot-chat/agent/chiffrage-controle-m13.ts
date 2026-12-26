// supabase/functions/copilot-chat/agent/chiffrage-controle-m13.ts
// =============================================================================
// CHIFFRAGE-CONTROLE-1 (16/12/2026) — contrôle du coût des travaux du bilan de la mission à la carte (M13).
// INTERRUPTEUR : COPILOT_CHIFFRAGE_CONTROLE=actif (ÉTEINT par défaut). Éteint : M13 est STRICTEMENT celui d'avant.
//
// Même contrôle que le chat (`_shared/finance/controleCoutTravaux.ts`) appliqué au bilan AFFICHÉ par M13 :
//   · verdict face à la fourchette de référence (typologie selon les niveaux du programme M06, zone ABC lue dans la
//     source du coût au barème quand elle y figure) ;
//   · marge rejouée par le MÊME moteur au foncier affiché (prix saisi, sinon charge foncière admissible) ;
//   · bilan à rebours : charge foncière admissible recalculée au CENTRE de la fourchette (ce que le terrain vaudrait si
//     le coût des travaux était au centre) — c'est la question du promoteur ;
//   · rien n'est rejoué quand le coût vient d'un chiffrage par corps d'état du service moteur (M12a / M12b) : il fait foi ;
//     PLANS-MOTEUR-2 : un chiffrage de la maquette PROPOSÉE (barème, ±20 %) est contrôlé et rejoué comme un ratio.
// Aucun montant de M13 n'est modifié. Module PUR.
// =============================================================================

import { DEDUCTION_SDP_PARTIES_COMMUNES, baremeAligneActif, chiffrageControleActif, controlerCoutTravaux, normaliserZone, type AlignementControle, type ControleCoutTravaux } from '../../_shared/finance/controleCoutTravaux.ts';
import { calculerBilanUnique } from '../../_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../_shared/finance/bilan/inversion.ts';
import { arrondirBilan, enEuros, entreesDepuisProgramme, type BilanArrondi, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { couper } from '../../_shared/texte/client.ts';

const lireDeno = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);
/** Interrupteur lu dans l'environnement de la fonction Edge quand aucun lecteur n'est fourni. */
export function chiffrageControleM13Actif(lire?: (k: string) => string | undefined): boolean {
  return chiffrageControleActif(lire ?? lireDeno);
}

/** Zone ABC citée dans la source du coût au barème (« … zone B1, … ») ; null sinon. */
export function zoneDeLaSource(source: string | null | undefined): string | null {
  const m = typeof source === 'string' ? /\bzone\s+(A\s?bis|ABIS|Abis|A|B1|B2|C)\b/i.exec(source) : null;
  return m ? normaliserZone(m[1]) : null;
}

export interface EntreeControleM13 {
  /** Entrées du bilan de M13 (celles du bilan affiché). */
  readonly entrees: EntreesProgramme;
  /** Bilan affiché par M13 (au prix saisi, sinon à la charge foncière admissible). */
  readonly bilan: BilanArrondi;
  /** Foncier du bilan affiché, € HT. */
  readonly foncierEur: number;
  /** true : bilan à rebours (foncier = charge foncière admissible) ; false : prix d'acquisition saisi. */
  readonly rebours: boolean;
  readonly niveaux: number | null;
  /** Source du coût au barème (LIVRABLES-UX-1), pour la zone ABC ; null : défaut du moteur. */
  readonly sourceCout: string | null;
  /** true : coût issu d'un chiffrage par corps d'état (rien n'est rejoué). */
  readonly chiffrageParLot: boolean;
  /**
   * PLANS-MOTEUR-2 : coût issu du chiffrage de la MAQUETTE PROPOSÉE (M12a / M12b au barème, ±20 %) : contrôlé comme un
   * ratio (chiffrageParLot = false) et dit. Absent : texte d'avant.
   */
  readonly chiffrageAuBareme?: boolean;
  /**
   * BAREME-UNIQUE-2 (COPILOT_BAREME_ALIGNE ; voir alignementM13) : bâtiment chiffré et base de prix du chiffrage de la
   * maquette. Absent : contrôle d'avant. Présent : contrôle au même périmètre, rejeu « même bilan, seul le bâtiment change »
   * (lots 01 et 18 du chiffrage gardés).
   */
  readonly alignement?: AlignementControle | null;
}

/**
 * BAREME-UNIQUE-2 — champs à passer à controleCoutM13 pour un chiffrage au barème de la maquette : `{ alignement }` si
 * l'interrupteur COPILOT_BAREME_ALIGNE est allumé ET si M12a a transmis le bâtiment chiffré ; sinon `{}` (entrée d'avant).
 */
export function alignementM13(cout: { readonly maquette?: AlignementControle | null } | null | undefined, lire: (k: string) => string | undefined = lireDeno): { alignement?: AlignementControle } {
  return cout?.maquette && baremeAligneActif(lire) ? { alignement: cout.maquette } : {};
}

export interface ControleM13 {
  readonly controle: ControleCoutTravaux;
  readonly avertissement: string;
  readonly markdown: string;
  readonly charge_fonciere_au_central_eur?: number;
}

const fr0 = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Contrôle du coût de M13. Pure ; null si le contrôle n'a rien à dire (coût ou SDP absents). */
export function controleCoutM13(e: EntreeControleM13): ControleM13 | null {
  const sdp = e.entrees.sdpM2;
  // BAREME-UNIQUE-2 : aligné, `c` est un coût au m² de la SDP estimée du bâtiment chiffré ; seul le bâtiment change
  // (lots 01 et 18 du chiffrage gardés, au lieu des VRD et extérieurs en % du ratio). Sinon : rejeu d'avant.
  const al = e.alignement ?? null;
  const sdpAl = al ? Math.round(al.sdpBatimentM2 * (1 - DEDUCTION_SDP_PARTIES_COMMUNES) * 100) / 100 : 0; // = sdp_reference_m2 du contrôle (typologie collectif supposée)
  const lotsVrd = (e.entrees.travauxParLot?.lots ?? []).filter((l) => l.code === '01' || l.code === '18');
  const avecCout = (c: number) => al && e.entrees.travauxParLot
    ? entreesDepuisProgramme({ ...e.entrees, travauxParLot: { ...e.entrees.travauxParLot, lots: [...lotsVrd, { code: '00', libelle: 'Bâtiment au barème (contrôle)', montantHT: Math.round(c * sdpAl * 100) / 100, origine: 'contrôle du coût des travaux' }] } })
    : entreesDepuisProgramme({ ...e.entrees, coutTravauxEurM2Sdp: c, travauxEur: undefined, travauxParLot: undefined });
  const controle = controlerCoutTravaux({
    sdpM2: sdp, bilan: e.bilan, typologie: null, niveaux: e.niveaux, gamme: null, zoneAbc: zoneDeLaSource(e.sourceCout), placesSousSol: null,
    ...(al ? { alignement: al } : {}),
    rejouer: e.chiffrageParLot ? null : (c) => {
      const r = avecCout(c);
      if (r.manques.length) return null;
      const b = arrondirBilan(calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: e.foncierEur } }));
      return { resultat_eur: b.resultat_eur, marge_sur_ca_pct: b.marge_sur_ca_pct };
    },
  });
  if (controle.verdict === 'non_controle') return null;
  // Bilan à rebours, coût sous le centre : charge foncière admissible au CENTRE de la fourchette (même moteur, même cible).
  let cfCentral: number | undefined;
  if (e.rebours && !e.chiffrageParLot && controle.cout_retenu_eur_m2_sdp < controle.reference.central_eur_m2_sdp) {
    const r = avecCout(controle.reference.central_eur_m2_sdp);
    const inv = r.manques.length ? null : chargeFonciereMaximale(r.entrees);
    if (inv && inv.chargeFonciereMax !== null) cfCentral = inv.chargeFonciereMax;
  }
  const phraseCf = cfCentral !== undefined
    ? `Avec un coût des travaux au centre de la fourchette (${fr0(controle.reference.central_eur_m2_sdp)} €/m² SDP), la charge foncière admissible serait de ${enEuros(cfCentral)} HT au lieu de ${enEuros(e.foncierEur)} HT (${enEuros(cfCentral - e.foncierEur)}).`
    : null;
  const ref = controle.reference;
  const markdown = [
    '### Contrôle du coût des travaux',
    ...(e.chiffrageAuBareme ? ['- Le coût des travaux vient du chiffrage par corps d’état de la maquette proposée (M12, barème Mimmoza, précision ±20 %) : c’est une estimation, contrôlée ici comme un ratio — elle ne fait pas foi sans ce contrôle.'] : []),
    ...controle.phrases.slice(0, -1).map((p) => `- ${p}`),
    ...(phraseCf ? [`- ${phraseCf}`] : []),
    '',
    '| Repère | €/m² SDP HT |\n|---|---|',
    `| Coût bâtiment retenu par le bilan | ${fr0(controle.cout_retenu_eur_m2_sdp)} |`,
    `| Fourchette de référence — bas | ${fr0(ref.bas_eur_m2_sdp)} |`,
    `| Fourchette de référence — centre | ${fr0(ref.central_eur_m2_sdp)} |`,
    `| Fourchette de référence — haut | ${fr0(ref.haut_eur_m2_sdp)} |`,
    '',
    '| Poste | Montant HT | Part | Nature |\n|---|---|---|---|',
    ...controle.ventilation.map((l) => `| ${l.libelle} | ${enEuros(l.montant_eur)} | ${String(l.part_pct).replace('.', ',')} % | ${l.nature === 'repartition_type' ? 'répartition type [H]' : 'poste du bilan'} |`),
    `| **Coût de construction complet** | **${enEuros(controle.cout_construction_complet_eur)}** | 100 % | ${fr0(controle.cout_construction_complet_eur_m2_sdp)} €/m² SDP |`,
    '',
    `_${controle.mention}_`,
  ].join('\n');
  const fourchette = `fourchette ${fr0(ref.bas_eur_m2_sdp)} – ${fr0(ref.haut_eur_m2_sdp)} €/m² (centre ${fr0(ref.central_eur_m2_sdp)})`;
  const retenu = `${fr0(controle.cout_retenu_eur_m2_sdp)} €/m² SDP retenu`;
  const avertissement = controle.verdict === 'sous_fourchette'
    ? `ATTENTION — coût des travaux SOUS la fourchette de référence Mimmoza : ${retenu}, ${fourchette} ; la marge est probablement surestimée (voir « Contrôle du coût des travaux »).`
    : controle.verdict === 'bas_de_fourchette' ? `Coût des travaux dans le BAS de la fourchette de référence Mimmoza : ${retenu}, ${fourchette} ; à confirmer par un chiffrage.`
    : controle.verdict === 'au_dessus' ? `Coût des travaux AU-DESSUS de la fourchette de référence Mimmoza : ${retenu}, ${fourchette} ; vérifiez les doubles comptes.`
    : `Coût des travaux dans la fourchette de référence Mimmoza : ${retenu}, ${fourchette}.`;
  return {
    controle, markdown, avertissement: couper(avertissement, 300),
    ...(cfCentral !== undefined ? { charge_fonciere_au_central_eur: cfCentral } : {}),
  };
}
