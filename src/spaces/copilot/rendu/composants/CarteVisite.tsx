// src/spaces/copilot/rendu/composants/CarteVisite.tsx
// UI-2 — Visite virtuelle (cahier § 14) : grande image d'aperçu et « Commencer la visite », ouverte dans le
// workspace (UI-1) ou, à défaut, dans la page de visite existante (/visite/<id>) en plein écran, nouvel onglet.
import { Compass } from 'lucide-react';
import type { BlocVisiteVirtuelle } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { LIBELLES_STATUT } from '../format';
import { ouvrirDansWorkspace } from '../workspace';
import { BarreActions, BarreProgression, ImageMedia, TitreBloc } from './communs';

export function CarteVisite({ bloc }: { bloc: BlocVisiteVirtuelle }) {
  const ctx = useRendu();
  const pret = bloc.statut === 'pret' && !!bloc.visiteId;
  const commencer = () => {
    if (!bloc.visiteId) return;
    if (ouvrirDansWorkspace({ genre: 'visite', id: bloc.livrableId, titre: bloc.titre, projetId: ctx.projetId, versionProjet: ctx.versionProjet, visiteId: bloc.visiteId })) return;
    window.open(`/visite/${encodeURIComponent(bloc.visiteId)}`, '_blank', 'noopener');
  };
  return (
    <section className="mzr-bloc" aria-label={bloc.titre}>
      <TitreBloc>{bloc.titre}</TitreBloc>
      <div className="mzr-visite">
        <ImageMedia media={bloc.apercu ?? null} alt={`Aperçu — ${bloc.titre}`} ratio="16 / 9"
          vide={<div className="mzr-media__vide"><Compass size={28} aria-hidden /><span>{pret ? 'Visite 360° du projet' : bloc.statut === 'en_cours' ? 'Visite en production' : 'Aucune visite disponible'}</span></div>} />
        {pret && <button type="button" className="mzr-bouton mzr-bouton--principal mzr-visite__action" onClick={commencer}>Commencer la visite</button>}
      </div>
      {!pret && <p className={`mzr-statut mzr-statut--${bloc.statut}`}>{LIBELLES_STATUT[bloc.statut]}{bloc.statut === 'en_cours' && typeof bloc.progression === 'number' ? ` · ${Math.round(bloc.progression)} %` : ''}</p>}
      {bloc.statut === 'en_cours' && <BarreProgression valeur={bloc.progression} libelle={`Production — ${bloc.titre}`} />}
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
