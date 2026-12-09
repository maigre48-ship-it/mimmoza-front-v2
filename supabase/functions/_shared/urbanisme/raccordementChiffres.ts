// supabase/functions/_shared/urbanisme/raccordementChiffres.ts
// =============================================================
// PARCOURS-INTEGRATION-2 — raccordement des VALEURS CHIFFRÉES LUES (URBA-CHIFFRES-1, chiffres.ts) à la mission :
// M03 → M06 (programme), M06 / moteur → contrôle du gabarit (`controlerGabarit`), pont → entrée `dossier-projet`.
//
// Module PUR (aucun réseau, aucune horloge). Tout ce qui est utilisé ici n'est appelé QUE si l'interrupteur
// COPILOT_URBA_CHIFFRES est allumé (ÉTEINT par défaut) : les appelants décident, ce module ne lit aucune variable.
// Règles d'Albé : une valeur n'existe que LUE (article, page) ; le code calcule ; jamais « conforme » ; urbanisme
// toujours « à vérifier par un professionnel ».
// =============================================================

import { VERSION_CHIFFRES, controlerGabarit, type ChiffresUrbanisme, type ControleGabarit, type GabaritProjet, type NonChiffre, type SourceChiffre } from './chiffres.ts';
import type { AlertesGabaritAffichees, BlocContraintesReglementaires } from '../conversation/blocs.ts';

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fr = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const m2 = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;

/** « Article UC 10, p. 28 » ; « référence non repérée » si ni article ni page. */
export function referenceDe(s: { article: string | null; page: number | null } | null | undefined): string {
  if (!s) return 'référence non repérée';
  return [s.article, s.page !== null ? `p. ${s.page}` : null].filter(Boolean).join(', ') || 'référence non repérée';
}

/**
 * Lecture SANS confiance d'un objet `chiffres` (données M03 stockées, sortie d'outil) : null si ce n'est pas un objet
 * de la version attendue. Les champs non conformes sont ramenés à null (jamais de valeur fabriquée).
 */
export function chiffresDeDonnees(v: unknown): ChiffresUrbanisme | null {
  const o = obj(v);
  if (o.version !== VERSION_CHIFFRES || !Array.isArray(o.non_chiffres)) return null;
  const champ = (k: string) => { const c = obj(o[k]); return Object.keys(c).length && (nb(c.valeur) !== null || (k === 'recul_limites_m' && c.valeur === null && typeof c.formule === 'string')) && Object.keys(obj(c.source)).length ? c : null; };
  return {
    ...(o as unknown as ChiffresUrbanisme),
    hauteur_max_m: champ('hauteur_max_m') as ChiffresUrbanisme['hauteur_max_m'],
    niveaux_max: champ('niveaux_max') as ChiffresUrbanisme['niveaux_max'],
    emprise_max_pct: champ('emprise_max_pct') as ChiffresUrbanisme['emprise_max_pct'],
    recul_voie_m: champ('recul_voie_m') as ChiffresUrbanisme['recul_voie_m'],
    recul_limites_m: champ('recul_limites_m') as ChiffresUrbanisme['recul_limites_m'],
    cos: champ('cos') as ChiffresUrbanisme['cos'],
    pleine_terre_pct: champ('pleine_terre_pct') as ChiffresUrbanisme['pleine_terre_pct'],
    non_chiffres: (o.non_chiffres as unknown[]).map(obj).filter((n) => typeof n.champ === 'string' && typeof n.raison === 'string') as unknown as NonChiffre[],
  };
}

/** Emprise plafond tirée du pourcentage LU × surface du terrain, arrondie au m² INFÉRIEUR (jamais au-dessus). */
export function empriseDepuisChiffres(c: ChiffresUrbanisme, surfaceTerrainM2: number | null): { emprise_m2: number; source: string } | null {
  const e = c.emprise_max_pct;
  if (!e || surfaceTerrainM2 === null || !(surfaceTerrainM2 > 0)) return null;
  const v = Math.floor((surfaceTerrainM2 * e.valeur) / 100 + 1e-9);
  return v > 0 ? { emprise_m2: v, source: `${m2(surfaceTerrainM2)} × ${fr(e.valeur)} % (emprise au sol, ${referenceDe(e.source)}), arrondi au m² inférieur` } : null;
}

