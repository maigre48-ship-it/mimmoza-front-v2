// supabase/functions/_shared/urbanisme/procedures.ts
// =============================================================
// URBA-2 — PROCÉDURES ET VERSIONS du document d'urbanisme, lues dans la LISTE OFFICIELLE du Géoportail de
// l'urbanisme (API GPU « /api/document?partition=DU_xxxxx » : historique des versions publiées, statut, statut
// juridique, statut effectif) et dans les détails du document en vigueur (« /api/document/<id>/details » : type de
// procédure `typeproc` / `typeproc_title` quand la collectivité l'a renseigné). Module PUR (aucun réseau).
//
// Ce que la liste permet d'affirmer, et rien de plus :
//   · la version EN VIGUEUR publiée (status « document.production », effectiveStatus « EN_VIGUEUR ») et sa date
//     d'approbation (lue dans son nom CNIG « <code>_<TYPE>_<AAAAMMJJ> ») ;
//   · l'historique des versions approuvées remplacées (modifications, révisions, mises en compatibilité successives) ;
//   · une version publiée NON approuvée (legalStatus ≠ APPROVED) ou non en vigueur : signalée comme procédure publiée
//     en cours ;
//   · un décalage entre la version qui porte le zonage au point et la version en vigueur.
// Limite écrite dans la sortie : une procédure prescrite mais non publiée au GPU n'apparaît pas ici.
// =============================================================

export interface VersionDocument {
  id: string | null;
  nom: string | null;
  type: string | null;
  date_approbation: string | null;
  mise_en_ligne: string | null;
  statut: string | null;
  statut_juridique: string | null;
  statut_effectif: string | null;
}

export interface ProceduresDocument {
  statut: 'lue' | 'non_lue';
  en_vigueur: (VersionDocument & { procedure: string | null; titre: string | null; producteur: string | null }) | null;
  historique: VersionDocument[];
  /** Versions publiées non approuvées ou non encore en vigueur : procédures en cours PUBLIÉES. */
  en_cours: VersionDocument[];
  /** Points à vérifier (décalage de version, procédure publiée en cours, liste non lue). */
  alertes: string[];
  /** Informations (dernière évolution publiée). */
  informations: string[];
  limite: string;
  source: string;
}

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** « 21/02/2023 10:17:27 » → « 2023-02-21 » ; null sinon. */
export function dateFrVersIso(v: unknown): string | null {
  const m = typeof v === 'string' ? /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v.trim()) : null;
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Date d'approbation lue dans le nom CNIG (« 64065_PLU_20230204 » → « 2023-02-04 »). */
export function dateDuNom(nom: string | null): string | null {
  const m = nom ? /_(\d{4})(\d{2})(\d{2})(?:_|$)/.exec(nom) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export const LIMITE_PROCEDURES =
  "Liste des versions PUBLIÉES au Géoportail de l'urbanisme : une modification, une révision ou une mise en compatibilité " +
  "prescrite mais pas encore publiée n'y figure pas. Vérifier en mairie (ou auprès de l'intercommunalité) les procédures en cours.";

function version(d: Record<string, unknown>): VersionDocument {
  const nom = txt(d.originalName) ?? txt(d.name);
  return {
    id: txt(d.id), nom, type: txt(d.type),
    date_approbation: dateDuNom(txt(d.originalName)),
    mise_en_ligne: dateFrVersIso(d.publicationDate) ?? dateFrVersIso(d.uploadDate),
    statut: txt(d.status), statut_juridique: txt(d.legalStatus), statut_effectif: txt(d.effectiveStatus),
  };
}

/**
 * @param documents réponse brute de /api/document?partition=… (tableau)
 * @param details   réponse brute de /api/document/<id>/details du document en vigueur (facultative)
 * @param idurbaAuPoint idurba porté par le zonage au point (zone-urba), pour détecter un décalage de version
 */
export function lireProcedures(documents: unknown, details?: unknown, idurbaAuPoint?: string | null): ProceduresDocument {
  const source = "Géoportail de l'urbanisme — API GPU (liste des documents de la partition, détails du document)";
  const liste = (Array.isArray(documents) ? documents : Array.isArray(obj(documents).documents) ? obj(documents).documents as unknown[] : []).map(obj);
  if (!liste.length) {
    return { statut: 'non_lue', en_vigueur: null, historique: [], en_cours: [], informations: [], alertes: ['Liste officielle des versions non lue (Géoportail de l’urbanisme non interrogé ou sans réponse) : procédures en cours non vérifiées.'], limite: LIMITE_PROCEDURES, source };
  }
  const versions = liste.map(version).sort((a, b) => String(b.date_approbation ?? b.mise_en_ligne ?? '').localeCompare(String(a.date_approbation ?? a.mise_en_ligne ?? '')));
  const production = versions.filter((v) => v.statut === 'document.production');
  const vigueur = production.find((v) => v.statut_effectif === 'EN_VIGUEUR') ?? production[0] ?? null;
  const det = obj(details);
  const procedure = txt(det.typeproc_title) ?? txt(det.typeproc);
  const enVigueur = vigueur ? { ...vigueur, procedure: det.id === vigueur.id || !det.id ? procedure : null, titre: det.id === vigueur.id || !det.id ? txt(det.title) : null, producteur: det.id === vigueur.id || !det.id ? txt(det.producer) : null } : null;
  const enCours = versions.filter((v) => v.statut !== 'document.deleted' && v !== vigueur && ((v.statut_juridique && v.statut_juridique !== 'APPROVED') || (v.statut_effectif && !['EN_VIGUEUR', 'ARCHIVE'].includes(v.statut_effectif))));
  // Historique : une ligne par nom de version (les re-dépôts d'une même version ne sont pas des procédures).
  const parNom = new Map<string, VersionDocument>();
  for (const v of versions) if (v.nom && !parNom.has(v.nom)) parNom.set(v.nom, v);
  const historique = [...parNom.values()].slice(0, 30);
  const alertes: string[] = [], informations: string[] = [];
  if (!vigueur) alertes.push('Aucune version « en production » dans la liste officielle : document en vigueur non identifié au Géoportail de l’urbanisme.');
  for (const v of enCours) alertes.push(`Version publiée non en vigueur : ${v.nom ?? v.id} (statut juridique ${v.statut_juridique ?? '?'}, statut ${v.statut_effectif ?? v.statut ?? '?'}) — procédure publiée en cours, à vérifier.`);
  const idPoint = txt(idurbaAuPoint);
  if (idPoint && vigueur?.nom && idPoint.toUpperCase() !== vigueur.nom.toUpperCase()) {
    const dPoint = dateDuNom(idPoint), dVig = vigueur.date_approbation;
    if (dPoint && dVig && dPoint !== dVig) alertes.push(`Le zonage lu au point vient de « ${idPoint} » alors que la version en vigueur publiée est « ${vigueur.nom} » : vérifier quelle version est opposable.`);
  }
  if (historique.length > 1 && vigueur?.date_approbation) {
    const precedente = historique.find((v) => v.nom !== vigueur.nom && v.date_approbation && v.date_approbation < vigueur.date_approbation!);
    if (precedente) informations.push(`Dernière évolution publiée : ${vigueur.nom} (approbation du ${vigueur.date_approbation.split('-').reverse().join('/')}${enVigueur?.procedure ? `, procédure : ${enVigueur.procedure}` : ''}) ; version précédente : ${precedente.nom}.`);
  }
  return { statut: 'lue', en_vigueur: enVigueur, historique, en_cours: enCours, alertes, informations, limite: LIMITE_PROCEDURES, source };
}
