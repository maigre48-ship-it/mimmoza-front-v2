// src/spaces/copilot/rendu/composants/CalendrierBilan.tsx
// BILAN-CALENDRIER-UI-1 — Sous la carte du bilan du tchat : frise du calendrier de l'opération (une barre par phase,
// repères des jalons), durées supposées marquées « hypothèse », et encart « Frais financiers ». Valeurs RECOPIÉES du
// moteur par ../calendrierBilan (aucun calcul ici). Mêmes styles en ligne et même thème que CopilotFinancialCard ;
// phases empilées (libellé au-dessus de la barre) : lisible sans défilement horizontal sur un téléphone.
// Accessibilité : listes et définitions réelles (le dessin est décoratif, aria-hidden) ; l'hypothèse est écrite en
// toutes lettres, jamais signalée par la seule couleur.
import type { CSSProperties } from 'react';
import { COPILOT_THEME as T } from '../../components/copilotTheme';
import { LEGENDE_HYPOTHESE, LIBELLE_HYPOTHESE, MENTION_CALENDRIER, dureeEnMois, type CalendrierAffiche, type CalendrierBilanAffiche, type FraisAffiches } from '../calendrierBilan';

const HACHURES = `repeating-linear-gradient(135deg, ${T.accent} 0 3px, ${T.accentGlow} 3px 7px)`;
const piste: CSSProperties = { position: 'relative', height: 10, borderRadius: 5, background: T.borderSoft, marginTop: 4 };
const badge: CSSProperties = { border: `1px dashed ${T.accent}`, borderRadius: 999, padding: '0 7px', fontSize: 11, lineHeight: '17px', color: T.text, whiteSpace: 'nowrap' };
const sousTitre: CSSProperties = { display: 'block', fontSize: 13, margin: '0 0 6px' };
const sansPuce: CSSProperties = { listStyle: 'none', margin: 0, padding: 0 };

function Frise({ c }: { c: CalendrierAffiche }) {
  const notes = c.phases.filter((p) => p.note);
  return <div style={{ marginTop: 14 }}>
    <strong style={sousTitre}>Calendrier de l’opération · {dureeEnMois(c.dureeTotaleMois)}{c.dateDebut && c.dateFin ? ` · ${c.dateDebut} → ${c.dateFin}` : ''}</strong>
    <ol aria-label={`Phases de l’opération, ${dureeEnMois(c.dureeTotaleMois)} au total`} style={sansPuce}>
      {c.phases.map((p) => <li key={p.cle} style={{ padding: '5px 0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '2px 8px' }}>
          <span>{p.libelle}</span>
          <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 6, marginLeft: 'auto' }}>
            <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{dureeEnMois(p.dureeMois)}</span>
            {p.hypothese === true && <span style={badge}>{LIBELLE_HYPOTHESE}</span>}
          </span>
        </div>
        <div style={piste} aria-hidden="true">
          <span style={{ position: 'absolute', top: 0, bottom: 0, left: `${p.gauchePct}%`, width: `${p.largeurPct}%`, minWidth: 3, borderRadius: 5, background: p.hypothese === true ? HACHURES : T.accent }} />
        </div>
        <div style={{ color: T.textMuted, fontSize: 12, marginTop: 2 }}>{p.periode}</div>
      </li>)}
    </ol>
    {c.jalons.length > 0 && <>
      <div aria-hidden="true" style={{ position: 'relative', height: 30, margin: '6px 0 2px', borderTop: `1px solid ${T.borderSoft}` }}>
        {c.jalons.map((j) => <span key={j.mois} style={{ position: 'absolute', top: -5, left: `${j.positionPct}%`, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ width: 8, height: 8, transform: 'rotate(45deg)', background: T.surfaceSolid, border: `2px solid ${T.accent}` }} />
          {j.etiquette && <span style={{ fontSize: 11, color: T.textMuted, marginTop: 3, whiteSpace: 'nowrap' }}>{j.mois}</span>}
        </span>)}
      </div>
      {/* BILAN-COUT-UI-1 : la liste des jalons est repliée par défaut (carte plus courte) ; la frise reste visible. */}
      <details style={{ marginTop: 6 }}><summary style={{ cursor: 'pointer' }}>Jalons ({c.jalons.length})</summary>
        <ol style={{ ...sansPuce, marginTop: 4 }}>
          {c.jalons.map((j) => <li key={j.mois} style={{ display: 'flex', gap: 8, padding: '3px 0' }}>
            <span style={{ flex: '0 0 auto', minWidth: 58, fontWeight: 600, whiteSpace: 'nowrap' }}>Mois {j.mois}</span>
            <span>{j.libelles.join(' · ')}{j.date ? <span style={{ color: T.textMuted }}> — {j.date}</span> : null}</span>
          </li>)}
        </ol>
      </details>
    </>}
    {notes.length > 0 && <details style={{ marginTop: 8 }}><summary style={{ cursor: 'pointer' }}>Ce que chaque phase change pour la trésorerie</summary>
      <ul style={{ paddingLeft: 20, color: T.textMuted }}>{notes.map((p) => <li key={p.cle}>{p.libelle} : {p.note}</li>)}</ul>
    </details>}
    {c.nbHypotheses > 0 && <p style={{ color: T.textMuted, fontSize: 12, margin: '8px 0 0' }}>{LEGENDE_HYPOTHESE}</p>}
  </div>;
}

