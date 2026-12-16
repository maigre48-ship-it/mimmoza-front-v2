// supabase/functions/banque-risques-v1/contrat.ts
// =============================================================================
// BANQUE-RISQUES-1 (08/12/2026) — contrat d'entrée et contrôle d'accès de banque-risques-v1.
//
// AVANT : toute requête sans `dossierId` → 400 « Missing dossierId » (la page Risques promoteur et le panneau
// Risques investisseur appellent SANS dossier, avec `lat` / `lon`) ; avec `dossierId`, la fonction lisait et
// écrivait `banque_dossiers` (clé de service) sans vérifier que le dossier appartient à l'appelant.
//
// APRÈS :
//   · appelant identifié AVANT de lire le corps (même contrôle que SÉCURITÉ-NETTOYAGE-1, `_shared/auth/appelant.ts`) :
//     compte connecté (JWT vérifié auprès de GoTrue) ou clé de service ; la clé anon seule → 401 ;
//   · SANS dossier : lat + lng (`lon` accepté comme synonyme de `lng`), ou adresse, ou parcel_id, ou commune_insee →
//     l'analyse est renvoyée, RIEN n'est écrit dans `banque_dossiers` (persisted: false) ;
//   · AVEC `dossierId` : le dossier n'est lu / écrit que si l'appelant en est le propriétaire (`user_id`) ou s'il
//     s'agit d'un appel serveur (clé de service). Dossier d'un autre compte → 404 « Dossier not found », comme un
//     dossier inexistant (on ne révèle pas qu'il existe) ;
//   · pré-vol CORS (OPTIONS) et en-têtes CORS sur toutes les réponses (le navigateur ne pouvait pas lire la réponse).
//
// Ce module n'importe ni supabase-js ni Deno : il se teste sous Node (voir banque-risques-1.test.ts).
// =============================================================================
import { reponseNonAutorise, type Appelant } from '../_shared/auth/appelant.ts';
import { corsHeaders } from '../_shared/cors.ts';

/** Corps accepté. `lon` est un synonyme de `lng` (si les deux sont donnés, `lng` l'emporte). */
export type EntreeBanqueRisques = {
  dossierId?: string;
  adresse?: string;
  parcel_id?: string;
  lat?: number;
  lng?: number;
  lon?: number;
  commune_insee?: string; // utilisé seulement SANS dossier (avec dossier : celui du dossier, comme avant)
  rayon_m?: number;     // défaut 1000
  persist?: boolean;    // défaut true ; sans dossier : toujours false
  ttl_seconds?: number; // défaut 86400
  debug?: boolean;      // défaut false
};

/** Lieu de base : la ligne du dossier, ou (sans dossier) le seul code commune fourni par l'appelant. */
export type LieuBase = {
  lat: number | null;
  lng: number | null;
  adresse: string | null;
  commune_insee: string | null;
  parcelle_id: string | null;
};

export type DossierLu = LieuBase & { id: string; user_id?: string | null };

export type ContratLu =
  | {
    ok: true;
    dossierId: string | null;
    /** Valeurs brutes de l'appelant, lues comme avant (`input.lat`, `input.lng`, `input.adresse`, `input.parcel_id`). */
    entree: { lat?: number; lng?: number; adresse?: string; parcel_id?: string };
    commune_insee: string | null;
    persist: boolean;
    rayon_m: number;
    ttlSeconds: number;
    debug: boolean;
  }
  | { ok: false; status: 400; corps: Record<string, unknown> };

export type ParamsAnalyse = {
  dossierId: string | null;
  base: LieuBase;
  origineBase: 'dossier' | 'entree';
  entree: { lat?: number; lng?: number; adresse?: string; parcel_id?: string };
  rayon_m: number;
  ttlSeconds: number;
  debug: boolean;
  /** Sans dossier seulement : si aucun point n'est trouvé, analyse à l'échelle de la commune (code INSEE). */
  communeSeuleAutorisee: boolean;
};

export type ResultatAnalyse =
  | { ok: false; status: number; corps: Record<string, unknown> }
  | { ok: true; risks: unknown; cached: boolean; code_insee: string | null };

export type Dependances = {
  identifier: (req: Request) => Promise<Appelant | null>;
  chargerDossier: (id: string) => Promise<{ dossier: DossierLu | null; erreur?: unknown }>;
  analyser: (p: ParamsAnalyse) => Promise<ResultatAnalyse>;
  enregistrer: (dossierId: string, risks: unknown, commune_insee: string | null) => Promise<{ erreur?: unknown }>;
};

export function reponseJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const nombre = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const texte = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function inseeValide(code: unknown): string | null {
  const s = typeof code === 'string' ? code.trim() : '';
  return /^\d{5}$/.test(s) ? s : null;
}

