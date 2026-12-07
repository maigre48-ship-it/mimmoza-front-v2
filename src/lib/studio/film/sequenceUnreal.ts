// src/lib/studio/film/sequenceUnreal.ts
// =============================================================================
// FILM-1 (03/12/2026) — FICHIER DE SÉQUENCE pour la machine de rendu (format « mimmoza.sequence-film » v1).
//
// Un plan du scénario = un plan (shot) de la séquence : intervalle d'images [image_debut, image_fin[ à 30 images/s,
// poses de caméra converties dans le repère du moteur de rendu (centimètres) :
//     X = 100·x, Y = −100·y, Z = 100·z  (même convention que le Studio pour un plan (x, y) — `interieurs.json`)
//     lacet (yaw) = atan2(ΔY, ΔX), tangage (pitch) = atan2(ΔZ, distance au sol), roulis (roll) = 0 (horizon droit).
// Un plan `calcul: 'studio'` part SANS poses : la machine de rendu les place sur le projet publié.
// Végétation IMMOBILE (exigence produit) : `vegetation.vent = false` et consignes explicites ; `verifierSequence`
// refuse toute séquence qui l'oublie. Photoréalisme : éléments omis et plans retirés portés tels quels.
// Pur, déterministe (empreinte FNV-1a de la forme canonique).
// =============================================================================
import type { ScenarioFilm, SujetPlan } from '../scenarioFilm.ts';
import type { AngleCamera, Vec3 } from './camerasMaquette.ts';
import type { ElementOmisFilm, PlanRetire } from './photorealismeFilm.ts';
import { DUREE_FILM_PRODUIT_MAX_S, DUREE_FILM_PRODUIT_MIN_S, lieuDuSujet, type LieuPlan } from './reglesFilm.ts';

export const FORMAT_SEQUENCE = 'mimmoza.sequence-film';
export const VERSION_SEQUENCE = 1;
export const IMAGES_PAR_SECONDE = 30;
export const MENTION_FILM = 'Images de synthèse non contractuelles';
export const CONSIGNES_VEGETATION: readonly string[] = [
  'aucun vent : intensité du vent à 0 sur toute la séquence',
  'aucune animation de feuillage, d’herbe ni de branches',
  'végétation figée à la même pose sur toutes les images',
];

export interface CleCamera { image: number; position_cm: Vec3; rotation_deg: { roll: 0; pitch: number; yaw: number } }

export interface PlanSequence {
  id: string;
  rang: number;
  sujet: SujetPlan;
  lieu: LieuPlan;
  mouvement: string;
  prompt: string;
  duree_s: number;
  image_debut: number;
  /** Exclusive. */
  image_fin: number;
  transition_entree: 'coupe' | 'fondu';
  texte_ecran: string | null;
  calcul: 'maquette' | 'studio';
  focale_mm: number;
  cles: CleCamera[];
  notes: string[];
}

export interface SequenceFilm {
  format: typeof FORMAT_SEQUENCE;
  version: typeof VERSION_SEQUENCE;
  titre: string;
  scenario_empreinte: string | null;
  projet_empreinte: string | null;
  images_par_seconde: number;
  images_total: number;
  duree_s: number;
  cadre: ScenarioFilm['format'];
  /** 9:16 et 1:1 : recadrage central d'un rendu 16:9 (comme le montage du Studio). */
  recadrage: 'aucun' | 'central';
  ambiance: ScenarioFilm['ambiance'];
  musique: ScenarioFilm['musique']['ambiance'];
  voix_off: string | null;
  repere: string;
  vegetation: { vent: false; consignes: string[] };
  photorealisme: { regle: string; verifie: boolean; elements_omis: ElementOmisFilm[]; plans_retires: PlanRetire[] };
  mentions: string[];
  plans: PlanSequence[];
  empreinte: string;
}

const r2 = (x: number): number => Math.round(x * 100) / 100;
const deg = (r: number): number => r2((r * 180) / Math.PI);

/** Pose du repère du terrain (m) → clé du moteur de rendu (cm, degrés). */
export function poseVersMoteur(position: Vec3, cible: Vec3): { position_cm: Vec3; rotation_deg: { roll: 0; pitch: number; yaw: number } } {
  const P: Vec3 = [r2(100 * position[0]), r2(-100 * position[1]), r2(100 * position[2])];
  const C: Vec3 = [100 * cible[0], -100 * cible[1], 100 * cible[2]];
  const dx = C[0] - P[0]; const dy = C[1] - P[1]; const dz = C[2] - P[2];
  return { position_cm: P, rotation_deg: { roll: 0, pitch: deg(Math.atan2(dz, Math.hypot(dx, dy))), yaw: deg(Math.atan2(dy, dx)) } };
}

