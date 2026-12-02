// supabase/functions/_shared/urbanisme/synthese.ts
// =============================================================
// URBA-1 — SYNTHÈSE D'URBANISME d'une parcelle : document applicable, règles extraites (article, page, document,
// lien), contraintes graphiques, SUP et risques (source, dates), enveloppe indicative et règles limitantes, points
// non résolus, statut global et document exportable (Markdown → PDF / Word par les exports du chat).
// Module PUR : entrées = sorties des outils existants ; aucune E/S, horloge injectée.
//
// RÈGLE D'HONNÊTETÉ : le statut global n'est JAMAIS « conforme ». Il vaut « indicatif » (tout est lu et résolu),
// « a_verifier_professionnel » (au moins un point ouvert) ou « insuffisant » (RNU, carte communale, règlement non lu,
// scanné, illisible). Le texte produit ne déclare jamais un projet conforme.
// =============================================================

import { documentDepuisSources, indicesProcedure, regimeDe, type DocumentUrbanisme, type Regime } from './document.ts';
import { extraireRegles, pagesDepuisTexte, type NonResolue, type RegleExtraite } from './regles.ts';
import { ficheRisques, type LigneRisque, type SortieOutil } from './risques.ts';
import { calculerEnveloppe, type Enveloppe, type Geometrie } from './enveloppe.ts';

export const VERSION_SYNTHESE = 'urba-1' as const;
export type StatutGlobal = 'indicatif' | 'a_verifier_professionnel' | 'insuffisant';

export const MENTION_LEGALE =
  "Synthèse INDICATIVE établie automatiquement par Mimmoza à partir de sources publiques, à la date indiquée. Elle ne vaut " +
  "ni certificat d'urbanisme, ni instruction d'une autorisation, ni avis de conformité : un professionnel (architecte, " +
  "géomètre, juriste en urbanisme) et le service instructeur de la commune font foi.";

export interface ContrainteGraphique { nature: string; libelle: string; portee: string | null; codes: string | null; source: string }

export interface SyntheseUrbanisme {
  version: typeof VERSION_SYNTHESE;
  date_consultation: string;
  parcelle: { idu: string | null; commune: string | null; code_insee: string | null; surface_m2: number | null; lat: number | null; lon: number | null };
  zone: { code: string | null; libelle: string | null; type: string | null };
  document: DocumentUrbanisme;
  regime: Regime;
  lecture_reglement: { statut: string; message: string | null; pages_lues: number[]; fin_non_lue: boolean };
  procedure: { suspecte: boolean; motifs: string[] };
  statut_global: StatutGlobal;
  message_statut: string;
  regles: RegleExtraite[];
  contraintes_graphiques: ContrainteGraphique[];
  risques: LigneRisque[];
  enveloppe: Enveloppe | null;
  non_resolues: NonResolue[];
  sources: Array<{ nom: string; date: string | null; url: string | null }>;
  mention: string;
}

