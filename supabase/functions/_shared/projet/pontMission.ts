// supabase/functions/_shared/projet/pontMission.ts
// =============================================================================
// PARCOURS-PONT-1 (09/12/2026) — PONT « mission à la carte → projet → moteur → bilan ». Module PUR (aucun réseau,
// aucune base, aucun modèle, aucune horloge : l'horodatage et l'identifiant du projet sont fournis par l'appelant).
//
// Rupture 1 de PARCOURS-COMPLET-1 : rien ne relie la mission à la 3D (ni `agent_conceptions` ni le Project Core
// ne sont alimentés). Trois traductions, toutes faites par le CODE (l'IA orchestre, le code calcule) :
//   (a) etatProjetDepuisMission   : sorties M01/M03/M04/M05/M06/M13 → document ProjectGraph v2 (Project Core) où
//                                   CHAQUE valeur garde sa provenance (source lue, calcul, hypothèse [H], saisie) ;
//                                   + champs d'une ligne `agent_conceptions` (conceptionDepuisMission) ;
//   (b) entreeMoteurDossierProjet : programme de la mission → demande du service moteur du Studio
//                                   (`creer-batiment` + livrables chiffrage DPGF, IFC, plans), validée contre la copie
//                                   site du catalogue des commandes du Studio ;
//   (c) bilanAvecDpgfMoteur       : au retour, la DPGF du moteur (DonneesChiffrage du contrat services/moteur) devient
//                                   le coût des travaux du bilan de M13 (lot PC-G). UNE seule source fait foi : le coût
//                                   au ratio n'est plus compté, et c'est dit ; totaux contrôlés ; écart expliqué poste
//                                   par poste (même moteur unique `_shared/finance/bilan`, même construction que m13).
// Rien n'est inventé : une donnée absente reste « inconnue » (état `unknown` avec sa raison) ou fait refuser l'étape.
// =============================================================================

import { FORMAT_PROJECT_GRAPH, type Obj } from './graphe.ts';
import { calculerBilanUnique } from '../finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../finance/bilan/inversion.ts';
import {
  arrondirBilan, entreesDepuisProgramme, estIleDeFrance, euro,
  type BilanArrondi, type EntreesProgramme, type EntreesResolues, type HypotheseProgramme,
} from '../finance/bilan/programme.ts';
import type { LotTravaux } from '../finance/bilan/types.ts';
// PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES, éteint par défaut : options `chiffres`, absentes = inchangé).
import { chiffresDeDonnees, controlerAvecChiffres, empriseDepuisChiffres, gabaritDepuisMoteur, referenceDe, type ReculsTransmis } from '../urbanisme/raccordementChiffres.ts';
import type { ControleGabarit } from '../urbanisme/chiffres.ts';

export const VERSION_PONT = 'parcours-pont-1';

// ── Entrée : sorties d'une mission à la carte ──────────────────────────────────

/** Ligne du rapport de mission (code du module, statut, raison). */
export interface LigneMission { readonly code: string; readonly statut: string; readonly raison?: string | null }

/**
 * Sorties d'une mission telles que l'exécution les garde (`ContexteExecution.livres` : `donnees` de chaque module
 * livré) et telles que l'essai PARCOURS-COMPLET-1 les a écrites (`essai/sorties/mission-*.json`).
 */
export interface SortiesMission {
  readonly lignes: readonly LigneMission[];
  readonly donnees: Readonly<Partial<Record<string, unknown>>>;
  readonly version_grille?: string | null;
  /** Texte de source renvoyé par chaque outil (facultatif ; sinon l'outil de la mission est nommé). */
  readonly sources?: Readonly<Partial<Record<string, string>>>;
}

