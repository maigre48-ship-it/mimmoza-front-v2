// supabase/functions/copilot-chat/agent/carte-programme.ts
// =============================================================================
// CARTE-PROGRAMME-1 — nombre de logements souhaité et marge cible dans la mission à la carte (B5 / B8 de LIVRABLES-UX-1).
//
// Constat de production du 15/12 : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements, prix du
// foncier 100 000 € » → M06 sortait le plafond théorique (24 logements, SHAB 1 508 m²) et M07 / M13 le reprenaient : les
// 12 logements demandés n'étaient transmis à aucun module. La marge cible du bilan était toujours le défaut du moteur
// (18 % du CA HT), même quand la conversation en donnait une (« marge 10 % »).
//
// INTERRUPTEUR : COPILOT_CARTE_PROGRAMME=actif (ÉTEINT par défaut, lu par `_shared/config/interrupteurs.ts`).
// Éteint : rien de ce module n'est appelé (schéma de mission_carte, bloc, validation, préalables, M06, M13 : d'avant).
// Allumé :
//   1. configurateur : champs « Nombre de logements souhaité (facultatif) » et « Marge cible (% du CA HT, facultatif) »
//      PRÉREMPLIS avec les valeurs ÉCRITES dans le message de l'utilisateur (lecteurs déterministes ci-dessous), sinon
//      avec les paramètres de l'outil (`nombre_logements`, `surface_moyenne_logement_m2`, `marge_cible_pct`, ajoutés au
//      schéma seulement allumé) ; la surface moyenne citée accompagne le nombre (sinon 62 m² SHAB, défaut du moteur) ;
//   2. M06 : le plafond est calculé comme avant ; le programme souhaité (N × surface moyenne de SHAB) est RETENU s'il tient
//      dans l'enveloppe (SHAB du plafond), marqué comme le programme retenu de la mission (même marque que la variante
//      retenue, VARIANTE-MISSION-2 : M07, M13, M17, M18 et le pont projet le lisent déjà), le plafond étant présenté à
//      côté ; sinon il est dit NON retenu avec la raison, et le plafond est proposé (la suite reste sur le plafond) ;
//   3. M13 : la marge cible saisie remplace le défaut du moteur pour la charge foncière admissible (source dite).
// Module pur (aucune E/S). Aucune opération de facturation.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { Bloc, BlocConfigurateurMission, ProgrammeSouhaiteDevis, ValeurPreremplieDevis } from '../../_shared/conversation/blocs.ts';
import {
  decimalFr, logementsSouhaitesNet, margeCibleNet, surfaceMoyenneNet, type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import type { Executeur, Prealable, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import {
  SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2, nombreLogementsUnique, texteTypologies, traceLogements, type TypoLogement,
} from '../../_shared/programme/nombreLogements.ts';
import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';

export const INTERRUPTEUR_CARTE_PROGRAMME = 'COPILOT_CARTE_PROGRAMME';

/** SEULE la valeur exacte « actif » allume le lot (secret individuel, sinon la liste COPILOT_INTERRUPTEURS). */
export function carteProgrammeActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_CARTE_PROGRAMME) === 'actif';
}

/** Paramètres ajoutés au schéma de `mission_carte` (interrupteur allumé seulement : goldens éteints inchangés). */
export const PROPRIETES_PROGRAMME_SOUHAITE = {
  nombre_logements: {
    type: 'number',
    description: 'Nombre de logements SOUHAITÉ par l’utilisateur (ex. « 12 logements » → 12), SEULEMENT s’il l’a donné. Il préremplit ' +
      'le champ du configurateur ; M06 le retient s’il tient dans l’enveloppe constructible. Jamais estimé : sinon, omets-le.',
  },
  surface_moyenne_logement_m2: {
    type: 'number',
    description: 'Surface habitable moyenne d’un logement en m² SHAB, SEULEMENT si l’utilisateur l’a donnée (ex. « 70 m² en moyenne »). Sinon, omets-la (défaut du moteur : 62 m²).',
  },
  marge_cible_pct: {
    type: 'number',
    description: 'Marge cible du promoteur en % du CA HT, SEULEMENT si l’utilisateur l’a donnée dans la conversation (ex. « marge 10 % » → 10). ' +
      'Elle préremplit le champ du configurateur ; le bilan M13 calcule la charge foncière admissible avec elle. Sinon, omets-la (défaut du moteur : 18 %).',
  },
} as const;

