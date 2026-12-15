// supabase/functions/copilot-chat/agent/urbanisme.ts
// =============================================================
// URBA-1 — outil `synthese_urbanisme` : la synthèse d'urbanisme complète d'une parcelle, depuis le chat.
// Derrière l'interrupteur COPILOT_SYNTHESE_URBANISME=actif (ÉTEINT par défaut) : éteint, l'outil n'est ni dans TOOLS,
// ni proposé, ni exécuté — golden, registre et prompt système inchangés (même patron que COPILOT_MISSION_CARTE).
//
// L'outil n'appelle AUCUNE source lui-même : index.ts lui injecte les exécuteurs EXISTANTS (zonage et prescriptions
// GPU, règlement écrit lu au GPU, servitudes, Géorisques, PPR, Mérimée, contour cadastral) et le CALCUL, fait par la
// fonction Edge plu-reglement-v1 (action « synthese », modules purs _shared/urbanisme/*) : extraction des règles avec
// article/page/document, fiche SUP et risques datés, enveloppe indicative et règles limitantes, points non résolus,
// statut global jamais « conforme ». Contrainte de taille (02/12) : la source de copilot-chat approche la limite de
// 5 Mo du déploiement — ce module n'importe QUE des types (effacés), les modules de calcul restent hors de son graphe.
// =============================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { EntreeSynthese, SyntheseUrbanisme } from '../../_shared/urbanisme/synthese.ts';
import type { SortieOutil } from '../../_shared/urbanisme/risques.ts';
import type { Geometrie } from '../../_shared/urbanisme/enveloppe.ts';
// MULTI-PARCELLES-1 : seul import de calcul (petit module pur, déjà dans le graphe de copilot-chat par la mission à la carte).
import { calculerUniteFonciere, decisionUnite, lireListeIdu, multiParcellesActif, zoneDeSortie, type CasUnite } from '../../_shared/mission-carte/unite-fonciere.ts';
import { centreParcelle } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
// MULTI-PARCELLES-2 : zone de chaque parcelle AVANT le devis, prescriptions et servitudes par parcelle (module pur).
import { KIND_ZONES_PARCELLES, LECTURE_ZONES_PARCELLES, releveContraintes, type ReleveContraintes } from '../../_shared/mission-carte/unite-lectures.ts';

export const INTERRUPTEUR_URBANISME = 'COPILOT_SYNTHESE_URBANISME';
export const OUTIL_URBANISME = 'synthese_urbanisme';

/**
 * PARCOURS-INTEGRATION-2 — interrupteur COPILOT_URBA_CHIFFRES (ÉTEINT par défaut). Éteint : le champ `chiffres` de la
 * synthèse (URBA-CHIFFRES-1) est RETIRÉ de la sortie de l'outil — le modèle, M03 et la mission voient exactement ce
 * qu'ils voyaient avant. Allumé : `chiffres` est transmis, avec une consigne courte (citer, questionner).
 */
export const INTERRUPTEUR_URBA_CHIFFRES = 'COPILOT_URBA_CHIFFRES';
export function urbaChiffresActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_URBA_CHIFFRES) === 'actif';
}
export const CONSIGNE_CHIFFRES =
  " Chiffres d'urbanisme (`chiffres`) : cite chaque valeur avec son article et sa page ; pour chaque entrée de " +
  "`chiffres.non_chiffres`, ne suppose aucune valeur et questionne l'utilisateur (ex. hauteur indiquée au document graphique).";

/** SEULE la valeur exacte « actif » allume l'outil. */
export function urbanismeActif(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_URBANISME) === 'actif';
}