const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 4000): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const RE_IDU = /^[0-9]{2}[0-9AB][0-9]{2}[0-9]{3}[0-9A-Z]{2}[0-9]{4}$/;
const RE_INSEE = /^[0-9]{2}[0-9AB][0-9]{2}$/;
const fr = (v: number, d = 2): string => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');
const eur = (v: number): string => `${v < 0 ? '−' : ''}${String(Math.abs(euro(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;

/** Module livré (statut « livre ») : ses données (objet vide s'il n'en porte pas) ; null sinon. */
export function livre(s: SortiesMission, code: string): Obj | null {
  const l = s.lignes.find((x) => x.code === code);
  if (!l || l.statut !== 'livre') return null;
  const d = s.donnees[code];
  return d && typeof d === 'object' ? d as Obj : {};
}

/** Outils réels de chaque module (mission-carte-reels.ts) : identité de la source quand l'outil n'a pas donné son texte. */
export const SOURCES_MODULES = {
  M01: { kind: 'cadastral-dataset', title: 'Identification foncière (M01) — Base Adresse Nationale, API Carto cadastre (IGN)', outil: 'get_parcelle_depuis_adresse' },
  M03: { kind: 'regulatory-document', title: 'Synthèse d’urbanisme (M03) — Géoportail de l’urbanisme, règlement du document d’urbanisme', outil: 'synthese_urbanisme' },
  M04: { kind: 'dataset', title: 'Risques (M04) — Géorisques', outil: 'get_risks_georisques' },
  M05: { kind: 'dataset', title: 'Étude de marché (M05) — DVF géolocalisées (DGFiP, Etalab)', outil: 'get_dvf_comparables' },
} as const;

// ── (a) État du projet : ProjectGraph v2 ───────────────────────────────────────

export interface OptionsEtat {
  /** Identité du projet (uuid attribué par le Project Core) — jamais tirée au hasard ici. */
  readonly projetId: string;
  /** Horodatage de la révision (horloge de l'appelant). */
  readonly horodatage: string;
  readonly nom?: string;
  readonly auteur?: string;
}

export interface EtatProjet {
  /** Document ProjectGraph v2 (révision 1 ; `rebaserGraphe` de graphe.ts pour l'écrire sur un projet existant). */
  readonly graphe: Obj;
  /** Ce qui manque pour aller à la 3D sans ressaisie (phrases en français). */
  readonly manques: readonly string[];
  /** Modules de la mission repris dans le graphe. */
  readonly modulesRepris: readonly string[];
}

type Quantite =
  | { state: 'known'; value: number; unit: string; provenance: Obj; validation?: Obj }
  | { state: 'unknown'; reason: string; expectedUnit?: string };

const inconnu = (raison: string, unite?: string): Quantite => ({ state: 'unknown', reason: raison.slice(0, 4000), ...(unite ? { expectedUnit: unite } : {}) });
const lu = (value: number, unit: string, sourceIds: string[], at: string): Quantite => ({ state: 'known', value, unit, provenance: { origin: 'source', sourceIds, recordedAt: at } });
const calcule = (value: number, unit: string, derivedFromIds: string[], at: string, assumptionIds: string[] = []): Quantite =>
  ({ state: 'known', value, unit, provenance: { origin: 'derived', derivedFromIds, ...(assumptionIds.length ? { assumptionIds } : {}), recordedAt: at } });

/** Unité du moteur de bilan → unité fermée du ProjectGraph ; null : valeur non numérique (rangée en extension). */
function uniteGraphe(u: string): string | null {
  const x = u.trim();
  if (/^€\/m²/.test(x)) return 'EUR/m2';
  if (/^€/.test(x)) return 'EUR';
  if (/^%/.test(x)) return 'percent';
  if (x === '×') return 'ratio';
  if (/^m²/.test(x)) return 'm2';
  if (/^mois/.test(x)) return 'month';
  if (/^niveaux?$/.test(x)) return 'level';
  if (/^logements?$/.test(x)) return 'count';
  return null;
}
const cleGraphe = (c: string): string => {
  const parts = c.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const k = parts.map((p, i) => (i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1))).join('');
  return /^[a-z]/.test(k) ? k.slice(0, 64) : `h${k}`.slice(0, 64);
};

/** Hypothèses du programme partagées par M06 et M13 (une seule entité par hypothèse). */
const ASM_PROGRAMME = { ratioShabSdp: 'asm_ratio_shab_sdp', surfaceMoyenneLogementM2: 'asm_surface_moyenne_logement' } as const;
/** Énoncé d'une hypothèse du moteur de bilan : sa source telle quelle (le « [H] » y figure quand c'en est une). */
const enonce = (h: HypotheseProgramme): string => `${h.libelle} = ${String(h.valeur).replace('.', ',')} ${h.unite} — ${h.source}`.slice(0, 4000);

/** Niveaux de l'enveloppe M03 → R+n du Studio (niveaux hors sol − 1) ; null si inconnu. */
export function rPlusN(niveaux: number | null): number | null {
  return niveaux !== null && Number.isInteger(niveaux) && niveaux >= 1 ? niveaux - 1 : null;
}

/** Entrées du bilan de M13, construites EXACTEMENT comme `m13` de mission-carte-reels.ts (même appel au moteur). */
export function entreesBilanMission(s: SortiesMission, complement: Partial<EntreesProgramme> = {}): { ok: true; resolues: EntreesResolues; prix: { valeur: number; source: string } } | { ok: false; raisons: string[] } {
  const raisons: string[] = [];
  const f = livre(s, 'M01');
  const g = livre(s, 'M06');
  const m = livre(s, 'M05');
  const idu = tx(f?.idu, 20);
  if (!f || !idu) raisons.push('parcelle non identifiée (M01 non livré)');
  const sdp = nb(g?.sdp_m2);
  if (sdp === null || sdp <= 0) raisons.push('programme absent (M06 non livré)');
  // Phase 2 de m13 : un prix retenu par le préalable n'est pas encore rangé dans les données (« À raccorder ») ;
  // s'il l'est un jour sous `M13.prix_retenu`, il est repris tel quel.
  const retenu = obj(obj(s.donnees['M13']).prix_retenu);
  const prixRetenu = nb(retenu.prixEurM2);
  const prix = prixRetenu ?? nb(m?.prixNeufM2);
  if (prix === null || prix <= 0) raisons.push('aucun prix de vente du neuf (M05 sans vente neuve, aucun prix retenu) : le bilan n’est pas calculé');
  if (raisons.length) return { ok: false, raisons };
  const source = prixRetenu !== null
    ? (tx(retenu.source, 300) ?? 'prix retenu par le préalable de M13')
    : `médiane DVF des ventes d’appartements neufs (${tx(m?.refPrixNeuf, 120) ?? 'étude de marché'}, ${nb(m?.transactionsNeuf) ?? '?'} ventes)`;
  // VARIANTE-M07-1 : M06 marqué « variante retenue » (posé seulement par `sortiesMissionAvecVariante`, interrupteur
  // COPILOT_VARIANTE_RETENUE ; jamais présent sinon) → la SHAB vendue et le nombre de logements sont ceux de la variante,
  // source dite, au lieu du ratio SHAB/SDP et de la surface moyenne par défaut. Absent : appel d'avant, à l'identique.
  const codeVr = tx(g?.variante_retenue, 4);
  const vr = codeVr && nb(g?.shab_m2) !== null && nb(g?.shab_m2)! > 0 && nb(g?.logements) !== null && Number.isInteger(nb(g?.logements)) && nb(g?.logements)! > 0
    ? { shab: nb(g?.shab_m2)!, logements: nb(g?.logements)!, source: tx(obj(g?.logements_trace).source, 300) ?? `variante ${codeVr} retenue par l’utilisateur` } : null;
  const provPrixBase = (prixRetenu !== null ? (tx(retenu.provenance, 20) ?? 'utilisateur') : 'etude') as 'etude';
  const resolues = entreesDepuisProgramme({
    titre: `Bilan à rebours — parcelle ${idu}`, sdpM2: sdp!, prixVenteEurM2: prix!, foncierEur: null,
    ...(prixRetenu !== null && retenu.base === 'HT' ? { basePrixVente: 'HT' as const } : {}),
    taxeAmenagement: { ileDeFrance: estIleDeFrance(tx(f?.code_insee, 5)) === true },
    provenances: { prixVenteEurM2: (prixRetenu !== null ? (tx(retenu.provenance, 20) ?? 'utilisateur') : 'etude') as 'etude' },
    sources: { prixVenteEurM2: source },
    ...complement,
    ...(vr ? {
      shabM2: vr.shab, nombreLogements: vr.logements,
      provenances: { ...(complement.provenances ?? { prixVenteEurM2: provPrixBase }), shabM2: 'outil' as const, nombreLogements: 'outil' as const },
      sources: { ...(complement.sources ?? { prixVenteEurM2: source }), shabM2: vr.source, nombreLogements: vr.source },
    } : {}),
  });
  if (resolues.manques.length) return { ok: false, raisons: resolues.manques.map((x) => `bilan incomplet : ${x}`) };
  return { ok: true, resolues, prix: { valeur: prix!, source } };
}

/**
 * (a) Sorties de mission → ProjectGraph v2. Chaque quantité porte sa provenance :
 *   lu dans une source (M01, M05) → origin « source » ; calculé par le code (enveloppe M03, programme M06, bilan M13)
 *   → « derived » + hypothèses rattachées ; valeur par défaut du moteur → « declared-default » + hypothèse dont
 *   l'énoncé reprend la source telle quelle ([H] ou texte légal) ; absent → « unknown » avec la raison.
 * Le document passe le schéma JSON v2 ET le validateur complet du Studio (R1-R19, V1-V12) en mode « initial ».
 */
export function etatProjetDepuisMission(s: SortiesMission, o: OptionsEtat): EtatProjet {
  const at = o.horodatage;
  const manques: string[] = [];
  const repris: string[] = [];
  const sources: Obj[] = [];
  const assumptions: Obj[] = [];
  const externalRefs: Obj[] = [];
  const derived: Obj[] = [];
  const parcels: Obj[] = [];
  const programmes: Obj[] = [];
  const scenarios: Obj[] = [];
  const economicModels: Obj[] = [];
  const ruleSets: Obj[] = [];
  const asm = (id: string, statement: string, kind: string) => {
    if (!assumptions.some((a) => a['id'] === id)) assumptions.push({ id, rev: 1, statement: statement.slice(0, 4000), kind, status: 'open', introducedBy: `mission à la carte (${VERSION_PONT})`, introducedAt: at });
    return id;
  };
  const source = (code: keyof typeof SOURCES_MODULES, note?: string | null) => {
    const d = SOURCES_MODULES[code];
    const id = `src_mission_${code.toLowerCase()}`;
    const texte = tx(s.sources?.[code], 3000);
    sources.push({ id, rev: 1, kind: d.kind, title: d.title, retrievedAt: at, note: [`outil ${d.outil}`, texte ? `source rendue : ${texte}` : null, note ?? null].filter(Boolean).join(' — ').slice(0, 4000) });
    return id;
  };

  // M01 — parcelle (lue).
  const m01 = livre(s, 'M01');
  const idu = tx(m01?.idu, 20)?.toUpperCase() ?? null;
  const insee = tx(m01?.code_insee, 5);
  const inseeOk = !!insee && RE_INSEE.test(insee);
  let parId: string | null = null;
  if (m01 && idu && RE_IDU.test(idu)) {
    repris.push('M01');
    const src = source('M01', tx(m01.adresse, 300) ? `adresse retenue : ${tx(m01.adresse, 300)}` : null);
    parId = `par_${idu}`;
    const surf = nb(m01.contenance_m2);
    parcels.push({
      id: parId, rev: 1, label: `Parcelle ${idu}${tx(m01.commune, 120) ? ` — ${tx(m01.commune, 120)}` : ''}`,
      cadastralRef: { idu, ...(inseeOk ? { communeInsee: insee } : {}), provenance: { origin: 'source', sourceIds: [src], recordedAt: at } },
      geometry: { state: 'unknown', reason: 'contour non transmis par la mission (M01 ne garde que l’identifiant et le point cadastral)' },
      area: surf !== null ? lu(surf, 'm2', [src], at) : inconnu('contenance cadastrale non publiée', 'm2'),
      ...(nb(m01.lat) !== null && nb(m01.lng) !== null ? { extensions: { 'x-mimmoza-mission': { pointCadastral: { lat: nb(m01.lat), lng: nb(m01.lng), systeme: 'WGS84', provenance: 'lu (M01)' } } } } : {}),
    });
    externalRefs.push({ id: `ext_idu_${idu}`, rev: 1, system: 'cadastre.idu', externalId: idu, relation: 'identifier', targetId: parId, observedAt: at });
    if (inseeOk) externalRefs.push({ id: `ext_insee_${insee}`, rev: 1, system: 'insee.commune', externalId: insee, relation: 'identifier', targetId: 'project', observedAt: at });
    manques.push('Contour de la parcelle : non transmis par la mission (la 3D le relit à l’API Carto, comme la conception).');
  } else manques.push('Parcelle : M01 non livré, aucun état de projet localisé.');

  // M03 — enveloppe constructible (calculée par la synthèse d'urbanisme, indicative).
  const m03 = livre(s, 'M03');
  let rsId: string | null = null;
  let envId: string | null = null;
  const manquantsM03 = m03 && Array.isArray(m03.manquants) ? (m03.manquants as unknown[]).map((x) => tx(x, 300)).filter((x): x is string => !!x) : [];
  const asmEnveloppe = m03 && parId ? asm('asm_enveloppe_m03', `Enveloppe constructible de la synthèse d’urbanisme, statut « ${tx(m03.statut_global, 60) ?? 'inconnu'} », enveloppe ${tx(m03.enveloppe_statut, 20) ?? 'inconnue'} : indicative, à valider par un professionnel.${manquantsM03.length ? ` Non pris en compte : ${manquantsM03.join(' ; ')}.` : ''}`, 'interpretation') : null;
  if (m03 && parId) {
    repris.push('M03');
    const src = source('M03', tx(m03.zone, 40) ? `zone ${tx(m03.zone, 40)}` : null);
    rsId = 'rs_mission_m03';
    ruleSets.push({
      id: rsId, rev: 1, label: `Document d’urbanisme — zone ${tx(m03.zone, 40) ?? 'inconnue'}`,
      jurisdiction: { ...(inseeOk ? { communeInsee: insee } : {}), documentType: 'unknown', ...(tx(m03.zone, 32) ? { zoneCode: tx(m03.zone, 32) } : {}) },
      sourceIds: [src], parcelIds: [parId], validation: { status: 'unvalidated', note: `statut de la synthèse : ${tx(m03.statut_global, 60) ?? 'inconnu'}` },
    });
    envId = 'drv_mission_enveloppe';
    const q = (v: unknown, u: string, raison: string) => (nb(v) !== null ? calcule(nb(v)!, u, [parId!, rsId!], at, [asmEnveloppe!]) : inconnu(raison, u));
    derived.push({
      id: envId, rev: 1, kind: 'buildable-envelope', producer: { system: 'mimmoza', component: 'synthese_urbanisme (mission à la carte, M03)' },
      sourceRevision: 1, inputs: [{ id: parId, rev: 1 }, { id: rsId, rev: 1 }], createdAt: at, status: 'valid',
      summary: {
        sdpBrute: q(m03.sdp_brute_m2, 'm2', 'surface de plancher non calculée (emprise ou hauteur non lue)'),
        empriseMax: q(m03.emprise_max_m2, 'm2', 'emprise maximale non calculée'),
        niveaux: q(m03.niveaux, 'level', 'nombre de niveaux non calculé'),
        surfaceTerrain: q(m03.surface_terrain_m2, 'm2', 'surface du terrain non relue par la synthèse'),
      },
      extensions: { 'x-mimmoza-mission': { limites: Array.isArray(m03.limites) ? m03.limites : [], manquants: manquantsM03, statut: tx(m03.statut_global, 60), enveloppe: tx(m03.enveloppe_statut, 20) } },
    });
    manques.push('Règles chiffrées du PLU (hauteur, emprise %, reculs, pleine terre, stationnement) : la mission ne garde que l’enveloppe M03, pas les règles une à une — la conception 3D devra les relire, ou M03 devra les ranger dans ses données.');
  } else if (!m03) manques.push('Urbanisme : M03 non livré, aucune enveloppe constructible.');

  // M04 — risques : fiche livrée, aucune donnée structurée dans les sorties de M04 (blocs seulement).
  if (livre(s, 'M04')) { repris.push('M04'); source('M04', 'fiche des risques livrée dans la conversation ; aucune donnée structurée transmise par le module'); }

  // M05 — marché (prix du neuf lu, ou absent).
  const m05 = livre(s, 'M05');
  const srcM05 = m05 ? source('M05', tx(m05.refPrixNeuf, 300) ? `référence du prix du neuf : ${tx(m05.refPrixNeuf, 300)}` : 'aucune vente d’appartement neuf retenue') : null;
  if (m05) repris.push('M05');

  // M06 — programme théorique (calculé), hypothèses du moteur rattachées.
  const m06 = livre(s, 'M06');
  let prgId: string | null = null;
  const scnId = 'scn_mission';
  if (m06 && parId) {
    repris.push('M06');
    prgId = 'prg_mission';
    const r = entreesDepuisProgramme({ sdpM2: nb(m06.sdp_m2) ?? 0, foncierEur: null });
    const hRatio = r.hypotheses.find((h) => h.cle === 'ratioShabSdp');
    const hSurf = r.hypotheses.find((h) => h.cle === 'surfaceMoyenneLogementM2');
    const aRatio = hRatio ? asm(ASM_PROGRAMME.ratioShabSdp, enonce(hRatio), 'declared-default') : null;
    const aSurf = hSurf ? asm(ASM_PROGRAMME.surfaceMoyenneLogementM2, enonce(hSurf), 'declared-default') : null;
    const amont = envId ? [envId] : [parId];
    const t = (v: unknown, u: string, as: (string | null)[]) => (nb(v) !== null ? calcule(nb(v)!, u, amont, at, as.filter((x): x is string => !!x)) : inconnu('non calculé par M06', u));
    programmes.push({
      id: prgId, rev: 1, name: 'Programme théorique de la mission (plafond sous hypothèses, pas un projet dessiné)', status: 'proposed', scenarioId: scnId,
      targets: {
        sdp: t(m06.sdp_m2, 'm2', [asmEnveloppe]),
        shab: t(m06.shab_m2, 'm2', [asmEnveloppe, aRatio]),
        logements: t(m06.logements, 'count', [asmEnveloppe, aRatio, aSurf]),
      },
      ...(m06.terrain_bati === true ? { extensions: { 'x-mimmoza-mission': { terrainBati: true, plafondTheorique: true } } } : {}),
    });
  } else if (!m06) manques.push('Programme : M06 non livré, rien à transmettre à la maquette.');

  // M13 — bilan à rebours : entrées du modèle économique (avec provenance) + résultat dérivé.
  const m13 = livre(s, 'M13');
  if (m13 && parId) {
    const e = entreesBilanMission(s);
    if (e.ok) {
      repris.push('M13');
      const ecoId = 'eco_mission_m13';
      const inputs: Record<string, Quantite> = {};
      const nonNumeriques: Record<string, string> = {};
      for (const h of e.resolues.hypotheses as HypotheseProgramme[]) {
        const u = uniteGraphe(h.unite);
        const k = cleGraphe(h.cle);
        if (typeof h.valeur !== 'number' || u === null) { nonNumeriques[k] = `${String(h.valeur)} ${h.unite} — ${h.source}`.slice(0, 600); continue; }
        if (h.cle === 'sdpM2') inputs[k] = calcule(h.valeur, u, prgId ? [prgId] : [parId], at); // SDP passée par m13 depuis M06
        else if (h.provenance === 'defaut') {
          // Valeur par défaut du moteur : [H] quand sa source le dit, sinon valeur légale citée (CGI, BOI…) — jamais requalifiée.
          const a = asm(ASM_PROGRAMME[h.cle as keyof typeof ASM_PROGRAMME] ?? `asm_bilan_${k}`.slice(0, 68), enonce(h), 'declared-default');
          inputs[k] = { state: 'known', value: h.valeur, unit: u, provenance: { origin: 'declared-default', assumptionIds: [a], recordedAt: at } };
        } else if (h.provenance === 'etude' && srcM05) inputs[k] = lu(h.valeur, u, [srcM05], at);
        else if (h.provenance === 'utilisateur') inputs[k] = { state: 'known', value: h.valeur, unit: u, provenance: { origin: 'user-input', recordedAt: at } };
        else inputs[k] = calcule(h.valeur, u, prgId ? [prgId] : [parId], at);
      }
      economicModels.push({ id: ecoId, rev: 1, scenarioId: scnId, authorityRefId: null, currency: 'EUR', inputs, extensions: { 'x-mimmoza-mission': { valeursNonNumeriques: nonNumeriques, moteur: 'bilan-unique (_shared/finance/bilan)' } } });
      const cf = nb(m13.charge_fonciere_admissible_eur);
      const res = nb(m13.resultat_eur);
      derived.push({
        id: 'drv_mission_bilan', rev: 1, kind: 'developer-balance', scenarioId: scnId, producer: { system: 'mimmoza', component: 'bilan à rebours (mission à la carte, M13)' },
        sourceRevision: 1, inputs: [{ id: ecoId, rev: 1 }, ...(prgId ? [{ id: prgId, rev: 1 }] : [])], createdAt: at, status: 'valid',
        summary: {
          chargeFonciereAdmissible: cf !== null ? calcule(cf, 'EUR', [ecoId], at) : inconnu('non rendu par M13', 'EUR'),
          resultat: res !== null ? calcule(res, 'EUR', [ecoId], at) : inconnu('non rendu par M13', 'EUR'),
        },
      });
    } else manques.push(`Bilan : ${e.raisons.join(' ; ')}`);
  } else if (!m13) manques.push('Bilan : M13 non livré (aucun bilan à rapprocher de la DPGF).');

  if (parId) {
    scenarios.push({
      id: scnId, rev: 1, name: 'Mission à la carte — plafond théorique', status: 'candidate', parcelIds: [parId],
      ruleSetIds: rsId ? [rsId] : [], assumptionIds: assumptions.map((a) => String(a['id'])), ...(prgId ? { programmeId: prgId } : {}),
    });
  }

  const commune = tx(m01?.commune, 120);
  const adresse = tx(m01?.adresse, 300);
  const graphe: Obj = {
    format: FORMAT_PROJECT_GRAPH,
    schemaVersion: '2.0',
    project: {
      id: o.projetId,
      name: (o.nom ?? `Mission à la carte — ${commune ?? 'commune inconnue'}${idu ? ` ${idu}` : ''}`).slice(0, 4000),
      createdAt: at,
      ...(inseeOk || adresse ? { location: { ...(inseeOk ? { communeInsee: insee } : {}), ...(adresse ? { address: adresse } : {}) } } : {}),
    },
    revision: { number: 1, previousNumber: null, createdAt: at, author: (o.auteur ?? 'mission à la carte').slice(0, 4000), note: `Pont mission → projet (${VERSION_PONT}) : modules ${repris.join(', ') || 'aucun'}.` },
    sources, assumptions, externalRefs, parcels,
    regulation: { ruleSets, rules: [] },
    economicModels, scenarios, programmes, derived,
    extensions: {
      'x-mimmoza-mission': {
        grille: s.version_grille ?? null,
        modules: s.lignes.map((l) => ({ code: l.code, statut: l.statut, raison: l.raison ?? null })),
        mention: 'Données indicatives de la mission à la carte, à valider par un professionnel. Aucune conformité déclarée.',
      },
    },
  };
  fermerEntreesDerivees(graphe);
  return { graphe, manques, modulesRepris: repris };
}

const RE_ID_ANY = /^(sr|src|asm|ext|par|pln|bld|rs|rul|eco|scn|drv|lvl|unt|rom|cel|prg|dlv|dec|val|mst)_[A-Za-z0-9_-]{1,64}$/;
const COLLECTIONS = ['sources', 'assumptions', 'externalRefs', 'parcels', 'economicModels', 'scenarios', 'programmes', 'derived'] as const;

/**
 * Règle R17 du ProjectGraph (Studio, invariants.ts `closureDeps`) : les `inputs` d'un résultat dérivé contiennent la
 * FERMETURE des dépendances non dérivées de ses entrées (références d'identifiants, hors extensions et hors
 * ExternalRef.targetId ; on ne traverse pas les dérivés). Complète les entrées en place, à la révision courante.
 */
export function fermerEntreesDerivees(g: Obj): void {
  const index = new Map<string, Obj>();
  for (const c of COLLECTIONS) for (const e of (g[c] as Obj[] | undefined) ?? []) index.set(String(e['id']), e);
  for (const e of (obj(g['regulation'])['ruleSets'] as Obj[] | undefined) ?? []) index.set(String(e['id']), e);
  for (const e of (obj(g['regulation'])['rules'] as Obj[] | undefined) ?? []) index.set(String(e['id']), e);
  const refs = (e: Obj): string[] => {
    const out: string[] = [];
    const voir = (x: unknown, cle: string) => {
      if (cle === 'extensions' || cle === 'targetId') return;
      if (typeof x === 'string') { if (RE_ID_ANY.test(x)) out.push(x); return; }
      if (Array.isArray(x)) { x.forEach((y) => voir(y, '')); return; }
      if (x && typeof x === 'object') for (const [k, v] of Object.entries(x as Obj)) if (k !== 'id') voir(v, k);
    };
    voir(e, '');
    return out;
  };
  for (const d of (g['derived'] as Obj[] | undefined) ?? []) {
    const declares = (d['inputs'] as Obj[]).map((i) => String(i['id']));
    const vus = new Set<string>();
    for (const depart of declares.filter((i) => !i.startsWith('drv_'))) {
      const pile = [depart];
      while (pile.length) {
        const e = index.get(pile.pop()!);
        if (!e) continue;
        for (const r of refs(e)) {
          if (r.startsWith('drv_') || vus.has(r) || r === depart) continue;
          vus.add(r); pile.push(r);
        }
      }
    }
    const ajout = [...vus].filter((x) => !declares.includes(x) && index.has(x)).sort();
    d['inputs'] = [...(d['inputs'] as Obj[]), ...ajout.map((id) => ({ id, rev: Number(index.get(id)!['rev'] ?? 1) }))];
  }
}

/**
 * Champs d'une ligne `agent_conceptions` (même forme que persisterConception de mission.ts) tirés de la mission.
 * Les règles du PLU ne sont PAS transmises par M03 : `regles_plu` reste vide (la conception les relira) — jamais
 * reconstruites à partir du texte des limites.
 */
export function conceptionDepuisMission(s: SortiesMission): { ok: true; champs: Obj; notes: string[] } | { ok: false; raisons: string[] } {
  const m01 = livre(s, 'M01');
  const m06 = livre(s, 'M06');
  const m03 = livre(s, 'M03');
  const idu = tx(m01?.idu, 20);
  if (!m01 || !idu) return { ok: false, raisons: ['parcelle non identifiée (M01 non livré)'] };
  if (!m06) return { ok: false, raisons: ['programme absent (M06 non livré)'] };
  const n = rPlusN(nb(m03?.niveaux));
  return {
    ok: true,
    champs: {
      idu, commune: tx(m01.commune, 120), regles_plu: [],
      programme: {
        nb_logements: nb(m06.logements), typologies: {}, shab_cible_m2: nb(m06.shab_m2), sdp_cible_m2: nb(m06.sdp_m2),
        gabarit: n !== null ? `R+${n}` : null, stationnement: null,
      },
    },
    notes: [
      'Programme repris de M06 (plafond théorique, ratio SHAB/SDP et surface moyenne [H]).',
      n !== null ? `Gabarit R+${n} : ${nb(m03?.niveaux)} niveau(x) de l’enveloppe M03.` : 'Gabarit inconnu : M03 ne donne pas le nombre de niveaux.',
      'Règles du PLU non transmises par la mission : regles_plu vide, la conception les relira (aucune règle reconstruite).',
      'Contour de la parcelle non transmis : `parcelle` absent, relu à l’API Carto par la conception.',
    ],
  };
}

// ── (b) Entrée de la tâche moteur « dossier projet » ───────────────────────────

/**
 * Épaisseur du bâtiment retenue pour le gabarit rectangulaire équivalent : MÊME valeur que
 * `HYPOTHESES_VOLUME.epaisseurMaxM` de src/spaces/copilot/studio3d/volumeParcelle.ts (vérifié par le test).
 */
export const EPAISSEUR_GABARIT_M = 16;
export const SOURCE_EPAISSEUR = '[H] épaisseur maximale par défaut du volume de la parcelle (src/spaces/copilot/studio3d/volumeParcelle.ts, HYPOTHESES_VOLUME.epaisseurMaxM)';

export interface DemandeMoteurDossier {
  readonly operation: 'creer-batiment';
  readonly params: Readonly<Record<string, string | number | boolean>>;
  readonly livrables: { readonly chiffrage: { readonly niveau: 'dpgf'; readonly departement?: string }; readonly ifc: Record<string, never>; readonly plans: Record<string, never> };
}
export interface ValeurTracee { readonly cle: string; readonly valeur: number | string; readonly provenance: 'lu' | 'calcule' | '[H]' | 'saisi'; readonly source: string }

/**
 * (b) Programme de la mission → demande du service moteur (contrat services/moteur/src/contrat.ts du Studio :
 * `DemandeMoteur` = opération + paramètres validés par le catalogue + livrables enchaînés). Gabarit RECTANGULAIRE
 * ÉQUIVALENT : emprise maximale de M03, épaisseur [H] 16 m, longueur = emprise ÷ épaisseur arrondie au demi-mètre
 * INFÉRIEUR (jamais au-delà de l'emprise lue), R+n = niveaux M03 − 1. L'implantation réelle dans la parcelle (reculs,
 * bande, voie) reste celle du Studio : `implantationProgramme` la remplacera quand le contour sera transmis (PC-F).
 */
export function entreeMoteurDossierProjet(s: SortiesMission): { ok: true; demande: DemandeMoteurDossier; trace: ValeurTracee[]; notes: string[] } | { ok: false; raisons: string[] } {
  const m01 = livre(s, 'M01');
  const m03 = livre(s, 'M03');
  const m06 = livre(s, 'M06');
  const raisons: string[] = [];
  if (!m01 || !tx(m01.idu, 20)) raisons.push('parcelle non identifiée (M01 non livré)');
  if (!m03) raisons.push('enveloppe constructible absente (M03 non livré)');
  if (!m06) raisons.push('programme absent (M06 non livré)');
  if (raisons.length) return { ok: false, raisons };
  const emprise = nb(m03!.emprise_max_m2);
  const niveaux = nb(m03!.niveaux);
  const n = rPlusN(niveaux);
  if (emprise === null || emprise <= 0) raisons.push('emprise maximale non calculée par M03');
  if (n === null) raisons.push('nombre de niveaux non calculé par M03');
  if (raisons.length) return { ok: false, raisons };
  const longueur = Math.floor((emprise! / EPAISSEUR_GABARIT_M) * 2) / 2;
  if (longueur < 3) return { ok: false, raisons: [`emprise trop faible pour un bâtiment de ${EPAISSEUR_GABARIT_M} m d’épaisseur`] };
  if (longueur > 400 || n! > 60) return { ok: false, raisons: ['gabarit hors des bornes du Studio (400 m, R+60)'] };
  const insee = tx(m01!.code_insee, 5);
  const departement = insee && RE_INSEE.test(insee) ? (insee.startsWith('97') ? insee.slice(0, 3) : insee.slice(0, 2)) : null;
  const sdpGabarit = longueur * EPAISSEUR_GABARIT_M * (n! + 1);
  return {
    ok: true,
    demande: {
      operation: 'creer-batiment',
      params: { type: 'collectif', niveaux: n!, longueur, largeur: EPAISSEUR_GABARIT_M },
      livrables: { chiffrage: { niveau: 'dpgf', ...(departement ? { departement } : {}) }, ifc: {}, plans: {} },
    },
    trace: [
      { cle: 'type', valeur: 'collectif', provenance: 'calcule', source: 'programme M06 calculé avec le ratio SHAB/SDP du collectif' },
      { cle: 'niveaux', valeur: n!, provenance: 'calcule', source: `R+n = ${niveaux} niveau(x) de l’enveloppe M03 − 1` },
      { cle: 'largeur', valeur: EPAISSEUR_GABARIT_M, provenance: '[H]', source: SOURCE_EPAISSEUR },
      { cle: 'longueur', valeur: longueur, provenance: 'calcule', source: `emprise maximale M03 ${fr(emprise!)} m² ÷ ${EPAISSEUR_GABARIT_M} m, arrondie au demi-mètre inférieur` },
      ...(departement ? [{ cle: 'departement', valeur: departement, provenance: 'lu' as const, source: `code INSEE ${insee} (M01)` }] : []),
    ],
    notes: [
      `Gabarit rectangulaire équivalent : ${fr(longueur, 1)} × ${EPAISSEUR_GABARIT_M} m, R+${n} (${fr(longueur * EPAISSEUR_GABARIT_M, 1)} m² d’emprise sur ${fr(emprise!, 1)} m² admis ; surface brute du gabarit ${fr(sdpGabarit, 1)} m² contre ${fr(nb(m06!.sdp_m2) ?? 0, 1)} m² de SDP au programme M06). La SDP de la maquette sera MESURÉE par le moteur.`,
      'Implantation dans la parcelle (reculs, voie, bande) : calculée par le Studio ; le contour de la parcelle n’est pas transmis par la mission.',
      'Toiture non précisée par la mission : valeur par défaut du Studio.',
    ],
  };
}

// ── (c) DPGF du moteur → bilan de M13 ─────────────────────────────────────────

/** `DonneesChiffrage` du contrat services/moteur (Studio, contrat.ts). */
export interface ChiffrageMoteur {
  readonly niveau: string;
  /** Total HT HORS aléas (chiffrage.totalHT du Studio ; les aléas sont dits à part, jamais fondus dans les lots). */
  readonly totalHT: number;
  readonly totalTTC: number | null;
  readonly aleasHT: number | null;
  readonly parLot: readonly { readonly lot: string; readonly libelle: string; readonly montantHT: number }[];
  readonly nonChiffres: readonly string[];
  readonly precision: string | null;
}
export interface RetourMoteur {
  readonly chiffrage: ChiffrageMoteur;
  /** SDP mesurée sur la maquette (DonneesMaquette.sdpM2), si rendue. */
  readonly sdpMaquetteM2?: number | null;
  readonly logementsMaquette?: number | null;
  /** Référence du travail (ex. `moteur:<job>#chiffrage.totalHT`). */
  readonly reference: string;
}

