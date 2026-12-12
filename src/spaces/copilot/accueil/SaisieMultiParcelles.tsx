// src/spaces/copilot/accueil/SaisieMultiParcelles.tsx
// MULTI-PARCELLES-1 — « Plusieurs parcelles » sur l'accueil de MimmozIA : saisie de plusieurs références cadastrales,
// récapitulatif local (parcelles lues, doublons, illisibles), puis pré-remplissage de la demande de mission. Le
// récapitulatif complet (surface totale, contiguïté lue au cadastre, réserves) est affiché par le serveur AVANT le devis.
// Rendu seulement si VITE_MISSION_MULTI_PARCELLES=actif (MimmozIAPage).
import { useMemo, useState } from 'react';
import { Layers, X } from 'lucide-react';
import { MAX_PARCELLES_SAISIE, analyserSaisie, demandeMissionParcelles, libelleParcelle, messagesSaisie } from './multiParcellesLogique';

export function SaisieMultiParcelles({ onPreparer }: { onPreparer: (demande: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState('');
  const analyse = useMemo(() => analyserSaisie(texte), [texte]);
  const messages = messagesSaisie(analyse);

  if (!ouvert) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', margin: '0 auto 12px' }}>
        {/* UI-CAPTURES-1 : .mzia-chip borne la largeur à 220 px (pastilles de pièces jointes) → le libellé passait sur deux lignes. */}
        <button type="button" className="mzia-chip" style={{ maxWidth: '100%', cursor: 'pointer' }} onClick={() => setOuvert(true)}>
          <Layers size={14} aria-hidden="true" style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
          Mission sur plusieurs parcelles (unité foncière)
        </button>
      </div>
    );
  }
  return (
    <div role="region" aria-label="Mission sur plusieurs parcelles"
      style={{ margin: '0 auto 12px', width: '100%', maxWidth: 720, boxSizing: 'border-box', padding: 12, borderRadius: 12, background: 'rgba(15,23,42,.05)', textAlign: 'left' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Layers size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
        <strong style={{ flex: 1 }}>Mission sur plusieurs parcelles</strong>
        <button type="button" className="mzia-chip__x" onClick={() => setOuvert(false)} title="Fermer" aria-label="Fermer la saisie de plusieurs parcelles">
          <X size={12} aria-hidden="true" />
        </button>
      </div>
      <label htmlFor="mzia-multi-parcelles" style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>
        Références cadastrales (14 caractères), une par ligne — de 2 à {MAX_PARCELLES_SAISIE} parcelles
      </label>
      <textarea id="mzia-multi-parcelles" value={texte} onChange={(e) => setTexte(e.target.value)} rows={4}
        placeholder={'64065000AI0002\n64065000AI0003'} spellCheck={false} autoCapitalize="characters" autoCorrect="off"
        aria-describedby="mzia-multi-parcelles-aide" aria-invalid={analyse.illisibles.length > 0 || analyse.enTrop > 0}
        style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'ui-monospace, monospace', fontSize: 13, padding: 8, borderRadius: 8, border: '1px solid rgba(15,23,42,.2)' }} />

      {analyse.parcelles.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Parcelles choisies ({analyse.parcelles.length})</div>
          {/* listStyle explicite : la remise à zéro globale du site retire les numéros des listes. */}
          <ol style={{ margin: '4px 0 0', paddingLeft: 24, fontSize: 13, listStyle: 'decimal' }}>
            {analyse.parcelles.map((p) => (
              <li key={p.idu}><code>{p.idu}</code> — {libelleParcelle(p)}</li>
            ))}
          </ol>
        </div>
      )}
      {messages.map((m) => (
        <p key={m} role={analyse.pret ? undefined : 'alert'} style={{ margin: '6px 0 0', fontSize: 13, color: analyse.pret ? undefined : '#b91c1c' }}>{m}</p>
      ))}
      <p id="mzia-multi-parcelles-aide" style={{ margin: '8px 0 0', fontSize: 12, opacity: 0.75 }}>
        Avant le devis, MimmozIA lit ces parcelles au cadastre et affiche leur surface totale et leur contiguïté. Le
        propriétaire n’est pas vérifié : à valider par un professionnel.
      </p>
      <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
        {/* Bouton inactif visiblement inactif (il avait le même aspect qu'actif). animation: 'none' — l'animation
            d'apparition de .mzia-chip fige l'opacité à 1 et masquerait l'état inactif. */}
        <button type="button" className="mzia-chip" disabled={!analyse.pret}
          style={analyse.pret ? { cursor: 'pointer', animation: 'none' } : { opacity: 0.45, cursor: 'not-allowed', animation: 'none' }}
          onClick={() => { onPreparer(demandeMissionParcelles(analyse)); setOuvert(false); }}>
          Préparer la demande
        </button>
      </div>
    </div>
  );
}
