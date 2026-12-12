// src/spaces/copilot/hooks/useRepriseSession.ts
// MISSION-CHAT-1 (manque 2) — branchement React de store/repriseSession.ts (module pur, testé).
// Interrupteur VITE_CHAT_REPRISE_SESSION=actif ; éteint, ces crochets ne lisent ni n'écrivent rien.
// L'utilisateur vient de la session locale de Supabase (getSession : aucun appel réseau) ; sans utilisateur, rien.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  lireBrouillon, lireEtat, noterBrouillon, noterConversation, oublierConversation, propositionReprise,
  repriseSessionActive, texteApresChangement, type PropositionReprise, type Stockage,
} from '../store/repriseSession';

export const REPRISE_SESSION_ACTIVE = repriseSessionActive(import.meta.env as unknown as Record<string, unknown>);

function stockageLocal(): Stockage | null {
  try { return window.localStorage; } catch { return null; }
}

/** Identifiant de l'utilisateur connecté (null tant qu'inconnu, ou interrupteur éteint). Suit connexion / déconnexion. */
export function useUtilisateurCourant(actif: boolean = REPRISE_SESSION_ACTIVE): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!actif) return;
    let vivant = true;
    void supabase.auth.getSession().then(({ data }) => { if (vivant) setId(data.session?.user?.id ?? null); });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => { if (vivant) setId(session?.user?.id ?? null); });
    return () => { vivant = false; data.subscription.unsubscribe(); };
  }, [actif]);
  return actif ? id : null;
}

/** Conserve le texte d'un champ sous `cle` (restauré au montage et à chaque changement de clé). */
export function useBrouillonConserve(cle: string, valeur: string, definir: (texte: string) => void): void {
  const utilisateur = useUtilisateurCourant();
  const cleRestauree = useRef<string | null>(null);
  const valeurCourante = useRef(valeur);
  valeurCourante.current = valeur;
  useEffect(() => {
    if (!utilisateur || cleRestauree.current === cle) return;
    const precedente = cleRestauree.current;
    cleRestauree.current = cle;
    const texte = texteApresChangement(precedente, valeurCourante.current, lireBrouillon(stockageLocal(), utilisateur, cle, Date.now()));
    if (texte !== valeurCourante.current) definir(texte);
  }, [utilisateur, cle, definir]);
  useEffect(() => {
    if (!utilisateur || cleRestauree.current !== cle) return;
    noterBrouillon(stockageLocal(), utilisateur, cle, valeur, Date.now());
  }, [utilisateur, cle, valeur]);
}

/** Note la conversation ouverte, pour la proposer au prochain retour sur l'accueil. */
export function useNoterConversation(conversationId: string | null): void {
  const utilisateur = useUtilisateurCourant();
  useEffect(() => {
    if (utilisateur && conversationId) noterConversation(stockageLocal(), utilisateur, conversationId, Date.now());
  }, [utilisateur, conversationId]);
}

/** Proposition « Reprendre » de l'accueil, et sa fermeture (qui l'oublie). */
export function usePropositionReprise(
  conversations: readonly { id: string; title?: string | null; archived?: boolean | null }[],
  courante: string | null,
): { proposition: PropositionReprise | null; fermer: () => void } {
  const utilisateur = useUtilisateurCourant();
  const [ferme, setFerme] = useState(0);
  const proposition = useMemo(
    () => (utilisateur ? propositionReprise(lireEtat(stockageLocal(), utilisateur, Date.now()), conversations, courante) : null),
    // `ferme` force la relecture après fermeture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [utilisateur, conversations, courante, ferme],
  );
  const fermer = useCallback(() => {
    if (utilisateur) oublierConversation(stockageLocal(), utilisateur, Date.now());
    setFerme((n) => n + 1);
  }, [utilisateur]);
  return { proposition, fermer };
}
