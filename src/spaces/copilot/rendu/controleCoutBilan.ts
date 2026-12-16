// src/spaces/copilot/rendu/controleCoutBilan.ts
// =============================================================================
// CHIFFRAGE-2 (16/12/2026) — lecture, pour l'AFFICHAGE, du « Contrôle du coût des travaux » que l'outil
// `calculer_bilan_financier` renvoie quand l'interrupteur serveur COPILOT_CHIFFRAGE_CONTROLE est « actif »
// (`data.controle_cout`, voir supabase/functions/_shared/finance/controleCoutTravaux.ts), et du poste de sous-sol
// compté au bilan quand COPILOT_CHIFFRAGE_SOUS_SOL est « actif » (`data.sous_sol_compte`, voir sousSolBilan.ts).
//
// Interrupteur du SITE : VITE_CHIFFRAGE_CONTROLE=actif (éteint par défaut → rien ne change à l'écran ni dans les
// exports, même si le serveur envoie `controle_cout`).
//
// Règles (les mêmes que coutTravauxBilan.ts) :
//   · AUCUN calcul financier ici : fourchette, marges, ventilation et montants sont RECOPIÉS de la sortie du moteur ;
//     ce module ne fait que les mettre en forme (séparateurs, unité, libellés) ;
//   · `controle_cout` absent ou illisible → `null` : la carte du bilan reste celle d'avant ;
//   · un élément facultatif illisible (marge rejouée, ligne de ventilation, sous-sol) est omis, jamais deviné ;
//   · l'encart n'existe JAMAIS sans la mention « à valider par un économiste » : celle du moteur, sinon MENTION_CONTROLE_SITE.
// Module PUR (aucun réseau, aucune horloge, aucun DOM) : testé par node --test, imports relatifs.
// =============================================================================
import { eurosEntiers } from './calendrierBilan.ts';

export const INTERRUPTEUR_CONTROLE_COUT_SITE = 'VITE_CHIFFRAGE_CONTROLE';
/** Interrupteur du site (éteint par défaut). Seule la valeur exacte « actif » allume. */
export function controleCoutSiteActif(env: Record<string, unknown> | undefined | null): boolean {
  return env?.[INTERRUPTEUR_CONTROLE_COUT_SITE] === 'actif';
}

export const TITRE_CONTROLE_COUT = 'Contrôle du coût des travaux';
/** Mention toujours affichée ; un test vérifie qu'elle est contenue dans MENTION_CONTROLE du moteur. */
export const MENTION_CONTROLE_SITE = 'Estimation — à valider par un économiste de la construction.';

export type VerdictAffiche = 'sous_fourchette' | 'bas_de_fourchette' | 'dans_fourchette' | 'au_dessus' | 'non_controle';
/** Verdict dit en clair, en tête de l'encart. */
export const LIBELLE_VERDICT: Readonly<Record<VerdictAffiche, string>> = {
  sous_fourchette: 'ATTENTION — coût des travaux SOUS la fourchette de référence : la marge est probablement surestimée',
  bas_de_fourchette: 'Coût des travaux dans le bas de la fourchette de référence : à confirmer par un chiffrage',
  dans_fourchette: 'Coût des travaux dans la fourchette de référence',
  au_dessus: 'Coût des travaux au-dessus de la fourchette de référence : vérifier les doubles comptes',
  non_controle: 'Contrôle impossible : surface de plancher ou coût des travaux absents du bilan',
};

export interface LigneControle {
  readonly cle: string;
  readonly libelle: string;
  readonly valeur: string;
  /** Nombre du moteur, tel quel (exports chiffrés) ; null pour un texte. */
  readonly nombre: number | null;
  readonly unite: string;
  readonly detail: string | null;
}
export interface LigneVentilationAffichee {
  readonly libelle: string;
  readonly montant: string;
  readonly montantEur: number;
  readonly part: string;
  readonly partPct: number;
  /** « répartition type » (estimée) ou « poste du bilan ». */
  readonly nature: string;
}
export interface ControleCoutAffiche {
  readonly verdict: VerdictAffiche;
  /** true seulement pour `sous_fourchette` : couleur d'alerte ET mot « ATTENTION » écrit. */
  readonly alerte: boolean;
  readonly titreVerdict: string;
  /** Première phrase du moteur (verdict détaillé), recopiée ; null si absente. */
  readonly phraseVerdict: string | null;
  /** Coût retenu, fourchette bas / centre / haut, cadre de référence. */
  readonly fourchette: readonly LigneControle[];
  /** Suppositions du contrôle (gamme supposée, zone non connue…). */
  readonly suppositions: readonly string[];
  /** Marge actuelle et marge rejouée au centre / en haut de la fourchette / avec le sous-sol. */
  readonly marges: readonly LigneControle[];
  readonly ventilation: readonly LigneVentilationAffichee[];
  /** « Coût de construction complet » (ligne de total de la ventilation) ; null si illisible. */
  readonly totalVentilation: LigneControle | null;
  /** Stationnement en sous-sol : compté au bilan, ou non compté (ordre de grandeur) ; null sans place déclarée. */
  readonly sousSol: LigneControle | null;
  readonly sousSolNonCompte: boolean;
  readonly mention: string;
}

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const nombre = (v: number, decimales: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimales }).format(v);
const m2 = (v: number) => `${nombre(v, 0)} €/m² SDP`;
const pct = (v: number) => `${nombre(v, 1)} %`;
const VERDICTS = Object.keys(LIBELLE_VERDICT) as VerdictAffiche[];
const LIBELLES_MARGE = [
  ['au_central', 'Marge si coût au centre de la fourchette'],
  ['au_haut', 'Marge si coût en haut de la fourchette'],
  ['avec_sous_sol', 'Marge avec le sous-sol non compté'],
] as const;

