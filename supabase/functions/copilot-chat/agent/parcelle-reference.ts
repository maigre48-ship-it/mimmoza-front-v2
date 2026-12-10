// supabase/functions/copilot-chat/agent/parcelle-reference.ts
// =============================================================
// CHAT-FIABILITE-2 (constat de production du 07/12, 17 h 58) — PARCELLE DE RÉFÉRENCE de la conversation.
//
// Constat : « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » — la carte Foncier résout la
// parcelle 75116000DT0032, mais le PPR reçoit {lat, lng, commune, code_insee} (aucun identifiant : « liste au niveau
// commune ») et les risques reçoivent l'identifiant dont le centre cadastral est introuvable (arrondissement :
// « 0 feature ») → « résultat À LA COMMUNE ». À Saint-Cloud, le DVF reçoit parcel_id mais centre son rayon sur la
// commune. Le modèle ne recopie pas toujours `a_utiliser_ensuite`.
//
// Règle : une parcelle résolue SÛREMENT par get_parcelle_depuis_adresse (numéro reconnu, parcelle trouvée) devient la
// parcelle de référence des outils de lieu suivants (risques, PPR, DVF, étude de marché, urbanisme) :
//   · même tour : prioritaire sur la parcelle ouverte à l'écran (l'utilisateur vient de nommer cette adresse) ;
//   · tour précédent : seulement si aucune parcelle n'est ouverte, si la DERNIÈRE adresse demandée a été résolue
//     sûrement et si aucun autre identifiant n'a été demandé depuis ;
//   · jamais si le modèle désigne un autre lieu (autre identifiant, autre commune, autre code postal, autre numéro) ;
//   · jamais une parcelle non confirmée (voie sans numéro, commune seule, point hors parcelle) : une adresse non
//     confirmée dans le tour ANNULE la parcelle du tour précédent.
// L'identifiant (et, s'il manque, le point d'adresse BAN, qui est DANS la parcelle) est ajouté à l'entrée de l'outil,
// seulement dans les propriétés que son schéma déclare ; la sortie porte `parcelle_reference` (source du point).
// Module PUR, hormis la lecture des appels précédents (client injecté).
// =============================================================

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const nbr = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

export const OUTIL_ADRESSE = 'get_parcelle_depuis_adresse';
const RE_IDU = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;
const idu = (v: unknown): string | null => {
  const t = (txt(v) ?? '').replace(/\s/g, '').toUpperCase();
  return RE_IDU.test(t) ? t : null;
};
/** Score BAN minimal (sur 100) pour tenir un numéro pour sûr. */
export const SCORE_BAN_MIN = 50;

/** Outils de LIEU qui reçoivent la parcelle de référence. */
export const OUTILS_PARCELLE_REFERENCE: ReadonlySet<string> = new Set([
  'get_risks_georisques', 'get_ppr_detail', 'get_dvf_comparables', 'get_etude_marche',
  'get_zonage_plu', 'get_prescriptions_urbanisme', 'get_servitudes', 'get_parcel_plu', 'synthese_urbanisme',
  'get_classement_sonore', 'get_monuments_historiques',
]);

export type OrigineParcelle = 'adresse_resolue_ce_tour' | 'adresse_resolue_tour_precedent';
export interface ParcelleReference {
  idu: string; lat: number; lon: number;
  codeInsee: string | null; inseeAdresse: string | null; commune: string | null; codePostal: string | null; adresse: string | null;
  origine: OrigineParcelle;
}
export interface TraceParcelle { idu: string; origine: OrigineParcelle; adresse: string | null; ajoute: string[]; source: string }

/** Parcelle SÛRE d'une sortie de get_parcelle_depuis_adresse, ou null (voie sans numéro, commune seule, pas de parcelle…). */
export function parcelleSureDepuisSortie(sortie: unknown): Omit<ParcelleReference, 'origine'> | null {
  const s = obj(sortie);
  if (s.status !== 'ok') return null;
  const d = obj(s.data), a = obj(d.adresse), p = obj(d.parcelle);
  const id = idu(p.idu);
  const lat = nbr(a.lat), lon = nbr(a.lon);
  if (!id || lat === null || lon === null) return null;
  if (a.precision !== 'housenumber' || d.numero_non_reconnu === true || d.point_non_representatif === true) return null;
  const score = nbr(a.score_confiance);
  if (score !== null && score < SCORE_BAN_MIN) return null;
  return {
    idu: id, lat, lon,
    codeInsee: txt(p.code_insee), inseeAdresse: txt(a.code_insee), commune: txt(a.commune), codePostal: txt(a.code_postal), adresse: txt(a.libelle),
  };
}

