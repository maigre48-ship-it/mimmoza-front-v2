// src/spaces/copilot/hooks/useRepriseSession.ts
// MISSION-CHAT-1 (manque 2) — branchement React de store/repriseSession.ts (module pur, testé).
// Interrupteur VITE_CHAT_REPRISE_SESSION=actif ; éteint, ces crochets ne lisent ni n'écrivent rien.
// L'utilisateur vient de la session locale de Supabase (getSession : aucun appel réseau) ; sans utilisateur, rien.
// MISSION-CHAT-3 (confidentialité) : à chaque session reconnue, l'enregistrement d'un autre compte (ou de personne) est
// retiré du navigateur ; quand le compte change dans une page restée ouverte (autre onglet), le texte du champ et la
// conversation ouverte, qui appartenaient à l'ancien compte, ne sont ni gardés ni enregistrés sous le nouveau.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  dunAutreCompte, lireBrouillon, lireEtat, noterBrouillon, noterConversation, oublierConversation, propositionReprise,
  purgerSiEtranger, repriseSessionActive, texteApresChangement, type PropositionReprise, type Stockage,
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
    const reconnu = (u: string | null) => { purgerSiEtranger(stockageLocal(), u, Date.now()); if (vivant) setId(u); };
    void supabase.auth.getSession().then(({ data }) => reconnu(data.session?.user?.id ?? null)).catch(() => { /* session illisible : rien */ });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => reconnu(session?.user?.id ?? null));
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
  // MISSION-CHAT-3 : compte à qui appartient le texte du champ ; `sauter` = ne pas enregistrer, dans la passe où une
  // restauration vient d'être demandée, l'ancienne valeur du champ (elle écrasait un instant le brouillon stocké).
  const proprietaire = useRef<string | null>(null);
  const sauter = useRef(false);
  useEffect(() => {
    const etranger = dunAutreCompte(proprietaire.current, utilisateur);
    if (!utilisateur) {
      // Déconnexion (ici ou dans un autre onglet) : le texte affiché appartenait au compte précédent.
      if (etranger) { proprietaire.current = null; cleRestauree.current = null; if (valeurCourante.current) definir(''); }
      return;
    }
    if (!etranger && cleRestauree.current === cle) return;
    // Autre compte reconnu dans la même page : on repart comme à un montage, champ vide (jamais le texte de l'autre).
    const precedente = etranger ? null : cleRestauree.current;
    const base = etranger ? '' : valeurCourante.current;
    proprietaire.current = utilisateur;
    cleRestauree.current = cle;
    const texte = texteApresChangement(precedente, base, lireBrouillon(stockageLocal(), utilisateur, cle, Date.now()));
    if (texte !== valeurCourante.current) { sauter.current = true; definir(texte); }
  }, [utilisateur, cle, definir]);
  useEffect(() => {
    if (!utilisateur || cleRestauree.current !== cle || proprietaire.current !== utilisateur) return;
    if (sauter.current) { sauter.current = false; return; }
    noterBrouillon(stockageLocal(), utilisateur, cle, valeur, Date.now());
  }, [utilisateur, cle, valeur]);
}

/** Note la conversation ouverte, pour la proposer au prochain retour sur l'accueil. */
export function useNoterConversation(conversationId: string | null): void {
  const utilisateur = useUtilisateurCourant();
  // MISSION-CHAT-3 : une conversation déjà ouverte au moment où le compte change (autre onglet) appartient à l'ancien
  // compte : elle n'est pas notée sous le nouveau.
  const proprietaire = useRef<string | null>(null);
  const vue = useRef<string | null>(null);
  const heritee = useRef<string | null>(null);
  useEffect(() => {
    if (!utilisateur) return;
    if (dunAutreCompte(proprietaire.current, utilisateur)) heritee.current = vue.current;
    proprietaire.current = utilisateur;
    vue.current = conversationId;
    if (!conversationId || conversationId === heritee.current) return;
    heritee.current = null;
    noterConversation(stockageLocal(), utilisateur, conversationId, Date.now());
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
