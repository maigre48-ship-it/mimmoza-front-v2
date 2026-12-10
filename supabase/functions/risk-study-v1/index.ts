// ============================================================================
// RISK STUDY V1 - VERSION 1.3.0
// ============================================================================
// CHANGEMENTS v1.3.0 (FIABILITE-CORR-1, 07/12/2026) — défauts relevés par le banc de fiabilité (FIA-R07, R09, R13) :
// - Seuil de couverture du score GLOBAL (scores.ts, couvertureScoreGlobal) : note et niveau global seulement si au
//   moins 7 critères sur 9 sont mesurés ET inondation, séisme, argiles mesurés. Sinon `scores.global = null`,
//   `global_calculable = false` et le constat « Score global non calculable — couverture partielle : … ».
//   AVANT : Géorisques en panne → « global 100/100 », « TRÈS FAIBLE » sur 1 critère sur 9 ; Paris 16e sans argiles
//   → « TRÈS FAIBLE (93/100) ».
// - « Aucun risque majeur identifié » jamais émis avec un PPR, un PPRI sur la commune ou des arrêtés CatNat
//   (aucunRisqueMajeurAutorise) ; un niveau global favorable rappelle ces faits.
// ============================================================================
// CHANGEMENTS v1.2.0 (RISQUES-4, 04/12/2026) — Paris 16e, 29 avenue Georges Mandel (IDU 75116000DT0032) :
// - GASPAR (CatNat, PPR) était interrogé avec le code d'ARRONDISSEMENT 75116 → 0 résultat ; les données sont
//   rattachées à la COMMUNE 75056 (20 arrêtés CatNat, « PPRi de Paris - Révision »). Codes interrogés via
//   _shared/georisques/insee.ts (GASPAR : commune d'abord ; radon : arrondissement d'abord ; sismique : mixte).
// - PPRI reconnu par le modèle de procédure GASPAR « PPRN-I » ; recherche au point (pprn) pour savoir s'il couvre
//   le point. Un PPRI de la commune non retourné au point n'aggrave pas le niveau, mais n'est pas « hors zone ».
// - Note de catégorie : catégorie partiellement mesurée = score null + `mesure: 'partielle'` (jamais « Nul 100/100 »),
//   niveau d'une catégorie complète = le plus fort de ses critères (scores.ts).
// ============================================================================
// CHANGEMENTS v1.1.1 — le trou laissé par v1.1.0 :
// - v1.1.0 corrigeait l'AGRÉGATION mais pas ce que les SOURCES déclarent.
//   `fetchIcpe`, `fetchSis`, `fetchCavites`, `fetchMouvementsTerrain`
//   renvoyaient toutes un `empty` unique avec `risk_level: 'nul'` — donc
//   « mesuré, aucun risque » — que l'API ait répondu zéro OU qu'elle n'ait pas
//   répondu du tout. Comme `aggregateRisk` ne lit que `risk_level` et jamais
//   `coverage`, une source muette était comptée comme un critère mesuré à
//   risque nul, soit 100/100 de sécurité. Symptôme observé sur la parcelle
//   64065000AI0002 : « technologiques 100/100 », « pollution 100/100 » et
//   « géotechniques 100/100 » — cette dernière alors même que l'aléa argiles
//   était explicitement inconnu.
//   → Chaque fetch distingue maintenant `indisponible` (risk_level 'inconnu',
//     coverage 'error') de `aucun` (risk_level 'nul', coverage 'ok').
// - Même correctif sur la branche SANS COORDONNÉES du handler : les quatre
//   couches bbox n'étaient pas interrogées mais se déclaraient 'nul'. Trois
//   critères sur neuf étaient offerts au score sans qu'une requête soit partie.
//   C'est le scénario le plus fréquent (geo.api injoignable depuis Supabase).
// - Troncature de pagination signalée : `count` est plafonné par `page_size`.
//   « 100 installations ICPE » était en réalité « au moins 100 » — le plafond
//   présenté comme un décompte. Drapeau `truncated` + libellés « 100+ ».
// - Libellés de détail : « 0 cavités » / « 0 événements recensés » ne sont plus
//   écrits pour une source muette, mais « Non mesuré (source indisponible) ».
//
// CHANGEMENTS v1.1.0 — règle « pas de donnée ⇒ pas de note » :
// - FIX CRITIQUE de scoring : une catégorie dont AUCUN critère n'était mesuré
//   (toutes les sources en 'inconnu' — API Géorisques muette, timeout, 404)
//   retombait sur `: 0` risque, soit 100/100 de SÉCURITÉ. La fonction certifiait
//   donc qu'un terrain était sûr précisément quand elle n'en savait rien.
//   → Les sous-scores valent désormais `null` (jamais 0) quand rien n'est mesuré.
// - Pondération renormalisée : les quatre poids (0,35 / 0,25 / 0,20 / 0,20) ne
//   s'appliquent plus qu'aux catégories réellement mesurées, et leur somme est
//   ramenée à 1. Une catégorie absente n'est plus comptée comme « sans risque ».
//   Même correctif que celui posé sur market-study-promoteur-v1 (piliers retenus).
// - `coverage` — jusqu'ici calculé par chaque fetch* puis lu nulle part — est
//   remonté par catégorie ET au niveau global, et distingue « non mesuré » de
//   « mesuré, risque nul ».
// - Indicateur de confiance : `criteres_mesures` / `criteres_total` exposés au
//   front et au Copilot, pour qu'une note assise sur 2 critères sur 9 se lise
//   comme telle.
// - `zone_inondable` / `zone_risque` passent à `boolean | null` : en l'absence de
//   réponse GASPAR, le contrat ne dit plus `false` (« hors zone ») mais `null`
//   (« non mesuré »). C'était la source du « Inondation : hors zone » affirmé
//   sans donnée dans le bloc Copilot.
//
// CHANGEMENTS v1.0.3 :
// - FIX CRITIQUE réseau : geo.api.gouv.fr est devenu injoignable/throttlé depuis
//   l'infra Supabase (les 3 branches de resolveCommune échouaient en cascade,
//   cf. logs "[Commune] ... non trouvé, fallback reverse geocoding").
//   → resolveCommune ne DÉPEND PLUS de geo.api : si un INSEE est fourni dans le
//     payload, on construit une commune minimale (code_insee brut + département
//     = 2 premiers chiffres) SANS appel réseau. geo.api n'est plus qu'un
//     enrichissement cosmétique (nom de commune), non bloquant.
//   → Géorisques (CATNAT, radon, SIS, ICPE, cavités, MVT, argiles) s'interroge
//     avec le code INSEE / lat-lon bruts : aucun n'a besoin de geo.api.
//   → Séisme et feux de forêt ne dépendent que du département (2 premiers
//     chiffres de l'INSEE), donc fonctionnent sans geo.api.
// - Timeouts geo.api réduits à 3500ms (échec plus rapide → fallback immédiat).
//
// CHANGEMENTS v1.0.2 :
// - INSEE du payload utilisé en PRIORITÉ avant le reverse geocoding.
// - Scores inversés : 100 = zone sûre, 0 = risque maximal.
//
// CHANGEMENTS v1.0.1 :
// - Fallback commune via INSEE si reverse geocoding échoue.
//
// CHANGEMENTS v1.0.0 :
// - Analyse des risques pour une parcelle/adresse/commune
// - Sources: Géorisques API (BRGM), IGN, data.gouv.fr
// ============================================================================

import { argilesDepuisLecture, evaluerInondation, listeV1, ppriAuPoint, pprDepuisGaspar, urlsRiskStudy } from './georisques.ts';
// GEORISQUES-VARIABILITE-1 : code INSEE transmis conservé (reverse = nom seulement) ; PPR retournés au point.
import { communeRetenue, insightsPprAuPoint, pprAuPoint } from './georisques.ts';
// RISQUES-4 : code d'arrondissement (75116…) → code de commune (75056…) selon le jeu Géorisques ; note de catégorie.
import { codesInseeGeorisques, premierCodeNonVide } from '../_shared/georisques/insee.ts';
import { urlPprPoint } from '../ppr-detail-v1/logique.ts';
import { aggregateRisk, aucunRisqueMajeurAutorise, couvertureScoreGlobal, faitsReglementairesPresents, getRiskScore, maxRiskLevel, scoreToLevel, syntheseCategorie, toSecurity, type CategorieRisque } from './scores.ts';
// RISQUES-3 : toute réponse Géorisques est lue par lireGeorisques (statut, corps vide, 204, non JSON, réseau) — plus de res.json() nu.
import { lireGeorisques } from '../_shared/georisques/lecture.ts';
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
// SÉCURITÉ-NETTOYAGE-1 : verify_jwt = false en production → l'appelant est vérifié ici
// (identifierAppelant ['service', 'utilisateur'] : copilot-chat, etude-parcelle-v1, smartscore-enriched-v3… avec la
// clé de service ; le site avec le JWT de session). Clé anon seule ou aucun jeton → 401 JSON.
import { exigerAppelant } from "../_shared/auth/exigerAppelant.ts";

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