export interface EntreeSynthese {
  dateConsultation: string;
  point: { lat: number | null; lon: number | null; idu: string | null };
  zonage?: SortieOutil | null;
  prescriptions?: SortieOutil | null;
  /** Réponse brute de plu-reglement-v1 (action gpu) ; null si non interrogé. */
  reglement?: Record<string, unknown> | null;
  servitudes?: SortieOutil | null;
  risques?: SortieOutil | null;
  ppr?: SortieOutil | null;
  monuments?: SortieOutil | null;
  parcelle?: { surface_m2: number | null; geometrie: Geometrie | null } | null;
  /** Zone désignée par l'utilisateur quand elle diffère de celle du point (sous-secteur connu de lui). */
  zoneUtilisateur?: string | null;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Nature d'une prescription graphique, lue dans son LIBELLÉ officiel (les codes CNIG restent bruts). */
export function natureDePrescription(libelle: string): string {
  const l = libelle.toLowerCase();
  if (/emplacement r[ée]serv/.test(l)) return 'Emplacement réservé';
  if (/espace bois[ée] class/.test(l)) return 'Espace boisé classé';
  if (/hauteur/.test(l)) return 'Hauteur reportée au plan';
  if (/recul|alignement|retrait|marge|implantation/.test(l)) return 'Recul ou implantation reporté au plan';
  if (/mixit[ée] sociale|logements? sociaux|taille (?:minimale )?des logements/.test(l)) return 'Mixité sociale';
  if (/orientation|\boap\b/.test(l)) return "Périmètre d'OAP";
  if (/patrimoin|paysag|l\.?\s*151-1[9]|l\.?\s*151-23|[ée]l[ée]ment remarquable/.test(l)) return 'Protection patrimoniale ou paysagère';
  if (/inond|risque|zone humide/.test(l)) return 'Secteur de risque ou zone humide';
  if (/pleine terre|v[ée]g[ée]tal|biotope|espace vert/.test(l)) return 'Végétalisation / pleine terre';
  return 'Prescription';
}

export function construireSynthese(e: EntreeSynthese): SyntheseUrbanisme {
  const zd = obj(e.zonage?.data);
  const zones = Array.isArray(zd.zones) ? (zd.zones as Record<string, unknown>[]) : [];
  const zp = obj(zd.zone_principale);
  const commune = obj(zd.commune);
  const r = e.reglement ?? null;
  const pret = r?.statut === 'pret' && typeof r.texte === 'string';
  const document = documentDepuisSources({ reglement: r, zonage: zd, lat: e.point.lat, lon: e.point.lon });
  const regime = regimeDe(document.type);
  const zoneCode = txt(e.zoneUtilisateur) ?? txt(r?.zone_complete) ?? txt(r?.zone) ?? txt(zp.zone) ?? txt(zones[0]?.zone);
  const nonResolues: NonResolue[] = [];

  // ── Règles ──
  let regles: RegleExtraite[] = [];
  let pagesLues: number[] = [];
  if (pret && regime !== 'rnu' && regime !== 'carte_communale') {
    const indices = Array.isArray(r!.decoupage_zone) ? (r!.decoupage_zone as Array<Record<string, unknown>>).map((x) => ({
      famille: String(x.famille) as 'voies' | 'limites' | 'emprise' | 'hauteur', indice: String(x.indice), pages: Array.isArray(x.pages) ? (x.pages as unknown[]).map(Number) : [],
    })) : null;
    const ex = extraireRegles({ pages: pagesDepuisTexte(r!.texte as string), zone: zoneCode, indices, document: { libelle: `${document.libelle_type}${document.territoire ? ` — ${document.territoire}` : ''}${document.date_approbation ? `, approuvé le ${document.date_approbation.split('-').reverse().join('/')}` : ''}${document.fichier_reglement ? ` (${document.fichier_reglement})` : ''}`, url: document.url_reglement } });
    regles = ex.regles; pagesLues = ex.pages_lues; nonResolues.push(...ex.non_resolues);
    if (r!.tronque === true) nonResolues.push({ sujet: 'Fin du chapitre de zone', raison: 'non lue (budget de lecture atteint) : des règles peuvent manquer', page: null, article: null, extrait: null });
    for (const piece of Array.isArray(r!.autres_pieces_reglement) ? (r!.autres_pieces_reglement as unknown[]).slice(0, 6) : []) {
      nonResolues.push({ sujet: `Pièce du règlement non lue : ${String(piece)}`, raison: 'peut contenir des règles applicables (règlement graphique, annexes, OAP)', page: null, article: null, extrait: null });
    }
  } else if (regime === 'rnu') {
    nonResolues.push({ sujet: 'Règlement local', raison: "commune au Règlement national d'urbanisme : aucune règle locale chiffrée ; constructibilité limitée aux parties actuellement urbanisées (principe), appréciée au cas par cas", page: null, article: null, extrait: null });
  } else if (regime === 'carte_communale') {
    nonResolues.push({ sujet: 'Règlement local', raison: "carte communale : elle délimite les secteurs constructibles mais n'a pas de règlement ; les règles du RNU s'appliquent", page: null, article: null, extrait: null });
  } else {
    nonResolues.push({ sujet: 'Règlement écrit', raison: r ? `non lu : ${txt(r.message) ?? String(r.statut ?? 'statut inconnu')}` : 'non interrogé', page: null, article: null, extrait: null });
  }

  // ── Contraintes graphiques (prescriptions du GPU) ──
  const pd = obj(e.prescriptions?.data);
  const prescriptions = Array.isArray(pd.prescriptions) ? (pd.prescriptions as Record<string, unknown>[]) : [];
  const graphiques: ContrainteGraphique[] = prescriptions.slice(0, 30).map((p) => {
    const libelle = txt(p.libelle) ?? 'Prescription sans libellé';
    return { nature: natureDePrescription(libelle), libelle, portee: txt(p.portee), codes: [txt(p.typepsc), txt(p.stypepsc)].filter(Boolean).join(' / ') || null, source: "Géoportail de l'urbanisme (prescriptions) via API Carto IGN" };
  });
  for (const g of graphiques) nonResolues.push({ sujet: `${g.nature} : ${g.libelle}`, raison: 'contrainte reportée au document graphique : emprise exacte et valeur à lire sur le plan', page: null, article: null, extrait: null });
  if (e.prescriptions && e.prescriptions.status !== 'ok') nonResolues.push({ sujet: 'Prescriptions graphiques', raison: `non vérifiées : ${txt(e.prescriptions.message) ?? 'couche non lue'}`, page: null, article: null, extrait: null });

  // ── Risques ──
  const mentions = regles.length ? pagesDepuisTexte(String(r?.texte ?? '')).flatMap((p) => {
    const m = /[^.]{0,120}(?:PPRI|secteur inondable|zone inondable)[^.]{0,120}/i.exec(p.texte);
    return m ? [{ texte: m[0].replace(/\s+/g, ' ').trim(), page: p.page }] : [];
  }).slice(0, 2) : [];
  const risques = ficheRisques({ servitudes: e.servitudes, risques: e.risques, ppr: e.ppr, monuments: e.monuments, mentionsReglement: mentions, dateConsultation: e.dateConsultation });
  for (const l of risques) if (l.statut === 'non_verifie' || l.statut === 'a_verifier') nonResolues.push({ sujet: l.libelle, raison: l.statut === 'non_verifie' ? `non vérifié : ${l.detail}` : l.detail, page: null, article: null, extrait: null });

  // ── Procédure ──
  const procedure = indicesProcedure({ zones, texte: pret ? String(r!.texte) : null });
  for (const m of procedure.motifs) nonResolues.push({ sujet: 'Version du document', raison: m, page: null, article: null, extrait: null });

  // ── Enveloppe ──
  const enveloppe = regles.length ? calculerEnveloppe({ regles, surface_m2: e.parcelle?.surface_m2 ?? null, geometrie: e.parcelle?.geometrie ?? null }) : null;

  // ── Statut global ──
  const insuffisant = regime === 'rnu' || regime === 'carte_communale' || !pret || !regles.some((x) => x.statut !== 'non_reglementee');
  const statut: StatutGlobal = insuffisant ? 'insuffisant' : nonResolues.length || regles.some((x) => x.statut !== 'extraite') ? 'a_verifier_professionnel' : 'indicatif';
  const message = statut === 'insuffisant'
    ? (regime === 'rnu' ? "Commune au RNU : aucune règle locale chiffrée. À vérifier par un professionnel ; Mimmo ne se prononce pas sur la constructibilité."
      : regime === 'carte_communale' ? "Carte communale : pas de règlement local, le RNU s'applique. À vérifier par un professionnel ; Mimmo ne se prononce pas sur la constructibilité."
        : "Règlement non lu ou illisible (non numérisé, scanné, protégé, zone non repérée) : aucune règle chiffrée fiable. À vérifier par un professionnel.")
    : statut === 'a_verifier_professionnel'
      ? `Synthèse indicative avec ${nonResolues.length} point(s) non résolu(s) : à vérifier par un professionnel avant toute décision. Aucune conclusion de conformité.`
      : 'Synthèse indicative : toutes les règles cherchées ont été lues. Elle ne remplace ni le service instructeur ni un professionnel.';

  const sources: SyntheseUrbanisme['sources'] = [
    { nom: `${document.libelle_type}${document.idurba ? ` (${document.idurba})` : ''}`, date: document.date_approbation, url: document.url_reglement },
    { nom: "Géoportail de l'urbanisme — zonage et prescriptions (API Carto IGN)", date: e.dateConsultation.slice(0, 10), url: document.lien_carte_gpu },
    ...[...new Set(risques.map((x) => x.source))].map((nom) => ({ nom, date: e.dateConsultation.slice(0, 10), url: null })),
  ];

  return {
    version: VERSION_SYNTHESE,
    date_consultation: e.dateConsultation,
    parcelle: { idu: e.point.idu, commune: txt(commune.nom), code_insee: txt(commune.code_insee), surface_m2: e.parcelle?.surface_m2 ?? null, lat: e.point.lat, lon: e.point.lon },
    zone: { code: zoneCode, libelle: txt(r?.zone_libelle_long) ?? txt(zp.libelle_long) ?? txt(zones[0]?.libelle_long), type: txt(r?.type_zone) ?? txt(zp.type_zone) ?? txt(zones[0]?.type_zone) },
    document, regime,
    lecture_reglement: { statut: String(r?.statut ?? 'non_interroge'), message: txt(r?.message), pages_lues: pagesLues, fin_non_lue: r?.tronque === true },
    procedure,
    statut_global: statut, message_statut: message,
    regles, contraintes_graphiques: graphiques, risques, enveloppe,
    non_resolues: nonResolues.slice(0, 40),
    sources, mention: MENTION_LEGALE,
  };
}

// ── Présentation (texte exportable) ───────────────────────────────────────────

const LIB_STATUT_REGLE: Record<RegleExtraite['statut'], string> = { extraite: 'lue', a_verifier: 'à vérifier', ambigue: 'ambiguë', non_reglementee: 'non réglementée' };
const LIB_STATUT_RISQUE: Record<LigneRisque['statut'], string> = { constate: 'constaté', non_constate: 'non constaté par la source', a_verifier: 'à vérifier', non_verifie: 'non vérifié' };
const LIB_STATUT_GLOBAL: Record<StatutGlobal, string> = { indicatif: 'Indicatif', a_verifier_professionnel: 'À vérifier par un professionnel', insuffisant: 'Insuffisant — à vérifier par un professionnel' };
const cellule = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const dateFr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : 'non publiée');

