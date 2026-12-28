// supabase/functions/copilot-chat/agent/mission-m13-chiffrage.ts
// =============================================================================
// CHIFFRAGE-1 (12/12/2026) — le chiffrage par corps d'état (M12a, ou M12b) alimente le bilan promoteur (M13).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M13_CHIFFRAGE=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume).
// Éteint : M13, M12a et M12b sont STRICTEMENT ceux d'avant (mêmes objets, mêmes textes).
//
// Le catalogue annonce « M13 : M12a à la place du ratio ». Jusqu'ici M13 ne lisait pas M12a. Deux cas, un seul calcul
// (moteur unique de bilan, `travauxParLot`, jamais une addition ni une moyenne des deux sources) :
//   (a) M12a est DÉJÀ livré quand M13 s'exécute (reprise, M13 en attente d'une réponse…) : M13 prend les lots du
//       chiffrage à la place du ratio €/m², dit la source et montre l'écart avec le ratio ;
//   (b) M13 est livré AVANT M12a (cas ordinaire : la maquette du moteur est longue) : à sa livraison, M12a / M12b
//       ajoute le bilan recalculé avec le chiffrage, à côté de celui de M13, avec l'écart. Le bilan de M13 n'est PAS
//       remplacé ; rien n'est débité en plus ; si le « second bilan » de M07 a déjà montré ce calcul, il n'est pas répété.
// Rien n'est inventé : les montants sont ceux que M12a a livrés (totaux par lot de la DPGF du service moteur) ; contrôle
// Σ lots = total (1 €) avant toute reprise ; ouvrages non chiffrés dits (total partiel).
// Module PUR (aucun réseau, aucune base, aucune horloge).
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { MENTION_PROFESSIONNEL, type CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc, BlocSyntheseFinanciere, Chiffre } from '../../_shared/conversation/blocs.ts';
import type { ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { calculerBilanUnique } from '../../_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../_shared/finance/bilan/inversion.ts';
import { entreesDepuisProgramme, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import type { LotTravaux } from '../../_shared/finance/bilan/types.ts';
import { MENTION_ECONOMISTE } from '../../_shared/finance/hypothesesCout.ts';
import { bilanAvecDpgfMoteur, controlerTotauxDpgf, noteVrdExterieursDpgf, type RetourMoteur, type SortiesMission } from '../../_shared/projet/pontMission.ts';
import { prixRetenuParM13, sortiesAvecPrixM13 } from '../../_shared/mission-file/dossierMoteur.ts';
import { CLE_LIVRABLES_MOTEUR } from '../../_shared/mission-file/livrablesMoteur.ts';

/** PLANS-MOTEUR-2 : préfixe du travail des chiffrages tirés de la maquette proposée (= PREFIXE_TRAVAIL_MAQUETTE de mission-plans-maquette.ts, testé égal). */
const PREFIXE_TRAVAIL_MAQUETTE = 'maquette:';

export const INTERRUPTEUR_MISSION_M13_CHIFFRAGE = 'COPILOT_MISSION_M13_CHIFFRAGE';
/** SEULE la valeur exacte « actif » allume. */
export function m13ChiffrageActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_MISSION_M13_CHIFFRAGE) === 'actif';
}

export { MENTION_ECONOMISTE };