/**
 * DVF-ANCRAGE-1 (production du 09/12, « 10 rue de Paris à Montreuil ») : point BAN d'une adresse NON confirmée — la VOIE
 * (numéro inconnu de la BAN, point au milieu de la rue) ou un point d'adresse sans parcelle cadastrale. Ce n'est PAS le
 * bien et aucune parcelle n'en est tirée ; il sert seulement à centrer un rayon de marché (DVF), en le disant.
 */
export interface PointAdresseNonConfirme {
  nature: 'voie' | 'adresse_sans_parcelle';
  lat: number; lon: number;
  libelle: string | null; numeroDemande: string | null;
  codeInsee: string | null; commune: string | null; codePostal: string | null;
}

/**
 * Point d'une sortie de get_parcelle_depuis_adresse NON confirmée, ou null. Pure.
 * · voie (BAN « street ») : numéro inconnu (sortie `partial`) ou voie sans numéro (sortie `ok` dont la parcelle, celle du
 *   point de la rue, n'est PAS reprise) ;
 * · adresse sans parcelle (BAN « housenumber », sortie `partial`, aucune parcelle au point).
 */
export function pointNonConfirmeDepuisSortie(sortie: unknown, numeroDemande: string | null = null): PointAdresseNonConfirme | null {
  const s = obj(sortie);
  if (s.status !== 'partial' && s.status !== 'ok') return null;
  const d = obj(s.data), a = obj(d.adresse);
  const lat = nbr(a.lat), lon = nbr(a.lon);
  if (lat === null || lon === null) return null;
  const sansParcelle = s.status === 'partial' && (d.parcelle === null || d.parcelle === undefined);
  const nature = a.precision === 'street' ? 'voie' : a.precision === 'housenumber' && sansParcelle ? 'adresse_sans_parcelle' : null;
  if (!nature) return null; // « municipality » : la commune seule ne vaut pas un point ; numéro + parcelle : parcelleSureDepuisSortie.
  return { nature, lat, lon, libelle: txt(a.libelle), numeroDemande, codeInsee: txt(a.code_insee), commune: txt(a.commune), codePostal: txt(a.code_postal) };
}

interface Etat { tour: ParcelleReference | null; tourNonConfirme: boolean; conversation: ParcelleReference | null; pointNonConfirme: PointAdresseNonConfirme | null }
const ETATS = new WeakMap<object, Etat>();
const etat = (ctx: object): Etat => {
  let e = ETATS.get(ctx);
  if (!e) { e = { tour: null, tourNonConfirme: false, conversation: null, pointNonConfirme: null }; ETATS.set(ctx, e); }
  return e;
};

/** À appeler après CHAQUE outil du tour : seule la sortie de l'outil d'adresse change l'état. */
export function noterResultatOutil(ctx: object, nom: string, sortie: unknown, entree: unknown = null): void {
  if (nom !== OUTIL_ADRESSE || !ctx || typeof ctx !== 'object') return;
  const e = etat(ctx);
  const p = parcelleSureDepuisSortie(sortie);
  if (p) { e.tour = { ...p, origine: 'adresse_resolue_ce_tour' }; e.tourNonConfirme = false; e.pointNonConfirme = null; }
  else {
    e.tour = null; e.tourNonConfirme = true;
    const i = obj(entree);
    const demandee = txt(i.adresse) ?? txt(i.address) ?? txt(i.query);
    e.pointNonConfirme = pointNonConfirmeDepuisSortie(sortie, demandee ? numeroVoie(demandee) : null);
  }
}

/** DVF-ANCRAGE-1 : point d'adresse NON confirmé de ce tour (voie localisée, ou adresse sans parcelle), ou null. */
export function pointNonConfirmeDuTour(ctx: object): PointAdresseNonConfirme | null {
  if (!ctx || typeof ctx !== 'object') return null;
  return ETATS.get(ctx)?.pointNonConfirme ?? null;
}

const identifiantsEntree = (entree: unknown): string[] => {
  const i = obj(entree);
  return [i.cadastral_ref, i.parcel_id, i.idu].map(idu).filter((x): x is string => !!x);
};

/**
 * Parcelle du tour précédent, depuis les appels d'outils de la conversation (plus RÉCENTS d'abord : tool_name,
 * tool_input, tool_output, created_at). On prend le dernier tour qui a désigné un lieu (outil d'adresse ou identifiant) :
 * parcelle reprise seulement si ce tour l'a résolue sûrement et n'a demandé aucun autre identifiant. Pure.
 */