export const OUTIL_URBANISME_DEF = {
  name: OUTIL_URBANISME,
  description:
    "SYNTHÈSE D'URBANISME COMPLÈTE d'une parcelle, assemblée PAR LE CODE à partir des sources publiques : document " +
    "applicable (PLU, PLUi, POS, carte communale, RNU) et sa date ; règles du règlement écrit (hauteur, niveaux, emprise, " +
    "reculs sur voie et limites, pleine terre, stationnement) chacune avec SA VALEUR, SON ARTICLE, SA PAGE, son document et " +
    "son lien, y compris sous-secteurs (« En secteur UCa »), règles par bande, règles alternatives, renvois au document " +
    "graphique et aux OAP ; prescriptions reportées au plan (emplacements réservés, hauteurs, reculs graphiques) ; " +
    "servitudes d'utilité publique et risques (PPRI, PPRN, PPRT, argiles, sismicité, radon, abords de monuments " +
    "historiques / ABF, sols pollués) avec source et date ; enveloppe constructible INDICATIVE calculée par le code et la " +
    "règle qui la limite ; liste des points NON RÉSOLUS ; statut global. " +
    "À utiliser quand l'utilisateur veut l'urbanisme complet d'un terrain, une synthèse ou une note d'urbanisme, ou ce " +
    "qu'il peut construire au plus. " +
    "⚠️ RÈGLES ABSOLUES : (1) ne dis JAMAIS qu'un projet ou un terrain est « conforme » — le statut global vaut au mieux " +
    "« indicatif » ; (2) si statut_global vaut « a_verifier_professionnel » ou « insuffisant », dis « à vérifier par un " +
    "professionnel » et cite les points non résolus ; (3) RNU, carte communale, règlement non lu ou scanné : aucune règle " +
    "chiffrée, ne conclus rien sur la constructibilité ; (4) cite pour chaque règle l'article et la page ; (5) ne recopie " +
    "aucune valeur qui n'est pas dans le résultat ; (6) l'enveloppe est un plafond théorique sous hypothèses, pas un projet. " +
    "La réponse s'exporte en PDF et en Word depuis le chat (boutons d'export du message).",
  input_schema: {
    type: 'object' as const,
    properties: {
      parcel_id: { type: 'string' },
      cadastral_ref: { type: 'string', description: 'Identifiant cadastral IDU (14 caractères).' },
      lat: { type: 'number', description: 'Latitude du point (prioritaire).' },
      lng: { type: 'number', description: 'Longitude du point.' },
      zone_code: { type: 'string', description: 'Sous-secteur indiqué par l’utilisateur s’il diffère de la zone du point (ex. « UCa »).' },
    },
  },
  available_in_modes: ['advanced', 'report'] as Array<'quick' | 'advanced' | 'report'>,
};

/** Liste ajoutée à TOOLS : vide si l'interrupteur est éteint. */
export function outilsUrbanisme(lire: (k: string) => string | undefined): typeof OUTIL_URBANISME_DEF[] {
  return urbanismeActif(lire) ? [OUTIL_URBANISME_DEF] : [];
}

const RE_URBANISME = /\b(urbanisme|PLUi?|r[èe]glement (?:du |de la )?(?:PLU|zone)|constructibilit[ée]|constructible|zonage|servitudes?|PPRI|PPRN|PPRT|ABF|monuments? historiques?|enveloppe constructible|gabarit|emprise au sol|hauteur max|recul|prospect|carte communale|RNU|note d.urbanisme|synth[èe]se d.urbanisme|ce que je peux construire|combien (?:je peux|on peut) construire)\b/i;
/** Le tour parle d'urbanisme. Toujours faux si l'interrupteur est éteint. */
export function urbanismePertinent(textes: readonly string[], lire: (k: string) => string | undefined): boolean {
  if (!urbanismeActif(lire)) return false;
  return textes.some((t) => typeof t === 'string' && RE_URBANISME.test(t));
}

export interface SourcesUrbanisme {
  /** Point précis (coordonnées) et IDU ; null si la parcelle n'est pas localisée. */
  point(): Promise<{ lat: number; lon: number; idu: string | null } | { echec: string }>;
  zonage(): Promise<SortieOutil>;
  prescriptions(): Promise<SortieOutil>;
  reglement(lat: number, lon: number, zone: string | null): Promise<Record<string, unknown> | null>;
  servitudes(): Promise<SortieOutil>;
  risques(): Promise<SortieOutil>;
  ppr(): Promise<SortieOutil>;
  monuments(): Promise<SortieOutil>;
  parcelle(idu: string | null): Promise<{ surface_m2: number | null; geometrie: Geometrie | null } | null>;
  /** MULTI-PARCELLES-1 : zonage du GPU au centre d'une AUTRE parcelle de l'unité (optionnelle ; absente : zone « non lue »). */
  zonageAuPoint?(lat: number, lon: number, idu: string): Promise<SortieOutil>;
  /** MULTI-PARCELLES-2 : prescriptions (GPU) et servitudes (SUP) au centre d'une AUTRE parcelle de l'unité (optionnelles ; absentes : rien n'est lu en plus). */
  prescriptionsAuPoint?(lat: number, lon: number, idu: string): Promise<SortieOutil>;
  servitudesAuPoint?(lat: number, lon: number, idu: string): Promise<SortieOutil>;
  /** Calcul de la synthèse (plu-reglement-v1, action « synthese ») : synthèse et bloc du chat déjà construits. */
  synthetiser(entree: EntreeSynthese): Promise<{ synthese: SyntheseUrbanisme; bloc: unknown } | { erreur: string }>;
}

