// src/spaces/copilot/rendu/composants/EtudeMarche.tsx
// UI-2 — Étude de marché (cahier § 9) : synthèse courte, indicateurs, courbe seulement si au moins 3 points datés,
// comparables dépliables, sources et dates, niveau de confiance. Zéro invention : un indicateur absent n'est pas affiché.
import { useState } from 'react';
import type { BlocEtudeMarche } from '@shared/conversation/blocs';
import { afficherChiffre, titreChiffre } from '../format';
import { BarreActions, TitreBloc } from './communs';

const CONFIANCE: Readonly<Record<BlocEtudeMarche['confiance'], string>> = { elevee: 'Confiance élevée', moyenne: 'Confiance moyenne', faible: 'Confiance faible' };

function Courbe({ serie }: { serie: NonNullable<BlocEtudeMarche['serie']> }) {
  const L = 320, H = 80, m = 6;
  const vals = serie.map((p) => p.valeur);
  const min = Math.min(...vals), max = Math.max(...vals);
  const x = (i: number) => m + (i * (L - 2 * m)) / Math.max(1, serie.length - 1);
  const y = (v: number) => (max === min ? H / 2 : H - m - ((v - min) * (H - 2 * m)) / (max - min));
  const d = serie.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valeur).toFixed(1)}`).join(' ');
  const resume = `Évolution du prix au m² de ${serie[0].periode} (${Math.round(serie[0].valeur).toLocaleString('fr-FR')} €) à ${serie[serie.length - 1].periode} (${Math.round(serie[serie.length - 1].valeur).toLocaleString('fr-FR')} €)`;
  return (
    <figure className="mzr-courbe">
      <svg viewBox={`0 0 ${L} ${H}`} role="img" aria-label={resume} preserveAspectRatio="none">
        <path d={d} fill="none" stroke="var(--mpp-accent, #24577D)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mzr-secondaire">{serie[0].periode} → {serie[serie.length - 1].periode}</figcaption>
    </figure>
  );
}

export function EtudeMarche({ bloc }: { bloc: BlocEtudeMarche }) {
  const [details, setDetails] = useState(false);
  const comps = bloc.comparables ?? [];
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Étude de marché'}>
      <TitreBloc>{bloc.titre ?? 'Étude de marché'}{bloc.zone ? ` — ${bloc.zone}` : ''}</TitreBloc>
      {bloc.synthese && <p className="mzr-texte">{bloc.synthese}</p>}
      <dl className="mzr-kpis">
        {bloc.prixM2 && <div className="mzr-kpi" title={titreChiffre(bloc.prixM2.chiffre)}><dt>Prix {bloc.prixM2.statistique === 'median' ? 'médian' : 'moyen'}</dt><dd className="mzr-kpi__valeur">{afficherChiffre(bloc.prixM2.chiffre)}</dd></div>}
        {bloc.transactions !== null && <div className="mzr-kpi"><dt>Transactions analysées</dt><dd className="mzr-kpi__valeur">{bloc.transactions.toLocaleString('fr-FR')}</dd></div>}
        {bloc.fourchette && <div className="mzr-kpi" title={`${titreChiffre(bloc.fourchette.bas)} — ${titreChiffre(bloc.fourchette.haut)}`}><dt>{bloc.fourchette.nature === 'q1_q3' ? 'Fourchette (1er – 3e quartile)' : 'Fourchette (min – max)'}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{afficherChiffre(bloc.fourchette.bas)} – {afficherChiffre(bloc.fourchette.haut)}</dd></div>}
        {bloc.evolution && <div className="mzr-kpi" title={titreChiffre(bloc.evolution.chiffre)}><dt>Évolution ({bloc.evolution.periode})</dt><dd className={`mzr-kpi__valeur${bloc.evolution.chiffre.valeur > 0 ? ' mzr-positif' : bloc.evolution.chiffre.valeur < 0 ? ' mzr-negatif' : ''}`}>{bloc.evolution.chiffre.valeur > 0 ? '+' : ''}{afficherChiffre(bloc.evolution.chiffre)}</dd></div>}
      </dl>
      {bloc.serie && bloc.serie.length >= 3 && <Courbe serie={bloc.serie} />}
      {comps.length > 0 && (
        <div>
          <button type="button" className="mzr-lien" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
            {details ? 'Masquer' : 'Voir'} les {comps.length} transactions comparables
          </button>
          {details && (
            <div className="mzr-tableau">
              <table>
                <caption className="mzr-visuellement-cache">Transactions comparables</caption>
                <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Surface</th><th scope="col">Prix / m²</th><th scope="col">Distance</th></tr></thead>
                <tbody>{comps.map((c, i) => (
                  <tr key={i}><td>{c.date ? new Date(c.date).toLocaleDateString('fr-FR') : '—'}</td><td>{c.typeLocal ?? '—'}</td>
                    <td>{c.surfaceM2 != null ? `${Math.round(c.surfaceM2)} m²` : '—'}</td><td>{Math.round(c.prixM2).toLocaleString('fr-FR')} €</td>
                    <td>{c.distanceM != null ? `${c.distanceM} m` : '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <p className="mzr-secondaire">
        {CONFIANCE[bloc.confiance]} · Sources : {bloc.sources.map((s) => `${s.nom}${s.date ? ` (données jusqu’au ${new Date(s.date).toLocaleDateString('fr-FR')})` : ' (date non précisée)'}`).join(' ; ')}
      </p>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
