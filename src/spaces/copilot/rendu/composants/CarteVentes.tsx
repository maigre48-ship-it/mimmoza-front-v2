// src/spaces/copilot/rendu/composants/CarteVentes.tsx
// MARCHE-1 — Carte des ventes DVF (SVG, sans tuile ni service tiers) : ventes positionnées autour du centre de l'analyse,
// cercle du rayon retenu, couleur par segment (ancien / neuf), prix au survol, échelle. Les positions viennent des
// coordonnées géolocalisées par Etalab ; les ventes sans coordonnées sont signalées dans « Données manquantes ».
import type { CarteEtude } from '@shared/conversation/blocs';
import { projeter } from '../export/etudeMarcheDocument';

export function CarteVentes({ carte }: { carte: CarteEtude }) {
  const T = 280, M = 10;
  const pts = carte.points;
  const centre = carte.centre ?? { lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon: pts.reduce((a, p) => a + p.lon, 0) / pts.length };
  const proj = pts.map((p) => ({ ...p, ...projeter(centre, p) }));
  const etendue = Math.max(carte.rayonM ?? 0, ...proj.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) * 1.08 || 100;
  const k = (T / 2 - M) / etendue;
  const pas = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter((m) => m * k <= T / 4).pop() ?? 50;
  const nNeuf = pts.filter((p) => p.segment === 'neuf').length;
  return (
    <figure className="mzr-carte">
      <svg viewBox={`0 0 ${T} ${T}`} role="img" aria-label={`Carte de ${pts.length} ventes (${pts.length - nNeuf} dans l’ancien, ${nNeuf} dans le neuf)${carte.rayonM ? `, rayon de ${carte.rayonM} m` : ''}`}>
        <rect x="0.5" y="0.5" width={T - 1} height={T - 1} fill="var(--mzr-fond-carte, #f8fafc)" stroke="#e2e8f0" />
        {carte.rayonM && <circle cx={T / 2} cy={T / 2} r={carte.rayonM * k} fill="none" stroke="var(--mpp-accent, #24577D)" strokeDasharray="4 4" />}
        {proj.map((p, i) => (
          <circle key={i} cx={T / 2 + p.x * k} cy={T / 2 - p.y * k} r={3.2} fill={p.segment === 'neuf' ? '#B45309' : 'var(--mpp-accent, #24577D)'} fillOpacity={0.8}>
            <title>{`${p.segment === 'neuf' ? 'Neuf (VEFA)' : 'Ancien'} — ${Math.round(p.prixM2).toLocaleString('fr-FR')} €/m²${p.date ? ` — ${p.date.slice(8, 10)}/${p.date.slice(5, 7)}/${p.date.slice(0, 4)}` : ''}`}</title>
          </circle>
        ))}
        <path d={`M${T / 2 - 6},${T / 2}H${T / 2 + 6}M${T / 2},${T / 2 - 6}V${T / 2 + 6}`} stroke="#172238" strokeWidth="1.5" />
        <line x1={M} y1={T - M} x2={M + pas * k} y2={T - M} stroke="#172238" strokeWidth="2" />
        <text x={M} y={T - M - 4} fontSize="10" fill="#5B5F78">{pas >= 1000 ? `${pas / 1000} km` : `${pas} m`}</text>
        <text x={T - M - 10} y={M + 10} fontSize="10" fill="#5B5F78">N↑</text>
      </svg>
      <figcaption className="mzr-secondaire">
        <span className="mzr-pastille" style={{ background: 'var(--mpp-accent, #24577D)' }} aria-hidden /> Ancien
        {' '}<span className="mzr-pastille" style={{ background: '#B45309' }} aria-hidden /> Neuf (VEFA) · + centre de l’analyse · survolez un point pour son prix
      </figcaption>
    </figure>
  );
}