type Livres = ReadonlyMap<CodeModule, ResultatModule>;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr0 = (v: number): string => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const eur = (v: number): string => `${v < 0 ? '−' : ''}${fr0(Math.abs(v))} €`;
const signe = (v: number): string => `${v > 0 ? '+' : ''}${eur(v)}`;
const pct1 = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${(Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace('.', ',')} %`;

/** Coût des travaux tiré d'un chiffrage LIVRÉ dans la mission. */
export interface CoutChiffre {
  /** Module qui a livré le chiffrage. */
  readonly code: 'M12a' | 'M12b';
  readonly retour: RetourMoteur;
  /** Lots strictement positifs, tels que le moteur unique de bilan les attend. */
  readonly lots: readonly LotTravaux[];
  /** Taux d'aléas du chiffrage, en % ; null : non transmis (le défaut du bilan reste, dit [H]). */
  readonly aleasPct: number | null;
  /** Source affichée du coût des travaux. */
  readonly source: string;
  /** BAREME-UNIQUE-2 : bâtiment chiffré (maquette proposée), seulement si M12a l'a transmis (COPILOT_BAREME_ALIGNE). */
  readonly maquette?: { readonly sdpBatimentM2: number; readonly coefGeographique: number; readonly sourceGeographique: string; readonly dateValeur: string | null; readonly logements?: number | null; readonly ascenseur?: boolean | null; readonly sousSol?: boolean | null };
}

/**
 * Chiffrage par corps d'état livré dans la mission : M12a (`donnees.chiffrage`), sinon M12b (`donnees.dpgf`, mêmes
 * montants). Lecture SANS confiance : total HT fini et positif, détail par lot présent, Σ lots = total (1 €). null : pas
 * de chiffrage livré, ou chiffrage inutilisable (le bilan garde alors le ratio, comme avant).
 */
export function coutDepuisChiffrage(livres: Livres): CoutChiffre | null {
  for (const code of ['M12a', 'M12b'] as const) {
    const d = obj(obj(livres.get(code)?.donnees)[code === 'M12a' ? 'chiffrage' : 'dpgf']);
    const total = nb(d.total_ht);
    if (total === null) continue;
    const parLot = (Array.isArray(d.corps_etat) ? d.corps_etat : []).map(obj)
      .filter((l) => tx(l.lot, 8) && nb(l.montant_ht) !== null)
      .map((l) => ({ lot: tx(l.lot, 8)!, libelle: tx(l.libelle, 200) ?? `Lot ${tx(l.lot, 8)}`, montantHT: nb(l.montant_ht)! }));
    // Ouvrages non chiffrés : gardés dans les livrables du moteur que M07 a livrés (M12a ne les recopie pas dans ses données).
    // PLANS-MOTEUR-2 : chiffrage tiré de la MAQUETTE PROPOSÉE (travail « maquette:<empreinte> », jamais produit interrupteur
    // COPILOT_MISSION_PLANS_MAQUETTE éteint) : ouvrages non chiffrés portés par M12 lui-même, référence et source dites.
    const travail = tx(d.travail_id, 60) ?? 'dossier-projet';
    const bareme = travail.startsWith(PREFIXE_TRAVAIL_MAQUETTE);
    const nc = bareme ? d.non_chiffres : obj(obj(obj(livres.get('M07')?.donnees)[CLE_LIVRABLES_MOTEUR]).chiffrage).non_chiffres;
    const nonChiffres = Array.isArray(nc) ? nc.map((x) => tx(x, 200)).filter((x): x is string => !!x) : [];
    const retour: RetourMoteur = {
      chiffrage: { niveau: tx(d.niveau, 20) ?? 'inconnu', totalHT: total, totalTTC: null, aleasHT: nb(d.aleas_ht), parLot, nonChiffres, precision: tx(d.precision, 40) },
      reference: bareme ? `${travail}#chiffrage.parLot` : `moteur:${travail}#chiffrage.parLot`,
    };
    const c = controlerTotauxDpgf(retour.chiffrage);
    if (!c.ok || !c.detailParLot) continue;
    const ch = retour.chiffrage;
    const lots: LotTravaux[] = parLot.filter((l) => l.montantHT > 0).map((l) => ({ code: l.lot, libelle: l.libelle, montantHT: l.montantHT, origine: `chiffrage par corps d’état (${code}), lot ${l.lot}` }));
    if (!lots.length) continue;
    const aleasPct = ch.aleasHT !== null && ch.aleasHT >= 0 ? Math.round((ch.aleasHT / ch.totalHT) * 100000) / 1000 : null;
    const source = `chiffrage par corps d’état de la mission (${code} : totaux par lot de la DPGF ${bareme ? 'de la maquette proposée, barème Mimmoza' : 'du service moteur'}, chiffrage ${ch.niveau}${ch.precision ? `, précision ${ch.precision}` : ''}, réf. ${retour.reference})${nonChiffres.length ? ` ; ${nonChiffres.length} ouvrage(s) non chiffré(s) : total partiel` : ''} — estimation à valider par un économiste de la construction`;
    // BAREME-UNIQUE-2 : lu sans confiance ; absent (interrupteur éteint côté M12a) → objet d'avant.
    const mq = bareme ? obj(d.maquette_chiffree) : {};
    const sdpB = nb(mq.sdp_approchee_m2), coefB = nb(mq.coefficient_regional);
    const maquette = sdpB !== null && sdpB > 0 && coefB !== null && coefB > 0
      ? { sdpBatimentM2: sdpB, coefGeographique: coefB, sourceGeographique: `coefficient régional Mimmoza du département ${tx(mq.departement, 3) ?? '?'}`, dateValeur: tx(mq.date_valeur, 20), ...programmeDuChiffrage(mq) } : null;
    return { code, retour, lots, aleasPct, source, ...(maquette ? { maquette } : {}) };
  }
  return null;
}