/** Clés de saisie de la mission (validation → préalables de M06 / M13), conservées avec les autres saisies en cas d'attente. */
export const CHAMP_LOGEMENTS_SOUHAITES = 'logements_souhaites';
export const CHAMP_SURFACE_MOYENNE_SOUHAITEE = 'surface_moyenne_logement_m2';
export const CHAMP_MARGE_CIBLE_SAISIE = 'marge_cible_pct_ca';
/** Clés des données des préalables. */
export const CLE_PREALABLE_PROGRAMME_SOUHAITE = 'programme_souhaite';
export const CLE_PREALABLE_MARGE_CIBLE = 'marge_cible_saisie';
/** Code du programme retenu porté par M06 (même marque que la variante retenue : `variante_retenue` / `programme_variante`). */
export const CODE_PROGRAMME_SOUHAITE = 'PS';
/** Sources écrites partout où les valeurs sont reprises. */
export const SOURCE_LOGEMENTS_SOUHAITES = 'nombre de logements souhaité par l’utilisateur (configurateur de la mission)';
export const SOURCE_MARGE_CIBLE_SAISIE = 'marge cible saisie par l’utilisateur (configurateur de la mission)';

const sansBlocs = (t: string) => t.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/[  ]/g, ' ');

/**
 * Nombre de logements ÉCRIT dans le message (« 12 logements », « programme de 12 appartements »). Ignoré : un nombre
 * précédé de « plus de », « moins de », « dès », « à partir de », « au-delà de » (une règle citée, pas un programme) ou
 * suivi de « sociaux » / « LLS ». Le premier nombre admis est rendu ; null sinon. Pur.
 */
export function logementsDeLaDemande(message: string): number | null {
  const t = sansBlocs(message);
  const re = /(?<![\d.,])(\d{1,3})\s*(?:logements?|lgts?|appartements?)\b(?!\s*(?:sociaux|sociales?|aidés?|LLS)\b)/giu;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const avant = t.slice(Math.max(0, m.index - 20), m.index).toLowerCase();
    if (/(plus de|moins de|dès|à partir de|au-delà de|au dela de|seuil de)\s*$/.test(avant)) continue;
    const n = logementsSouhaitesNet(Number(m[1]));
    if (n !== undefined) return n;
  }
  return null;
}

/** Surface moyenne d'un logement ÉCRITE dans le message (« surface moyenne 70 m² », « 65 m² en moyenne »). null sinon. Pur. */
export function surfaceMoyenneDeLaDemande(message: string): number | null {
  const t = sansBlocs(message);
  const m = /surface\s+(?:habitable\s+)?moyenne\s*(?:de\s+|:\s*|d['’]environ\s+|d['’]\s*)?(\d{2,3}(?:[,.]\d)?)\s*m(?:²|2)/iu.exec(t)
    ?? /(\d{2,3}(?:[,.]\d)?)\s*m(?:²|2)\s*(?:SHAB\s*|habitables?\s*)?(?:en\s+moyenne|de\s+moyenne|par\s+logement|chacun)/iu.exec(t);
  const v = m ? surfaceMoyenneNet(m[1]) : undefined;
  return v ?? null;
}