function empreinte(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `sq1-${h.toString(16).padStart(8, '0')}`;
}

export interface EntreeSequence {
  scenario: ScenarioFilm;
  angles: readonly AngleCamera[];
  scenarioEmpreinte?: string | null;
  photorealisme?: { verifie: boolean; elements_omis: ElementOmisFilm[]; plans_retires: PlanRetire[] };
}

export function exporterSequence(e: EntreeSequence): SequenceFilm {
  const s = e.scenario;
  let image = 0;
  const plans = s.plans.map((p, i): PlanSequence => {
    const a = e.angles.find((x) => x.planId === p.id);
    const n = Math.round(p.duree_s * IMAGES_PAR_SECONDE);
    const debut = image; image += n;
    const cles: CleCamera[] = a && a.calcul === 'maquette'
      ? a.poses.map((q) => ({ image: debut + Math.min(n - 1, Math.round(q.t * (n - 1))), ...poseVersMoteur(q.position, q.cible) }))
      : [];
    return {
      id: p.id, rang: i + 1, sujet: p.sujet, lieu: lieuDuSujet(p.sujet), mouvement: p.mouvement, prompt: p.prompt, duree_s: p.duree_s,
      image_debut: debut, image_fin: image, transition_entree: i === 0 ? 'coupe' : p.transition ?? 'fondu', texte_ecran: p.texte_ecran ?? null,
      calcul: a?.calcul ?? 'studio', focale_mm: a?.focale_mm ?? 0, cles, notes: a ? [...a.notes] : ['angle non calculé : placé par le Studio'],
    };
  });
  const sansEmpreinte: Omit<SequenceFilm, 'empreinte'> = {
    format: FORMAT_SEQUENCE, version: VERSION_SEQUENCE, titre: s.titre, scenario_empreinte: e.scenarioEmpreinte ?? null, projet_empreinte: s.empreinte_projet ?? null,
    images_par_seconde: IMAGES_PAR_SECONDE, images_total: image, duree_s: r2(image / IMAGES_PAR_SECONDE), cadre: s.format, recadrage: s.format === '16:9' ? 'aucun' : 'central',
    ambiance: s.ambiance, musique: s.musique.ambiance, voix_off: s.voix_off?.texte ?? null,
    repere: 'centimètres ; X = 100·x, Y = −100·y, Z = 100·z du terrain du dessin ; roulis nul',
    vegetation: { vent: false, consignes: [...CONSIGNES_VEGETATION] },
    photorealisme: {
      regle: 'photoréaliste ou rien : un élément sans rendu photoréaliste certifié est omis et signalé',
      verifie: e.photorealisme?.verifie ?? false, elements_omis: e.photorealisme?.elements_omis ?? [], plans_retires: e.photorealisme?.plans_retires ?? [],
    },
    mentions: [MENTION_FILM], plans,
  };
  return { ...sansEmpreinte, empreinte: empreinte(JSON.stringify(sansEmpreinte)) };
}

/** Contrôle d'une séquence (lue d'un fichier ou produite ici) avant de la confier au rendu. Liste vide = utilisable. */
export function verifierSequence(q: SequenceFilm): string[] {
  const err: string[] = [];
  if (q.format !== FORMAT_SEQUENCE || q.version !== VERSION_SEQUENCE) err.push('format de séquence inconnu');
  if (q.vegetation?.vent !== false) err.push('la végétation doit rester immobile (vent coupé)');
  if (q.duree_s < DUREE_FILM_PRODUIT_MIN_S || q.duree_s > DUREE_FILM_PRODUIT_MAX_S) err.push(`durée ${q.duree_s} s hors de ${DUREE_FILM_PRODUIT_MIN_S} s à ${DUREE_FILM_PRODUIT_MAX_S} s`);
  let attendu = 0;
  for (const p of q.plans) {
    if (p.image_debut !== attendu) err.push(`plan ${p.rang} : images non contiguës (${p.image_debut} au lieu de ${attendu})`);
    if (p.image_fin <= p.image_debut) err.push(`plan ${p.rang} : aucune image`);
    if (p.calcul === 'maquette' && p.cles.length < 2) err.push(`plan ${p.rang} : poses de caméra manquantes`);
    for (const c of p.cles) {
      if (c.image < p.image_debut || c.image >= p.image_fin) err.push(`plan ${p.rang} : clé hors du plan (image ${c.image})`);
      if (c.rotation_deg.roll !== 0) err.push(`plan ${p.rang} : roulis non nul`);
    }
    attendu = p.image_fin;
  }
  if (attendu !== q.images_total) err.push(`total d’images incohérent (${attendu} ≠ ${q.images_total})`);
  return err;
}