/** BAREME-UNIQUE-3 : programme du bâtiment chiffré, lu sans confiance ; champ absent ou illisible → non transmis (ligne d'avant). */
function programmeDuChiffrage(mq: Record<string, unknown>): { logements?: number; ascenseur?: boolean; sousSol?: boolean } {
  const lg = nb(mq.logements);
  return {
    ...(lg !== null && Number.isInteger(lg) && lg > 0 && lg < 10_000 ? { logements: lg } : {}),
    ...(typeof mq.ascenseur === 'boolean' ? { ascenseur: mq.ascenseur } : {}),
    ...(typeof mq.sous_sol === 'boolean' ? { sousSol: mq.sous_sol } : {}),
  };
}

/** Entrées du bilan de M13 où le chiffrage remplace le ratio (une seule source de coût ; aléas du chiffrage s'il les donne). Pure. */
export function entreesAvecChiffrage(args: EntreesProgramme, k: CoutChiffre): EntreesProgramme {
  const aleas = k.aleasPct !== null && args.taux?.aleasPct === undefined ? k.aleasPct : null;
  return {
    ...args,
    travauxParLot: { lots: k.lots, source: k.source },
    ...(aleas !== null ? { taux: { ...args.taux, aleasPct: aleas } } : {}),
    provenances: { ...args.provenances, travauxParLot: 'outil', ...(aleas !== null ? { 'taux.aleasPct': 'outil' as const } : {}) },
    sources: { ...args.sources, travauxParLot: k.source, ...(aleas !== null ? { 'taux.aleasPct': `taux d’aléas du ${k.source.split(' — ')[0]}` } : {}) },
  };
}

/** Écart entre le coût au ratio (ce que M13 aurait compté) et le chiffrage. */
export interface EcartCout {
  readonly ratioEurM2Sdp: number | null;
  readonly ratioSource: string | null;
  readonly baseRatioEur: number;
  readonly baseChiffrageEur: number;
  /** Lots 01 (VRD) et 18 (aménagements extérieurs) du chiffrage : le ratio ne les compte pas (pourcentages à part). */
  readonly vrdExterieursChiffresEur: number;
  readonly ecartEur: number;
  readonly ecartPct: number;
  readonly chiffrageEurM2Sdp: number;
  readonly chargeFonciereRatioEur: number | null;
  readonly chargeFonciereChiffrageEur: number;
}

/**
 * Compare le bilan au ratio (mêmes entrées, sans le chiffrage) et le bilan au chiffrage. `xChiffrage` : charge foncière
 * admissible déjà calculée avec le chiffrage. null : bilan au ratio non calculable (rien n'est alors comparé).
 */
