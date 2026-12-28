// supabase/functions/copilot-chat/agent/mission-plans-maquette.ts
// =============================================================================
// PLANS-MOTEUR-2 (17/12/2026) — M08 « plans de principe cotés », M12a « chiffrage par corps d'état » et M12b « DPGF »
// tirés de la MAQUETTE PROPOSÉE par M07 (TOUT-EN-LIGNE-1), sans PC ni service moteur.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_PLANS_MAQUETTE=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume),
// INERTE sans M07 « maquette proposée » (COPILOT_M07_MAQUETTE + COPILOT_MAQUETTE_3D). Éteint : rien de ce module n'est
// appelé, les exécutants M08 / M12 sont ceux du service moteur (ou absents), M08 / M09 / M12 restent « impossibles
// ici » quand M07 est la maquette proposée.
//
// Le calcul (même code que la vue BIM du site : planPropose → quantitatif → chiffrage → DPGF → planches) tourne dans la
// fonction Edge À PART `mission-plans-v1` (réservée au serveur) : la chaîne de la maquette ne tient pas dans la marge de
// taille de copilot-chat (4 000 000 octets). Elle rend le chiffrage par lot et dépose les fichiers (PDF des planches,
// SVG d'aperçu, DPGF XLSX) dans le seau `bim-livrables` du propriétaire ; ce module relit sa réponse SANS confiance.
//
// Pannes AVANT tout affichage (→ module remboursé, règle R3) : M07 non livré ou sans proposition, plusieurs parcelles
// qui ne forment pas une unité foncière appliquée par M03 (non contiguës, plusieurs zones du PLU, zone non lue…),
// plus de 40 logements ou de 7 niveaux, dessin impossible, service injoignable, réponse illisible, fichier absent.
// PLANS-MULTI-1 (18/12/2026) : plusieurs parcelles CONTIGUËS dans une même zone (unité appliquée par M03) → plans et
// DPGF dessinés sur le contour réuni (mission-plans-v1 : calculerUniteFonciere, le même calcul que M03), avec la
// réserve « même propriétaire non vérifié ».
// Le chiffrage est une ESTIMATION AU BARÈME (niveau esquisse, ±20 %) : dans le bilan M13 il est CONTRÔLÉ comme un ratio
// (CHIFFRAGE-CONTROLE-1), il ne « fait pas foi » (voir chiffrageAuBareme).
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc, DocumentProjet } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { SEAU_LIVRABLES, eurHT, taille, totauxParLot, type LivrablesMoteur } from '../../_shared/mission-file/livrablesMoteur.ts';
import { MENTION_UF } from '../../_shared/mission-carte/unite-fonciere.ts';
import { m07MaquetteActive } from './mission-m07-maquette.ts';
import { clesServiceRole } from './interne.ts';

export const INTERRUPTEUR_PLANS_MAQUETTE = 'COPILOT_MISSION_PLANS_MAQUETTE';
export const FONCTION_PLANS = 'mission-plans-v1';
/** Préfixe du `travail_id` des chiffrages tirés de la maquette proposée (lu par mission-m13-chiffrage.ts). */
export const PREFIXE_TRAVAIL_MAQUETTE = 'maquette:';
/** Garde de taille (mêmes valeurs que LOGEMENTS_MAX_DOSSIER / NIVEAUX_MAX_DOSSIER du site, testé égal). */
export const LOGEMENTS_MAX_PLANS = 40;
export const NIVEAUX_MAX_PLANS = 7;
export const MENTION_PLANS = 'Plans de principe — non contractuels, à reprendre par un architecte.';
export const MENTION_CHIFFRAGE = 'Chiffrage estimatif au barème, précision ±20 %.';

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

/** Allumé seulement avec M07 « maquette proposée ». */
export function plansMaquetteActive(lire: (k: string) => string | undefined = lireEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_PLANS_MAQUETTE) === 'actif' && m07MaquetteActive(lire);
}