export interface ResultatOutilUrbanisme { status: 'ok' | 'not_found' | 'error'; source: string; data?: Record<string, unknown>; message?: string }

const CONSIGNES =
  "Présente la synthèse sans rien ajouter : statut global d'abord (jamais « conforme »), puis les règles avec article et " +
  "page, les servitudes et risques avec source et date, l'enveloppe indicative avec la règle qui la limite et ses " +
  "hypothèses, enfin les points non résolus « à vérifier par un professionnel ». Une valeur absente du résultat n'existe " +
  "pas pour toi. Rappelle que la réponse s'exporte en PDF ou en Word.";

/** Exécute l'outil. `maintenant` injecté (tests). Une source en échec n'empêche jamais la synthèse : elle devient « non vérifiée ». */
export async function executerSyntheseUrbanisme(input: Record<string, unknown>, sources: SourcesUrbanisme, maintenant: Date, o: { readonly chiffres?: boolean; readonly multiParcelles?: boolean } = {}): Promise<ResultatOutilUrbanisme> {
  // MULTI-PARCELLES-2 (interrupteur COPILOT_MISSION_MULTI_PARCELLES ; éteint : `lecture` est ignoré, rien ne change) :
  // lecture LÉGÈRE demandée par le récapitulatif d'avant devis — la zone au centre de chaque parcelle, rien d'autre
  // (aucun règlement lu, aucun calcul, aucune synthèse).
  const multi = o.multiParcelles ?? multiParcellesActif();
  if (multi && input.lecture === LECTURE_ZONES_PARCELLES) return await zonesDesParcelles(input.parcelles_unite, sources, maintenant);
  const point = await sources.point();
  if ('echec' in point) return { status: 'not_found', source: 'synthese_urbanisme', message: `${point.echec} Aucune synthèse d'urbanisme sans parcelle localisée : n'avance aucune règle.` };
  const zoneUtilisateur = typeof input.zone_code === 'string' && input.zone_code.trim() ? input.zone_code.trim() : null;
  const enErreur = (e: unknown): SortieOutil => ({ status: 'error', message: e instanceof Error ? e.message : String(e) });
  const [zonage, prescriptions, reglement, servitudes, risques, ppr, monuments, parcelle] = await Promise.all([
    sources.zonage().catch(enErreur), sources.prescriptions().catch(enErreur),
    sources.reglement(point.lat, point.lon, zoneUtilisateur).catch((e) => ({ statut: 'erreur', message: enErreur(e).message })),
    sources.servitudes().catch(enErreur), sources.risques().catch(enErreur), sources.ppr().catch(enErreur), sources.monuments().catch(enErreur),
    sources.parcelle(point.idu).catch(() => null),
  ]);
  // MULTI-PARCELLES-1 (interrupteur COPILOT_MISSION_MULTI_PARCELLES, éteint par défaut : `unite` reste null, rien ne change).
  // `parcelles_unite` = liste d'IDU ; les contours sont RELUS au cadastre ici (jamais reçus de l'appelant) et l'enveloppe
  // n'est calculée sur l'ensemble que si les parcelles forment un seul tenant dont l'union a pu être faite.
  const unite = multi ? await uniteDeLEntree(input.parcelles_unite, point.idu, zonage, sources) : null;
  // MULTI-PARCELLES-2 : prescriptions et servitudes lues AUSSI au centre des autres parcelles (relevé ; la synthèse et
  // l'enveloppe gardent celles de la parcelle du point). null : sources non branchées ou pas d'unité.
  const releve = unite && point.idu ? await releveDesParcelles(unite, point.idu, prescriptions, servitudes, sources) : null;
  const entree: EntreeSynthese = {
    dateConsultation: maintenant.toISOString(), point: { lat: point.lat, lon: point.lon, idu: point.idu },
    zonage, prescriptions, reglement: reglement as Record<string, unknown> | null, servitudes, risques, ppr, monuments,
    parcelle: unite?.appliquee ? { surface_m2: unite.surface_m2, geometrie: unite.geometrie as Geometrie } : parcelle, zoneUtilisateur,
  };
  const calcul = await sources.synthetiser(entree).catch((e) => ({ erreur: e instanceof Error ? e.message : String(e) }));
  if ('erreur' in calcul) return { status: 'error', source: 'synthese_urbanisme', message: `Synthèse d'urbanisme non calculée (${calcul.erreur}). N'avance aucune règle ni aucune conclusion ; propose de réessayer.` };
  // PARCOURS-INTEGRATION-2 : `chiffres` seulement avec l'interrupteur COPILOT_URBA_CHIFFRES (sinon sortie d'avant).
  const avecChiffres = (o.chiffres ?? urbaChiffresActif()) && !!calcul.synthese.chiffres;
  const { chiffres: _chiffres, ...sansChiffres } = calcul.synthese;
  const s = avecChiffres ? calcul.synthese : sansChiffres as SyntheseUrbanisme;
  return {
    status: 'ok', source: 'synthese_urbanisme — Géoportail de l’urbanisme, Géorisques, Mérimée (assemblage par le code, URBA-1)',
    data: {
      ...s, summary: s.message_statut, consignes: avecChiffres ? CONSIGNES + CONSIGNE_CHIFFRES : CONSIGNES, bloc_affichage: calcul.bloc,
      ...(unite ? { unite_fonciere: { appliquee: unite.appliquee, cas: unite.cas, parcelles: unite.parcelles, surface_m2: unite.surface_m2, source_surface: unite.source_surface, motif: unite.motif, zones: unite.zones, ...(releve ? { contraintes_parcelles: releve } : {}) } } : {}),
    },
  };
}

