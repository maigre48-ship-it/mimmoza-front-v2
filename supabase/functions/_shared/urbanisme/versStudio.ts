// supabase/functions/_shared/urbanisme/versStudio.ts
// =============================================================
// URBA-2 — ENVELOPPE STRUCTURÉE pour le Studio : la synthèse d'urbanisme → le champ FACULTATIF `enveloppe` du contrat
// d'échange `mimmoza-projet-v2` (src/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2.ts, copie identique dans
// mimmozia-studio/src/core/echange/mimmozaProjetV2.ts, type `EnveloppeV2`).
// Module PUR. Le Studio contraint la 3D et les variantes avec cette enveloppe, ou signale les dépassements
// (mimmozia-studio/src/core/foncier/enveloppeReglementaire.ts).
//
// La forme est DUPLIQUÉE ici (pas d'import de src/ depuis une fonction Edge) ; un test du site vérifie que la sortie
// passe `validerProjet` du contrat (enveloppeStudio.test.ts).
// Tout reste INDICATIF (nature « estime », indicatif: true) et sourcé (article, page, extrait).
// =============================================================

import type { SyntheseUrbanisme } from './synthese.ts';

export interface PositionEchange { lon: number; lat: number }
export interface SourceEchange { documentId: string | null; intitule: string | null; article: string | null; extrait: string | null; page: number | null; date: string | null }
export interface BandeEchange { nom: string; profondeurDebutM: number; profondeurFinM: number | null; hauteurMaxM: number | null; niveauxMax: number | null }

/** Même forme que `EnveloppeV2` du contrat. */
export interface EnveloppeEchange {
  nature: 'estime';
  calculeLe: string;
  zone: string | null;
  statut: 'calculee' | 'partielle';
  emprise: { type: 'Polygon'; coordinates: number[][][] } | null;
  empriseMaxM2: number | null;
  hauteurMaxM: number | null;
  niveauxMax: number | null;
  reculs: { voieM: number | null; limitesM: number | null; mode: 'facade_identifiee' | 'pourtour' | 'aucun' };
  facade: Array<[PositionEchange, PositionEchange]>;
  bandes: BandeEchange[];
  sources: SourceEchange[];
  avertissements: string[];
  indicatif: true;
}

const r2 = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const borne = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** null si l'enveloppe n'est pas calculée (statut « impossible ») ou si la synthèse est « insuffisante ». */
export function enveloppeEchange(s: SyntheseUrbanisme): EnveloppeEchange | null {
  const v = s.enveloppe;
  if (!v || v.statut === 'impossible' || s.statut_global === 'insuffisant') return null;
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(s.date_consultation) ? s.date_consultation : new Date(s.date_consultation).toISOString();
  const intitule = borne(`${s.document.libelle_type}${s.document.idurba ? ` (${s.document.idurba})` : ''}`, 300);
  const sources: SourceEchange[] = s.regles
    .filter((r) => r.statut !== 'non_reglementee' && ['hauteur_max_m', 'niveaux_max', 'emprise_sol_max_pct', 'recul_voie_m', 'recul_limites_m', 'pleine_terre_min_pct'].includes(r.cle))
    .slice(0, 12)
    .map((r) => ({
      documentId: s.document.idurba ? borne(s.document.idurba, 120) : null, intitule,
      article: r.citation.article ? borne(r.citation.article, 120) : null,
      extrait: r.citation.extrait ? borne(r.citation.extrait, 600) : null,
      page: r.citation.page !== null && Number.isInteger(r.citation.page) && r.citation.page >= 0 ? r.citation.page : null,
      date: s.document.date_approbation,
    }));
  const avertissements = [
    'Enveloppe INDICATIVE calculée par Mimmoza (synthèse d’urbanisme) : plafond théorique sous hypothèses, ni projet ni avis de conformité.',
    ...v.explications, ...v.manquants.map((m) => `Non pris en compte : ${m}`),
    ...(s.non_resolues.length ? [`${s.non_resolues.length} point(s) non résolu(s) à vérifier par un professionnel.`] : []),
  ].slice(0, 20).map((x) => borne(x, 400));
  return {
    nature: 'estime',
    calculeLe: iso,
    zone: s.zone.code ? borne(s.zone.code, 40) : null,
    statut: v.statut === 'calculee' ? 'calculee' : 'partielle',
    emprise: v.polygone && v.polygone.length >= 4 && v.polygone.length <= 2000 ? { type: 'Polygon', coordinates: [v.polygone] } : null,
    empriseMaxM2: r2(v.emprise_max_m2),
    hauteurMaxM: r2(v.hauteur_max_m),
    niveauxMax: v.niveaux,
    reculs: { voieM: r2(v.reculs?.voie_m ?? null), limitesM: r2(v.reculs?.limites_m ?? null), mode: v.reculs?.mode ?? 'aucun' },
    facade: (v.facade?.segments ?? []).slice(0, 20).map(([a, b]) => [{ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }] as [PositionEchange, PositionEchange]),
    bandes: (v.bandes ?? []).slice(0, 6).map((b) => ({ nom: borne(b.nom, 60), profondeurDebutM: r2(b.profondeur_debut_m) ?? 0, profondeurFinM: r2(b.profondeur_fin_m), hauteurMaxM: r2(b.hauteur_max_m), niveauxMax: b.niveaux })),
    sources,
    avertissements,
    indicatif: true,
  };
}