const VERSION = "1.3.0";
const GEORISQUES_API = "https://www.georisques.gouv.fr/api/v1";
const GEO_API_BASE = "https://geo.api.gouv.fr";
const BAN_API_URL = "https://api-adresse.data.gouv.fr";

// Timeout court pour geo.api : s'il est injoignable depuis Supabase, on échoue
// vite pour basculer sur le fallback INSEE plutôt que de bloquer 5s par appel.
const GEO_API_TIMEOUT_MS = 3500;

type RiskLevel = 'tres_fort' | 'fort' | 'moyen' | 'faible' | 'nul' | 'inconnu';
type Coverage = 'ok' | 'partial' | 'no_data' | 'error';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ============================================================================
// RISK LEVEL HELPERS
// ============================================================================

// RISQUES-4 : getRiskScore, scoreToLevel, aggregateRisk, toSecurity, maxRiskLevel → scores.ts (importés).
void aggregateRisk; void getRiskScore;

// ============================================================================
// GEOCODING
// ============================================================================

interface GeocodedLocation {
  lat: number;
  lon: number;
  source: 'address' | 'insee' | 'parcel' | 'coordinates';
  label?: string;
}

async function geocodeAddress(address: string): Promise<GeocodedLocation | null> {
  try {
    const url = `${BAN_API_URL}/search/?q=${encodeURIComponent(address)}&limit=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.features?.length) return null;
    const feature = data.features[0];
    const [lon, lat] = feature.geometry.coordinates;
    return { lat, lon, source: 'address', label: feature.properties?.label || address };
  } catch { return null; }
}

async function geocodeInseeCode(codeInsee: string): Promise<GeocodedLocation | null> {
  try {
    const url = `${GEO_API_BASE}/communes/${codeInsee}?fields=centre,nom&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(GEO_API_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.centre?.coordinates) return null;
    const [lon, lat] = data.centre.coordinates;
    return { lat, lon, source: 'insee', label: data.nom || codeInsee };
  } catch { return null; }
}

async function resolveCoordinates(payload: {
  lat?: number; lon?: number; address?: string;
  commune_insee?: string; code_insee?: string;
  parcel_id?: string;
}): Promise<GeocodedLocation | null> {
  if (typeof payload.lat === 'number' && typeof payload.lon === 'number' && !isNaN(payload.lat) && !isNaN(payload.lon)) {
    return { lat: payload.lat, lon: payload.lon, source: 'coordinates' };
  }
  if (payload.address && payload.address.trim().length > 3) {
    const result = await geocodeAddress(payload.address);
    if (result) return result;
  }
  if (payload.parcel_id && payload.parcel_id.length >= 10) {
    const codeInsee = payload.parcel_id.substring(0, 5);
    const result = await geocodeInseeCode(codeInsee);
    if (result) return { ...result, source: 'parcel', label: `Parcelle ${payload.parcel_id}` };
  }
  const inseeCode = payload.commune_insee || payload.code_insee;
  if (inseeCode && inseeCode.length === 5) {
    return await geocodeInseeCode(inseeCode);
  }
  return null;
}

// ============================================================================
// COMMUNE RESOLUTION
// ============================================================================

interface CommuneInfo {
  code_insee: string;
  nom: string;
  departement: string;
  region: string;
  population: number | null;
}

async function resolveCommuneByInsee(codeInsee: string): Promise<CommuneInfo | null> {
  try {
    const url = `${GEO_API_BASE}/communes/${codeInsee}?fields=code,nom,departement,region,population`;
    const res = await fetch(url, { signal: AbortSignal.timeout(GEO_API_TIMEOUT_MS) });
    if (!res.ok) return null;
    const d = await res.json();
    if (!d?.code) return null;
    return {
      code_insee: d.code,
      nom: d.nom,
      departement: d.departement?.code || codeInsee.substring(0, 2),
      region: d.region?.nom || "",
      population: d.population || null,
    };
  } catch { return null; }
}

