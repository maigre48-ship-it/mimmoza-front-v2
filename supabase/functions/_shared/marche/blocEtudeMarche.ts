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

/** MARCHE-2 : stats par type, sans les listes (compact pour le modèle). FIABILITE-CORR-1 : surfaces de l'échantillon. */
const statsCourtes = (v: unknown): Obj => {
  const s = obj(v), el = obj(s.elargi), es = obj(el.stats);
  return {
    transactions: s.transactions, mediane: s.mediane, moyenne: s.moyenne, fourchette: s.fourchette, motif: s.motif, surfaceCarrez: s.surfaceCarrez,
    surfaceMediane: s.surfaceMediane ?? null, surfaceMin: s.surfaceMin ?? null, surfaceMax: s.surfaceMax ?? null, trancheSurface: trancheSurface(s),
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
export function etudePourChat(brut: unknown): Obj | null {
  const e = obj(brut);
  if (e.version !== VERSION_ETUDE_MARCHE) return null;
  const carte = obj(e.carte);
  return {
    version: e.version, statut: e.statut, perimetre: e.perimetre, decalage: e.decalage, transactions: e.transactions, segments: e.segments,
    reference: { type: obj(e.reference).type, choix: obj(e.reference).choix },
    parType: Object.fromEntries(SEG.map((k) => [k, Object.fromEntries(TYPES.map((t) => [t, statsCourtes(obj(obj(e.parType)[k])[t])]))])),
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
      + 'cette tranche, dis-le et ne donne pas ce prix comme le sien.',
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
  const resume = ancien.mediane
    ? `Ancien${libRef} : médiane ${Math.round(ancien.mediane.valeur).toLocaleString('fr-FR')} €/m² sur ${ancien.transactions} ventes (DVF${jusquau ? `, données jusqu’au ${dateFr(jusquau)}` : ''}).`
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
