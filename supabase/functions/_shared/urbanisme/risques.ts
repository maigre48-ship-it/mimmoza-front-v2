// supabase/functions/_shared/urbanisme/risques.ts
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
    const detail = dedans.length
      ? `Parcelle DANS le périmètre de : ${dedans.map(nom).join(' ; ')}. Le zonage réglementaire (rouge, bleu…) et son règlement ne sont pas publiés en API : à lire dans le PPR.`
      : statut === 'non_constate' ? `Plan(s) sur la commune, parcelle hors du périmètre publié : ${g.map(nom).join(' ; ')}.`
        : `Plan(s) sur la commune, périmètre non testé pour la parcelle : ${g.map(nom).join(' ; ')}.`;
    out.push(ligne(sujet, { statut, detail, source: srcPpr, date_donnee: plusRecente(g.map((p) => p.date_approbation)), date_consultation: dc, avertissement: statut === 'constate' ? null : AVERT_ABSENCE }));
  }
  // URBA-2 — zonage réglementaire publié en SUP (PM1 / PM3) sur la parcelle : constaté, avec la zone si elle est écrite.
  for (const s of sups.filter((x) => /^PM[13]$/i.test(String(x.categorie ?? '')))) {
    const libelle = [txt(s.nom), txt(s.nom_assiette), txt(s.type_assiette)].filter(Boolean).join(' — ');
    const sujet: SujetRisque = /^PM3$/i.test(String(s.categorie)) ? 'pprt' : /inond|crue|submersion|ppri/i.test(libelle) ? 'ppri' : 'pprn';
    const l = out.find((x) => x.sujet === sujet)!;
    const zone = zonePprEcrite(libelle);
    l.statut = 'constate';
    l.source = `${l.source} ; ${srcSup}`;
    l.detail += ` Servitude ${String(s.categorie).toUpperCase()} publiée sur la parcelle (« ${libelle || 'sans libellé'} ») : ${zone ? `zone réglementaire écrite dans l'assiette : « ${zone} » — règlement de cette zone à lire dans le PPR.` : 'la couleur de zone (rouge, bleue…) n’est pas écrite dans l’assiette : à lire sur la carte réglementaire du PPR.'}`;
    l.date_donnee = l.date_donnee ?? (txt(s.date_maj) ? String(s.date_maj).slice(0, 10) : null);
    l.avertissement = null;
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
    l.detail += ` Le règlement lu cite un secteur inondable / PPRI${mentionInond.page ? ` (p. ${mentionInond.page})` : ''} : « ${mentionInond.texte.slice(0, 160)} ».`;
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
    out.push(ligne('abf_mh', { statut: 'constate', detail: `Servitude patrimoniale publiée : ${supPat.map((s) => `${txt(s.categorie)} — ${txt(s.nom) ?? txt(s.categorie_label) ?? ''}`).join(' ; ')}. Le projet relève de l'avis de l'architecte des Bâtiments de France.`, source: srcMh, date_donnee: plusRecente(supPat.map((s) => s.date_maj)), date_consultation: dc, avertissement: null }));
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
