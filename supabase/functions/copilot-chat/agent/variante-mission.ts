// supabase/functions/copilot-chat/agent/variante-mission.ts
// =============================================================================
// VARIANTE-M07-1 (12/12/2026) — la variante de programme RETENUE dans la conversation (FAISA-SUITE-1, F-4) devient le
// programme du DOSSIER envoyé au service moteur par M07 dans la mission de fond.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : le même que FAISA-SUITE-1 — COPILOT_VARIANTE_RETENUE=actif (et COPILOT_VARIANTES_PROGRAMME=actif).
// ÉTEINT : rien n'est gardé au lancement, l'exécutant de M07 est rendu TEL QUEL (même objet), aucune donnée ni bloc
// en plus. La mission de fond elle-même reste derrière COPILOT_MISSION_ASYNC.
//
//   1. GARDER  au moment où l'utilisateur valide le devis (opération « valider »), la variante retenue À CE MOMENT est
//              rangée dans les réponses de la mission (`point.saisies`, comme le scénario du film choisi au devis) :
//              elle est figée — un choix fait plus tard dans la conversation ne change pas une mission lancée ;
//   2. PASSER  à M07 : le programme de M06 (SDP, SHAB, logements) vu par l'exécutant « dossier projet » est remplacé
//              par celui de la variante (`sortiesMissionAvecVariante`, FAISA-SUITE-1) pour la demande au moteur, l'état
//              du projet et le second bilan ; M06, M13 et les autres modules de la mission ne sont PAS modifiés ;
//   3. DIRE    le résultat de M07 commence par un bloc qui nomme la variante et ses chiffres — ou la raison pour
//              laquelle elle n'a PAS été appliquée (autre terrain, programme confirmé dans la mission, SDP au-dessus du
//              plafond de M06) : dans ce cas le dossier reprend le programme de M06, comme avant.
// Module PUR (aucun réseau, aucune base, aucune horloge). La facturation n'est jamais touchée.
// =============================================================================
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import type { ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { sortiesDepuisLivres } from '../../_shared/mission-file/pontProjet.ts';
import type { ExecuteurLong } from '../../_shared/mission-file/tranche.ts';
import { sortiesMissionAvecVariante, varianteRetenueActif, TOLERANCE_TERRAIN, type CodeVariante, type VarianteRetenue } from './variante-retenue.ts';

/** Clé de la variante gardée dans les réponses de la mission (`point.saisies`). Posée par le SERVEUR seulement. */
export const CHAMP_VARIANTE_MISSION = 'variante_retenue_mission';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const txt = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr = (n: number): string => { const [e, d] = String(Math.round(n * 10) / 10).split('.'); return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };

/**
 * Variante relue dans les réponses d'une mission (jsonb de la base) : null si absente ou incomplète (rien n'est alors
 * appliqué). Reconstruite champ par champ, textes bornés. Pure.
 */
export function lireVarianteMission(saisies: Readonly<Record<string, unknown>> | null | undefined): VarianteRetenue | null {
  const r = obj(saisies?.[CHAMP_VARIANTE_MISSION]);
  const p = obj(r.programme), l = obj(r.logements);
  const code = r.code === 'A' || r.code === 'B' || r.code === 'C' ? r.code as CodeVariante : null;
  const sdp = pos(p.sdp_cible_m2), shab = pos(p.shab_cible_m2), nb = pos(p.nb_logements);
  const source = txt(l.source, 400), formule = txt(l.formule, 200), hypothese = txt(l.hypothese, 400), origine = txt(l.origine, 40);
  if (!code || sdp === null || shab === null || nb === null || !Number.isInteger(nb) || l.logements !== nb || !source || !formule || !hypothese || !origine) return null;
  const typologies: Obj = {};
  for (const k of ['T1', 'T2', 'T3', 'T4', 'T5']) { const n = pos(obj(p.typologies)[k]); if (n !== null && Number.isInteger(n)) typologies[k] = n; }
  return {
    code, nom: txt(r.nom, 120) ?? `Variante ${code}`, mode: r.mode === 'recommandation_validee' ? 'recommandation_validee' : 'choix_explicite',
    programme: {
      nb_logements: nb, typologies, shab_cible_m2: shab, sdp_cible_m2: sdp, gabarit: txt(p.gabarit, 40),
      stationnement: typeof p.stationnement === 'number' && Number.isFinite(p.stationnement) && p.stationnement >= 0 ? p.stationnement : null,
    },
    logements: {
      logements: nb, origine: origine as VarianteRetenue['logements']['origine'], source, formule, hypothese,
      surface_moyenne_m2: pos(l.surface_moyenne_m2), shab_m2: pos(l.shab_m2), sdp_m2: pos(l.sdp_m2),
    },
    logements_sociaux: pos(r.logements_sociaux) !== null && Number.isInteger(r.logements_sociaux) ? r.logements_sociaux as number : 0,
    surface_terrain_m2: pos(r.surface_terrain_m2), type_projet: 'collectif',
    source: txt(r.source, 300) ?? `variante ${code} retenue par l’utilisateur`,
  };
}

/**
 * Réponse à ajouter aux réponses de la mission AU LANCEMENT (validation du devis), ou null : interrupteur éteint, rien
 * de retenu dans la conversation, variante illisible, ou devis sans le module du dossier projet (M07). Pure.
 */
export function saisieVarianteMission(
  v: unknown, codesDuDevis: readonly string[], lire: (k: string) => string | undefined, moduleDossier: string = 'M07',
): Record<string, unknown> | null {
  if (!varianteRetenueActif(lire) || !v || !codesDuDevis.includes(moduleDossier)) return null;
  const relue = lireVarianteMission({ [CHAMP_VARIANTE_MISSION]: v });
  return relue ? { [CHAMP_VARIANTE_MISSION]: relue } : null;
}

export interface VarianteAppliquee {
  /** Résultats livrés vus par M07 : M06 porte le programme de la variante si elle est appliquée ; sinon le MÊME objet. */
  readonly livres: ReadonlyMap<CodeModule, ResultatModule>;
  readonly appliquee: boolean;
  /** Pourquoi la variante n'est pas appliquée (null si elle l'est, ou si M06 n'est pas livré : rien à dire). */
  readonly raison: string | null;
  /** Programme de M06 de la mission (avant remplacement), pour le dire. */
  readonly m06: { readonly sdp_m2: number | null; readonly logements: number | null } | null;
}

/**
 * Programme de la variante posé sur M06 pour M07 SEULEMENT (copie : les résultats de la mission ne sont pas modifiés).
 * Non appliquée — et la raison est rendue — si : la surface du terrain de la variante ou celle de la parcelle de la
 * mission (M01) est inconnue, ou si elles diffèrent de plus de 2 % (variante calculée pour un autre terrain) ; le
 * programme de M06 a été CONFIRMÉ par l'utilisateur dans la mission (terrain bâti : sa réponse, plus récente, prime) ;
 * la SDP de la variante dépasse de plus de 2 % celle de M06 (plafond calculé par la mission). Pure.
 */
export function livresAvecVariante(livres: ReadonlyMap<CodeModule, ResultatModule>, v: VarianteRetenue): VarianteAppliquee {
  const m06 = livres.get('M06');
  const d06 = obj(m06?.donnees);
  const sdp06 = pos(d06.sdp_m2);
  if (!m06 || sdp06 === null) return { livres, appliquee: false, raison: null, m06: null };
  const avant = { sdp_m2: sdp06, logements: pos(d06.logements) };
  const refus = (raison: string): VarianteAppliquee => ({ livres, appliquee: false, raison, m06: avant });
  const parcelle = pos(obj(livres.get('M01')?.donnees).contenance_m2);
  const terrain = v.surface_terrain_m2;
  if (terrain === null || parcelle === null) return refus(`la surface du terrain ${terrain === null ? 'de la variante' : 'de la parcelle de la mission (M01)'} n’est pas connue : impossible de vérifier que la variante a été calculée pour ce terrain`);
  if (Math.abs(parcelle - terrain) > TOLERANCE_TERRAIN * terrain) return refus(`elle a été calculée pour un terrain de ${fr(terrain)} m², la parcelle de cette mission en mesure ${fr(parcelle)}`);
  if (d06.programme_confirme === true) return refus('le programme de cette mission a été confirmé par vous dans la mission (terrain déjà bâti) : votre réponse, plus récente, prime');
  if (v.programme.sdp_cible_m2 > sdp06 * (1 + TOLERANCE_TERRAIN)) return refus(`sa surface de plancher (${fr(v.programme.sdp_cible_m2)} m²) dépasse le plafond calculé par M06 dans cette mission (${fr(sdp06)} m²)`);
  const s = sortiesDepuisLivres(livres);
  const s2 = sortiesMissionAvecVariante(s, v);
  if (s2 === s) return { livres, appliquee: false, raison: null, m06: avant };
  const copie = new Map(livres);
  copie.set('M06', { ...m06, donnees: s2.donnees.M06 as Readonly<Record<string, unknown>> });
  return { livres: copie, appliquee: true, raison: null, m06: avant };
}

const programmeDit = (v: VarianteRetenue): string => `${v.programme.nb_logements} logements (${v.logements.formule}), ${fr(v.programme.sdp_cible_m2)} m² de SDP, ${fr(v.programme.shab_cible_m2)} m² de SHAB`;

/** Bloc placé EN TÊTE du résultat de M07 : quel programme le dossier reprend, et pourquoi. Pur. */
export function blocProgrammeVariante(v: VarianteRetenue, a: VarianteAppliquee, o: { readonly secondBilan: boolean; readonly recalcul?: boolean }): Bloc | null {
  if (!a.appliquee && !a.raison) return null;
  const m06 = a.m06 ? `${a.m06.logements !== null ? `${a.m06.logements} logements, ` : ''}${a.m06.sdp_m2 !== null ? `${fr(a.m06.sdp_m2)} m² de SDP` : 'programme de M06'}` : 'programme de M06';
  if (!a.appliquee) {
    return {
      type: 'texte',
      markdown: `### Variante ${v.code} retenue : non appliquée à ce dossier\nVous aviez retenu la variante ${v.code} (« ${v.nom} ») avant de valider la mission, mais ${a.raison}. Le dossier du service moteur reprend donc le programme de M06 de cette mission (${m06}), comme d’habitude.`.slice(0, 2000),
      resume: `Variante ${v.code} non appliquée : dossier sur le programme de M06.`,
    } as Bloc;
  }
  const colonne = o.secondBilan
    ? ` Dans le second bilan ${o.recalcul ? 'recalculé ' : ''}ci-dessous, le chiffre d’affaires et la colonne « Bilan de M13 (ratio) » sont calculés sur le programme de la variante ${v.code} pour être comparables à la DPGF : cette colonne ne reprend donc pas les montants du bilan de M13 affiché dans la mission.`
    : '';
  const sociaux = v.logements_sociaux > 0 ? ` Les ${v.logements_sociaux} logements sociaux exigés pour cette variante ne sont pas comptés au prix d’un bailleur dans le second bilan (le bilan de la mission n’en compte pas non plus) : à vérifier.` : '';
  return {
    type: 'texte',
    markdown: (`### Programme du dossier projet : variante ${v.code} retenue\nLe dossier envoyé au service moteur reprend le programme de la variante ${v.code} (« ${v.nom} ») que vous avez retenue dans la conversation avant de valider la mission : ${programmeDit(v)} — et non le programme de M06 de cette mission (${m06}), qui reste un plafond théorique. ` +
      `Le bilan de M13 de cette mission reste calculé sur le programme de M06.${colonne}${sociaux}\n\nSource du nombre de logements : ${v.logements.source} ; hypothèse : ${v.logements.hypothese}.`).slice(0, 4000),
    resume: `Dossier projet sur la variante ${v.code} retenue : ${v.programme.nb_logements} logements, ${fr(v.programme.sdp_cible_m2)} m² de SDP.`,
  } as Bloc;
}

/**
 * Avertissement ajouté en tête de la synthèse chiffrée du second bilan (borné à 300 caractères). Une synthèse qui porte
 * déjà 10 avertissements (le maximum du contrat des blocs) est laissée telle quelle : aucun avertissement d'origine
 * n'est retiré, le bloc de tête dit déjà le programme.
 */
function synthesesAverties(blocs: readonly Bloc[], v: VarianteRetenue): Bloc[] {
  const a = `Programme : variante ${v.code} retenue (${v.programme.nb_logements} logements, ${fr(v.programme.sdp_cible_m2)} m² de SDP, ${fr(v.programme.shab_cible_m2)} m² de SHAB) ; le « bilan de M13 » comparé ici est recalculé au ratio sur ce programme, ce n’est pas le bilan de M13 de la mission.`.slice(0, 300);
  return blocs.map((b) => {
    if (b.type !== 'synthese_financiere') return b;
    const avant = (b as { avertissements?: readonly string[] }).avertissements ?? [];
    return avant.length >= 10 ? b : { ...b, avertissements: [a, ...avant] } as Bloc;
  });
}

const donneesVariante = (v: VarianteRetenue, a: VarianteAppliquee): Obj => (a.appliquee
  ? { appliquee: true, code: v.code, nom: v.nom, sdp_m2: v.programme.sdp_cible_m2, shab_m2: v.programme.shab_cible_m2, logements: v.programme.nb_logements, logements_sociaux: v.logements_sociaux, source: v.source, m06_sdp_m2: a.m06?.sdp_m2 ?? null, m06_logements: a.m06?.logements ?? null }
  : { appliquee: false, code: v.code, raison: a.raison });

/**
 * Exécutant long « dossier projet » (M07) qui voit le programme de la variante gardée à la validation. `v` null ou
 * interrupteur éteint : `ex` est rendu TEL QUEL (même objet). Sinon : même exécutant, dont `enfiler`, `finaliser` et
 * `recalculer` reçoivent les résultats livrés avec le programme de la variante ; le résultat dit ce qui a été fait
 * (`donnees.programme_variante`, bloc en tête). Aucune opération de facturation.
 */
export function avecVarianteM07(ex: ExecuteurLong, v: VarianteRetenue | null, lire: (k: string) => string | undefined): ExecuteurLong {
  if (!v || !varianteRetenueActif(lire)) return ex;
  const recalculer = ex.recalculer;
  return {
    ...ex,
    enfiler: (c, cle) => ex.enfiler({ ...c, livres: livresAvecVariante(c.livres, v).livres }, cle),
    lire: (t) => ex.lire(t),
    finaliser: async (r, c) => {
      const a = livresAvecVariante(c.livres, v);
      const res = await ex.finaliser(r, { ...c, livres: a.livres });
      const tete = blocProgrammeVariante(v, a, { secondBilan: !!obj(res.donnees).second_bilan });
      if (!tete) return res;
      return { ...res, blocs: [tete, ...(a.appliquee ? synthesesAverties(res.blocs, v) : res.blocs)], donnees: { ...(res.donnees ?? {}), programme_variante: donneesVariante(v, a) } };
    },
    ...(recalculer ? {
      recalculer: async (x: Parameters<NonNullable<ExecuteurLong['recalculer']>>[0]) => {
        const a = livresAvecVariante(x.livres, v);
        const c = await recalculer({ ...x, livres: a.livres });
        if (!c || !a.appliquee) return c;
        const tete = blocProgrammeVariante(v, a, { secondBilan: true, recalcul: true });
        return { ...c, blocs: [...(tete ? [tete] : []), ...synthesesAverties(c.blocs, v)] };
      },
    } : {}),
  };
}