/** Un chiffrage livré par M12a / M12b vient-il de la maquette proposée (barème, ±20 %) ? Lit le `travail_id` ou la référence. */
export function chiffrageAuBareme(travailOuReference: string | null | undefined): boolean {
  return typeof travailOuReference === 'string' && (travailOuReference.startsWith(PREFIXE_TRAVAIL_MAQUETTE) || travailOuReference.startsWith(`moteur:${PREFIXE_TRAVAIL_MAQUETTE}`));
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const textes = (v: unknown, max: number, n: number): string[] => (Array.isArray(v) ? v.map((x) => tx(x, max)).filter((x): x is string => !!x).slice(0, n) : []);

// ── Appel de mission-plans-v1 ───────────────────────────────────────────────

export type LivrablePlans = 'plans' | 'chiffrage' | 'dpgf';
export interface DemandePlans { readonly userId: string; readonly proposition: unknown; readonly livrables: readonly LivrablePlans[]; readonly emisLe: string }
/** `refus` : refus motivé du calcul (422) ; `technique` : service injoignable, délai, réponse illisible. */
export type ReponsePlans = { readonly ok: true; readonly resultat: unknown } | { readonly ok: false; readonly raison: string };
export type ProduirePlans = (d: DemandePlans) => Promise<ReponsePlans>;

/** Appel réel (clé de service, délai 30 s). Ne lève pas. */
export function produirePlansDistant(o: { readonly url?: string; readonly cle?: string; readonly fetch?: typeof fetch; readonly delaiMs?: number } = {}): ProduirePlans {
  return async (d) => {
    const url = o.url ?? lireEnv('SUPABASE_URL');
    const cle = o.cle ?? clesServiceRole()[0];
    if (!url || !cle) return { ok: false, raison: 'service des plans non configuré sur ce serveur' };
    try {
      const r = await (o.fetch ?? fetch)(`${url.replace(/\/+$/, '')}/functions/v1/${FONCTION_PLANS}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cle}`, apikey: cle, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: d.userId, proposition: d.proposition, livrables: d.livrables, emis_le: d.emisLe }),
        signal: AbortSignal.timeout(o.delaiMs ?? 30_000),
      });
      const j = obj(await r.json().catch(() => null));
      if (r.ok && j.ok === true) return { ok: true, resultat: j.resultat };
      return { ok: false, raison: tx(j.raison, 300) ?? `service des plans en erreur (HTTP ${r.status})` };
    } catch (e) {
      return { ok: false, raison: e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'service des plans : délai dépassé' : 'service des plans injoignable' };
    }
  };
}

// ── Lecture SANS confiance de la réponse ────────────────────────────────────

export interface FichierPlans { readonly livrable: 'plans' | 'dpgf'; readonly nature: 'pdf' | 'svg' | 'xlsx'; readonly nom: string; readonly libelle: string; readonly chemin: string; readonly octets: number; readonly sha256: string; readonly niveau: number | null }
export interface ResultatPlans {
  readonly empreinte: string;
  readonly titre: string;
  readonly departement: string | null;
  readonly bilan: { readonly logements: number | null; readonly niveaux: number | null; readonly shab_m2: number | null; readonly sdp_approchee_m2: number | null };
  readonly chiffrage: NonNullable<LivrablesMoteur['chiffrage']>;
  readonly planches: readonly { readonly libelle: string; readonly format: string }[];
  readonly fichiers: readonly FichierPlans[];
  readonly constats: readonly string[];
  readonly dpgf: { readonly lignes: number | null; readonly lignes_a_renseigner: number | null; readonly date_valeur: string | null; readonly coefficient_regional: number | null };
}

const RE_SHA = /^[0-9a-f]{64}$/;
const RE_EMPREINTE = /^[0-9a-z_:-]{4,64}$/i;
const EXT: Readonly<Record<FichierPlans['nature'], RegExp>> = { pdf: /\.pdf$/i, svg: /\.svg$/i, xlsx: /\.xlsx$/i };