async function resolveCommuneByLatLon(lat: number, lon: number): Promise<CommuneInfo | null> {
  try {
    const url = `${GEO_API_BASE}/communes?lat=${lat}&lon=${lon}&fields=code,nom,departement,region,population&limit=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(GEO_API_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.length) return null;
    const c = data[0];
    return {
      code_insee: c.code,
      nom: c.nom,
      departement: c.departement?.code || c.code?.substring(0, 2),
      region: c.region?.nom || "",
      population: c.population || null,
    };
  } catch { return null; }
}

// GEORISQUES-VARIABILITE-1 : buildMinimalCommuneFromInsee → communeRetenue (georisques.ts, module pur et testé),
// même commune minimale (code transmis, département = 2 premiers caractères, nom = code : jamais inventé).

// v1.0.3 : geo.api.gouv.fr est devenu injoignable depuis l'infra Supabase.
// resolveCommune NE DÉPEND PLUS de geo.api : si un INSEE valide est fourni,
// on garantit toujours un résultat (fallback hors-ligne). geo.api n'est qu'un
// enrichissement opportuniste du nom de commune.
async function resolveCommune(
  lat: number,
  lon: number,
  inseeFromPayload?: string,
): Promise<CommuneInfo | null> {
  const inseeValide = !!(inseeFromPayload && inseeFromPayload.length === 5);

  // 1. INSEE fourni → tentative geo.api (pour récupérer le nom propre)
  if (inseeValide) {
    const commune = await resolveCommuneByInsee(inseeFromPayload!);
    if (commune) return commune;
    console.warn(`[Commune] geo.api INSEE ${inseeFromPayload} injoignable, tentative reverse`);
  }

  // 2. Reverse geocoding depuis les coordonnées (peut aussi échouer si geo.api down)
  const communeByLatLon = await resolveCommuneByLatLon(lat, lon);

  // GEORISQUES-VARIABILITE-1 : AVANT, la commune du reverse était renvoyée telle quelle — le reverse rend la COMMUNE
  // (Paris 75056) et remplaçait l'arrondissement transmis (75116) : radon et zonage sismique, indexés à
  // l'arrondissement, revenaient vides (10/12, Paris 16e : 5 critères sur 9 au lieu de 7). Le code transmis fait foi ;
  // le reverse n'apporte que le nom et la région, et seulement dans la même commune.
  if (inseeValide && communeByLatLon && communeByLatLon.code_insee !== inseeFromPayload) {
    console.warn(`[Commune] reverse geo.api → ${communeByLatLon.code_insee} ; code transmis ${inseeFromPayload} conservé`);
  }

  // 3. FALLBACK HORS-LIGNE : si on a un INSEE valide, on construit la commune
  //    directement, sans réseau (communeRetenue). C'est ce qui débloque les analyses quand
  //    geo.api refuse l'IP Supabase. Le dept (séisme/feux) et le code INSEE
  //    (Géorisques) suffisent ; seul le nom reste cosmétique.
  if (inseeValide && !communeByLatLon) {
    console.warn(`[Commune] geo.api totalement injoignable, fallback hors-ligne INSEE ${inseeFromPayload}`);
  }

  // 4. Aucun INSEE fourni et geo.api KO → null : on ne peut vraiment rien faire.
  return communeRetenue(inseeFromPayload, null, communeByLatLon);
}

// ============================================================================
// GEORISQUES API CALLS
// ============================================================================

// --- GASPAR: Catastrophes naturelles ---
interface CatnatEvent {
  code_national_catnat: string;
  date_debut: string;
  date_fin: string;
  date_publication_jo: string;
  libelle_risque: string;
}

interface GasparData {
  catnat_count: number;
  catnat_events: CatnatEvent[];
  ppr_count: number;
  ppr_list: Array<{ code: string; libelle: string; etat: string; modele?: string | null }>;
  coverage: Coverage;
  // v1.1.1 : décomptes plafonnés par la pagination (cf. GASPAR_*_PAGE_SIZE).
  catnat_truncated?: boolean;
  ppr_truncated?: boolean;
  // RISQUES-4 : codes réellement envoyés à GASPAR (commune 75056 pour l'arrondissement 75116…).
  code_insee_interroge_catnat?: string | null;
  code_insee_interroge_ppr?: string | null;
  note_insee?: string | null;
}

const GASPAR_CATNAT_PAGE_SIZE = 100;
const GASPAR_PPR_PAGE_SIZE = 50;

async function fetchGaspar(codeInsee: string): Promise<GasparData> {
  const empty: GasparData = { catnat_count: 0, catnat_events: [], ppr_count: 0, ppr_list: [], coverage: 'error' };

  // v1.1.0 — On distingue « l'API a répondu, il n'y a rien à signaler » de
  // « l'API n'a pas répondu ». L'ancien `catnat.length > 0 || ppr.length > 0
  // ? 'ok' : 'no_data'` confondait les deux : une commune réellement épargnée
  // était marquée non couverte, et une API muette passait pour une commune
  // épargnée. C'est cette confusion qui remontait en « hors zone » affirmé.
  let catnatOk = false;
  let pprOk = false;

  try {
    // RISQUES-4 : GASPAR est indexé à la COMMUNE (75056, 69123, 13055), pas à l'arrondissement (constaté le 04/12 :
    // catnat?code_insee=75116 → 0, 75056 → 20). On interroge la commune d'abord, l'arrondissement en repli.
    const codesGaspar = codesInseeGeorisques(codeInsee, 'gaspar');
    const catnatEssai = await premierCodeNonVide(
      codesGaspar,
      (c) => lireGeorisques(`${GEORISQUES_API}/gaspar/catnat?code_insee=${encodeURIComponent(c)}&page=1&page_size=${GASPAR_CATNAT_PAGE_SIZE}`, { timeoutMs: 10000 }),
      (l) => l.ok && listeV1(l.json).length > 0,
      (l) => l.ok,
    );
    const catnatLu = catnatEssai.resultat;
    if (!catnatLu || !catnatLu.ok) console.warn("[GASPAR] CatNat non disponible :", catnatLu && !catnatLu.ok ? catnatLu.detail : 'aucun code');

    let catnatEvents: CatnatEvent[] = [];
    if (catnatLu && catnatLu.ok) {
      catnatOk = true;
      const catnatData: any = catnatLu.json; // eslint-disable-line @typescript-eslint/no-explicit-any
      if (Array.isArray(catnatData?.data)) {
        catnatEvents = catnatData.data.map((e: Record<string, unknown>) => ({
          code_national_catnat: e.code_national_catnat || "",
          date_debut: e.date_debut_evt || "",
          date_fin: e.date_fin_evt || "",
          date_publication_jo: e.date_publication_jo || "",
          libelle_risque: e.libelle_risque_jo || e.lib_risque_jo || "",
        }));
      }
    }

    // RISQUES-2 : /gaspar/ppr n'existe plus → trois familles GASPAR v1 (pprn, pprt, pprm), à la commune.
    const pprEssai = await premierCodeNonVide(
      codesGaspar,
      (c) => Promise.all(urlsRiskStudy.ppr(c, GASPAR_PPR_PAGE_SIZE).map(async ({ famille, url }) => {
        const lu = await lireGeorisques(url, { timeoutMs: 10000 });
        return { famille, json: lu.ok ? lu.json : null };
      })),
      (reps) => pprDepuisGaspar(reps).liste.length > 0,
      (reps) => pprDepuisGaspar(reps).ok,
    );
    const ppr = pprDepuisGaspar(pprEssai.resultat ?? []);
    pprOk = ppr.ok;
    const pprList: Array<{ code: string; libelle: string; etat: string; famille?: string; modele?: string | null }> = ppr.liste;
    const repli = [catnatEssai.code, pprEssai.code].filter((c): c is string => !!c && c !== codeInsee);
    const noteInsee = repli.length
      ? `GASPAR (CatNat, PPR) interrogé sur la commune ${[...new Set(repli)].join(', ')} : ces données ne sont pas rattachées à l'arrondissement ${codeInsee} (périmètre communal entier).`
      : null;

    return {
      catnat_count: catnatEvents.length,
      catnat_events: catnatEvents.slice(0, 20),
      ppr_count: pprList.length,
      ppr_list: pprList,
      // 'ok' dès que les deux endpoints ont répondu, y compris avec 0 résultat :
      // « aucun arrêté CatNat, aucun PPR » est une information, pas une lacune.
      coverage: catnatOk && pprOk ? 'ok' : (catnatOk || pprOk ? 'partial' : 'error'),
      catnat_truncated: catnatEvents.length >= GASPAR_CATNAT_PAGE_SIZE,
      ppr_truncated: pprList.length >= GASPAR_PPR_PAGE_SIZE,
      code_insee_interroge_catnat: catnatEssai.code,
      code_insee_interroge_ppr: pprEssai.code,
      note_insee: noteInsee,
    };
  } catch (e) {
    console.error("[GASPAR] Error:", e);
    return empty;
  }
}

// --- RADON ---
interface RadonData {
  classe_potentiel: number | null;
  libelle: string;
  risk_level: RiskLevel;
  coverage: Coverage;
}

async function fetchRadon(codeInsee: string): Promise<RadonData> {
  const empty: RadonData = { classe_potentiel: null, libelle: "Inconnu", risk_level: 'inconnu', coverage: 'no_data' };

  try {
    // RISQUES-4 : le radon est indexé à l'ARRONDISSEMENT (radon?code_insee=75116 → classe 1 ; 75056 → 0, constaté le 04/12).
    const essai = await premierCodeNonVide(
      codesInseeGeorisques(codeInsee, 'radon'),
      (c) => lireGeorisques(`${GEORISQUES_API}/radon?code_insee=${encodeURIComponent(c)}`, { timeoutMs: 8000 }),
      (l) => l.ok && listeV1(l.json).length > 0,
      (l) => l.ok,
    );
    const lu = essai.resultat;
    if (!lu || !lu.ok) { console.warn("[RADON] non disponible :", lu && !lu.ok ? lu.detail : 'aucun code'); return empty; }

    const data: any = lu.json; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!Array.isArray(data?.data) || !data.data.length) return empty;

    const radon = data.data[0];
    // v1.1.1 — FIX : Géorisques renvoie `classe_potentiel` en CHAÎNE ("1"), pas
    // en nombre. Les comparaisons strictes `classe === 1` échouaient donc
    // toujours : `libelle` restait « Inconnu » et `risk_level` 'inconnu', alors
    // que `classe_potentiel` était bien exposé au front. Le radon était ainsi
    // silencieusement NON MESURÉ, ce qui vidait toute la catégorie Pollution
    // (observé sur 64065000AI0002 : « Classe : 1, libellé non précisé »).
    const classe = radon.classe_potentiel == null ? null : Number(radon.classe_potentiel);

    let libelle = "Inconnu";
    let riskLevel: RiskLevel = 'inconnu';

    if (classe === 1) { libelle = "Faible"; riskLevel = 'faible'; }
    else if (classe === 2) { libelle = "Moyen"; riskLevel = 'moyen'; }
    else if (classe === 3) { libelle = "Élevé"; riskLevel = 'fort'; }
    else if (classe !== null && Number.isFinite(classe)) {
      // Classe hors 1-3 : on ne l'invente pas, mais on trace au lieu de la taire.
      console.warn(`[RADON] classe_potentiel inattendue: ${radon.classe_potentiel}`);
    }

    // Si la classe est illisible, on ne prétend pas avoir mesuré : coverage
    // 'partial' et risk_level 'inconnu' écartent proprement le critère.
    return {
      classe_potentiel: classe,
      libelle,
      risk_level: riskLevel,
      coverage: riskLevel === 'inconnu' ? 'partial' : 'ok',
    };
  } catch (e) {
    console.error("[RADON] Error:", e);
    return empty;
  }
}

// --- INSTALLATIONS CLASSÉES (ICPE / SEVESO) ---
interface Installation {
  nom: string;
  raison_sociale: string;
  adresse: string;
  commune: string;
  regime: string;
  seveso: string | null;
  distance_m: number | null;
  activite: string;
}

interface IcpeData {
  count: number;
  seveso_haut_count: number;
  seveso_bas_count: number;
  installations: Installation[];
  risk_level: RiskLevel;
  coverage: Coverage;
  // v1.1.1 : `count` est plafonné par page_size. Sans ce drapeau, « 100 ICPE »
  // se lit comme un décompte exact alors que c'est une borne inférieure.
  truncated?: boolean;
}

// v1.1.1 — `ICPE_PAGE_SIZE` etc. : le décompte renvoyé par Géorisques est
// paginé. On expose la limite pour pouvoir dire « au moins N » plutôt que « N ».
const ICPE_PAGE_SIZE = 100;