/**
 * `data` de la sortie de `calculer_bilan_financier` → encart « Contrôle du coût des travaux ».
 * `null` quand `controle_cout` est absent ou illisible (interrupteur serveur éteint) : carte d'avant.
 */
export function lireControleCoutBilan(data: unknown): ControleCoutAffiche | null {
  const c = estObj(data) ? data.controle_cout : null;
  if (!estObj(c)) return null;
  const verdict = typeof c.verdict === 'string' && (VERDICTS as string[]).includes(c.verdict) ? c.verdict as VerdictAffiche : null;
  const ref = estObj(c.reference) ? c.reference : null;
  if (!verdict || !ref) return null;
  const bas = ref.bas_eur_m2_sdp, centre = ref.central_eur_m2_sdp, haut = ref.haut_eur_m2_sdp;
  if (verdict !== 'non_controle' && !(fini(bas) && fini(centre) && fini(haut) && fini(c.cout_retenu_eur_m2_sdp) && bas > 0 && bas <= centre && centre <= haut)) return null;

  const phrases = Array.isArray(c.phrases) ? c.phrases.map((p) => texte(p, 900)).filter((p): p is string => !!p) : [];
  const typologie = texte(ref.typologie, 120), gamme = texte(ref.gamme, 40), zone = texte(ref.zone, 10);
  const cadre = [typologie, gamme ? `gamme ${gamme === 'economique' ? 'économique' : gamme}` : null, zone ? `zone ${zone === 'Abis' ? 'A bis' : zone}` : 'zone non connue'].filter(Boolean).join(', ');
  const fourchette: LigneControle[] = verdict === 'non_controle' ? [] : [
    { cle: 'retenu', libelle: 'Coût bâtiment retenu par le bilan', valeur: m2(c.cout_retenu_eur_m2_sdp as number), nombre: c.cout_retenu_eur_m2_sdp as number, unite: '€/m² SDP HT', detail: 'hors VRD, extérieurs, aléas et honoraires' },
    { cle: 'bas', libelle: 'Fourchette de référence — bas', valeur: m2(bas as number), nombre: bas as number, unite: '€/m² SDP HT', detail: null },
    { cle: 'centre', libelle: 'Fourchette de référence — centre', valeur: m2(centre as number), nombre: centre as number, unite: '€/m² SDP HT', detail: null },
    { cle: 'haut', libelle: 'Fourchette de référence — haut', valeur: m2(haut as number), nombre: haut as number, unite: '€/m² SDP HT', detail: cadre ? `Référence : ${cadre}.` : null },
  ];
  const suppositions = Array.isArray(ref.suppositions) ? ref.suppositions.map((s) => texte(s, 200)).filter((s): s is string => !!s) : [];

  const marges: LigneControle[] = [];
  const mg = estObj(c.marge) ? c.marge : null;
  if (mg && fini(mg.actuelle_pct)) {
    marges.push({ cle: 'actuelle', libelle: 'Marge actuelle du bilan', valeur: pct(mg.actuelle_pct), nombre: mg.actuelle_pct, unite: '% du CA HT', detail: null });
    for (const [k, lib] of LIBELLES_MARGE) {
      const x = estObj(mg[k]) ? mg[k] as Record<string, unknown> : null;
      if (x && fini(x.marge_sur_ca_pct) && fini(x.resultat_eur) && fini(x.cout_eur_m2_sdp)) {
        marges.push({ cle: k, libelle: lib, valeur: pct(x.marge_sur_ca_pct), nombre: x.marge_sur_ca_pct, unite: '% du CA HT', detail: `coût ${m2(x.cout_eur_m2_sdp)} ; résultat ${eurosEntiers(x.resultat_eur)}` });
      }
    }
  }

  const ventilation: LigneVentilationAffichee[] = [];
  for (const l of Array.isArray(c.ventilation) ? c.ventilation : []) {
    if (!estObj(l)) continue;
    const libelle = texte(l.libelle, 160);
    if (!libelle || !fini(l.montant_eur) || l.montant_eur < 0 || !fini(l.part_pct)) continue;
    ventilation.push({ libelle, montant: `${eurosEntiers(l.montant_eur)} HT`, montantEur: l.montant_eur, part: pct(l.part_pct), partPct: l.part_pct, nature: l.nature === 'repartition_type' ? 'répartition type (estimée)' : 'poste du bilan' });
  }
  const totalVentilation: LigneControle | null = fini(c.cout_construction_complet_eur) && c.cout_construction_complet_eur > 0
    ? { cle: 'complet', libelle: 'Coût de construction complet', valeur: `${eurosEntiers(c.cout_construction_complet_eur)} HT`, nombre: c.cout_construction_complet_eur, unite: '€ HT', detail: fini(c.cout_construction_complet_eur_m2_sdp) ? `soit ${m2(c.cout_construction_complet_eur_m2_sdp)}` : null }
    : null;

  // Sous-sol : poste compté par le bilan (COPILOT_CHIFFRAGE_SOUS_SOL) en priorité, sinon ordre de grandeur non compté.
  let sousSol: LigneControle | null = null;
  let sousSolNonCompte = false;
  const compte = estObj(data) && estObj((data as Record<string, unknown>).sous_sol_compte) ? (data as Record<string, unknown>).sous_sol_compte as Record<string, unknown> : null;
  const ss = estObj(c.sous_sol) ? c.sous_sol : null;
  if (compte && fini(compte.places) && fini(compte.montant_eur) && compte.places > 0) {
    sousSol = { cle: 'sous_sol', libelle: `Stationnement en sous-sol (${nombre(compte.places, 0)} place${compte.places > 1 ? 's' : ''}) — compté au bilan`, valeur: `${eurosEntiers(compte.montant_eur)} HT`, nombre: compte.montant_eur, unite: '€ HT', detail: fini(compte.cout_place_eur) ? `${eurosEntiers(compte.cout_place_eur)} par place, hypothèse à valider` : 'hypothèse à valider' };
  } else if (ss && fini(ss.places) && ss.places > 0 && fini(ss.central_eur)) {
    sousSolNonCompte = ss.compte_dans_bilan !== true;
    sousSol = sousSolNonCompte
      ? { cle: 'sous_sol', libelle: `Stationnement en sous-sol (${nombre(ss.places, 0)} place${ss.places > 1 ? 's' : ''}) — NON compté au bilan`, valeur: `≈ ${eurosEntiers(ss.central_eur)} HT`, nombre: ss.central_eur, unite: '€ HT', detail: fini(ss.bas_eur) && fini(ss.haut_eur) ? `ordre de grandeur, fourchette ${eurosEntiers(ss.bas_eur)} – ${eurosEntiers(ss.haut_eur)} ; à ajouter au bilan s’il est prévu` : 'ordre de grandeur ; à ajouter au bilan s’il est prévu' }
      : { cle: 'sous_sol', libelle: `Stationnement en sous-sol (${nombre(ss.places, 0)} place${ss.places > 1 ? 's' : ''})`, valeur: 'poste compté au bilan', nombre: null, unite: '', detail: null };
  }

  return {
    verdict, alerte: verdict === 'sous_fourchette', titreVerdict: LIBELLE_VERDICT[verdict], phraseVerdict: phrases[0] ?? null,
    fourchette, suppositions, marges, ventilation, totalVentilation, sousSol, sousSolNonCompte,
    mention: texte(c.mention, 400) ?? MENTION_CONTROLE_SITE,
  };
}

