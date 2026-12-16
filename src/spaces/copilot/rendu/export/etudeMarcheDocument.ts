// src/spaces/copilot/rendu/export/etudeMarcheDocument.ts
// =============================================================================
// MARCHE-1 — Document d'étude de marché (PDF, Word) construit depuis le bloc `etude_marche` DU CHAT : mêmes données,
// aucune autre source, aucun recalcul. Module PUR (testé par node --test) : les exports le mettent en page.
// Chaque indicateur porte sa source et sa date ; une donnée absente est écrite absente (« non publiée », « absente —
// non estimée »), jamais remplacée.
// =============================================================================
import type { BlocEtudeMarche, Chiffre, SegmentEtude } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
// BANQUE-007 : indicateur du neuf (VEFA) et écart du prix de sortie au marché, calculés par le CODE partagé.
import {
  AVERTISSEMENT_ECLN, ecartPrixSortie, indicateurNeufDepuisBloc, MIN_VENTES_NEUF, referenceAncienDepuisBloc, type BasePrix, type EcartPrixSortie, type IndicateurNeuf,
  type ReferenceEcln,
} from '../../../../../supabase/functions/_shared/marche/prixNeuf.ts';

// MARCHE-UI-1 : type comparé au projet (selectionType du bloc) ; absent : document identique à avant.
// MARCHE-UI-2 : le prix écrit est celui que la sélection retient (périmètre élargi, autre type), dit comme tel.
import {
  affichageSelection, blocPourAffichage, ligneElargieApres, ligneHorsTypeProjet, lignesSelectionDocument, MOTIF_INSUFFISANT, prixRetenus, syntheseAffichee,
} from '../../../../../supabase/functions/_shared/marche/selectionTypeBloc.ts';

export interface LigneIndicateur { readonly libelle: string; readonly valeur: string; readonly source: string }
export interface PointDocument { readonly x: number; readonly y: number; readonly prixM2: number; readonly segment: 'ancien' | 'neuf' }
export interface DocumentEtudeMarche {
  readonly titre: string;
  readonly sousTitre: string;
  readonly perimetre: string | null;
  readonly confiance: string;
  readonly synthese: string | null;
  readonly indicateurs: readonly LigneIndicateur[];
  readonly segments: { readonly tete: readonly string[]; readonly lignes: readonly (readonly string[])[] };
  readonly typologies: { readonly tete: readonly string[]; readonly lignes: readonly (readonly string[])[] } | null;
  readonly serie: { readonly tete: readonly string[]; readonly lignes: readonly (readonly string[])[] } | null;
  readonly comparables: { readonly tete: readonly string[]; readonly lignes: readonly (readonly string[])[] } | null;
  /** Carte : positions en MÈTRES relatives au centre (est = x, nord = y), rayon, ventes sans coordonnées exclues. */
  readonly carte: { readonly rayonM: number | null; readonly points: readonly PointDocument[]; readonly etendueM: number } | null;
  readonly avertissements: readonly string[];
  readonly manques: readonly string[];
  readonly sources: readonly string[];
  readonly methode: readonly string[];
  readonly mention: string;
  readonly nomFichier: string;
  /** BANQUE-007 : indicateur du neuf (type de référence) et, si un prix de sortie est transmis, son écart au marché. */
  readonly confrontation: { readonly neuf: IndicateurNeuf; readonly ecart: EcartPrixSortie | null; readonly ecln?: ReferenceEcln | null; readonly typeMarche?: TypeMarcheRetenu };
  /** MARCHE-UI-1 : type comparé et périmètre utilisé par segment. Champ ABSENT sans `selectionType` dans le bloc. */
  readonly selection?: readonly string[];
}

/**
 * BANQUE-COHERENCE-1 — type de bien retenu pour le marché face au type du PROGRAMME : `retenu` = type des indicateurs et de
 * l'écart ; `programme` = type du programme (null : non transmis) ; `substitution` = le programme est d'un autre type que
 * celui retenu, faute de références publiées pour son type (dit dans l'écart, jamais silencieux).
 */
export interface TypeMarcheRetenu {
  readonly retenu: 'Appartement' | 'Maison' | null;
  readonly programme: 'Appartement' | 'Maison' | null;
  readonly substitution: { readonly motif: string } | null;
}