/** Lecture SANS confiance d'un résultat de travail moteur (`donnees.chiffrage`, `donnees.maquette`). */
export function retourMoteurDepuisDonnees(donnees: unknown, reference: string): RetourMoteur | { erreur: string } {
  const d = obj(donnees);
  const c = obj(d.chiffrage);
  const total = nb(c.totalHT);
  if (total === null) return { erreur: 'chiffrage du moteur absent ou sans total HT' };
  const parLot = Array.isArray(c.parLot)
    ? (c.parLot as unknown[]).map(obj).filter((l) => tx(l.lot, 8) && nb(l.montantHT) !== null).map((l) => ({ lot: tx(l.lot, 8)!, libelle: tx(l.libelle, 200) ?? `Lot ${tx(l.lot, 8)}`, montantHT: nb(l.montantHT)! }))
    : [];
  const m = obj(d.maquette);
  return {
    chiffrage: {
      niveau: tx(c.niveau, 20) ?? 'inconnu', totalHT: total, totalTTC: nb(c.totalTTC), aleasHT: nb(c.aleasHT), parLot,
      nonChiffres: Array.isArray(c.nonChiffres) ? (c.nonChiffres as unknown[]).map((x) => tx(x, 200)).filter((x): x is string => !!x) : [],
      precision: tx(c.precision, 40),
    },
    sdpMaquetteM2: nb(m.sdpM2), logementsMaquette: nb(m.logements), reference: reference.slice(0, 200),
  };
}

