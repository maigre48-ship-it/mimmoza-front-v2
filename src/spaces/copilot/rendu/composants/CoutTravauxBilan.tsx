// src/spaces/copilot/rendu/composants/CoutTravauxBilan.tsx
// BILAN-COUT-UI-1 — Dans la carte du bilan du tchat : encart « Coût des travaux — hypothèses » (coût retenu, €/m² SDP,
// origine, source, coefficient régional, aléas, écart DPGF / ratio) et sa mention « à valider par un économiste de la
// construction ». Valeurs RECOPIÉES du moteur par ../coutTravauxBilan (aucun calcul ici). Mêmes styles en ligne et
// même thème que l'encart « Frais financiers ». Accessibilité : liste de définitions ; l'hypothèse est écrite en
// toutes lettres, jamais signalée par la seule couleur.
import type { CSSProperties } from 'react';
import { COPILOT_THEME as T } from '../../components/copilotTheme';
import { LIBELLE_HYPOTHESE } from '../calendrierBilan';
import { TITRE_COUT_TRAVAUX, type CoutTravauxAffiche } from '../coutTravauxBilan';

const badge: CSSProperties = { border: `1px dashed ${T.accent}`, borderRadius: 999, padding: '0 7px', fontSize: 11, lineHeight: '17px', color: T.text, whiteSpace: 'nowrap', fontWeight: 400 };

/** Encart du coût des travaux. À ne rendre que si `lireCoutTravauxBilan` n'a pas renvoyé null. */
export function CoutTravauxBilan({ affiche }: { affiche: CoutTravauxAffiche }) {
  return <div data-encart="cout-travaux" style={{ marginTop: 14, padding: 12, border: `1px solid ${T.border}`, borderRadius: 10, background: T.accentSoft }}>
    <strong style={{ display: 'block', fontSize: 13, margin: '0 0 6px' }}>{TITRE_COUT_TRAVAUX}</strong>
    <dl style={{ margin: 0 }}>
      {affiche.lignes.map((l) => <div key={l.cle} style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0 8px', padding: '4px 0',
        ...(l.cle === 'ecart' ? { borderTop: `1px solid ${T.borderSoft}`, marginTop: 6, paddingTop: 7 } : {}),
      }}>
        <dt style={l.long ? { flexBasis: '100%' } : undefined}>{l.libelle}</dt>
        {l.long
          ? <dd style={{ margin: 0, flexBasis: '100%', color: T.textMuted, fontSize: 12, overflowWrap: 'anywhere' }}>{l.valeur}</dd>
          : <dd style={{ margin: 0, marginLeft: 'auto', fontWeight: 600, textAlign: 'right', display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'baseline', gap: 6 }}>
            <span>{l.valeur}</span>{l.cle === 'origine' && affiche.hypothese && <span style={badge}>{LIBELLE_HYPOTHESE}</span>}
          </dd>}
        {l.detail && <dd style={{ margin: 0, flexBasis: '100%', color: T.textMuted, fontSize: 12, overflowWrap: 'anywhere' }}>{l.detail}</dd>}
      </div>)}
    </dl>
    {affiche.legende && <p data-legende="hypothese" style={{ margin: '6px 0 0', color: T.textMuted, fontSize: 12 }}>{affiche.legende}</p>}
    <p role="note" style={{ margin: '8px 0 0', paddingTop: 7, borderTop: `1px solid ${T.borderSoft}`, fontSize: 12, fontWeight: 600 }}>{affiche.mention}</p>
  </div>;
}
