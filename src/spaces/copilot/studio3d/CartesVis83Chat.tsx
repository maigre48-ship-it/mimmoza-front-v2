// src/spaces/copilot/studio3d/CartesVis83Chat.tsx
// =============================================================================
// VIS-85 (VIS-83) — branchement dans le chat des cartes « Variantes de façade » et « Finitions du lot »
// (src/lib/variantes/CartesVis83.tsx), rendues pour les outils `variantes_facade` et `configurateur_lot`.
//   · la carte montre ce que le serveur a lu (styles, lot, finitions) ;
//   · chaque bouton envoie UNE commande au Studio par le pont (`envoyerCommandeStudio`, clé d'unicité = `cle` du
//     bouton) ; le compte rendu du Studio se range sous le message (LignesStudio), comme toute commande ;
//   · dessous, la carte de suivi de la commande de l'outil lui-même (CarteCommandeStudio : envoi unique, compte rendu).
// Sans conversation ou tant que la réponse n'est pas persistée (id « local- ») : cartes affichées SANS boutons
// (un compte rendu ne pourrait pas se rattacher au message).
// =============================================================================
import type { JSX } from 'react';
import { CarteFinitionsLot, CarteVariantesFacade } from '../../../lib/variantes/CartesVis83.tsx';
import type { CommandeBouton } from '../../../lib/variantes/cartesVis83.ts';
import { CarteCommandeStudio } from './CarteCommandeStudio';
import { envoyerCommandeStudio, lireCarteCommande } from './pontCommandesSite.ts';
import { demandeDuBouton, lireCartesVis83, type AppelOutil } from './vis83Chat.ts';

export function CartesVis83Chat({ tc, messageId, conversationId }: { tc: AppelOutil; messageId: string; conversationId?: string | null }): JSX.Element | null {
  const cartes = lireCartesVis83(tc);
  if (!cartes) return null;
  const pret = !!conversationId && !messageId.startsWith('local-');
  const envoyer = pret ? (b: CommandeBouton): void => { const d = demandeDuBouton(b, conversationId, messageId); if (d) void envoyerCommandeStudio(d); } : undefined;
  const cmd = lireCarteCommande(tc);
  return (
    <>
      {cartes.variantes && <CarteVariantesFacade carte={cartes.variantes} appelId={tc.id} envoyer={envoyer} />}
      {cartes.configurateur && <CarteFinitionsLot carte={cartes.configurateur} appelId={tc.id} envoyer={envoyer} />}
      {cmd && <CarteCommandeStudio key={tc.id} carte={cmd} messageId={messageId} />}
    </>
  );
}
