// src/spaces/copilot/sidebar/DocumentsConversation.tsx
// =============================================================================
// UI-1 (01/12/2026) — « Documents du projet » dans la colonne gauche (cahier § 4 zone A).
//
// Source RÉELLE uniquement : les travaux du Studio rangés pour la conversation active (`studio_jobs` :
// images, films, visites 360°), lus par `listerTravaux`. Un clic ouvre le livrable dans le workspace du chat.
// Rien n'est inventé : sans conversation, sans travaux ou sans table, la section le dit en une ligne.
// Les autres livrables (bilans, études, plans, maquettes BIM) rejoindront cette liste quand le Project Core
// exposera `projet_artefacts` (agents 3 et 5) — voir COORDINATION-UI.md.
// =============================================================================
import { useEffect, useState } from 'react';
import { Clapperboard, Image as IconeImage, Rotate3d } from 'lucide-react';
import { listerTravaux, LIBELLES_TYPE, type TravailStudio } from '@/lib/studio/travaux';
import { ouvrirWorkspace } from '../workspace/workspace.store';
import type { TypeWorkspace } from '../workspace/workspaceLogique';

const STATUTS: Record<TravailStudio['statut'], string | null> = {
  en_attente: 'en attente',
  en_cours: 'en cours',
  termine: null,
  echec: 'échec',
  annule: 'annulé',
};

const TYPE_WORKSPACE: Record<TravailStudio['type'], TypeWorkspace> = { image: 'images', film: 'film', visite360: 'visite' };

function Icone({ type }: { type: TravailStudio['type'] }) {
  if (type === 'film') return <Clapperboard size={15} aria-hidden="true" />;
  if (type === 'visite360') return <Rotate3d size={15} aria-hidden="true" />;
  return <IconeImage size={15} aria-hidden="true" />;
}

const dateCourte = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

export function DocumentsConversation({ conversationId, onCloseMobile }: { conversationId: string | null; onCloseMobile?: () => void }) {
  const [etat, setEtat] = useState<{ pour: string | null; travaux: TravailStudio[]; indisponible: boolean; erreur: boolean }>({ pour: null, travaux: [], indisponible: false, erreur: false });

  useEffect(() => {
    if (!conversationId) return;
    let vivant = true;
    listerTravaux(conversationId, 8)
      .then((r) => { if (vivant) setEtat({ pour: conversationId, travaux: r.disponible ? r.valeur : [], indisponible: !r.disponible, erreur: false }); })
      .catch(() => { if (vivant) setEtat({ pour: conversationId, travaux: [], indisponible: false, erreur: true }); });
    return () => { vivant = false; };
  }, [conversationId]);

  const aJour = etat.pour === conversationId;
  const travaux = aJour ? etat.travaux : [];

  return (
    <section className="mpp-docs" aria-labelledby="mpp-docs-titre">
      <div className="mzia-side__sectionhead mzia-side__sectionhead--tight">
        <span id="mpp-docs-titre">Documents du projet</span>
      </div>
      {!conversationId && <p className="mzia-side__hint">Ouvrez une conversation pour voir ses images, films et visites.</p>}
      {conversationId && !aJour && <p className="mzia-side__hint" role="status">Chargement…</p>}
      {conversationId && aJour && etat.erreur && <p className="mzia-side__hint" role="status">Documents indisponibles pour le moment.</p>}
      {conversationId && aJour && !etat.erreur && travaux.length === 0 && (
        <p className="mzia-side__hint">{etat.indisponible ? 'Aucun document disponible.' : 'Aucun document produit dans cette conversation.'}</p>
      )}
      {travaux.length > 0 && (
        <ul className="mpp-docs__liste">
          {travaux.map((t) => {
            const statut = STATUTS[t.statut];
            return (
              <li key={t.id}>
                <button
                  type="button"
                  className="mpp-docs__item"
                  onClick={() => {
                    ouvrirWorkspace({ type: TYPE_WORKSPACE[t.type], projetId: null, livrableId: t.id, conversationId });
                    onCloseMobile?.();
                  }}
                  title={`Ouvrir dans l’espace de travail : ${LIBELLES_TYPE[t.type]}`}
                >
                  <Icone type={t.type} />
                  <span className="mpp-docs__nom">{LIBELLES_TYPE[t.type]}</span>
                  <span className="mpp-docs__meta">{statut ?? dateCourte(t.termine_le ?? t.cree_le)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
