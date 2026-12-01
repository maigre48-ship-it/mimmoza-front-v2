// src/spaces/copilot/workspace/workspace.store.ts
// =============================================================================
// UI-1 (01/12/2026) — WORKSPACE DU CHAT : état partagé et API d'ouverture.
//
//   ouvrirWorkspace({ type, projetId, livrableId })   ← cartes de UI-2, colonne gauche, actions du chat
//   fermerWorkspace()                                ← « Revenir à la conversation », Échap
//   changerAffichageWorkspace('cote' | 'large' | 'plein')
//   enregistrerVueWorkspace(type, Composant)          ← une vue par type de livrable (bilan, document…)
//
// Le contenu « dossier de projet » (3D, terrain, BIM, plans, rendus) est le panneau existant ; les autres types
// s'affichent par la vue enregistrée, sinon par un repli lisible qui le dit (aucune simulation).
// =============================================================================
import { create } from 'zustand';
import type { ComponentType } from 'react';
import {
  affichageApresOuverture, largeurPreferee, normaliserDemande,
  type AffichageWorkspace, type DemandeWorkspace, type TypeWorkspace,
} from './workspaceLogique';

export type { AffichageWorkspace, DemandeWorkspace, TypeWorkspace } from './workspaceLogique';

/** Ancienne clé de l'Espace 3D : lue pour la largeur préférée seulement (le workspace part toujours fermé). */
const CLE_LARGEUR = 'mzia.atelier3d.fenetre';

interface EtatWorkspace {
  affichage: AffichageWorkspace;
  demande: DemandeWorkspace | null;
  /** Change à chaque ouverture (une même demande répétée rejoue l'étape). */
  jeton: number;
  /** Change quand une vue est enregistrée (rendu du registre). */
  versionVues: number;
}

export const useWorkspaceStore = create<EtatWorkspace>(() => ({
  affichage: 'ferme',
  demande: null,
  jeton: 0,
  versionVues: 0,
}));

const petitEcran = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 900px)').matches);

function memoriserLargeur(a: AffichageWorkspace): void {
  if (a !== 'cote' && a !== 'large') return;
  try { window.localStorage.setItem(CLE_LARGEUR, a === 'large' ? 'large' : 'ouvert'); } catch { /* stockage indisponible */ }
}

function largeurMemorisee(): 'cote' | 'large' {
  try { return largeurPreferee(window.localStorage.getItem(CLE_LARGEUR)); } catch { return 'cote'; }
}

/**
 * Ouvre le workspace sur un livrable. Renvoie false si la demande est invalide (type inconnu…).
 * Sans `affichage`, garde l'affichage courant s'il est ouvert, sinon reprend la largeur préférée.
 */
export function ouvrirWorkspace(demande: DemandeWorkspace): boolean {
  const d = normaliserDemande(demande);
  if (!d) return false;
  useWorkspaceStore.setState((s) => {
    const voulu = d.affichage ?? (s.affichage === 'ferme' ? largeurMemorisee() : undefined);
    const affichage = affichageApresOuverture(s.affichage, voulu, petitEcran());
    memoriserLargeur(affichage);
    return { affichage, demande: d, jeton: s.jeton + 1 };
  });
  return true;
}

/** Ferme le workspace (le contenu reste monté et caché : rien n'est perdu). */
export function fermerWorkspace(): void {
  useWorkspaceStore.setState({ affichage: 'ferme' });
}

export function changerAffichageWorkspace(affichage: AffichageWorkspace): void {
  memoriserLargeur(affichage);
  useWorkspaceStore.setState((s) => ({
    affichage,
    // Ouvrir sans demande : le dossier du projet (comportement historique de « Espace 3D »).
    demande: affichage !== 'ferme' && !s.demande ? { type: 'projet3d' } : s.demande,
  }));
}

/* ------------------------------ Registre des vues ------------------------------ */

export interface ProprietesVueWorkspace {
  demande: DemandeWorkspace;
  conversationId: string | null;
  /** Envoie un message dans la conversation (ex. « Recalcule le bilan avec… »). */
  onSend: (texte: string) => void;
  isStreaming: boolean;
  fermer: () => void;
}

const vues = new Map<TypeWorkspace, ComponentType<ProprietesVueWorkspace>>();

/** Enregistre la vue d'un type de livrable ; renvoie la fonction de retrait. */
export function enregistrerVueWorkspace(type: TypeWorkspace, composant: ComponentType<ProprietesVueWorkspace>): () => void {
  vues.set(type, composant);
  useWorkspaceStore.setState((s) => ({ versionVues: s.versionVues + 1 }));
  return () => {
    if (vues.get(type) === composant) vues.delete(type);
    useWorkspaceStore.setState((s) => ({ versionVues: s.versionVues + 1 }));
  };
}

export function vueWorkspace(type: TypeWorkspace): ComponentType<ProprietesVueWorkspace> | null {
  return vues.get(type) ?? null;
}