async function fetchIcpe(lat: number, lon: number, radiusKm: number = 5): Promise<IcpeData> {
  // v1.1.1 — DEUX situations à ne plus confondre :
  //   « l'API n'a pas répondu »  → risk_level 'inconnu', critère NON mesuré
  //   « l'API a répondu : zéro » → risk_level 'nul',     critère mesuré
  // L'ancien `empty` unique déclarait 'nul' dans les deux cas. Comme
  // aggregateRisk ne lit que `risk_level`, un échec réseau était compté comme
  // un critère mesuré à risque nul, donc 100/100 de sécurité. C'est ce qui
  // faisait afficher « technologiques 100/100 ✅ Nul » sur une source muette.
  const indisponible: IcpeData = {
    count: 0, seveso_haut_count: 0, seveso_bas_count: 0,
    installations: [], risk_level: 'inconnu', coverage: 'error'
  };
  const aucune: IcpeData = {
    count: 0, seveso_haut_count: 0, seveso_bas_count: 0,
    installations: [], risk_level: 'nul', coverage: 'ok'
  };

  try {
    // RISQUES-2 : recherche par point + rayon (la v1 n'accepte pas de bbox).
    const url = urlsRiskStudy.icpe(lat, lon, radiusKm, ICPE_PAGE_SIZE);

    // RISQUES-3 : corps vide / non JSON = indisponible (jamais « aucune installation »).
    const lu = await lireGeorisques(url, { timeoutMs: 12000 });
    if (!lu.ok) { console.warn("[ICPE] non disponible :", lu.detail); return indisponible; }

    const data: any = lu.json; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!Array.isArray(data?.data)) return indisponible;
    if (!data.data.length) return aucune;

    const installations: Installation[] = data.data.map((i: Record<string, unknown>) => {
      let distance_m: number | null = null;
      if (i.longitude && i.latitude) {
        const iLat = Number(i.latitude);
        const iLon = Number(i.longitude);
        const R = 6371000;
        const dLat = (iLat - lat) * Math.PI / 180;
        const dLon = (iLon - lon) * Math.PI / 180;
        const a = Math.sin(dLat/2)**2 + Math.cos(lat*Math.PI/180) * Math.cos(iLat*Math.PI/180) * Math.sin(dLon/2)**2;
        distance_m = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
      }
      return {
        nom: i.nom_ets || i.raison_sociale || "Installation",
        raison_sociale: i.raison_sociale || "",
        adresse: i.adresse || "",
        commune: i.commune || "",
        regime: i.regime || "",
        seveso: i.seveso || null,
        distance_m,
        activite: i.lib_activite || i.activite || "",
      };
    });

    installations.sort((a, b) => (a.distance_m ?? 99999) - (b.distance_m ?? 99999));

    const sevesoHaut = installations.filter(i => i.seveso?.toLowerCase().includes('haut')).length;
    const sevesoBas = installations.filter(i => i.seveso?.toLowerCase().includes('bas')).length;

    let riskLevel: RiskLevel = 'nul';
    const nearestSeveso = installations.find(i => i.seveso);
    if (nearestSeveso?.distance_m !== null && nearestSeveso?.distance_m !== undefined) {
      if (nearestSeveso.seveso?.toLowerCase().includes('haut')) {
        if (nearestSeveso.distance_m < 500) riskLevel = 'tres_fort';
        else if (nearestSeveso.distance_m < 1000) riskLevel = 'fort';
        else if (nearestSeveso.distance_m < 2000) riskLevel = 'moyen';
        else riskLevel = 'faible';
      } else if (nearestSeveso.seveso?.toLowerCase().includes('bas')) {
        if (nearestSeveso.distance_m < 300) riskLevel = 'fort';
        else if (nearestSeveso.distance_m < 800) riskLevel = 'moyen';
        else riskLevel = 'faible';
      }
    } else if (sevesoHaut > 0 || sevesoBas > 0) {
      riskLevel = 'moyen';
    }

    return {
      count: installations.length,
      seveso_haut_count: sevesoHaut,
      seveso_bas_count: sevesoBas,
      installations: installations.slice(0, 20),
      risk_level: riskLevel,
      coverage: 'ok',
      // Décompte plafonné : on ne peut affirmer « 100 ICPE », seulement « ≥ 100 ».
      truncated: installations.length >= ICPE_PAGE_SIZE,
    };
  } catch (e) {
    console.error("[ICPE] Error:", e);
    return indisponible;
  }
}

// --- SIS (Secteurs d'Information sur les Sols) ---
interface SisData {
  count: number;
  sites: Array<{
    id: string;
    nom: string;
    adresse: string;
    commune: string;
    superficie_m2: number | null;
  }>;
  risk_level: RiskLevel;
  coverage: Coverage;
  truncated?: boolean;
}

const SIS_PAGE_SIZE = 50;

async function fetchSis(lat: number, lon: number, codeInsee: string): Promise<SisData> {
  // v1.1.1 — cf. fetchIcpe : « API muette » ≠ « aucun site pollué ».
  const indisponible: SisData = { count: 0, sites: [], risk_level: 'inconnu', coverage: 'error' };
  const aucun: SisData = { count: 0, sites: [], risk_level: 'nul', coverage: 'ok' };

  try {
    // RISQUES-2 : /sis n'existe plus → SSP « conclusions_sis » autour du point (1 km).
    void codeInsee;
    const url = urlsRiskStudy.sis(lat, lon, 1, SIS_PAGE_SIZE);
    const lu = await lireGeorisques(url, { timeoutMs: 10000 });
    if (!lu.ok) { console.warn("[SIS] non disponible :", lu.detail); return indisponible; }

    const data = { data: listeV1(lu.json) };
    if (!data.data.length) return aucun;

    const sites = data.data.map((s: Record<string, unknown>) => ({
      id: String(s.id_sis || s.numero || ""),
      nom: String(s.nom || s.libelle || "Site pollué"),
      adresse: String(s.adresse || ""),
      commune: String(s.commune || s.nom_commune || ""),
      superficie_m2: s.superficie ? Number(s.superficie) : null,
    }));

    return {
      count: sites.length,
      sites: sites.slice(0, 15),
      risk_level: sites.length > 3 ? 'fort' : sites.length > 0 ? 'moyen' : 'nul',
      coverage: 'ok',
      truncated: sites.length >= SIS_PAGE_SIZE,
    };
  } catch (e) {
    console.error("[SIS] Error:", e);
    return indisponible;
  }
}

// --- CAVITÉS SOUTERRAINES ---
interface CaviteData {
  count: number;
  cavites: Array<{
    id: string;
    type: string;
    nom: string;
    profondeur_m: number | null;
    distance_m: number | null;
  }>;
  risk_level: RiskLevel;
  coverage: Coverage;
  truncated?: boolean;
}

const CAVITES_PAGE_SIZE = 100;

async function fetchCavites(lat: number, lon: number, radiusKm: number = 3): Promise<CaviteData> {
  // v1.1.1 — cf. fetchIcpe : « API muette » ≠ « aucune cavité recensée ».
  const indisponible: CaviteData = { count: 0, cavites: [], risk_level: 'inconnu', coverage: 'error' };
  const aucune: CaviteData = { count: 0, cavites: [], risk_level: 'nul', coverage: 'ok' };

  try {
    // RISQUES-2 : recherche par point + rayon (la v1 n'accepte pas de bbox).
    const url = urlsRiskStudy.cavites(lat, lon, radiusKm, CAVITES_PAGE_SIZE);

    const lu = await lireGeorisques(url, { timeoutMs: 10000 });
    if (!lu.ok) { console.warn("[CAVITES] non disponible :", lu.detail); return indisponible; }

    const data: any = lu.json; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!Array.isArray(data?.data)) return indisponible;
    if (!data.data.length) return aucune;

    const cavites = data.data.map((c: Record<string, unknown>) => {
      let distance_m: number | null = null;
      if (c.longitude && c.latitude) {
        const cLat = Number(c.latitude);
        const cLon = Number(c.longitude);
        const R = 6371000;
        const dLat = (cLat - lat) * Math.PI / 180;
        const dLon = (cLon - lon) * Math.PI / 180;
        const a = Math.sin(dLat/2)**2 + Math.cos(lat*Math.PI/180) * Math.cos(cLat*Math.PI/180) * Math.sin(dLon/2)**2;
        distance_m = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
      }
      return {
        id: c.id_cavite || c.identifiant || "",
        type: c.type_cavite || c.origine || "Inconnue",
        nom: c.nom || "",
        profondeur_m: c.profondeur ? Number(c.profondeur) : null,
        distance_m,
      };
    });

    cavites.sort((a: { distance_m: number | null }, b: { distance_m: number | null }) =>
      (a.distance_m ?? 99999) - (b.distance_m ?? 99999)
    );

    let riskLevel: RiskLevel = 'nul';
    const nearest = cavites[0]?.distance_m;
    if (nearest !== null && nearest !== undefined) {
      if (nearest < 100) riskLevel = 'tres_fort';
      else if (nearest < 300) riskLevel = 'fort';
      else if (nearest < 500) riskLevel = 'moyen';
      else if (nearest < 1000) riskLevel = 'faible';
    } else if (cavites.length > 0) {
      riskLevel = 'moyen';
    }

    return {
      count: cavites.length,
      cavites: cavites.slice(0, 15),
      risk_level: riskLevel,
      coverage: 'ok',
      truncated: cavites.length >= CAVITES_PAGE_SIZE,
    };
  } catch (e) {
    console.error("[CAVITES] Error:", e);
    return indisponible;
  }
}

// --- MOUVEMENTS DE TERRAIN ---
interface MvtData {
  count: number;
  mouvements: Array<{
    id: string;
    type: string;
    date: string;
    precision: string;
    distance_m: number | null;
  }>;
  risk_level: RiskLevel;
  coverage: Coverage;
  truncated?: boolean;
}

const MVT_PAGE_SIZE = 100;

