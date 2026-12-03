// src/lib/bim/useChiffrageModele.ts — BIM-04 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// Le chiffrage du modèle pour une cible (étude du bilan, ou modèle `mzchat-<conversation>` du chat), À JOUR SANS CLIC :
// relu du stockage à l'ouverture (et quand la cible change), puis chaque chiffrage reçu du Studio (canal du métré) qui
// concerne la cible et dont l'EMPREINTE diffère remplace l'actuel (même empreinte → aucun rendu). Le choix « modèle /
// ratio » est partagé par tous les écrans de l'onglet (bilan, chat, Espace 3D).
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  annoncerChiffrage, chiffrageConcerne, ecouterChiffrage, ecrireModeTravaux, enregistrerChiffrage, envChiffrageParDefaut,
  EVENEMENT_MODE_TRAVAUX, lireChiffragePersistant, lireModeTravaux, type EnveloppeChiffrage, type SourceTravauxChoisie,
  doitRemplacerEnveloppe,
} from './canalChiffrage.ts';
import { coutTravauxDepuisChiffrage, type CoutTravauxModele } from './chiffrageVersBilan.ts';

export interface ChiffrageModele {
  enveloppe: EnveloppeChiffrage | null;
  cout: CoutTravauxModele | null;
  choix: SourceTravauxChoisie;
  choisir(mode: SourceTravauxChoisie): void;
}

interface Etat { cle: string; enveloppe: EnveloppeChiffrage | null; choix: SourceTravauxChoisie }

function lireEtat(etudeId: string | null, architectureId: string | null): Etat {
  const env = envChiffrageParDefaut();
  try { env.canal?.close(); } catch { /* lecture seule */ }
  return {
    cle: `${String(etudeId)}|${String(architectureId)}`,
    enveloppe: etudeId || architectureId ? lireChiffragePersistant({ etudeId, architectureId }, env.stockage) : null,
    choix: lireModeTravaux(etudeId ?? architectureId, env.stockage),
  };
}

export function useChiffrageModele(etudeId: string | null, architectureId: string | null): ChiffrageModele {
  const cle = `${String(etudeId)}|${String(architectureId)}`;
  const cleMode = etudeId ?? architectureId;
  const [etat, setEtat] = useState<Etat>(() => lireEtat(etudeId, architectureId));
  // Cible changée : relecture pendant le rendu (pas d'effet en cascade).
  if (etat.cle !== cle) setEtat(lireEtat(etudeId, architectureId));

  useEffect(() => {
    if (!etudeId && !architectureId) return;
    const env = envChiffrageParDefaut();
    const cible = { etudeId, architectureId };
    const recevoir = (e: EnveloppeChiffrage): void => {
      if (!chiffrageConcerne(e, cible)) return;
      // C2-BIM-CHIFFRAGE-3 : le même chiffrage qui arrive avec son quantitatif remplace aussi l'actuel.
      setEtat((prev) => (prev.cle !== cle || (prev.enveloppe && !doitRemplacerEnveloppe(prev.enveloppe, e)) ? prev : { ...prev, enveloppe: e }));
      if (enregistrerChiffrage(e, cible, env.stockage)) annoncerChiffrage(e);
    };
    const stop = ecouterChiffrage(cible, recevoir, env);
    const surMode = (ev: Event): void => {
      const d = (ev as CustomEvent<{ cle?: string; mode?: string }>).detail;
      if (d?.cle === cleMode && (d.mode === 'ratio' || d.mode === 'modele')) { const mode = d.mode; setEtat((prev) => (prev.choix === mode ? prev : { ...prev, choix: mode })); }
    };
    window.addEventListener(EVENEMENT_MODE_TRAVAUX, surMode);
    return () => { stop(); window.removeEventListener(EVENEMENT_MODE_TRAVAUX, surMode); };
  }, [etudeId, architectureId, cle, cleMode]);

  const enveloppe = etat.enveloppe;
  const empreinte = enveloppe?.chiffrage.empreinte ?? null;
  // Recalcul seulement quand l'empreinte change.
  const cout = useMemo(() => (enveloppe ? coutTravauxDepuisChiffrage(enveloppe.chiffrage) : null), [empreinte]); // eslint-disable-line react-hooks/exhaustive-deps
  const choisir = useCallback((mode: SourceTravauxChoisie) => {
    setEtat((prev) => ({ ...prev, choix: mode }));
    if (cleMode) ecrireModeTravaux(cleMode, mode);
  }, [cleMode]);
  return { enveloppe, cout, choix: etat.choix, choisir };
}
