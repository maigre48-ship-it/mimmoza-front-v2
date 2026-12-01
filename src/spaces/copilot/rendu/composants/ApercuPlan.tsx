// src/spaces/copilot/rendu/composants/ApercuPlan.tsx
// UI-2 — Aperçu de plan (cahier § 10) : image PNG/SVG du plan réel (via <img>, jamais injectée dans le DOM),
// choix du niveau, zoom, déplacement (défilement), plein écran, ouverture dans l'éditeur (workspace).
import { useRef, useState } from 'react';
import { ExternalLink, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type { BlocApercuPlan } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { ouvrirDansWorkspace } from '../workspace';
import { messageVersOrchestrateur } from '../actions';
import { BarreActions, TitreBloc } from './communs';
import { useUrlMedia, useVisible } from './useMedia';

export function ApercuPlan({ bloc }: { bloc: BlocApercuPlan }) {
  const ctx = useRendu();
  const [niveau, setNiveau] = useState(0);
  const [zoom, setZoom] = useState(1);
  const cadre = useRef<HTMLDivElement>(null);
  const visible = useVisible(cadre);
  const media = bloc.niveaux?.[niveau]?.media ?? bloc.media;
  const etat = useUrlMedia(media, visible);
  const libelleNiveau = bloc.niveaux?.[niveau]?.libelle;
  const ouvrirEditeur = () => {
    if (ouvrirDansWorkspace({ genre: 'plan', id: bloc.livrableId, titre: bloc.titre, projetId: ctx.projetId, versionProjet: bloc.versionSource ?? ctx.versionProjet, media })) return;
    const t = messageVersOrchestrateur({ action: 'ouvrir_livrable', objet: { type: 'livrable', id: bloc.livrableId } }, ctx, bloc.titre, bloc.versionSource ?? undefined);
    if (t) ctx.envoyer?.(t);
  };
  return (
    <section className="mzr-bloc" aria-label={bloc.titre}>
      <TitreBloc>{bloc.titre}{libelleNiveau ? ` — ${libelleNiveau}` : ''}</TitreBloc>
      {bloc.niveaux && bloc.niveaux.length > 1 && (
        <div className="mzr-onglets" role="group" aria-label="Niveau">
          {bloc.niveaux.map((n, i) => <button key={n.id} type="button" className="mzr-onglet" aria-pressed={i === niveau} onClick={() => { setNiveau(i); setZoom(1); }}>{n.libelle}</button>)}
        </div>
      )}
      <div ref={cadre} className="mzr-plan" tabIndex={0} aria-label={`Plan ${libelleNiveau ?? ''} — utilisez les barres de défilement ou les flèches pour vous déplacer`}>
        {etat.phase === 'ok'
          ? <img src={etat.url} alt={`${bloc.titre}${libelleNiveau ? `, ${libelleNiveau}` : ''}`} style={zoom === 1 ? { maxWidth: '100%', maxHeight: 500, margin: '0 auto' } : { width: `${zoom * 100}%` }} loading="lazy" decoding="async" />
          : <p className="mzr-secondaire">{etat.phase === 'erreur' ? 'Plan inaccessible.' : 'Chargement du plan…'}</p>}
      </div>
      <div className="mzr-outils">
        <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => setZoom((z) => Math.min(4, z * 1.25))} aria-label="Zoom avant"><ZoomIn size={16} aria-hidden /></button>
        <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => setZoom((z) => Math.max(1, z / 1.25))} aria-label="Zoom arrière" disabled={zoom <= 1}><ZoomOut size={16} aria-hidden /></button>
        <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => void cadre.current?.requestFullscreen?.()} aria-label="Plein écran"><Maximize2 size={16} aria-hidden /></button>
        <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={ouvrirEditeur}><ExternalLink size={16} aria-hidden /> Ouvrir dans l’éditeur</button>
      </div>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
