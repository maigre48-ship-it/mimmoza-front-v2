// src/spaces/copilot/rendu/composants/ProgressionTaches.tsx
// UI-2 — Avancement (cahier § 16) : étapes simples issues de v_jobs ou du gestionnaire de tâches, détail dépliable,
// annulation / reprise demandées à l'orchestrateur quand l'étape est un travail suivi.
import { useState } from 'react';
import { AlertTriangle, Check, Circle, Loader2, Pause, X } from 'lucide-react';
import type { BlocProgressionTaches, EtapeTache, StatutEtape } from '@shared/conversation/blocs';
import { BarreActions, TitreBloc } from './communs';
import { allerALaSection, codeModuleMission } from '../sectionsMission';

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

function Etape({ e }: { e: EtapeTache }) {
  const [ouvert, setOuvert] = useState(false);
  const [introuvable, setIntrouvable] = useState(false);
  const voirResultat = e.statut === 'termine' && codeModuleMission(e.id) !== null;
  const actions = e.jobId
    ? e.statut === 'en_cours' || e.statut === 'en_attente' ? [{ action: 'annuler_tache' as const, objet: { type: 'tache' as const, id: e.jobId } }]
      : e.statut === 'echec' ? [{ action: 'reprendre_tache' as const, objet: { type: 'tache' as const, id: e.jobId } }] : []
    : [];
  return (
    <li className={`mzr-etape mzr-etape--${e.statut}`}>
      <span className="mzr-etape__icone"><Icone s={e.statut} /></span>
      <span className="mzr-etape__texte">
        <span>{e.libelle}</span>
        <span className="mzr-secondaire">{LIBELLES[e.statut]}{e.statut === 'en_cours' && typeof e.progression === 'number' ? ` · ${Math.round(e.progression)} %` : ''}</span>
        {/* LIVRABLES-UX-1 : étape terminée d'une mission à la carte → « Voir le résultat » (défile jusqu'à sa section). */}
        {voirResultat && <span className="mzr-etape__liens">
          <button type="button" className="mzr-lien mzr-lien--petit" onClick={(ev) => { if (!allerALaSection(ev.currentTarget, e.libelle)) setIntrouvable(true); }}>Voir le résultat</button>
        </span>}
        {introuvable && <span className="mzr-etape__detail" role="status">Le résultat de « {e.libelle} » est affiché dans cette réponse, plus bas.</span>}
        {e.detail && <>
          <button type="button" className="mzr-lien mzr-lien--petit" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>{ouvert ? 'Masquer le détail' : 'Détail'}</button>
          {ouvert && <span className="mzr-etape__detail">{e.detail}</span>}
        </>}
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