async function fetchMouvementsTerrain(lat: number, lon: number, radiusKm: number = 3): Promise<MvtData> {
  // v1.1.1 — cf. fetchIcpe : « API muette » ≠ « aucun mouvement recensé ».
  const indisponible: MvtData = { count: 0, mouvements: [], risk_level: 'inconnu', coverage: 'error' };
  const aucun: MvtData = { count: 0, mouvements: [], risk_level: 'nul', coverage: 'ok' };

  try {
    // RISQUES-2 : recherche par point + rayon (la v1 n'accepte pas de bbox).
    const url = urlsRiskStudy.mvt(lat, lon, radiusKm, MVT_PAGE_SIZE);

    const lu = await lireGeorisques(url, { timeoutMs: 10000 });
    if (!lu.ok) { console.warn("[MVT] non disponible :", lu.detail); return indisponible; }

    const data: any = lu.json; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!Array.isArray(data?.data)) return indisponible;
    if (!data.data.length) return aucun;

    const mouvements = data.data.map((m: Record<string, unknown>) => {
      let distance_m: number | null = null;
      if (m.longitude && m.latitude) {
        const mLat = Number(m.latitude);
        const mLon = Number(m.longitude);
        const R = 6371000;
        const dLat = (mLat - lat) * Math.PI / 180;
        const dLon = (mLon - lon) * Math.PI / 180;
        const a = Math.sin(dLat/2)**2 + Math.cos(lat*Math.PI/180) * Math.cos(mLat*Math.PI/180) * Math.sin(dLon/2)**2;
        distance_m = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
      }
      return {
        id: m.identifiant || "",
        type: m.type_mvt || m.type || "Mouvement de terrain",
        date: m.date_debut || m.date || "",
        precision: m.precision_date || "",
        distance_m,
      };
    });

    mouvements.sort((a: { distance_m: number | null }, b: { distance_m: number | null }) =>
      (a.distance_m ?? 99999) - (b.distance_m ?? 99999)
    );

    let riskLevel: RiskLevel = 'nul';
    if (mouvements.length > 10) riskLevel = 'fort';
    else if (mouvements.length > 5) riskLevel = 'moyen';
    else if (mouvements.length > 0) riskLevel = 'faible';

    const nearest = mouvements[0]?.distance_m;
    if (nearest !== null && nearest !== undefined && nearest < 200) {
      riskLevel = maxRiskLevel([riskLevel, 'fort']);
    }

    return {
      count: mouvements.length,
      mouvements: mouvements.slice(0, 15),
      risk_level: riskLevel,
      coverage: 'ok',
      truncated: mouvements.length >= MVT_PAGE_SIZE,
    };
  } catch (e) {
    console.error("[MVT] Error:", e);
    return indisponible;
  }
}

// --- ARGILES (Retrait-Gonflement) ---
// RISQUES-3 : `disponible`, `motif_indisponible` et `detail` disent POURQUOI l'aléa manque (corps vide, HTTP, non JSON, réseau).
interface ArgilesData {
  niveau_alea: string | null;
  risk_level: RiskLevel;
  coverage: Coverage;
  code_exposition?: string | null;
  disponible?: boolean;
  motif_indisponible?: string | null;
  detail?: string;
}

async function fetchArgiles(lat: number, lon: number): Promise<ArgilesData> {
  // RISQUES-3 (03/12, Paris 16e) : /rga peut répondre par un corps VIDE ; la lecture JSON directe levait
  // « Unexpected end of JSON input ». La lecture défensive en fait une donnée NON DISPONIBLE (jamais « aléa nul »).
  const argiles = argilesDepuisLecture(await lireGeorisques(urlsRiskStudy.rga(lat, lon), { timeoutMs: 8000 }));
  if (!argiles.disponible) console.warn("[ARGILES] non disponible :", argiles.motif_indisponible, argiles.detail);
  return argiles;
}

// --- INONDATIONS ---
// v1.1.0 : zone_inondable et ppri passent à `boolean | null`. `null` = GASPAR
// n'a pas répondu, on ne sait pas. Le `false` d'origine était lu en aval comme
// « hors zone » et présenté au promoteur comme un fait établi.
interface InondationData {
  zone_inondable: boolean | null;
  type_zone: string | null;
  tri: string | null;
  ppri: boolean | null;
  // RISQUES-4 : true = PPRI retourné par la recherche au point ; false = non retourné (pas une exclusion certaine) ;
  // null = point non testé.
  ppri_au_point?: boolean | null;
  nb_arretes_inondation?: number;
  detail?: string;
  risk_level: RiskLevel;
  coverage: Coverage;
}

// RISQUES-4 : recherche AU POINT du PPRN (périmètres numérisés) — dit si le PPRI de la commune couvre le point.
async function fetchPprnAuPoint(lat: number, lon: number): Promise<unknown | null> {
  const lu = await lireGeorisques(urlPprPoint('pprn', lat, lon), { timeoutMs: 9000 });
  if (!lu.ok) { console.warn('[PPRN point] non disponible :', lu.detail); return null; }
  return lu.json;
}

async function fetchInondations(_codeInsee: string, gasparData: GasparData, pprnPoint: unknown | null = null): Promise<InondationData> {
  // L'inondation est entièrement dérivée de GASPAR : si GASPAR est muet, cette sous-analyse ne peut RIEN conclure
  // (v1.1.0). RISQUES-4 : la règle est dans georisques.ts (evaluerInondation), PPRI reconnu par « PPRN-I ».
  const e = evaluerInondation({
    coverage: gasparData.coverage,
    ppr_list: gasparData.ppr_list,
    catnat_events: gasparData.catnat_events,
    ppri_au_point: ppriAuPoint(pprnPoint),
    code_insee_interroge: gasparData.code_insee_interroge_catnat ?? null,
  });
  if (e.risk_level === 'inconnu') console.warn("[INONDATION] GASPAR non couvert → inondation non mesurée");
  return {
    zone_inondable: e.zone_inondable, type_zone: e.type_zone, tri: null, ppri: e.ppri,
    ppri_au_point: e.ppri_au_point, nb_arretes_inondation: e.nb_arretes_inondation, detail: e.detail,
    risk_level: e.risk_level,
    coverage: e.risk_level === 'inconnu' ? 'no_data' : gasparData.coverage === 'ok' ? 'ok' : 'partial',
  };
}

// --- SEISME ---
interface SeismeData {
  zone: number | null;
  libelle: string;
  risk_level: RiskLevel;
  coverage: Coverage;
}

async function fetchSeisme(codeInsee: string): Promise<SeismeData> {
  const empty: SeismeData = {
    zone: null, libelle: 'Non mesuré', risk_level: 'inconnu', coverage: 'no_data',
  };
  if (!/^(?:\d{5}|2[AB]\d{3})$/.test(codeInsee)) return empty;

  try {
    // Le zonage réglementaire est communal. Une valeur déduite du département
    // classait à tort Ascain en zone 4 alors que Géorisques indique la zone 3.
    // RISQUES-4 : zonage sismique MIXTE (constaté le 04/12) : Paris par arrondissement (75116 → zone 1, 75056 → 0),
    // Lyon et Marseille par commune (69123 / 13055 → zone 2 ; 69383 / 13208 → 0). On essaie les deux codes.
    const codes = codesInseeGeorisques(codeInsee, 'sismique');
    const essai = await premierCodeNonVide(
      codes,
      (c) => lireGeorisques(`${GEORISQUES_API}/zonage_sismique?code_insee=${encodeURIComponent(c)}`, { timeoutMs: 8000 }),
      (l) => l.ok && listeV1(l.json).length > 0,
      (l) => l.ok,
    );
    const lu = essai.resultat;
    if (!lu || !lu.ok) { console.warn('[SEISME] non disponible :', lu && !lu.ok ? lu.detail : 'aucun code'); return empty; }
    const data: any = lu.json; // eslint-disable-line @typescript-eslint/no-explicit-any
    const row = Array.isArray(data?.data)
      ? data.data.find((item: any) => String(item?.code_insee) === essai.code)
      : null;
    const zone = Number(row?.code_zone);
    if (!Number.isInteger(zone) || zone < 1 || zone > 5) return empty;
    const libelles: Record<number, string> = { 1: 'Très faible', 2: 'Faible', 3: 'Modéré', 4: 'Moyen', 5: 'Fort' };
    const riskLevels: Record<number, RiskLevel> = { 1: 'nul', 2: 'faible', 3: 'moyen', 4: 'fort', 5: 'tres_fort' };
    return { zone, libelle: libelles[zone], risk_level: riskLevels[zone], coverage: 'ok' };
  } catch (error) {
    console.warn('[SEISME] Zonage communal indisponible', error);
    return empty;
  }
}

// --- FEUX DE FORÊT ---
interface FeuxForetData {
  zone_risque: boolean | null;
  obligation_debroussaillement: boolean | null;
  risk_level: RiskLevel;
  coverage: Coverage;
}

const FEUX_FORET_DEPTS = new Set([
  "04", "05", "06", "13", "83", "84",
  "2A", "2B",
  "11", "30", "34", "66",
  "07", "26",
  "33", "40", "47", "64",
  "09", "31", "32", "65", "81", "82",
]);