export function parcelleDeConversation(lignes: readonly unknown[]): ParcelleReference | null {
  const rangs = (Array.isArray(lignes) ? lignes : []).map(obj);
  const lieu = (r: Obj) => r.tool_name === OUTIL_ADRESSE || identifiantsEntree(r.tool_input).length > 0;
  const premier = rangs.find(lieu);
  if (!premier) return null;
  const tour = rangs.filter((r) => r.created_at === premier.created_at && lieu(r));
  const adresses = tour.filter((r) => r.tool_name === OUTIL_ADRESSE);
  if (!adresses.length) return null;
  // La plus récente du tour d'abord ; une adresse non confirmée annule tout.
  const sures = adresses.map((r) => parcelleSureDepuisSortie(r.tool_output));
  if (sures.some((p) => p === null)) return null;
  const ids = new Set(sures.map((p) => p!.idu));
  if (ids.size !== 1) return null;
  const p = sures[0]!;
  if (tour.some((r) => identifiantsEntree(r.tool_input).some((x) => x !== p.idu))) return null;
  return { ...p, origine: 'adresse_resolue_tour_precedent' };
}

export function retenirParcelleConversation(ctx: object, lignes: readonly unknown[] | null | undefined): void {
  if (!ctx || typeof ctx !== 'object') return;
  etat(ctx).conversation = parcelleDeConversation(lignes ?? []);
}

/** Parcelle de référence courante : celle du tour, sinon (si aucune adresse non confirmée dans le tour) la précédente. */
export function parcelleReference(ctx: object): ParcelleReference | null {
  if (!ctx || typeof ctx !== 'object') return null;
  const e = ETATS.get(ctx);
  if (!e) return null;
  if (e.tour) return e.tour;
  if (e.tourNonConfirme) return null;
  const p = obj((ctx as Obj).parcel);
  // Une parcelle ouverte à l'écran prime sur une adresse d'un tour précédent.
  if (idu(p.cadastral_ref) || idu(p.id) || (nbr(p.lat) !== null && nbr(p.lng) !== null)) return null;
  return e.conversation;
}

/**
 * BILAN-INDICES-5 — état BRUT du lieu demandé dans la conversation (lecture seule) : parcelle résolue ce tour, adresse
 * non confirmée ce tour, parcelle résolue au tour précédent. Contrairement à parcelleReference, une parcelle ouverte à
 * l'écran ne masque rien : sert à savoir si l'utilisateur a demandé un lieu (garde du code commune du deal).
 */
export function etatLieuConversation(ctx: object): { ceTour: ParcelleReference | null; adresseNonConfirmeeCeTour: boolean; tourPrecedent: ParcelleReference | null } {
  const e = ctx && typeof ctx === 'object' ? ETATS.get(ctx) : undefined;
  return { ceTour: e?.tour ?? null, adresseNonConfirmeeCeTour: e?.tourNonConfirme ?? false, tourPrecedent: e?.conversation ?? null };
}

/** Point d'adresse (BAN) de la parcelle de référence, si `id` est bien cette parcelle : il est DANS la parcelle. */
export function pointAdresseDeLaParcelle(ctx: object, id: string | null): { lat: number; lon: number } | null {
  const r = parcelleReference(ctx);
  return r && id && r.idu === id ? { lat: r.lat, lon: r.lon } : null;
}

// ── Compatibilité entre l'entrée du modèle et la parcelle de référence ──
const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nomCommune = (t: string) => sansAccents(t).replace(/\b(\d+)(?:e|er|eme)?\s*arrondissement\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Paris, Lyon, Marseille : un code d'arrondissement et le code de la commune désignent la même ville. */
export function inseeVille(code: string): string {
  const c = code.toUpperCase();
  if (/^751\d\d$/.test(c)) return '75056';
  if (/^6938\d$/.test(c)) return '69123';
  if (/^132\d\d$/.test(c)) return '13055';
  return c;
}
const numeroVoie = (t: string): string | null => /^\s*(\d{1,5})\s*(?:bis|ter|[a-d])?\b/i.exec(t)?.[1] ?? null;

/** Raison de l'incompatibilité (le modèle désigne un autre lieu), ou null si compatible. */
export function autreLieu(entree: Obj, r: ParcelleReference): string | null {
  const ids = identifiantsEntree(entree);
  if (ids.some((x) => x !== r.idu)) return 'autre identifiant cadastral';
  for (const k of ['code_insee', 'commune_insee']) {
    const c = txt(entree[k]);
    if (c && ![r.codeInsee, r.inseeAdresse, r.idu.slice(0, 5)].filter((x): x is string => !!x).some((x) => inseeVille(x) === inseeVille(c))) return 'autre code commune';
  }
  for (const k of ['commune', 'city']) {
    const n = txt(entree[k]);
    if (n && r.commune) {
      const a = nomCommune(n), b = nomCommune(r.commune);
      if (a && b && !(a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))) return 'autre commune';
    }
  }
  for (const k of ['zip_code', 'code_postal']) {
    const z = txt(entree[k]);
    // Paris : « 75016 » et « 75116 » désignent le même arrondissement (la BAN rend 75116 pour le nord du 16e).
    const memeArrondissement = !!z && !!r.codePostal && /^75[01]\d\d$/.test(z) && /^75[01]\d\d$/.test(r.codePostal) && z.slice(3) === r.codePostal.slice(3);
    if (z && r.codePostal && z !== r.codePostal && !memeArrondissement) return 'autre code postal';
  }
  for (const k of ['address', 'adresse']) {
    const a = txt(entree[k]);
    const n = a ? numeroVoie(a) : null;
    if (n && r.adresse && numeroVoie(r.adresse) !== n) return 'autre adresse';
  }
  return null;
}