/** MULTI-PARCELLES-1 : unité foncière vue par la synthèse (rendue dans `data.unite_fonciere`). */
export interface UniteSynthese {
  appliquee: boolean; cas: CasUnite; parcelles: string[]; surface_m2: number | null; source_surface: string | null; geometrie: unknown; motif: string | null;
  zones: { idu: string; zone: string | null; document: string | null; lu: boolean }[];
  /** MULTI-PARCELLES-2 (interne, jamais rendu) : centre de chaque parcelle dont le contour a été relu. */
  centres?: Record<string, { lat: number; lon: number } | null>;
}

/**
 * MULTI-PARCELLES-1 — unité foncière demandée à la synthèse. null : pas de liste valable (2 à 8 IDU, dont celui du point).
 * Les contours sont RELUS au cadastre (jamais reçus de l'appelant) ; la zone est lue au centre de CHAQUE parcelle
 * (`sources.zonageAuPoint` ; absente ou en échec : « non lue », jamais supposée). `appliquee` dit si l'enveloppe est
 * calculée sur l'ensemble ; sinon `motif` dit pourquoi et la synthèse reste celle de la parcelle du point.
 */
async function uniteDeLEntree(brut: unknown, iduPoint: string | null, zonagePoint: SortieOutil, sources: SourcesUrbanisme): Promise<UniteSynthese | null> {
  const idus = lireListeIdu(brut);
  if (!idus || !iduPoint || !idus.includes(iduPoint)) return null;
  const contours = await Promise.all(idus.map((idu) => sources.parcelle(idu).catch(() => null)));
  const centres = Object.fromEntries(idus.map((idu, i) => [idu, contours[i]?.geometrie ? centreParcelle(contours[i]!.geometrie) : null]));
  const refus = (cas: CasUnite, motif: string, zones: UniteSynthese['zones'] = []): UniteSynthese => ({ appliquee: false, cas, parcelles: idus, surface_m2: null, source_surface: null, geometrie: null, motif, zones, centres });
  if (contours.some((c) => !c?.geometrie)) return refus('non_contigues', 'contour cadastral indisponible pour au moins une parcelle');
  const u = calculerUniteFonciere(idus.map((idu, i) => ({ idu, contenance_m2: contours[i]!.surface_m2, geometrie: contours[i]!.geometrie })));
  const avant = decisionUnite(u, [{ idu: iduPoint, zone: 'x', document: null, lu: true }]);
  if (!avant.appliquer) return refus(avant.cas, avant.motif!);
  const zones = await Promise.all(idus.map(async (idu, i) => {
    if (idu === iduPoint) return zoneDeSortie(idu, zonagePoint);
    const c = centreParcelle(contours[i]!.geometrie);
    if (!c || !sources.zonageAuPoint) return zoneDeSortie(idu, null);
    return zoneDeSortie(idu, await sources.zonageAuPoint(c.lat, c.lon, idu).catch(() => null));
  }));
  const dec = decisionUnite(u, zones);
  if (!dec.appliquer || !u.geometrie) return refus(dec.cas, dec.motif ?? 'contours non raccordables en un contour unique', zones.map((z) => ({ ...z })));
  return {
    appliquee: true, cas: 'ok', parcelles: idus, geometrie: u.geometrie, motif: null, zones: zones.map((z) => ({ ...z })), centres,
    surface_m2: u.surface_totale_m2, source_surface: u.surface_totale_m2 !== null ? `somme des contenances cadastrales de ${idus.length} parcelles` : `aire du contour de l’ensemble (${idus.length} parcelles)`,
  };
}

