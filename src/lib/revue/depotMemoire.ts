// src/lib/revue/depotMemoire.ts
// =============================================================================
// VIS-84 — Dépôt de revue EN MÉMOIRE : tests et démonstration (`/visite/demo?revue=demo`).
// Mêmes règles que la RLS : un relecteur ne modifie que SES commentaires et ne change pas
// les statuts ; une réponse se rattache à un fil racine du même livrable.
// =============================================================================

import { nettoyerTexte, validerAncrage, type Commentaire, type StatutCommentaire } from "./modele";
import { ErreurRevue, type ContexteRevue, type DepotRevue, type NouveauCommentaire } from "./depot";

export function depotMemoire(ctx: ContexteRevue, depart: readonly Commentaire[] = [], horloge: () => Date = () => new Date()): DepotRevue & { readonly tous: Commentaire[] } {
  const tous: Commentaire[] = [...depart];
  let n = tous.length;
  const trouver = (id: string) => {
    const i = tous.findIndex((c) => c.id === id);
    if (i < 0) throw new ErreurRevue("Commentaire introuvable.");
    return i;
  };
  return {
    tous,
    async contexte() { return ctx; },
    async lister(jobId) { return tous.filter((c) => c.jobId === jobId); },
    async ajouter(c: NouveauCommentaire, x: ContexteRevue) {
      if (!x.peutCommenter) throw new ErreurRevue("Ce lien est en lecture seule.");
      const texte = nettoyerTexte(c.texte);
      if (!texte) throw new ErreurRevue("Le commentaire est vide ou trop long.");
      if (c.parentId) {
        const p = tous.find((t) => t.id === c.parentId);
        if (!p || p.parentId || p.jobId !== c.jobId) throw new ErreurRevue("Fil de discussion introuvable.");
      }
      const ancrage = c.parentId ? null : validerAncrage(c.support, c.ancrage);
      if (!c.parentId && !ancrage) throw new ErreurRevue("Endroit du commentaire invalide.");
      n += 1;
      const nouveau: Commentaire = {
        id: `m-${n}`, jobId: c.jobId, parentId: c.parentId, auteur: c.auteur, role: x.role, lienId: x.lienId, auteurId: x.userId,
        support: c.support, ancrage, texte, statut: "ouvert", creeLe: horloge().toISOString(), traiteLe: null,
      };
      tous.push(nouveau);
      return nouveau;
    },
    async changerStatut(id: string, statut: StatutCommentaire) {
      if (ctx.role !== "proprietaire") throw new ErreurRevue("Seul le propriétaire du projet change le statut.");
      const i = trouver(id);
      tous[i] = { ...tous[i], statut, traiteLe: statut === "traite" ? horloge().toISOString() : null };
    },
    async modifierTexte(id: string, texte: string) {
      const i = trouver(id);
      const c = tous[i];
      const moi = ctx.role === "relecteur" ? c.lienId === ctx.lienId : c.auteurId === ctx.userId;
      if (!moi) throw new ErreurRevue("Vous ne pouvez modifier que vos propres commentaires.");
      const t = nettoyerTexte(texte);
      if (!t) throw new ErreurRevue("Le commentaire est vide ou trop long.");
      tous[i] = { ...c, texte: t };
    },
  };
}
