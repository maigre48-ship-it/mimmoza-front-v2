// supabase/functions/_shared/mission-file/livrablesMoteur.ts
// =============================================================================
// MISSION-EXECUTANTS-1 — livrables du travail `dossier-projet` du service moteur, lus pour les modules qui les VENDENT :
//   M08 « Plans d'architecte » (planches PDF / DXF), M09 « Maquette BIM (IFC) », M12a « Chiffrage par corps d'état »
//   (totaux par lot), M12b « DPGF » (totaux par lot + classeur XLSX).
// -----------------------------------------------------------------------------
// INTERRUPTEURS (ÉTEINTS par défaut ; seule la valeur exacte « actif » allume) :
//   COPILOT_MISSION_M08, COPILOT_MISSION_M09, COPILOT_MISSION_M12 (M12a et M12b).
// Tous éteints : `donneesLivrablesMoteur` rend {} (résultat de M07 identique à avant), aucun exécutant n'est branché.
//
// Chemin (aucun nouveau travail du moteur, aucun appel réseau) : le travail `dossier-projet` de M07 dépose déjà plans,
// IFC et DPGF dans le seau `bim-livrables` et les déclare dans `moteur_jobs.resultat.artefacts` (contrat du Studio,
// services/moteur/src/contrat.ts `ResultatTravail`). À la finalisation de M07 (dossierMoteur.ts), ces artefacts sont lus
// SANS confiance (seau, propriétaire du chemin, nature, taille, empreinte) et gardés dans `donnees.livrables_moteur` ;
// M08 / M09 / M12 les relisent dans le résultat LIVRÉ de M07. Rien n'est inventé : un fichier absent du travail du
// moteur = panne du module AVANT tout affichage = remboursé (règle R3 de execution.ts).
// Module PUR.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { CodeModule } from '../billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../mission-carte/execution.ts';
import { PanneModule } from '../mission-carte/execution.ts';
import { controlerTotauxDpgf, retourMoteurDossierProjet } from '../projet/pontMission.ts';

type Lire = (k: string) => string | undefined;
type Obj = Record<string, unknown>;

export type CodeLivrableMoteur = 'M08' | 'M09' | 'M12a' | 'M12b';
export const MODULES_LIVRABLES_MOTEUR: readonly CodeLivrableMoteur[] = ['M08', 'M09', 'M12a', 'M12b'];
export const INTERRUPTEUR_MISSION_M08 = 'COPILOT_MISSION_M08';
export const INTERRUPTEUR_MISSION_M09 = 'COPILOT_MISSION_M09';
export const INTERRUPTEUR_MISSION_M12 = 'COPILOT_MISSION_M12';
export const INTERRUPTEUR_DU_MODULE: Readonly<Record<CodeLivrableMoteur, string>> = {
  M08: INTERRUPTEUR_MISSION_M08, M09: INTERRUPTEUR_MISSION_M09, M12a: INTERRUPTEUR_MISSION_M12, M12b: INTERRUPTEUR_MISSION_M12,
};
const ENV: Lire = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);
/** Exécutant d'un module ouvert sur ce serveur ? (défaut : environnement de la fonction). */
export const livrableMoteurActif = (code: CodeLivrableMoteur, lire: Lire = ENV): boolean => valeurInterrupteur(lire, INTERRUPTEUR_DU_MODULE[code]) === 'actif';
export const unLivrableMoteurActif = (lire: Lire = ENV): boolean => MODULES_LIVRABLES_MOTEUR.some((c) => livrableMoteurActif(c, lire));

export const SEAU_LIVRABLES = 'bim-livrables' as const;
export type NatureFichierMoteur = 'pdf' | 'dxf' | 'svg' | 'ifc' | 'xlsx';
export interface FichierMoteur { readonly nature: NatureFichierMoteur; readonly chemin: string; readonly nom: string; readonly octets: number; readonly sha256: string }
export interface LigneCorpsEtat { readonly lot: string; readonly libelle: string; readonly montant_ht: number }
export interface LivrablesMoteur {
  readonly travail_id: string;
  /** Version de projet dont les fichiers sont tirés (version produite par le moteur) ; null si non transmise. */
  readonly version_id: string | null;
  /** M08. */
  readonly plans?: { readonly planches: number | null; readonly fichiers: readonly FichierMoteur[]; readonly avertissements: readonly string[] };
  /** M09. */
  readonly ifc?: { readonly fichier: FichierMoteur; readonly entites: number | null; readonly valide: boolean | null; readonly controles_en_echec: readonly string[] };
  /** M12a et M12b : totaux par lot de la DPGF du moteur (total HT HORS aléas). */
  readonly chiffrage?: { readonly niveau: string; readonly total_ht: number; readonly aleas_ht: number | null; readonly precision: string | null; readonly non_chiffres: readonly string[]; readonly corps_etat: readonly LigneCorpsEtat[] };
  /** M12b : classeur(s) de la DPGF. */
  readonly dpgf?: { readonly fichiers: readonly FichierMoteur[] };
}
export const CLE_LIVRABLES_MOTEUR = 'livrables_moteur';

