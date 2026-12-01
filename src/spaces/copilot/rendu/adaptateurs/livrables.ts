// src/spaces/copilot/rendu/adaptateurs/livrables.ts
// =============================================================================
// UI-2 — Données EXISTANTES des livrables → blocs du contrat :
//   · `studio_jobs` (rendus du Studio : image, film, visite360 ; lignes lues par lib/studio/travaux.ts) ;
//   · `v_jobs` (vue unifiée M6 : studio_jobs + agent_missions, statut normalisé) ;
//   · seau privé `bim-livrables` (IFC, DPGF, plans ; lib/bim/livrablesBim.ts) ;
//   · `projet_versions` (M3 : variantes / versions du Project Core).
// Seuls des fichiers réels sont référencés ; un travail sans résultat n'a pas de média (statut réel affiché).
// Les rendus du Studio sont des rendus FIDÈLES à la géométrie du projet (moteur de rendu du Studio).
// =============================================================================
import type {
  BlocApercuBim, BlocApercuPlan, BlocGalerieImages, BlocGalerieVariantes, BlocGrilleLivrables, BlocListeDocuments,
  BlocProgressionTaches, BlocVideo, BlocVisiteVirtuelle, Chiffre, DocumentProjet, EtapeTache, ImageProjet, Livrable,
  NomAction, StatutEtape, StatutLivrable, Variante,
} from '../../../../../supabase/functions/_shared/conversation/blocs.ts';

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const RE_CHEMIN = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[^\\\0<>"'`]+$/;
const cheminSur = (v: unknown): string | null => { const s = txt(v, 500); return s && RE_CHEMIN.test(s) ? s : null; };

/** Identifiant conforme au contrat (lettres, chiffres, `_ . : - / #`), dérivé d'une valeur réelle. */
export function idSur(...parts: readonly (string | number)[]): string {
  const s = parts.map(String).join(':').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_.:\-/#]/g, '_');
  return (/^[A-Za-z0-9]/.test(s) ? s : `x${s}`).slice(0, 200);
}

// ── studio_jobs ──────────────────────────────────────────────────────────────

/** Ligne `studio_jobs` (forme de `TravailStudio`, réduite à ce qui est lu). */
export interface TravailLu {
  readonly id: string;
  readonly type: 'film' | 'visite360' | 'image' | string;
  readonly statut: 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'annule' | string;
  readonly progression?: number | null;
  readonly etape?: string | null;
  readonly resultat?: unknown;
  readonly erreur?: string | null;
  readonly cree_le?: string | null;
  readonly termine_le?: string | null;
  /** M6 : version source (projet_versions.id), si renseignée. */
  readonly version_id?: string | null;
}

export function statutDuTravail(t: Pick<TravailLu, 'statut' | 'resultat'>): StatutLivrable {
  if (t.statut === 'termine') return estObj(t.resultat) ? 'pret' : 'indisponible';
  if (t.statut === 'en_attente' || t.statut === 'en_cours') return 'en_cours';
  return 'indisponible';
}
const versionDe = (t: TravailLu): string | null => (typeof t.version_id === 'string' && t.version_id ? idSur(t.version_id) : null);

/** Images livrées par les travaux `image` terminés → images du projet (rendu fidèle). */
export function imagesDuTravail(t: TravailLu): ImageProjet[] {
  if (t.type !== 'image' || statutDuTravail(t) !== 'pret' || !estObj(t.resultat)) return [];
  const images = Array.isArray(t.resultat.images) ? t.resultat.images : [];
  const out: ImageProjet[] = [];
  for (const i of images) {
    if (!estObj(i)) continue;
    const chemin = cheminSur(i.jpeg_path);
    if (!chemin) continue;
    out.push({
      id: idSur(t.id, String(i.vue ?? out.length)),
      media: { seau: 'studio-rendus', chemin, ...(fini(i.largeur) && i.largeur > 0 ? { largeur: Math.round(i.largeur) } : {}), ...(fini(i.hauteur) && i.hauteur > 0 ? { hauteur: Math.round(i.hauteur) } : {}) },
      nature: 'rendu_fidele',
      legende: txt(i.libelle, 120) ?? 'Perspective',
      origine: { type: 'studio_job', id: idSur(t.id) },
      versionSource: versionDe(t),
    });
  }
  return out;
}

export function galerieDepuisTravaux(travaux: readonly TravailLu[], titre?: string): BlocGalerieImages | null {
  const images = travaux.flatMap(imagesDuTravail).slice(0, 24);
  if (!images.length) return null;
  return { type: 'galerie_images', ...(titre ? { titre } : {}), images, resume: `${images.length} perspective(s) produite(s) par le Studio.` };
}

export function videoDepuisTravail(t: TravailLu, titre = 'Film du projet'): BlocVideo | null {
  if (t.type !== 'film') return null;
  const statut = statutDuTravail(t);
  const r = estObj(t.resultat) ? t.resultat : null;
  const chemin = statut === 'pret' && r ? cheminSur(r.video_path) : null;
  const affiche = r ? cheminSur(r.poster_path) : null;
  return {
    type: 'video', livrableId: idSur('film', t.id), titre,
    statut: statut === 'pret' && !chemin ? 'indisponible' : statut,
    media: chemin ? { seau: 'studio-rendus', chemin } : null,
    ...(affiche ? { affiche: { seau: 'studio-rendus' as const, chemin: affiche } } : {}),
    ...(r && fini(r.duree_s) ? { dureeS: r.duree_s } : {}),
    ...(statut === 'en_cours' ? { progression: fini(t.progression) ? Math.max(0, Math.min(100, t.progression)) : null } : {}),
    origine: { type: 'studio_job', id: idSur(t.id) },
  };
}

export function visiteDepuisTravail(t: TravailLu, titre = 'Visite virtuelle'): BlocVisiteVirtuelle | null {
  if (t.type !== 'visite360') return null;
  const statut = statutDuTravail(t);
  const r = estObj(t.resultat) ? t.resultat : null;
  const visiteId = statut === 'pret' && r && typeof r.visite_id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(r.visite_id) ? r.visite_id : null;
  return {
    type: 'visite_virtuelle', livrableId: idSur('visite', t.id), titre,
    statut: statut === 'pret' && !visiteId ? 'indisponible' : statut,
    visiteId,
    ...(statut === 'en_cours' ? { progression: fini(t.progression) ? Math.max(0, Math.min(100, t.progression)) : null } : {}),
    origine: { type: 'studio_job', id: idSur(t.id) },
  };
}

// ── v_jobs ───────────────────────────────────────────────────────────────────

/** Ligne de la vue `v_jobs` (M6). */
export interface LigneVJobs {
  readonly id: string;
  readonly job_type: 'studio' | 'mission' | string;
  readonly sous_type: string;
  readonly statut: string;
  readonly progression?: number | null;
  readonly etape?: string | null;
  readonly erreur?: string | null;
  readonly cree_le?: string | null;
}
const LIBELLES_SOUS_TYPE: Readonly<Record<string, string>> = {
  image: 'Production des perspectives', film: 'Production du film', visite360: 'Production de la visite virtuelle',
};
const STATUTS_V_JOBS: readonly StatutEtape[] = ['en_attente', 'en_cours', 'attente_utilisateur', 'termine', 'echec', 'annule'];

export function progressionDepuisVJobs(lignes: readonly LigneVJobs[], titre = 'Avancement'): BlocProgressionTaches | null {
  const etapes: EtapeTache[] = [...lignes]
    .sort((a, b) => (a.cree_le ?? '').localeCompare(b.cree_le ?? ''))
    .slice(0, 20)
    .map((l) => {
      const statut: StatutEtape = (STATUTS_V_JOBS as readonly string[]).includes(l.statut) ? (l.statut as StatutEtape) : 'echec';
      const detail = statut === 'echec' ? txt(l.erreur, 600) ?? txt(l.etape, 600) : txt(l.etape, 600);
      return {
        id: idSur(l.id), jobId: idSur(l.id),
        libelle: LIBELLES_SOUS_TYPE[l.sous_type] ?? (l.job_type === 'mission' ? `Mission : ${txt(l.sous_type, 80) ?? 'tâche'}` : txt(l.sous_type, 120) ?? 'Tâche'),
        statut,
        ...(fini(l.progression) ? { progression: Math.max(0, Math.min(100, l.progression)) } : {}),
        ...(detail ? { detail } : {}),
      };
    });
  if (!etapes.length) return null;
  return { type: 'progression_taches', titre, origine: 'v_jobs', etapes };
}

// ── bim-livrables ────────────────────────────────────────────────────────────

/** Livrable du seau `bim-livrables` (forme de `Livrable` de lib/bim/livrablesBim.ts). */
export interface LivrableBimLu {
  readonly chemin: string; readonly nom: string; readonly sorte: 'ifc' | 'dpgf' | 'plan-pdf' | 'plan-dxf' | 'plan-autre' | string;
  readonly version: string; readonly date: string | null; readonly taille: number | null;
}
const ext = (nom: string) => (/\.([A-Za-z0-9]{1,5})$/.exec(nom)?.[1] ?? '').toUpperCase();

export function apercuBimDepuisLivrables(bim: readonly LivrableBimLu[], titre = 'Maquette BIM'): BlocApercuBim | null {
  const ifc = bim.find((l) => l.sorte === 'ifc' && /\.ifc$/i.test(l.nom) && cheminSur(l.chemin));
  if (!ifc) return null;
  return { type: 'apercu_bim', livrableId: idSur('bim', ifc.chemin), titre, ifc: { seau: 'bim-livrables', chemin: ifc.chemin }, versionSource: null, resume: `Maquette IFC ${ifc.nom}.` };
}

export function apercuPlanDepuisLivrables(bim: readonly LivrableBimLu[], titre = 'Plan'): BlocApercuPlan | null {
  const plans = bim.filter((l) => l.sorte.startsWith('plan') && /\.(png|svg)$/i.test(l.nom) && cheminSur(l.chemin));
  if (!plans.length) return null;
  const premier = plans[0];
  return {
    type: 'apercu_plan', livrableId: idSur('plan', premier.chemin), titre,
    media: { seau: 'bim-livrables', chemin: premier.chemin }, versionSource: null,
    ...(plans.length > 1 ? { niveaux: plans.slice(0, 40).map((p) => ({ id: idSur(p.chemin), libelle: p.nom.replace(/\.(png|svg)$/i, '').slice(0, 60), media: { seau: 'bim-livrables' as const, chemin: p.chemin } })) } : {}),
  };
}

const FORMATS: Readonly<Record<string, DocumentProjet['format']>> = { PDF: 'PDF', XLSX: 'XLSX', DOCX: 'DOCX', PPTX: 'PPTX', CSV: 'CSV', ZIP: 'ZIP', IFC: 'IFC', DXF: 'DXF' };
export function documentsDepuisLivrables(bim: readonly LivrableBimLu[], titre = 'Documents du projet'): BlocListeDocuments | null {
  const documents: DocumentProjet[] = [];
  for (const l of bim) {
    const f = FORMATS[ext(l.nom)];
    const chemin = cheminSur(l.chemin);
    if (!f || !chemin) continue;
    documents.push({ id: idSur('doc', chemin), titre: l.nom.slice(0, 120), format: f, statut: 'pret', media: { seau: 'bim-livrables', chemin }, tailleOctets: fini(l.taille) ? l.taille : null, versionSource: null });
  }
  if (!documents.length) return null;
  return { type: 'liste_documents', titre, documents: documents.slice(0, 30) };
}

// ── Grille des livrables ─────────────────────────────────────────────────────

export interface SourcesGrille {
  readonly travaux?: readonly TravailLu[];
  readonly bim?: readonly LivrableBimLu[];
  /** Bilan du projet, s'il existe (identifiant réel et version source). */
  readonly bilan?: { readonly id: string; readonly versionSource: string | null; readonly brouillon?: boolean } | null;
  /** Version courante du projet : un livrable issu d'une autre version est « à actualiser ». */
  readonly versionCourante?: string | null;
}

function dernier(travaux: readonly TravailLu[], type: string): TravailLu | null {
  return [...travaux].filter((t) => t.type === type).sort((a, b) => (b.cree_le ?? '').localeCompare(a.cree_le ?? ''))[0] ?? null;
}
function actualite(statut: StatutLivrable, versionSource: string | null, courante: string | null | undefined): StatutLivrable {
  return statut === 'pret' && versionSource && courante && versionSource !== courante ? 'a_actualiser' : statut;
}

/** Grille : un livrable par nature, depuis le dernier travail ou fichier réel. Rien d'inventé : sans source, pas de carte. */
export function grilleDepuisSources(s: SourcesGrille, titre = 'Livrables du projet'): BlocGrilleLivrables | null {
  const travaux = s.travaux ?? [];
  const bim = s.bim ?? [];
  const out: Livrable[] = [];
  if (s.bilan) {
    const v = s.bilan.versionSource ? idSur(s.bilan.versionSource) : null;
    out.push({ id: idSur('bilan', s.bilan.id), type: 'bilan', titre: 'Bilan promoteur', statut: actualite('pret', v, s.versionCourante), versionSource: v, ...(s.bilan.brouillon ? { info: 'Brouillon' } : {}) });
  }
  const plans = bim.filter((l) => l.sorte.startsWith('plan'));
  if (plans.length) out.push({ id: idSur('plans', plans[0].version), type: 'plans', titre: 'Plans architecturaux', format: [...new Set(plans.map((p) => ext(p.nom)).filter(Boolean))].join(', ').slice(0, 20) || undefined, statut: 'pret', versionSource: null, info: `${plans.length} fichier(s)` });
  const ifc = bim.find((l) => l.sorte === 'ifc');
  if (ifc) out.push({ id: idSur('bim', ifc.chemin), type: 'bim', titre: 'Maquette BIM', format: 'IFC', statut: 'pret', versionSource: null });
  const image = dernier(travaux, 'image');
  if (image) {
    const st = statutDuTravail(image); const v = versionDe(image); const n = imagesDuTravail(image).length;
    const premiere = imagesDuTravail(image)[0];
    out.push({ id: idSur('perspectives', image.id), type: 'perspectives', titre: 'Perspectives 3D', statut: actualite(st, v, s.versionCourante), versionSource: v,
      ...(n ? { info: `${n} vue(s)` } : {}), ...(premiere ? { apercu: premiere.media } : {}),
      ...(st === 'en_cours' ? { progression: fini(image.progression) ? image.progression : null } : {}) });
  }
  const film = dernier(travaux, 'film');
  if (film) {
    const st = statutDuTravail(film); const v = versionDe(film);
    const affiche = estObj(film.resultat) ? cheminSur(film.resultat.poster_path) : null;
    out.push({ id: idSur('film', film.id), type: 'film', titre: 'Film commercial', format: 'MP4', statut: actualite(st, v, s.versionCourante), versionSource: v,
      ...(affiche ? { apercu: { seau: 'studio-rendus' as const, chemin: affiche } } : {}),
      ...(st === 'en_cours' ? { progression: fini(film.progression) ? film.progression : null } : {}) });
  }
  const visite = dernier(travaux, 'visite360');
  if (visite) {
    const st = statutDuTravail(visite); const v = versionDe(visite);
    out.push({ id: idSur('visite', visite.id), type: 'visite', titre: 'Visite virtuelle', statut: actualite(st, v, s.versionCourante), versionSource: v,
      ...(st === 'en_cours' ? { progression: fini(visite.progression) ? visite.progression : null } : {}) });
  }
  if (!out.length) return null;
  return { type: 'grille_livrables', titre, livrables: out.slice(0, 24) };
}

// ── projet_versions → variantes ──────────────────────────────────────────────

/** Ligne `projet_versions` (M3), réduite. */
export interface VersionLue {
  readonly id: string;
  readonly n: number;
  readonly branche: string;
  readonly libelle?: string | null;
  readonly graphe?: unknown;
}
/** Données réelles rattachées à une version : bilan (marge en PCT, référence comprise) et rendu. */
export interface DonneesVariante {
  readonly marge?: Chiffre | null;
  readonly indicateur?: { readonly libelle: string; readonly chiffre: Chiffre } | null;
  readonly image?: ImageProjet | null;
  readonly volumetrie?: Variante['volumetrie'];
}

/** Nombre de logements lu dans le graphe v2 (`units`), sinon null (jamais estimé). */
export function logementsDuGraphe(graphe: unknown): number | null {
  if (!estObj(graphe) || !Array.isArray(graphe.units)) return null;
  return graphe.units.filter((u) => estObj(u) && (u.kind === undefined || u.kind === 'dwelling' || u.type === 'logement' || u.usage === 'logement')).length;
}

export function variantesDepuisVersions(
  versions: readonly VersionLue[],
  donnees: ReadonlyMap<string, DonneesVariante>,
  actionsVariante: readonly NomAction[] = ['developper_variante', 'comparer_variantes', 'afficher_bilan', 'visualiser_3d'],
): BlocGalerieVariantes | null {
  const variantes: Variante[] = versions.slice(0, 12).map((v) => {
    const d = donnees.get(v.id);
    return {
      id: idSur(v.id),
      nom: (txt(v.libelle, 80) ?? (v.branche !== 'principale' ? txt(v.branche, 80) : null) ?? `Version ${v.n}`),
      logements: logementsDuGraphe(v.graphe),
      marge: d?.marge ?? null,
      ...(d?.indicateur ? { indicateur: d.indicateur } : {}),
      image: d?.image ?? null,
      ...(d?.volumetrie ? { volumetrie: d.volumetrie } : {}),
      versionProjet: idSur(v.id),
    };
  });
  if (!variantes.length) return null;
  return { type: 'galerie_variantes', titre: 'Variantes étudiées', variantes, actionsVariante: [...actionsVariante] };
}
