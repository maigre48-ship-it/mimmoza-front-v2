// supabase/functions/copilot-chat/agent/variante-retenue.ts
// =============================================================
// FAISA-SUITE-1 (12/12/2026) — lot F-4 « enchaînement de la variante choisie ».
//
// Constat (AUDIT-MODULES-1 § 1.3, écart 4) : `comparer_trois_programmes` pose « Validez-vous la variante B comme
// programme de travail ? » ; l'utilisateur répond « oui » … et rien ne retient ce choix. Le bilan suivant repart d'une
// SDP que le modèle recopie (logements recalculés par ⌊SHAB ÷ 62⌋, pas ceux de la variante), la 3D du programme de la
// fiche de conception, l'étude de marché sans type de bien. Le Studio sait implanter un programme imposé, mais
// seulement si le modèle recopie `programme_studio`.
//
// Ce module (PUR : aucun réseau, aucune base, aucune horloge, aucun modèle) :
//   1. LIT le choix dans les messages de l'utilisateur (« oui » après la question de validation → la variante de la
//      question ; « je retiens la C », « variante A » → cette variante) ;
//   2. RETROUVE la variante dans la dernière sortie CONSERVÉE de `comparer_trois_programmes` (copilot_tool_calls) :
//      la mémoire est la conversation elle-même, aucune table ni migration ;
//   3. POSE le programme retenu dans les entrées des outils suivants (valeurs du SERVEUR, jamais du modèle) :
//      bilan (`calculer_bilan_financier`, mode programme), étude de marché (`get_dvf_comparables` : type du projet),
//      Dossier 3D (`studio_preparer_3d` : programme de la conception remplacé pour ce calcul) ; pont mission → Studio.
// Derrière l'interrupteur COPILOT_VARIANTE_RETENUE=actif (ÉTEINT par défaut) : éteint, rien n'est lu, rien n'est
// ajouté, aucune entrée d'outil n'est touchée.
// =============================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { OUTIL_VARIANTES_PROGRAMME, SOURCE_SURFACES_TYPOLOGIES, suiteTroisProgrammes, variantesProgrammeActif } from './variantes-programme.ts';
import { nombreLogementsUnique, sommeTypologies, traceLogements, type NombreLogements, type TypoLogement } from '../../_shared/programme/nombreLogements.ts';
import type { SortiesMission } from '../../_shared/projet/pontMission.ts';

export const INTERRUPTEUR_VARIANTE_RETENUE = 'COPILOT_VARIANTE_RETENUE';
/** Champ posé par le SERVEUR dans l'entrée de studio_preparer_3d (jamais par le modèle : la boucle l'écrase). */
export const CHAMP_VARIANTE_RETENUE = '_variante_retenue';
const lecteurEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

/** Allumé seulement si l'outil des variantes l'est aussi (sans lui, aucune variante calculée à retenir). */
export function varianteRetenueActif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_VARIANTE_RETENUE) === 'actif' && variantesProgrammeActif(lire);
}

