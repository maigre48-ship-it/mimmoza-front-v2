// src/spaces/copilot/rendu/composants/ProgressionTaches.tsx
// UI-2 — Avancement (cahier § 16) : étapes simples issues de v_jobs ou du gestionnaire de tâches, détail dépliable,
// annulation / reprise demandées à l'orchestrateur quand l'étape est un travail suivi.
import { useState } from 'react';
import { AlertTriangle, Check, Circle, Loader2, Pause, X } from 'lucide-react';
import type { BlocProgressionTaches, EtapeTache, StatutEtape } from '@shared/conversation/blocs';
import { BarreActions, TitreBloc } from './communs';
import { allerALaSection, estModuleMaquette, resultatDansLaReponse } from '../sectionsMission';
import { useRendu } from '../contexte';
import { demanderOuvertureMaquette } from '../../studio3d/carteMaquette3D';
import { MESSAGE_SANS_ECOUTEUR } from '../../studio3d/BoutonMaquette3D';

const LIBELLES: Readonly<Record<StatutEtape, string>> = {
  en_attente: 'En attente', en_cours: 'En cours', attente_utilisateur: 'Votre réponse est attendue', termine: 'Terminé', echec: 'Échec', annule: 'Annulé',
};
function Icone({ s }: { s: StatutEtape }) {
  switch (s) {
    case 'termine': return <Check size={16} aria-hidden />;
    case 'en_cours': return <Loader2 size={16} aria-hidden className="mzr-rotation" />;
    case 'echec': return <AlertTriangle size={16} aria-hidden />;
    case 'annule': return <X size={16} aria-hidden />;
    case 'attente_utilisateur': return <Pause size={16} aria-hidden />;
    default: return <Circle size={16} aria-hidden />;
  }
}

/**
 * LIVRABLES-UX-2 — gestes d'une étape terminée dont le résultat est dans la réponse (module de mission par son
 * identifiant, ou section de même titre : contexte `sections`) : « Voir le résultat » (défilement jusqu'à la section),
 * et « Ouvrir la maquette 3D » pour M07 quand le message porte la carte de la maquette proposée. Pur.
 */
export function gestesEtape(e: Pick<EtapeTache, 'id' | 'libelle' | 'statut' | 'jobId'>, sections?: readonly string[], maquetteDisponible = false): { voir: boolean; maquette: boolean } {
  const voir = e.statut === 'termine' && !e.jobId && resultatDansLaReponse(e.id, e.libelle, sections);
  return { voir, maquette: voir && maquetteDisponible && estModuleMaquette(e.id, e.libelle) };
}

export function Etape({ e, ouvertInitial = false }: { e: EtapeTache; ouvertInitial?: boolean }) {
  const ctx = useRendu();
  const [ouvert, setOuvert] = useState(ouvertInitial);
  const [note, setNote] = useState<string | null>(null);
  const [attente, setAttente] = useState(false);
  const carteMaquette = ctx.maquettes?.find((c) => !!c.proposition) ?? null;
  const gestes = gestesEtape(e, ctx.sections, !!carteMaquette);
  const voir = (ev: { currentTarget: HTMLElement }) => {
    setNote(allerALaSection(ev.currentTarget, e.libelle) ? null : `Le résultat de « ${e.libelle} » est affiché dans cette réponse, plus bas.`);
  };
  const ouvrirMaquette = () => {
    if (!carteMaquette || attente) return;
    setAttente(true);
    setNote('Ouverture de la maquette 3D…');
    const prise = demanderOuvertureMaquette(carteMaquette, (m) => { setAttente(false); setNote(m); });
    if (!prise) { setAttente(false); setNote(MESSAGE_SANS_ECOUTEUR); }
  };
  const actions = e.jobId
    ? e.statut === 'en_cours' || e.statut === 'en_attente' ? [{ action: 'annuler_tache' as const, objet: { type: 'tache' as const, id: e.jobId } }]
      : e.statut === 'echec' ? [{ action: 'reprendre_tache' as const, objet: { type: 'tache' as const, id: e.jobId } }] : []
    : [];
  const boutonMaquette = gestes.maquette && (
    <button type="button" className="mzr-lien mzr-lien--petit" onClick={ouvrirMaquette} aria-busy={attente || undefined}>{attente ? 'Ouverture de la maquette…' : 'Ouvrir la maquette 3D'}</button>
  );
  return (
    <li className={`mzr-etape mzr-etape--${e.statut}`}>
      <span className="mzr-etape__icone"><Icone s={e.statut} /></span>
      <span className="mzr-etape__texte">
        <span>{e.libelle}</span>
        <span className="mzr-secondaire">{LIBELLES[e.statut]}{e.statut === 'en_cours' && typeof e.progression === 'number' ? ` · ${Math.round(e.progression)} %` : ''}</span>
        {/* LIVRABLES-UX-1 / UX-2 : étape terminée dont le résultat est dans la réponse → « Voir le résultat » (+ maquette pour M07). */}
        {gestes.voir && <span className="mzr-etape__liens">
          <button type="button" className="mzr-lien mzr-lien--petit" onClick={voir}>Voir le résultat</button>
          {boutonMaquette}
        </span>}
        {e.detail && <>
          <button type="button" className="mzr-lien mzr-lien--petit" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>{ouvert ? 'Masquer le détail' : 'Détail'}</button>
          {ouvert && <span className="mzr-etape__detail">{e.detail}</span>}
          {/* LIVRABLES-UX-2 : le détail d'une étape livrée propose le même geste (plus seulement « Livrable livré et vérifié. »). */}
          {ouvert && gestes.voir && <span className="mzr-etape__liens">
            <button type="button" className="mzr-lien mzr-lien--petit" onClick={voir}>Afficher le résultat dans la réponse ›</button>
            {boutonMaquette}
          </span>}
        </>}
        {note && <span className="mzr-etape__detail" role="status">{note}</span>}
      </span>
      {actions.length > 0 && <BarreActions classe="mzr-actions--compact" actions={actions} nomObjet={e.libelle} />}
    </li>
  );
}

export function ProgressionTaches({ bloc }: { bloc: BlocProgressionTaches }) {
  const faites = bloc.etapes.filter((e) => e.statut === 'termine').length;
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Avancement'}>
      <TitreBloc>{bloc.titre ?? 'Avancement'}</TitreBloc>
      <p className="mzr-secondaire" aria-live="polite">{faites} étape{faites > 1 ? 's' : ''} terminée{faites > 1 ? 's' : ''} sur {bloc.etapes.length}</p>
      <ol className="mzr-etapes">{bloc.etapes.map((e) => <Etape key={e.id} e={e} />)}</ol>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
