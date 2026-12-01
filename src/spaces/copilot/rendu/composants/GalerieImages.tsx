// src/spaces/copilot/rendu/composants/GalerieImages.tsx
// UI-2 — Galerie d'images architecturales (cahier § 12) : grandes images légendées, nature toujours affichée
// (rendu fidèle / inspiration IA), plein écran avec navigation clavier, téléchargement, régénération et modification
// demandées à l'orchestrateur (outils de production réels).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import type { BlocGalerieImages, ImageProjet } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { LIBELLES_NATURE } from '../format';
import { BarreActions, ImageMedia, MentionNature, TitreBloc } from './communs';
import { useUrlMedia } from './useMedia';

const nomFichier = (i: ImageProjet) => `${i.legende.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-') || 'image'}.${(/\.(\w{2,4})$/.exec(i.media.chemin)?.[1] ?? 'jpg').toLowerCase()}`;

function Telecharger({ image }: { image: ImageProjet }) {
  const { resoudreMedia } = useRendu();
  const [erreur, setErreur] = useState(false);
  return (
    <button type="button" className="mzr-bouton mzr-bouton--clair" onClick={async () => {
      const url = await resoudreMedia(image.media, nomFichier(image));
      if (!url) { setErreur(true); return; }
      const a = document.createElement('a'); a.href = url; a.download = nomFichier(image); a.rel = 'noopener'; a.click();
    }}><Download size={16} aria-hidden /> {erreur ? 'Fichier inaccessible' : 'Télécharger'}</button>
  );
}

function PleinEcran({ images, indice, onIndice, onFermer }: { images: readonly ImageProjet[]; indice: number; onIndice: (i: number) => void; onFermer: () => void }) {
  const image = images[indice];
  const etat = useUrlMedia(image.media);
  const fermer = useRef<HTMLButtonElement>(null);
  const prec = useCallback(() => onIndice((indice - 1 + images.length) % images.length), [indice, images.length, onIndice]);
  const suiv = useCallback(() => onIndice((indice + 1) % images.length), [indice, images.length, onIndice]);
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    fermer.current?.focus();
    return () => avant?.focus?.();
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer();
      else if (e.key === 'ArrowLeft') prec();
      else if (e.key === 'ArrowRight') suiv();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onFermer, prec, suiv]);
  return createPortal(
    <div className="mzr-plein-ecran" role="dialog" aria-modal="true" aria-label={`${image.legende} — ${indice + 1} sur ${images.length}`} onClick={onFermer}>
      <div className="mzr-plein-ecran__contenu" onClick={(e) => e.stopPropagation()}>
        <div className="mzr-plein-ecran__barre">
          <span>{image.legende} · <MentionNature nature={image.nature} /> · {indice + 1}/{images.length}</span>
          <span className="mzr-plein-ecran__boutons">
            <Telecharger image={image} />
            <button ref={fermer} type="button" className="mzr-bouton mzr-bouton--clair" onClick={onFermer} aria-label="Fermer"><X size={18} aria-hidden /></button>
          </span>
        </div>
        <div className="mzr-plein-ecran__image">
          {etat.phase === 'ok' ? <img src={etat.url} alt={`${image.legende} (${LIBELLES_NATURE[image.nature]})`} /> : <p>{etat.phase === 'erreur' ? 'Image inaccessible.' : 'Chargement…'}</p>}
          {images.length > 1 && <>
            <button type="button" className="mzr-plein-ecran__nav mzr-plein-ecran__nav--g" onClick={prec} aria-label="Image précédente"><ChevronLeft size={28} aria-hidden /></button>
            <button type="button" className="mzr-plein-ecran__nav mzr-plein-ecran__nav--d" onClick={suiv} aria-label="Image suivante"><ChevronRight size={28} aria-hidden /></button>
          </>}
        </div>
        <BarreActions classe="mzr-actions--sombre" nomObjet={image.legende} versionObjet={image.versionSource ?? undefined}
          actions={[{ action: 'regenerer_image', objet: { type: 'image', id: image.id } }, { action: 'modifier_image', objet: { type: 'image', id: image.id } }]} />
      </div>
    </div>,
    document.body,
  );
}

export function GalerieImages({ bloc }: { bloc: BlocGalerieImages }) {
  const [ouverte, setOuverte] = useState<number | null>(null);
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Galerie d’images'}>
      {bloc.titre && <TitreBloc>{bloc.titre}</TitreBloc>}
      <ul className={`mzr-galerie${bloc.images.length === 1 ? ' mzr-galerie--seule' : ''}`}>
        {bloc.images.map((i, n) => (
          <li key={i.id}>
            <figure className="mzr-figure">
              <button type="button" className="mzr-figure__bouton" onClick={() => setOuverte(n)} aria-label={`Agrandir : ${i.legende}`}>
                <ImageMedia media={i.media} alt={`${i.legende} (${LIBELLES_NATURE[i.nature]})`} />
              </button>
              <figcaption><span>{i.legende}</span><MentionNature nature={i.nature} /></figcaption>
            </figure>
          </li>
        ))}
      </ul>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
      {ouverte !== null && <PleinEcran images={bloc.images} indice={ouverte} onIndice={setOuverte} onFermer={() => setOuverte(null)} />}
    </section>
  );
}