export interface ControleTotaux { readonly ok: boolean; readonly detailParLot: boolean; readonly sommeLotsHT: number | null; readonly ecartEur: number | null; readonly message: string }

/** Contrôle des totaux de la DPGF : total positif ; Σ lots = total HT (tolérance 1 €) quand le détail est transmis. */
export function controlerTotauxDpgf(c: ChiffrageMoteur, toleranceEur = 1): ControleTotaux {
  if (!(c.totalHT > 0)) return { ok: false, detailParLot: c.parLot.length > 0, sommeLotsHT: null, ecartEur: null, message: 'Total HT de la DPGF nul ou négatif : la DPGF n’est pas reprise.' };
  if (!c.parLot.length) return { ok: true, detailParLot: false, sommeLotsHT: null, ecartEur: null, message: `Détail par lot non transmis par le moteur : total HT ${eur(c.totalHT)} repris en un seul poste.` };
  const somme = c.parLot.reduce((t, l) => t + l.montantHT, 0);
  const ecart = Math.round((somme - c.totalHT) * 100) / 100;
  if (Math.abs(ecart) > toleranceEur) return { ok: false, detailParLot: true, sommeLotsHT: somme, ecartEur: ecart, message: `Totaux incohérents : Σ lots ${eur(somme)} ≠ total HT ${eur(c.totalHT)} (écart ${fr(ecart)} €) : la DPGF n’est pas reprise.` };
  return { ok: true, detailParLot: true, sommeLotsHT: somme, ecartEur: ecart, message: `Σ des ${c.parLot.length} lots = total HT ${eur(c.totalHT)} (écart ${fr(ecart)} €).` };
}

