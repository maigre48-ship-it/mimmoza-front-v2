// supabase/functions/_shared/marche/blocEtudeMarche.ts
// =============================================================================
// MARCHE-1 — Étude de marché DVF (etudeMarche.ts) → (1) version compacte relayée au modèle par copilot-chat,
// (2) bloc `etude_marche` du contrat UI-2 (`_shared/conversation/blocs.ts`), construit par le CODE.
//
// Module PUR. La sortie d'une fonction Edge est une donnée NON fiable : tout est relu avec des gardes, et le bloc
// produit passe ensuite par le validateur du contrat (un bloc refusé n'est jamais proposé).
// Chaque chiffre du bloc porte `source: 'calcule'`, une référence `<ref>#<chemin>` et la date de la donnée
// (« données jusqu'au … » = vente la plus récente du périmètre retenu).
// =============================================================================
import type { BlocEtudeMarche, Chiffre, SegmentEtude, SegmentMarche, TypeBienMarche } from '../conversation/blocs.ts';
// Seulement la version (fichier minuscule) : le moteur n'entre pas dans le graphe de copilot-chat.
import { VERSION_ETUDE_MARCHE } from './version.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const tab = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const date = (v: unknown): string | null => { const t = tx(v, 40); return t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null; };
const SEG: readonly SegmentMarche[] = ['ancien', 'neuf'];
const seg = (v: unknown): SegmentMarche | null => (SEG.includes(v as SegmentMarche) ? v as SegmentMarche : null);
const TYPES: readonly TypeBienMarche[] = ['Appartement', 'Maison'];
const PLURIEL: Readonly<Record<TypeBienMarche, string>> = { Appartement: 'appartements', Maison: 'maisons' };
/**
 * FIABILITE-CORR-1 (défaut 7, cas FIA-A03) : tranche de surface de l'échantillon, écrite DANS la donnée relayée au modèle.
 * AVANT : ni surface médiane ni bornes de surface → rien n'empêchait d'appliquer la médiane de ventes de 60-140 m² à une
 * maison de 300 m². Null si les bornes manquent (étude d'une version antérieure, aucune vente).
 */
export function trancheSurface(v: unknown): string | null {
  const s = obj(v);
  const min = nb(s.surfaceMin), max = nb(s.surfaceMax), med = nb(s.surfaceMediane), n = nb(s.transactions);
  if (min === null || max === null || !n || n <= 0) return null;
  const m2 = (x: number) => `${Math.round(x).toLocaleString('fr-FR')} m²`;
  const bornes = min === max ? `ventes de ${m2(min)}` : `ventes de ${m2(min)} à ${m2(max)}`;
  return `${bornes}${med !== null ? ` (surface médiane ${m2(med)})` : ''} : prix valable pour cette tranche de surface seulement — ne pas extrapoler hors de la tranche de surface de l’échantillon.`;
}

/** CHAT-FIABILITE-2 : écart retenu pour une « surface comparable » (±25 %). */
export const ECART_SURFACE_COMPARABLE = 0.25;
export type PositionSurface = 'dans_la_tranche' | 'sous_la_tranche' | 'au_dessus_de_la_tranche';

/**
 * CHAT-FIABILITE-2 (constat 2, Saint-Cloud) : « La surface de 200 m² se situe hors de la tranche … (12 m² à 250 m²) ».
 * Le verdict DANS / HORS de la tranche est calculé ici, par le code, avec le nombre de ventes de surface comparable
 * (±25 %) quand l'étude porte les surfaces des ventes. Null si la surface du bien ou les bornes manquent. Pure.
 */
