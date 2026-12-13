// src/spaces/copilot/rendu/calendrierBilan.ts
// =============================================================================
// BILAN-CALENDRIER-UI-1 (12/12/2026) — lecture, pour l'AFFICHAGE, du calendrier de l'opération et des frais financiers
// expliqués que l'outil `calculer_bilan_financier` renvoie quand l'interrupteur COPILOT_BILAN_DUREES est « actif »
// (BILAN-DUREES-1 : `data.calendrier`, `data.frais_financiers_detail`, `data.durees_supposees`).
//
// Règles :
//   · AUCUN calcul financier ici : les mois, les durées et les montants sont RECOPIÉS de la sortie du moteur. Les seuls
//     nombres produits sont des positions d'affichage (pourcentages de la largeur de la frise) ;
//   · données absentes (interrupteur éteint) ou illisibles → `null` : la carte du bilan reste celle d'avant ;
//   · une durée est dite « hypothèse » SEULEMENT si la sortie la marque `provenance: 'defaut'` ; jamais devinée ;
//   · deux jalons sont LUS dans les phases (fin de la phase « acquisition » = dépôt du permis ; fin de la phase
//     « purge » = fin de la purge des recours) : ce sont les mois de fin que le moteur a écrits, sans addition.
// Module PUR (aucun réseau, aucune horloge, aucun DOM) : testé par node --test, imports relatifs.
// =============================================================================

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const pct = (v: number) => Math.round(v * 100) / 100;

/** Phase du calendrier → durée dont dépend son statut « hypothèse » (clés de `calendrier.durees`, BILAN-DUREES-1). */
export const DUREE_DE_LA_PHASE: Readonly<Record<string, string>> = {
  acquisition: 'dureeAcquisitionMois', permis: 'dureePermisMois', purge: 'dureePurgeMois',
  travaux: 'dureeTravauxMois', commercialisation: 'dureeCommercialisationMois',
};
export const LIBELLE_HYPOTHESE = 'hypothèse';
export const LIBELLE_DEPOT = 'Dépôt du permis de construire';
export const LIBELLE_FIN_PURGE = 'Fin de la purge des recours';
export const LEGENDE_HYPOTHESE = 'Barre hachurée et mention « hypothèse » : durée supposée par Mimmoza, à confirmer. Ce calendrier est indicatif : aucun délai n’est garanti.';
/** BILAN-COUT-UI-1 : mention portée par le calendrier et les frais financiers dès qu'ils sont affichés ou exportés. */
export const MENTION_CALENDRIER = 'Calendrier et frais financiers : estimation — à valider par un professionnel.';
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** « 2027-10 » → « octobre 2027 » ; autre chose → null (aucune date devinée). */
export function moisAnnee(v: unknown): string | null {
  const a = typeof v === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(v) : null;
  return a ? `${MOIS_FR[Number(a[2]) - 1]} ${a[1]}` : null;
}
export const dureeEnMois = (n: number): string => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n)} mois`;
/** Montant en euros entiers, espaces insécables (comme la carte du bilan). */
export const eurosEntiers = (v: number): string => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(v))}\u00a0€`;

export interface PhaseAffichee {
  readonly cle: string;
  readonly libelle: string;
  readonly debutMois: number;
  readonly finMois: number;
  readonly dureeMois: number;
  /** Position de la barre dans la frise (pourcentages de la largeur ; affichage seulement). */
  readonly gauchePct: number;
  readonly largeurPct: number;
  /** true : durée supposée (défaut du moteur) ; false : donnée de l'utilisateur ; null : provenance non transmise. */
  readonly hypothese: boolean | null;
  /** « du mois 3 au mois 9 » ou « avril 2027 → octobre 2027 » quand le calendrier est daté. */
  readonly periode: string;
  readonly note: string | null;
}
export interface JalonAffiche {
  readonly mois: number;
  readonly date: string | null;
  /** Libellés des jalons tombant ce mois-là, dans l'ordre de l'opération. */
  readonly libelles: readonly string[];
  readonly positionPct: number;
  /** false : repère trop proche du précédent sur la frise, son numéro de mois n'est pas écrit (il reste dans la liste). */
  readonly etiquette: boolean;
}
export interface CalendrierAffiche {
  readonly dureeTotaleMois: number;
  /** Longueur de la frise en mois (durée totale, ou fin de la dernière phase si elle la dépasse). */
  readonly echelleMois: number;
  readonly dateDebut: string | null;
  readonly dateFin: string | null;
  readonly phases: readonly PhaseAffichee[];
  readonly jalons: readonly JalonAffiche[];
  readonly nbHypotheses: number;
}
export interface LigneFrais {
  readonly cle: 'interets' | 'portage' | 'autres' | 'total' | 'encours' | 'mois_permis';
  readonly libelle: string;
  readonly valeur: string;
  /** Montant du moteur, tel quel (pour les exports chiffrés). */
  readonly montant: number;
  readonly detail: string | null;
  readonly niveau: 'poste' | 'dont' | 'total' | 'repere';
}
export interface FraisAffiches {
  readonly lignes: readonly LigneFrais[];
  readonly tauxHypothese: boolean;
  readonly methode: string | null;
}
export interface CalendrierBilanAffiche {
  readonly calendrier: CalendrierAffiche | null;
  readonly frais: FraisAffiches | null;
  /** Phrases « J'ai supposé X mois… » du moteur, recopiées telles quelles. */
  readonly dureesSupposees: readonly string[];
  /** SOURCES-BILAN-1 : légende de la marque d'hypothèse ([H]) écrite par le moteur ; null si la sortie n'en porte pas. */
  readonly legendeMarque: string | null;
}