export interface EcartPoste { readonly cle: string; readonly libelle: string; readonly avantEur: number; readonly apresEur: number; readonly ecartEur: number }
export interface SyntheseBilan {
  readonly chargeFonciereEur: number; readonly caHtEur: number; readonly coutTotalEur: number; readonly resultatEur: number;
  readonly margePct: number; readonly travauxSectionEur: number; readonly baseTravauxEur: number;
}

export type ResultatPontBilan =
  | {
    readonly applique: true;
    readonly source: string;
    readonly controle: ControleTotaux;
    /** Bilan de M13 tel que la mission le calcule (coût des travaux au ratio). */
    readonly avant: SyntheseBilan;
    /** Même charge foncière qu'avant, travaux de la DPGF : isole l'effet de la DPGF sur les coûts. */
    readonly aFoncierConstant: SyntheseBilan;
    /** Bilan à rebours recalculé : nouvelle charge foncière admissible à marge cible égale. */
    readonly apres: SyntheseBilan;
    readonly ecartsPostes: readonly EcartPoste[];
    readonly ecarts: { readonly baseTravauxEur: number; readonly coutTotalAFoncierConstantEur: number; readonly resultatAFoncierConstantEur: number; readonly chargeFonciereEur: number };
    readonly bilanApres: BilanArrondi;
    readonly hypothesesApres: readonly HypotheseProgramme[];
    readonly explication: readonly string[];
    readonly notes: readonly string[];
  }
  | { readonly applique: false; readonly raisons: readonly string[]; readonly controle?: ControleTotaux };

function synthese(r: EntreesResolues, x: number): { s: SyntheseBilan; b: BilanArrondi } {
  const brut = calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: x } });
  const b = arrondirBilan(brut);
  const base = brut.couts.filter((l) => l.cle === 'travaux.base' || l.cle.startsWith('travaux.lot.')).reduce((t, l) => t + l.montantHT.valeur, 0);
  return {
    b,
    s: {
      chargeFonciereEur: x, caHtEur: b.ca_ht_eur, coutTotalEur: b.cout_total_eur, resultatEur: b.resultat_eur, margePct: b.marge_sur_ca_pct,
      travauxSectionEur: b.totaux_sections_eur['travaux'] ?? 0, baseTravauxEur: Math.round(base * 100) / 100,
    },
  };
}

/** Source affichée de la DPGF du moteur (jamais mélangée avec une autre source de coût). */
export function sourceDpgfMoteur(r: RetourMoteur): string {
  const c = r.chiffrage;
  return `DPGF du service moteur (chiffrage ${c.niveau}${c.precision ? `, précision ${c.precision}` : ''}, réf. ${r.reference})${c.nonChiffres.length ? ` ; ${c.nonChiffres.length} ouvrage(s) non chiffré(s) : total partiel` : ''} — estimation à valider par un économiste`;
}