function fetchFeuxForet(dept: string): FeuxForetData {
  // v1.1.0 — Le département est la SEULE entrée de cette évaluation. S'il n'a pas
  // pu être résolu (geo.api injoignable, INSEE absent), l'ancien code répondait
  // `zone_risque: false` + `coverage: 'ok'` : un département inconnu était compté
  // comme un critère MESURÉ à risque nul. Il gonflait donc le score de sécurité
  // et surestimait `criteres_mesures`.
  const deptValide = /^(?:\d{2}|2A|2B)$/.test(dept ?? '');
  if (!deptValide) {
    console.warn(`[FEUX] Département non résolu ("${dept}") → feux de forêt non mesurés`);
    return {
      zone_risque: null,
      obligation_debroussaillement: null,
      risk_level: 'inconnu',
      coverage: 'no_data',
    };
  }

  const isRiskZone = FEUX_FORET_DEPTS.has(dept);
  return {
    zone_risque: isRiskZone,
    obligation_debroussaillement: isRiskZone,
    risk_level: isRiskZone ? 'moyen' : 'nul',
    coverage: 'ok',
  };
}

// ============================================================================
// SCORING GLOBAL
// v1.0.2 : scores de sécurité — 100 = zone sûre, 0 = risque maximal
// ============================================================================

// v1.1.0 : les sous-scores sont nullables. `null` = catégorie NON MESURÉE
// (aucune source n'a répondu), à ne jamais confondre avec 0 (risque maximal)
// ni avec 100 (zone sûre). Le front et le Copilot doivent afficher
// « non mesuré » et non une note.
interface RiskScores {
  global: number | null;
  naturels: number | null;
  technologiques: number | null;
  pollution: number | null;
  geotechniques: number | null;
  // ── Indicateur de confiance (v1.1.0) ──────────────────────────────────────
  // Combien de critères élémentaires ont réellement été mesurés, et sur quelles
  // catégories le score global a été calculé après renormalisation des poids.
  criteres_mesures: number;
  criteres_total: number;
  categories_mesurees: string[];
  categories_non_mesurees: string[];
  // RISQUES-4 : catégories dont une partie des critères seulement est mesurée (phrase prête à afficher).
  categories_partielles: string[];
  poids_effectifs: Record<string, number>;
  coverage: Coverage;
  // ── FIABILITE-CORR-1 : seuil de couverture du score global ────────────────
  // false = moins de 7 critères sur 9, ou inondation / séisme / argiles non mesurés : `global` vaut alors null.
  global_calculable: boolean;
  /** Phrase « Score global non calculable — couverture partielle : … » (null si calculable). */
  global_non_calculable: string | null;
  /** Règle appliquée, en clair. */
  seuil_couverture: string;
}

// RISQUES-4 : la catégorie porte aussi mesure, criteres_non_mesures, niveau_minimal, score_partiel, libelle (scores.ts).
type RiskCategory = CategorieRisque;

function computeRiskScores(
  gaspar: GasparData,
  radon: RadonData,
  icpe: IcpeData,
  sis: SisData,
  cavites: CaviteData,
  mvt: MvtData,
  argiles: ArgilesData,
  inondation: InondationData,
  seisme: SeismeData,
  feuxForet: FeuxForetData
): { scores: RiskScores; categories: RiskCategory[] } {

  // --- Risques Naturels ---
  const naturelRisks = [
    {
      name: "Inondation",
      level: inondation.risk_level,
      // v1.1.0 : ne pas afficher « 0 événement » quand GASPAR n'a pas répondu.
      // RISQUES-4 : détail rédigé par evaluerInondation (PPRI commune / au point, arrêtés, commune interrogée).
      detail: inondation.coverage === 'no_data' || inondation.coverage === 'error'
        ? "Non mesuré (GASPAR indisponible)"
        : inondation.detail ?? `${gaspar.catnat_events.filter(e => e.libelle_risque?.toLowerCase().includes('inondation')).length} événements`,
    },
    {
      name: "Séisme",
      level: seisme.risk_level,
      detail: seisme.zone == null ? "Non mesuré (département non résolu)" : `Zone ${seisme.zone} - ${seisme.libelle}`,
    },
    {
      name: "Feux de forêt",
      level: feuxForet.risk_level,
      detail: feuxForet.zone_risque == null
        ? "Non mesuré (département non résolu)"
        : feuxForet.zone_risque ? "Zone à risque" : "Hors zone",
    },
    {
      name: "Mouvements de terrain",
      level: mvt.risk_level,
      detail: mvt.risk_level === 'inconnu'
        ? "Non mesuré (source indisponible)"
        : `${mvt.count}${mvt.truncated ? '+' : ''} événements recensés`,
    },
  ];
  const nat = aggregateRisk(naturelRisks);

  // --- Risques Technologiques ---
  const technoRisks = [
    {
      name: "SEVESO / ICPE",
      level: icpe.risk_level,
      // v1.1.1 : `icpe.count` est plafonné par page_size. « 100 installations »
      // n'est pas un décompte mais une borne — on écrit « 100+ ».
      detail: icpe.risk_level === 'inconnu'
        ? "Non mesuré (source indisponible)"
        : `${icpe.count}${icpe.truncated ? '+' : ''} ICPE · ${icpe.seveso_haut_count} seuil haut, ${icpe.seveso_bas_count} seuil bas`,
    },
  ];
  const tech = aggregateRisk(technoRisks);

  // --- Pollution ---
  const pollutionRisks = [
    {
      name: "Sites pollués (SIS)",
      level: sis.risk_level,
      detail: sis.risk_level === 'inconnu'
        ? "Non mesuré (source indisponible)"
        : `${sis.count}${sis.truncated ? '+' : ''} sites identifiés`,
    },
    {
      name: "Radon",
      level: radon.risk_level,
      detail: radon.classe_potentiel == null
        ? "Non mesuré (source indisponible)"
        : `Classe ${radon.classe_potentiel} - ${radon.libelle}`,
    },
  ];
  const poll = aggregateRisk(pollutionRisks);

  // --- Risques Géotechniques ---
  const geoRisks = [
    {
      name: "Argiles (RGA)",
      level: argiles.risk_level,
      detail: argiles.niveau_alea || argiles.detail || "Non mesuré (source indisponible)",
    },
    {
      name: "Cavités souterraines",
      level: cavites.risk_level,
      detail: cavites.risk_level === 'inconnu'
        ? "Non mesuré (source indisponible)"
        : `${cavites.count}${cavites.truncated ? '+' : ''} cavités`,
    },
  ];
  const geo = aggregateRisk(geoRisks);

  // --- Score Global de risque brut (pondéré, RENORMALISÉ) --------------------
  // v1.1.0 : règle « pas de donnée ⇒ pas de pilier ». Une catégorie non mesurée
  // est ÉCARTÉE du calcul, elle n'entre plus avec un score de 0 (qui la faisait
  // passer pour « sans risque » et remontait artificiellement la sécurité).
  // Les poids des catégories retenues sont ramenés à une somme de 1.
  const weights: Record<string, number> = {
    naturels: 0.35, technologiques: 0.25, pollution: 0.20, geotechniques: 0.20,
  };
  const piliers = [
    { key: 'naturels',       nom: "Risques Naturels",        agg: nat,  risks: naturelRisks },
    { key: 'technologiques', nom: "Risques Technologiques",  agg: tech, risks: technoRisks },
    { key: 'pollution',      nom: "Pollution",               agg: poll, risks: pollutionRisks },
    { key: 'geotechniques',  nom: "Risques Géotechniques",   agg: geo,  risks: geoRisks },
  ];

  const retenus = piliers.filter(p => p.agg.score !== null);
  const sommePoids = retenus.reduce((s, p) => s + weights[p.key], 0);

  const globalRiskScore = sommePoids > 0
    ? Math.round(retenus.reduce((s, p) => s + (p.agg.score as number) * weights[p.key], 0) / sommePoids)
    : null;

  // Poids réellement appliqués, pour que l'écran n'annonce jamais une
  // pondération qu'il n'a pas utilisée (cf. correctif « libellé mensonger »).
  const poidsEffectifs: Record<string, number> = {};
  for (const p of retenus) {
    poidsEffectifs[p.key] = Math.round((weights[p.key] / sommePoids) * 1000) / 1000;
  }

  const criteresMesures = piliers.reduce((s, p) => s + p.agg.mesures, 0);
  const criteresTotal = piliers.reduce((s, p) => s + p.agg.total, 0);

  const globalCoverage: Coverage =
    retenus.length === 0 ? 'no_data'
    : retenus.length === piliers.length && criteresMesures === criteresTotal ? 'ok'
    : 'partial';

  // FIABILITE-CORR-1 : seuil de couverture. AVANT : la renormalisation produisait une note sur n'importe quelle
  // fraction des critères (panne Géorisques : « global 100/100 » sur 1 critère sur 9 ; Paris sans argiles : 93/100).
  // Désormais : note globale seulement si ≥ 7 critères sur 9 ET inondation, séisme, argiles mesurés.
  const couvertureGlobale = couvertureScoreGlobal(piliers.flatMap(p => p.risks));

  // Catégories avec scores de SÉCURITÉ (inversés), null préservé.
  // RISQUES-4 : syntheseCategorie (scores.ts) — catégorie partiellement mesurée = score null + mesure 'partielle'
  // (AVANT : « géotechniques 100/100 — Nul » à Paris avec l'aléa argiles NON DISPONIBLE) ; catégorie complète :
  // niveau = critère le plus fort (AVANT : moyenne, un « faible » parmi des « nul » donnait « nul »).
  const categories: RiskCategory[] = piliers.map(p => syntheseCategorie(p.nom, p.risks));
  const parCle: Record<string, RiskCategory> = Object.fromEntries(piliers.map((p, k) => [p.key, categories[k]]));
  void scoreToLevel;

  // Scores de SÉCURITÉ exposés au frontend : 100 = zone sûre, 0 = risque maximal,
  // null = non mesuré (ne PAS afficher de note, ne PAS lire comme rassurant).
  return {
    scores: {
      global:         couvertureGlobale.calculable ? toSecurity(globalRiskScore) : null,
      naturels:       parCle.naturels.score,
      technologiques: parCle.technologiques.score,
      pollution:      parCle.pollution.score,
      geotechniques:  parCle.geotechniques.score,
      criteres_mesures: criteresMesures,
      criteres_total: criteresTotal,
      categories_mesurees: retenus.map(p => p.nom),
      categories_non_mesurees: piliers.filter(p => p.agg.score === null).map(p => p.nom),
      categories_partielles: categories.filter(c => c.mesure === 'partielle').map(c => c.libelle),
      poids_effectifs: poidsEffectifs,
      coverage: globalCoverage,
      global_calculable: couvertureGlobale.calculable,
      global_non_calculable: couvertureGlobale.motif,
      seuil_couverture: couvertureGlobale.regle,
    },
    categories,
  };
}