export function positionSurfaceBien(v: unknown, surfaceBien: number | null | undefined): Obj | null {
  const s = obj(v);
  const min = nb(s.surfaceMin), max = nb(s.surfaceMax), med = nb(s.surfaceMediane), n = nb(s.transactions);
  if (surfaceBien == null || !Number.isFinite(surfaceBien) || surfaceBien <= 0 || min === null || max === null || !n) return null;
  const m2 = (x: number) => `${Math.round(x).toLocaleString('fr-FR').replace(/\u202f/g, ' ')} m²`;
  const position: PositionSurface = surfaceBien < min ? 'sous_la_tranche' : surfaceBien > max ? 'au_dessus_de_la_tranche' : 'dans_la_tranche';
  const bas = Math.round(surfaceBien * (1 - ECART_SURFACE_COMPARABLE)), haut = Math.round(surfaceBien * (1 + ECART_SURFACE_COMPARABLE));
  const surfaces = Array.isArray(s.surfacesVentes) ? (s.surfacesVentes as unknown[]).map(nb).filter((x): x is number => x !== null) : null;
  const comparables = surfaces ? surfaces.filter((x) => x >= bas && x <= haut).length : null;
  const tranche = `${m2(min)} à ${m2(max)}${med !== null ? `, surface médiane ${m2(med)}` : ''}`;
  const compte = comparables === null
    ? 'nombre de ventes de surface comparable non calculé (étude sans le détail des surfaces)'
    : `${comparables} vente${comparables > 1 ? 's' : ''} de surface comparable (${m2(bas)} à ${m2(haut)}, ±25 %) sur ${Math.round(n)}`;
  const texte = position === 'dans_la_tranche'
    ? `La surface du bien (${m2(surfaceBien)}) est DANS la tranche des ventes (${tranche}) ; ${compte}.`
      + (med !== null && Math.abs(surfaceBien - med) > med * ECART_SURFACE_COMPARABLE ? ` Le prix médian reflète surtout des surfaces proches de ${m2(med)} : peu représentatif d’un bien de ${m2(surfaceBien)}.` : '')
    : `La surface du bien (${m2(surfaceBien)}) est HORS de la tranche des ventes (${tranche}) : ce prix ne vaut pas pour ce bien.`;
  return { surfaceBien, position, ventesComparables: comparables, bornesComparables: { min: bas, max: haut }, texte };
}

/** CHAT-FIABILITE-2 (constat 3) : point depuis lequel les distances des comparables sont mesurées.
 *  DVF-ANCRAGE-1 : « voie » (numéro non confirmé, milieu de la rue) et « adresse_sans_parcelle », posés par copilot-chat
 *  (`perimetre.ancrage.phrase`), sont dits tels quels — jamais comme le point du bien. */
export function distancesMesureesDepuis(centreOrigine: unknown, ancrage?: unknown): string | null {
  if (centreOrigine === 'point') return 'Distances mesurées depuis le point du bien transmis (parcelle ou adresse vérifiée).';
  if (centreOrigine === 'centre_commune') return 'Distances mesurées depuis le centre de la commune, pas depuis l’adresse du bien.';
  if (centreOrigine === 'voie' || centreOrigine === 'adresse_sans_parcelle') {
    return tx(obj(ancrage).phrase, 400) ?? (centreOrigine === 'voie'
      ? 'Distances mesurées depuis le milieu de la voie (numéro non confirmé, pas de parcelle), pas depuis le bien.'
      : 'Distances mesurées depuis le point d’adresse (aucune parcelle à ce point), pas depuis une parcelle.');
  }
  return null;
}

/**
 * DVF-ANCRAGE-1 (production du 09/12) : « médiane … sur 311 ventes » (ancien, type de référence) et « Transactions
 * analysées 314 » (toutes les ventes retenues : ancien + neuf, tous types) dans la même réponse. Décompte EXACT du total,
 * par segment et par type, depuis les effectifs de l'étude. Null si le total est déjà celui de l'ancien du type de
 * référence (rien à expliquer) ou si les effectifs manquent. Pure.
 */
export function compositionVentes(brut: unknown): string | null {
  const e = obj(brut);
  const n = nb(e.transactions);
  const parType = obj(e.parType);
  const typeRef = TYPES.find((t) => t === obj(e.reference).type) ?? null;
  if (n === null || n <= 0 || !typeRef) return null;
  const eff = (k: SegmentMarche, t: TypeBienMarche) => Math.max(0, Math.round(nb(obj(obj(parType[k])[t]).transactions) ?? 0));
  if (eff('ancien', typeRef) === n) return null;
  const parties = SEG.flatMap((k) => {
    const types = TYPES.filter((t) => eff(k, t) > 0);
    if (!types.length) return [];
    return [`${types.map((t) => `${eff(k, t)} ${eff(k, t) > 1 ? PLURIEL[t] : PLURIEL[t].slice(0, -1)}`).join(' et ')} ${k === 'ancien' ? 'dans l’ancien' : 'dans le neuf (VEFA)'}`];
  });
  return parties.length ? `${Math.round(n)} = ${parties.join(' + ')}` : null;
}

