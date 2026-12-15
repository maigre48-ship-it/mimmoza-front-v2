// supabase/functions/copilot-chat/agent/chaine-rendus.ts
// =============================================================================
// BRANCHEMENTS-CHAT-1 (08/12/2026) — CHAÎNE DES RENDUS PILOTÉE PAR LE CHAT, derrière l'interrupteur COPILOT_CHAINE_RENDUS,
// ÉTEINT par défaut (même patron que COPILOT_BILAN_MARCHAND et COPILOT_VARIANTES_PROGRAMME). SEULE la valeur « actif » allume.
//
// Quatre branchements, décrits dans les journaux SITE-CHAINE-1 § 7, SITE-CHAINE-2 § 2.3, PONT-VISITE-1 § 5.1 et
// BIM-CHIFFRAGE-3 § 6 :
//   1. FILM : au lancement d'un film au scénario validé, la séquence « mimmoza.sequence-film » v1 calculée par le code
//      (FILM-1 › preparerFilm) sur le bâtiment dessiné est jointe dans `options.sequence_film` — SEULEMENT si la préparation
//      n'a pas modifié le scénario validé (même empreinte) : jamais une séquence d'un autre scénario ;
//   2. DPGF → BILAN : la DPGF de la maquette transmise par la page (contexte `travauxDpgf`, jamais l'entrée du modèle)
//      devient le poste « travaux par corps d'état » du bilan programme du tchat (moteur unique) ;
//   3. VERSION DES PLANS : la version « pd1-… » du dernier dossier de plans d'architecte de la conversation (compte rendu du
//      Studio rangé dans copilot_action_runs) part dans `options.version_plans` de tout rendu ;
//   4. PLAN DE VISITE : le plan validé dans le Studio (trace « plan-visite » rangée par le pont, PONT-VISITE-1) part dans
//      `options.plan_visite` d'une visite 360°.
// Règles et textes : ceux du site (src/lib/studio/chaineRendus, copies des règles du Studio) — aucune règle recopiée ici.
// Éteint : aucun outil dans TOOLS, aucune entrée de registre, aucune consigne dans le prompt, `lancerRendu` et
// `calculer_bilan_financier` inchangés → ce que voit le modèle est IDENTIQUE aux goldens.
// Aucun débit : outil en lecture seule ; les rendus restent à 0 jeton (aucune vente ouverte, grille inchangée).
// =============================================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { OutilDef, ResultatOutil } from './types.ts';
import {
  CLES_CHAINE, etatVersionAvantLancement, optionsChaineRendu, sansOptionsChaine, versionPlansConnue,
  type CleChaine, type TraceLue,
} from '../../../../src/lib/studio/chaineRendus/optionsChaine.ts';
import { lirePlanVisitePourTravail, tailleTexteJsonb, type PlanVisiteValide } from '../../../../src/lib/studio/chaineRendus/planVisiteTravail.ts';
import { preparerFilm } from '../../../../src/lib/studio/film/filmDepuisChat.ts';
import type { SequenceFilm } from '../../../../src/lib/studio/film/sequenceUnreal.ts';
import { empreinteScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import type { ComplementProgramme } from '../../_shared/finance/chatBilan.ts';

export { CLES_CHAINE, sansOptionsChaine };

export const INTERRUPTEUR_CHAINE_RENDUS = 'COPILOT_CHAINE_RENDUS';
export const OUTIL_ETAT_CHAINE = 'studio_etat_chaine';
export const SOURCE_CHAINE = 'MimmozIA · Chaîne des rendus';

/** SEULE la valeur exacte « actif » allume. */
export function chaineRendusActif(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_CHAINE_RENDUS) === 'actif';
}

/* ─── Outil (lecture seule) ─── */