type Tableau = { readonly title: string; readonly columns: string[]; readonly rows: (string | number)[][] };

/** Tableaux pour les exports de la réponse (Word, Excel, PowerPoint) : mêmes valeurs que l'encart. */
export function tableauxControleCoutBilan(a: ControleCoutAffiche): Tableau[] {
  const ligne = (l: LigneControle): (string | number)[] => [l.libelle, l.nombre ?? l.valeur, l.unite, l.detail ?? ''];
  const t: Tableau[] = [{
    title: TITRE_CONTROLE_COUT, columns: ['Élément', 'Valeur', 'Unité', 'Précision'],
    rows: [
      ['Verdict', a.titreVerdict, '', ''],
      ...a.fourchette.map(ligne),
      ...a.marges.map(ligne),
      ...(a.sousSol ? [ligne(a.sousSol)] : []),
      ...(a.suppositions.length ? [['Hypothèses du contrôle', a.suppositions.join(' ; '), '', ''] as (string | number)[]] : []),
      ['Mention', a.mention, '', ''],
    ],
  }];
  if (a.ventilation.length) {
    t.push({
      title: `${TITRE_CONTROLE_COUT} — ventilation`, columns: ['Poste', 'Montant (€ HT)', 'Part (%)', 'Nature'],
      rows: [...a.ventilation.map((v): (string | number)[] => [v.libelle, v.montantEur, v.partPct, v.nature]),
        ...(a.totalVentilation ? [[a.totalVentilation.libelle, a.totalVentilation.nombre ?? 0, 100, a.totalVentilation.detail ?? ''] as (string | number)[]] : [])],
    });
  }
  return t;
}