/** BANQUE-007 : prix de sortie retenu au bilan (€/m²), avec sa base ; null = base non précisée (aucune conversion). */
export interface PrixSortieDocument {
  readonly valeurEurM2: number | null;
  readonly base: BasePrix | null;
  /** Taux de TVA pour comparer un prix HT aux prix DVF (TTC) : seulement s'il est transmis explicitement. */
  readonly tauxTvaPct?: number | null;
}
export interface OptionsDocumentMarche {
  readonly prixSortie?: PrixSortieDocument | null;
  /**
   * BANQUE-MARCHE-RACCORD-1 : repère départemental ECLN (SDES) du type du projet, construit par l'APPELANT
   * (`referenceEcln(code INSEE de la parcelle, type de référence)`, ecln.ts) : le bloc `etude_marche` ne porte pas le
   * code INSEE. Utilisé par `ecartPrixSortie` seulement si le neuf DVF manque. Absent : sortie identique à avant.
   */
  readonly ecln?: ReferenceEcln | null;
  /**
   * BANQUE-COHERENCE-1 : type de bien du PROGRAMME (appartements pour un programme collectif), lu par l'appelant dans le
   * bilan. Le marché est alors lu pour ce type s'il porte une référence publiée (médiane de l'ancien, neuf VEFA publié, ou
   * repère ECLN transmis de ce type) ; sinon le type de référence de l'étude est gardé ET la substitution est dite
   * (« comparaison faite aux maisons faute de ventes d’appartements »). Absent : sortie identique à avant.
   */
  readonly typeProgramme?: 'Appartement' | 'Maison' | null;
}

const PLURIEL_TYPE = { Appartement: 'appartements', Maison: 'maisons' } as const;

/**
 * BANQUE-COHERENCE-1 — vue du bloc pour le type du programme : `typeReference`, `prixM2` et `fourchette` lus sur la ligne
 * de l'ancien de ce type (prix principal de l'étude). Retourne le bloc inchangé et la substitution dite quand le type du
 * programme n'a aucune référence publiée. Pure.
 */
export function blocPourTypeProgramme(bloc: BlocEtudeMarche, typeProgramme: 'Appartement' | 'Maison' | null | undefined, ecln?: ReferenceEcln | null): { readonly bloc: BlocEtudeMarche; readonly type: TypeMarcheRetenu } {
  const ref = bloc.typeReference ?? null;
  const prog = typeProgramme ?? null;
  if (!prog || !ref || prog === ref) return { bloc, type: { retenu: ref, programme: prog, substitution: null } };
  const segs = bloc.segments ?? [];
  const anc = segs.find((s) => s.segment === 'ancien' && s.typeBien === prog) ?? null;
  const neuf = segs.find((s) => s.segment === 'neuf' && s.typeBien === prog) ?? null;
  const ancOk = !!anc?.mediane, neufOk = !!neuf?.mediane && neuf.transactions >= MIN_VENTES_NEUF;
  const eclnOk = !!ecln && ecln.statut === 'disponible' && ecln.type === prog && ecln.valeurEurM2 !== null;
  if (ancOk || neufOk || eclnOk) {
    return {
      bloc: { ...bloc, typeReference: prog, prixM2: anc?.mediane ? { statistique: 'median', chiffre: anc.mediane } : null, fourchette: anc?.fourchette ?? undefined },
      type: { retenu: prog, programme: prog, substitution: null },
    };
  }
  const ventes = (s: SegmentEtude | null) => (s ? `${grouper(s.transactions)} vente${s.transactions > 1 ? 's' : ''}` : 'aucune vente');
  const motif = `comparaison faite aux ${PLURIEL_TYPE[ref]} faute de ventes d’${PLURIEL_TYPE[prog]} en nombre suffisant (programme : ${PLURIEL_TYPE[prog]} ; ancien, ${PLURIEL_TYPE[prog]} : ${ventes(anc)}, médiane non publiée ; neuf (VEFA), ${PLURIEL_TYPE[prog]} : ${ventes(neuf)})`;
  return { bloc, type: { retenu: ref, programme: prog, substitution: { motif } } };
}

const NEUFS_RESERVES_ECLN = { Appartement: 'appartements neufs réservés', Maison: 'maisons neuves réservées' } as const;

