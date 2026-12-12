// src/spaces/copilot/accueil/SaisieMultiParcelles.tsx
// MULTI-PARCELLES-1 — « Plusieurs parcelles » sur l'accueil de MimmozIA : saisie de plusieurs références cadastrales,
// récapitulatif local (parcelles lues, doublons, illisibles), puis pré-remplissage de la demande de mission. Le
// récapitulatif complet (surface totale, contiguïté lue au cadastre, réserves) est affiché par le serveur AVANT le devis.
// Rendu seulement si VITE_MISSION_MULTI_PARCELLES=actif (MimmozIAPage).
// MULTI-PARCELLES-UI-2 : références en clair admises (« AI 2 et AK 14 à Ascain »), aide « où trouver la référence »
// à la place du vocabulaire de cadastre, annonce polie APRÈS une pause de frappe (plus d'alerte à chaque touche),
// message de confirmation après « Préparer la demande ».
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Layers, X } from 'lucide-react';
import {
  AIDE_REFERENCE_CADASTRALE, MAX_PARCELLES_SAISIE, analyserSaisie, annonceSaisie, confirmationPreparation, demandeMissionParcelles, messagesSaisie,
  nomParcelle, saisieEnErreur,
} from './multiParcellesLogique';

/** Pause de frappe (ms) avant l'annonce aux lecteurs d'écran. */
const PAUSE_ANNONCE_MS = 900;
const CACHE: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };

export function SaisieMultiParcelles({ onPreparer }: { onPreparer: (demande: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState('');
  /** Nombre de parcelles de la dernière demande préparée (message de confirmation) ; null : rien de préparé. */
  const [preparee, setPreparee] = useState<number | null>(null);
  const analyse = useMemo(() => analyserSaisie(texte), [texte]);
  const messages = messagesSaisie(analyse);
  const erreur = saisieEnErreur(analyse);
  // Annonce polie, une seule, après une pause : le résumé ne change pas à chaque touche.
  const resume = annonceSaisie(analyse);
  const [annonce, setAnnonce] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setAnnonce(resume), PAUSE_ANNONCE_MS);
    return () => window.clearTimeout(t);
  }, [resume]);

  if (!ouvert) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, margin: '0 auto 12px', width: '100%', maxWidth: 720 }}>
        {/* UI-CAPTURES-1 : .mzia-chip borne la largeur à 220 px (pastilles de pièces jointes) → le libellé passait sur deux lignes. */}
        <button type="button" className="mzia-chip" style={{ maxWidth: '100%', cursor: 'pointer' }} onClick={() => { setOuvert(true); setPreparee(null); }}>
          <Layers size={14} aria-hidden="true" style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
          {preparee !== null ? 'Modifier les parcelles de la demande' : 'Mission sur plusieurs parcelles (unité foncière)'}
        </button>
        {/* Zone d'état toujours présente : son contenu est annoncé quand il apparaît. */}
        <p role="status" style={preparee !== null
          ? { margin: 0, padding: '8px 12px', borderRadius: 10, fontSize: 13, textAlign: 'left', background: 'rgba(22,101,52,.08)', color: '#14532d', border: '1px solid rgba(22,101,52,.25)' }
          : CACHE}>
          {preparee !== null ? confirmationPreparation(preparee) : ''}
        </p>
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
        Vos parcelles (de 2 à {MAX_PARCELLES_SAISIE}) : section, numéro et commune
      </label>
      <textarea id="mzia-multi-parcelles" value={texte} onChange={(e) => setTexte(e.target.value)} rows={4}
        placeholder={'AI 2 et AK 14 à Ascain (64)'} spellCheck={false} autoCorrect="off"
        aria-describedby="mzia-multi-parcelles-exemple mzia-multi-parcelles-aide" aria-invalid={erreur}
        style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', fontSize: 14, padding: 8, borderRadius: 8, border: '1px solid rgba(15,23,42,.2)' }} />
      <p id="mzia-multi-parcelles-exemple" style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.75 }}>
        Exemple : « AI 2 et AK 14 à Ascain », ou « section AI n° 2, 3 et 5 à Ascain (64) ». Vous pouvez aussi écrire une parcelle par ligne.
      </p>
      <details style={{ margin: '6px 0 0', fontSize: 13 }}>
        <summary style={{ cursor: 'pointer' }}>Où trouver la référence cadastrale d’une parcelle ?</summary>
        <p style={{ margin: '6px 0 0' }}>
          Une parcelle est désignée par une section (une ou deux lettres, par exemple AI) et un numéro (par exemple 2), dans une commune. Vous lisez ces références :
        </p>
        <ul style={{ margin: '4px 0 0', paddingLeft: 20, listStyle: 'disc' }}>
          {AIDE_REFERENCE_CADASTRALE.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </details>

      {analyse.parcelles.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Parcelles lues ({analyse.parcelles.length})</div>
          {/* listStyle explicite : la remise à zéro globale du site retire les numéros des listes. */}
          <ol style={{ margin: '4px 0 0', paddingLeft: 24, fontSize: 13, listStyle: 'decimal' }}>
            {analyse.parcelles.map((p) => (
              <li key={p.idu || `${p.section}${p.numero}@${p.communeCle}`}>{nomParcelle(p)}{p.idu ? <> — <code>{p.idu}</code></> : null}</li>
            ))}
          </ol>
        </div>
      )}
      {/* Messages visibles tout de suite ; aucun n'est une alerte : l'annonce vocale est faite plus bas, après une pause. */}
      {messages.map((m) => (
        <p key={m} style={{ margin: '6px 0 0', fontSize: 13, color: erreur ? '#b91c1c' : undefined }}>{m}</p>
      ))}
      <p aria-live="polite" role="status" style={CACHE}>{annonce}</p>
      <p id="mzia-multi-parcelles-aide" style={{ margin: '8px 0 0', fontSize: 12, opacity: 0.75 }}>
        Avant le devis, MimmozIA lit ces parcelles au cadastre et affiche leur surface totale et leur contiguïté. Le
        propriétaire n’est pas vérifié : à valider par un professionnel.
      </p>
      <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
        {/* Bouton inactif visiblement inactif (il avait le même aspect qu'actif). animation: 'none' — l'animation
            d'apparition de .mzia-chip fige l'opacité à 1 et masquerait l'état inactif. */}
        <button type="button" className="mzia-chip" disabled={!analyse.pret}
          style={analyse.pret ? { cursor: 'pointer', animation: 'none' } : { opacity: 0.45, cursor: 'not-allowed', animation: 'none' }}
          onClick={() => { onPreparer(demandeMissionParcelles(analyse)); setPreparee(analyse.parcelles.length); setOuvert(false); }}>
          Préparer la demande
        </button>
      </div>
    </div>
  );
}
