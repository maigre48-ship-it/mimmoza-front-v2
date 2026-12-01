// src/spaces/copilot/rendu/composants/useMedia.ts
// UI-2 — URL d'un média résolue seulement quand l'élément approche de l'écran (signature paresseuse).
import { useEffect, useState, type RefObject } from 'react';
import type { RefMedia } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';

export type EtatMedia = { readonly phase: 'attente' } | { readonly phase: 'ok'; readonly url: string } | { readonly phase: 'erreur' };

export function useVisible(ref: RefObject<Element | null>, marge = '300px'): boolean {
  // Sans IntersectionObserver (vieux navigateur, rendu serveur) : visible d'emblée.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setVisible(true); o.disconnect(); } }, { rootMargin: marge });
    o.observe(el);
    return () => o.disconnect();
  }, [ref, marge, visible]);
  return visible;
}

export function useUrlMedia(media: RefMedia | null | undefined, actif = true): EtatMedia {
  const { resoudreMedia } = useRendu();
  const [etat, setEtat] = useState<EtatMedia>({ phase: 'attente' });
  const cle = media ? `${media.seau}/${media.chemin}` : '';
  useEffect(() => {
    if (!media || !actif) return;
    let vivant = true;
    resoudreMedia(media).then((url) => { if (vivant) setEtat(url ? { phase: 'ok', url } : { phase: 'erreur' }); }, () => { if (vivant) setEtat({ phase: 'erreur' }); });
    return () => { vivant = false; };
    // La clé suffit : un même fichier n'est pas re-signé à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, actif, resoudreMedia]);
  return media ? etat : { phase: 'erreur' };
}