/** MARCHE-2 : stats par type, sans les listes (compact pour le modèle). FIABILITE-CORR-1 : surfaces de l'échantillon. */
const statsCourtes = (v: unknown, surfaceBien: number | null = null): Obj => {
  const s = obj(v), el = obj(s.elargi), es = obj(el.stats);
  const position = positionSurfaceBien(s, surfaceBien);
  return {
    transactions: s.transactions, mediane: s.mediane, moyenne: s.moyenne, fourchette: s.fourchette, motif: s.motif, surfaceCarrez: s.surfaceCarrez,
    surfaceMediane: s.surfaceMediane ?? null, surfaceMin: s.surfaceMin ?? null, surfaceMax: s.surfaceMax ?? null, trancheSurface: trancheSurface(s),
    ...(position ? { positionSurfaceBien: position } : {}),
    elargissementPropose: s.elargi ? {
      perimetre: el.perimetre, transactions: es.transactions, mediane: es.mediane, fourchette: es.fourchette,
      surfaceMediane: es.surfaceMediane ?? null, surfaceMin: es.surfaceMin ?? null, surfaceMax: es.surfaceMax ?? null, trancheSurface: trancheSurface(es),
    } : null,
  };
};

/** Points de carte et comparables relayés au MODÈLE (borne de coût). */
export const LIMITES_CHAT = Object.freeze({ points: 40, comparables: 8, typologies: 12, ecarts: 10 });

/**
 * Étude relayée au modèle (et persistée avec l'appel d'outil) : mêmes chiffres, listes bornées. Null si la sortie n'est
 * pas une étude MARCHE-1. Pure.
 */
export function etudePourChat(brut: unknown, o: { surfaceBien?: number | null } = {}): Obj | null {
  const e = obj(brut);
  if (e.version !== VERSION_ETUDE_MARCHE) return null;
  const carte = obj(e.carte);
  const distances = distancesMesureesDepuis(obj(e.perimetre).centreOrigine, obj(e.perimetre).ancrage);
  return {
    version: e.version, statut: e.statut, perimetre: e.perimetre, decalage: e.decalage, transactions: e.transactions, segments: e.segments,
    ...(distances ? { distancesMesureesDepuis: distances } : {}),
    reference: { type: obj(e.reference).type, choix: obj(e.reference).choix },
    parType: Object.fromEntries(SEG.map((k) => [k, Object.fromEntries(TYPES.map((t) => [t, statsCourtes(obj(obj(e.parType)[k])[t], o.surfaceBien ?? null)]))])),
    surfacesNeuf: e.surfacesNeuf,
    typologies: tab(e.typologies).slice(0, LIMITES_CHAT.typologies), evolution: e.evolution, evolutionParType: e.evolutionParType, serie: e.serie,
    comparables: tab(e.comparables).slice(0, LIMITES_CHAT.comparables).map((c) => {
      const x = obj(c);
      return { date: x.date, segment: x.segment, type: x.type, surfaceM2: x.surfaceM2, pieces: x.pieces, prixM2: x.prixM2, distanceM: x.distanceM, adresse: x.adresse, commune: x.commune };
    }),
    carte: { centre: carte.centre ?? null, rayonM: carte.rayonM ?? null, points: tab(carte.points).slice(0, LIMITES_CHAT.points), sansCoordonnees: carte.sansCoordonnees ?? 0 },
    exclusions: e.exclusions, detailExclusions: tab(e.detailExclusions).slice(0, LIMITES_CHAT.ecarts), sources: e.sources, manques: e.manques, avertissements: e.avertissements,
    echantillonFaible: e.echantillonFaible, confiance: e.confiance, synthese: e.synthese,
    consigne: 'Cite chaque chiffre avec sa source (DVF) et la date « données jusqu’au » (dis le décalage de publication). '
      + 'Neuf et ancien sont distincts, appartements et maisons aussi : donne la médiane du type de référence (reference.type), '
      + 'jamais une médiane tous types comme prix d’un projet. Si le neuf est absent, dis-le, sans jamais l’estimer depuis '
      + 'l’ancien ; si le neuf est lu par la surface Carrez, dis-le. Une évolution « indicatif » se dit indicative. Répète les '
      + 'avertissements (échantillon faible, élargissement fait ou proposé : cite le périmètre élargi) et les données manquantes. '
      + 'Un prix au m² ne vaut que pour la tranche de surface de son échantillon (parType.*.*.trancheSurface, surfaceMin à '
      + 'surfaceMax) : ne pas extrapoler hors de la tranche de surface de l’échantillon ; si la surface du bien est hors de '
      + 'cette tranche, dis-le et ne donne pas ce prix comme le sien. '
      + 'Si parType.*.*.positionSurfaceBien est présent, son verdict est calculé par le code : reprends-le tel quel — '
      + '« hors de la tranche » seulement si position vaut sous_la_tranche ou au_dessus_de_la_tranche ; dans la tranche, '
      + 'dis combien de ventes sont de surface comparable (ventesComparables). '
      + 'Les distances des comparables se mesurent depuis le point dit dans distancesMesureesDepuis : n’écris « proches de votre adresse » '
      + '(ni « proche du bien ») que si ce point est celui du bien, jamais quand il est le centre de la commune ni le milieu d’une voie au numéro non confirmé. '
      + 'Le nombre de ventes d’une médiane est celui de son segment et de son type (parType.*.*.transactions) ; `transactions` compte '
      + 'toutes les ventes retenues (ancien + neuf, tous types) : ne présente jamais l’un pour l’autre.',
  };
}