/**
 * (c) Réinjecte la DPGF du moteur dans le bilan de M13. Le coût des travaux au ratio (défaut du moteur [H]) est
 * REMPLACÉ par la DPGF — jamais additionné, jamais moyenné — et c'est dit. Aléas : taux de la DPGF si elle le donne,
 * sinon le défaut du moteur de bilan (dit). Le CA (SDP, SHAB, prix) reste celui de la mission : si la maquette chiffrée
 * n'a pas la même SDP ou le même nombre de logements, c'est signalé.
 */
export function bilanAvecDpgfMoteur(s: SortiesMission, r: RetourMoteur): ResultatPontBilan {
  const controle = controlerTotauxDpgf(r.chiffrage);
  if (!controle.ok) return { applique: false, raisons: [controle.message], controle };
  const avantE = entreesBilanMission(s);
  if (!avantE.ok) return { applique: false, raisons: avantE.raisons, controle };
  const c = r.chiffrage;
  const source = sourceDpgfMoteur(r);
  const lots: LotTravaux[] = controle.detailParLot
    ? c.parLot.filter((l) => l.montantHT > 0).map((l) => ({ code: l.lot, libelle: l.libelle, montantHT: l.montantHT, origine: `DPGF du moteur, lot ${l.lot}` }))
    : [{ libelle: 'Travaux — DPGF du moteur (total HT, détail par lot non transmis)', montantHT: c.totalHT, origine: r.reference }];
  const aleasPct = c.aleasHT !== null && c.aleasHT >= 0 ? Math.round((c.aleasHT / c.totalHT) * 100000) / 1000 : null;
  const provPrix = avantE.resolues.hypotheses.find((h) => h.cle === 'prixVenteEurM2')?.provenance ?? 'etude';
  const apresE = entreesBilanMission(s, {
    travauxParLot: { lots, source },
    ...(aleasPct !== null ? { taux: { aleasPct } } : {}),
    provenances: { prixVenteEurM2: provPrix, travauxParLot: 'outil', ...(aleasPct !== null ? { 'taux.aleasPct': 'outil' as const } : {}) },
    sources: { prixVenteEurM2: avantE.prix.source, travauxParLot: source, ...(aleasPct !== null ? { 'taux.aleasPct': `taux d’aléas de la ${source}` } : {}) },
  });
  if (!apresE.ok) return { applique: false, raisons: apresE.raisons, controle };
  // Une seule source de coût : aucune hypothèse de coût au ratio ne doit subsister après injection.
  if (apresE.resolues.hypotheses.some((h) => h.cle === 'coutTravauxEurM2Sdp' || h.cle === 'travauxEur')) {
    return { applique: false, raisons: ['contrôle des sources : un coût des travaux au ratio subsiste à côté de la DPGF'], controle };
  }

  const invAvant = chargeFonciereMaximale(avantE.resolues.entrees);
  const invApres = chargeFonciereMaximale(apresE.resolues.entrees);
  if (invAvant.chargeFonciereMax === null || invApres.chargeFonciereMax === null) {
    return { applique: false, raisons: [`charge foncière non calculable : ${invAvant.motif ?? invApres.motif ?? 'bilan incomplet'}`], controle };
  }
  const x0 = invAvant.chargeFonciereMax, x1 = invApres.chargeFonciereMax;
  const av = synthese(avantE.resolues, x0);
  const fc = synthese(apresE.resolues, x0);
  const ap = synthese(apresE.resolues, x1);

  // Contrôle : la base travaux du bilan recalculé EST la DPGF (au centime près).
  if (Math.abs(fc.s.baseTravauxEur - c.totalHT) > 0.01) {
    return { applique: false, raisons: [`contrôle des totaux : base travaux du bilan ${eur(fc.s.baseTravauxEur)} ≠ DPGF ${eur(c.totalHT)}`], controle };
  }
  // Écarts poste par poste à charge foncière constante (Σ = écart du coût total, contrôlé à l'euro).
  const cles = [...new Set([...av.b.postes.map((p) => p.cle), ...fc.b.postes.map((p) => p.cle)])];
  const ecartsPostes: EcartPoste[] = cles.map((k) => {
    const a = av.b.postes.find((p) => p.cle === k), b = fc.b.postes.find((p) => p.cle === k);
    const avantEur = a?.montant_eur ?? 0, apresEur = b?.montant_eur ?? 0;
    return { cle: k, libelle: (b ?? a)!.label, avantEur, apresEur, ecartEur: apresEur - avantEur };
  }).filter((e) => e.ecartEur !== 0);
  const sommeEcarts = ecartsPostes.reduce((t, e) => t + e.ecartEur, 0);
  const dCout = fc.s.coutTotalEur - av.s.coutTotalEur;
  if (sommeEcarts !== dCout) return { applique: false, raisons: [`contrôle des totaux : Σ écarts des postes ${eur(sommeEcarts)} ≠ écart du coût total ${eur(dCout)}`], controle };

  const hCout = avantE.resolues.hypotheses.find((h) => h.cle === 'coutTravauxEurM2Sdp');
  const notes: string[] = [
    `Coût des travaux : ${hCout ? `${fr(Number(hCout.valeur))} ${hCout.unite} (${hCout.source})` : 'ratio du moteur'} REMPLACÉ par la ${source} — ${eur(c.totalHT)} HT hors aléas. Une seule source fait foi.`,
    controle.message,
    aleasPct !== null ? `Aléas travaux : ${fr(aleasPct, 3)} %, taux de la DPGF.` : 'Aléas travaux : le moteur n’a pas transmis ses aléas ; le défaut du moteur de bilan est conservé ([H]).',
  ];
  if (!controle.detailParLot) notes.push('VRD et aménagements extérieurs : sans le détail des lots, on ne sait pas si la DPGF chiffre déjà les lots 01 et 18 ; les pourcentages par défaut du bilan restent comptés en plus (double compte possible, à vérifier sur la DPGF).');
  if (c.nonChiffres.length) notes.push(`${c.nonChiffres.length} ouvrage(s) non chiffré(s) par le moteur : coût des travaux PARTIEL (sous-estimé).`);
  const sdpMission = nb(livre(s, 'M06')?.sdp_m2);
  if (r.sdpMaquetteM2 != null && sdpMission !== null) {
    notes.push(Math.abs(r.sdpMaquetteM2 - sdpMission) > 0.01 * sdpMission
      ? `La maquette chiffrée mesure ${fr(r.sdpMaquetteM2, 1)} m² de SDP contre ${fr(sdpMission, 1)} m² au programme de la mission : la DPGF ne chiffre pas le même volume que le CA du bilan.`
      : `SDP de la maquette chiffrée (${fr(r.sdpMaquetteM2, 1)} m²) cohérente avec le programme de la mission (${fr(sdpMission, 1)} m²).`);
  }
  const logM06 = nb(livre(s, 'M06')?.logements);
  if (r.logementsMaquette != null && logM06 !== null && r.logementsMaquette !== logM06) notes.push(`Logements : ${logM06} au programme de la mission (base du CA du bilan), ${r.logementsMaquette} dans la maquette du moteur (lot PC-J : à harmoniser).`);

  const dBase = Math.round((fc.s.baseTravauxEur - av.s.baseTravauxEur) * 100) / 100;
  const dRes = fc.s.resultatEur - av.s.resultatEur;
  const dX = Math.round((x1 - x0) * 100) / 100;
  const explication = [
    `Base travaux : ${eur(av.s.baseTravauxEur)} (ratio) → ${eur(fc.s.baseTravauxEur)} (DPGF), soit ${eur(dBase)}.`,
    `À charge foncière constante (${eur(x0)}), le coût total passe de ${eur(av.s.coutTotalEur)} à ${eur(fc.s.coutTotalEur)} (${eur(dCout)}) : ${ecartsPostes.map((e) => `${e.libelle} ${eur(e.ecartEur)}`).join(' ; ')}.`,
    `Résultat à charge foncière constante : ${eur(av.s.resultatEur)} → ${eur(fc.s.resultatEur)} (${dRes >= 0 ? '+' : ''}${eur(dRes)}) ; CA HT inchangé (${eur(av.s.caHtEur)}).`,
    `Bilan à rebours recalculé (marge cible ${fr(invApres.margeCiblePctCa)} % du CA HT${invApres.margeCibleSource === 'defaut' ? ' [H]' : ''}) : charge foncière admissible ${eur(x0)} → ${eur(x1)} (${dX >= 0 ? '+' : ''}${eur(dX)}).`,
  ];
  return {
    applique: true, source, controle, avant: av.s, aFoncierConstant: fc.s, apres: ap.s, ecartsPostes,
    ecarts: { baseTravauxEur: dBase, coutTotalAFoncierConstantEur: dCout, resultatAFoncierConstantEur: dRes, chargeFonciereEur: dX },
    bilanApres: ap.b, hypothesesApres: apresE.resolues.hypotheses, explication, notes,
  };
}

