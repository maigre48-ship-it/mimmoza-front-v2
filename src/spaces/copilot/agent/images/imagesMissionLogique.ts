// src/spaces/copilot/agent/images/imagesMissionLogique.ts
// =============================================================================
// IMAGES-MISSION-1 (interface) — ÉTAT DES IMAGES (M14) d'une mission à la carte, pour le rapport de mission.
// Lu sans confiance dans deux sources lisibles sous l'identité de l'utilisateur (RLS) :
//   · la ligne M14 de `agent_mission_modules` (statut facturable, raison, jetons débités / remboursés, forfait) — c'est
//     ELLE qui dit « livré » ou « remboursé » (tenue par les RPC MC-0 et `mission_module_terminer_vues`) ;
//   · le point de reprise `agent_missions.etat.mission_file.modules.M14` (travail du worker, puis vues livrées en
//     définition finale `donnees.images.livrees[].jpeg_path` et vues non livrées avec leur raison).
// « Livré » = vue en DÉFINITION FINALE (décision d'Albé) ; une vue sans chemin JPEG lisible n'est pas affichée.
// Module PUR : aucun réseau, aucune horloge.
// =============================================================================

export const CODE_IMAGES = 'M14';

export const PHRASE_ATTENTE_IMAGES =
  'Rendu en cours sur le poste de production, jusqu’à 7 jours. Les images s’afficheront ici dès qu’elles seront prêtes ; ' +
  'chaque vue non livrée sous 7 jours vous est remboursée automatiquement.';

export interface LigneModuleImages {
  readonly statut: string;
  readonly raison: string | null;
  readonly jetons_rembourses: number;
  readonly jetons_debites: number;
  readonly prix_jetons: number;
}

export interface ImageMissionAffichee { readonly vue: string; readonly libelle: string; readonly chemin: string }
export interface VueNonLivreeAffichee { readonly libelle: string; readonly raison: string }