const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Bloc `etude_marche` depuis une étude (complète ou compacte). `ref` : référence de la donnée (ex.
 * `dvf-comparables-v1:64065`). Null si rien d'affichable. Pure — le bloc doit encore passer `validerBloc`.
 */
export function blocDepuisEtude(brut: unknown, o: { ref: string; zone?: string | null }): BlocEtudeMarche | null {
  const e = obj(brut);
  if (e.version !== VERSION_ETUDE_MARCHE) return null;
  const n = nb(e.transactions);
  if (n === null || n <= 0) return null;
  const sources = tab(e.sources).map(obj);
  const jusquau = date(sources[0]?.donneesJusquau);
  const ch = (valeur: number, chemin: string, unite: Chiffre['unite'] = 'EUR_M2'): Chiffre => ({
    valeur, unite, source: 'calcule', ref: `${o.ref}#${chemin}`, ...(jusquau ? { date: jusquau } : {}),
  });
  const segs = obj(e.segments);
  const parType = obj(e.parType);
  const ligne = (k: SegmentMarche, s: Obj, chemin: string, typeBien?: TypeBienMarche): SegmentEtude => {
    const med = nb(s.mediane), moy = nb(s.moyenne);
    const f = obj(s.fourchette);
    const bas = nb(f.bas), haut = nb(f.haut);
    const nature = f.nature === 'q1_q3' || f.nature === 'min_max' ? f.nature : null;
    return {
      segment: k, ...(typeBien ? { typeBien } : {}), transactions: Math.max(0, Math.round(nb(s.transactions) ?? 0)),
      mediane: med !== null ? ch(med, `${chemin}.mediane`) : null,
      moyenne: moy !== null ? ch(moy, `${chemin}.moyenne`) : null,
      fourchette: nature && bas !== null && haut !== null && bas <= haut ? { nature, bas: ch(bas, `${chemin}.fourchette.bas`), haut: ch(haut, `${chemin}.fourchette.haut`) } : null,
      motif: tx(s.motif),
    };
  };
  // MARCHE-2 : totaux (effectifs, tous types) puis une ligne par type vendu ; le prix principal est celui du type de référence.
  const typeRef = TYPES.find((t) => t === obj(e.reference).type) ?? null;
  const segments: SegmentEtude[] = [
    ...SEG.map((k) => ligne(k, obj(segs[k]), `segments.${k}`)),
    ...SEG.flatMap((k) => TYPES.flatMap((t) => {
      const s = obj(obj(parType[k])[t]);
      return (nb(s.transactions) ?? 0) > 0 || (k === 'ancien' && t === typeRef) ? [ligne(k, s, `parType.${k}.${t}`, t)] : [];
    })),
  ];
  const ancien = (typeRef && segments.find((s) => s.segment === 'ancien' && s.typeBien === typeRef)) || segments[0];
  const evo = obj(e.evolution);
  const evoPct = nb(evo.pct);
  const rec = obj(evo.recente), pre = obj(evo.precedente);
  const perimetre = obj(e.perimetre);
  const commune = obj(perimetre.commune);
  const carte = obj(e.carte);
  const centre = obj(carte.centre);
  const points = tab(carte.points).map(obj).flatMap((p) => {
    const lat = nb(p.lat), lon = nb(p.lon), prix = nb(p.prixM2), s = seg(p.segment);
    return lat !== null && lon !== null && prix !== null && s ? [{ lat, lon, prixM2: prix, segment: s, date: date(p.date) }] : [];
  });
  const serie = tab(e.serie).map(obj).flatMap((p) => {
    const a = nb(p.annee), m = nb(p.mediane);
    return a !== null && m !== null ? [{ periode: String(Math.round(a)), valeur: m }] : [];
  });
  const comparables = tab(e.comparables).map(obj).flatMap((c) => {
    const prix = nb(c.prixM2);
    if (prix === null) return [];
    return [{
      date: date(c.date), prixM2: prix, surfaceM2: nb(c.surfaceM2), typeLocal: tx(c.type, 60), distanceM: nb(c.distanceM),
      commune: tx(c.commune, 120), adresse: tx(c.adresse, 200), segment: seg(c.segment),
    }];
  });
  const source = sources[0] ?? {};
  const millesimes = tab(source.millesimes).map(nb).filter((x): x is number => x !== null && x >= 1900 && x <= 2100).map(Math.round);
  const zone = o.zone ?? tx(commune.nom, 120);
  const libRef = typeRef ? `, ${PLURIEL[typeRef]}` : '';
  // DVF-ANCRAGE-1 : le total (`transactions`) n'est pas l'effectif de la médiane : le résumé dit les deux, exactement.
  const composition = compositionVentes(e);
  const resume = ancien.mediane
    ? `Ancien${libRef} : médiane ${Math.round(ancien.mediane.valeur).toLocaleString('fr-FR')} €/m² sur ${ancien.transactions} ventes (DVF${jusquau ? `, données jusqu’au ${dateFr(jusquau)}` : ''}).${composition ? ` Ventes retenues au total : ${composition}.` : ''}`
    : `${n} vente(s) DVF sur le périmètre, trop peu pour une médiane de l’ancien${libRef}.`;
  return {
    type: 'etude_marche',
    titre: 'Étude de marché',
    ...(zone ? { zone: zone.slice(0, 120) } : {}),
    ...(tx(e.synthese, 1000) ? { synthese: tx(e.synthese, 1000)! } : {}),
    prixM2: ancien.mediane ? { statistique: 'median', chiffre: ancien.mediane } : null,
    transactions: Math.round(n),
    ...(ancien.fourchette ? { fourchette: ancien.fourchette } : {}),
    ...(evoPct !== null && date(rec.au) && date(pre.du)
      ? { evolution: { chiffre: ch(evoPct, 'evolution.pct', 'PCT'), periode: `ancien${libRef}, 12 mois au ${dateFr(date(rec.au)!)} vs 12 mois précédents${evo.indicatif === true ? ` — indicatif (${nb(pre.n) ?? '?'} puis ${nb(rec.n) ?? '?'} ventes)` : ''}` } }
      : {}),
    ...(serie.length ? { serie } : {}),
    ...(comparables.length ? { comparables } : {}),
    sources: [{
      nom: tx(source.nom, 120) ?? 'DVF — Demandes de valeurs foncières',
      date: jusquau,
      ref: o.ref,
      ...(tx(source.licence, 80) ? { licence: tx(source.licence, 80)! } : {}),
      ...(millesimes.length ? { millesimes } : {}),
    }],
    confiance: e.confiance === 'elevee' || e.confiance === 'moyenne' ? e.confiance : 'faible',
    ...(tx(perimetre.libelle, 200) ? { perimetre: tx(perimetre.libelle, 200)! } : {}),
    segments,
    ...(typeRef ? { typeReference: typeRef } : {}),
    typologies: tab(e.typologies).map(obj).slice(0, 20).flatMap((t) => {
      const lib = tx(t.libelle, 80), nt = nb(t.transactions), part = nb(t.partPct), med = nb(t.mediane);
      return lib && nt !== null && part !== null ? [{ libelle: lib, transactions: Math.round(nt), partPct: Math.max(0, Math.min(100, part)), mediane: med !== null ? ch(med, `typologies.${tx(t.cle, 40) ?? lib}.mediane`) : null }] : [];
    }),
    carte: points.length || (nb(centre.lat) !== null && nb(centre.lon) !== null)
      ? { centre: nb(centre.lat) !== null && nb(centre.lon) !== null ? { lat: nb(centre.lat)!, lon: nb(centre.lon)! } : null, rayonM: nb(carte.rayonM), points }
      : null,
    manques: tab(e.manques).map((x) => tx(x, 400)).filter((x): x is string => !!x).slice(0, 20),
    avertissements: tab(e.avertissements).map((x) => tx(x, 400)).filter((x): x is string => !!x).slice(0, 20),
    resume,
  };
}
