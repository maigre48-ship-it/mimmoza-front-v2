// supabase/functions/_shared/urbanisme/risques.ts
import { couper } from '../texte/client.ts';
// =============================================================
// URBA-1 — FICHE « servitudes d'utilité publique et risques » : un sujet par ligne, TOUJOURS présent, avec sa source
// et ses dates. Module PUR : il lit les sorties des outils existants (get_servitudes, get_risks_georisques,
// get_ppr_detail, get_monuments_historiques), il n'appelle rien.
//
// Statuts (jamais d'« absence » affirmée) :
//   · constate      : la source publie l'élément pour ce point / cette parcelle ;
//   · non_constate  : la source a répondu et ne publie rien ici — ce n'est PAS une preuve d'absence ;
//   · a_verifier    : la source signale l'élément à l'échelle de la commune sans dire si la parcelle est concernée ;
//   · non_verifie   : la source n'a pas été interrogée ou n'a pas répondu.
// =============================================================

export type SujetRisque = 'sup' | 'ppri' | 'pprn' | 'pprt' | 'argiles' | 'sismicite' | 'radon' | 'abf_mh' | 'sols_pollues';
export const SUJETS_RISQUES: ReadonlyArray<{ sujet: SujetRisque; libelle: string }> = [
  { sujet: 'sup', libelle: "Servitudes d'utilité publique (SUP)" },
  { sujet: 'ppri', libelle: "Plan de prévention du risque inondation (PPRI)" },
  { sujet: 'pprn', libelle: 'Plan de prévention des risques naturels (PPRN, hors inondation)' },
  { sujet: 'pprt', libelle: 'Plan de prévention des risques technologiques (PPRT)' },
  { sujet: 'argiles', libelle: 'Retrait-gonflement des argiles' },
  { sujet: 'sismicite', libelle: 'Zonage sismique' },
  { sujet: 'radon', libelle: 'Potentiel radon' },
  { sujet: 'abf_mh', libelle: 'Abords de monuments historiques, sites, SPR (avis de l’ABF)' },
  { sujet: 'sols_pollues', libelle: 'Sites et sols pollués (SIS, anciens sites)' },
];

export type StatutRisque = 'constate' | 'non_constate' | 'a_verifier' | 'non_verifie';

export interface LigneRisque {
  sujet: SujetRisque;
  libelle: string;
  statut: StatutRisque;
  detail: string;
  source: string;
  /** Date de la donnée publiée (approbation d'un PPR, mise à jour d'une SUP) ; null si la source ne la publie pas. */
  date_donnee: string | null;
  /** Date de consultation de la source par Mimmoza (ISO). */
  date_consultation: string;
  avertissement: string | null;
}

export interface SortieOutil { status?: unknown; source?: unknown; data?: unknown; message?: unknown }
export interface EntreeRisques {
  servitudes?: SortieOutil | null;
  risques?: SortieOutil | null;
  ppr?: SortieOutil | null;
  monuments?: SortieOutil | null;
  /** Mentions du règlement lu (ex. « secteur inondable … PPRI »), citées en complément. */
  mentionsReglement?: ReadonlyArray<{ texte: string; page: number | null }>;
  dateConsultation: string;
  /** URBA-2 — réponse brute de Géorisques « resultats_rapport_risque » (statut du risque À L'ADRESSE), facultative. */
  rapportGeorisques?: unknown;
  /**
   * URBA-RUPTURES-1 (interrupteur COPILOT_URBA_RUPTURES, ÉTEINT par défaut) : informations surfaciques du Géoportail de
   * l'urbanisme sur la parcelle (libelle, typeinf…) et recoupement des servitudes PM1 dont le nom ne dit pas l'aléa.
   * Absents ou faux : classement d'avant (nom de la servitude seul).
   */
  informationsGpu?: ReadonlyArray<Record<string, unknown>>;
  recouperPm1?: boolean;
}

/** Standard CNIG PLU v2024-01, p. 37 : information 21-00 « Projet de plan de prévention des risques » (L562-2 C. env.). */
export const TYPEINF_PPR = '21';
const RE_INOND = /inond|crue|submersion|\bPPRI\b|ruissel/i;

