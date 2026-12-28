// supabase/functions/_shared/mission-carte/couverture.ts
// =============================================================================
// FACTURE-SOURCE-1 — Règle de facturation d'un module livré DÉGRADÉ par la panne d'une source externe.
// -----------------------------------------------------------------------------
// Constat (missions du 26/12/2026, Ascain) : l'API Géorisques était injoignable ; M04 « Risques » a été livré avec
// 1 critère mesuré sur 9 (naturels 1/4, technologiques 0/1, pollution 0/2, géotechniques 0/2) et DÉBITÉ plein, parce
// que la règle MC-0 ne rembourse que « s'il n'a produit aucun résultat visible ».
//
// Règle (interrupteur COPILOT_REMBOURSEMENT_COUVERTURE, ÉTEINT par défaut ; seule la valeur « actif » allume) :
//   · un module DÉCLARE sa couverture dans ses données (`donnees.couverture` : critères mesurés / critères attendus,
//     sources injoignables) — aujourd'hui M04 seul (critères de risk-study-v1 : `criteres_mesures` / `criteres_total`) ;
//   · couverture < SEUIL_COUVERTURE (50 % [H]) ET au moins une source injoignable → le module n'est PAS livré : il n'est
//     pas marqué visible, il est REMBOURSÉ intégralement (`mission_module_terminer` 'echec', règle MC-0 intacte : rien
//     de visible = remboursé) ; la conversation reçoit un avis de panne (« source X injoignable le JJ/MM à HH:MM,
//     relancez le module plus tard ») et une relance gratuite sous DUREE_RELANCE_JOURS (7 j [H]) est ouverte ;
//   · couverture ≥ 50 % et < 100 % → livré et DÉBITÉ, avec la mention « couverture partielle » ; si une source était
//     injoignable, la relance gratuite est ouverte aussi (le module a été payé une fois) ;
//   · 100 % → rien ne change ; une relance gratuite ouverte pour ce module (même clé) est consommée : non débité.
// Éteint : aucun module ne déclare sa couverture, rien de ce fichier n'est appelé (sortie identique, testé).
// Module PUR (hors lecture de l'interrupteur).
// =============================================================================

import { lireEnv, valeurInterrupteur, type Lire } from '../config/interrupteurs.ts';
import type { CodeModule } from '../billing/catalogue.ts';
import type { Bloc } from '../conversation/blocs.ts';

export const INTERRUPTEUR_REMBOURSEMENT_COUVERTURE = 'COPILOT_REMBOURSEMENT_COUVERTURE';
export function remboursementCouvertureActif(lire?: Lire): boolean {
  return (lire ? valeurInterrupteur(lire, INTERRUPTEUR_REMBOURSEMENT_COUVERTURE) : lireEnv(INTERRUPTEUR_REMBOURSEMENT_COUVERTURE)) === 'actif';
}

/**
 * Relance gratuite : interrupteur DISTINCT COPILOT_RELANCE_COUVERTURE (ÉTEINT), à n'allumer qu'APRÈS la migration
 * 20261226120000_facture_source_1_relance_couverture.sql (table et RPC des relances). Éteint : remboursement seul, aucune
 * relance ouverte ni consommée (aucun appel aux RPC absentes).
 */
export const INTERRUPTEUR_RELANCE_COUVERTURE = 'COPILOT_RELANCE_COUVERTURE';
export function relanceCouvertureActive(lire?: Lire): boolean {
  return (lire ? valeurInterrupteur(lire, INTERRUPTEUR_RELANCE_COUVERTURE) : lireEnv(INTERRUPTEUR_RELANCE_COUVERTURE)) === 'actif';
}

/** [H] Sous ce taux (strictement), un module dégradé par une source en panne est remboursé. */
export const SEUIL_COUVERTURE = 0.5;
/** [H] Durée de la relance gratuite, en jours, à compter du constat. */
export const DUREE_RELANCE_JOURS = 7;

/** Couverture déclarée par un module dans `ResultatModule.donnees.couverture`. */
export interface CouvertureModule {
  readonly mesures: number;
  readonly attendus: number;
  /** Sources externes injoignables pendant l'exécution (ex. « Géorisques »). Vide = aucune panne constatée. */
  readonly sources_en_panne: readonly string[];
  /** Sous-sources / critères touchés (affichage). */
  readonly detail_panne?: readonly string[];
}

export type IssueCouverture = 'complete' | 'partielle' | 'rembourse';