export function ecartAvecRatio(args: EntreesProgramme, k: CoutChiffre, xChiffrage: number): EcartCout | null {
  const r = entreesDepuisProgramme(args);
  if (r.manques.length || !(args.sdpM2 > 0)) return null;
  const inv = chargeFonciereMaximale(r.entrees);
  const x0 = inv.chargeFonciereMax;
  const brut = calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: x0 ?? 0 } });
  const baseRatio = brut.couts.filter((l) => l.cle === 'travaux.base').reduce((t, l) => t + l.montantHT.valeur, 0);
  if (!(baseRatio > 0)) return null;
  const h = r.hypotheses.find((x) => x.cle === 'coutTravauxEurM2Sdp');
  const base = k.retour.chiffrage.totalHT;
  const vrd = k.lots.filter((l) => l.code === '01' || l.code === '18').reduce((t, l) => t + l.montantHT, 0);
  return {
    ratioEurM2Sdp: h && typeof h.valeur === 'number' ? h.valeur : null, ratioSource: h?.source ?? null,
    baseRatioEur: Math.round(baseRatio * 100) / 100, baseChiffrageEur: base, vrdExterieursChiffresEur: vrd,
    ecartEur: Math.round((base - baseRatio) * 100) / 100, ecartPct: Math.round(((base - baseRatio) / baseRatio) * 1000) / 10,
    chiffrageEurM2Sdp: Math.round((base / args.sdpM2) * 100) / 100,
    chargeFonciereRatioEur: x0, chargeFonciereChiffrageEur: xChiffrage,
  };
}

/** Ce que M13 ajoute à sa livraison quand il a repris le chiffrage (cas a). Pur. */
export interface AjoutsM13 { readonly avertissements: readonly string[]; readonly markdown: string; readonly donnees: Obj }