// ============================================================================
// GENERATE INSIGHTS
// ============================================================================

interface Insight {
  type: 'critical' | 'warning' | 'positive' | 'info';
  category: string;
  message: string;
}

function generateInsights(
  gaspar: GasparData,
  radon: RadonData,
  icpe: IcpeData,
  sis: SisData,
  cavites: CaviteData,
  mvt: MvtData,
  argiles: ArgilesData,
  inondation: InondationData,
  seisme: SeismeData,
  feuxForet: FeuxForetData,
  scores: RiskScores
): Insight[] {
  const insights: Insight[] = [];

  // v1.1.0 — Garde-fou null AVANT toute comparaison. En JS, `null <= 40` est
  // vrai (null coerce en 0) : sans ce retour anticipé, une étude entièrement
  // non mesurée aurait annoncé « Niveau de risque global ÉLEVÉ (null/100) ».
  if (scores.criteres_mesures === 0) {
    insights.push({
      type: 'warning',
      category: 'global',
      message: "Aucun critère de risque n'a pu être mesuré (sources Géorisques indisponibles). Aucune note n'est produite : l'absence de donnée ne vaut ni absence de risque, ni risque élevé.",
    });
    return insights;
  }

  // FIABILITE-CORR-1 : faits réglementaires de la commune (PPR, PPRI, arrêtés CatNat) — jamais « aucun risque majeur ».
  const faitsReglementaires = faitsReglementairesPresents({
    ppr_count: gaspar.ppr_count, ppri_commune: inondation.ppri, catnat_count: gaspar.catnat_count,
  });

  if (scores.global === null) {
    // FIABILITE-CORR-1 : couverture sous le seuil (≥ 7 critères sur 9 dont inondation, séisme, argiles) → pas de
    // niveau global. AVANT : « Niveau de risque global TRÈS FAIBLE (score sécurité: 100/100) » sur 1 critère sur 9.
    insights.push({
      type: 'warning',
      category: 'global',
      message: scores.global_non_calculable
        ?? `Score global non calculable — couverture partielle : ${scores.criteres_mesures} critère(s) mesuré(s) sur ${scores.criteres_total}.`,
    });
  } else {
    // Confiance : une note assise sur une partie des critères doit le dire.
    if (scores.coverage !== 'ok') {
      insights.push({
        type: 'warning',
        category: 'confiance',
        message: `Score calculé sur ${scores.criteres_mesures} critère(s) sur ${scores.criteres_total}${scores.categories_non_mesurees.length ? ` — non mesuré : ${scores.categories_non_mesurees.join(', ')}` : ''}. À interpréter avec prudence.`,
      });
    }

    // Global assessment — scores.global est maintenant un score de SÉCURITÉ
    // (100 = très sûr → positif, bas = risqué → critique)
    // FIABILITE-CORR-1 : un niveau favorable rappelle les faits réglementaires de la commune (PPR, PPRI, CatNat).
    const rappel = faitsReglementaires.length
      ? ` — note de synthèse, qui ne vaut pas absence de risque : ${faitsReglementaires.join(', ')} (à lire avant toute conclusion)`
      : '';
    if (scores.global <= 40) {
      insights.push({ type: 'critical', category: 'global', message: `Niveau de risque global ÉLEVÉ (score sécurité: ${scores.global}/100) - Études approfondies requises` });
    } else if (scores.global <= 60) {
      insights.push({ type: 'warning', category: 'global', message: `Niveau de risque global MODÉRÉ (score sécurité: ${scores.global}/100) - Vigilance recommandée` });
    } else if (scores.global <= 80) {
      insights.push({ type: 'info', category: 'global', message: `Niveau de risque global FAIBLE (score sécurité: ${scores.global}/100)${rappel}` });
    } else {
      insights.push({ type: rappel ? 'info' : 'positive', category: 'global', message: `Niveau de risque global TRÈS FAIBLE (score sécurité: ${scores.global}/100)${rappel}` });
    }
  }

  // RISQUES-4 : le PPRI est connu à la COMMUNE ; « zone couverte » seulement si la recherche au point le retourne.
  if (inondation.ppri && inondation.ppri_au_point === true) {
    insights.push({ type: 'warning', category: 'inondation', message: "Point situé dans le périmètre numérisé d'un PPRI (Plan de Prévention du Risque Inondation) — zone réglementaire à lire dans le PPRI" });
  } else if (inondation.ppri) {
    insights.push({ type: 'warning', category: 'inondation', message: inondation.ppri_au_point === false
      ? "PPRI approuvé ou en révision sur la commune ; non retourné par la recherche au point (périmètre numérisé) — à vérifier sur la carte du PPRI"
      : "PPRI approuvé ou en révision sur la commune (point non testé)" });
  }

  const inondationEvents = gaspar.catnat_events.filter(e => e.libelle_risque?.toLowerCase().includes('inondation'));
  if (inondationEvents.length > 5) {
    insights.push({ type: 'warning', category: 'inondation', message: `${inondationEvents.length} arrêtés CATNAT inondation sur cette commune` });
  }

  if (icpe.seveso_haut_count > 0) {
    const nearest = icpe.installations.find(i => i.seveso?.toLowerCase().includes('haut'));
    insights.push({
      type: 'critical',
      category: 'technologique',
      message: `${icpe.seveso_haut_count} site(s) SEVESO seuil haut à proximité${nearest?.distance_m ? ` (le plus proche: ${(nearest.distance_m/1000).toFixed(1)} km)` : ''}`
    });
  }
  if (icpe.seveso_bas_count > 0) {
    insights.push({ type: 'warning', category: 'technologique', message: `${icpe.seveso_bas_count} site(s) SEVESO seuil bas à proximité` });
  }

  if (sis.count > 0) {
    insights.push({ type: 'warning', category: 'pollution', message: `${sis.count} Secteur(s) d'Information sur les Sols (pollution) identifié(s)` });
  }

  if (radon.classe_potentiel === 3) {
    insights.push({ type: 'warning', category: 'pollution', message: "Zone à potentiel radon élevé (classe 3) - Mesures recommandées" });
  }

  if (argiles.risk_level === 'fort') {
    insights.push({ type: 'warning', category: 'geotechnique', message: "Aléa retrait-gonflement des argiles FORT - Étude de sol obligatoire" });
  } else if (argiles.risk_level === 'moyen') {
    insights.push({ type: 'info', category: 'geotechnique', message: "Aléa retrait-gonflement des argiles moyen - Étude de sol recommandée" });
  }

  if (cavites.count > 0) {
    const nearest = cavites.cavites[0];
    insights.push({
      type: cavites.risk_level === 'fort' || cavites.risk_level === 'tres_fort' ? 'warning' : 'info',
      category: 'geotechnique',
      message: `${cavites.count} cavité(s) souterraine(s) recensée(s)${nearest?.distance_m ? ` (la plus proche: ${nearest.distance_m} m)` : ''}`
    });
  }

  if (mvt.count > 5) {
    insights.push({ type: 'warning', category: 'geotechnique', message: `${mvt.count} mouvements de terrain historiques dans le secteur` });
  }

  if (seisme.zone && seisme.zone >= 4) {
    insights.push({ type: 'warning', category: 'naturel', message: `Zone sismique ${seisme.zone} (${seisme.libelle}) - Règles parasismiques applicables` });
  }

  if (feuxForet.zone_risque) {
    insights.push({ type: 'info', category: 'naturel', message: "Zone exposée au risque feux de forêt - Obligation de débroussaillement" });
  }

  if (gaspar.ppr_count > 0) {
    // GEORISQUES-VARIABILITE-1 : les plans sont NOMMÉS (AVANT : « 3 Plan(s) … applicable(s) » seul — le PPR « Anciennes
    // carrières » de Paris n'apparaissait que si le modèle appelait aussi get_ppr_detail).
    const nomsPpr = gaspar.ppr_list.map((p) => p.libelle.trim()).filter(Boolean);
    insights.push({ type: 'info', category: 'reglementation', message: nomsPpr.length
      ? `${gaspar.ppr_count} Plan(s) de Prévention des Risques applicable(s) sur la commune : ${nomsPpr.join(' ; ')}`
      : `${gaspar.ppr_count} Plan(s) de Prévention des Risques applicable(s)` });
  }

  // v1.1.0 — Ce constat rassurant n'est émis que si TOUT a été mesuré. Auparavant
  // il pouvait sortir sur une étude à trous, où le 80+ venait des catégories
  // manquantes notées 0 de risque.
  // FIABILITE-CORR-1 — ni avec un PPR, un PPRI sur la commune ou des arrêtés CatNat (AVANT : Lyon 3e, PPRI de la
  // commune non retourné au point + arrêtés inondation → « Aucun risque majeur identifié sur cette zone »).
  if (aucunRisqueMajeurAutorise({
    calculable: scores.global_calculable, coverage: scores.coverage, global: scores.global,
    seveso_haut: icpe.seveso_haut_count, sis: sis.count,
    ppr_count: gaspar.ppr_count, ppri_commune: inondation.ppri, catnat_count: gaspar.catnat_count,
  })) {
    insights.push({ type: 'positive', category: 'global', message: "Aucun risque majeur identifié sur cette zone" });
  }

  return insights;
}

