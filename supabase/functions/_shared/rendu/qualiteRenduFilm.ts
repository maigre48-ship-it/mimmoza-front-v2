// supabase/functions/_shared/rendu/qualiteRenduFilm.ts
// =============================================================================
// FILM-M15-QUALITE-1 (12/12/2026) — qualité RÉELLE d'un film rendu, telle que la DÉCLARE le worker du Studio.
// -----------------------------------------------------------------------------
// Le worker (Studio worker/src/film.ts, `diffuser`) peut être réglé `WORKER_QUALITE_FILM=apercu` : un film COMPLET est
// alors rendu en basse qualité, sans aucune marque dans le résultat (seul l'aperçu DEMANDÉ porte `qualite: 'apercu'`).
// Correctif proposé côté Studio (FILM-M15-QUALITE-1-worker-PROPOSE.diff) : le résultat porte `qualite_rendu`
// ('finale' | 'apercu'), `video_largeur`, `video_hauteur`, `video_taille_mo`. Ce module les lit SANS confiance. Pur.
//   · M15 (mission, débité) : filmMission.ts refuse `qualite_rendu: 'apercu'` ; interrupteur COPILOT_FILM_QUALITE_EXIGEE ;
//   · chat (studio_etat_rendu, sans débit) : jamais de refus, la qualité est DITE quand elle est connue.
// Worker d'avant (aucune de ces clés) : « non_indiquee », aucune phrase de plus.
// =============================================================================

/** Qualité RÉELLE du rendu déclarée par le worker ; toute autre valeur ou absence : « non_indiquee ». */
export type QualiteRenduFilm = 'finale' | 'apercu' | 'non_indiquee';

export interface DefinitionFilm { readonly largeur: number; readonly hauteur: number; readonly tailleMo: number | null }

const estObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function qualiteRenduDeclaree(resultat: unknown): QualiteRenduFilm {
  const q = estObj(resultat) ? resultat.qualite_rendu : undefined;
  return q === 'finale' || q === 'apercu' ? q : 'non_indiquee';
}

/** Définition et poids déclarés (`video_largeur`, `video_hauteur`, `video_taille_mo`), bornés ; sinon null. */
export function definitionDeclaree(resultat: unknown): DefinitionFilm | null {
  if (!estObj(resultat)) return null;
  const l = resultat.video_largeur, h = resultat.video_hauteur, t = resultat.video_taille_mo;
  const cote = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 16 && x <= 16_384;
  if (!cote(l) || !cote(h)) return null;
  return { largeur: l, hauteur: h, tailleMo: typeof t === 'number' && Number.isFinite(t) && t > 0 && t <= 100_000 ? t : null };
}

const nombreFr = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
/** « 1920 × 1080 px, 1080p, 38,4 Mo » — la hauteur du côté court donne le libellé (film vertical compris). */
export function libelleDefinition(d: DefinitionFilm): string {
  const court = Math.min(d.largeur, d.hauteur);
  const nom = court >= 2160 ? '4K' : court >= 1440 ? '1440p' : court >= 1080 ? '1080p' : court >= 720 ? '720p' : `${court}p`;
  return `${d.largeur} × ${d.hauteur} px, ${nom}${d.tailleMo !== null ? `, ${nombreFr(d.tailleMo)} Mo` : ''}`;
}

/**
 * Chemin direct du chat (studio_etat_rendu, aucun débit) : ce que l'outil rend au modèle quand la machine a DÉCLARÉ la
 * qualité. null : worker d'avant (rien n'est ajouté, sortie identique à avant).
 */
export function qualiteFilmPourLeChat(resultat: unknown): { qualite_rendu: 'finale' | 'apercu'; definition?: string; phrase: string } | null {
  const q = qualiteRenduDeclaree(resultat);
  if (q === 'non_indiquee') return null;
  const d = definitionDeclaree(resultat);
  const def = d ? libelleDefinition(d) : null;
  const apercuDemande = estObj(resultat) && resultat.qualite === 'apercu';
  const phrase = q === 'finale'
    ? ` Qualité du rendu déclarée par la machine de rendu : finale${def ? ` (${def})` : ''}.`
    : apercuDemande
      ? ` Qualité du rendu déclarée par la machine de rendu : aperçu demandé${def ? ` (${def})` : ''} — court, basse définition : ce n’est pas le film final.`
      : ` ATTENTION : la machine de rendu déclare avoir rendu ce film en qualité APERÇU${def ? ` (${def})` : ''} alors que le film final était demandé (réglage de la machine). Ce n’est PAS le film final : dis-le clairement au client et ne le présente jamais comme le film final.`;
  return { qualite_rendu: q, ...(def ? { definition: def } : {}), phrase };
}
