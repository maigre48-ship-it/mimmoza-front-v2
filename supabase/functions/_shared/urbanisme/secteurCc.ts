// supabase/functions/_shared/urbanisme/secteurCc.ts
// =============================================================
// URBA-SUITE-1 — SECTEUR DE CARTE COMMUNALE lu en production (couche « secteur-cc » de l'API Carto GPU, IGN).
//
// Constat (journaux URBA-RNU-1 § 5 et PARCOURS-INTEGRATION-3 § 5) : gpu-parcelle-v1 n'interrogeait pas la couche
// « secteur-cc ». Avec COPILOT_URBA_RNU allumé, la synthèse de Riguepeu (carte communale 32343_CC_20161219, secteur
// « ZN », TYPESECT 03) disait « aucun secteur renvoyé » et M06 posait une question au lieu de s'arrêter.
//
// Ce module (PUR, `fetch` injecté) :
//   · décide s'il faut lire la couche : interrupteur COPILOT_URBA_RNU allumé (valeur exacte « actif »), commune PAS au
//     RNU, couche zone-urba interrogée et VIDE (une carte communale n'a pas de zone-urba : collecte réelle du 02/12/2026,
//     Riguepeu, `gpu-zone-urba` = 0 objet) ;
//   · construit l'URL EXACTEMENT comme gpu-parcelle-v1/logique.ts (urlCouche) et la collecte du 02/12/2026
//     (scripts/urbanisme/collecter-reel.mjs, urlGpu) : `https://apicarto.ign.fr/api/gpu/secteur-cc?geom=<GeoJSON>` ;
//     la géométrie est le CONTOUR de la parcelle quand il est connu (sinon le point, et c'est dit) ;
//   · lit les propriétés `libelle`, `libelong`, `typesect` (mêmes champs que rejeu.ts, zonageDepuisBrut) ;
//   · rend les champs ajoutés à la réponse de gpu-parcelle-v1, puis à la vue « zonage » du chat (summarizeGpu), que
//     la synthèse lit dans `zonage.data.secteurs_cc` et `zonage.data.interrogation_secteur` (synthese.ts → rnu.ts).
// Interrupteur éteint : aucune requête, aucun champ (les fonctions rendent null / {}).
// =============================================================

/** Même forme que `SecteurCarteCommunale` de rnu.ts (redéclarée ici pour ne rien importer de plus côté chat). */
import { valeurInterrupteur } from "../config/interrupteurs.ts";
export interface SecteurCc { readonly libelle: string | null; readonly libelong: string | null; readonly typesect: string | null }
export type InterrogationSecteur = 'parcelle' | 'point';
export type GeometrieSecteur = { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };

export const COUCHE_SECTEUR_CC = 'secteur-cc';
/** Même interrupteur que la synthèse RNU (rnu.ts, INTERRUPTEUR_URBA_RNU) : sans lui, le secteur ne servirait à rien. */
export const INTERRUPTEUR_SECTEUR_CC = 'COPILOT_URBA_RNU';
export const secteurCcActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_SECTEUR_CC) === 'actif';

/** La couche n'est lue que pour une commune hors RNU dont la couche zone-urba a été interrogée et n'a rien rendu. */
export function doitLireSecteurCc(p: { actif: boolean; auRnu: boolean; zonesInterrogees: boolean; zones: readonly unknown[] | null }): boolean {
  return p.actif && !p.auRnu && p.zonesInterrogees && Array.isArray(p.zones) && p.zones.length === 0;
}