export interface DecisionCouverture {
  readonly code: CodeModule;
  readonly mesures: number;
  readonly attendus: number;
  readonly pourcent: number;
  readonly sourcesEnPanne: readonly string[];
  readonly detailPanne: readonly string[];
  readonly issue: IssueCouverture;
  /** Constat, en clair, heure de Paris : « 26/12 à 10:42 ». */
  readonly constatLe: string;
  /** Fin de la relance gratuite (« 02/01 ») ; null sans source en panne (une relance ne changerait rien) ou relances éteintes. */
  readonly relanceJusquau: string | null;
  /** Posé par l'exécution quand le module a été livré sur une relance gratuite (0 jeton débité). */
  readonly relanceGratuite?: boolean;
}

const entier = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

/** Lit `donnees.couverture` (forme stricte) ; null si absente ou illisible. Pure. */
export function couvertureDeclaree(donnees: Readonly<Record<string, unknown>> | undefined): CouvertureModule | null {
  const c = donnees?.couverture as Partial<CouvertureModule> | undefined;
  if (!c || typeof c !== 'object') return null;
  const mesures = entier(c.mesures), attendus = entier(c.attendus);
  if (mesures === null || attendus === null || attendus < 1 || mesures > attendus) return null;
  const sources = Array.isArray(c.sources_en_panne) ? c.sources_en_panne.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [];
  const detail = Array.isArray(c.detail_panne) ? c.detail_panne.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [];
  return { mesures, attendus, sources_en_panne: sources, detail_panne: detail };
}

const partiesParis = (ms: number): Record<string, string> => Object.fromEntries(
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms)).map((p) => [p.type, p.value]),
);
/** « 26/12 à 10:42 » (heure de Paris). Pure. */
export function dateHeureParis(ms: number): string { const p = partiesParis(ms); return `${p.day}/${p.month} à ${p.hour}:${p.minute}`; }
/** « 02/01 » (jour de Paris). Pure. */
export function jourParis(ms: number): string { const p = partiesParis(ms); return `${p.day}/${p.month}`; }

/** Décision pour un module qui déclare sa couverture ; null s'il n'en déclare pas. Pure. */
export function evaluerCouverture(code: CodeModule, donnees: Readonly<Record<string, unknown>> | undefined, maintenant: number, relance = true): DecisionCouverture | null {
  const c = couvertureDeclaree(donnees);
  if (!c) return null;
  const taux = c.mesures / c.attendus;
  const panne = c.sources_en_panne.length > 0;
  const issue: IssueCouverture = c.mesures >= c.attendus ? 'complete' : taux < SEUIL_COUVERTURE && panne ? 'rembourse' : 'partielle';
  return {
    code, mesures: c.mesures, attendus: c.attendus, pourcent: Math.floor(taux * 100),
    sourcesEnPanne: [...new Set(c.sources_en_panne)], detailPanne: [...new Set(c.detail_panne ?? [])], issue,
    constatLe: dateHeureParis(maintenant),
    relanceJusquau: relance && panne && issue !== 'complete' ? jourParis(maintenant + DUREE_RELANCE_JOURS * 86_400_000) : null,
  };
}

const sources = (d: DecisionCouverture) => `${d.sourcesEnPanne.join(', ')}${d.detailPanne.length ? ` (${d.detailPanne.join(', ')})` : ''}`;
const criteres = (d: DecisionCouverture) => `${d.mesures} critère${d.mesures > 1 ? 's' : ''} mesuré${d.mesures > 1 ? 's' : ''} sur ${d.attendus} (${d.pourcent} %)`;

/** Raison écrite sur la ligne du module (récapitulatif, base) : la mention exigée, en clair. Pure. */
export function raisonCouverture(d: DecisionCouverture): string {
  if (d.issue === 'rembourse') {
    return `Source ${d.sourcesEnPanne.join(', ')} injoignable le ${d.constatLe} : ${criteres(d)}, sous le seuil de ${Math.round(SEUIL_COUVERTURE * 100)} %. ` +
      `Module non livré, remboursé intégralement. Relancez le module plus tard${d.relanceJusquau ? ` : relance gratuite jusqu’au ${d.relanceJusquau}` : ''}.`;
  }
  if (d.issue === 'partielle') {
    return `Couverture partielle : ${criteres(d)}${d.sourcesEnPanne.length ? ` ; source ${sources(d)} injoignable le ${d.constatLe}` : ''}. Module débité.` +
      (d.relanceJusquau ? ` Relance gratuite jusqu’au ${d.relanceJusquau} pour compléter.` : '');
  }
  return 'Livrable livré et vérifié.';
}

