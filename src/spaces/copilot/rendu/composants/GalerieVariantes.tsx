// src/spaces/copilot/rendu/composants/GalerieVariantes.tsx
// UI-2 — Comparaison de variantes (cahier § 6) : 3 cartes côte à côte (carrousel sur mobile), image 4:3, nom,
// logements, marge en grand (meilleure marge en vert). Sélection au clic ; actions au survol ou après sélection.
import { useState } from 'react';
import type { ActionProposee, BlocGalerieVariantes, Variante } from '@shared/conversation/blocs';
import { afficherChiffre, indiceMeilleureMarge, titreChiffre } from '../format';
import { ouvrirDansWorkspace } from '../workspace';
import { messageVersOrchestrateur } from '../actions';
import { useRendu } from '../contexte';
import { BarreActions, EtatSansVisuel, ImageMedia, MentionNature, TitreBloc } from './communs';

function CarteVariante({ v, meilleure, choisie, onChoisir, actions }: {
  v: Variante; meilleure: boolean; choisie: boolean; onChoisir: () => void; actions: readonly ActionProposee[];
}) {
  const ctx = useRendu();
  const versionObjet = v.versionProjet;
  const surLocale = (a: ActionProposee) => {
    const pris = ouvrirDansWorkspace({ genre: a.action === 'visualiser_3d' ? 'bim' : 'variante', id: v.id, titre: v.nom, projetId: ctx.projetId, versionProjet: versionObjet ?? ctx.versionProjet });
    // Sans workspace : la demande part à l'orchestrateur (« Visualiser en 3D — Variante B »).
    if (!pris) { const t = messageVersOrchestrateur(a, ctx, v.nom, versionObjet); if (t) ctx.envoyer?.(t); }
  };
  const alt = v.image ? `${v.nom} — ${v.image.legende}` : `${v.nom} — volumétrie`;
  return (
    <li className={`mzr-variante${choisie ? ' mzr-variante--choisie' : ''}`}>
      <button type="button" className="mzr-variante__corps" aria-pressed={choisie} onClick={onChoisir}
        aria-label={`${v.nom}${v.logements !== null ? `, ${v.logements} logements` : ''}${v.marge ? `, marge ${afficherChiffre(v.marge)}` : ''}`}>
        <ImageMedia media={v.image?.media ?? v.volumetrie ?? null} alt={alt}
          vide={<EtatSansVisuel />} />
        <span className="mzr-variante__nom">{v.nom}</span>
        <span className="mzr-variante__ligne">{v.logements !== null ? `${v.logements} logement${v.logements > 1 ? 's' : ''}` : 'Logements non déterminés'}</span>
        {v.marge
          ? <span className={`mzr-variante__marge${meilleure ? ' mzr-positif' : ''}`} title={titreChiffre(v.marge)}>{afficherChiffre(v.marge)} <small>de marge</small></span>
          : <span className="mzr-variante__ligne">Marge non calculée</span>}
        {v.indicateur && <span className="mzr-variante__ligne" title={titreChiffre(v.indicateur.chiffre)}>{v.indicateur.libelle} : {afficherChiffre(v.indicateur.chiffre)}</span>}
        {v.image && <MentionNature nature={v.image.nature} />}
      </button>
      <BarreActions classe="mzr-actions--survol" actions={actions} nomObjet={v.nom} versionObjet={versionObjet} surLocale={surLocale} />
      {!v.image && !v.volumetrie && ctx.projetId && (
        <BarreActions classe="mzr-actions--survol" actions={[{ action: 'produire_rendu', objet: { type: 'variante', id: v.id } }]} nomObjet={v.nom} versionObjet={versionObjet} />
      )}
    </li>
  );
}

export function GalerieVariantes({ bloc }: { bloc: BlocGalerieVariantes }) {
  const [choisie, setChoisie] = useState<string | null>(null);
  const meilleure = indiceMeilleureMarge(bloc.variantes.map((v) => v.marge));
  const noms = bloc.actionsVariante ?? [];
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Comparaison des variantes'}>
      {bloc.titre && <TitreBloc>{bloc.titre}</TitreBloc>}
      <ul className="mzr-variantes" data-nombre={bloc.variantes.length}>
        {bloc.variantes.map((v, i) => (
          <CarteVariante key={v.id} v={v} meilleure={i === meilleure} choisie={choisie === v.id}
            onChoisir={() => setChoisie((c) => (c === v.id ? null : v.id))}
            actions={noms.map((action) => ({ action, objet: { type: 'variante', id: v.id } }))} />
        ))}
      </ul>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
