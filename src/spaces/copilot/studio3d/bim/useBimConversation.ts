// src/spaces/copilot/studio3d/bim/useBimConversation.ts — BIM-04 (29/11/2026)
// =============================================================================
// UNE source pour la carte du chat ET l'écran « BIM & coût des travaux » de l'Espace 3D (cohérence totale : même
// chiffrage, mêmes montants, même choix modèle / ratio, même maquette IFC) :
//   · chiffrage du modèle de la conversation (`mzchat-<conversation>`), relu du stockage et mis à jour par empreinte ;
//   · dernière maquette IFC reçue du Studio (compte rendu de bim-maquette-ifc / bim-telecharger) ;
//   · `envoyer` : un geste BIM → commande du pont (refus motivé rendu, jamais d'exception ni de page d'erreur).
// =============================================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCopilotStore } from '../../store/copilotStore';
import { dernierMessagePersiste, envoyerCommandeStudio, estTraceStudio, useCommandesStudio } from '../pontCommandesSite';
import { lienSigne } from '../usePontCommandesStudio';
import { projetIdChat } from '../projetChat';
import { useChiffrageModele, type ChiffrageModele } from '../../../../lib/bim/useChiffrageModele';
import { commandeBim, type ActionBim, type OptionsBim16, type ReglagesBim } from '../../../../lib/bim/commandesBim';
import { trouverIfc, type FichierConnu } from './bimChat';
// BIM-10 : sans IFC dans cette session, la dernière maquette CONSERVÉE (bucket bim-livrables) est rouverte.
import { lienLivrable, useLivrablesBim } from './useLivrablesBim';

export interface BimConversation extends ChiffrageModele {
  projetId: string | null;
  ifc: FichierConnu | null;
  /** URL utilisable par la visionneuse (signée à la demande si le fichier vient d'une session précédente). */
  urlIfc: string | null;
  /** BIM-16 : `options` = réglages des gestes BIM-16 (planches, prix d'un ouvrage, structure, contexte réel…). */
  envoyer(action: ActionBim, reglages?: ReglagesBim, prixCsv?: string | null, options?: OptionsBim16): { ok: true; appelId: string } | { ok: false; erreur: string };
}

export function useBimConversation(conversationId: string | null): BimConversation {
  const projetId = conversationId ? projetIdChat(conversationId) : null;
  const chiffrage = useChiffrageModele(null, projetId);
  const parAppel = useCommandesStudio((s) => s.parAppel);
  const runs = useCopilotStore((s) => s.actionRuns);
  const ifc = useMemo(() => trouverIfc(Object.values(parAppel), (runs as unknown as { params?: Record<string, unknown> | null }[]).filter((r) => estTraceStudio(r))), [parAppel, runs]);
  const [signee, setSignee] = useState<{ chemin: string; url: string } | null>(null);
  useEffect(() => {
    const chemin = ifc && !ifc.url ? ifc.chemin : null;
    if (!chemin || signee?.chemin === chemin) return;
    let vivant = true;
    void lienSigne(chemin).then((url) => { if (vivant && url) setSignee({ chemin, url }); });
    return () => { vivant = false; };
  }, [ifc, signee?.chemin]);
  const livrables = useLivrablesBim(conversationId, chiffrage.enveloppe?.chiffrage.empreinte ?? null);
  const ifcConserve = ifc ? null : livrables.liste.find((l) => l.sorte === 'ifc') ?? null;
  useEffect(() => {
    if (!ifcConserve || signee?.chemin === ifcConserve.chemin) return;
    let vivant = true;
    void lienLivrable(ifcConserve.chemin).then((url) => { if (vivant && url) setSignee({ chemin: ifcConserve.chemin, url }); });
    return () => { vivant = false; };
  }, [ifcConserve, signee?.chemin]);
  const urlIfc = ifc?.url ?? (ifc?.chemin && signee?.chemin === ifc.chemin ? signee.url : null)
    ?? (ifcConserve && signee?.chemin === ifcConserve.chemin ? signee.url : null);

  const envoyer = useCallback((action: ActionBim, reglages: ReglagesBim = {}, prixCsv: string | null = null, options: OptionsBim16 = {}) => {
    if (!conversationId || !projetId) return { ok: false as const, erreur: 'ouvrez d’abord une conversation avec un projet 3D' };
    const c = commandeBim(action, reglages, prixCsv, options);
    if (!c.ok) return { ok: false as const, erreur: (c as { erreur: string }).erreur };
    const appelId = `bim:${action}:${Date.now().toString(36)}`;
    const messageId = dernierMessagePersiste(useCopilotStore.getState().messages as never);
    void envoyerCommandeStudio({ projetId, conversationId, messageId, appelId, libelle: c.valeur.libelle, commande: { id: c.valeur.id, params: c.valeur.params } });
    return { ok: true as const, appelId };
  }, [conversationId, projetId]);

  return { ...chiffrage, projetId, ifc: ifc ?? (ifcConserve ? { nom: ifcConserve.nom, format: 'ifc', url: null, chemin: ifcConserve.chemin } : null), urlIfc, envoyer };
}
