// src/spaces/promoteur/bilan-promoteur/useEtudeBilanEnBase.ts
// =============================================================================
// BILAN-BASE-1 — branchement de etudesBilanBase.ts sur la page « Bilan promoteur » : client Supabase, userStorage,
// compte courant, minuterie d'envoi.
//
// Interrupteur VITE_BILAN_ETUDES_EN_BASE ÉTEINT (défaut) : chaque effet sort à sa première ligne (`if (!synchro)
// return;`), aucune requête, aucune écriture, aucune protection de purge ; `rechargement` reste 0, donc l'hydratation
// de la page ne se relance jamais : la page se comporte exactement comme avant.
// =============================================================================
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getCurrentUserId } from '@/lib/auth/currentUser';
import { baseKeyIfOwnedByCurrentUser, enregistrerProtectionPurge, userStorage } from '@/lib/storage/userScopedStorage';
import {
  DELAI_ENVOI_BASE_MS, PREFIXE_FONDS_PROPRES, PREFIXE_HYPOTHESES, PREFIXE_PRIX_FONCIER, PREFIXE_REPERE, PREFIXE_SAUVEGARDE,
  demarrerEtudesBilanSiActif, lireEtudeLocale,
  type ClientEtudesBilan, type EtatEtudeBilan, type ResultatReprise, type StockageEtudes, type SynchroEtudesBilan,
} from './etudesBilanBase.ts';

const stockageNavigateur: StockageEtudes = {
  getItem: (c) => userStorage.getItem(c),
  setItem: (c, v) => userStorage.setItem(c, v),
  removeItem: (c) => userStorage.removeItem(c),
  cles: () => {
    try {
      return Object.keys(localStorage).map((k) => baseKeyIfOwnedByCurrentUser(k)).filter((k): k is string => k !== null);
    } catch {
      return [];
    }
  },
};

/** Interrupteur allumé : les études du bilan (prix du foncier compris, BILAN-BASE-2) ne sont plus effacées du navigateur à la déconnexion. */
const protegerEtudesBilan = (cle: string): boolean =>
  cle.startsWith(PREFIXE_HYPOTHESES) || cle.startsWith(PREFIXE_FONDS_PROPRES) || cle.startsWith(PREFIXE_PRIX_FONCIER)
  || cle.startsWith(PREFIXE_REPERE) || cle.startsWith(PREFIXE_SAUVEGARDE);

export type EtudeBilanEnBase = {
  actif: boolean;
  etat: EtatEtudeBilan | null;
  /** Incrémenté quand la version de la base a été recopiée dans le navigateur : la page relit son stockage. */
  rechargement: number;
  /** Études trouvées seulement dans ce navigateur, proposées à l'envoi (null : rien à proposer). */
  proposition: string[] | null;
  dernierEnvoiReprise: ResultatReprise | null;
  envoyerReprise: () => void;
  masquerReprise: () => void;
  garderBase: () => void;
  garderNavigateur: () => void;
};

export function useEtudeBilanEnBase(studyId: string | null, ass: unknown, fondsPropresSaisis: number | null): EtudeBilanEnBase {
  const synchro = useMemo<SynchroEtudesBilan | null>(() => {
    const userId = getCurrentUserId();
    return demarrerEtudesBilanSiActif(userId ? { client: supabase as unknown as ClientEtudesBilan, stockage: stockageNavigateur, userId } : null);
  }, []);
  const [etat, setEtat] = useState<EtatEtudeBilan | null>(null);
  const [rechargement, setRechargement] = useState(0);
  const [proposition, setProposition] = useState<string[] | null>(null);
  const [dernierEnvoiReprise, setDernierEnvoiReprise] = useState<ResultatReprise | null>(null);
  const jeton = useRef(0);
  const etatRef = useRef<EtatEtudeBilan | null>(null);

  // Chargement : le navigateur est relu AVANT que la page n'y écrive (effet de mise en page, avant ses effets passifs).
  useLayoutEffect(() => {
    if (!synchro) return;
    const n = ++jeton.current;
    if (!studyId) return;
    const avant = lireEtudeLocale(stockageNavigateur, studyId);
    void synchro.charger(studyId, avant).then((r) => {
      if (jeton.current !== n) return;
      etatRef.current = r.etat;
      setEtat(r.etat);
      if (r.appliquee) setRechargement((x) => x + 1);
    });
  }, [synchro, studyId]);

  // Reprise douce : proposée une fois par ouverture de la page (« Plus tard » la masque jusqu'au prochain chargement).
  useEffect(() => {
    if (!synchro) return;
    enregistrerProtectionPurge(protegerEtudesBilan);
    let vivant = true;
    void synchro.propositionReprise().then((ids) => { if (vivant) setProposition(ids.length ? ids : null); });
    return () => { vivant = false; };
  }, [synchro]);

  // Écriture : la page a écrit le navigateur ; la base suit après DELAI_ENVOI_BASE_MS sans nouvelle saisie.
  // Relancée par une saisie ou un changement de révision, jamais par un échec seul (pas de boucle de requêtes).
  const cleEnvoi = etat?.statut === 'synchro' ? `synchro:${etat.revision ?? 'nouvelle'}` : (etat?.statut ?? 'aucun');
  useEffect(() => {
    if (!synchro) return;
    if (!studyId || !cleEnvoi.startsWith('synchro:')) return;
    const n = jeton.current;
    const t = setTimeout(() => {
      const courant = etatRef.current;
      if (!courant || courant.statut !== 'synchro') return;
      void synchro.envoyer(studyId, courant).then((e) => {
        if (jeton.current !== n || e === courant) return;
        etatRef.current = e;
        setEtat(e);
      });
    }, DELAI_ENVOI_BASE_MS);
    return () => clearTimeout(t);
  }, [synchro, studyId, cleEnvoi, ass, fondsPropresSaisis]);

  const poserEtat = useCallback((e: EtatEtudeBilan) => { etatRef.current = e; setEtat(e); }, []);

  const envoyerReprise = useCallback(() => {
    if (!synchro || !proposition) return;
    void synchro.envoyerReprise(proposition).then((r) => {
      setDernierEnvoiReprise(r);
      setProposition(r.erreurs.length ? proposition.filter((e) => !r.envoyees.includes(e) && !r.dejaEnBase.includes(e)) : null);
      if (studyId && r.envoyees.includes(studyId)) {
        const n = ++jeton.current;
        void synchro.charger(studyId, lireEtudeLocale(stockageNavigateur, studyId)).then((c) => { if (jeton.current === n) poserEtat(c.etat); });
      }
    });
  }, [synchro, proposition, studyId, poserEtat]);

  const masquerReprise = useCallback(() => setProposition(null), []);

  const garderBase = useCallback(() => {
    if (!synchro || !studyId || etat?.statut !== 'conflit') return;
    void synchro.garderBase(studyId, etat.distante).then((r) => { poserEtat(r.etat); if (r.appliquee) setRechargement((x) => x + 1); });
  }, [synchro, studyId, etat, poserEtat]);

  const garderNavigateur = useCallback(() => {
    if (!synchro || !studyId || etat?.statut !== 'conflit') return;
    void synchro.garderNavigateur(studyId, etat.distante).then(poserEtat);
  }, [synchro, studyId, etat, poserEtat]);

  return { actif: synchro !== null, etat, rechargement, proposition, dernierEnvoiReprise, envoyerReprise, masquerReprise, garderBase, garderNavigateur };
}
