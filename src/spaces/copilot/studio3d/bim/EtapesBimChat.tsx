// src/spaces/copilot/studio3d/bim/EtapesBimChat.tsx — BIM-10 : étapes « BIM & coût des travaux » et « Plans d'architecte »
// dans la carte « Votre parcours » du chat (mêmes statuts que l'Espace 3D) : UN bouton par étape — à faire : le lancer ;
// à refaire (modèle modifié) : « Recalculer » ; fait : « Voir » (jamais redemandé).
import { useState } from 'react';
import { demanderOuvertureBim } from './bimChat';
import { useBimConversation } from './useBimConversation';
import { useEtapeBim, useEtapePlans } from './useEtapeBim';
import { commanderPlans } from './commandePlans';
import { SuiviBim } from './SuiviBim';
// MISSION-PARCOURS-1 : M07 livré par une mission à la carte → titres « Maquette 3D et coût travaux » / « Plans de
// principe cotés », plus jamais « Faites d'abord le volume 3D » ; module non livré → demande PRÉREMPLIE dans le chat.
import { etapeMissionChat, type EtapeMissionChat, type MissionLivree } from '../missionLivree';
import { allerALaSection } from '../../rendu/sectionsMission';
import type { EtapeBim } from './bimChat';

type ActionEtape = { libelle: string; faire: () => void };

export function EtapesBimChat({ conversationId, statutVolume, mission = null, onPreremplir }: {
  conversationId: string | null; statutVolume: string | null;
  /** MISSION-PARCOURS-1 — mission à la carte du fil ; absente (ou sans maquette M07 livrée) : étapes d'avant, à l'identique. */
  mission?: MissionLivree | null;
  /** Écrit une demande dans la barre de saisie (sans l'envoyer). */
  onPreremplir?: (texte: string) => void;
}) {
  const bim = useBimConversation(conversationId);
  const eBim = useEtapeBim(conversationId, statutVolume);
  const ePlans = useEtapePlans(conversationId, statutVolume);
  const [envois, setEnvois] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const suivre = (r: { ok: true; appelId: string } | { ok: false; erreur: string }) => { if (r.ok) { setEnvois((e) => [...e.slice(-3), r.appelId]); setNote(null); } else setNote(`Rien n’a été envoyé : ${r.erreur}.`); };
  const actionBim = eBim.aRefaire
    ? { libelle: 'Recalculer', faire: () => suivre(bim.envoyer(bim.cout?.niveau === 'dpgf' ? 'chiffrer-dpgf' : 'chiffrer-lots')) }
    : eBim.statut === 'fait' ? { libelle: 'Voir', faire: () => demanderOuvertureBim(conversationId, 'detail') }
    : { libelle: 'Chiffrer les travaux', faire: () => suivre(bim.envoyer('chiffrer-lots')) };
  const actionPlans = ePlans.statut === 'fait' ? { libelle: 'Voir', faire: () => demanderOuvertureBim(conversationId, 'plans') } : { libelle: 'Produire les plans', faire: () => suivre(commanderPlans(conversationId)) };
  // MISSION-PARCOURS-1 : un chiffrage ou des plans déjà produits par le Studio gardent leur étape (titre de la mission).
  const deMission = (e: EtapeBim, a: ActionEtape, m: EtapeMissionChat | null): readonly [EtapeBim, ActionEtape] => {
    if (!m) return [e, a];
    if (e.statut === 'fait' || e.aRefaire) return [{ ...e, titre: m.titre }, a];
    const faire = m.action.preremplir
      ? () => { const t = m.action.preremplir!; if (onPreremplir) { onPreremplir(t); setNote('Demande écrite dans la barre de saisie : relisez-la, puis envoyez-la à Mimmo.'); } else setNote(`Demandez à Mimmo : « ${t} »`); }
      : () => { if (!allerALaSection(null, m.action.section ?? m.titre)) setNote('Le livrable est dans la réponse de la mission, plus haut dans la conversation.'); };
    return [{ ...e, titre: m.titre, statut: m.statut, resume: m.resume, raison: m.raison, aRefaire: false }, { libelle: m.action.libelle, faire }];
  };
  const lignes = [deMission(eBim, actionBim, etapeMissionChat(mission, 'cout')), deMission(ePlans, actionPlans, etapeMissionChat(mission, 'plans'))] as const;
  return <>
    {lignes.map(([e, a]) => <li key={e.cle} style={{ ['--etape' as string]: e.couleur }} className={`mz-parcours__etape is-${e.statut}`}>
      <div className="mz-parcours__ligne">
        <span className={`mz-parcours__pastille is-${e.statut}`} aria-hidden="true">{e.statut === 'fait' ? '✓' : e.aRefaire ? '↻' : '€'}</span>
        <span className="mz-parcours__texte">
          <span className="mz-parcours__titre">{e.titre} <em>{e.aRefaire ? 'à mettre à jour' : e.statut === 'fait' ? 'fait' : e.statut === 'bloquee' ? 'bloquée' : 'à faire'}</em></span>
          <span className="mz-parcours__resume">{e.resume}</span>
          {e.raison && <span className="mz-parcours__raison">{e.raison}</span>}
        </span>
        {e.statut !== 'bloquee' && <span className="mz-parcours__boutons"><button type="button" className={`mz-parcours__action${e.aRefaire ? ' is-primaire' : ''}`} onClick={a.faire} aria-label={`${e.titre} : ${a.libelle}`}>{a.libelle}</button></span>}
      </div>
    </li>)}
    {note && <li className="mz-parcours__notice" role="status">{note}</li>}
    {envois.length > 0 && <li><SuiviBim appelIds={envois} /></li>}
  </>;
}
