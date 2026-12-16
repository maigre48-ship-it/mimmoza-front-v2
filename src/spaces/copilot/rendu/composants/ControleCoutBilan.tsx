// src/spaces/copilot/rendu/composants/ControleCoutBilan.tsx
// CHIFFRAGE-2 — Dans la carte du bilan du tchat : encart « Contrôle du coût des travaux » (verdict en tête, fourchette
// bas / centre / haut, marge rejouée, ventilation, stationnement en sous-sol, mention « à valider par un économiste »).
// Valeurs RECOPIÉES du moteur par ../controleCoutBilan (aucun calcul ici). Mêmes styles en ligne que l'encart
// « Coût des travaux — hypothèses ». Accessibilité : l'alerte est écrite en toutes lettres (« ATTENTION »), jamais
// signalée par la seule couleur ; role="alert" seulement pour un coût sous la fourchette.
import type { CSSProperties } from 'react';
import { COPILOT_THEME as T } from '../../components/copilotTheme';
import { TITRE_CONTROLE_COUT, type ControleCoutAffiche, type LigneControle } from '../controleCoutBilan';

/** Couleur d'alerte (rouge) : coût sous la fourchette, sous-sol non compté. */
export const COULEUR_ALERTE = 'rgb(220 38 38)';
const ligneStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0 8px', padding: '4px 0' };
const detailStyle: CSSProperties = { margin: 0, flexBasis: '100%', color: T.textMuted, fontSize: 12, overflowWrap: 'anywhere' };

function Ligne({ l, alerte = false }: { l: LigneControle; alerte?: boolean }) {
  return <div style={ligneStyle}>
    <dt style={alerte ? { color: COULEUR_ALERTE, fontWeight: 600 } : undefined}>{l.libelle}</dt>
    <dd style={{ margin: 0, marginLeft: 'auto', fontWeight: 600, textAlign: 'right', ...(alerte ? { color: COULEUR_ALERTE } : {}) }}>{l.valeur}</dd>
    {l.detail && <dd style={detailStyle}>{l.detail}</dd>}
  </div>;
}

/** Encart du contrôle du coût. À ne rendre que si l'interrupteur du site est allumé ET `lireControleCoutBilan` ≠ null. */
export function ControleCoutBilan({ affiche }: { affiche: ControleCoutAffiche }) {
  const a = affiche;
  return <div data-encart="controle-cout" data-verdict={a.verdict} style={{ marginTop: 14, padding: 12, border: `1px solid ${a.alerte ? COULEUR_ALERTE : T.border}`, borderRadius: 10, background: a.alerte ? 'rgb(220 38 38 / 0.06)' : T.accentSoft }}>
    <strong style={{ display: 'block', fontSize: 13, margin: '0 0 6px' }}>{TITRE_CONTROLE_COUT}</strong>
    <p role={a.alerte ? 'alert' : undefined} style={{ margin: '0 0 6px', fontWeight: 700, color: a.alerte ? COULEUR_ALERTE : T.text }}>{a.titreVerdict}</p>
    {a.phraseVerdict && <p style={{ margin: '0 0 8px', color: T.textMuted, fontSize: 12 }}>{a.phraseVerdict}</p>}
    {a.fourchette.length > 0 && <dl style={{ margin: 0 }}>{a.fourchette.map((l) => <Ligne key={l.cle} l={l} alerte={a.alerte && l.cle === 'retenu'} />)}</dl>}
    {a.suppositions.length > 0 && <p style={{ margin: '4px 0 0', color: T.textMuted, fontSize: 12 }}>Hypothèses du contrôle : {a.suppositions.join(' ; ')}.</p>}
    {a.marges.length > 0 && <dl style={{ margin: '6px 0 0', paddingTop: 6, borderTop: `1px solid ${T.borderSoft}` }}>{a.marges.map((l) => <Ligne key={l.cle} l={l} />)}</dl>}
    {a.sousSol && <dl style={{ margin: '6px 0 0', paddingTop: 6, borderTop: `1px solid ${T.borderSoft}` }}><Ligne l={a.sousSol} alerte={a.sousSolNonCompte} /></dl>}
    {a.ventilation.length > 0 && <details style={{ marginTop: 8 }}><summary style={{ cursor: 'pointer' }}>Ventilation du coût de construction</summary>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 6 }}>
        <thead><tr><th style={{ textAlign: 'left', padding: '3px 4px' }}>Poste</th><th style={{ textAlign: 'right', padding: '3px 4px' }}>Montant</th><th style={{ textAlign: 'right', padding: '3px 4px' }}>Part</th></tr></thead>
        <tbody>
          {a.ventilation.map((v, i) => <tr key={i} style={{ borderTop: `1px solid ${T.borderSoft}` }}>
            <td style={{ padding: '3px 4px' }}>{v.libelle}<span style={{ display: 'block', color: T.textMuted, fontSize: 11 }}>{v.nature}</span></td>
            <td style={{ padding: '3px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>{v.montant}</td>
            <td style={{ padding: '3px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>{v.part}</td>
          </tr>)}
          {a.totalVentilation && <tr style={{ borderTop: `1px solid ${T.border}`, fontWeight: 600 }}>
            <td style={{ padding: '3px 4px' }}>{a.totalVentilation.libelle}{a.totalVentilation.detail && <span style={{ display: 'block', color: T.textMuted, fontSize: 11, fontWeight: 400 }}>{a.totalVentilation.detail}</span>}</td>
            <td style={{ padding: '3px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>{a.totalVentilation.valeur}</td><td />
          </tr>}
        </tbody>
      </table>
    </details>}
    <p role="note" style={{ margin: '8px 0 0', paddingTop: 7, borderTop: `1px solid ${T.borderSoft}`, fontSize: 12, fontWeight: 600 }}>{a.mention}</p>
  </div>;
}