const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const textes = (v: unknown, max = 8): string[] => (Array.isArray(v) ? v.map((x) => tx(x, 300)).filter((x): x is string => !!x).slice(0, max) : []);
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_SHA = /^[0-9a-f]{64}$/;
// Même règle que RE_CHEMIN de conversation/blocs.ts (ni « .. », ni « // », ni caractère de balisage), bornée à 500.
const RE_CHEMIN = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[^\\\0<>"'`]{1,500}$/;
const EXTENSION: Readonly<Record<NatureFichierMoteur, RegExp>> = { pdf: /\.pdf$/i, dxf: /\.dxf$/i, svg: /\.svg$/i, ifc: /\.ifc$/i, xlsx: /\.xlsx$/i };
const NATURES_DU_LIVRABLE: Readonly<Record<string, readonly NatureFichierMoteur[]>> = { plans: ['pdf', 'dxf', 'svg'], ifc: ['ifc'], chiffrage: ['xlsx'] };

/** Un artefact du moteur lu SANS confiance ; null s'il n'est pas un fichier de ce propriétaire dans le seau des livrables. */
function fichier(a: Obj, livrable: string, userId: string | null): FichierMoteur | null {
  const nature = a.nature as NatureFichierMoteur;
  const chemin = typeof a.chemin === 'string' ? a.chemin : '';
  const octets = nb(a.octets);
  if (a.livrable !== livrable || a.seau !== SEAU_LIVRABLES || !NATURES_DU_LIVRABLE[livrable]?.includes(nature)) return null;
  if (!RE_CHEMIN.test(chemin) || !EXTENSION[nature].test(chemin) || (userId !== null && !chemin.startsWith(`${userId}/`))) return null;
  if (octets === null || octets <= 0 || !Number.isInteger(octets) || typeof a.sha256 !== 'string' || !RE_SHA.test(a.sha256)) return null;
  return { nature, chemin, nom: chemin.split('/').pop()!.slice(0, 120), octets, sha256: a.sha256 };
}

/**
 * Livrables d'un travail `dossier-projet` TERMINÉ (`moteur_jobs.resultat`). `userId` : propriétaire de la mission (un
 * chemin d'un autre dossier est écarté) ; null : contrôle du propriétaire non fait (relecture de données déjà filtrées).
 * Un livrable sans fichier valable est ABSENT (jamais d'entrée vide).
 */
export function livrablesMoteurDepuisResultat(resultat: unknown, o: { readonly travailId: string | null; readonly userId: string | null }): LivrablesMoteur {
  const r = obj(resultat), d = obj(r.donnees);
  const arts = (Array.isArray(r.artefacts) ? r.artefacts : []).slice(0, 60).map(obj);
  const de = (l: string) => arts.map((a) => fichier(a, l, o.userId)).filter((f): f is FichierMoteur => !!f).slice(0, 24);
  const vp = obj(r.versionProduite);
  const versionId = arts.map((a) => a.versionId).find((v): v is string => typeof v === 'string' && RE_UUID.test(v)) ?? (typeof vp.id === 'string' && RE_UUID.test(vp.id) ? vp.id : null);
  const travail = o.travailId && RE_UUID.test(o.travailId) ? o.travailId : 'dossier-projet';
  const plans = de('plans'), ifc = de('ifc')[0], xlsx = de('chiffrage');
  const dp = obj(d.plans), di = obj(d.ifc);
  const c = retourMoteurDossierProjet(resultat, `moteur:${travail}#chiffrage.totalHT`);
  const ch = 'erreur' in c ? null : c.retour.chiffrage;
  return {
    travail_id: travail, version_id: versionId,
    ...(plans.length ? { plans: { planches: nb(dp.planches), fichiers: plans, avertissements: textes(dp.avertissements) } } : {}),
    ...(ifc ? { ifc: { fichier: ifc, entites: nb(di.entites), valide: typeof di.valide === 'boolean' ? di.valide : null, controles_en_echec: textes(di.controlesEnEchec) } } : {}),
    ...(ch ? { chiffrage: { niveau: ch.niveau, total_ht: ch.totalHT, aleas_ht: ch.aleasHT, precision: ch.precision, non_chiffres: ch.nonChiffres.slice(0, 12), corps_etat: ch.parLot.slice(0, 60).map((l) => ({ lot: l.lot, libelle: l.libelle, montant_ht: l.montantHT })) } } : {}),
    ...(xlsx.length ? { dpgf: { fichiers: xlsx } } : {}),
  };
}

/** Clé ajoutée aux données de M07 à sa finalisation ({} tous interrupteurs éteints : résultat de M07 identique). */
export function donneesLivrablesMoteur(lire: Lire, resultat: unknown, o: { readonly travailId: string | null; readonly userId: string }): Obj {
  return unLivrableMoteurActif(lire) ? { [CLE_LIVRABLES_MOTEUR]: livrablesMoteurDepuisResultat(resultat, o) } : {};
}

/** Livrables réduits à ceux des modules ACHETÉS (plans : M08 ; IFC : M09 ; totaux par lot : M12a ou M12b ; classeur : M12b). */
export function livrablesMoteurAchetes(l: LivrablesMoteur, achete: (c: CodeModule) => boolean): LivrablesMoteur {
  return {
    travail_id: l.travail_id, version_id: l.version_id,
    ...(l.plans && achete('M08') ? { plans: l.plans } : {}),
    ...(l.ifc && achete('M09') ? { ifc: l.ifc } : {}),
    ...(l.chiffrage && (achete('M12a') || achete('M12b')) ? { chiffrage: l.chiffrage } : {}),
    ...(l.dpgf && achete('M12b') ? { dpgf: l.dpgf } : {}),
  };
}

/**
 * M07-FILTRAGE-1 : après le filtrage de la sortie de M07 (livrablesM07.ts, qui retire les clés et les textes des
 * livrables non achetés), la clé `livrables_moteur` du résultat BRUT est remise, réduite aux modules achetés. Sans cette
 * clé dans le résultat brut (interrupteurs éteints) ou résultat non filtré : `filtre` rendu TEL QUEL (même objet).
 */
export function remettreLivrablesMoteur(filtre: ResultatModule, brut: ResultatModule, achete: (c: CodeModule) => boolean): ResultatModule {
  const l = (brut.donnees as Obj | undefined)?.[CLE_LIVRABLES_MOTEUR];
  if (filtre === brut || !l || typeof l !== 'object') return filtre;
  return { ...filtre, donnees: { ...(filtre.donnees ?? {}), [CLE_LIVRABLES_MOTEUR]: livrablesMoteurAchetes(l as LivrablesMoteur, achete) } };
}

/**
 * Livrables du moteur relus dans le résultat LIVRÉ de M07 (re-validés : le point de reprise est du JSON relu en base).
 * Lève une PanneModule motivée (rien de montré → module remboursé) si M07 n'est pas livré ou n'a rien transmis.
 */
export function livrablesMoteurDeM07(c: Pick<ContexteExecution, 'livres'>, code: CodeLivrableMoteur): LivrablesMoteur {
  const m07 = c.livres.get('M07');
  if (!m07) throw new PanneModule(`${code} : la maquette du moteur (M07) n’est pas livrée dans cette mission`);
  const l = obj((m07.donnees as Obj | undefined)?.[CLE_LIVRABLES_MOTEUR]);
  if (!Object.keys(l).length) throw new PanneModule(`${code} : le travail du moteur de M07 n’a transmis aucun livrable (fichiers non déclarés par le service moteur)`);
  const p = obj(l.plans), i = obj(l.ifc), ch = obj(l.chiffrage), dg = obj(l.dpgf);
  const fichiers = (v: unknown, livrable: string) => (Array.isArray(v) ? v : []).map((f) => fichier({ ...obj(f), livrable, seau: SEAU_LIVRABLES }, livrable, null)).filter((f): f is FichierMoteur => !!f);
  const fp = fichiers(p.fichiers, 'plans'), fi = fichiers([i.fichier], 'ifc')[0], fx = fichiers(dg.fichiers, 'chiffrage');
  const total = nb(ch.total_ht);
  const lots = (Array.isArray(ch.corps_etat) ? ch.corps_etat : []).map(obj).filter((x) => tx(x.lot, 8) && nb(x.montant_ht) !== null)
    .map((x) => ({ lot: tx(x.lot, 8)!, libelle: tx(x.libelle, 200) ?? `Lot ${tx(x.lot, 8)}`, montant_ht: nb(x.montant_ht)! }));
  return {
    travail_id: tx(l.travail_id, 60) ?? 'dossier-projet', version_id: typeof l.version_id === 'string' && RE_UUID.test(l.version_id) ? l.version_id : null,
    ...(fp.length ? { plans: { planches: nb(p.planches), fichiers: fp, avertissements: textes(p.avertissements) } } : {}),
    ...(fi ? { ifc: { fichier: fi, entites: nb(i.entites), valide: typeof i.valide === 'boolean' ? i.valide : null, controles_en_echec: textes(i.controles_en_echec) } } : {}),
    ...(total !== null ? { chiffrage: { niveau: tx(ch.niveau, 20) ?? 'inconnu', total_ht: total, aleas_ht: nb(ch.aleas_ht), precision: tx(ch.precision, 40), non_chiffres: textes(ch.non_chiffres, 12), corps_etat: lots } } : {}),
    ...(fx.length ? { dpgf: { fichiers: fx } } : {}),
  };
}

/** Totaux par lot utilisables ? (Σ lots = total HT à 1 € près, détail présent) — même contrôle que le second bilan. */
export function totauxParLot(ch: NonNullable<LivrablesMoteur['chiffrage']>): { ok: true } | { ok: false; raison: string } {
  const c = controlerTotauxDpgf({ niveau: ch.niveau, totalHT: ch.total_ht, totalTTC: null, aleasHT: ch.aleas_ht, parLot: ch.corps_etat.map((l) => ({ lot: l.lot, libelle: l.libelle, montantHT: l.montant_ht })), nonChiffres: ch.non_chiffres, precision: ch.precision });
  if (!c.ok) return { ok: false, raison: c.message };
  if (!c.detailParLot) return { ok: false, raison: 'détail par lot non transmis par le service moteur' };
  return { ok: true };
}

// ── Mise en forme commune aux exécutants ─────────────────────────────────────

export const fr0 = (v: number): string => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const eurHT = (v: number): string => `${v < 0 ? '−' : ''}${fr0(Math.abs(v))} € HT`;
export const taille = (o: number): string => (o >= 1_000_000 ? `${(o / 1_000_000).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1000))} ko`);
export const FORMAT_DOCUMENT: Readonly<Record<Exclude<NatureFichierMoteur, 'svg'>, 'PDF' | 'DXF' | 'IFC' | 'XLSX'>> = { pdf: 'PDF', dxf: 'DXF', ifc: 'IFC', xlsx: 'XLSX' };
/** Artefact vérifié d'un fichier (journal de facturation : jamais « livré » sans artefact). */
export const artefactFichier = (f: FichierMoteur): string => `${SEAU_LIVRABLES}:${f.chemin}#sha256=${f.sha256.slice(0, 16)}`.slice(0, 600);

/** Raison pour laquelle un module de livrable ne peut pas être vendu ici (null : il le peut). Texte pour l'utilisateur. */
export function raisonLivrableImpossible(code: CodeLivrableMoteur, lire: Lire = ENV): string | null {
  // M09-M11-BIM-1 (COPILOT_MISSION_M09_IFC, éteint : texte d'avant) : M09 tiré de la maquette PROPOSÉE (mission-plans-v1).
  if (code === 'M09' && valeurInterrupteur(lire, 'COPILOT_MISSION_M09_IFC') === 'actif' && valeurInterrupteur(lire, 'COPILOT_M07_MAQUETTE') === 'actif' && valeurInterrupteur(lire, 'COPILOT_MAQUETTE_3D') === 'actif') return null;
  if (!livrableMoteurActif(code, lire)) return 'livrable du service moteur non ouvert sur ce serveur';
  // TOUT-EN-LIGNE-1 : M07 livre la maquette 3D PROPOSÉE (COPILOT_M07_MAQUETTE avec COPILOT_MAQUETTE_3D), pas le dossier du moteur.
  if (valeurInterrupteur(lire, 'COPILOT_M07_MAQUETTE') === 'actif' && valeurInterrupteur(lire, 'COPILOT_MAQUETTE_3D') === 'actif') {
    // PLANS-MOTEUR-2 (COPILOT_MISSION_PLANS_MAQUETTE, éteint : texte d'avant) : M08 / M12a / M12b tirés de la maquette
    // PROPOSÉE (fonction mission-plans-v1, aucun PC) ; M09 (IFC) reste au service moteur.
    if (code !== 'M09' && valeurInterrupteur(lire, 'COPILOT_MISSION_PLANS_MAQUETTE') === 'actif') return null;
    return 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza';
  }
  if (valeurInterrupteur(lire, 'COPILOT_MISSION_M07') !== 'actif') return 'maquette 3D du moteur (M07) non ouverte sur ce serveur';
  if (valeurInterrupteur(lire, 'COPILOT_MISSION_MOTEUR_DOSSIER') !== 'actif') return 'service moteur (maquette, plans, IFC, DPGF) non branché sur ce serveur';
  return null;
}