/** Réponse de mission-plans-v1 lue sans confiance ; null si elle n'est pas utilisable (le module tombe en panne). */
export function lireResultatPlans(v: unknown, userId: string): ResultatPlans | null {
  const r = obj(v), ch = obj(r.chiffrage), b = obj(r.bilan), dg = obj(r.dpgf);
  const empreinte = typeof r.empreinte === 'string' && RE_EMPREINTE.test(r.empreinte) ? r.empreinte : null;
  const total = nb(ch.total_ht);
  if (!empreinte || total === null || !(total > 0)) return null;
  // Même dossier que mission-plans-v1/logique.ts (dossierEmpreinte : « : » → « - »).
  const dossier = `${userId}/missions/plans-maquette/${empreinte.replace(/[^0-9a-z_-]/gi, '-')}/`;
  const corps = (Array.isArray(ch.corps_etat) ? ch.corps_etat : []).map(obj).filter((x) => tx(x.lot, 8) && nb(x.montant_ht) !== null)
    .slice(0, 60).map((x) => ({ lot: tx(x.lot, 8)!, libelle: tx(x.libelle, 200) ?? `Lot ${tx(x.lot, 8)}`, montant_ht: nb(x.montant_ht)! }));
  const chiffrage = {
    niveau: tx(ch.niveau, 20) ?? 'esquisse', total_ht: total, aleas_ht: nb(ch.aleas_ht), precision: tx(ch.precision, 40),
    non_chiffres: textes(ch.non_chiffres, 300, 40), corps_etat: corps,
  };
  if (!totauxParLot(chiffrage).ok) return null;
  const fichiers: FichierPlans[] = [];
  for (const f0 of (Array.isArray(r.fichiers) ? r.fichiers : []).slice(0, 30).map(obj)) {
    const nature = f0.nature === 'pdf' || f0.nature === 'svg' || f0.nature === 'xlsx' ? f0.nature : null;
    const livrable = f0.livrable === 'plans' || f0.livrable === 'dpgf' ? f0.livrable : null;
    const chemin = typeof f0.chemin === 'string' ? f0.chemin : '';
    const nom = chemin.slice(dossier.length);
    const octets = nb(f0.octets);
    if (!nature || !livrable || !chemin.startsWith(dossier) || !/^[\w.+-]{1,80}$/.test(nom) || !EXT[nature].test(nom)) continue;
    if (octets === null || !Number.isInteger(octets) || octets <= 0 || typeof f0.sha256 !== 'string' || !RE_SHA.test(f0.sha256)) continue;
    fichiers.push({ livrable, nature, nom, libelle: tx(f0.libelle, 120) ?? nom, chemin, octets, sha256: f0.sha256, niveau: nb(f0.niveau) });
  }
  return {
    empreinte, titre: tx(r.titre, 160) ?? 'Maquette proposée', departement: tx(r.departement, 3),
    bilan: { logements: nb(b.logements), niveaux: nb(b.niveaux), shab_m2: nb(b.shab_m2), sdp_approchee_m2: nb(b.sdp_approchee_m2) },
    chiffrage, fichiers, constats: textes(r.constats, 400, 20),
    planches: (Array.isArray(r.planches) ? r.planches : []).map(obj).slice(0, 20).map((p) => ({ libelle: tx(p.libelle, 60) ?? 'Planche', format: tx(p.format, 40) ?? '' })),
    dpgf: { lignes: nb(dg.lignes), lignes_a_renseigner: nb(dg.lignes_a_renseigner), date_valeur: tx(dg.date_valeur, 20), coefficient_regional: nb(dg.coefficient_regional) },
  };
}

// ── Proposition de M07 et garde ─────────────────────────────────────────────

/** Réserve dite dans M08 / M12a / M12b sur une unité foncière (même texte que reservesUnite, unite-fonciere.ts). */
export const RESERVE_PROPRIETAIRE_PLANS = `Une unité foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — ${MENTION_UF}.`;

/**
 * PLANS-MULTI-1 — plusieurs parcelles : acceptées seulement si M03 a APPLIQUÉ l'unité foncière (un seul tenant, contour
 * réuni, une même zone du PLU lue pour chacune : decisionUnite) et si M07 a lu un contour par parcelle. Sinon : motif
 * de M03 dit tel quel. null : une seule parcelle, ou unité acceptée. Pur.
 */
export function refusUnitePlans(c: Pick<ContexteExecution, 'livres'>, p: Obj): string | null {
  const parcelles = Array.isArray(p.parcelles) ? p.parcelles.length : 0;
  const geo = Array.isArray(p.parcelles_geo) ? p.parcelles_geo.length : 0;
  if (parcelles <= 1 && geo <= 1) return null;
  if (geo !== parcelles) return `contour cadastral lu pour ${geo} parcelle(s) sur ${parcelles}`;
  const u = obj(obj(c.livres.get('M03')?.donnees).unite_fonciere);
  if (u.appliquee === true) return null;
  return tx(u.motif, 200) ?? 'unité foncière non vérifiée par l’urbanisme (M03 ne l’a pas appliquée)';
}

