// src/spaces/copilot/rendu/composants/CarteVideo.tsx
// UI-2 — Film (cahier § 13) : affiche, durée, lecteur natif (lecture, pause, plein écran) créé seulement au clic,
// téléchargement. En production : progression réelle, aucun bouton de lecture. Sans fichier : aucun lecteur.
import { useState } from 'react';
import { Download, Film, Play } from 'lucide-react';
import type { BlocVideo } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { dureeTexte, LIBELLES_STATUT } from '../format';
import { BarreActions, BarreProgression, ImageMedia, TitreBloc } from './communs';

export function CarteVideo({ bloc }: { bloc: BlocVideo }) {
  const ctx = useRendu();
  const [url, setUrl] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const pret = bloc.statut === 'pret' && !!bloc.media;
  const duree = dureeTexte(bloc.dureeS);
  const lire = async () => {
    if (!bloc.media) return;
    const u = await ctx.resoudreMedia(bloc.media);
    if (u) setUrl(u); else setErreur('Le film n’est pas accessible pour le moment.');
  };
  const telecharger = async () => {
    if (!bloc.media) return;
    const nom = bloc.media.chemin.split('/').pop() ?? 'film.mp4';
    const u = await ctx.resoudreMedia(bloc.media, nom);
    if (!u) { setErreur('Le film n’est pas accessible pour le moment.'); return; }
    const a = document.createElement('a'); a.href = u; a.download = nom; a.rel = 'noopener'; a.click();
  };
  return (
    <section className="mzr-bloc" aria-label={bloc.titre}>
      <TitreBloc>{bloc.titre}</TitreBloc>
      {url ? (
        // Lecteur natif : lecture, pause, plein écran, avancée au clavier ; aucun préchargement avant le clic.
        <video className="mzr-video" src={url} controls autoPlay preload="none" playsInline aria-label={bloc.titre} />
      ) : pret ? (
        <button type="button" className="mzr-apercu-3d" onClick={() => void lire()} aria-label={`Lire le film : ${bloc.titre}${duree ? `, ${duree}` : ''}`}>
          <ImageMedia media={bloc.affiche ?? null} alt="" ratio="16 / 9" vide={<div className="mzr-media__vide"><Film size={28} aria-hidden /></div>} />
          <span className="mzr-lecture" aria-hidden><Play size={28} /></span>
          {duree && <span className="mzr-duree">{duree}</span>}
        </button>
      ) : (
        <div className="mzr-attente-media">
          <ImageMedia media={bloc.affiche ?? null} alt="" ratio="16 / 9" vide={<div className="mzr-media__vide"><Film size={28} aria-hidden /><span>{bloc.statut === 'en_cours' ? 'Film en production' : 'Aucun film disponible'}</span></div>} />
          <p className={`mzr-statut mzr-statut--${bloc.statut}`}>{LIBELLES_STATUT[bloc.statut]}{bloc.statut === 'en_cours' && typeof bloc.progression === 'number' ? ` · ${Math.round(bloc.progression)} %` : ''}</p>
          {bloc.statut === 'en_cours' && <BarreProgression valeur={bloc.progression} libelle={`Production — ${bloc.titre}`} />}
        </div>
      )}
      {pret && <div className="mzr-outils"><button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => void telecharger()}><Download size={16} aria-hidden /> Télécharger</button></div>}
      {erreur && <p className="mzr-vigilance" role="alert">{erreur}</p>}
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