// ── PARCOURS-INTEGRATION-1 : tâche moteur « dossier-projet » (contrat de PARCOURS-MOTEUR-1, Studio 081dee1) ─────
// Le site N'ENVOIE PLUS de gabarit calculé (`entreeMoteurDossierProjet` ci-dessus, `creer-batiment` 37 × 16 m, conservée
// pour ses tests) : il envoie le PROGRAMME de la mission ; le moteur calcule seul le gabarit (une seule règle, côté
// Studio : `programmeVersGabarit.ts`). Contrat d'entrée `mimmoza.programme-mission` v1, lu comme `entreeDepuisMission`
// du Studio ; enveloppe `mimmoza.moteur.dossier-projet` v1. Rien n'est inventé : un champ absent n'est pas transmis.

export const OPERATION_DOSSIER_PROJET_MOTEUR = 'dossier-projet';
export const CONTRAT_DOSSIER_PROJET = 'mimmoza.moteur.dossier-projet';
export const CONTRAT_PROGRAMME_MISSION = 'mimmoza.programme-mission';

export interface DemandeDossierProjet {
  readonly operation: 'dossier-projet';
  readonly params: { readonly contrat: typeof CONTRAT_DOSSIER_PROJET; readonly version: 1; readonly entree: Obj };
  readonly livrables: { readonly chiffrage: { readonly niveau: 'dpgf'; readonly departement?: string }; readonly ifc: Record<string, never>; readonly plans: Record<string, never> };
}

/** Programme M06 + enveloppe M03 + parcelle M01 → demande `dossier-projet` (aucun gabarit calculé côté site). Pure. */
export function demandeDossierProjetDepuisMission(s: SortiesMission, o: { readonly epaisseurM?: number | null; readonly nom?: string | null; readonly chiffres?: boolean } = {}): { ok: true; demande: DemandeDossierProjet; notes: string[] } | { ok: false; raisons: string[] } {
  const m01 = livre(s, 'M01');
  const m03 = livre(s, 'M03');
  const m06 = livre(s, 'M06');
  const raisons: string[] = [];
  if (!m01 || !tx(m01.idu, 20)) raisons.push('parcelle non identifiée (M01 non livré)');
  if (!m06) raisons.push('programme absent (M06 non livré)');
  const sdp = nb(m06?.sdp_m2);
  if (m06 && !(sdp !== null && sdp > 0)) raisons.push('surface de plancher du programme absente (M06)');
  if (raisons.length) return { ok: false, raisons };
  const notes: string[] = [];
  const ent = (v: unknown, min: number, max: number) => { const n = nb(v); return n !== null && Number.isInteger(n) && n >= min && n <= max ? n : null; };
  const pos = (v: unknown) => { const n = nb(v); return n !== null && n > 0 ? n : null; };
  const programme: Obj = { sdp_m2: sdp! };
  if (pos(m06!.shab_m2) !== null) programme.shab_m2 = pos(m06!.shab_m2);
  if (ent(m06!.logements, 0, 20_000) !== null) programme.logements = ent(m06!.logements, 0, 20_000);
  let urbanisme: Obj | null = null;
  if (m03) {
    urbanisme = {};
    if (tx(m03.zone, 120)) urbanisme.zone = tx(m03.zone, 120);
    if (tx(m03.statut_global, 120)) urbanisme.statut = tx(m03.statut_global, 120);
    for (const k of ['emprise_max_m2', 'hauteur_max_m', 'sdp_brute_m2', 'surface_terrain_m2'] as const) if (pos(m03[k]) !== null) urbanisme[k] = pos(m03[k]);
    if (ent(m03.niveaux, 1, 61) !== null) urbanisme.niveaux = ent(m03.niveaux, 1, 61);
  }
  // PARCOURS-MISSION-1 (PC-C) : niveaux SAISIS par l'utilisateur (le PLU lu n'en donne pas) — la SDP de M06 en découle.
  const saisis = m06!.hauteur_saisie === true ? ent(m06!.niveaux_saisis, 1, 61) : null;
  if (saisis !== null) {
    urbanisme = { ...(urbanisme ?? {}), niveaux: saisis };
    notes.push(`Niveaux transmis au moteur : ${saisis}, SAISIS par l’utilisateur (le règlement lu ne donne pas de hauteur).`);
  }
  // MISSION-M06-1 (interrupteur COPILOT_MISSION_M06_QUESTION ; éteint : jamais présent) : aucune règle chiffrée lue,
  // hauteur et emprise DÉCLARÉES par l'utilisateur, non vérifiées.
  const nvDecl = m06!.regles_declarees === true ? ent(m06!.niveaux_declares, 1, 61) : null;
  if (nvDecl !== null) {
    const empDecl = pos(m06!.emprise_declaree_m2);
    urbanisme = { ...(urbanisme ?? {}), niveaux: nvDecl, ...(empDecl !== null ? { emprise_max_m2: empDecl } : {}) };
    notes.push(`Niveaux (${nvDecl}) et emprise${empDecl !== null ? ` (${empDecl} m²)` : ''} transmis au moteur : DÉCLARÉS par l’utilisateur, non vérifiés (aucune règle chiffrée lue).`);
  }
  // M06-NIVEAUX-1 (jamais présent sans COPILOT_MISSION_M06_QUESTION et COPILOT_URBA_CHIFFRES) : emprise DÉCLARÉE par
  // l'utilisateur (non lue par Mimmoza) ; les niveaux LUS suivent le chemin des valeurs lues ci-dessous, les niveaux
  // déclarés (différents de la valeur lue) sont transmis ici avec leur mention.
  const empSeule = m06!.emprise_declaree === true ? pos(m06!.emprise_declaree_m2) : null;
  if (empSeule !== null) {
    const nvAutres = m06!.niveaux_origine === 'declares' ? ent(m06!.niveaux_declares, 1, 61) : null;
    urbanisme = { ...(urbanisme ?? {}), emprise_max_m2: empSeule, ...(nvAutres !== null ? { niveaux: nvAutres } : {}) };
    notes.push(`Emprise (${empSeule} m²) transmise au moteur : DÉCLARÉE par l’utilisateur, non vérifiée (emprise non lue par Mimmoza).` +
      (nvAutres !== null ? ` Niveaux (${nvAutres}) : DÉCLARÉS par l’utilisateur, non vérifiés, différents de la valeur lue.` : '') +
      (m06!.perimetre_attente === true ? ' Périmètre d’attente signalé sur la parcelle : constructibilité gelée, à vérifier en mairie.' : ''));
  }
  // PARCOURS-INTEGRATION-2 : valeurs LUES de M03 (hauteur, niveaux, emprise, reculs) dans les champs du contrat
  // `mimmoza.programme-mission` v1 (le validateur du Studio refuse toute autre clé) ; seulement ce qui manque.
  if (o.chiffres) {
    const u = urbanismeChiffresPourMoteur(s);
    if (u) {
      urbanisme = { ...(urbanisme ?? {}) };
      for (const [k, v] of Object.entries(u.champs)) if (urbanisme[k] === undefined) urbanisme[k] = v;
      notes.push(...u.notes);
    }
  }
  const insee = tx(m01!.code_insee, 5);
  const parcelle: Obj = { idu: tx(m01!.idu, 20)! };
  if (tx(m01!.commune, 120)) parcelle.commune = tx(m01!.commune, 120);
  if (insee && RE_INSEE.test(insee)) parcelle.insee = insee;
  if (pos(m01!.contenance_m2) !== null) parcelle.surface_m2 = pos(m01!.contenance_m2);
  const entree: Obj = {
    contrat: CONTRAT_PROGRAMME_MISSION, version: 1, programme,
    ...(urbanisme && Object.keys(urbanisme).length ? { urbanisme } : {}), parcelle,
    ...(tx(o.nom, 80) ? { nom: tx(o.nom, 80) } : {}),
    ...(o.epaisseurM != null ? { options: { epaisseur_m: o.epaisseurM } } : {}),
  };
  const departement = insee && RE_INSEE.test(insee) ? (insee.startsWith('97') ? insee.slice(0, 3) : insee.slice(0, 2)) : null;
  if (!m03) notes.push('Enveloppe d’urbanisme (M03) absente : le moteur appliquera ses hypothèses [H] de niveaux et d’emprise, dites dans son résultat.');
  if (m06!.terrain_bati === true) notes.push('Terrain déjà bâti : le programme est un plafond théorique sur terrain nu.');
  notes.push('Gabarit, implantation et hypothèses [H] calculés par le service moteur (une seule règle, côté Studio) ; SDP et logements MESURÉS sur la maquette.');
  return {
    ok: true, notes,
    demande: {
      operation: OPERATION_DOSSIER_PROJET_MOTEUR,
      params: { contrat: CONTRAT_DOSSIER_PROJET, version: 1, entree },
      livrables: { chiffrage: { niveau: 'dpgf', ...(departement ? { departement } : {}) }, ifc: {}, plans: {} },
    },
  };
}