/** Phrase « unité foncière » ajoutée aux livrables (null : une seule parcelle). */
export function noteUnitePlans(c: Pick<ContexteExecution, 'livres'>): string | null {
  const p = obj(obj(obj(c.livres.get('M07')?.donnees).maquette_3d).proposition);
  const idus = textes(p.parcelles, 20, 8);
  return idus.length > 1
    ? `**Terrain : unité foncière de ${idus.length} parcelles contiguës** (${idus.map((x) => `\`${x}\``).join(' + ')}), réunies en un seul contour (limites communes retirées) — le même terrain que l’enveloppe d’urbanisme (M03) et la maquette (M07). ${RESERVE_PROPRIETAIRE_PLANS}`
    : null;
}

/** Proposition livrée par M07 ; panne motivée si absente, à plusieurs parcelles hors unité foncière ou au-delà de la garde de taille. */
export function propositionDeM07(c: Pick<ContexteExecution, 'livres'>, code: string): Obj {
  const m07 = c.livres.get('M07');
  if (!m07) throw new PanneModule(`${code} : la maquette proposée (M07) n’est pas livrée dans cette mission`);
  const p = obj(obj(obj(m07.donnees).maquette_3d).proposition);
  if (p.version !== 'm07-maquette/1') throw new PanneModule(`${code} : M07 n’a pas livré de maquette proposée lisible`);
  const refus = refusUnitePlans(c, p);
  if (refus) throw new PanneModule(`${code} impossible ici : plusieurs parcelles qui ne forment pas un terrain d’un seul tenant dans une même zone du PLU (${refus}) — les plans et la DPGF ne sont produits que sur une unité foncière contiguë, dans une seule zone`.slice(0, 400));
  const prog = obj(p.programme), regles = obj(p.regles);
  const n = nb(prog.nb_logements);
  if (n !== null && n > LOGEMENTS_MAX_PLANS) throw new PanneModule(`${code} impossible ici : programme de ${n} logements — au-delà de ${LOGEMENTS_MAX_PLANS}, les plans et la DPGF ne sont pas encore produits automatiquement`);
  const niv = nb(prog.niveaux) ?? nb(regles.niveaux_max);
  if (niv !== null && niv > NIVEAUX_MAX_PLANS) throw new PanneModule(`${code} impossible ici : ${niv} niveaux — au-delà de ${NIVEAUX_MAX_PLANS}, les plans et la DPGF ne sont pas encore produits automatiquement`);
  return p;
}

export interface OptionsPlansMaquette {
  /** Propriétaire de la mission (dossier du seau) ; null : aucun fichier ne peut être déposé (panne motivée). */
  readonly userId: string | null;
  /** Défaut : appel réel de mission-plans-v1. */
  readonly produire?: ProduirePlans;
  /** Défaut : Date.now. */
  readonly horloge?: () => number;
}

async function appeler(c: ContexteExecution, code: 'M08' | 'M12a' | 'M12b', livrables: readonly LivrablePlans[], o: OptionsPlansMaquette): Promise<ResultatPlans> {
  const proposition = propositionDeM07(c, code);
  if (!o.userId) throw new PanneModule(`${code} : session requise pour déposer les fichiers`);
  const rep = await (o.produire ?? produirePlansDistant())({ userId: o.userId, proposition, livrables, emisLe: new Date((o.horloge ?? Date.now)()).toISOString() });
  if (!rep.ok) throw new PanneModule(`${code} non produit : ${rep.raison}`.slice(0, 400));
  const r = lireResultatPlans(rep.resultat, o.userId);
  if (!r) throw new PanneModule(`${code} : réponse du service des plans inutilisable (chiffrage absent ou Σ lots ≠ total)`);
  return r;
}

// ── Mise en forme ────────────────────────────────────────────────────────────

const pct = (v: number, total: number) => `${(Math.round((v / total) * 1000) / 10).toFixed(1).replace('.', ',')} %`;
const m2 = (v: number | null) => (v === null ? '?' : `${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`);

/**
 * BAREME-UNIQUE-3 (D-BU2-3, COPILOT_BAREME_ALIGNE) : « volets roulants inclus par défaut », repris du constat de
 * mission-plans-v1 (CONSTAT_VOLETS_DEFAUT de dossierProposition) ; éteint ou constat absent : '' (texte d'avant).
 */
const voletsParDefaut = (r: ResultatPlans): string => {
  const v = valeurInterrupteur(lireEnv, 'COPILOT_BAREME_ALIGNE') === 'actif' ? r.constats.find((x) => x.startsWith('Volets roulants inclus par défaut')) : undefined;
  return v ? `\n${v}` : '';
};

/** Tableau des montants par lot (barème, hors aléas). Pur. */
export function tableauChiffrageMaquette(r: ResultatPlans): string {
  const ch = r.chiffrage;
  return [
    '| Lot | Corps d’état | Montant | Part |\n|---|---|---|---|',
    ...ch.corps_etat.filter((x) => x.montant_ht !== 0).map((x) => `| ${x.lot} | ${x.libelle.replace(/\|/g, '/')} | ${eurHT(x.montant_ht)} | ${pct(x.montant_ht, ch.total_ht)} |`),
    `| | **Total travaux (hors aléas)** | **${eurHT(ch.total_ht)}** | 100,0 % |`,
    r.bilan.shab_m2 ? `\nSoit ${eurHT(ch.total_ht / r.bilan.shab_m2).replace(' € HT', ' € HT / m² habitable')} (${m2(r.bilan.shab_m2)} habitables dessinés).` : '',
    ch.non_chiffres.length ? `\n**Non chiffré (à ajouter)**\n${ch.non_chiffres.slice(0, 12).map((x) => `- ${x}`).join('\n')}${ch.non_chiffres.length > 12 ? `\n- … et ${ch.non_chiffres.length - 12} autre(s), dans la DPGF` : ''}` : '',
    voletsParDefaut(r),
    `\nNiveau du chiffrage : ${ch.niveau}${ch.precision ? `, précision ${ch.precision}` : ''} ; grille de référence Mimmoza${r.dpgf.date_valeur ? ` (valeur ${r.dpgf.date_valeur})` : ''}${r.departement && r.dpgf.coefficient_regional !== null ? ` × coefficient régional du département ${r.departement} (×${String(r.dpgf.coefficient_regional).replace('.', ',')})` : ''}. Aléas comptés à part dans le bilan.`,
  ].filter(Boolean).join('\n');
}

const MENTION_FIN = `${MENTION_CHIFFRAGE} Estimation tirée de la grille de prix Mimmoza appliquée aux quantités mesurées sur la maquette proposée : ni devis d’entreprise ni prix de marché consulté. _${MENTION_PROFESSIONNEL}_`;
const sourceMaquette = (r: ResultatPlans) => `maquette proposée par M07 (${[r.bilan.logements !== null ? `${r.bilan.logements} logements` : '', r.bilan.niveaux !== null ? `${r.bilan.niveaux} niveau(x)` : '', r.bilan.shab_m2 !== null ? `${m2(r.bilan.shab_m2)} habitables` : ''].filter(Boolean).join(', ')}) — la même que celle que vous ouvrez en 3D`;
const docProjet = (r: ResultatPlans, f: FichierPlans, titre: string, format: DocumentProjet['format']): DocumentProjet => ({
  id: `maquette:${r.empreinte}:${f.nom}`.slice(0, 120), titre: titre.slice(0, 120), format, statut: 'pret',
  media: { seau: SEAU_LIVRABLES, chemin: f.chemin }, tailleOctets: f.octets, versionSource: null,
});
const artefact = (f: FichierPlans) => `${SEAU_LIVRABLES}:${f.chemin}#sha256=${f.sha256.slice(0, 16)}`.slice(0, 600);
const donneesChiffrage = (r: ResultatPlans) => ({
  travail_id: `${PREFIXE_TRAVAIL_MAQUETTE}${r.empreinte}`, niveau: r.chiffrage.niveau, total_ht: r.chiffrage.total_ht, aleas_ht: r.chiffrage.aleas_ht,
  precision: r.chiffrage.precision, corps_etat: r.chiffrage.corps_etat, non_chiffres: r.chiffrage.non_chiffres.slice(0, 12), source: 'bareme_maquette',
  // BAREME-UNIQUE-2 (COPILOT_BAREME_ALIGNE ; éteint : absent, données d'avant) : bâtiment chiffré, pour le contrôle de M13.
  ...(valeurInterrupteur(lireEnv, 'COPILOT_BAREME_ALIGNE') === 'actif' && r.bilan.sdp_approchee_m2 ? { maquette_chiffree: { sdp_approchee_m2: r.bilan.sdp_approchee_m2, shab_m2: r.bilan.shab_m2, niveaux: r.bilan.niveaux, coefficient_regional: r.dpgf.coefficient_regional, departement: r.departement, date_valeur: r.dpgf.date_valeur, ...programmeChiffre(r) } } : {}),
});
/**
 * BAREME-UNIQUE-3 (allumé seulement) : programme du bâtiment chiffré, pour la ligne de référence du contrôle — logements
 * dessinés, ascenseur = lot 17 chiffré, sous-sol : la maquette PROPOSÉE (planPropose) ne dessine aucun niveau enterré.
 */
const programmeChiffre = (r: ResultatPlans) => ({
  logements: r.bilan.logements, ascenseur: r.chiffrage.corps_etat.some((x) => x.lot === '17' && x.montant_ht > 0), sous_sol: false,
});

// ── Exécutants ──────────────────────────────────────────────────────────────

export function executeurM08Maquette(o: OptionsPlansMaquette): Executeur {
  return async (c) => {
    const r = await appeler(c, 'M08', ['plans'], o);
    const pdf = r.fichiers.find((f) => f.livrable === 'plans' && f.nature === 'pdf');
    if (!pdf) throw new PanneModule('M08 : le PDF des planches n’a pas été produit');
    const svgs = r.fichiers.filter((f) => f.livrable === 'plans' && f.nature === 'svg' && f.niveau !== null).sort((a, b) => a.niveau! - b.niveau!);
    const md = [
      '### Plans de principe cotés',
      `Planches tirées de la ${sourceMaquette(r)} : plan de masse au 1/500 (terrain, emprise, recul mesuré) et un plan par niveau au 1/100 (pièces nommées avec leur surface, logement et typologie, murs à leur épaisseur, fenêtres et portes, escaliers, cotes de chaque bâtiment, nord, cartouche).`,
      noteUnitePlans(c) ? `\n${noteUnitePlans(c)}` : '',
      `\n**Planches** (PDF vectoriel, ${taille(pdf.octets)} ; imprimer à 100 %) :`,
      ...r.planches.map((p) => `- ${p.libelle}${p.format ? ` (${p.format})` : ''}`),
      r.constats.length ? `\n**À savoir**\n${r.constats.slice(0, 8).map((x) => `- ${x}`).join('\n')}` : '',
      `\n**${MENTION_PLANS}** Ni plans d’exécution, ni pièces de permis : l’accessibilité, la sécurité incendie et la conformité au règlement d’urbanisme n’y sont pas vérifiées. _${MENTION_PROFESSIONNEL}_`,
    ].filter(Boolean).join('\n');
    const blocs: Bloc[] = [
      { type: 'texte', markdown: md.slice(0, 12_000), resume: `Plans de principe cotés : ${r.planches.length} planche(s) en PDF (maquette proposée).`.slice(0, 280) },
      { type: 'liste_documents', titre: 'Plans de principe — fichier', documents: [docProjet(r, pdf, `Plans de principe cotés (${r.planches.length} planches)`, 'PDF')] },
      ...(svgs.length ? [{
        type: 'apercu_plan', livrableId: `maquette:${r.empreinte}:plans`, titre: 'Plans de principe (aperçu)', media: { seau: SEAU_LIVRABLES, chemin: svgs[0].chemin },
        niveaux: svgs.map((f) => ({ id: `n${f.niveau}`, libelle: f.libelle.slice(0, 40), media: { seau: SEAU_LIVRABLES, chemin: f.chemin } })), versionSource: null,
      } as Bloc] : []),
    ];
    return {
      blocs, artefacts: [artefact(pdf)],
      donnees: { plans: { travail_id: `${PREFIXE_TRAVAIL_MAQUETTE}${r.empreinte}`, planches: r.planches.length, fichiers: [{ format: 'PDF', chemin: pdf.chemin, octets: pdf.octets }], source: 'maquette_proposee' } },
    } satisfies ResultatModule;
  };
}

export function executeurM12aMaquette(o: OptionsPlansMaquette): Executeur {
  return async (c) => {
    const r = await appeler(c, 'M12a', ['chiffrage'], o);
    const md = [
      '### Chiffrage par corps d’état',
      `Montants par lot mesurés et chiffrés sur la ${sourceMaquette(r)} ; le détail par ouvrage (quantités, prix unitaires) est dans la DPGF (M12b).`,
      noteUnitePlans(c) ? `\n${noteUnitePlans(c)}` : '',
      `\n${tableauChiffrageMaquette(r)}`,
      `\n${MENTION_FIN}`,
    ].filter(Boolean).join('\n');
    return {
      blocs: [{ type: 'texte', markdown: md.slice(0, 12_000), resume: `Chiffrage par corps d’état (barème, ±20 %) : ${eurHT(r.chiffrage.total_ht)} hors aléas, ${r.chiffrage.corps_etat.length} lots.`.slice(0, 280) }],
      artefacts: [`${PREFIXE_TRAVAIL_MAQUETTE}${r.empreinte}#chiffrage.parLot`],
      donnees: { chiffrage: donneesChiffrage(r) },
    } satisfies ResultatModule;
  };
}

export function executeurM12bMaquette(o: OptionsPlansMaquette): Executeur {
  return async (c) => {
    const r = await appeler(c, 'M12b', ['chiffrage', 'dpgf'], o);
    const xlsx = r.fichiers.find((f) => f.livrable === 'dpgf' && f.nature === 'xlsx');
    if (!xlsx) throw new PanneModule('M12b : le classeur de la DPGF n’a pas été produit');
    const md = [
      '### DPGF (décomposition du prix global et forfaitaire)',
      `DPGF de la ${sourceMaquette(r)}${r.dpgf.lignes !== null ? ` : ${r.dpgf.lignes} lignes d’ouvrage${r.dpgf.lignes_a_renseigner ? `, dont ${r.dpgf.lignes_a_renseigner} à renseigner (total partiel)` : ''}` : ''}. Récapitulatif par lot :`,
      noteUnitePlans(c) ? `\n${noteUnitePlans(c)}` : '',
      `\n${tableauChiffrageMaquette(r)}`,
      `\n**Classeur** : ${xlsx.nom} (${taille(xlsx.octets)}) — onglets « DPGF », « Récapitulatif par lot », « Constats ».`,
      `\n${MENTION_FIN}`,
    ].filter(Boolean).join('\n');
    const blocs: Bloc[] = [
      { type: 'texte', markdown: md.slice(0, 12_000), resume: `DPGF (barème, ±20 %) : ${eurHT(r.chiffrage.total_ht)} hors aléas, ${r.chiffrage.corps_etat.length} lots, classeur XLSX.`.slice(0, 280) },
      { type: 'liste_documents', titre: 'DPGF — fichier', documents: [docProjet(r, xlsx, 'DPGF (classeur Excel)', 'XLSX')] },
    ];
    return {
      blocs, artefacts: [artefact(xlsx)],
      donnees: { dpgf: { ...donneesChiffrage(r), fichiers: [{ format: 'XLSX', chemin: xlsx.chemin, octets: xlsx.octets }] } },
    } satisfies ResultatModule;
  };
}

/** Les trois exécutants (M12 enveloppés par `envelopper`, l'effet sur le bilan de CHIFFRAGE-1 quand il est allumé). */
export function executeursPlansMaquette(o: OptionsPlansMaquette, envelopper?: (ex: Executeur, code: 'M12a' | 'M12b') => Executeur): { M08: Executeur; M12a: Executeur; M12b: Executeur } {
  const a = executeurM12aMaquette(o), b = executeurM12bMaquette(o);
  return { M08: executeurM08Maquette(o), M12a: envelopper ? envelopper(a, 'M12a') : a, M12b: envelopper ? envelopper(b, 'M12b') : b };
}
