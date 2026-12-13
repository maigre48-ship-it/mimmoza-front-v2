// supabase/functions/copilot-chat/agent/mixite-suite-2.ts
// =============================================================
// MIXITE-SUITE-2 (13/12/2026) — suite de MIXITE-SUITE-1, même interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut ;
// éteint, rien de ce module n'est appelé). Module PUR :
//   · même parcelle : le bilan du chat ne reprend la règle de mixité d'une synthèse d'urbanisme d'un tour PRÉCÉDENT que si
//     elle porte sur la même parcelle que le bilan (IDU normalisé ; unité foncière : égalité des ensembles d'IDU). IDU du
//     bilan inconnu : jamais reprise, dit en une phrase ;
//   · réhabilitation dans M13 : réponse « réhabilitation / construction neuve » lue dans la saisie du préalable M13.
// =============================================================

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});

/** Identifiant cadastral (IDU, 14 caractères) : DDCCC + préfixe 3 + section 2 + numéro 4. */
const IDU_RE = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;

/** IDU normalisé (espaces retirés, majuscules), ou null s'il n'a pas la forme d'un IDU. Pure. */
export function iduNormalise(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s/g, '').toUpperCase();
  return IDU_RE.test(s) ? s : null;
}

/**
 * Parcelles sur lesquelles porte une synthèse d'urbanisme (données `data` de synthese_urbanisme) : l'unité foncière si
 * l'enveloppe a été calculée sur l'ensemble (`unite_fonciere.appliquee`), sinon la parcelle du point. null : non
 * identifiée. Pure.
 */
export function parcellesDeLaSynthese(d: Json | null | undefined): string[] | null {
  const u = obj(obj(d).unite_fonciere);
  if (u.appliquee === true && Array.isArray(u.parcelles)) {
    const l = u.parcelles.map(iduNormalise);
    return l.length && l.every((x) => x !== null) ? [...new Set(l as string[])].sort() : null;
  }
  const idu = iduNormalise(obj(obj(d).parcelle).idu);
  return idu ? [idu] : null;
}

/**
 * Parcelle du bilan du chat : contexte de la conversation (`ctx.parcel`, page courante fusionnée avec le dernier contexte
 * conservé de la conversation par mergeContexts). L'entrée de calculer_bilan_financier ne porte aucun identifiant
 * (schéma inchangé). null : parcelle non identifiée. Pure.
 */
export function parcellesDuContexte(ctx: unknown): string[] | null {
  const p = obj(obj(ctx).parcel);
  const idu = iduNormalise(p.cadastral_ref) ?? iduNormalise(p.id);
  return idu ? [idu] : null;
}

/** Égalité d'ensembles d'IDU (normalisés) ; un côté inconnu (null, vide) : jamais égal. Pure. */
export function memesParcelles(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
  const n = (l: readonly string[] | null | undefined) => (l ?? []).map(iduNormalise);
  const x = n(a), y = n(b);
  if (!x.length || !y.length || x.some((v) => v === null) || y.some((v) => v === null)) return false;
  const sx = new Set(x as string[]), sy = new Set(y as string[]);
  return sx.size === sy.size && [...sx].every((v) => sy.has(v));
}

/** Phrase dite quand la règle d'une synthèse précédente n'est pas reprise (autre parcelle, ou parcelle du bilan inconnue). */
export const MIXITE_PRECEDENTE_NON_REPRISE = 'synthèse précédente sur une autre parcelle ou parcelle non identifiée : mixité non reprise';