export type VueImagesMission =
  | { readonly etat: 'absent' }
  | { readonly etat: 'attente'; readonly phrase: string; readonly detail: string | null; readonly progression: number | null }
  | { readonly etat: 'livre'; readonly images: readonly ImageMissionAffichee[]; readonly nonLivrees: readonly VueNonLivreeAffichee[]; readonly jetonsRendus: number }
  | { readonly etat: 'livre_sans_lien' }
  | { readonly etat: 'rembourse'; readonly raison: string; readonly jetons: number }
  | { readonly etat: 'echec'; readonly raison: string };

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown, max = 400): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
const cheminJpeg = (v: unknown): string | null => {
  const c = texte(v);
  return c && !c.includes('..') && /\.jpe?g$/i.test(c) ? c : null;
};
const raisonNette = (r: unknown): string => (typeof r === 'string' ? r : '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'raison non précisée';
const entier = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/** Lecture tolérante d'une ligne `agent_mission_modules` ; null si illisible. */
export function lireLigneImages(brut: unknown): LigneModuleImages | null {
  if (!estObj(brut) || typeof brut.statut !== 'string') return null;
  return {
    statut: brut.statut, raison: typeof brut.raison === 'string' ? brut.raison : null,
    jetons_rembourses: entier(brut.jetons_rembourses), jetons_debites: entier(brut.jetons_debites), prix_jetons: entier(brut.prix_jetons),
  };
}

/** État affiché des images d'une mission. `suivi` = `etat.mission_file.modules.M14` (jsonb, peut manquer). */
export function vueImagesMission(ligne: LigneModuleImages | null, suivi: unknown): VueImagesMission {
  if (!ligne) return { etat: 'absent' };
  const s = estObj(suivi) ? suivi : {};
  const st = ligne.statut;
  if (st === 'livre') {
    const res = estObj(s.resultat) ? s.resultat : {};
    const d = estObj(res.donnees) && estObj(res.donnees.images) ? res.donnees.images : null;
    if (!d || d.qualite !== 'finale' || !Array.isArray(d.livrees)) return { etat: 'livre_sans_lien' };
    const images = d.livrees.filter(estObj).map((x) => ({ vue: String(x.vue ?? ''), libelle: texte(x.libelle, 80) ?? String(x.vue ?? ''), chemin: cheminJpeg(x.jpeg_path) }))
      .filter((x): x is ImageMissionAffichee => x.chemin !== null).slice(0, 6);
    if (!images.length) return { etat: 'livre_sans_lien' };
    const nonLivrees = Array.isArray(d.non_livrees)
      ? d.non_livrees.filter(estObj).map((x) => ({ libelle: texte(x.libelle, 80) ?? String(x.vue ?? 'vue'), raison: raisonNette(x.raison) })).slice(0, 6) : [];
    // Livraison partielle : le reste du forfait n'est pas débité (rendu avec la réservation à la clôture).
    const jetonsRendus = ligne.prix_jetons > ligne.jetons_debites && nonLivrees.length ? ligne.prix_jetons - ligne.jetons_debites : 0;
    return { etat: 'livre', images, nonLivrees, jetonsRendus };
  }
  if (st === 'rembourse' || ((st === 'echec' || st === 'retire' || st === 'annule') && ligne.jetons_rembourses > 0)) {
    return { etat: 'rembourse', raison: raisonNette(ligne.raison), jetons: ligne.jetons_rembourses };
  }
  if (st === 'echec' || st === 'retire' || st === 'annule') return { etat: 'echec', raison: raisonNette(ligne.raison) };
  const t = estObj(s.travail) ? s.travail : null;
  if (st === 'en_cours' && t) {
    const p = t.progression;
    const enFile = t.etat === 'attente_moteur';
    return {
      etat: 'attente', phrase: PHRASE_ATTENTE_IMAGES,
      detail: enFile ? 'En file d’attente : le poste de production n’a pas encore pris le rendu.' : texte(t.libelle, 200),
      progression: !enFile && typeof p === 'number' && Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null,
    };
  }
  return {
    etat: 'attente', phrase: PHRASE_ATTENTE_IMAGES,
    detail: st === 'en_cours' ? 'Préparation du rendu.' : 'Le rendu commencera quand la maquette 3D de la mission sera prête.',
    progression: null,
  };
}

/**
 * IMAGES-FILM-1 (12/12/2026) — RAPPROCHEMENT commande / règlement par vue / livraison d'une mission LIVRÉE, dit en clair :
 * vues commandées, livrées, non livrées ; jetons débités sur le forfait du devis. Tout vient de la ligne M14 et du point
 * de reprise ; rien n'est recalculé (aucun prix ici). Ce qui ne se rapproche pas est SIGNALÉ, jamais corrigé :
 *   · vue livrée dont le fichier n'est pas lisible ici (non affichée par `vueImagesMission`) ;
 *   · débit supérieur au forfait du devis, ou débit entier alors que des vues ne sont pas livrées ;
 *   · montant débité non indiqué.
 * null hors livraison lisible. Pur.
 */
export interface BilanImagesMission { readonly lignes: readonly string[]; readonly alertes: readonly string[] }

const pluriel = (n: number, mot: string): string => `${n.toLocaleString('fr-FR')} ${mot}${n > 1 ? 's' : ''}`;

export function bilanImagesMission(ligne: LigneModuleImages | null, suivi: unknown): BilanImagesMission | null {
  if (!ligne || ligne.statut !== 'livre') return null;
  const s = estObj(suivi) ? suivi : {};
  const res = estObj(s.resultat) ? s.resultat : {};
  const d = estObj(res.donnees) && estObj(res.donnees.images) ? res.donnees.images : null;
  if (!d || !Array.isArray(d.livrees)) return null;
  const livrees = d.livrees.filter(estObj);
  const k = livrees.length;
  const lisibles = livrees.filter((x) => cheminJpeg(x.jpeg_path) !== null).length;
  const m = Array.isArray(d.non_livrees) ? d.non_livrees.filter(estObj).length : 0;
  const n = k + m;
  if (!n) return null;
  const lignes: string[] = [
    `${pluriel(n, 'vue')} commandée${n > 1 ? 's' : ''} : ${k} livrée${k > 1 ? 's' : ''} en définition finale${m ? `, ${m} non livrée${m > 1 ? 's' : ''}` : ''}.`,
  ];
  const alertes: string[] = [];
  const { jetons_debites: debit, prix_jetons: forfait } = ligne;
  if (debit > 0 && forfait > 0) {
    lignes.push(`Règlement : ${pluriel(debit, 'jeton')} débité${debit > 1 ? 's' : ''} sur les ${pluriel(forfait, 'jeton')} du devis${m && forfait > debit ? ` ; ${pluriel(forfait - debit, 'jeton')} non débité${forfait - debit > 1 ? 's' : ''} pour ${m > 1 ? 'les vues non livrées' : 'la vue non livrée'}` : ''}.`);
    if (debit > forfait) alertes.push('Le montant débité dépasse le forfait du devis : ce décompte est à vérifier dans votre historique de consommation.');
    else if (m > 0 && debit === forfait) alertes.push('Des vues ne sont pas livrées alors que le forfait entier apparaît débité : ce décompte est à vérifier dans votre historique de consommation.');
  } else if (debit > 0) {
    lignes.push(`Règlement : ${pluriel(debit, 'jeton')} débité${debit > 1 ? 's' : ''}.`);
  } else {
    lignes.push('Règlement : montant débité non indiqué ici (voir votre historique de consommation).');
  }
  if (lisibles < k) {
    const x = k - lisibles;
    alertes.push(`${x} vue${x > 1 ? 's' : ''} livrée${x > 1 ? 's' : ''} dont le fichier n’est pas lisible ici : ${x > 1 ? 'elles sont affichées' : 'elle est affichée'} dans la conversation de la mission.`);
  }
  return { lignes, alertes };
}

export function titreImagesMission(v: VueImagesMission): string {
  if (v.etat === 'livre' || v.etat === 'livre_sans_lien') return 'Images du projet — prêtes';
  if (v.etat === 'rembourse') return 'Images du projet — remboursées';
  if (v.etat === 'echec') return 'Images du projet — non livrées';
  return 'Images du projet — rendu en cours';
}

/** Section « Images du projet » à sa place dans ce rapport ? Interrupteur du site allumé et mission à la carte. */
export function imagesMissionAffichable(m: { readonly type?: string | null }, actif: boolean): boolean {
  return actif && m.type === 'mission_carte';
}