/**
 * BANQUE-MARCHE-RACCORD-1 : nom de la référence d'un écart CALCULÉ, selon son origine (`origineReference`), à placer
 * après « par rapport » ou « supérieur de x % ». Repère ECLN : « à la moyenne départementale ECLN 2026-T3, appartements
 * neufs réservés — repère moins précis que des ventes autour de la parcelle » ; neuf DVF et ancien : libellés
 * inchangés (« au neuf (VEFA) », « à l’ancien (neuf non disponible) »). Pure.
 */
export function libelleReferenceEcart(ec: Pick<EcartPrixSortie, 'referenceUtilisee' | 'origineReference'>, ecln?: ReferenceEcln | null, typeMarche?: TypeMarcheRetenu | null): string {
  if (ec.origineReference === 'ecln_departemental') return `à la ${nomRepereEcln(ecln)}`;
  // BANQUE-COHERENCE-1 : substitution de type dite dans la valeur même (jamais silencieuse).
  const sub = typeMarche?.substitution && typeMarche.retenu && typeMarche.programme
    ? `, ${PLURIEL_TYPE[typeMarche.retenu]} faute de ventes d’${PLURIEL_TYPE[typeMarche.programme]}` : '';
  return ec.referenceUtilisee === 'neuf' ? `au neuf (VEFA)${sub}` : `à l’ancien${sub} (neuf non disponible)`;
}

/** « moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins précis que des ventes autour de la parcelle ». Pure. */
export function nomRepereEcln(ecln?: ReferenceEcln | null): string {
  const trimestre = ecln?.trimestre ? ` ${ecln.trimestre}` : '';
  const type = ecln?.type ? NEUFS_RESERVES_ECLN[ecln.type] : 'logements neufs réservés';
  return `moyenne départementale ECLN${trimestre}, ${type} — repère ${AVERTISSEMENT_ECLN}`;
}

/** Milliers séparés par une espace simple (police standard des PDF, Word, écran). */
export function grouper(n: number, decimales = 0): string {
  const [ent, dec] = Math.abs(n).toFixed(decimales).split('.');
  return (n < 0 ? '-' : '') + ent.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (dec ? ',' + dec : '');
}
export const dateFr = (iso: string | null | undefined): string => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const eurM2 = (c: Chiffre | null | undefined): string => (c ? `${grouper(c.valeur)} €/m²` : '—');
const LIB_CONFIANCE: Readonly<Record<BlocEtudeMarche['confiance'], string>> = { elevee: 'élevée', moyenne: 'moyenne', faible: 'faible' };
const LIB_SEGMENT = { ancien: 'Ancien (ventes)', neuf: 'Neuf (VEFA)' } as const;

/** « DVF géolocalisées …, données jusqu'au 30/06/2026 » : source et date d'un chiffre. */
function sourceDe(bloc: BlocEtudeMarche, c: Chiffre | null | undefined): string {
  const s = bloc.sources[0];
  const nom = s ? s.nom : 'source non précisée';
  const date = c?.date ?? s?.date ?? null;
  return `${nom}${date ? `, données jusqu’au ${dateFr(date)}` : ', date non précisée'}`;
}

function fourchetteTexte(f: SegmentEtude['fourchette'] | BlocEtudeMarche['fourchette']): string {
  if (!f) return '—';
  return `${eurM2(f.bas)} – ${eurM2(f.haut)} (${f.nature === 'q1_q3' ? '1er – 3e quartile' : 'min – max'})`;
}

/** Projection locale (équirectangulaire) d'un point autour du centre, en mètres. Pure. */
export function projeter(centre: { lat: number; lon: number }, p: { lat: number; lon: number }): { x: number; y: number } {
  const R = 6371000, rad = Math.PI / 180;
  return { x: (p.lon - centre.lon) * rad * R * Math.cos(centre.lat * rad), y: (p.lat - centre.lat) * rad * R };
}

const nomSur = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'zone';

