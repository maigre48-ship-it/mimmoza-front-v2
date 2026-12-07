// supabase/functions/copilot-chat/agent/segments-texte.ts
// =============================================================
// CHAT-QUALITE-1 — Séparation des segments de texte d'une réponse (constat de production du 04/12).
//
// Constat : le modèle écrit souvent une phrase AVANT d'appeler un outil (« Je commence par résoudre l'adresse… »),
// puis, au tour suivant, la réponse finale (« Voici l'analyse… »). Les deux textes étaient mis bout à bout sans
// aucun séparateur, dans le flux comme dans le message enregistré : « …en parallèle.Voici l'analyse… ».
//
// Ce module est PUR : il calcule le séparateur à placer entre deux segments (un paragraphe, jamais de mot ajouté).
// =============================================================

/**
 * Séparateur à placer après `precedent` avant un nouveau segment : '' si rien n'a encore été écrit ou si le texte
 * se termine déjà par une ligne vide ; '\n' s'il se termine par un retour à la ligne ; sinon '\n\n' (nouveau paragraphe).
 */
export function separateurSegments(precedent: string): string {
  if (!precedent) return '';
  if (/\n[ \t]*\n[ \t]*$/.test(precedent)) return '';
  if (/\n[ \t]*$/.test(precedent)) return '\n';
  return '\n\n';
}

/** `precedent` suivi de `segment`, séparés par un paragraphe si besoin. Un segment vide ne change rien. */
export function joindreSegment(precedent: string, segment: string): string {
  if (!segment) return precedent;
  return precedent + separateurSegments(precedent) + segment;
}

/**
 * Émetteur de jetons d'UN tour du modèle : avant le premier jeton non vide du tour, envoie le séparateur calculé sur
 * le texte déjà diffusé (`dejaDiffuse()`), pour que le chat affiche « …en parallèle. » puis « Voici… » en paragraphes
 * distincts. Les jetons eux-mêmes ne sont jamais modifiés.
 */
export function emetteurDeTour(envoyer: (delta: string) => void, dejaDiffuse: () => string): (delta: string) => void {
  let premier = true;
  return (delta: string) => {
    if (!delta) return;
    if (premier) {
      premier = false;
      const sep = separateurSegments(dejaDiffuse());
      if (sep) envoyer(sep);
    }
    envoyer(delta);
  };
}