/** Avis montré dans la conversation à la place du livrable remboursé (aucun niveau, aucun chiffre). Pure. */
export function blocRemboursementCouverture(d: DecisionCouverture, libelle: string, jetons: number): Bloc {
  const md = [
    `### ${libelle} — non livré, remboursé (source injoignable)`,
    `**Source ${sources(d)} injoignable le ${d.constatLe}** : ${criteres(d)}, sous le seuil de ${Math.round(SEUIL_COUVERTURE * 100)} % exigé pour livrer ce module.`,
    `Le module n’est pas livré : ${jetons > 0 ? `vos ${jetons} jetons sont remboursés intégralement` : 'il est remboursé intégralement'}. Aucun niveau de risque n’est établi : ce n’est ni une absence de risque, ni un risque élevé.`,
    `**Relancez le module plus tard**${d.relanceJusquau ? ` : la relance est gratuite jusqu’au ${d.relanceJusquau}` : ''}.`,
  ].join('\n\n');
  return { type: 'texte', markdown: md, resume: `${libelle} remboursé : source ${d.sourcesEnPanne.join(', ')} injoignable le ${d.constatLe}.`.slice(0, 300) };
}

/** Mention ajoutée sous un livrable à couverture partielle (débité). Pure. */
export function blocCouverturePartielle(d: DecisionCouverture): Bloc {
  const md = `> **Couverture partielle** : ${criteres(d)}.` +
    (d.sourcesEnPanne.length ? ` Source ${sources(d)} injoignable le ${d.constatLe}.` : '') +
    ' Un critère non mesuré n’est ni « sûr » ni « risqué ».' +
    (d.relanceJusquau ? ` Relancez le module plus tard pour compléter : relance gratuite jusqu’au ${d.relanceJusquau}.` : '');
  return { type: 'texte', markdown: md, resume: `Couverture partielle : ${d.mesures}/${d.attendus} critères mesurés.` };
}

/**
 * Relances gratuites en vigueur pour ces décisions : une date de relance n'est posée (et une relance gratuite consommée)
 * que si COPILOT_RELANCE_COUVERTURE est allumé (`evaluerCouverture(…, relance)`). TEXTES-PERMIS-1. Pure.
 */
export const relancesDites = (decisions: readonly DecisionCouverture[]): boolean => decisions.some((d) => d.relanceJusquau !== null || d.relanceGratuite === true);

/**
 * Paragraphe du récapitulatif de mission (vide sans décision à dire). Pure.
 * TEXTES-PERMIS-1 : la promesse « une relance réussie dans les 7 jours n'est pas refacturée » n'est écrite que si les
 * relances gratuites sont en vigueur (`relance`, défaut : déduit des décisions) ; sinon « relancez le module plus tard ».
 */
export function texteCouvertures(decisions: readonly DecisionCouverture[], nom: (code: string) => string, relance = relancesDites(decisions)): string {
  const l = decisions.flatMap((d) => {
    if (d.issue === 'rembourse') return [`- « ${nom(d.code)} » : remboursé — source ${d.sourcesEnPanne.join(', ')} injoignable le ${d.constatLe} (${criteres(d)}). Relancez le module plus tard${d.relanceJusquau ? ` : gratuit jusqu’au ${d.relanceJusquau}` : ''}.`];
    if (d.issue === 'partielle') return [`- « ${nom(d.code)} » : couverture partielle (${criteres(d)}), ${d.relanceGratuite ? 'livré sur une relance gratuite : 0 jeton débité' : 'débité'}${d.relanceJusquau ? ` ; relance gratuite jusqu’au ${d.relanceJusquau}` : ''}.`];
    return d.relanceGratuite ? [`- « ${nom(d.code)} » : livré sur une relance gratuite (après une panne de source) — 0 jeton débité.`] : [];
  });
  if (!l.length) return '';
  return `**Couverture des sources**\n${l.join('\n')}\nRègle : un module livré avec moins de ${Math.round(SEUIL_COUVERTURE * 100)} % de ses critères mesurés parce qu’une source était injoignable est remboursé ; ${relance ? `une relance réussie dans les ${DUREE_RELANCE_JOURS} jours n’est pas refacturée` : 'relancez le module plus tard'}.`;
}