/** Écart minimal (en % de la frise) entre deux numéros de mois écrits sous la frise. */
export const ECART_MIN_ETIQUETTES_PCT = 7;

function lireCalendrier(c: unknown): CalendrierAffiche | null {
  if (!estObj(c) || !Array.isArray(c.phases) || !fini(c.duree_operation_mois) || c.duree_operation_mois <= 0) return null;
  const provenances = new Map<string, string>();
  for (const d of Array.isArray(c.durees) ? c.durees : []) if (estObj(d) && typeof d.cle === 'string' && typeof d.provenance === 'string') provenances.set(d.cle, d.provenance);
  const brutes = c.phases.filter((p): p is Record<string, unknown> => estObj(p) && typeof p.cle === 'string' && !!texte(p.libelle, 120)
    && fini(p.debut_mois) && fini(p.fin_mois) && p.debut_mois >= 0 && p.fin_mois >= p.debut_mois);
  // Une phase illisible fausserait la frise : dans le doute, pas de calendrier (carte d'avant).
  if (!brutes.length || brutes.length !== c.phases.length) return null;
  const echelle = Math.max(c.duree_operation_mois, ...brutes.map((p) => p.fin_mois as number));
  const date = (v: unknown) => moisAnnee(v);
  const phases: PhaseAffichee[] = brutes.map((p) => {
    const debut = p.debut_mois as number, fin = p.fin_mois as number;
    const prov = provenances.get(DUREE_DE_LA_PHASE[p.cle as string] ?? '');
    const d0 = date(p.date_debut), d1 = date(p.date_fin);
    return {
      cle: p.cle as string, libelle: texte(p.libelle, 120)!, debutMois: debut, finMois: fin,
      dureeMois: fini(p.duree_mois) ? p.duree_mois : fin - debut,
      gauchePct: pct((100 * debut) / echelle), largeurPct: pct((100 * (fin - debut)) / echelle),
      hypothese: prov === 'defaut' ? true : prov === 'utilisateur' ? false : null,
      periode: d0 && d1 ? `${d0} → ${d1}` : `du mois ${debut} au mois ${fin}`,
      note: texte(p.note, 400),
    };
  });
  // Jalons : ceux du moteur, plus deux fins de phase LUES (dépôt, fin de purge) ; regroupés par mois.
  const lus: { libelle: string; mois: number; date: string | null; ordre: number }[] = [];
  (Array.isArray(c.jalons) ? c.jalons : []).forEach((j, i) => {
    if (estObj(j) && fini(j.mois) && j.mois >= 0 && texte(j.libelle, 120)) lus.push({ libelle: texte(j.libelle, 120)!, mois: j.mois, date: date(j.date), ordre: 10 * (i + 1) });
  });
  const finDe = (cle: string) => brutes.find((p) => p.cle === cle);
  const acq = finDe('acquisition'), purge = finDe('purge');
  // Rang d'insertion : le dépôt après la promesse (1er jalon du moteur), la fin de purge avant l'acte (3e jalon).
  if (acq) lus.push({ libelle: LIBELLE_DEPOT, mois: acq.fin_mois as number, date: date(acq.date_fin), ordre: 15 });
  if (purge) lus.push({ libelle: LIBELLE_FIN_PURGE, mois: purge.fin_mois as number, date: date(purge.date_fin), ordre: 25 });
  lus.sort((a, b) => a.mois - b.mois || a.ordre - b.ordre);
  const jalons: JalonAffiche[] = [];
  let dernierePosEcrite = -Infinity;
  for (const j of lus) {
    if (j.mois > echelle) continue;
    const prec = jalons[jalons.length - 1];
    if (prec && prec.mois === j.mois) { jalons[jalons.length - 1] = { ...prec, libelles: [...prec.libelles, j.libelle], date: prec.date ?? j.date }; continue; }
    const positionPct = pct((100 * j.mois) / echelle);
    const etiquette = positionPct - dernierePosEcrite >= ECART_MIN_ETIQUETTES_PCT;
    if (etiquette) dernierePosEcrite = positionPct;
    jalons.push({ mois: j.mois, date: j.date, libelles: [j.libelle], positionPct, etiquette });
  }
  const nbHypotheses = phases.filter((p) => p.hypothese === true).length;
  const dateDebut = date(c.date_debut);
  const fin = jalons.length ? jalons[jalons.length - 1] : null;
  const dateFin = fin && fin.mois === c.duree_operation_mois ? fin.date : null;
  return { dureeTotaleMois: c.duree_operation_mois, echelleMois: echelle, dateDebut, dateFin, phases, jalons, nbHypotheses };
}