/** Niveaux tirés des valeurs LUES (nombre de niveaux, sinon ⌊hauteur ÷ hauteur d'étage⌋ ; les deux : le plus petit). */
export interface NiveauxLus {
  readonly niveaux: number;
  readonly hauteur_m: number | null;
  /** Ce qui a été lu, tel que restitué (« 7 m à l'égout du toit ou à l'acrotère (Article UC 10, p. 28), soit 2 niveau(x) de 3 m »). */
  readonly lu: string;
  readonly references: readonly string[];
}
export function niveauxDepuisChiffres(c: ChiffresUrbanisme, hauteurEtageM: number): NiveauxLus | null {
  const h = c.hauteur_max_m, n = c.niveaux_max;
  const parH = h && hauteurEtageM > 0 ? Math.floor(h.valeur / hauteurEtageM + 1e-9) : null;
  const parN = n ? n.valeur : null;
  const candidats = [parH, parN].filter((x): x is number => x !== null && x >= 1);
  if (!candidats.length) return null;
  const niveaux = Math.min(...candidats);
  const morceaux: string[] = [];
  if (h) morceaux.push(`hauteur maximale ${fr(h.valeur)} m${h.mesure_citee ? ` (${h.mesure_citee})` : ''} (${referenceDe(h.source)})${parH !== null ? `, soit ${parH} niveau(x) de ${fr(hauteurEtageM)} m` : ''}`);
  if (n) morceaux.push(`${n.notation ?? `${n.valeur} niveaux`} (${referenceDe(n.source)})${n.attique || n.combles ? ' — attique ou combles non comptés' : ''}`);
  return {
    niveaux, hauteur_m: h?.valeur ?? null, lu: `${morceaux.join(' ; ')} → ${niveaux} niveau(x) retenu(s)`,
    references: [h ? referenceDe(h.source) : null, n ? referenceDe(n.source) : null].filter((x): x is string => !!x),
  };
}

/** Raison pour laquelle la hauteur n'est pas chiffrée (Lyon : « indiquée au document graphique ») ; null si chiffrée ou absente. */
export function hauteurNonChiffree(c: ChiffresUrbanisme): NonChiffre | null {
  if (c.hauteur_max_m || c.niveaux_max) return null;
  return c.non_chiffres.find((x) => x.champ === 'hauteur_max_m') ?? null;
}

/** Question posée à l'utilisateur quand la hauteur est dans `non_chiffres` (motif et référence lus). */
export function questionHauteurNonChiffree(n: NonChiffre): string {
  const ref = n.article || n.page !== null ? ` (${referenceDe(n)})` : '';
  return `Le règlement du PLU lu par Mimmoza ne chiffre pas la hauteur maximale — ${n.raison}${ref}. Quelle hauteur (en mètres) ou quel nombre de niveaux retenez-vous pour ce projet ?`;
}

// ── Gabarit du service moteur (tâche « dossier-projet », contrat DonneesDossierProjet du Studio) ─────────────

/** Reculs transmis au moteur (ceux que le Studio applique à l'implantation) ; null : non transmis. */
export interface ReculsTransmis { readonly voie_m?: number | null; readonly limites_m?: number | null }

/**
 * Gabarit rendu par le moteur (`donnees.dossierProjet.gabarit.volumes[0]` et `donnees.dossierProjet.maquette`), lu sans
 * confiance. Hauteur : MESURÉE sur la maquette (`maquette.hauteurM`), sinon hauteur indicative du volume. Emprise :
 * celle du volume, sinon longueur × largeur. Reculs : ceux transmis au moteur (le Studio implante avec eux) ; un recul
 * non transmis n'est pas supposé (le contrôle le dit « non contrôlé »).
 */
