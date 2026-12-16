// src/spaces/copilot/rendu/composants/GrilleLivrables.tsx
// UI-2 — Grille de livrables (cahier § 7) : 2 colonnes, cartes sobres de 90 à 120 px, cliquables en entier,
// ouverture du livrable dans le workspace (API de UI-1 par l'événement `mimmoza:workspace:ouvrir`).
import { useState } from 'react';
import {
  BookOpen, Box, Calculator, ClipboardCheck, Compass, FileText, Film, Image as IconeImage, Landmark, Map as IconePlan, TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import type { BlocGrilleLivrables, Livrable, TypeLivrable } from '@shared/conversation/blocs';
import { LIBELLES_STATUT } from '../format';
import { ouvrirDansWorkspace } from '../workspace';
import { useRendu } from '../contexte';
import { messageVersOrchestrateur } from '../actions';
import { noteLivrableMission, PREFIXE_DOCUMENT_NAVIGATEUR } from '../livrablesMission';
import { allerALaSection, estModuleMaquette, resultatDansLaReponse } from '../sectionsMission';
import { demanderOuvertureMaquette } from '../../studio3d/carteMaquette3D';
import { MESSAGE_SANS_ECOUTEUR } from '../../studio3d/BoutonMaquette3D';
import { BarreActions, BarreProgression, ImageMedia, TitreBloc } from './communs';

const ICONES: Readonly<Record<TypeLivrable, LucideIcon>> = {
  etude_marche: TrendingUp, faisabilite: ClipboardCheck, bilan: Calculator, plans: IconePlan, bim: Box, perspectives: IconeImage,
  film: Film, visite: Compass, dossier_banque: Landmark, brochure: BookOpen, document: FileText,
};

/**
 * LIVRABLES-UX-1 — geste d'une carte de livrable de mission à la carte (`mc-<mission>-Mxx`) : la maquette s'ouvre pour
 * M07 (carte « Ouvrir la maquette 3D » du message), sinon la réponse défile jusqu'à la section du module. Pur.
 * LIVRABLES-UX-2 : `sections` (titres des sections de la réponse, contexte du rendu) — un livrable sans version de
 * projet ni aperçu dont le titre est celui d'une section de la réponse a le même geste, quel que soit son identifiant.
 */
export function gesteLivrableMission(l: Pick<Livrable, 'id' | 'titre'> & { versionSource?: string | null; apercu?: unknown }, maquetteDisponible: boolean, sections?: readonly string[]): 'maquette' | 'section' | null {
  const parTitre = !l.versionSource && !l.apercu ? sections : undefined;
  if (!resultatDansLaReponse(l.id, l.titre, parTitre)) return null;
  return maquetteDisponible && estModuleMaquette(l.id, l.titre) ? 'maquette' : 'section';
}

function CarteLivrable({ l, onNonOuvert, onNote }: { l: Livrable; onNonOuvert: (l: Livrable) => void; onNote: (n: string | null) => void }) {
  const ctx = useRendu();
  const Icone = ICONES[l.type];
  const inactif = l.statut === 'indisponible';
  const carteMaquette = ctx.maquettes?.find((c) => !!c.proposition) ?? null;
  const geste = inactif ? null : gesteLivrableMission(l, !!carteMaquette, ctx.sections);
  const [attente, setAttente] = useState(false);
  const ouvrir = (ev: { currentTarget: HTMLElement }) => {
    if (inactif || attente) return;
    const el = ev.currentTarget;
    // LIVRABLES-UX-1 : livrable de mission à la carte → maquette (M07) ou section de la réponse ; jamais l'espace de travail.
    if (geste === 'maquette' && carteMaquette) {
      setAttente(true);
      onNote('Ouverture de la maquette 3D…');
      const prise = demanderOuvertureMaquette(carteMaquette, (m) => { setAttente(false); onNote(m); });
      if (!prise) { setAttente(false); onNote(MESSAGE_SANS_ECOUTEUR); }
      return;
    }
    if (geste === 'section') {
      if (allerALaSection(el, l.titre)) { onNote(null); return; }
      onNonOuvert(l);
      return;
    }
    const pris = ouvrirDansWorkspace({ genre: 'livrable', id: l.id, titre: l.titre, typeLivrable: l.type, projetId: ctx.projetId, versionProjet: l.versionSource ?? ctx.versionProjet, media: l.apercu ?? null });
    if (!pris) onNonOuvert(l);
  };
  const statut = l.statut === 'en_cours' && typeof l.progression === 'number' ? `${LIBELLES_STATUT.en_cours} · ${Math.round(l.progression)} %` : LIBELLES_STATUT[l.statut];
  // LIVRABLES-UX-1 : ce que fait le clic, écrit sur la carte (elle avait l'air d'un bouton sans rien dire).
  const indication = geste === 'maquette' ? (attente ? 'Ouverture de la maquette…' : 'Ouvrir la maquette 3D')
    : geste === 'section' ? 'Voir dans la réponse'
    : l.id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR) ? 'PDF / Word : boutons sous la réponse' : null;
  return (
    <li className="mzr-livrable-cellule">
      <button type="button" className={`mzr-livrable mzr-livrable--${l.statut}`} onClick={ouvrir} aria-disabled={inactif || undefined} aria-busy={attente || undefined}
        aria-label={`${l.titre}${l.format ? ` (${l.format})` : ''} — ${statut}${inactif ? '' : ` — ${indication ? indication.toLowerCase() : 'ouvrir'}`}`}>
        <span className="mzr-livrable__icone" aria-hidden><Icone size={20} /></span>
        <span className="mzr-livrable__texte">
          <span className="mzr-livrable__titre">{l.titre}</span>
          {(l.info || l.format) && <span className="mzr-secondaire">{[l.format, l.info].filter(Boolean).join(' · ')}</span>}
          {l.statut !== 'pret' && <span className={`mzr-statut mzr-statut--${l.statut}`}>{statut}</span>}
          {l.statut === 'en_cours' && <BarreProgression valeur={l.progression} libelle={`Production — ${l.titre}`} />}
          {indication && !inactif && <span className="mzr-livrable__aller" aria-hidden>{indication} ›</span>}
        </span>
        {l.apercu && <span className="mzr-livrable__apercu"><ImageMedia media={l.apercu} alt="" ratio="1 / 1" /></span>}
      </button>
      {l.statut === 'a_actualiser' && ctx.projetId && (
        <BarreActions classe="mzr-actions--compact" actions={[{ action: 'actualiser_livrable', objet: { type: 'livrable', id: l.id } }]} nomObjet={l.titre} />
      )}
    </li>
  );
}