const SOURCE_TRACE: Readonly<Record<OrigineParcelle, string>> = {
  adresse_resolue_ce_tour: "parcelle résolue depuis l'adresse dans ce tour (Base Adresse Nationale + cadastre)",
  adresse_resolue_tour_precedent: "parcelle résolue depuis l'adresse au tour précédent (Base Adresse Nationale + cadastre)",
};

/**
 * Entrée complétée par la parcelle de référence (identifiant ; point d'adresse si aucune coordonnée), dans les seules
 * propriétés du schéma de l'outil. Ne remplace jamais une valeur donnée ; rien si l'entrée désigne un autre lieu.
 */
export function completerAvecParcelleReference(
  nom: string, entree: Record<string, unknown>, ctx: object, proprietes: readonly string[] | null,
): { entree: Record<string, unknown>; trace: TraceParcelle | null } {
  if (!OUTILS_PARCELLE_REFERENCE.has(nom)) return { entree, trace: null };
  const r = parcelleReference(ctx);
  const e = obj(entree);
  if (!r || autreLieu(e, r)) return { entree, trace: null };
  const props = new Set(proprietes ?? []);
  const ajout: Record<string, unknown> = {};
  if (identifiantsEntree(e).length === 0) {
    if (props.has('cadastral_ref')) ajout.cadastral_ref = r.idu;
    else if (props.has('parcel_id')) ajout.parcel_id = r.idu;
  }
  if (nbr(e.lat) === null && nbr(e.lng) === null && props.has('lat') && props.has('lng')) { ajout.lat = r.lat; ajout.lng = r.lon; }
  const ajoute = Object.keys(ajout);
  // Identifiant déjà donné et identique : rien à ajouter, mais la sortie dit d'où vient la parcelle.
  return {
    entree: ajoute.length ? { ...e, ...ajout } : entree,
    trace: { idu: r.idu, origine: r.origine, adresse: r.adresse, ajoute, source: SOURCE_TRACE[r.origine] },
  };
}

/** Sortie d'outil annotée de la parcelle de référence (data.parcelle_reference). Ne change rien d'autre. */
export function tracerParcelleReference<T>(sortie: T, trace: TraceParcelle | null): T {
  if (!trace) return sortie;
  const s = obj(sortie);
  if (!Object.keys(s).length) return sortie;
  return { ...s, data: { ...obj(s.data), parcelle_reference: trace } } as T;
}

/** Point d'appel unique : complète l'entrée, exécute, mémorise une adresse résolue, trace la source. */
export async function executerAvecParcelleReference<T>(
  nom: string, entree: Record<string, unknown>, ctx: object, proprietes: readonly string[] | null,
  executer: (entree: Record<string, unknown>) => Promise<T>,
): Promise<T> {
  const { entree: complete, trace } = completerAvecParcelleReference(nom, entree, ctx, proprietes);
  const sortie = await executer(complete);
  noterResultatOutil(ctx, nom, sortie, complete);
  return tracerParcelleReference(sortie, trace);
}

/** Lecture (seule) des derniers appels d'outils de la conversation. Jamais bloquante : [] en cas d'échec. */
export async function lireAppelsLieu(
  // deno-lint-ignore no-explicit-any
  client: any, conversationId: string | null | undefined,
): Promise<unknown[]> {
  if (!client || !conversationId) return [];
  try {
    const { data, error } = await client.from('copilot_tool_calls')
      .select('tool_name, tool_input, tool_output, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(30);
    return error || !Array.isArray(data) ? [] : data;
  } catch { return []; }
}

/**
 * Règle jointe au rappel des données déjà obtenues (constat 6 : « Je dispose déjà des données de risques pour la parcelle
 * d'Ascain » en tête d'une réponse sur Montreuil).
 */
export const REGLE_AUTRE_LIEU =
  "Ces données portent chacune sur le lieu indiqué dans son appel. Si la question en cours porte sur une autre adresse, " +
  "une autre parcelle ou une autre commune, ne mentionne pas ces données ni ce lieu : n'écris pas « je dispose déjà des " +
  "données de … » pour un autre lieu, et ne les réutilise pas pour le lieu demandé.";