export function ajoutsM13(k: CoutChiffre, e: EcartCout | null): AjoutsM13 {
  const ch = k.retour.chiffrage;
  const vrd = noteVrdExterieursDpgf(k.retour);
  const avertissements = [
    e
      ? `Coût des travaux : chiffrage par corps d’état (${k.code}) ${eur(e.baseChiffrageEur)} HT hors aléas, soit ${fr0(e.chiffrageEurM2Sdp)} €/m² SDP, à la place du ratio${e.ratioEurM2Sdp !== null ? ` de ${fr0(e.ratioEurM2Sdp)} €/m² SDP` : ''} (${eur(e.baseRatioEur)}) : écart ${signe(e.ecartEur)} (${pct1(e.ecartPct)}).`
      : `Coût des travaux : chiffrage par corps d’état (${k.code}) ${eur(ch.totalHT)} HT hors aléas, à la place du ratio (écart avec le ratio non calculé).`,
    ...(e && e.chargeFonciereRatioEur !== null ? [`Charge foncière admissible au ratio : ${eur(e.chargeFonciereRatioEur)} ; avec le chiffrage : ${eur(e.chargeFonciereChiffrageEur)} (${signe(e.chargeFonciereChiffrageEur - e.chargeFonciereRatioEur)}).`] : []),
    ...(ch.nonChiffres.length ? [`${ch.nonChiffres.length} ouvrage(s) non chiffré(s) ${k.retour.reference.startsWith(PREFIXE_TRAVAIL_MAQUETTE) ? 'au barème' : 'par le moteur'} : coût des travaux PARTIEL (sous-estimé).`] : []),
    MENTION_ECONOMISTE,
  ];
  const markdown = [
    '### Coût des travaux : source et écart avec le ratio',
    `Source retenue : ${k.source}. ${k.retour.reference.startsWith(PREFIXE_TRAVAIL_MAQUETTE) ? 'Une seule source est retenue (le ratio n’est ni ajouté ni moyenné), mais c’est une estimation au barème (±20 %) : elle ne fait pas foi sans le contrôle du coût des travaux.' : 'Une seule source fait foi : le ratio n’est ni ajouté ni moyenné.'}`,
    e ? [
      '\n| | Ratio (défaut du bilan) | Chiffrage par corps d’état | Écart |\n|---|---|---|---|',
      `| Base travaux HT (hors aléas) | ${eur(e.baseRatioEur)} | ${eur(e.baseChiffrageEur)} | ${signe(e.ecartEur)} (${pct1(e.ecartPct)}) |`,
      `| Soit au m² de SDP | ${e.ratioEurM2Sdp !== null ? `${fr0(e.ratioEurM2Sdp)} €/m²` : '—'} | ${fr0(e.chiffrageEurM2Sdp)} €/m² | |`,
      e.chargeFonciereRatioEur !== null ? `| Charge foncière admissible | ${eur(e.chargeFonciereRatioEur)} | ${eur(e.chargeFonciereChiffrageEur)} | ${signe(e.chargeFonciereChiffrageEur - e.chargeFonciereRatioEur)} |` : '',
      e.vrdExterieursChiffresEur > 0 ? `\nÀ périmètre égal : le chiffrage compte ${eur(e.vrdExterieursChiffresEur)} de VRD / aménagements extérieurs (lots 01 et 18) que le ratio ne compte pas dans sa base (le bilan au ratio les ajoute en pourcentage). Hors ces lots, le chiffrage vaut ${eur(e.baseChiffrageEur - e.vrdExterieursChiffresEur)}.` : '',
      e.ratioSource ? `\nRatio écarté : ${e.ratioSource.replace(/\|/g, '/').slice(0, 300)}.` : '',
    ].filter(Boolean).join('\n') : '',
    vrd ? `\n${vrd}` : '',
    k.aleasPct !== null ? `\nAléas travaux : ${String(k.aleasPct).replace('.', ',')} %, taux du chiffrage.` : '\nAléas travaux : le chiffrage ne transmet pas ses aléas ; le défaut du moteur de bilan est conservé ([H]).',
    ch.nonChiffres.length ? `\n**Non chiffré ${k.retour.reference.startsWith(PREFIXE_TRAVAIL_MAQUETTE) ? 'au barème' : 'par le moteur'} (coût des travaux partiel)**\n${ch.nonChiffres.map((x) => `- ${x}`).join('\n')}` : '',
    `\n_${MENTION_ECONOMISTE}_`,
  ].filter(Boolean).join('\n');
  return {
    avertissements, markdown,
    donnees: {
      cout_travaux: {
        source: 'chiffrage_corps_etat', module: k.code, reference: k.retour.reference, base_travaux_eur: ch.totalHT, aleas_pct: k.aleasPct,
        ouvrages_non_chiffres: ch.nonChiffres.length,
        ...(e ? { ratio_eur_m2_sdp: e.ratioEurM2Sdp, base_ratio_eur: e.baseRatioEur, ecart_eur: e.ecartEur, ecart_pct: e.ecartPct, eur_m2_sdp: e.chiffrageEurM2Sdp, charge_fonciere_au_ratio_eur: e.chargeFonciereRatioEur } : {}),
      },
    },
  };
}

// ── (b) M12a / M12b livré APRÈS M13 : bilan recalculé avec le chiffrage, à côté de celui de M13 ───────────────────

function sorties(livres: Livres): SortiesMission {
  const lignes: { code: string; statut: string }[] = [];
  const donnees: Record<string, unknown> = {};
  for (const [code, r] of livres) { lignes.push({ code, statut: 'livre' }); if (r.donnees && typeof r.donnees === 'object') donnees[code] = { ...(r.donnees as Obj) }; }
  return { lignes, donnees };
}

export interface EffetBilan { readonly blocs: readonly Bloc[]; readonly donnees: Obj }

