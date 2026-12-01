// src/spaces/copilot/rendu/composants/communs.tsx
// UI-2 — Briques communes : image d'un fichier du projet (paresseuse, alt, nature), barre d'actions contextuelles.
import { useRef, type ReactNode } from 'react';
import { ImageOff } from 'lucide-react';
import { LIBELLES_ACTION, type ActionProposee, type NatureImage, type RefMedia } from '@shared/conversation/blocs';
import { LIBELLES_NATURE } from '../format';
import { useRendu } from '../contexte';
import { actionDisponible, messageDAction, ACTIONS_LOCALES } from '../actions';
import { useUrlMedia, useVisible } from './useMedia';

export function MentionNature({ nature }: { nature: NatureImage }) {
  return <span className={`mzr-nature mzr-nature--${nature}`}>{LIBELLES_NATURE[nature]}</span>;
}

/** Image d'un fichier du projet. Sans média : `vide` (volumétrie, « aucun visuel produit »…). */
export function ImageMedia({ media, alt, ratio = '4 / 3', vide, ajustement = 'cover' }: {
  media: RefMedia | null | undefined; alt: string; ratio?: string; vide?: ReactNode; ajustement?: 'cover' | 'contain';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useVisible(ref);
  const etat = useUrlMedia(media, visible);
  return (
    <div ref={ref} className="mzr-media" style={{ aspectRatio: ratio }}>
      {!media ? (vide ?? <EtatSansVisuel />)
        : etat.phase === 'ok' ? <img src={etat.url} alt={alt} loading="lazy" decoding="async" style={{ objectFit: ajustement }} width={media.largeur} height={media.hauteur} />
          : etat.phase === 'erreur' ? <div className="mzr-media__vide" role="img" aria-label={`${alt} — image inaccessible`}><ImageOff size={20} aria-hidden /><span>Image inaccessible</span></div>
            : <div className="mzr-media__attente" aria-hidden />}
    </div>
  );
}

export function EtatSansVisuel({ children }: { children?: ReactNode }) {
  return <div className="mzr-media__vide" role="img" aria-label="Aucun visuel produit"><ImageOff size={20} aria-hidden /><span>Aucun visuel produit</span>{children}</div>;
}

/**
 * Actions contextuelles. Locales (`ouvrir_livrable`, `telecharger`…) : `surLocale` ; autres : message au chat
 * (libellé lisible + bloc d'action). Une action indisponible (pas de projet, pas d'envoi) n'est pas affichée.
 */
export function BarreActions({ actions, nomObjet, versionObjet, surLocale, classe = '' }: {
  actions: readonly ActionProposee[]; nomObjet?: string; versionObjet?: string;
  surLocale?: (a: ActionProposee) => void; classe?: string;
}) {
  const ctx = useRendu();
  const visibles = actions.filter((a) => (ACTIONS_LOCALES.has(a.action) ? !!surLocale : !!ctx.envoyer && actionDisponible(a, ctx)));
  if (!visibles.length) return null;
  return (
    <div className={`mzr-actions ${classe}`} role="group" aria-label={nomObjet ? `Actions — ${nomObjet}` : 'Actions'}>
      {visibles.map((a) => (
        <button key={`${a.action}:${a.objet.id}`} type="button" className="mzr-bouton mzr-bouton--discret"
          onClick={(e) => {
            e.stopPropagation();
            if (ACTIONS_LOCALES.has(a.action)) { surLocale?.(a); return; }
            const texte = messageDAction(a, ctx, nomObjet, versionObjet);
            if (texte) ctx.envoyer?.(texte);
          }}>
          {a.libelle ?? LIBELLES_ACTION[a.action]}
        </button>
      ))}
    </div>
  );
}

export function TitreBloc({ children }: { children: ReactNode }) {
  return <h3 className="mzr-titre">{children}</h3>;
}

export function BarreProgression({ valeur, libelle }: { valeur: number | null | undefined; libelle: string }) {
  const v = typeof valeur === 'number' ? Math.max(0, Math.min(100, valeur)) : null;
  return (
    <div className="mzr-progression" role="progressbar" aria-label={libelle} aria-valuemin={0} aria-valuemax={100} {...(v !== null ? { 'aria-valuenow': Math.round(v) } : {})}>
      <span style={{ width: v !== null ? `${v}%` : '30%' }} className={v === null ? 'mzr-progression--indeterminee' : undefined} />
    </div>
  );
}