export const OUTIL_ETAT_CHAINE_DEF: OutilDef = {
  name: OUTIL_ETAT_CHAINE,
  description:
    'CHAÎNE DES RENDUS (lecture seule, aucun jeton) : dit ce qui partira avec le prochain rendu de la conversation — ' +
    'version des plans d’architecte (« pd1-… ») et vérification de la maquette rendue, plan de visite validé dans le Studio ' +
    '(visite 360°), séquence du film (calculée au lancement d’un film au scénario validé) — et si la DPGF de la maquette ' +
    'alimente le bilan. QUAND : « quelle version des plans pour le film ? », « le plan de visite sera-t-il utilisé ? », ' +
    '« la DPGF est-elle dans le bilan ? ». `type` facultatif : film, visite360 ou image. Ne lance rien ; cite les phrases ' +
    'renvoyées sans les reformuler en promesse.',
  input_schema: {
    type: 'object',
    properties: { type: { type: 'string', enum: ['film', 'visite360', 'image'], description: 'Rendu visé (facultatif).' } },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

/** Liste ajoutée à TOOLS (en fin de liste) : vide si l'interrupteur est éteint. */
export function outilsChaineRendus(lire: (k: string) => string | undefined): OutilDef[] {
  return chaineRendusActif(lire) ? [OUTIL_ETAT_CHAINE_DEF] : [];
}

/** Phrase insérée dans la règle 4sexvicies : chaîne vide si l'interrupteur est éteint (prompt d'avant à l'octet). */
export function consigneChaineRendus(lire: (k: string) => string | undefined): string {
  return chaineRendusActif(lire)
    ? "Quand la page transmet la DPGF de la maquette, calculer_bilan_financier (mode programme, avec sdp_m2) en tire SEUL le poste travaux par corps d'état : ne passe ni travaux_eur ni cout_travaux_eur_m2_sdp, et dis les notes travaux_dpgf (total partiel tant que des lignes sont à renseigner). Pour savoir quelle version des plans, quel plan de visite ou quelle séquence partira avec un rendu, appelle studio_etat_chaine. "
    : '';
}

const MOTIF_CHAINE = /version des plans|\bpd1-|plan de (la )?visite|parcours de (la )?visite|points? de vue de la visite|s[ée]quence du film|cha[iî]ne des rendus|\bdpgf\b/i;

/** Le tour (ou la réponse précédente) parle-t-il de la chaîne ? (outil proposé au tour ; interrupteur vérifié par l'appelant) */
export function chainePertinente(textes: readonly string[]): boolean {
  return textes.some((t) => MOTIF_CHAINE.test(t ?? ''));
}

/* ─── Lecture de la conversation ─── */

/** Commandes du Studio dont le compte rendu porte la chaîne. */
export const COMMANDE_PLANS = 'plans-architecte';
export const COMMANDE_PLAN_VISITE = 'montrer-plan-visite';
/** `params.type` de la trace qui range le plan reçu (PONT-VISITE-1, `memoirePlanVisite.ts › TYPE_TRACE_PLAN_VISITE`). */
export const TYPE_TRACE_PLAN_VISITE = 'plan-visite';

/** Dépôt : traces du Studio de la conversation (copilot_action_runs, origine studio, commande donnée), plus récentes d'abord. */
export interface DepotChaine {
  tracesCommandeStudio?(userId: string, conversationId: string, commande: string, limite: number): Promise<TraceLue[] | null>;
}

const estCompteRenduPlanVisite = (t: TraceLue): boolean =>
  t.params?.['origine'] === 'studio' && t.params?.['type'] === 'compte-rendu' && t.params?.['commande'] === COMMANDE_PLAN_VISITE && t.params?.['statut'] === 'fait';

/**
 * PURE — plan de visite de la conversation relu dans ses traces (même règle que PONT-VISITE-1 › planVisiteDesTraces) :
 * le DERNIER compte rendu « montrer-plan-visite » réussi décide ; son plan est la trace « plan-visite » de la même
 * requête, relue sans confiance. undefined : aucun compte rendu de ce genre ; null : le dernier n'avait pas de plan valable.
 */
export function planVisiteDesTraces(traces: readonly TraceLue[]): PlanVisiteValide | null | undefined {
  const crs = traces.filter(estCompteRenduPlanVisite)
    .map((t, i) => ({ t, i, q: Date.parse(t.createdAt ?? '') }))
    .sort((a, b) => (Number.isFinite(a.q) && Number.isFinite(b.q) && a.q !== b.q ? a.q - b.q : a.i - b.i));
  const dernier = crs[crs.length - 1]?.t;
  if (!dernier) return undefined;
  const requete = dernier.params?.['requeteId'];
  const t = traces.find((x) => x.params?.['origine'] === 'studio' && x.params?.['type'] === TYPE_TRACE_PLAN_VISITE && x.params?.['requeteId'] === requete);
  if (!t) return null;
  const l = lirePlanVisitePourTravail(t.params?.['planVisite']);
  return l.ok ? l.plan : null;
}

/** PURE — ligne dite à l'utilisateur sur le plan de visite (mêmes mots que la feuille « Visite 360° » du site). */
export function lignePlanVisite(plan: PlanVisiteValide | null | undefined): string {
  if (!plan) return 'Aucun plan de visite validé reçu du Studio : la visite calculera ses points de vue elle-même.';
  const n = plan.points.length;
  const depart = plan.depart ? plan.points.find((p) => p.id === plan.depart)?.titre ?? null : null;
  return `Plan de visite validé dans le Studio : ${n} point${n > 1 ? 's' : ''} de vue${depart ? `, départ : ${depart}` : ''} ; la visite l’utilisera.`;
}

async function traces(depot: DepotChaine, userId: string, conversationId: string, commande: string, limite: number): Promise<TraceLue[]> {
  if (!depot.tracesCommandeStudio) return [];
  try { return (await depot.tracesCommandeStudio(userId, conversationId, commande, limite)) ?? []; } catch { return []; }
}

/* ─── Séquence du film ─── */

/** Taille admise par la base pour `options.sequence_film` (migration c2_options_chaine_rendus). */
export const TAILLE_MAX_SEQUENCE = 262144;
export const NOTE_SEQUENCE_SANS_DESSIN = 'Séquence du film non jointe : aucun bâtiment dessiné n’est enregistré pour ce projet ; la machine de rendu planifiera les plans du scénario elle-même.';
export const NOTE_SEQUENCE_SCENARIO_MODIFIE = 'Séquence du film non jointe : sa préparation aurait modifié le scénario validé (ordre ou durée des plans) ; la machine de rendu suit le scénario validé tel quel.';

/**
 * Séquence d'un film au scénario VALIDÉ (empreinte `sf` du devis), calculée par FILM-1 sur le bâtiment dessiné. Jamais
 * une séquence d'un autre scénario : si la préparation (alternance, durée, photoréalisme) change le scénario, rien n'est joint (dit).
 */
export function sequenceDuFilm(modele: unknown, scenario: ScenarioFilm | null, sf: string | null): { sequence: SequenceFilm | null; note: string | null } {
  if (!scenario || !sf) return { sequence: null, note: null };
  if (!modele) return { sequence: null, note: NOTE_SEQUENCE_SANS_DESSIN };
  let f: ReturnType<typeof preparerFilm>;
  try { f = preparerFilm({ modele, scenario }); } catch {
    return { sequence: null, note: 'Séquence du film non préparée (calcul interrompu) : la machine de rendu planifiera les plans du scénario elle-même.' };
  }
  if (!f.ok) return { sequence: null, note: `Séquence du film non jointe (${f.erreurs.join(' ; ')}) : la machine de rendu planifiera les plans du scénario elle-même.` };
  if (empreinteScenario(f.scenario) !== sf) return { sequence: null, note: NOTE_SEQUENCE_SCENARIO_MODIFIE };
  if (tailleTexteJsonb(f.sequence) > TAILLE_MAX_SEQUENCE) return { sequence: null, note: 'Séquence du film non jointe : document trop volumineux pour la base ; la machine de rendu planifiera les plans du scénario elle-même.' };
  return { sequence: f.sequence, note: null };
}

/* ─── Options d'un travail ─── */

export const NOTE_CHAINE_NON_TRANSMISE = 'Version non vérifiée : la base n’accepte pas encore les informations de la chaîne (version des plans, plan de visite, séquence) ; le rendu part sans elles.';

export interface EntreeChaineTravail {
  readonly type: string;
  readonly userId: string;
  readonly conversationId: string;
  readonly depot: DepotChaine;
  /** Bâtiment dessiné du rendu (film seulement) ; null : aucun. */
  readonly modele?: unknown;
  /** Scénario validé du devis et son empreinte (film seulement). */
  readonly scenario?: ScenarioFilm | null;
  readonly empreinteScenario?: string | null;
}

export interface ChaineTravail {
  readonly versionPlans: string | null;
  readonly planVisite: PlanVisiteValide | null;
  readonly sequence: boolean;
}

export type IssueChaineTravail =
  | { readonly ok: true; readonly cles: Partial<Record<CleChaine, unknown>>; readonly notes: string[]; readonly resume: ChaineTravail }
  | { readonly ok: false; readonly message: string };

/**
 * Clés de la chaîne pour UN travail créé par le chat (SITE-CHAINE-1 § 7, PONT-VISITE-1 § 5.1) : version des plans du
 * dernier dossier de plans, plan de visite (visite 360°), séquence (film). Refus (rien n'est créé) dans les cas où la
 * machine de rendu refuserait avant tout calcul (plan ou séquence d'une autre version que les plans).
 */
export async function chaineDuTravail(e: EntreeChaineTravail): Promise<IssueChaineTravail> {
  const vp = versionPlansConnue({ traces: await traces(e.depot, e.userId, e.conversationId, COMMANDE_PLANS, 10) });
  const planVisite = e.type === 'visite360' ? planVisiteDesTraces(await traces(e.depot, e.userId, e.conversationId, COMMANDE_PLAN_VISITE, 20)) ?? null : null;
  const notes: string[] = [];
  let sequence: SequenceFilm | null = null;
  if (e.type === 'film') {
    const s = sequenceDuFilm(e.modele ?? null, e.scenario ?? null, e.empreinteScenario ?? null);
    sequence = s.sequence;
    if (s.note) notes.push(s.note);
  }
  const ch = optionsChaineRendu({ type: e.type, versionPlans: vp.version, sequence, planVisite });
  if (!ch.ok) return { ok: false, message: ch.message };
  notes.push(...ch.notes);
  // Aucune version des plans transmise : la règle le dit (« Version non vérifiée… »), jamais en silence.
  if (!ch.cles.version_plans && ch.verdict && !ch.verdict.aJour) notes.push(ch.verdict.message);
  return { ok: true, cles: ch.cles, notes, resume: { versionPlans: (ch.cles.version_plans as string | undefined) ?? null, planVisite: (ch.cles.plan_visite as PlanVisiteValide | undefined) ?? null, sequence: ch.cles.sequence_film !== undefined } };
}

/** Les options portent-elles au moins une clé de la chaîne ? */
export function aDesClesChaine(o: Record<string, unknown>): boolean {
  return CLES_CHAINE.some((k) => o[k] !== undefined);
}

/* ─── DPGF → bilan ─── */

export interface LotDpgf { readonly code?: string; readonly libelle: string; readonly montantHT: number; readonly origine?: string }
export interface TravauxDpgf {
  readonly lots: readonly LotDpgf[];
  readonly source: string;
  /** Taux d'aléas de la DPGF en FRACTION (0,05 = 5 %), comme `Dpgf.aleas.taux` ; null : inconnu. */
  readonly aleasTaux: number | null;
  readonly lignesARenseigner: number;
  readonly complet: boolean;
  /** CHIFFRAGE-1 : coefficient régional (0,5 à 2), département et date de valeur de la DPGF — présents seulement si la page les transmet. */
  readonly coefficientRegional?: number;
  readonly departement?: string;
  readonly dateValeur?: string;
}

const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Lecture SANS confiance de la DPGF transmise par la page (contexte `travauxDpgf`, forme décrite par BIM-CHIFFRAGE-3 § 6 :
 * `{ lots, source, aleasTaux, lignesARenseigner, complet }`, calculée par `src/lib/bim/dpgfVersBilan.ts`), plus
 * `totalLotsHT` = somme des `montantHT` des lots : le contexte peut être RÉDUIT par sanitizeContext (taille plafonnée) ;
 * une liste de lots tronquée ne doit jamais sous-estimer les travaux en silence → somme ≠ total : refusée. null : absente
 * ou illisible (le bilan reste celui d'avant). Jamais lue dans l'entrée d'outil du modèle.
 */
export function travauxDpgfDuContexte(brut: unknown): TravauxDpgf | null {
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut)) return null;
  const b = brut as Record<string, unknown>;
  if (!Array.isArray(b.lots) || b.lots.length === 0 || b.lots.length > 40) return null;
  const lots: LotDpgf[] = [];
  for (const l of b.lots) {
    if (typeof l !== 'object' || l === null) return null;
    const x = l as Record<string, unknown>;
    const libelle = texte(x.libelle, 120);
    if (!libelle || !fini(x.montantHT) || x.montantHT <= 0 || x.montantHT > 1e10) return null;
    const code = texte(x.code, 8);
    const origine = texte(x.origine, 300);
    lots.push({ ...(code ? { code } : {}), libelle, montantHT: x.montantHT, ...(origine ? { origine } : {}) });
  }
  const source = texte(b.source, 400);
  if (!source) return null;
  const somme = lots.reduce((t, l) => t + l.montantHT, 0);
  if (!fini(b.totalLotsHT) || Math.abs(somme - b.totalLotsHT) > 1) return null;
  const aleasTaux = fini(b.aleasTaux) && b.aleasTaux >= 0 && b.aleasTaux <= 0.3 ? b.aleasTaux : null;
  const lignes = fini(b.lignesARenseigner) && Number.isInteger(b.lignesARenseigner) && b.lignesARenseigner >= 0 ? b.lignesARenseigner : 0;
  // CHIFFRAGE-1 : champs facultatifs, lus sans confiance ; absents du contexte → objet identique à avant.
  const coef = fini(b.coefficientRegional) && b.coefficientRegional >= 0.5 && b.coefficientRegional <= 2 ? b.coefficientRegional : null;
  const dep = typeof b.departement === 'string' && /^(\d{2,3}|2[AB])$/.test(b.departement.trim()) ? b.departement.trim() : null;
  const dateValeur = typeof b.dateValeur === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(b.dateValeur.trim()) ? b.dateValeur.trim() : null;
  return {
    lots, source, aleasTaux, lignesARenseigner: lignes, complet: b.complet === true && lignes === 0,
    ...(coef !== null ? { coefficientRegional: coef } : {}), ...(dep ? { departement: dep } : {}), ...(dateValeur ? { dateValeur } : {}),
  };
}

const eur = (v: number): string => `${Math.round(v).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} €`;

/** Phrase de l'état de la DPGF (outil studio_etat_chaine). */
export function ligneDpgf(d: TravauxDpgf | null): string {
  if (!d) return 'Aucune DPGF de la maquette transmise par la page : le bilan du chat garde le coût des travaux donné ou le ratio.';
  const total = d.lots.reduce((s, l) => s + l.montantHT, 0);
  return `DPGF de la maquette transmise (${d.lots.length} corps d’état, ${eur(total)} HT) : le bilan programme du chat en tire le poste travaux${d.complet ? '' : ` — ${d.lignesARenseigner} ligne(s) à renseigner : total PARTIEL`}.`;
}

/**
 * Complément du bilan programme (calculer_bilan_financier avec sdp_m2) tiré de la DPGF : lots → `travauxParLot`, aléas de
 * la DPGF en % (si l'utilisateur n'en a pas donné), notes à dire. Même règle que `programmeAvecDpgf` du site.
 */
export function complementDpgf(d: TravauxDpgf): ComplementProgramme {
  const total = d.lots.reduce((s, l) => s + l.montantHT, 0);
  return {
    travauxParLot: { lots: d.lots, source: d.source },
    aleasPct: d.aleasTaux === null ? null : Math.round(d.aleasTaux * 100000) / 1000,
    notes: [
      `Coût des travaux tiré de la DPGF de la maquette (${d.lots.length} corps d’état, ${eur(total)} HT) : un autre coût des travaux donné n’est pas compté.`,
      ...(d.complet ? [] : [`${d.lignesARenseigner} ligne(s) de la DPGF à renseigner : le coût des travaux est PARTIEL (sous-estimé).`]),
    ],
    // CHIFFRAGE-1 : seulement si la page a transmis ces champs (sinon objet identique à avant).
    ...(d.coefficientRegional !== undefined || d.departement !== undefined || d.dateValeur !== undefined
      ? { dpgf: { coefficientRegional: d.coefficientRegional ?? null, departement: d.departement ?? null, dateValeur: d.dateValeur ?? null } } : {}),
  };
}

/* ─── Exécution de l'outil ─── */

export interface EnvChaine {
  readonly userId: string | null;
  readonly conversationId: string | null;
  readonly depot: DepotChaine;
  readonly travauxDpgf: TravauxDpgf | null;
}

export async function executerEtatChaine(input: Record<string, unknown>, env: EnvChaine): Promise<ResultatOutil> {
  const type = input.type === 'film' || input.type === 'visite360' || input.type === 'image' ? input.type : null;
  const dpgf = ligneDpgf(env.travauxDpgf);
  if (!env.userId || !env.conversationId) {
    return { status: 'partial', source: SOURCE_CHAINE, data: { dpgf }, message: `Ouvrez une conversation du projet pour lire la chaîne des rendus. ${dpgf}` };
  }
  const vp = versionPlansConnue({ traces: await traces(env.depot, env.userId, env.conversationId, COMMANDE_PLANS, 10) });
  const pv = planVisiteDesTraces(await traces(env.depot, env.userId, env.conversationId, COMMANDE_PLAN_VISITE, 20));
  const types = type ? [type] : ['film', 'visite360', 'image'] as const;
  const verification = Object.fromEntries(types.map((t) => [t, etatVersionAvantLancement(t, vp.version, true).message]));
  const plans = vp.version
    ? `Version des plans : ${vp.version} (dernier dossier de plans d’architecte de la conversation).`
    : vp.dossierProduit ? 'Le dernier dossier de plans de la conversation ne porte pas de version : aucune version transmise.' : 'Aucun dossier de plans d’architecte produit dans cette conversation.';
  const visite = lignePlanVisite(pv ?? null);
  const film = 'Séquence du film : calculée au lancement d’un film au scénario validé, sur le bâtiment dessiné, et jointe seulement si elle suit exactement ce scénario.';
  const lignes = [plans, ...Object.values(verification), ...(!type || type === 'visite360' ? [visite] : []), ...(!type || type === 'film' ? [film] : []), dpgf];
  return {
    status: 'ok', source: SOURCE_CHAINE,
    data: { version_plans: vp.version, dossier_plans: vp.dossierProduit, verification, plan_visite: pv ? { points: pv.points.length, depart: pv.depart } : null, dpgf, a_dire: lignes },
    message: `Cite ces lignes telles quelles, sans promettre de rendu : ${lignes.join(' ')}`,
  };
}