/** Marge cible ÉCRITE dans le message (« marge 10 % », « marge cible de 12,5 % », « 10 % de marge »). null sinon. Pur. */
export function margeCibleDeLaDemande(message: string): number | null {
  const t = sansBlocs(message);
  const m = /marge(?:\s+(?:cible|promoteur|nette|visée|attendue))?(?:\s+(?:de|à|a|:|minimum|minimale|d['’]au\s+moins))*\s*(\d{1,2}(?:[,.]\d{1,2})?)\s*%/iu.exec(t)
    ?? /(\d{1,2}(?:[,.]\d{1,2})?)\s*%\s*de\s+marge/iu.exec(t);
  const v = m ? margeCibleNet(m[1]) : undefined;
  return v ?? null;
}

const vide: ValeurPreremplieDevis = { valeur: null, origine: null };
function prerempli(duMessage: number | null, outil: number | undefined): ValeurPreremplieDevis {
  if (duMessage !== null) return { valeur: duMessage, origine: 'message' };
  return outil !== undefined ? { valeur: outil, origine: 'outil' } : vide;
}

/**
 * Valeurs préremplies : celles ÉCRITES par l'utilisateur dans son message priment ; à défaut les paramètres transmis par
 * l'assistant (valeur citée plus haut dans la conversation), bornés, jamais corrigés ; sinon champ vide. Pur.
 */
export function programmeSouhaitePrerempli(input: Record<string, unknown>, messageUtilisateur: unknown): ProgrammeSouhaiteDevis {
  const msg = typeof messageUtilisateur === 'string' && messageUtilisateur.trim() ? messageUtilisateur : '';
  return {
    logements: prerempli(msg ? logementsDeLaDemande(msg) : null, logementsSouhaitesNet(input.nombre_logements)),
    surfaceMoyenneM2: prerempli(msg ? surfaceMoyenneDeLaDemande(msg) : null, surfaceMoyenneNet(input.surface_moyenne_logement_m2)),
    margeCiblePct: prerempli(msg ? margeCibleDeLaDemande(msg) : null, margeCibleNet(input.marge_cible_pct)),
  };
}

/** Valeurs reprises d'une validation refusée (nouveau devis) : origine « validation ». Pur. */
export function programmeSouhaiteDeValidation(v: ValidationMission): ProgrammeSouhaiteDevis {
  const r = (x: number | undefined): ValeurPreremplieDevis => (x !== undefined ? { valeur: x, origine: 'validation' } : vide);
  return { logements: r(logementsSouhaitesNet(v.logementsSouhaites)), surfaceMoyenneM2: r(surfaceMoyenneNet(v.surfaceMoyenneM2)), margeCiblePct: r(margeCibleNet(v.margeCiblePct)) };
}

/** Pose les champs sur le configurateur (bloc rendu avec `programmeSouhaite`). */
export function avecProgrammeSouhaite(bloc: BlocConfigurateurMission, p: ProgrammeSouhaiteDevis): BlocConfigurateurMission {
  return { ...bloc, programmeSouhaite: p };
}

/** Note ajoutée au message de l'outil (proposer / devis) : ce que le configurateur porte, à dire tel quel. */
export function noteProgrammeSouhaite(p: ProgrammeSouhaiteDevis): string {
  const lg = p.logements.valeur, sm = p.surfaceMoyenneM2.valeur, mc = p.margeCiblePct.valeur;
  return (lg !== null
    ? ` Nombre de logements souhaité : ${lg}${sm !== null ? ` (surface moyenne ${decimalFr(sm)} m² SHAB)` : ''}, PRÉREMPLI dans le configurateur (champ « Nombre de logements souhaité », modifiable) ; ` +
      'M06 le retient s’il tient dans l’enveloppe constructible du PLU lu (sinon il le dit et propose le plafond), et le bilan M13 et la maquette M07 sont calculés sur lui. ' +
      'Écris « programme souhaité : N logements, retenu par M06 s’il tient dans l’enveloppe » — jamais un gabarit ni un nombre de logements affirmé.'
    : ' Aucun nombre de logements n’a été donné : le configurateur porte un champ facultatif « Nombre de logements souhaité » (sans lui, M06 retient le plafond théorique).') +
    (mc !== null
      ? ` Marge cible : ${decimalFr(mc)} % du CA HT, PRÉREMPLIE dans le configurateur (champ « Marge cible », modifiable) ; le bilan M13 calcule la charge foncière admissible avec elle.`
      : ' Aucune marge cible n’a été donnée : champ « Marge cible » vide, le bilan M13 prend la valeur par défaut du moteur (18 % du CA HT) et le dit.');
}

/** Saisies de la mission portées par la validation (objet vide sans valeur : saisies d'avant). Pur. */
export function saisieProgrammeSouhaite(v: ValidationMission): Record<string, number> {
  const lg = logementsSouhaitesNet(v.logementsSouhaites), sm = surfaceMoyenneNet(v.surfaceMoyenneM2), mc = margeCibleNet(v.margeCiblePct);
  return {
    ...(lg !== undefined ? { [CHAMP_LOGEMENTS_SOUHAITES]: lg } : {}),
    ...(lg !== undefined && sm !== undefined ? { [CHAMP_SURFACE_MOYENNE_SOUHAITEE]: sm } : {}),
    ...(mc !== undefined ? { [CHAMP_MARGE_CIBLE_SAISIE]: mc } : {}),
  };
}

export interface ProgrammeSouhaite { readonly logements: number; readonly surface_moyenne_m2: number | null }

/** Préalable de M06 enrichi : le programme souhaité (s'il est dans les saisies) est rendu avec les données d'origine. */
export function avecProgrammeSouhaitePrealable(pre: Prealable): Prealable {
  return async (c) => {
    const d = await pre(c);
    const lg = logementsSouhaitesNet(c.saisies[CHAMP_LOGEMENTS_SOUHAITES]);
    if (lg === undefined) return d;
    const ps: ProgrammeSouhaite = { logements: lg, surface_moyenne_m2: surfaceMoyenneNet(c.saisies[CHAMP_SURFACE_MOYENNE_SOUHAITEE]) ?? null };
    return { ...(d ?? {}), [CLE_PREALABLE_PROGRAMME_SOUHAITE]: ps };
  };
}

/** Préalable de M13 enrichi : la marge cible saisie (si elle est dans les saisies) est rendue avec les données d'origine. */
export function avecMargeCiblePrealable(pre: Prealable): Prealable {
  return async (c) => {
    const d = await pre(c);
    const mc = margeCibleNet(c.saisies[CHAMP_MARGE_CIBLE_SAISIE]);
    return mc === undefined ? d : { ...(d ?? {}), [CLE_PREALABLE_MARGE_CIBLE]: { valeur_pct: mc, source: SOURCE_MARGE_CIBLE_SAISIE } };
  };
}

/** Programme souhaité relu dans les données du préalable de M06 (null : aucun). */
export function programmeSouhaiteDuPrealable(prealable: Readonly<Record<string, unknown>> | undefined): ProgrammeSouhaite | null {
  const p = prealable?.[CLE_PREALABLE_PROGRAMME_SOUHAITE];
  if (!p || typeof p !== 'object') return null;
  const r = p as Record<string, unknown>;
  const lg = logementsSouhaitesNet(r.logements);
  return lg !== undefined ? { logements: lg, surface_moyenne_m2: surfaceMoyenneNet(r.surface_moyenne_m2) ?? null } : null;
}

/** Marge cible relue dans les données du préalable de M13 (null : aucune). */
export function margeCibleDuPrealable(prealable: Readonly<Record<string, unknown>> | undefined): number | null {
  const p = prealable?.[CLE_PREALABLE_MARGE_CIBLE];
  if (!p || typeof p !== 'object') return null;
  return margeCibleNet((p as Record<string, unknown>).valeur_pct) ?? null;
}

/**
 * Typologies indicatives d'un programme de N logements : la répartition PAR DÉFAUT de la maquette proposée (planPropose.ts,
 * `listeTypologies` : 25 % T2, 50 % T3, 25 % T4, mêmes arrondis) — la maquette de M07 dessine donc les mêmes. Pur.
 */
export function typologiesParDefaut(n: number): Partial<Record<TypoLogement, number>> {
  const t2 = Math.round(n * 0.25), t4 = Math.round(n * 0.25), t3 = Math.max(0, n - t2 - t4);
  return { ...(t2 > 0 ? { T2: t2 } : {}), ...(t3 > 0 ? { T3: t3 } : {}), ...(t4 > 0 ? { T4: t4 } : {}) };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const arr2 = (v: number) => Math.round(v * 100) / 100;
const fr = (n: number): string => { const [e, d] = String(Math.round(n * 100) / 100).split('.'); return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };
const m2 = (n: number) => `${fr(Math.round(n))} m²`;

/**
 * Résultat de M06 avec le programme souhaité (pur) :
 *   · tient dans l'enveloppe (SHAB souhaitée ≤ SHAB du plafond) → `donnees` porte le programme RETENU (`sdp_m2`, `shab_m2`,
 *     `logements`, typologies, trace du nombre, marque `variante_retenue: 'PS'` et `programme_variante` avec
 *     `origine: 'souhaite'` et le plafond) ; un bloc présente le plafond et le retenu côte à côte ;
 *   · ne tient pas → `donnees` d'avant + `programme_souhaite.appliquee = false` et la raison ; un bloc le dit et propose le plafond.
 * M06 déjà marqué (variante retenue d'une autre source) ou programme confirmé par l'utilisateur : rendu tel quel, raison dite.
 */
export function appliquerProgrammeSouhaite(res: ResultatModule, ps: ProgrammeSouhaite): ResultatModule {
  const d = obj(res.donnees);
  const sdp = pos(d.sdp_m2), shab = pos(d.shab_m2), lgPlafond = pos(d.logements);
  const S = ps.surface_moyenne_m2 ?? SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2;
  const sourceS = ps.surface_moyenne_m2 !== null ? 'surface moyenne indiquée dans la conversation' : `[H] défaut du moteur de bilan Mimmoza (${SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2} m² SHAB)`;
  const N = ps.logements;
  const shabS = arr2(N * S);
  const refus = (raison: string, proposition: string): ResultatModule => ({
    ...res,
    blocs: [...res.blocs, {
      type: 'texte',
      markdown: [
        `### Programme souhaité (${N} logements) : non retenu`,
        `Vous avez indiqué **${N} logements** au configurateur (surface moyenne ${decimalFr(S)} m² SHAB — ${sourceS}), soit ${m2(shabS)} de SHAB. ${raison}`,
        proposition,
        `\n_${MENTION_PROFESSIONNEL}_`,
      ].filter(Boolean).join('\n').slice(0, 4000),
      resume: `Programme souhaité (${N} logements) non retenu : ${raison}`.slice(0, 280),
    } as Bloc],
    donnees: { ...d, programme_souhaite: { appliquee: false, logements: N, surface_moyenne_m2: S, shab_m2: shabS, raison } },
  });
  if (d.variante_retenue || 'programme_variante' in d) {
    return refus('Une variante retenue dans la conversation est déjà le programme de cette mission : elle prime.', '');
  }
  if (d.programme_confirme === true) {
    return refus('Le programme de cette mission a été confirmé par vous (terrain déjà bâti) : votre réponse, plus récente, prime.', '');
  }
  if (sdp === null || shab === null) {
    return refus('L’enveloppe constructible n’a pas de surface habitable calculée : impossible de vérifier que ce programme y tient.', '');
  }
  const plafond = { sdp_m2: sdp, shab_m2: shab, logements: lgPlafond };
  const auPlus = Math.max(0, Math.floor(shab / S + 1e-9));
  if (shabS > shab + 0.01) {
    return refus(
      `C’est plus que l’enveloppe calculée ci-dessus (${m2(shab)} de SHAB, soit au plus ${auPlus} logements de ${decimalFr(S)} m²) : Mimmoza ne retient pas un programme que les règles lues ne permettent pas.`,
      `\n**Proposition** : la suite de la mission (bilan M13, maquette M07, dossiers) reste sur le **plafond calculé** (${lgPlafond ?? auPlus} logements, ${m2(shab)} de SHAB, ${m2(sdp)} de SDP). Pour un programme plus petit, indiquez au plus ${auPlus} logements (ou une surface moyenne plus petite) dans un nouveau devis.`,
    );
  }
  const ratio = shab / sdp;
  const sdpS = arr2(shabS / ratio);
  const typologies = typologiesParDefaut(N);
  const n = nombreLogementsUnique({ shabM2: shabS, sdpM2: sdpS, declare: { nombre: N, source: SOURCE_LOGEMENTS_SOUHAITES } })!;
  const trace = { ...traceLogements(n), hypothese: `surface moyenne ${decimalFr(S)} m² SHAB par logement (${sourceS})` };
  const source = `${SOURCE_LOGEMENTS_SOUHAITES}, dans l’enveloppe de M06`;
  const bloc: Bloc = {
    type: 'texte',
    markdown: [
      `### Programme retenu pour la suite de la mission : programme souhaité (${N} logements)`,
      `Deux programmes à ne pas confondre : le **plafond calculé** ci-dessus (ce que les règles lues permettent au plus) et le **programme souhaité** que vous avez indiqué au configurateur. Il tient dans l’enveloppe : le bilan (M13), la maquette proposée (M07) et les dossiers de cette mission sont calculés sur ce programme RETENU.`,
      '\n| | Plafond calculé (M06) | Programme retenu (souhaité) |\n|---|---|---|',
      `| Surface de plancher (SDP) | ${m2(sdp)} | ${m2(sdpS)} |`,
      `| Surface habitable vendue (SHAB) | ${m2(shab)} | ${m2(shabS)} |`,
      `| Logements | ${lgPlafond ?? 'non calculé'} | ${N} |`,
      `| Surface moyenne d’un logement | ${lgPlafond ? `${fr(shab / lgPlafond)} m²` : '—'} | ${decimalFr(S)} m² |`,
      `\nSHAB retenue : ${N} logements × ${decimalFr(S)} m² (${sourceS}). SDP retenue : SHAB ÷ ${fr(ratio)} (ratio SHAB / SDP du plafond).`,
      `Typologies indicatives : ${texteTypologies(typologies)} (répartition par défaut 25 % T2, 50 % T3, 25 % T4 — la même que la maquette proposée).`,
      '\nLe programme retenu est un programme d’étude, pas un projet dessiné : à valider par un professionnel.',
    ].join('\n').slice(0, 6000),
    resume: `Programme retenu : ${N} logements souhaités — ${m2(sdpS)} de SDP, ${m2(shabS)} de SHAB (plafond calculé : ${lgPlafond ?? '?'} logements, ${m2(shab)} de SHAB).`.slice(0, 280),
  } as Bloc;
  return {
    ...res,
    blocs: [...res.blocs, bloc],
    donnees: {
      ...d, sdp_m2: sdpS, shab_m2: shabS, logements: N, variante_retenue: CODE_PROGRAMME_SOUHAITE, typologies, logements_trace: trace,
      programme_variante: {
        appliquee: true, origine: 'souhaite', code: CODE_PROGRAMME_SOUHAITE, nom: `Programme souhaité (${N} logements)`,
        sdp_m2: sdpS, shab_m2: shabS, logements: N, logements_sociaux: 0, logements_sociaux_au_prix_bailleur: false, source, plafond,
      },
      programme_souhaite: { appliquee: true, logements: N, surface_moyenne_m2: S, shab_m2: shabS, sdp_m2: sdpS },
    },
  };
}

/** Exécutant de M06 enveloppé : sans programme souhaité au préalable, résultat d'avant (même objet). */
export function avecProgrammeSouhaiteM06(ex: Executeur): Executeur {
  return async (c) => {
    const res = await ex(c);
    const ps = programmeSouhaiteDuPrealable(c.prealable);
    return ps ? appliquerProgrammeSouhaite(res, ps) : res;
  };
}

/** Avertissement de M13 quand le programme souhaité n'a pas été retenu par M06 (null sinon). Pur. */
export function avertissementSouhaitNonRetenu(donneesM06: unknown): string | null {
  const p = obj(obj(donneesM06).programme_souhaite);
  if (p.appliquee !== false) return null;
  return `Programme souhaité (${String(p.logements)} logements) NON retenu par M06 : ${String(p.raison ?? '')} Bilan calculé sur le plafond.`.slice(0, 300);
}