function Frais({ f }: { f: FraisAffiches }) {
  return <div style={{ marginTop: 14, padding: 12, border: `1px solid ${T.border}`, borderRadius: 10, background: T.accentSoft }}>
    <strong style={sousTitre}>Frais financiers</strong>
    <dl style={{ margin: 0 }}>
      {f.lignes.map((l) => <div key={l.cle} style={{
        display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0 8px', padding: '4px 0',
        ...(l.niveau === 'dont' ? { paddingLeft: 14 } : {}),
        ...(l.niveau === 'total' ? { borderTop: `1px solid ${T.borderSoft}`, marginTop: 3, paddingTop: 7 } : {}),
        ...(l.cle === 'encours' ? { borderTop: `1px solid ${T.borderSoft}`, marginTop: 6, paddingTop: 7 } : {}),
      }}>
        <dt style={{ fontWeight: l.niveau === 'total' ? 600 : 400 }}>{l.libelle}</dt>
        <dd style={{ margin: 0, marginLeft: 'auto', fontWeight: l.niveau === 'dont' ? 400 : 600, textAlign: 'right' }}>{l.valeur}</dd>
        {l.detail && <dd style={{ margin: 0, flexBasis: '100%', color: T.textMuted, fontSize: 12 }}>{l.detail}</dd>}
      </div>)}
    </dl>
    {f.methode && <details style={{ marginTop: 8 }}><summary style={{ cursor: 'pointer' }}>Comment ces frais sont calculés</summary>
      <p style={{ color: T.textMuted, margin: '6px 0 0' }}>{f.methode}</p>
    </details>}
  </div>;
}

/** Calendrier et frais financiers du bilan. À ne rendre que si `lireCalendrierBilan` n'a pas renvoyé null. */
export function CalendrierBilan({ affiche }: { affiche: CalendrierBilanAffiche }) {
  return <>
    {affiche.calendrier && <Frise c={affiche.calendrier} />}
    {affiche.dureesSupposees.length > 0 && <details style={{ marginTop: 10 }}><summary style={{ cursor: 'pointer' }}>Durées supposées, à confirmer ({affiche.dureesSupposees.length})</summary>
      <ul style={{ paddingLeft: 20, color: T.textMuted }}>{affiche.dureesSupposees.map((t, i) => <li key={i}>{t}</li>)}</ul>
      {affiche.legendeMarque && <p data-legende="hypothese" style={{ margin: '4px 0 0', color: T.textMuted, fontSize: 12 }}>{affiche.legendeMarque}</p>}
    </details>}
    {affiche.frais && <Frais f={affiche.frais} />}
    <p role="note" style={{ margin: '8px 0 0', fontSize: 12, fontWeight: 600 }}>{MENTION_CALENDRIER}</p>
  </>;
}