/** Consigne au modèle (message de l'outil) : vide sans décision dégradée. Pure. */
export function noteCouvertures(decisions: readonly DecisionCouverture[]): string {
  const deg = decisions.filter((d) => d.issue !== 'complete');
  if (!deg.length) return '';
  return ' IMPORTANT : ' + deg.map((d) => d.issue === 'rembourse'
    ? `${d.code} n’a PAS été livré (source ${d.sourcesEnPanne.join(', ')} injoignable le ${d.constatLe}, ${d.mesures}/${d.attendus} critères) et a été remboursé : n’en cite aucun résultat, dis que les risques ne sont pas établis et propose de relancer le module plus tard${d.relanceJusquau ? ` (gratuit jusqu’au ${d.relanceJusquau})` : ' (ne promets pas de relance gratuite)'}`
    : `${d.code} est livré avec une COUVERTURE PARTIELLE (${d.mesures}/${d.attendus} critères mesurés) : partout où tu cites ces résultats (bilan, dossier banque), dis qu’ils sont incomplets`).join(' ; ') + '.';
}

// ── M04 : couverture lue dans la sortie de get_risks_georisques (résumé de risk-study-v1) ─────────────────────────

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
/** Phrase d'argiles « non disponible » due à une panne (et non à une absence de valeur au point). */
const PANNE_ARGILES = /erreur|illisible|injoignable|pas répondu|pas repondu|réseau|reseau|délai|delai|timeout|HTTP/i;

/**
 * Couverture d'une sortie Géorisques (`data` de get_risks_georisques) : critères mesurés / attendus des catégories
 * (« Critères mesurés » de la fiche M04 ; repli : `confiance`), et sous-sources en erreur (`coverage: 'error'`,
 * GASPAR, argiles en panne). null si la sortie ne porte aucun décompte. Pure.
 */
export function couvertureGeorisques(data: unknown): CouvertureModule | null {
  const d = obj(data);
  const cats = (Array.isArray(d.categories) ? d.categories : []).map(obj);
  let mesures = 0, attendus = 0, lisible = cats.length > 0;
  for (const c of cats) {
    const m = entier(c.criteres_mesures), t = entier(c.criteres_total);
    if (m === null || t === null || m > t) { lisible = false; break; }
    mesures += m; attendus += t;
  }
  if (!lisible || attendus < 1) {
    const conf = obj(d.confiance);
    const m = entier(conf.criteres_mesures), t = entier(conf.criteres_total);
    if (m === null || t === null || t < 1 || m > t) return null;
    mesures = m; attendus = t;
  }
  const f = obj(d.faits);
  const detail: string[] = [];
  const gaspar = f.gaspar_coverage ?? d.gaspar_coverage; // summarizeRisks : dans `faits`
  if (gaspar === 'error' || gaspar === 'partial') detail.push('GASPAR');
  for (const [cle, nom] of [['icpe_seveso', 'ICPE'], ['sites_pollues_sis', 'SIS'], ['cavites', 'cavités'], ['mouvements_terrain', 'mouvements de terrain']] as const) {
    if (obj(f[cle]).coverage === 'error') detail.push(nom);
  }
  const arg = obj(f.argiles);
  if (arg.disponible === false && typeof arg.detail === 'string' && PANNE_ARGILES.test(arg.detail)) detail.push('argiles');
  return { mesures, attendus, sources_en_panne: detail.length ? ['Géorisques'] : [], detail_panne: detail };
}

/** Somme des couvertures (unité foncière : une lecture par parcelle). null si aucune n'est lisible. Pure. */
export function sommeCouvertures(l: readonly (CouvertureModule | null)[]): CouvertureModule | null {
  const ok = l.filter((c): c is CouvertureModule => c !== null);
  if (!ok.length) return null;
  return {
    mesures: ok.reduce((s, c) => s + c.mesures, 0), attendus: ok.reduce((s, c) => s + c.attendus, 0),
    sources_en_panne: [...new Set(ok.flatMap((c) => c.sources_en_panne))], detail_panne: [...new Set(ok.flatMap((c) => c.detail_panne ?? []))],
  };
}

/** Clé de relance d'un livrable : ses artefacts (ex. `risques:<idu>`), triés. Pure. */
export function cleRelance(artefacts: readonly string[]): string {
  return [...artefacts].sort().join('|').slice(0, 500);
}