export type CodeVariante = 'A' | 'B' | 'C';
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pos = (v: unknown): number | null => (fini(v) && v > 0 ? v : null);
const sansCles = (o: Obj, ...cles: string[]): Obj => Object.fromEntries(Object.entries(o).filter(([k]) => !cles.includes(k)));
const norm = (t: string | null | undefined) => (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const fr = (n: number): string => { const [e, d] = String(Math.round(n * 10) / 10).split('.'); return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };

/* ───────────────────────── 1. Lecture du choix (sans IA) ───────────────────────── */

/** Variante nommée par la question de validation de l'outil (« Validez-vous la variante B comme programme de travail »). Pure. */
export function varianteDeLaQuestion(texteAssistant: string | null | undefined): CodeVariante | null {
  const m = /Validez-vous la variante ([ABC]) comme programme de travail/.exec(texteAssistant ?? '');
  return m ? m[1] as CodeVariante : null;
}

export interface ChoixLu { readonly code: CodeVariante; readonly mode: 'recommandation_validee' | 'choix_explicite' }

const RE_REFUS = /^(non\b|pas (?:encore|maintenant|pour l'instant)|aucune\b|ni l'une|je ne (?:valide|retiens|sais) pas)/;
const RE_ACCORD = /^(oui\b|ok\b|d'accord\b|c'est bon\b|parfait\b|valide[ez]?\b|je (?:la )?valide\b|je confirme\b|on (?:la )?valide\b|on part (?:la-dessus|dessus)\b|allons-y\b|go\b|banco\b|entendu\b|tres bien\b)/;
const RE_LETTRE = /\b(?:variante|programme|option|scenario|solution)\s+([abc])\b|\b(?:la|le)\s+([abc])\b(?!\s*\d)/;
const RE_VERBE_CHOIX = /\b(retien\w*|valid\w*|prend\w*|choisi\w*|garde\w*|prefer\w*|pars? sur|partons sur|part sur|opte\w*|va pour|allons sur|plutot)\b/;
const RE_CORRECTION = /\b(corrig\w*|modifi\w*|chang\w*|recalcul\w*|refai\w*|et si\b|avec un prix|a la place de)\b/;

/**
 * Choix de l'utilisateur dans UN message. `questionPrecedente` : texte de la réponse précédente de Mimmo.
 *  · lettre citée avec un verbe de choix, ou message court « variante C » / « la B » → cette variante ;
 *  · accord simple (« oui », « je valide ») juste après la question de validation → la variante de la question ;
 *  · refus, demande de correction d'une hypothèse, question → null (rien n'est retenu).
 * Pure.
 */
export function lireChoixVariante(texteUtilisateur: string | null | undefined, questionPrecedente: string | null | undefined): ChoixLu | null {
  const s = norm(texteUtilisateur);
  if (!s || s.length > 400) return null;
  const recommandee = varianteDeLaQuestion(questionPrecedente);
  const suite = suiteTroisProgrammes(questionPrecedente);
  if (RE_REFUS.test(s)) {
    // « non, je préfère la C » : le refus de la recommandation n'empêche pas un choix explicite.
    const m = RE_LETTRE.exec(s);
    return m && RE_VERBE_CHOIX.test(s) ? { code: (m[1] ?? m[2]).toUpperCase() as CodeVariante, mode: 'choix_explicite' } : null;
  }
  const m = RE_LETTRE.exec(s);
  if (m) {
    const code = (m[1] ?? m[2]).toUpperCase() as CodeVariante;
    const court = s.replace(/[.!\s]+$/, '').split(' ').length <= 4;
    const interrogatif = /\?/.test(s) || /^(pourquoi|comment|quel|quelle|combien|est-ce)\b/.test(s);
    if (interrogatif || (RE_CORRECTION.test(s) && !RE_VERBE_CHOIX.test(s))) return null;
    if (RE_VERBE_CHOIX.test(s) || RE_ACCORD.test(s) || (court && suite)) return { code, mode: recommandee === code && RE_ACCORD.test(s) ? 'recommandation_validee' : 'choix_explicite' };
    return null;
  }
  if (suite && recommandee && RE_ACCORD.test(s) && !/\?/.test(s) && !RE_CORRECTION.test(s) && !/\bmais\b/.test(s)) return { code: recommandee, mode: 'recommandation_validee' };
  return null;
}

/* ───────────────────────── 2. Variante retenue ───────────────────────── */

export interface ProgrammeRetenu {
  readonly nb_logements: number;
  readonly typologies: Partial<Record<TypoLogement, number>>;
  readonly shab_cible_m2: number;
  readonly sdp_cible_m2: number;
  readonly gabarit: string | null;
  readonly stationnement: number | null;
}

export interface VarianteRetenue {
  readonly code: CodeVariante;
  readonly nom: string;
  readonly mode: ChoixLu['mode'];
  /** Même forme que le programme d'une fiche de conception (`programme_studio` de l'outil). */
  readonly programme: ProgrammeRetenu;
  /** LE nombre de logements de la suite, avec sa trace (F-6). */
  readonly logements: NombreLogements;
  readonly logements_sociaux: number;
  readonly surface_terrain_m2: number | null;
  readonly type_projet: 'collectif';
  /** Phrase affichable : d'où vient le programme. */
  readonly source: string;
}

export interface TourDeParole { readonly role: string; readonly texte: string }

/**
 * Variante retenue dans la conversation. `sortieComparaison` : dernière sortie conservée de comparer_trois_programmes
 * (`{ status, data: { variantes, plafond… } }` ou `data` seul) ; `entreeComparaison` : son entrée conservée. `tours` : messages dans l'ordre, le dernier étant celui
 * de l'utilisateur à ce tour. Le choix n'est lu qu'APRÈS la dernière question de validation (une comparaison refaite
 * annule un choix antérieur) ; le dernier choix l'emporte. null : rien de retenu, ou variante non disponible. Pure.
 */
export function resoudreVarianteRetenue(sortieComparaison: unknown, tours: readonly TourDeParole[], entreeComparaison: unknown = null): VarianteRetenue | null {
  const o = obj(sortieComparaison);
  if (o.status !== undefined && o.status !== 'ok') return null;
  const data = Array.isArray(o.variantes) ? o : obj(o.data);
  const variantes = Array.isArray(data.variantes) ? data.variantes.map(obj) : [];
  if (!variantes.length) return null;
  let iQuestion = -1;
  tours.forEach((t, i) => { if (t.role === 'assistant' && suiteTroisProgrammes(t.texte)) iQuestion = i; });
  if (iQuestion < 0) return null;
  let choix: ChoixLu | null = null;
  let precedent = tours[iQuestion].texte;
  for (let i = iQuestion + 1; i < tours.length; i++) {
    const t = tours[i];
    if (t.role === 'assistant') { precedent = t.texte; continue; }
    if (t.role !== 'user') continue;
    // Après la première réponse, seul un choix EXPLICITE (lettre) change la variante retenue.
    const lu = lireChoixVariante(t.texte, i === iQuestion + 1 || suiteTroisProgrammes(precedent) ? precedent : null);
    if (lu) choix = lu;
  }
  if (!choix) return null;
  const v = variantes.find((x) => x.code === choix!.code);
  const ps = obj(v?.programme_studio);
  const typologies: Partial<Record<TypoLogement, number>> = {};
  for (const k of ['T1', 'T2', 'T3', 'T4', 'T5'] as const) { const n = obj(ps.typologies)[k]; if (fini(n) && n > 0) typologies[k] = Math.round(n); }
  const sdp = pos(ps.sdp_cible_m2), shab = pos(ps.shab_cible_m2);
  if (!v || v.disponible !== true || sdp === null || shab === null || sommeTypologies(typologies) < 1) return null;
  const logements = nombreLogementsUnique({ sdpM2: sdp, shabM2: shab, typologies, variante: choix.code, sourceTypologies: SOURCE_SURFACES_TYPOLOGIES })!;
  // Garde : le nombre de l'outil et la somme de ses typologies doivent être le même nombre (sinon rien n'est retenu).
  if (fini(ps.nb_logements) && Math.round(ps.nb_logements) !== logements.logements) return null;
  const surfaces = obj(v.surfaces);
  // Surface du terrain : celle PASSÉE à l'outil (entrée conservée), sinon emprise + espaces libres de la variante.
  const terrain = pos(obj(entreeComparaison).surface_terrain_m2) ?? (pos(surfaces.emprise_m2) !== null && fini(surfaces.espaces_libres_m2) ? surfaces.emprise_m2 as number + (surfaces.espaces_libres_m2 as number) : null);
  return {
    code: choix.code, nom: typeof v.nom === 'string' ? v.nom.slice(0, 120) : `Variante ${choix.code}`, mode: choix.mode,
    programme: {
      nb_logements: logements.logements, typologies, shab_cible_m2: shab, sdp_cible_m2: sdp,
      gabarit: typeof ps.gabarit === 'string' && ps.gabarit.trim() ? ps.gabarit.trim().slice(0, 40) : null,
      stationnement: fini(ps.stationnement) && ps.stationnement >= 0 ? ps.stationnement : null,
    },
    logements, logements_sociaux: fini(surfaces.logements_sociaux) && surfaces.logements_sociaux > 0 ? Math.round(surfaces.logements_sociaux) : 0,
    surface_terrain_m2: terrain, type_projet: 'collectif',
    source: `variante ${choix.code} de ${OUTIL_VARIANTES_PROGRAMME} (${choix.mode === 'recommandation_validee' ? 'recommandation validée par l’utilisateur' : 'choisie par l’utilisateur'})`,
  };
}

/* ───────────────────────── 3. Reprise par les outils suivants ───────────────────────── */

export function consigneVarianteRetenue(v: VarianteRetenue): string {
  const p = v.programme;
  return [
    `PROGRAMME RETENU (interrupteur ${INTERRUPTEUR_VARIANTE_RETENUE}) — l’utilisateur a retenu la variante ${v.code} (« ${v.nom} ») : ${p.nb_logements} logements (${v.logements.formule}), ${fr(p.sdp_cible_m2)} m² de SDP, ${fr(p.shab_cible_m2)} m² de SHAB vendue${p.gabarit ? `, gabarit ${p.gabarit}` : ''}${v.logements_sociaux ? `, dont ${v.logements_sociaux} logements sociaux exigés` : ''}${p.stationnement !== null ? `, ${p.stationnement} places de stationnement` : ''}.`,
    'C’est LE programme de la suite. Ne redemande ni la SDP, ni la SHAB, ni le nombre de logements ; ne les recalcule pas ; ne relance pas la comparaison des trois programmes sauf si l’utilisateur change une hypothèse (prix, foncier, coût, règle).',
    `Le SERVEUR pose ce programme dans les outils : bilan (calculer_bilan_financier en mode programme : sdp_m2, surface_habitable_m2, nombre_logements), étude de marché (get_dvf_comparables : projet collectif, ventes d’appartements), 3D (studio_preparer_3d : programme de la variante). Appelle-les sans recopier ces valeurs.`,
    `Nombre de logements à citer partout : ${p.nb_logements} — source : ${v.logements.source} ; hypothèse : ${v.logements.hypothese}. Jamais un autre nombre pour ce programme.`,
    'Si l’utilisateur donne expressément un autre programme (autre SDP, autre nombre de logements), ses valeurs priment pour ce message : dis-le et demande s’il remplace la variante retenue.',
    'Au message où il valide : confirme en une phrase le programme retenu, puis propose la suite (bilan détaillé, étude de marché des appartements, préparation de la 3D) — une seule question.',
  ].join('\n');
}

/** Outils dont l'entrée reçoit le programme retenu. */
export const OUTILS_VARIANTE_RETENUE: ReadonlySet<string> = new Set(['calculer_bilan_financier', 'get_dvf_comparables', 'studio_preparer_3d']);

/** L'utilisateur donne LUI-MÊME un autre programme dans ce message (« 20 logements », « 1 500 m² de SDP ») ? Pure. */
export function programmeDonneDansLeMessage(texte: string | null | undefined, v: VarianteRetenue): boolean {
  const s = norm(texte);
  const log = /\b(\d{1,4})\s*(?:logements?|appartements?|lots?)\b/.exec(s);
  if (log && Number(log[1]) !== v.programme.nb_logements) return true;
  const sdp = /\b(\d[\d ]{1,7}(?:[.,]\d+)?)\s*m(?:2|²)\s*(?:de\s*)?(?:sdp|surface de plancher|plancher)\b/.exec(s);
  return !!sdp && Math.abs(Number(sdp[1].replace(/ /g, '').replace(',', '.')) - v.programme.sdp_cible_m2) > 0.5;
}

/**
 * Entrée d'un outil avec le programme retenu posé par le SERVEUR. `v` null (rien de retenu) : seule la clé réservée est
 * retirée (le modèle ne peut pas la poser). Outil hors liste, ou programme donné par l'utilisateur dans ce message :
 * entrée inchangée (clé réservée retirée). Pure — ne modifie pas `input`.
 */
export function appliquerVarianteRetenue(nom: string, input: Obj, v: VarianteRetenue | null, texteUtilisateur: string | null | undefined = ''): Obj {
  const net = sansCles(input, CHAMP_VARIANTE_RETENUE);
  if (!v || !OUTILS_VARIANTE_RETENUE.has(nom) || programmeDonneDansLeMessage(texteUtilisateur, v)) return net;
  const p = v.programme;
  if (nom === 'calculer_bilan_financier') {
    // Mode programme seulement (SDP passée, ou aucun montant déclaré) : un bilan « montants déclarés » n'est pas touché.
    const declare = ['recettes_eur', 'base_montants', 'surface_vendable_m2'].some((k) => net[k] !== undefined && net[k] !== null);
    if (declare && (net.sdp_m2 === undefined || net.sdp_m2 === null)) return net;
    const reste = sansCles(net, 'ratio_shab_sdp');
    return {
      ...reste, sdp_m2: p.sdp_cible_m2, surface_habitable_m2: p.shab_cible_m2, nombre_logements: p.nb_logements,
      ...(v.logements_sociaux > 0 && (reste.logements_lls === undefined || reste.logements_lls === null) && (reste.part_lls_pct === undefined || reste.part_lls_pct === null) ? { logements_lls: v.logements_sociaux } : {}),
      ...(typeof reste.titre === 'string' && reste.titre.trim() ? {} : { titre: `Programme ${v.code} — ${v.nom}` }),
      // Lu par calculerBilanProgramme : provenance « outil » et source dite pour la SHAB et le nombre de logements.
      [CHAMP_VARIANTE_RETENUE]: { code: v.code, source: `${v.logements.source} — ${v.logements.formule} ; ${v.logements.hypothese}` },
    };
  }
  if (nom === 'get_dvf_comparables') {
    // Type du PROJET (MARCHE-TYPE-1) : posé seulement s'il manque ; aucun filtre dur ajouté.
    return net.typeProjet === undefined && net.type_projet === undefined ? { ...net, typeProjet: v.type_projet } : net;
  }
  return { ...net, [CHAMP_VARIANTE_RETENUE]: { code: v.code, programme: p, surface_terrain_m2: v.surface_terrain_m2, source: v.source } };
}

/** Écart toléré entre la surface du terrain de la variante et celle de la parcelle de la conception. */
export const TOLERANCE_TERRAIN = 0.02;

/**
 * Conception dont le programme est remplacé, POUR CE CALCUL, par celui de la variante retenue (posée par le serveur
 * dans `input[CHAMP_VARIANTE_RETENUE]`). Rien n'est changé si l'interrupteur est éteint, si le champ manque, ou si la
 * parcelle de la conception n'a pas la surface du terrain de la variante (autre terrain : la raison est rendue).
 * `toiture` de la fiche conservée. Pure.
 */
export function conceptionAvecVarianteRetenue<C extends { programme: unknown; parcelle: unknown }>(
  c: C, input: Obj, lire: (k: string) => string | undefined = lecteurEnv,
): { conception: C; note: string | null } {
  const r = obj(input[CHAMP_VARIANTE_RETENUE]);
  const p = obj(r.programme);
  if (!varianteRetenueActif(lire) || !pos(p.sdp_cible_m2) || !pos(p.nb_logements)) return { conception: c, note: null };
  const surfaceParcelle = pos(obj(c.parcelle).surface_m2);
  const terrain = pos(r.surface_terrain_m2);
  if (surfaceParcelle !== null && terrain !== null && Math.abs(surfaceParcelle - terrain) > TOLERANCE_TERRAIN * terrain) {
    return { conception: c, note: `Variante ${String(r.code)} retenue NON appliquée à cette 3D : elle a été calculée pour un terrain de ${fr(terrain)} m², la parcelle de la conception en mesure ${fr(surfaceParcelle)} — programme de la fiche de conception conservé.` };
  }
  const toiture = obj(c.programme).toiture;
  return {
    conception: { ...c, programme: { ...p, ...(toiture === 'terrasse' || toiture === 'pentes' ? { toiture } : {}) } },
    note: `Programme de cette 3D : ${typeof r.source === 'string' ? r.source : `variante ${String(r.code)} retenue`} — ${String(p.nb_logements)} logements, ${fr(p.sdp_cible_m2 as number)} m² de SDP (le programme de la fiche de conception n’est pas modifié).`,
  };
}

/**
 * Pont mission → projet / Studio : sorties de mission où le programme de M06 est remplacé par la variante retenue
 * (SDP, SHAB, logements), marquée comme telle. M06 non livré : sorties inchangées (rien n'est créé). Pure ; copie.
 */
export function sortiesMissionAvecVariante(s: SortiesMission, v: VarianteRetenue): SortiesMission {
  const m06 = s.donnees.M06;
  if (!m06 || typeof m06 !== 'object' || !s.lignes.some((l) => l.code === 'M06' && l.statut === 'livre')) return s;
  return {
    ...s,
    donnees: {
      ...s.donnees,
      M06: {
        ...(m06 as Obj), sdp_m2: v.programme.sdp_cible_m2, shab_m2: v.programme.shab_cible_m2, logements: v.programme.nb_logements,
        variante_retenue: v.code, typologies: v.programme.typologies, logements_trace: traceLogements(v.logements),
      },
    },
  };
}