/**
 * Effet du chiffrage `k` (celui que le module est en train de livrer) sur le bilan de M13 déjà livré. `cle` : clé de
 * référence des chiffres (parcelle). Renvoie des blocs À AJOUTER après ceux du module, et la donnée `bilan_chiffrage`.
 * null : M13 n'est pas livré dans la mission (rien à rapprocher, rien n'est dit).
 */
export function effetSurBilanM13(livres: Livres, k: CoutChiffre, cle: string): EffetBilan | null {
  const m13 = livres.get('M13');
  if (!m13) return null;
  const note = (t: string, raison: string): EffetBilan => ({ blocs: [{ type: 'texte', markdown: `### Effet sur le bilan promoteur\n${t}`, resume: 'Bilan promoteur : rapprochement avec le chiffrage non refait.' }], donnees: { bilan_chiffrage: null, bilan_chiffrage_raison: raison.slice(0, 300) } });
  // Le « second bilan » de M07 (même DPGF du moteur) a déjà montré ce calcul : jamais deux fois.
  const m07 = obj(livres.get('M07')?.donnees);
  if (m07.second_bilan || m07.second_bilan_recalcule) {
    return note('L’effet de ce chiffrage sur le bilan est donné par le « second bilan » livré avec la maquette (même DPGF du service moteur) : il n’est pas recalculé ici.', 'second bilan de M07 déjà livré');
  }
  // M13 a déjà repris ce chiffrage (cas a) : rien à ajouter.
  if (obj(obj(m13.donnees).cout_travaux).source === 'chiffrage_corps_etat') return null;
  const s0 = sorties(livres);
  const p = prixRetenuParM13(s0);
  const b = bilanAvecDpgfMoteur(p ? sortiesAvecPrixM13(s0, p) : s0, k.retour);
  if (!b.applique) return note(`Le bilan de M13 n’a pas pu être recalculé avec ce chiffrage : ${b.raisons.join(' ; ').slice(0, 400)}. Le bilan de M13 (travaux au ratio) reste celui de la mission.`, b.raisons.join(' ; '));
  const livreM13 = nb(obj(m13.donnees).charge_fonciere_admissible_eur);
  if (livreM13 === null || Math.abs(livreM13 - b.avant.chargeFonciereEur) > 1) {
    return note(`Le recalcul ne retrouve pas le bilan livré par M13 (charge foncière ${livreM13 === null ? 'non transmise' : eur(livreM13)} contre ${eur(b.avant.chargeFonciereEur)} recalculée) : aucun écart n’est affiché. Le bilan de M13 reste celui de la mission.`, 'bilan de M13 non retrouvé à l’euro');
  }
  const ref = `mission-carte:${cle}#${k.code}.bilan-chiffrage`;
  const c = (valeur: number, x: string, unite: Chiffre['unite'] = 'EUR'): Chiffre => ({ valeur, unite, source: 'calcule', ref: `${ref}.${x}` });
  const a = b.bilanApres;
  const sdp = nb(obj(livres.get('M06')?.donnees).sdp_m2);
  const dBase = b.ecarts.baseTravauxEur;
  const dPct = b.avant.baseTravauxEur > 0 ? (dBase / b.avant.baseTravauxEur) * 100 : 0;
  const vrd = noteVrdExterieursDpgf(k.retour);
  const synthese: BlocSyntheseFinanciere = {
    type: 'synthese_financiere',
    titre: 'Bilan promoteur avec le chiffrage par corps d’état (à la place du ratio)',
    base: 'HT',
    ca: c(a.ca_ht_eur, 'ca_ht_eur'), prixRevient: c(a.cout_total_eur, 'cout_total_eur'), marge: c(a.resultat_eur, 'resultat_eur'),
    tauxMarge: c(a.marge_sur_ca_pct, 'marge_sur_ca_pct', 'PCT'),
    repartitionCouts: a.postes.filter((x) => x.montant_eur !== 0).slice(0, 30).map((x, n) => ({
      cle: `poste-${n + 1}`, libelle: x.label.slice(0, 80), montant: { valeur: x.montant_eur, unite: 'EUR' as const, source: 'calcule' as const, ref: `${ref}.postes.${n}` },
    })),
    reference: { moteur: 'bilan-unique', ref, version: 1 },
    statut: 'brouillon',
    avertissements: [
      `Coût des travaux : ${eur(b.avant.baseTravauxEur)} au ratio (bilan de M13) → ${eur(b.aFoncierConstant.baseTravauxEur)} au chiffrage par corps d’état, soit ${signe(dBase)} (${pct1(dPct)}).`,
      `Charge foncière admissible : ${eur(b.avant.chargeFonciereEur)} (bilan de M13) → ${eur(b.apres.chargeFonciereEur)} (${signe(b.ecarts.chargeFonciereEur)}).`,
      'Le bilan de M13 reste celui de la mission : celui-ci est donné à côté, pour comparaison ; aucun débit supplémentaire.',
      ...(vrd ? [vrd] : []),
      ...b.notes.slice(0, 3),
      MENTION_ECONOMISTE,
    ].map((x) => x.slice(0, 300)).slice(0, 10),
  };
  const md = [
    '### Effet sur le bilan promoteur : chiffrage à la place du ratio',
    `Source du coût des travaux : ${k.source}.`,
    '\n| | Bilan de M13 (ratio) | Chiffrage, foncier constant | Chiffrage, à rebours |\n|---|---|---|---|',
    `| Base travaux HT | ${eur(b.avant.baseTravauxEur)} | ${eur(b.aFoncierConstant.baseTravauxEur)} | ${eur(b.apres.baseTravauxEur)} |`,
    sdp !== null && sdp > 0 ? `| Soit au m² de SDP | ${fr0(b.avant.baseTravauxEur / sdp)} €/m² | ${fr0(b.aFoncierConstant.baseTravauxEur / sdp)} €/m² | ${fr0(b.apres.baseTravauxEur / sdp)} €/m² |` : '',
    `| Coût total | ${eur(b.avant.coutTotalEur)} | ${eur(b.aFoncierConstant.coutTotalEur)} | ${eur(b.apres.coutTotalEur)} |`,
    `| Résultat | ${eur(b.avant.resultatEur)} | ${eur(b.aFoncierConstant.resultatEur)} | ${eur(b.apres.resultatEur)} |`,
    `| Charge foncière admissible | ${eur(b.avant.chargeFonciereEur)} | ${eur(b.aFoncierConstant.chargeFonciereEur)} | ${eur(b.apres.chargeFonciereEur)} |`,
    b.explication.length ? `\n**Pourquoi l’écart**\n${b.explication.map((x) => `- ${x}`).join('\n')}` : '',
    `\nLe bilan de M13 n’est pas remplacé. _${MENTION_ECONOMISTE} ${MENTION_PROFESSIONNEL}_`,
  ].filter(Boolean).join('\n');
  return {
    blocs: [synthese, { type: 'texte', markdown: md.slice(0, 12_000), resume: `Bilan avec le chiffrage par corps d’état : charge foncière ${eur(b.apres.chargeFonciereEur)} (contre ${eur(b.avant.chargeFonciereEur)} au ratio).` }],
    donnees: {
      bilan_chiffrage: {
        module: k.code, reference: k.retour.reference, base_travaux_ratio_eur: b.avant.baseTravauxEur, base_travaux_chiffrage_eur: b.aFoncierConstant.baseTravauxEur,
        ecart_base_travaux_eur: dBase, ecart_base_travaux_pct: Math.round(dPct * 10) / 10,
        charge_fonciere_ratio_eur: b.avant.chargeFonciereEur, charge_fonciere_chiffrage_eur: b.apres.chargeFonciereEur, resultat_eur: a.resultat_eur,
      },
    },
  };
}