export function documentDepuisBloc(blocRecu: BlocEtudeMarche, editeLe: string, options: OptionsDocumentMarche = {}): DocumentEtudeMarche {
  // BANQUE-COHERENCE-1 : vue du bloc pour le type du programme (sans `typeProgramme` : bloc reçu inchangé, même objet).
  const vue = blocPourTypeProgramme(blocRecu, options.typeProgramme, options.ecln);
  const typeMarche = options.typeProgramme ? vue.type : null;
  // MARCHE-UI-1 : segment « insuffisant » → ses prix ne sont pas écrits. Sans `selectionType` : `bloc` EST le bloc reçu.
  const bloc = blocPourAffichage(vue.bloc);
  const selection = lignesSelectionDocument(bloc);
  const bandeauSelection = affichageSelection(bloc)?.bandeau ?? [];
  // MARCHE-UI-2 : sans `selectionType`, `retenus` est null et rien ne change ci-dessous.
  const retenus = prixRetenus(bloc);
  const rNeuf = retenus?.neuf ?? null;
  const rAncien = retenus?.ancien ?? null;
  const segs = bloc.segments ?? [];
  // MARCHE-2 : prix principal = type de référence ; les lignes sans typeBien sont des totaux tous types.
  const ref = bloc.typeReference;
  const lib = (t?: string) => (t === 'Appartement' ? 'appartements' : t === 'Maison' ? 'maisons' : '');
  const suffixeRef = ref ? `, ${lib(ref)}` : '';
  // Ancien retenu sur un périmètre élargi : remplace le prix principal si c'est le type de référence (`ancienElargi`) ;
  // sinon il a sa propre ligne (`ancienElargiAutre`) et le prix principal, qui porte sur l'autre type, reste.
  const elargiA = rAncien?.nature === 'perimetre_elargi' ? rAncien : null;
  const ancienElargi = elargiA && (!ref || ref === elargiA.typeRetenu) ? elargiA : null;
  const ancienElargiAutre = elargiA && !ancienElargi ? elargiA : null;
  const ancien = segs.find((s) => s.segment === 'ancien' && !!ref && s.typeBien === ref) ?? segs.find((s) => s.segment === 'ancien' && !s.typeBien) ?? null;
  // BANQUE-007 : le neuf du TYPE DE RÉFÉRENCE seulement. AVANT : à défaut de ligne neuf de ce type, la ligne neuf « tous
  // types » était prise (médiane des appartements neufs affichée pour un projet de maisons). Sans type de référence
  // (bloc antérieur à MARCHE-2), la ligne tous types reste lue comme avant.
  const neufType = ref ? segs.find((s) => s.segment === 'neuf' && s.typeBien === ref) ?? null : null;
  const neufTotal = segs.find((s) => s.segment === 'neuf' && !s.typeBien) ?? null;
  const neuf = ref ? neufType : neufTotal;
  const indNeuf = indicateurNeufDepuisBloc(bloc);
  const parType = segs.some((s) => !!s.typeBien);
  const zone = bloc.zone ?? 'zone non précisée';
  const indicateurs: LigneIndicateur[] = [];
  const ajouter = (libelle: string, valeur: string, c?: Chiffre | null) => indicateurs.push({ libelle, valeur, source: sourceDe(bloc, c) });
  // MARCHE-UI-2 : ancien retenu sur un périmètre élargi → sa médiane, marquée ; moyenne et fourchette du périmètre de l'étude non écrites.
  if (ancienElargi) ajouter(`Prix médian au m² — ancien${ancienElargi.suffixe}`, ancienElargi.mediane ? eurM2(ancienElargi.mediane) : 'non publié', ancienElargi.mediane);
  else if (bloc.prixM2) ajouter(`Prix ${bloc.prixM2.statistique === 'median' ? 'médian' : 'moyen'} au m² — ancien${suffixeRef}`, eurM2(bloc.prixM2.chiffre), bloc.prixM2.chiffre);
  else ajouter(`Prix médian au m² — ancien${suffixeRef}`, 'non publié (trop peu de ventes)');
  if (ancienElargiAutre) ajouter(`Prix médian au m² — ancien${ancienElargiAutre.suffixe}`, ancienElargiAutre.mediane ? eurM2(ancienElargiAutre.mediane) : 'non publié', ancienElargiAutre.mediane);
  if (rAncien && rAncien.nature === 'autre_type') ajouter(`Prix médian au m² — ancien${rAncien.suffixe}`, rAncien.mediane ? eurM2(rAncien.mediane) : 'non publié', rAncien.mediane);
  if (!ancienElargi && ancien?.moyenne) ajouter(`Prix moyen au m² — ancien${suffixeRef}`, eurM2(ancien.moyenne), ancien.moyenne);
  if (!ancienElargi && bloc.fourchette) ajouter(`Fourchette de prix — ancien${suffixeRef}`, fourchetteTexte(bloc.fourchette), bloc.fourchette.bas);
  ajouter('Ventes retenues (neuf et ancien)', bloc.transactions === null ? '—' : grouper(bloc.transactions));
  if (rNeuf && rNeuf.nature === 'perimetre_elargi') {
    // MARCHE-UI-2 : une seule ligne pour le neuf, celle du périmètre élargi retenu (jamais « insuffisant » à côté).
    ajouter(`Prix médian au m² — neuf (VEFA)${rNeuf.suffixe}`, rNeuf.mediane ? eurM2(rNeuf.mediane) : 'non publié', rNeuf.mediane);
  } else if (neuf) {
    const insuffisant = !neuf.mediane && neuf.transactions > 0 && neuf.transactions < MIN_VENTES_NEUF;
    ajouter(`Prix médian au m² — neuf (VEFA)${neuf.typeBien ? `, ${lib(neuf.typeBien)}` : ''}`, neuf.mediane
      ? `${eurM2(neuf.mediane)}${indNeuf.indicatif ? ` (indicatif : ${grouper(neuf.transactions)} ventes)` : ''}`
      : neuf.motif === MOTIF_INSUFFISANT && selection.length ? 'insuffisant — non publié, non estimé'
      : insuffisant ? `échantillon insuffisant (${grouper(neuf.transactions)} vente(s), minimum ${MIN_VENTES_NEUF}) — non publié` : 'absent des données — non estimé', neuf.mediane);
  } else if (neufTotal) {
    // Type de référence sans aucune vente neuve (le neuf d'un autre type reste dans le tableau « Neuf et ancien »).
    ajouter(`Prix médian au m² — neuf (VEFA)${ref && neufTotal.transactions > 0 ? `, ${lib(ref)}` : ''}`, 'absent des données — non estimé');
  }
  // MARCHE-UI-2 : autre type retenu pour le neuf → son prix, sous le nom du type réellement mesuré.
  if (rNeuf && rNeuf.nature === 'autre_type') ajouter(`Prix médian au m² — neuf (VEFA)${rNeuf.suffixe}`, rNeuf.mediane ? eurM2(rNeuf.mediane) : 'non publié', rNeuf.mediane);
  const prixSortie = options.prixSortie ?? null;
  const ecln = options.ecln ?? null;
  // BANQUE-MARCHE-RACCORD-1 : le repère ECLN n'est transmis que s'il est fourni (sinon arguments identiques à avant).
  const refs = ecln ? { neuf: indNeuf, ancien: referenceAncienDepuisBloc(bloc), ecln } : { neuf: indNeuf, ancien: referenceAncienDepuisBloc(bloc) };
  const ecartBrut = prixSortie
    ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, refs, { tauxTvaPct: prixSortie.tauxTvaPct ?? null })
    : null;
  // BANQUE-COHERENCE-1 : substitution de type dite dans le texte de l'écart et ses limites.
  const sub = typeMarche?.substitution ?? null;
  const ecart: EcartPrixSortie | null = ecartBrut && sub && ecartBrut.origineReference !== 'ecln_departemental' && ecartBrut.referenceUtilisee
    ? { ...ecartBrut, texte: `${ecartBrut.texte} Type de bien : ${sub.motif}.`, limites: [...ecartBrut.limites, `Type de bien : ${sub.motif} — écart à lire avec prudence.`] }
    : ecartBrut;
  const parEcln = ecart?.origineReference === 'ecln_departemental' && !!ecln;
  if (parEcln) {
    // Repère départemental du neuf, sur sa propre ligne, avec sa source (SDES) : jamais présenté comme une vente DVF.
    indicateurs.push({
      libelle: `Prix moyen au m² — neuf, ${nomRepereEcln(ecln)}`,
      valeur: `${grouper(ecln!.valeurEurM2!)} €/m² TTC hors parking — ${ecln!.departement?.libelle ?? 'département'} (${ecln!.departement?.code ?? '—'}), ${grouper(ecln!.reservations ?? 0)} réservation(s) au trimestre${ecln!.indicatif ? ' (indicatif)' : ''}`,
      source: ecln!.source,
    });
  }
  if (ecart) {
    const valeur = ecart.statut === 'calcule'
      ? `${ecart.ecartPct! > 0 ? '+' : ''}${grouper(ecart.ecartPct!, 1)} % par rapport ${libelleReferenceEcart(ecart, ecln, typeMarche)}${ecart.baseRetenue === null ? ' — base du prix retenu non précisée' : ''}`
      : ecart.statut === 'bases_differentes' ? 'non calculé : prix retenu HT, prix DVF TTC (aucune conversion implicite)'
        : ecart.statut === 'sans_reference' ? 'non calculé : aucune référence de marché publiée' : 'non calculé : prix de sortie non renseigné';
    indicateurs.push({ libelle: 'Écart du prix de sortie retenu au marché', valeur,
      source: parEcln ? `${ecln!.source} ; prix de sortie : bilan du projet` : `${sourceDe(bloc, null)} ; prix de sortie : bilan du projet` });
  }
  if (ancienElargi) ajouter('Évolution des prix', 'non calculée sur le périmètre élargi');
  // BANQUE-COHERENCE-1 : l'évolution reste celle du type de référence de l'étude ; dite si le type retenu a changé.
  else if (bloc.evolution) ajouter(`Évolution des prix (${bloc.evolution.periode}${blocRecu.typeReference && blocRecu.typeReference !== vue.bloc.typeReference ? `, ${lib(blocRecu.typeReference)}` : ''})`, `${bloc.evolution.chiffre.valeur > 0 ? '+' : ''}${grouper(bloc.evolution.chiffre.valeur, 1)} %`, bloc.evolution.chiffre);
  else ajouter('Évolution des prix', 'non calculée (voir données manquantes)');

  const segments = {
    tete: ['Segment', 'Ventes', 'Médiane', 'Moyenne', 'Fourchette', 'Remarque'],
    lignes: segs.flatMap((s) => {
      const horsType = ligneHorsTypeProjet(retenus, s);
      const elargie = ligneElargieApres(retenus, s, segs);
      return [
        [`${LIB_SEGMENT[s.segment]}${s.typeBien ? ` — ${lib(s.typeBien)}` : parType ? ' — tous types' : ''}`, grouper(s.transactions), eurM2(s.mediane), eurM2(s.moyenne), fourchetteTexte(s.fourchette ?? null),
          horsType ? [s.motif, 'ce n’est pas le type du projet'].filter(Boolean).join(' — ') : s.motif ?? ''],
        ...(elargie ? [[`${LIB_SEGMENT[s.segment]} — ${lib(elargie.typeRetenu)} — ${elargie.mention}`, elargie.transactions !== null ? grouper(elargie.transactions) : '—', eurM2(elargie.mediane), '—', '—', 'prix retenu (périmètre élargi)']] : []),
      ];
    }),
  };
  const typologies = bloc.typologies?.length
    ? { tete: ['Typologie', 'Ventes', 'Part', 'Médiane'], lignes: bloc.typologies.map((t) => [t.libelle, grouper(t.transactions), `${grouper(t.partPct, 1)} %`, t.mediane ? eurM2(t.mediane) : 'moins de 5 ventes']) }
    : null;
  const serie = !ancienElargi && bloc.serie && bloc.serie.length
    ? { tete: ['Année', 'Médiane de l’ancien'], lignes: bloc.serie.map((p) => [p.periode, `${grouper(p.valeur)} €/m²`]) }
    : null;
  const comparables = bloc.comparables?.length
    ? {
      tete: ['Date', 'Segment', 'Type', 'Surface', 'Prix / m²', 'Distance', 'Adresse'],
      lignes: bloc.comparables.map((c) => [dateFr(c.date), c.segment ? (c.segment === 'neuf' ? 'Neuf' : 'Ancien') : '—', c.typeLocal ?? '—',
        c.surfaceM2 != null ? `${grouper(c.surfaceM2)} m²` : '—', `${grouper(c.prixM2)} €`, c.distanceM != null ? `${grouper(c.distanceM)} m` : '—', c.adresse ?? '—']),
    }
    : null;
  let carte: DocumentEtudeMarche['carte'] = null;
  if (bloc.carte && bloc.carte.points.length) {
    const centre = bloc.carte.centre ?? {
      lat: bloc.carte.points.reduce((a, p) => a + p.lat, 0) / bloc.carte.points.length,
      lon: bloc.carte.points.reduce((a, p) => a + p.lon, 0) / bloc.carte.points.length,
    };
    const points = bloc.carte.points.map((p) => ({ ...projeter(centre, p), prixM2: p.prixM2, segment: p.segment }));
    const etendue = Math.max(bloc.carte.rayonM ?? 0, ...points.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) * 1.08 || 100;
    carte = { rayonM: bloc.carte.rayonM, points, etendueM: etendue };
  }
  const s = bloc.sources;
  return {
    titre: `Étude de marché — ${zone}`,
    sousTitre: `Édition du ${dateFr(editeLe)} · Données DVF jusqu’au ${dateFr(s[0]?.date ?? null)}`,
    perimetre: bloc.perimetre ?? null,
    confiance: `Confiance ${LIB_CONFIANCE[bloc.confiance]}`,
    synthese: syntheseAffichee(bloc, retenus) ?? null,
    indicateurs, segments, typologies, serie, comparables, carte,
    avertissements: [...(bloc.avertissements ?? []), ...bandeauSelection, ...(ecart ? [ecart.texte, ...ecart.limites] : [])],
    manques: [...(retenus?.noteManques && (bloc.manques ?? []).length ? [retenus.noteManques] : []), ...(bloc.manques ?? []), 
      // MARCHE-UI-2 : l'autre type RETENU pour le neuf est écrit par sa propre ligne d'indicateur ; la phrase « autre type
      // de bien, non retenu comme référence » ne s'écrit donc pas à côté.
      ...(ref && !neufType && neufTotal && neufTotal.transactions > 0 && rNeuf?.nature !== 'autre_type' ? [indNeuf.texte] : [])],
    sources: [...s.map((x) => [x.nom, x.licence ? `licence ${x.licence}` : null, x.millesimes?.length ? `millésimes ${x.millesimes.join(', ')}` : null,
      x.date ? `données jusqu’au ${dateFr(x.date)}` : 'date non précisée', x.ref ? `référence ${x.ref}` : null].filter(Boolean).join(' — ')),
      ...(parEcln ? [ecln!.source] : [])],
    methode: [
      'Ventes de logements (appartements, maisons) issues des Demandes de valeurs foncières (DGFiP), version géolocalisée d’Etalab.',
      'Neuf = ventes en l’état futur d’achèvement (VEFA) ; ancien = ventes. Les deux ne sont jamais mélangés. Un prix du neuf absent des données n’est pas estimé.',
      // BANQUE-007 : règle alignée sur le moteur MARCHE-2 (SEUILS.ecartsInterquartiles = 3, SEUILS.aberrants = 10) ; AVANT :
      // « 1,5 écart interquartile, à partir de 8 ventes », règle de MARCHE-1 abandonnée.
      'Nettoyage : lignes d’une même vente regroupées ; ventes de plusieurs logements écartées (prix global non ventilable) ; prix hors 500 – 25 000 €/m² écartés ; valeurs aberrantes écartées au-delà de 3 écarts interquartiles (logarithme du prix), par segment et type de bien, à partir de 10 ventes, dans le périmètre retenu.',
      `Prix DVF : valeur foncière (prix net vendeur, TVA incluse, hors frais de notaire) divisée par la surface bâtie déclarée ou, pour une VEFA sans surface bâtie, par la surface Carrez du lot unique. Neuf publié à partir de ${MIN_VENTES_NEUF} ventes en VEFA du type de bien de référence ; en dessous : « échantillon insuffisant », sans valeur.`,
      'Médiane et moyenne publiées à partir de 5 ventes ; quartiles à partir de 8 (sinon min – max). Moins de 10 ventes : périmètre élargi (rayon, puis période, puis commune entière sur 60 mois), toujours déclaré.',
      'Évolution : médiane des 12 derniers mois de données comparée aux 12 mois précédents (5 ventes au moins dans chacun ; au-delà de ±50 %, non publiée).',
    ],
    mention: 'Document établi automatiquement par Mimmoza à partir de données publiques. Il ne constitue ni une expertise ni une estimation de la valeur d’un bien.',
    nomFichier: `etude-marche-${nomSur(zone)}-${editeLe.slice(0, 10)}`,
    confrontation: { neuf: indNeuf, ecart, ...(ecln ? { ecln } : {}), ...(typeMarche ? { typeMarche } : {}) },
    ...(selection.length ? { selection } : {}),
  };
}