/** `lng` prioritaire, `lon` en synonyme. */
export function lngDepuisEntree(input: { lng?: unknown; lon?: unknown }): number | undefined {
  return nombre(input?.lng) ?? nombre(input?.lon);
}

export function lireContrat(brut: unknown): ContratLu {
  const input = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const dossierId = (texte(input.dossierId) ?? '').trim();
  const lat = nombre(input.lat);
  const lng = lngDepuisEntree(input);
  const adresse = texte(input.adresse);
  const parcel_id = texte(input.parcel_id);
  const commune_insee = inseeValide(input.commune_insee);

  if (!dossierId) {
    const aPoint = lat !== undefined && lng !== undefined;
    const aAdresse = Boolean(adresse?.trim());
    const aParcelle = Boolean(parcel_id?.trim());
    if (!aPoint && !aAdresse && !aParcelle && !commune_insee) {
      return {
        ok: false,
        status: 400,
        corps: {
          error: 'Localisation manquante : fournir dossierId, ou lat et lng (lon accepté), ou adresse, ou parcel_id, ou commune_insee (5 chiffres).',
        },
      };
    }
  }

  return {
    ok: true,
    dossierId: dossierId || null,
    entree: {
      ...(lat !== undefined ? { lat } : {}),
      ...(lng !== undefined ? { lng } : {}),
      ...(adresse !== undefined ? { adresse } : {}),
      ...(parcel_id !== undefined ? { parcel_id } : {}),
    },
    commune_insee,
    // Sans dossier, rien n'est écrit dans banque_dossiers, quoi que demande l'appelant.
    persist: dossierId ? input.persist !== false : false,
    rayon_m: typeof input.rayon_m === 'number' ? input.rayon_m : 1000,
    ttlSeconds: typeof input.ttl_seconds === 'number' ? input.ttl_seconds : 86400,
    debug: input.debug === true,
  };
}

/** Vrai si l'appelant peut lire / écrire ce dossier : appel serveur (clé de service) ou propriétaire. */
export function peutAccederAuDossier(appelant: Appelant, dossier: Pick<DossierLu, 'user_id'>): boolean {
  if (appelant.type === 'service') return true;
  if (appelant.type !== 'utilisateur') return false;
  const proprietaire = typeof dossier.user_id === 'string' ? dossier.user_id : '';
  return proprietaire !== '' && proprietaire === appelant.userId;
}

export async function traiterBanqueRisques(req: Request, d: Dependances): Promise<Response> {
  try {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return reponseJson({ error: 'POST only' }, 405);

    // Appelant identifié AVANT toute lecture du corps.
    const appelant = await d.identifier(req);
    if (!appelant) return reponseNonAutorise(corsHeaders);

    const contrat = lireContrat(await req.json());
    if (!contrat.ok) return reponseJson(contrat.corps, contrat.status);

    let base: LieuBase;
    if (contrat.dossierId) {
      const { dossier, erreur } = await d.chargerDossier(contrat.dossierId);
      if (!dossier) return reponseJson({ error: 'Dossier not found', details: erreur ?? null }, 404);
      // Dossier d'un autre compte : même réponse qu'un dossier inexistant, sans détail.
      if (!peutAccederAuDossier(appelant, dossier)) return reponseJson({ error: 'Dossier not found' }, 404);
      base = { lat: dossier.lat, lng: dossier.lng, adresse: dossier.adresse, commune_insee: dossier.commune_insee, parcelle_id: dossier.parcelle_id };
    } else {
      base = { lat: null, lng: null, adresse: null, commune_insee: contrat.commune_insee, parcelle_id: null };
    }

    const res = await d.analyser({
      dossierId: contrat.dossierId,
      base,
      origineBase: contrat.dossierId ? 'dossier' : 'entree',
      entree: contrat.entree,
      rayon_m: contrat.rayon_m,
      ttlSeconds: contrat.ttlSeconds,
      debug: contrat.debug,
      communeSeuleAutorisee: !contrat.dossierId,
    });
    if (!res.ok) return reponseJson(res.corps, res.status);

    if (res.cached) {
      return reponseJson({ dossierId: contrat.dossierId, risks: res.risks, cached: true, persisted: false });
    }

    if (contrat.dossierId && contrat.persist) {
      const { erreur } = await d.enregistrer(contrat.dossierId, res.risks, res.code_insee ?? base.commune_insee);
      if (erreur) return reponseJson({ error: 'Persist failed', details: erreur }, 500);
    }

    return reponseJson({
      dossierId: contrat.dossierId,
      risks: res.risks,
      cached: false,
      persisted: Boolean(contrat.dossierId) && contrat.persist,
    });
  } catch (e) {
    return reponseJson({ error: 'Unhandled error', details: String(e) }, 500);
  }
}