function lireFrais(f: unknown): FraisAffiches | null {
  if (!estObj(f) || !fini(f.interets_eur) || !fini(f.total_frais_financiers_eur)) return null;
  const tauxHypothese = f.taux_credit_provenance === 'defaut';
  const taux = fini(f.taux_credit_pct) ? `au taux de ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(f.taux_credit_pct)}\u00a0% par an${tauxHypothese ? ` (${LIBELLE_HYPOTHESE})` : ''}` : null;
  const lignes: LigneFrais[] = [{ cle: 'interets', libelle: 'Intérêts du crédit', valeur: eurosEntiers(f.interets_eur), montant: f.interets_eur, detail: taux, niveau: 'poste' }];
  if (fini(f.dont_portage_foncier_eur)) lignes.push({ cle: 'portage', libelle: 'dont portage du foncier', valeur: eurosEntiers(f.dont_portage_foncier_eur), montant: f.dont_portage_foncier_eur, detail: 'intérêts dus au terrain, payé à l’acte et porté jusqu’aux encaissements', niveau: 'dont' });
  if (fini(f.autres_frais_financiers_eur) && f.autres_frais_financiers_eur !== 0) lignes.push({ cle: 'autres', libelle: 'Autres frais financiers (hors intérêts)', valeur: eurosEntiers(f.autres_frais_financiers_eur), montant: f.autres_frais_financiers_eur, detail: null, niveau: 'poste' });
  lignes.push({ cle: 'total', libelle: 'Total des frais financiers', valeur: eurosEntiers(f.total_frais_financiers_eur), montant: f.total_frais_financiers_eur, detail: null, niveau: 'total' });
  if (fini(f.encours_credit_max_eur)) lignes.push({ cle: 'encours', libelle: 'Encours maximal du crédit', valeur: eurosEntiers(f.encours_credit_max_eur), montant: f.encours_credit_max_eur, detail: 'besoin le plus haut à financer au cours de l’opération', niveau: 'repere' });
  if (fini(f.cout_mois_permis_supplementaire_eur)) {
    const c = f.cout_mois_permis_supplementaire_eur;
    lignes.push({
      cle: 'mois_permis', libelle: 'Un mois de permis en plus',
      valeur: c > 0 ? `résultat réduit de ${eurosEntiers(c)}` : c < 0 ? `résultat augmenté de ${eurosEntiers(-c)}` : 'résultat inchangé',
      montant: c, detail: 'tout ce qui suit le permis glisse d’un mois', niveau: 'repere',
    });
  }
  return { lignes, tauxHypothese, methode: texte(f.methode, 700) };
}

/**
 * `data` de la sortie de `calculer_bilan_financier` → éléments à afficher sous la carte du bilan.
 * `null` quand ni calendrier ni frais financiers ne sont transmis ou lisibles (interrupteur éteint) : carte d'avant.
 */
export function lireCalendrierBilan(data: unknown): CalendrierBilanAffiche | null {
  if (!estObj(data)) return null;
  const calendrier = lireCalendrier(data.calendrier);
  const frais = lireFrais(data.frais_financiers_detail);
  if (!calendrier && !frais) return null;
  const dureesSupposees = Array.isArray(data.durees_supposees) ? data.durees_supposees.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 500)).slice(0, 10) : [];
  const legendeMarque = estObj(data.calendrier) ? texte(data.calendrier.legende_hypothese, 300) : null;
  return { calendrier, frais, dureesSupposees, legendeMarque: dureesSupposees.length ? legendeMarque : null };
}

/** Tableaux pour les exports de la réponse (Word, Excel, PowerPoint) : mêmes valeurs que la carte. */
export function tableauxCalendrierBilan(a: CalendrierBilanAffiche): { readonly title: string; readonly columns: string[]; readonly rows: (string | number)[][] }[] {
  const t: { title: string; columns: string[]; rows: (string | number)[][] }[] = [];
  if (a.calendrier) {
    t.push({ title: `Calendrier de l’opération (${dureeEnMois(a.calendrier.dureeTotaleMois)})`, columns: ['Phase', 'Début (mois)', 'Fin (mois)', 'Durée (mois)', 'Période', 'Nature de la durée'],
      rows: a.calendrier.phases.map((p) => [p.libelle, p.debutMois, p.finMois, p.dureeMois, p.periode, p.hypothese === true ? 'hypothèse à confirmer' : p.hypothese === false ? 'donnée de l’utilisateur' : '']) });
    t.push({ title: 'Jalons de l’opération', columns: ['Mois', 'Date', 'Jalon'], rows: a.calendrier.jalons.map((j) => [j.mois, j.date ?? '', j.libelles.join(' · ')]) });
  }
  if (a.frais) t.push({ title: 'Frais financiers', columns: ['Élément', 'Montant (€)', 'Précision'],
    rows: a.frais.lignes.map((l) => [l.cle === 'mois_permis' ? 'Un mois de permis en plus : baisse du résultat' : l.libelle, l.montant, l.detail ?? '']) });
  return t;
}
