// src/spaces/banque/OuvrirDansEspaceBanque.tsx
// =============================================================================
// BANQUE-ESPACE-1 — bouton « Ouvrir dans l'espace Banque » sous les documents du projet (chat).
// Rendu SEULEMENT si VITE_ESPACE_BANQUE=actif (voir DocumentsProjet.tsx) : éteint, rien ne change.
// Recopie les données du projet dans un dossier de l'espace Banque (navigateur seulement, aucun
// envoi au serveur) puis ouvre sa fiche opération. Même conversation → même dossier (mis à jour).
// =============================================================================
import { useNavigate } from "react-router-dom";
import type { DonneesProjet } from "../copilot/rendu/export/donneesProjet";
import { dossierEspaceBanqueDepuisProjet, fusionnerDossierDepuisChat, projetTransmissibleBanque } from "./depuisProjetChat";
import { readBanqueSnapshot, trouverDossier, upsertDossier } from "./store/banqueSnapshot.store";

export function OuvrirDansEspaceBanque({ donnees, cleProjet }: { readonly donnees: DonneesProjet; readonly cleProjet: string }) {
  const navigate = useNavigate();
  if (!projetTransmissibleBanque(donnees)) return null;
  const ouvrir = () => {
    const neuf = dossierEspaceBanqueDepuisProjet(donnees, { cleProjet, maintenant: new Date().toISOString() });
    const dossier = fusionnerDossierDepuisChat(trouverDossier(readBanqueSnapshot(), neuf.id), neuf);
    upsertDossier(dossier);
    navigate(`/banque/dossier/${dossier.id}`);
  };
  return (
    <button type="button" onClick={ouvrir}
      title="Recopie le bilan du projet dans un dossier de l'espace Banque (analyse crédit, risques, comité), dans votre navigateur">
      Ouvrir dans l'espace Banque
    </button>
  );
}

export default OuvrirDansEspaceBanque;
