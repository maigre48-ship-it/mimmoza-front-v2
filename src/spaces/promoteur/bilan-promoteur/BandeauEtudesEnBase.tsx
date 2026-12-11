// src/spaces/promoteur/bilan-promoteur/BandeauEtudesEnBase.tsx
// BILAN-BASE-1 — bandeau de la page « Bilan promoteur » quand VITE_BILAN_ETUDES_EN_BASE=1 (jamais rendu sinon) :
// reprise douce des études du navigateur, conflit entre deux appareils, base injoignable.
import React from 'react';
import type { EtudeBilanEnBase } from './useEtudeBilanEnBase.ts';

const boite: React.CSSProperties = { border: '1px solid #f59e0b', background: '#fffbeb', borderRadius: 10, padding: '10px 14px', margin: '0 0 12px', fontSize: 13, color: '#78350f' };
const discret: React.CSSProperties = { fontSize: 12, color: '#64748b', margin: '0 0 8px' };
const bouton: React.CSSProperties = { marginRight: 8, marginTop: 6, padding: '4px 10px', borderRadius: 6, border: '1px solid #d97706', background: '#fff', cursor: 'pointer', fontSize: 12 };

export const TEXTE_PROPOSITION_REPRISE = (n: number): string =>
  `${n} étude${n > 1 ? 's' : ''} de bilan ${n > 1 ? 'sont enregistrées' : 'est enregistrée'} seulement dans ce navigateur. Les envoyer en base pour les retrouver sur un autre ordinateur ? Rien n'est effacé de ce navigateur.`;
export const TEXTE_CONFLIT = "Cette étude a été modifiée sur un autre appareil et dans ce navigateur. Rien n'a été écrasé : choisissez la version à garder (l'autre reste sauvegardée dans ce navigateur).";
export const TEXTE_BASE_INJOIGNABLE = 'Base injoignable : étude lue et enregistrée dans ce navigateur seulement.';
export const TEXTE_ETUDE_LOCALE = 'Étude enregistrée seulement dans ce navigateur.';

export function BandeauEtudesEnBase({ e }: { e: EtudeBilanEnBase }): React.ReactElement | null {
  if (!e.actif) return null;
  const etat = e.etat;
  return (
    <>
      {e.proposition && e.proposition.length > 0 && (
        <div style={boite} role="status">
          {TEXTE_PROPOSITION_REPRISE(e.proposition.length)}
          <div>
            <button type="button" style={bouton} onClick={e.envoyerReprise}>Envoyer en base</button>
            <button type="button" style={bouton} onClick={e.masquerReprise}>Plus tard</button>
          </div>
        </div>
      )}
      {e.dernierEnvoiReprise && e.dernierEnvoiReprise.erreurs.length > 0 && (
        <div style={boite} role="alert">Envoi en base incomplet ({e.dernierEnvoiReprise.erreurs[0]}) : les études restent dans ce navigateur.</div>
      )}
      {etat?.statut === 'conflit' && (
        <div style={boite} role="alert">
          {TEXTE_CONFLIT}
          <div>
            <button type="button" style={bouton} onClick={e.garderBase}>Garder la version en base (révision {etat.distante.revision})</button>
            <button type="button" style={bouton} onClick={e.garderNavigateur}>Garder celle de ce navigateur</button>
          </div>
        </div>
      )}
      {etat?.statut === 'erreur' && <div style={discret}>{TEXTE_BASE_INJOIGNABLE}</div>}
      {etat?.statut === 'locale' && !(e.proposition && e.proposition.length > 0) && <div style={discret}>{TEXTE_ETUDE_LOCALE}</div>}
      {etat?.statut === 'synchro' && etat.echecEnvoi && <div style={discret}>Envoi en base en attente ({etat.echecEnvoi}) : la saisie est gardée dans ce navigateur.</div>}
    </>
  );
}