/** Résumé du dossier rendu par le moteur (`donnees.dossierProjet`), lu sans confiance. */
export interface ResumeDossierMoteur {
  readonly resume: string | null;
  readonly hypotheses: readonly string[];
  readonly controlesEnEchec: readonly string[];
  readonly logementsExplication: readonly string[];
  readonly aleasTaux: number | null;
}

/**
 * Retour d'un travail `dossier-projet` (`moteur_jobs.resultat`) : chiffrage (`donnees.chiffrage`, sinon
 * `donnees.dossierProjet.cout`), SDP / logements de la maquette (`donnees.maquette`, sinon `dossierProjet.maquette`).
 */
export function retourMoteurDossierProjet(resultat: unknown, reference: string): { retour: RetourMoteur; dossier: ResumeDossierMoteur } | { erreur: string } {
  const d = obj(obj(resultat).donnees);
  const dp = obj(d.dossierProjet);
  const cout = obj(dp.cout);
  const donnees = Object.keys(obj(d.chiffrage)).length ? d : { ...d, chiffrage: cout };
  const r = retourMoteurDepuisDonnees(donnees, reference);
  if ('erreur' in r) return r;
  const mq = obj(dp.maquette);
  const retour: RetourMoteur = {
    ...r,
    sdpMaquetteM2: r.sdpMaquetteM2 ?? nb(mq.sdpM2),
    logementsMaquette: r.logementsMaquette ?? nb(mq.logementsEstimes),
  };
  const liste = (v: unknown, f: (x: Obj) => string | null) => (Array.isArray(v) ? (v as unknown[]).map(obj).map(f).filter((x): x is string => !!x).slice(0, 20) : []);
  return {
    retour,
    dossier: {
      resume: tx(dp.resume, 1200),
      hypotheses: liste(dp.hypotheses, (h) => tx(h.enonce, 300)),
      controlesEnEchec: liste(dp.controles, (c) => (c.ok === false ? tx(c.detail, 300) ?? tx(c.cle, 80) : null)),
      logementsExplication: Array.isArray(obj(dp.logements).explication) ? (obj(dp.logements).explication as unknown[]).map((x) => tx(x, 300)).filter((x): x is string => !!x).slice(0, 6) : [],
      aleasTaux: nb(obj(d.chiffrage).aleasTaux) ?? nb(cout.aleasTaux),
    },
  };
}

/** Phrase VRD / aménagements extérieurs du second bilan (lots 01 et 18 de la DPGF) : plus de double compte, dit. */
export function noteVrdExterieursDpgf(r: RetourMoteur): string | null {
  const c = controlerTotauxDpgf(r.chiffrage);
  if (!c.ok || !c.detailParLot) return null;
  const lots = new Set(r.chiffrage.parLot.filter((l) => l.montantHT > 0).map((l) => l.lot));
  const vrd = lots.has('01'), ext = lots.has('18');
  if (vrd && ext) return 'VRD (lot 01) et aménagements extérieurs (lot 18) sont chiffrés par la DPGF : les pourcentages par défaut du bilan (6 % et 3 %) ne sont plus comptés — plus de double compte.';
  if (vrd) return 'VRD chiffrés par la DPGF (lot 01) : le pourcentage par défaut du bilan n’est plus compté ; aménagements extérieurs (lot 18) absents de la DPGF : le pourcentage par défaut du bilan reste compté.';
  if (ext) return 'Aménagements extérieurs chiffrés par la DPGF (lot 18) : le pourcentage par défaut du bilan n’est plus compté ; VRD (lot 01) absents de la DPGF : le pourcentage par défaut du bilan reste compté.';
  return 'Ni VRD (lot 01) ni aménagements extérieurs (lot 18) dans la DPGF : les pourcentages par défaut du bilan restent comptés (aucun double compte).';
}

// ── PARCOURS-INTEGRATION-2 : valeurs chiffrées LUES → entrée du moteur, puis contrôle du gabarit retourné ─────────

/**
 * Champs de l'enveloppe d'urbanisme du contrat `mimmoza.programme-mission` v1 tirés des valeurs LUES de M03 (`chiffres`),
 * pour ce que l'enveloppe ne donne pas : hauteur maximale, niveaux (ceux que M06 a tirés des valeurs lues), emprise
 * (pourcentage lu × terrain, arrondi au m² inférieur), reculs sur voie et sur limites (valeur lue ; prospect : son
 * minimum, la distance exigée dépend de la hauteur et est contrôlée au retour). null sans `chiffres` dans M03.
 */
export function urbanismeChiffresPourMoteur(s: SortiesMission): { champs: Obj; reculs: ReculsTransmis; notes: string[] } | null {
  const m03 = livre(s, 'M03');
  const ch = m03 ? chiffresDeDonnees(m03.chiffres) : null;
  if (!m03 || !ch) return null;
  const m06 = livre(s, 'M06');
  const champs: Obj = {}, notes: string[] = [];
  const pos = (v: unknown) => { const n = nb(v); return n !== null && n > 0 ? n : null; };
  const h = ch.hauteur_max_m;
  if (h && pos(m03.hauteur_max_m) === null) {
    champs.hauteur_max_m = h.valeur;
    notes.push(`Hauteur maximale transmise au moteur : ${fr(h.valeur)} m${h.mesure_citee ? ` (${h.mesure_citee})` : ''}, LUE (${referenceDe(h.source)}).`);
  } else if (h && pos(m03.hauteur_max_m) !== null && pos(m03.hauteur_max_m) !== h.valeur) {
    notes.push(`Hauteur transmise : ${fr(pos(m03.hauteur_max_m)!)} m de l’enveloppe M03 (plafond calculé) ; valeur lue au règlement : ${fr(h.valeur)} m (${referenceDe(h.source)}).`);
  }
  const nvLus = m06?.hauteur_lue === true ? nb(m06.niveaux_lus) : null;
  if (nvLus !== null && Number.isInteger(nvLus) && nvLus >= 1 && nvLus <= 61 && nb(m03.niveaux) === null) {
    champs.niveaux = nvLus;
    notes.push(`Niveaux transmis au moteur : ${nvLus}, tirés des valeurs LUES au règlement (programme M06).`);
  }
  if (pos(m03.emprise_max_m2) === null) {
    const e = empriseDepuisChiffres(ch, pos(m03.surface_terrain_m2));
    if (e) { champs.emprise_max_m2 = e.emprise_m2; notes.push(`Emprise maximale transmise : ${fr(e.emprise_m2)} m² (${e.source}).`); }
  }
  const reculs: { voie_m?: number; limites_m?: number } = {};
  const rv = ch.recul_voie_m;
  if (rv && rv.valeur >= 0 && rv.valeur <= 100 && !/axe/i.test(rv.mesure ?? '')) reculs.voie_m = rv.valeur;
  const rl = ch.recul_limites_m;
  if (rl && rl.valeur !== null && rl.valeur >= 0 && rl.valeur <= 100) reculs.limites_m = rl.valeur;
  if (Object.keys(reculs).length) {
    champs.reculs = { ...reculs };
    notes.push(`Reculs transmis au moteur, LUS : ${[
      reculs.voie_m !== undefined ? `voie ${fr(reculs.voie_m)} m (${referenceDe(rv!.source)})` : null,
      reculs.limites_m !== undefined ? `limites séparatives ${fr(reculs.limites_m)} m${rl!.type === 'prospect' ? ` (minimum du prospect « ${rl!.formule} » : la distance exigée dépend de la hauteur, contrôlée au retour du moteur)` : rl!.type === 'implantation_sur_limite' ? ' (implantation sur limite)' : ''} (${referenceDe(rl!.source)})` : null,
    ].filter(Boolean).join(' ; ')}.`);
  }
  return { champs, reculs, notes };
}

/**
 * Contrôle du gabarit RETOURNÉ par le moteur (`donnees.dossierProjet`) contre les valeurs LUES de M03 : alertes
 * « dépassement à vérifier par un professionnel », jamais de correction. null sans `chiffres` ou sans gabarit lisible.
 */
export function controleGabaritMoteur(s: SortiesMission, resultat: unknown): { controle: ControleGabarit; objet: string } | null {
  const m03 = livre(s, 'M03');
  const ch = m03 ? chiffresDeDonnees(m03.chiffres) : null;
  if (!m03 || !ch) return null;
  const u = urbanismeChiffresPourMoteur(s);
  const terrain = nb(m03.surface_terrain_m2) ?? nb(livre(s, 'M01')?.contenance_m2);
  const g = gabaritDepuisMoteur(resultat, { surfaceTerrainM2: terrain, reculs: u?.reculs ?? null });
  if (!g) return null;
  return { controle: controlerAvecChiffres(ch, g.gabarit), objet: g.description };
}