export function gabaritDepuisMoteur(resultat: unknown, o: { readonly surfaceTerrainM2: number | null; readonly reculs?: ReculsTransmis | null }): { gabarit: GabaritProjet; description: string } | null {
  const d = obj(obj(resultat).donnees);
  const dp = obj(d.dossierProjet);
  const vols = Array.isArray(obj(dp.gabarit).volumes) ? (obj(dp.gabarit).volumes as unknown[]).map(obj) : [];
  const v = vols[0];
  if (!v) return null;
  const niveaux = nb(v.niveaux) ?? (nb(v.etages) !== null ? nb(v.etages)! + 1 : null);
  const L = nb(v.longueurM), l = nb(v.largeurM);
  const emprise = nb(v.empriseM2) ?? (L !== null && l !== null ? Math.round(L * l * 100) / 100 : null);
  const hMesuree = nb(obj(dp.maquette).hauteurM) ?? nb(obj(d.maquette).hauteurM);
  const hInd = nb(v.hauteurIndicativeM);
  const H = hMesuree ?? hInd;
  if (niveaux === null && H === null && emprise === null) return null;
  const g: GabaritProjet = {
    ...(niveaux !== null ? { niveaux } : {}),
    ...(H !== null ? { hauteur_totale_m: H } : {}),
    ...(emprise !== null ? { emprise_m2: emprise } : {}),
    ...(o.surfaceTerrainM2 !== null && o.surfaceTerrainM2 > 0 ? { surface_terrain_m2: o.surfaceTerrainM2 } : {}),
    ...(nb(o.reculs?.limites_m) !== null ? { recul_limites_m: nb(o.reculs!.limites_m)! } : {}),
    ...(nb(o.reculs?.voie_m) !== null ? { recul_voie_m: nb(o.reculs!.voie_m)! } : {}),
    reference_hauteur: 'point_le_plus_haut',
  };
  const description = [
    niveaux !== null ? `R+${niveaux - 1}` : null,
    L !== null && l !== null ? `${fr(L)} × ${fr(l)} m` : null,
    H !== null ? `${fr(H)} m ${hMesuree !== null ? 'mesurés sur la maquette' : 'indicatifs'}` : null,
  ].filter(Boolean).join(', ');
  return { gabarit: g, description: `Gabarit du service moteur${description ? ` (${description})` : ''}` };
}

// ── Affichage ──────────────────────────────────────────────────────────────────

/** Alertes du contrôle → champ facultatif `alertesGabarit` du bloc « contraintes réglementaires ». */
export function alertesAffichees(c: ControleGabarit, objet: string): AlertesGabaritAffichees {
  return {
    objet: objet.slice(0, 200), message: c.message.slice(0, 600), mention: c.mention.slice(0, 400),
    alertes: c.alertes.slice(0, 12).map((a) => ({ champ: a.champ, nature: a.nature, message: a.message.slice(0, 600), reference: a.source ? referenceDe(a.source).slice(0, 200) : null })),
  };
}

/** Lignes Markdown du contrôle (dépassements d'abord). */
export function markdownControle(c: ControleGabarit, objet: string): string {
  const ordre = { depassement_a_verifier: 0, non_controle: 1, information: 2 } as const;
  const lib = { depassement_a_verifier: 'Dépassement à vérifier', non_controle: 'Non contrôlé', information: 'Information' } as const;
  const lignes = [...c.alertes].sort((a, b) => ordre[a.nature] - ordre[b.nature]).map((a) => `- **${lib[a.nature]}** — ${a.message}`);
  return [`**Contrôle — ${objet}, contre les valeurs LUES du règlement** : ${c.message}`, ...lignes, `_${c.mention}_`].join('\n');
}

/**
 * Bloc « contraintes réglementaires » réduit au contrôle du gabarit : en-tête (document, zone, date) repris du bloc de
 * M03, AUCUNE règle recopiée, statut « à vérifier par un professionnel ». null sans bloc M03 (rien n'est inventé).
 */
export function blocControleGabarit(blocM03: unknown, c: ControleGabarit, objet: string): BlocContraintesReglementaires | null {
  const b = obj(blocM03);
  if (b.type !== 'contraintes_reglementaires' || typeof b.document !== 'string' || typeof b.dateConsultation !== 'string') return null;
  return {
    type: 'contraintes_reglementaires', titre: `Contrôle du gabarit — ${objet}`.slice(0, 160),
    zone: typeof b.zone === 'string' ? b.zone : null, document: b.document, statutGlobal: 'a_verifier_professionnel',
    messageStatut: c.message.slice(0, 600), regles: [], risques: [], nonResolues: [], dateConsultation: b.dateConsultation,
    alertesGabarit: alertesAffichees(c, objet),
  };
}

/** Contrôle d'un gabarit (ré-export : un seul point d'entrée pour la mission et le pont). */
export function controlerAvecChiffres(c: ChiffresUrbanisme, g: GabaritProjet): ControleGabarit {
  return controlerGabarit(c, g);
}

/** Source lisible d'une valeur lue (pour les traces du pont). */
export const sourceLisible = (s: SourceChiffre): string => `${s.document} — ${referenceDe(s)}`;