// ============================================================================
// MAIN HANDLER
// ============================================================================

serve(exigerAppelant(["service", "utilisateur"], corsHeaders, async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ success: false, version: VERSION, error: "Method not allowed" }),
        { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const payload = await req.json();
    const timings: Record<string, number> = {};

    // ── Géocodage ────────────────────────────────────────────────────────────
    const t0 = Date.now();
    let location = await resolveCoordinates(payload);
    timings.geocoding = Date.now() - t0;

    // v1.0.3 : si geo.api est injoignable, resolveCoordinates peut renvoyer null
    // alors qu'on a un INSEE valide. On ne bloque que si on n'a VRAIMENT aucune
    // localisation exploitable (ni lat/lon, ni INSEE).
    const inseeFromPayload = (payload.commune_insee || payload.code_insee) as string | undefined;
    if (!location && inseeFromPayload && inseeFromPayload.length === 5) {
      // On n'a pas de coordonnées mais on a un INSEE : Géorisques commune (CATNAT,
      // radon, SIS) fonctionnera ; les couches bbox (ICPE/cavités/MVT/argiles)
      // seront vides faute de lat/lon, mais l'analyse n'échoue pas.
      console.warn(`[Location] Pas de coordonnées (geo.api KO ?), poursuite avec INSEE ${inseeFromPayload}`);
      location = { lat: NaN, lon: NaN, source: 'insee', label: inseeFromPayload };
    }

    if (!location) {
      return new Response(JSON.stringify({
        success: false,
        version: VERSION,
        error: "Impossible de géolocaliser. Fournir: address, commune_insee, parcel_id, ou lat/lon.",
      }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { lat, lon } = location;
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

    // ── Résolution commune ────────────────────────────────────────────────────
    // v1.0.3 : ne dépend plus de geo.api. Fallback hors-ligne via INSEE si besoin.
    const t1 = Date.now();
    const commune = await resolveCommune(lat, lon, inseeFromPayload);
    timings.commune = Date.now() - t1;

    if (!commune) {
      return new Response(JSON.stringify({
        success: false,
        version: VERSION,
        error: "Impossible de déterminer la commune. Fournir un commune_insee à 5 chiffres.",
      }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const codeInsee = commune.code_insee;
    const dept = commune.departement;
    const radiusKm = payload.radius_km ?? 5;

    // ── Appels APIs risques en parallèle ─────────────────────────────────────
    // Les couches bbox (ICPE/cavités/MVT/argiles) ont besoin de lat/lon. Si on
    // n'en a pas (geo.api KO + pas de coords payload), elles renvoient vide
    // proprement sans planter — on les saute pour éviter des bbox NaN.
    const t2 = Date.now();
    const [gaspar, radon, sis, seisme] = await Promise.all([
      fetchGaspar(codeInsee),
      fetchRadon(codeInsee),
      fetchSis(NaN, NaN, codeInsee),
      fetchSeisme(codeInsee),
    ]);

    // RISQUES-4 : recherche au point du PPRN (le PPRI de la commune couvre-t-il le point ?), seulement avec des coordonnées.
    const pprnPointPromesse = hasCoords ? fetchPprnAuPoint(lat, lon) : Promise.resolve(null);
    const [icpe, cavites, mvt, argiles] = hasCoords
      ? await Promise.all([
          fetchIcpe(lat, lon, radiusKm),
          fetchCavites(lat, lon, radiusKm),
          fetchMouvementsTerrain(lat, lon, radiusKm),
          fetchArgiles(lat, lon),
        ])
      // v1.1.1 — Sans coordonnées, ces quatre couches bbox ne sont PAS
      // interrogées. Elles déclaraient pourtant `risk_level: 'nul'`, donc
      // « mesuré, aucun risque » : trois critères sur neuf étaient offerts au
      // score de sécurité sans qu'aucune requête ne soit partie. C'est le
      // scénario le plus courant (geo.api injoignable depuis Supabase).
      : [
          { count: 0, seveso_haut_count: 0, seveso_bas_count: 0, installations: [], risk_level: 'inconnu' as RiskLevel, coverage: 'no_data' as Coverage },
          { count: 0, cavites: [], risk_level: 'inconnu' as RiskLevel, coverage: 'no_data' as Coverage },
          { count: 0, mouvements: [], risk_level: 'inconnu' as RiskLevel, coverage: 'no_data' as Coverage },
          { niveau_alea: null, risk_level: 'inconnu' as RiskLevel, coverage: 'no_data' as Coverage },
        ];
    timings.api_calls = Date.now() - t2;

    // ── Données dérivées (synchrones) ─────────────────────────────────────────
    const pprnPoint = await pprnPointPromesse;
    const inondation = await fetchInondations(codeInsee, gaspar, pprnPoint);
    // GEORISQUES-VARIABILITE-1 : TOUS les PPR retournés au point (AVANT : seul le drapeau PPRI en était tiré).
    const pprPoint = hasCoords ? pprAuPoint(pprnPoint) : null;
    const feuxForet = fetchFeuxForet(dept);

    // ── Scoring & insights ────────────────────────────────────────────────────
    const { scores, categories } = computeRiskScores(
      gaspar, radon, icpe, sis, cavites, mvt, argiles, inondation, seisme, feuxForet
    );

    const insights = generateInsights(
      gaspar, radon, icpe, sis, cavites, mvt, argiles, inondation, seisme, feuxForet, scores
    );

    // GEORISQUES-VARIABILITE-1 : « Anciennes carrières » au point placé juste après le constat global (le chat garde
    // les 12 premiers). Point transmis (`coordinates`, centre de la parcelle pour le chat) ou adresse géocodée seulement :
    // `parcel` / `insee` = centre de la COMMUNE, qui ne dit rien de la parcelle.
    const pointSurParcelle = location.source === 'coordinates' || location.source === 'address';
    const constatsPprPoint = insightsPprAuPoint({
      auPoint: pprPoint, pprCommune: gaspar.ppr_list, pointTeste: hasCoords, pointSurParcelle,
      libellePoint: location.source === 'address' ? 'adresse géocodée' : 'centre de la parcelle',
    });
    if (constatsPprPoint.length) insights.splice(Math.min(1, insights.length), 0, ...constatsPprPoint);

    timings.total = Date.now() - startTime;

    const response = {
      success: true,
      version: VERSION,
      meta: {
        lat: hasCoords ? lat : null,
        lon: hasCoords ? lon : null,
        location_source: location.source,
        location_label: location.label,
        commune_insee: codeInsee,
        commune_nom: commune.nom,
        departement: dept,
        region: commune.region,
        radius_km: radiusKm,
        bbox_layers_evaluated: hasCoords,   // false = ICPE/cavités/MVT/argiles non évalués (pas de coords)
        generated_at: new Date().toISOString(),
      },
      scores,
      categories,
      data: {
        gaspar,
        radon,
        icpe,
        sis,
        cavites,
        mouvements_terrain: mvt,
        argiles,
        inondation,
        seisme,
        feux_foret: feuxForet,
        // GEORISQUES-VARIABILITE-1 : null = recherche au point non faite ou sans réponse ; [] = aucun PPR au point.
        ppr_au_point: pprPoint,
      },
      insights,
      debug: payload.debug ? { timings, has_coords: hasCoords } : undefined,
    };

    return new Response(JSON.stringify(response),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (err) {
    console.error("[risk-study] Error:", err);
    return new Response(JSON.stringify({ success: false, version: VERSION, error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
}));