/**
 * MULTI-PARCELLES-2 — zone du PLU au centre de CHAQUE parcelle d'une liste (lecture légère d'avant devis). Les contours
 * sont relus au cadastre (jamais reçus de l'appelant) ; une zone non lue reste « non lue » (`lu: false`), jamais supposée.
 */
async function zonesDesParcelles(brut: unknown, sources: SourcesUrbanisme, maintenant: Date): Promise<ResultatOutilUrbanisme> {
  const idus = lireListeIdu(brut);
  if (!idus) return { status: 'error', source: 'synthese_urbanisme', message: 'Lecture des zones : une liste de 2 à 8 identifiants cadastraux (14 caractères) est attendue. Aucune zone lue.' };
  let motif: string | null = null;
  const noter = (m: unknown) => { if (!motif && typeof m === 'string' && m.trim()) motif = m.trim().slice(0, 160); };
  const zones = await Promise.all(idus.map(async (idu) => {
    const c = centreParcelle((await sources.parcelle(idu).catch(() => null))?.geometrie ?? null);
    if (!c) { noter('contour cadastral indisponible'); return zoneDeSortie(idu, null); }
    if (!sources.zonageAuPoint) { noter('lecture du zonage par parcelle non branchée'); return zoneDeSortie(idu, null); }
    const s = await sources.zonageAuPoint(c.lat, c.lon, idu).catch((e) => ({ status: 'error', message: e instanceof Error ? e.message : String(e) }) as SortieOutil);
    if (s.status !== 'ok') noter(s.message ?? 'zonage indisponible');
    return zoneDeSortie(idu, s);
  }));
  return {
    status: 'ok', source: 'synthese_urbanisme — zone du PLU au centre de chaque parcelle (Géoportail de l’urbanisme ; contours : API Carto cadastre)',
    data: {
      kind: KIND_ZONES_PARCELLES, date_consultation: maintenant.toISOString(), zones, ...(motif ? { motif_non_lu: motif } : {}),
      summary: `Zone lue pour ${zones.filter((z) => z.lu && z.zone).length} parcelle(s) sur ${idus.length}.`,
      consignes: 'Zone lue au centre de chaque parcelle, sans règlement ni calcul : ne déduis aucune règle ni aucune constructibilité de cette seule lecture. Une zone « non lue » n’est jamais supposée.',
    },
  };
}

/**
 * MULTI-PARCELLES-2 — prescriptions (GPU) et servitudes (SUP) relevées sur CHAQUE parcelle de l'unité. Celles de la
 * parcelle du point sont déjà lues (réutilisées) ; les autres sont lues au centre de leur contour. null si aucune des
 * deux sources par point n'est branchée. Une lecture en échec est dite « non lue », jamais « absente ».
 */
async function releveDesParcelles(unite: UniteSynthese, iduPoint: string, prescriptions: SortieOutil, servitudes: SortieOutil, sources: SourcesUrbanisme): Promise<ReleveContraintes | null> {
  if (!sources.prescriptionsAuPoint && !sources.servitudesAuPoint) return null;
  const lire = async (f: ((lat: number, lon: number, idu: string) => Promise<SortieOutil>) | undefined, idu: string): Promise<SortieOutil | null> => {
    const c = unite.centres?.[idu];
    return c && f ? await f(c.lat, c.lon, idu).catch(() => null) : null;
  };
  const lectures = await Promise.all(unite.parcelles.map(async (idu) => (idu === iduPoint
    ? { idu, prescriptions, servitudes }
    : { idu, prescriptions: await lire(sources.prescriptionsAuPoint?.bind(sources), idu), servitudes: await lire(sources.servitudesAuPoint?.bind(sources), idu) })));
  return releveContraintes(lectures, iduPoint);
}
