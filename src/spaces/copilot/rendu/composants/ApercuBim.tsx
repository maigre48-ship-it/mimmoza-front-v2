// src/spaces/copilot/rendu/composants/ApercuBim.tsx
// UI-2 — Aperçu de la maquette BIM (cahier § 11) : image d'aperçu d'abord ; la visionneuse IFC existante
// (studio3d/visionneuseIfc, three + web-ifc) n'est chargée qu'au clic, dans le workspace si UI-1 le prend en charge,
// sinon dans le fil. Fermer la visionneuse libère ses ressources (démontage).
import { Suspense, useState } from 'react';
import { Box } from 'lucide-react';
import type { BlocApercuBim } from '@shared/conversation/blocs';
import { VisionneuseIfcParesseuse } from '../../studio3d/visionneuseIfc';
import { useRendu } from '../contexte';
import { ouvrirDansWorkspace } from '../workspace';
import { BarreActions, ImageMedia, TitreBloc } from './communs';

export function ApercuBim({ bloc }: { bloc: BlocApercuBim }) {
  const ctx = useRendu();
  const [url, setUrl] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);
  const ouvrir = async () => {
    if (ouvrirDansWorkspace({ genre: 'bim', id: bloc.livrableId, titre: bloc.titre, projetId: ctx.projetId, versionProjet: bloc.versionSource ?? ctx.versionProjet, media: bloc.ifc })) return;
    setCharge(true); setErreur(null);
    const u = await ctx.resoudreMedia(bloc.ifc);
    setCharge(false);
    if (u) setUrl(u); else setErreur('La maquette n’est pas accessible pour le moment.');
  };
  const nom = bloc.ifc.chemin.split('/').pop() ?? 'maquette.ifc';
  return (
    <section className="mzr-bloc" aria-label={bloc.titre}>
      <TitreBloc>{bloc.titre}</TitreBloc>
      {url ? (
        <Suspense fallback={<p className="mzr-secondaire" role="status">Chargement de la visionneuse 3D…</p>}>
          <VisionneuseIfcParesseuse source={{ url, nom }} titre={bloc.titre} onFermer={() => setUrl(null)} />
        </Suspense>
      ) : (
        <button type="button" className="mzr-apercu-3d" onClick={() => void ouvrir()} aria-label={`Afficher la maquette en 3D : ${bloc.titre}`}>
          <ImageMedia media={bloc.apercu ?? null} alt={`Aperçu de la maquette ${bloc.titre}`} ratio="16 / 9"
            vide={<div className="mzr-media__vide"><Box size={28} aria-hidden /><span>Maquette IFC · {nom}</span></div>} />
          <span className="mzr-bouton mzr-bouton--principal mzr-apercu-3d__action">{charge ? 'Préparation…' : 'Afficher en 3D'}</span>
        </button>
      )}
      {erreur && <p className="mzr-vigilance" role="alert">{erreur}</p>}
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