export function valeurLisible(r: RegleExtraite): string {
  if (r.statut === 'non_reglementee') return 'non réglementée';
  if (r.valeur !== null) return `${r.valeur} ${r.unite}${r.mesure ? ` (${r.mesure})` : ''}${r.formule ? ` ; formule ${r.formule}` : ''}`;
  const vals = r.valeurs.map((v) => `${v.valeur} ${r.unite}${v.bande ? ` bande ${v.bande}` : ''}${v.mesure ? ` (${v.mesure})` : ''}`);
  return vals.length ? vals.join(' / ') : r.formule ? `formule ${r.formule}` : '—';
}

/** Document de synthèse (Markdown) : sections fixes, sources et réserves ; exportable en PDF et Word par le chat. */
export function documentMarkdown(s: SyntheseUrbanisme): string {
  const l: string[] = [];
  const titre = `Synthèse d'urbanisme — ${s.parcelle.idu ?? 'parcelle'}${s.parcelle.commune ? `, ${s.parcelle.commune}` : ''}`;
  l.push(`# ${titre}`, '', `**Statut : ${LIB_STATUT_GLOBAL[s.statut_global]}.** ${s.message_statut}`, '', `Consultation des sources : ${dateFr(s.date_consultation)}.`, '');
  l.push('## 1. Document applicable', '', `- ${s.document.libelle_type}${s.document.territoire ? ` — ${s.document.territoire}` : ''}`,
    `- Identifiant : ${s.document.idurba ?? 'non publié'} ; approbation : ${dateFr(s.document.date_approbation)}`,
    `- Zone : ${s.zone.code ?? 'non connue'}${s.zone.libelle ? ` — ${s.zone.libelle}` : ''}${s.zone.type ? ` (type ${s.zone.type})` : ''}`,
    ...(s.document.url_reglement ? [`- Règlement : ${s.document.url_reglement}`] : []),
    ...(s.document.lien_carte_gpu ? [`- Carte du Géoportail de l'urbanisme : ${s.document.lien_carte_gpu}`] : []),
    ...s.procedure.motifs.map((m) => `- ⚠ ${m}`), '');
  l.push('## 2. Règles extraites du règlement', '');
  if (s.regles.length) {
    l.push('| Règle | Valeur | Statut | Article | Page | Extrait |', '|---|---|---|---|---|---|');
    for (const r of s.regles) l.push(`| ${r.libelle} | ${cellule(valeurLisible(r))} | ${LIB_STATUT_REGLE[r.statut]} | ${cellule(r.citation.article ?? '—')} | ${r.citation.page ?? '—'} | ${cellule(r.citation.extrait).slice(0, 160)} |`);
    const conds = s.regles.flatMap((r) => r.conditions.filter((c) => c.type !== 'formule').slice(0, 3).map((c) => `- ${r.libelle} — ${c.type === 'alternative' ? 'règle alternative' : c.type === 'secteur' ? 'autre secteur' : c.type} (p. ${c.page ?? '?'}) : ${c.texte}`));
    if (conds.length) l.push('', 'Conditions, alternatives et exceptions citées :', '', ...conds.slice(0, 20));
  } else l.push('Aucune règle chiffrée extraite (voir statut et points non résolus).');
  l.push('');
  if (s.contraintes_graphiques.length) {
    l.push('## 3. Contraintes reportées au plan (prescriptions)', '', '| Nature | Libellé officiel | Portée |', '|---|---|---|');
    for (const g of s.contraintes_graphiques) l.push(`| ${g.nature} | ${cellule(g.libelle)} | ${g.portee ?? '—'} |`);
    l.push('');
  } else l.push('## 3. Contraintes reportées au plan (prescriptions)', '', "Aucune prescription publiée au Géoportail de l'urbanisme sur ce point (une absence n'est pas une preuve).", '');
  l.push('## 4. Servitudes et risques', '', '| Sujet | Statut | Détail | Source | Date de la donnée |', '|---|---|---|---|---|');
  for (const x of s.risques) l.push(`| ${x.libelle} | ${LIB_STATUT_RISQUE[x.statut]} | ${cellule(x.detail).slice(0, 220)} | ${cellule(x.source)} | ${dateFr(x.date_donnee)} |`);
  l.push('', `Sources consultées le ${dateFr(s.date_consultation)}. Une absence dans une source n'est pas une preuve d'absence.`, '');
  l.push('## 5. Enveloppe constructible indicative', '');
  const v = s.enveloppe;
  if (!v || v.statut === 'impossible') l.push('Non calculée : règles ou surface insuffisantes.', ...(v?.manquants ?? []).map((m) => `- Manque : ${m}`));
  else {
    l.push(`- Terrain : ${v.surface_terrain_m2} m² (${v.source_surface})`, `- Emprise bâtie plafond : ${v.emprise_max_m2 ?? '—'} m²${v.emprise_limitante ? ` — limitée par ${v.emprise_limitante}` : ''}`,
      `- Hauteur plafond : ${v.hauteur_max_m ?? '—'} m${v.hauteur_limitante ? ` — limitée par ${v.hauteur_limitante}` : ''} ; niveaux : ${v.niveaux ?? '—'}`,
      `- Surface de plancher BRUTE indicative : ${v.surface_plancher_brute_m2 ?? '—'} m²`, '', ...v.explications.map((x) => `- ${x}`), '', 'Hypothèses :', '', ...v.hypotheses.map((x) => `- ${x}`),
      ...(v.manquants.length ? ['', 'Non pris en compte :', '', ...v.manquants.map((x) => `- ${x}`)] : []));
  }
  l.push('', '## 6. Points non résolus (à vérifier par un professionnel)', '');
  if (s.non_resolues.length) for (const n of s.non_resolues) l.push(`- **${n.sujet}** : ${n.raison}${n.article ? ` (${n.article}${n.page ? `, p. ${n.page}` : ''})` : n.page ? ` (p. ${n.page})` : ''}`);
  else l.push('Aucun point ouvert repéré par la lecture automatique ; la synthèse reste indicative.');
  l.push('', '## 7. Sources', '', ...s.sources.map((x) => `- ${x.nom}${x.date ? ` — ${dateFr(x.date)}` : ''}${x.url ? ` — ${x.url}` : ''}`), '', `_${s.mention}_`);
  return l.join('\n');
}