/** URL API Carto GPU de la couche : contour de la parcelle si connu, sinon le point (même construction qu'urlCouche). */
export function urlSecteurCc(base: string, lon: number, lat: number, parcelle: GeometrieSecteur | null): string {
  const geom = parcelle ?? { type: 'Point', coordinates: [lon, lat] };
  return `${base}/${COUCHE_SECTEUR_CC}?geom=${encodeURIComponent(JSON.stringify(geom))}`;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const txt = (v: unknown): string | null => (v === null || v === undefined ? null : (String(v).trim() || null));

/** FeatureCollection brute → secteurs (mêmes champs que rejeu.ts) ; null si la réponse n'a pas de liste « features ». */
export function secteursDepuisReponse(fc: unknown): SecteurCc[] | null {
  const f = obj(fc).features;
  if (!Array.isArray(f)) return null;
  return f.map((x) => obj(obj(x).properties)).map((p) => ({ libelle: txt(p.libelle), libelong: txt(p.libelong), typesect: txt(p.typesect) }));
}

export interface LectureSecteurCc {
  readonly statut: 'lu' | 'echec';
  readonly interrogation: InterrogationSecteur;
  readonly url: string;
  /** null si la couche n'a pas répondu (la synthèse dira alors « secteur non lu, à vérifier en mairie »). */
  readonly secteurs: SecteurCc[] | null;
}

/** Interroge la couche (un seul appel, délai court). Jamais d'exception : un échec rend `statut: 'echec'`. */
export async function lireSecteursCc(p: {
  fetch: typeof fetch; base: string; lon: number; lat: number; parcelle: GeometrieSecteur | null; timeoutMs?: number;
  /** Réparation des libellés doublement encodés (reparerEncodageProfond dans gpu-parcelle-v1). */
  reparer?: (x: unknown) => unknown;
}): Promise<LectureSecteurCc> {
  const interrogation: InterrogationSecteur = p.parcelle ? 'parcelle' : 'point';
  const url = urlSecteurCc(p.base, p.lon, p.lat, p.parcelle);
  try {
    const r = await p.fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(p.timeoutMs ?? 9000) });
    if (!r.ok) return { statut: 'echec', interrogation, url, secteurs: null };
    const brut = await r.json();
    const secteurs = secteursDepuisReponse(p.reparer ? p.reparer(brut) : brut);
    return secteurs ? { statut: 'lu', interrogation, url, secteurs } : { statut: 'echec', interrogation, url, secteurs: null };
  } catch {
    return { statut: 'echec', interrogation, url, secteurs: null };
  }
}

/** Phrase du résumé de gpu-parcelle-v1 (jamais de conclusion sur la constructibilité au-delà du code CNIG). */
export function phraseSecteurCc(l: LectureSecteurCc): string {
  const ou = l.interrogation === 'parcelle' ? 'sur la parcelle' : 'au point seulement (contour de la parcelle non disponible)';
  if (l.statut === 'echec' || !l.secteurs) return 'Couche des secteurs de carte communale non lue faute de réponse : constructibilité à vérifier en mairie.';
  if (!l.secteurs.length) return `Aucun secteur de carte communale publié ${ou}.`;
  return `Carte communale : secteur(s) lu(s) ${ou} : ${l.secteurs.map((s) => `${s.libelle ?? 'sans libellé'} (TYPESECT ${s.typesect ?? 'absent'})`).join(' ; ')}.`;
}

/** Champs ajoutés à la réponse de gpu-parcelle-v1 (interrupteur allumé et couche lue) ; {} sinon. */
export function champsReponseSecteurCc(l: LectureSecteurCc | null): { stats: Record<string, unknown>; items: Record<string, unknown> } {
  if (!l) return { stats: {}, items: {} };
  return {
    stats: { secteur_cc: { statut: l.statut, interrogation: l.interrogation } },
    items: l.secteurs ? { secteurs_cc: l.secteurs } : {},
  };
}

/** Vue « zonage » du chat (summarizeGpu) : secteurs et mode d'interrogation repris s'ils sont présents ; {} sinon. */
export function champsZonageSecteurCc(stats: unknown, items: unknown): { secteurs_cc?: SecteurCc[]; interrogation_secteur?: InterrogationSecteur } {
  const s = obj(items).secteurs_cc;
  if (!Array.isArray(s)) return {};
  const secteurs = s.map(obj).map((p) => ({ libelle: txt(p.libelle), libelong: txt(p.libelong), typesect: txt(p.typesect) }));
  return { secteurs_cc: secteurs, interrogation_secteur: obj(obj(stats).secteur_cc).interrogation === 'parcelle' ? 'parcelle' : 'point' };
}

/** Synthèse : mode d'interrogation du secteur lu dans la vue « zonage » (rejeu et réponses d'avant : « point »). */
export function interrogationDuZonage(zonageData: unknown): InterrogationSecteur {
  return obj(zonageData).interrogation_secteur === 'parcelle' ? 'parcelle' : 'point';
}