/**
 * URBA-RUPTURES-1 — information GPU « PPR » (typeinf 21) dont le LIBELLÉ dit l'inondation (Marseille 4e : « Enveloppe
 * d'application du PPR Inondation approuvé ou en cours (PPRI) »). Le code 21 seul ne dit pas l'aléa : jamais suffisant.
 */
export function informationPpri(infos: ReadonlyArray<Record<string, unknown>> | undefined): Record<string, unknown> | null {
  return (infos ?? []).find((i) => String(i.typeinf ?? '').trim() === TYPEINF_PPR && RE_INOND.test(String(i.libelle ?? ''))) ?? null;
}

/**
 * URBA-2 — zone réglementaire d'un PPR lue dans les attributs d'une assiette de SUP (PM1 : PPRN / PPRI, PM3 : PPRT)
 * publiée au Géoportail de l'urbanisme (« Zone rouge », « zone R1 », « Zone bleue B2 »…). null si non écrite.
 */
export function zonePprEcrite(texte: string): string | null {
  const m = /\bzones?\s+(?:r[ée]glementaire\s+)?((?:rouge|bleue?|orange|violette|verte|jaune|grise|blanche|marron)(?:\s+(?:clair|fonc[ée]e?))?(?:\s*[A-Z]?\d{1,2})?|[RBOV]\s?\d{1,2}[a-z]?)\b/i.exec(texte)
    ?? /\b(rouge|bleue?)\s+(?:clair|fonc[ée]e?)\b/i.exec(texte);
  return m ? m[0].trim() : null;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const ok = (s: SortieOutil | null | undefined) => !!s && s.status === 'ok';
const msg = (s: SortieOutil | null | undefined, defaut: string) => (s ? txt(s.message) ?? defaut : defaut);
const srcDe = (s: SortieOutil | null | undefined, defaut: string) => txt(obj(s?.data).source) ?? txt(s?.source) ?? defaut;
const AVERT_GPU = "Le Géoportail de l'urbanisme n'est pas exhaustif : une absence de résultat ne prouve pas l'absence de servitude.";
const AVERT_ABSENCE = "Une absence dans la source ne prouve pas l'absence du risque.";

/** Plus récente des dates ISO (AAAA-MM-JJ…) d'une liste ; null si aucune. */
function plusRecente(dates: unknown[]): string | null {
  const d = dates.map((x) => txt(x)).filter((x): x is string => !!x && /^\d{4}-\d{2}-\d{2}/.test(x)).map((x) => x.slice(0, 10)).sort();
  return d.length ? d[d.length - 1] : null;
}

function ligne(sujet: SujetRisque, p: Omit<LigneRisque, 'sujet' | 'libelle'>): LigneRisque {
  return { sujet, libelle: SUJETS_RISQUES.find((s) => s.sujet === sujet)!.libelle, ...p };
}

/** Catégories SUP liées au patrimoine (abords MH, sites, sites patrimoniaux remarquables). */
const SUP_PATRIMOINE = /^(AC1|AC2|AC4)$/i;

const MOIS_FR: Record<string, string> = { janvier: '01', fevrier: '02', février: '02', mars: '03', avril: '04', mai: '05', juin: '06', juillet: '07', aout: '08', août: '08', septembre: '09', octobre: '10', novembre: '11', decembre: '12', décembre: '12' };
/** MEP5-CORR : dates citées dans un texte (« 06/02/2014 », « 6 février 2014 ») → AAAA-MM-JJ. */
export function datesDuTexte(t: string): string[] {
  const out: string[] = [];
  for (const m of t.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) out.push(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  for (const m of t.matchAll(/\b(\d{1,2})(?:er)?\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\s+(\d{4})\b/gi)) {
    const mois = MOIS_FR[m[2].toLowerCase()];
    if (mois) out.push(`${m[3]}-${mois}-${m[1].padStart(2, '0')}`);
  }
  return out;
}
/** MEP5-CORR (02/12) : en production, le modèle a écrit « avis conforme de l'ABF pour toute autorisation dans les abords ».
 * Code du patrimoine : accord de l'ABF (avis qui s'impose) dans un PDA, ou sans PDA à moins de 500 m ET en covisibilité ;
 * site inscrit : avis simple (accord pour une démolition) ; site classé : autorisation spéciale.
 * Le mot « conforme » reste banni de toute la synthèse (rejeu.test.ts). */
export function phraseAbf(categories: string[]): string {
  const c = new Set(categories.map((x) => x.toUpperCase()));
  const morceaux: string[] = [];
  if (c.has('AC1')) morceaux.push('Abords de monument historique : accord de l’architecte des Bâtiments de France (son avis s’impose) requis dans un périmètre délimité des abords (PDA) ou, sans PDA, à moins de 500 m ET en covisibilité avec le monument ; hors covisibilité, pas d’avis à ce titre');
  if (c.has('AC2')) morceaux.push('site inscrit : avis simple de l’ABF (accord requis pour une démolition) ; site classé : autorisation spéciale');
  if (c.has('AC4')) morceaux.push('site patrimonial remarquable (AC4) : accord de l’ABF');
  if (!morceaux.length) return 'Le projet peut relever de l’avis de l’architecte des Bâtiments de France.';
  return `${morceaux.join(' ; ')}. PDA, covisibilité et nature du site : à vérifier auprès de l’UDAP.`;
}
const dateFr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function ficheRisques(e: EntreeRisques): LigneRisque[] {
  const dc = e.dateConsultation;
  const out: LigneRisque[] = [];
  // ── SUP ──
  const sd = obj(e.servitudes?.data);
  const sups = Array.isArray(sd.servitudes) ? (sd.servitudes as unknown[]).map(obj) : [];
  const srcSup = srcDe(e.servitudes, "Géoportail de l'urbanisme (SUP) via API Carto IGN");
  if (!ok(e.servitudes)) out.push(ligne('sup', { statut: 'non_verifie', detail: msg(e.servitudes, 'Servitudes non interrogées.'), source: srcSup, date_donnee: null, date_consultation: dc, avertissement: null }));
  else if (!sups.length) out.push(ligne('sup', { statut: 'non_constate', detail: 'Aucune servitude publiée sur l’emprise interrogée.', source: srcSup, date_donnee: null, date_consultation: dc, avertissement: AVERT_GPU }));
  else {
    const libelles = [...new Set(sups.map((s) => [txt(s.categorie), txt(s.categorie_label) ?? txt(s.nom)].filter(Boolean).join(' — ')))].slice(0, 8);
    out.push(ligne('sup', { statut: 'constate', detail: `${sups.length} servitude(s) publiée(s) : ${libelles.join(' ; ')}.`, source: srcSup, date_donnee: plusRecente(sups.map((s) => s.date_maj)), date_consultation: dc, avertissement: AVERT_GPU }));
  }
  // ── PPR (GASPAR) ──
  const pd = obj(e.ppr?.data);
  const pprs = Array.isArray(pd.ppr) ? (pd.ppr as unknown[]).map(obj) : [];
  const srcPpr = srcDe(e.ppr, 'Géorisques — BD GASPAR');
  const familles: Array<{ sujet: SujetRisque; test: (p: Record<string, unknown>) => boolean }> = [
    { sujet: 'ppri', test: (p) => /inond|submersion|crue|ruissel/i.test(`${txt(p.nom_ppr) ?? ''} ${JSON.stringify(p.risques ?? '')}`) },
    { sujet: 'pprt', test: (p) => /technolog|industriel|pprt/i.test(`${txt(p.nom_ppr) ?? ''} ${JSON.stringify(p.risques ?? '')}`) },
  ];
  const estInond = familles[0].test, estTechno = familles[1].test;
  const groupes: Record<'ppri' | 'pprn' | 'pprt', Record<string, unknown>[]> = {
    ppri: pprs.filter(estInond), pprt: pprs.filter(estTechno), pprn: pprs.filter((p) => !estInond(p) && !estTechno(p)),
  };
  for (const sujet of ['ppri', 'pprn', 'pprt'] as const) {
    const g = groupes[sujet];
    if (!ok(e.ppr)) { out.push(ligne(sujet, { statut: 'non_verifie', detail: msg(e.ppr, 'Plans de prévention non interrogés.'), source: srcPpr, date_donnee: null, date_consultation: dc, avertissement: null })); continue; }
    if (!g.length) { out.push(ligne(sujet, { statut: 'non_constate', detail: 'Aucun plan de ce type recensé sur la commune.', source: srcPpr, date_donnee: null, date_consultation: dc, avertissement: AVERT_ABSENCE })); continue; }
    const dedans = g.filter((p) => p.parcelle_dans_perimetre === true);
    const testes = g.filter((p) => typeof p.parcelle_dans_perimetre === 'boolean');
    const nom = (p: Record<string, unknown>) => `${txt(p.nom_ppr) ?? 'PPR'} (${txt(p.statut) ?? 'statut non publié'}${txt(p.date_approbation) ? `, approuvé le ${String(p.date_approbation).slice(0, 10)}` : ''})`;
    const statut: StatutRisque = dedans.length ? 'constate' : testes.length === g.length ? 'non_constate' : 'a_verifier';
    // FIABILITE-CORR-1 (défaut 5, cas FIA-P07) : `parcelle_dans_perimetre` résulte d'une recherche sur UN point (centre de
    // la parcelle). AVANT : « Parcelle DANS le périmètre de : … » (même surinterprétation que « formellement incluse »,
    // retirée de ppr-detail-v1 par RISQUES-4). Désormais la portée du test est dite, comme dans ppr-detail-v1.
    const nonRetournes = g.filter((p) => p.recherche_au_point === 'non_retourne');
    const detail = dedans.length
      ? `Le point testé (centre de la parcelle) est situé DANS le périmètre numérisé de : ${dedans.map(nom).join(' ; ')}. ` +
        'Ce test porte sur un seul point : il n’établit ni que toute la parcelle est couverte, ni la zone réglementaire (rouge, bleue…), dont le règlement n’est pas publié en API : à lire dans le PPR.'
      : statut === 'non_constate' ? `Plan(s) sur la commune ; le point testé (centre de la parcelle) est hors du périmètre numérisé : ${g.map(nom).join(' ; ')}. Le reste de la parcelle n’est pas testé.`
        : nonRetournes.length
          ? `Plan(s) sur la commune, non retourné(s) par la recherche au point testé (centre de la parcelle) : ${g.map(nom).join(' ; ')}. Ce n’est pas une absence : à vérifier sur la carte du PPR.`
          : `Plan(s) sur la commune, périmètre non testé pour la parcelle : ${g.map(nom).join(' ; ')}.`;
    out.push(ligne(sujet, { statut, detail, source: srcPpr, date_donnee: plusRecente(g.map((p) => p.date_approbation)), date_consultation: dc, avertissement: statut === 'constate' ? null : AVERT_ABSENCE }));
  }
  // URBA-2 — zonage réglementaire publié en SUP (PM1 / PM3) sur la parcelle : constaté, avec la zone si elle est écrite.
  // URBA-RUPTURES-1 (option recouperPm1) : PM1 dont le nom ne dit pas l'aléa + information GPU « PPR Inondation » sur la
  // parcelle → rattachée au PPRI (dit). S'il y a plusieurs PM1 sans aléa écrit, les autres peuvent relever d'un autre
  // aléa : le PPRN passe « à vérifier ».
  const infoPpri = e.recouperPm1 ? informationPpri(e.informationsGpu) : null;
  const pm1SansAlea = infoPpri ? sups.filter((x) => /^PM1$/i.test(String(x.categorie ?? '')) && !/inond|crue|submersion|ppri|mouvement|glissement|effondrement|cavit|s[ée]isme|avalanche|incendie|feux?\b|argile|retrait|littoral|[ée]rosion/i.test([txt(x.nom), txt(x.nom_assiette), txt(x.type_assiette)].filter(Boolean).join(' '))) : [];
  let recoupementDit = false;
  for (const s of sups.filter((x) => /^PM[13]$/i.test(String(x.categorie ?? '')))) {
    const libelle = [txt(s.nom), txt(s.nom_assiette), txt(s.type_assiette)].filter(Boolean).join(' — ');
    const recoupee = pm1SansAlea.includes(s);
    const sujet: SujetRisque = /^PM3$/i.test(String(s.categorie)) ? 'pprt' : /inond|crue|submersion|ppri/i.test(libelle) || recoupee ? 'ppri' : 'pprn';
    const l = out.find((x) => x.sujet === sujet)!;
    const zone = zonePprEcrite(libelle);
    l.statut = 'constate';
    l.source = `${l.source} ; ${srcSup}`;
    l.detail += ` Servitude ${String(s.categorie).toUpperCase()} publiée sur la parcelle (« ${libelle || 'sans libellé'} ») : ${zone ? `zone réglementaire écrite dans l'assiette : « ${zone} » — règlement de cette zone à lire dans le PPR.` : 'la couleur de zone (rouge, bleue…) n’est pas écrite dans l’assiette : à lire sur la carte réglementaire du PPR.'}`;
    if (recoupee && !recoupementDit) {
      recoupementDit = true;
      l.detail += ` Rattachée au PPRI par recoupement : le Géoportail de l'urbanisme publie sur la parcelle l'information « ${txt(infoPpri!.libelle)} » (typeinf ${TYPEINF_PPR}, « Projet de plan de prévention des risques » au standard CNIG PLU v2024-01, p. 37 ; l'aléa inondation est lu dans ce libellé, pas dans le code).`;
    }
    l.date_donnee = l.date_donnee ?? (txt(s.date_maj) ? String(s.date_maj).slice(0, 10) : null);
    l.avertissement = null;
  }
  if (pm1SansAlea.length > 1) {
    const l = out.find((x) => x.sujet === 'pprn')!;
    if (l.statut !== 'constate') l.statut = 'a_verifier';
    l.detail += ` ${pm1SansAlea.length} assiettes PM1 sans aléa écrit sur la parcelle (${pm1SansAlea.map((x) => txt(x.idgen) ?? txt(x.idass) ?? '?').join(', ')}), toutes rattachées au PPRI par recoupement ; l'une peut relever d'un autre aléa (mouvement de terrain…) : arrêtés à vérifier.`;
  }
  // URBA-2 — rapport Géorisques à l'adresse : inondation signalée au point → au moins « à vérifier ».
  const rn = obj(obj(e.rapportGeorisques).risquesNaturels);
  const inond = obj(rn.inondation);
  if (inond.present === true && txt(inond.libelleStatutAdresse)) {
    const l = out.find((x) => x.sujet === 'ppri')!;
    if (l.statut !== 'constate' && /existant/i.test(String(inond.libelleStatutAdresse))) l.statut = 'a_verifier';
    l.detail += ` Rapport Géorisques à l'adresse : inondation « ${txt(inond.libelleStatutAdresse)} » (commune : « ${txt(inond.libelleStatutCommune) ?? '?'} »).`;
    l.source = l.source.includes('rapport') ? l.source : `${l.source} ; Géorisques (rapport de risques à l'adresse)`;
  }
  // Mentions du règlement (ex. secteur inondable indicé) : un PPRI non vu par GASPAR au point devient « à vérifier ».
  const mentionInond = (e.mentionsReglement ?? []).find((m) => /PPRI|inondable/i.test(m.texte));
  if (mentionInond) {
    const l = out.find((x) => x.sujet === 'ppri')!;
    if (l.statut !== 'constate') { l.statut = 'a_verifier'; }
    l.detail += ` Le règlement lu cite un secteur inondable / PPRI${mentionInond.page ? ` (p. ${mentionInond.page})` : ''} : « ${couper(mentionInond.texte, 160)} ».`;
  }
  // MEP5-CORR (02/12, production, Ascain) : GASPAR date le PPRI au 26/03/1997, le règlement du PLU cite un PPRI approuvé
  // le 06/02/2014. Deux dates différentes = deux versions possibles (révision non saisie ?) : on le DIT, sans trancher.
  const datesGaspar = [...new Set(groupes.ppri.map((p) => txt(p.date_approbation)?.slice(0, 10)).filter((d): d is string => !!d))];
  const datesReglement = [...new Set((e.mentionsReglement ?? []).filter((m) => /PPRI|inondab|pr[ée]vention/i.test(m.texte)).flatMap((m) => datesDuTexte(m.texte)))];
  if (ok(e.ppr) && datesGaspar.length && datesReglement.length && !datesReglement.some((d) => datesGaspar.includes(d))) {
    const l = out.find((x) => x.sujet === 'ppri')!;
    if (l.statut === 'non_constate') l.statut = 'a_verifier';
    l.detail += ` ⚠ Dates différentes : GASPAR donne une approbation le ${datesGaspar.map(dateFr).join(', ')}, le règlement du PLU cite ${datesReglement.map(dateFr).join(', ')}. ` +
      'Version du PPR applicable (révision ?) à vérifier auprès de la DDT : aucune des deux dates n’est retenue d’office.';
  }
  // ── Géorisques : argiles, sismicité, radon, sols pollués ──
  const f = obj(obj(e.risques?.data).faits);
  const srcGeo = srcDe(e.risques, 'Géorisques (API publique)');
  const geo = (sujet: SujetRisque, valeur: unknown, detailOk: (v: string) => string, vide = false) => {
    if (!ok(e.risques)) return ligne(sujet, { statut: 'non_verifie', detail: msg(e.risques, 'Géorisques non interrogé.'), source: srcGeo, date_donnee: null, date_consultation: dc, avertissement: null });
    const v = valeur === null || valeur === undefined || valeur === '' ? null : String(valeur);
    if (v === null) return ligne(sujet, { statut: 'non_verifie', detail: 'Donnée non renvoyée par Géorisques pour ce point.', source: srcGeo, date_donnee: null, date_consultation: dc, avertissement: null });
    return ligne(sujet, { statut: vide ? 'non_constate' : 'constate', detail: detailOk(v), source: srcGeo, date_donnee: null, date_consultation: dc, avertissement: vide ? AVERT_ABSENCE : null });
  };
  out.push(geo('argiles', obj(f.argiles).niveau_alea, (v) => `Aléa retrait-gonflement des argiles : ${v}.`));
  out.push(geo('sismicite', obj(f.seisme).zone, (v) => `Zone de sismicité ${v}${txt(obj(f.seisme).libelle) ? ` (${txt(obj(f.seisme).libelle)})` : ''}.`));
  out.push(geo('radon', obj(f.radon).classe, (v) => `Potentiel radon : catégorie ${v}${txt(obj(f.radon).libelle) ? ` (${txt(obj(f.radon).libelle)})` : ''}.`));
  // ── Patrimoine : SUP AC1 / AC2 / AC4 et Mérimée ──
  const supPat = sups.filter((s) => SUP_PATRIMOINE.test(String(s.categorie ?? '')));
  const md = obj(e.monuments?.data);
  const ms = obj(md.stats);
  const srcMh = [supPat.length || ok(e.servitudes) ? srcSup : null, ok(e.monuments) ? 'Mérimée (ministère de la Culture)' : null].filter(Boolean).join(' ; ') || 'non interrogé';
  if (supPat.length) {
    out.push(ligne('abf_mh', { statut: 'constate', detail: `Servitude patrimoniale publiée : ${supPat.map((s) => `${txt(s.categorie)} — ${txt(s.nom) ?? txt(s.categorie_label) ?? ''}`).join(' ; ')}. ${phraseAbf(supPat.map((s) => String(s.categorie ?? '')))}`, source: srcMh, date_donnee: plusRecente(supPat.map((s) => s.date_maj)), date_consultation: dc, avertissement: null }));
  } else if (ok(e.monuments) && ms.dans_perimetre_abf_500m === true) {
    out.push(ligne('abf_mh', { statut: 'a_verifier', detail: `Monument historique à ${ms.distance_plus_proche_m ?? '?'} m : la parcelle est dans le rayon de 500 m des abords par défaut ; un périmètre délimité des abords peut le remplacer (à vérifier au PLU / à l'UDAP).`, source: srcMh, date_donnee: null, date_consultation: dc, avertissement: null }));
  } else if (ok(e.servitudes) && ok(e.monuments)) {
    out.push(ligne('abf_mh', { statut: 'non_constate', detail: 'Aucune servitude patrimoniale publiée et aucun monument historique à moins de 500 m dans Mérimée.', source: srcMh, date_donnee: null, date_consultation: dc, avertissement: AVERT_GPU }));
  } else {
    out.push(ligne('abf_mh', { statut: 'non_verifie', detail: 'Servitudes ou Mérimée non interrogés : périmètre ABF non vérifié.', source: srcMh, date_donnee: null, date_consultation: dc, avertissement: null }));
  }
  // ── Sites et sols pollués ──
  const sis = obj(f.sites_pollues_sis);
  const n = typeof sis.count === 'number' ? sis.count : null;
  out.push(geo('sols_pollues', n, (v) => Number(v) > 0 ? `${v} site(s) recensé(s) dans le rayon interrogé (SIS / sites et sols pollués)${sis.tronque ? ', liste tronquée' : ''}.` : 'Aucun site recensé dans le rayon interrogé.', n === 0));
  return out;
}