export function GrilleLivrables({ bloc }: { bloc: BlocGrilleLivrables }) {
  const ctx = useRendu();
  const [note, setNote] = useState<string | null>(null);
  // Workspace absent (page sans zone C) : la demande part à l'orchestrateur, sinon une phrase l'explique.
  const nonOuvert = (l: Livrable) => {
    // BANQUE-DECLENCHEMENT-1 : livrable d'une mission à la carte → son résultat est dans la réponse (pas d'action serveur).
    const noteMission = noteLivrableMission(l);
    if (noteMission) { setNote(noteMission); return; }
    const t = messageVersOrchestrateur({ action: 'ouvrir_livrable', objet: { type: 'livrable', id: l.id } }, ctx, l.titre, l.versionSource ?? undefined);
    if (t && ctx.envoyer) { ctx.envoyer(t); setNote(null); } else setNote(`« ${l.titre} » ne peut pas être ouvert ici : l’espace de travail n’est pas disponible sur cette page.`);
  };
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Livrables du projet'}>
      {bloc.titre && <TitreBloc>{bloc.titre}</TitreBloc>}
      <ul className="mzr-livrables">{bloc.livrables.map((l) => <CarteLivrable key={l.id} l={l} onNonOuvert={nonOuvert} onNote={setNote} />)}</ul>
      <p className="mzr-secondaire" role="status" aria-live="polite">{note}</p>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
