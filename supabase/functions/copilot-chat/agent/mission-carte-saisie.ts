// supabase/functions/copilot-chat/agent/mission-carte-saisie.ts
// =============================================================================
// BANQUE-DECLENCHEMENT-1, phase 2 — essai réel du 09/12/2026 (08:18 UTC, Saint-Cloud, 8 modules dont M17) :
//   1. M13 « aucune vente d'appartement NEUF » (3 VEFA à 2 km sur 24 mois, moins de 5) → remboursé, M17 annulé.
//      Décision d'Albé « élargir puis demander » : paliers 2 km / 24 mois → 5 km / 36 mois → commune entière / 60 mois,
//      seuil = celui de l'étude de marché (5 ventes : SEUILS.mediane d'etudeMarche.ts, = MIN_VENTES_NEUF de
//      banque-marche-neuf-1) ; toujours insuffisant → la mission ATTEND le prix de vente HT au m² de l'utilisateur
//      (M13 et M17 non démarrés, rien de débité ni de remboursé), puis reprend M13 et M17. Jamais de prix inventé, ni
//      de coefficient « ancien + prime ».
//   2. Parcelle de 37 082 m² DÉJÀ BÂTIE (résidence) : M06 a sorti 813 logements comme sur un terrain nu, repris par la
//      brochure. Décision : lire le bâti existant (vue v_parcelles_constructibilite = cadastre_parcelles ×
//      cadastre_batiments), marquer M06 « terrain bâti — plafond théorique », ne pas produire la brochure avec ce
//      nombre, et dire dans le chat « terrain déjà construit : précisez le projet ».
// Module pur (sauf les lectures injectées) ; testé dans banque-declenchement-1-phase2.test.ts.
// =============================================================================

import type { BlocEtudeMarche } from '../../_shared/conversation/blocs.ts';
import { PanneModule, SaisieRequise, type Executeur, type Prealable } from '../../_shared/mission-carte/execution.ts';
import { composantsDeSortie } from './reponse-blocs.ts';
import { normaliser } from './intention-mission.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const m2 = (v: number) => `${Math.round(v).toLocaleString('fr-FR').replace(/ | /g, ' ')} m²`;

// ── 1. Prix du neuf : élargir puis demander ──────────────────────────────────

/**
 * Minimum de ventes en VEFA pour retenir une médiane du neuf : celui de l'étude de marché (SEUILS.mediane = 5 du moteur
 * etudeMarche.ts, qui ne publie aucune médiane en dessous) et de banque-marche-neuf-1 (MIN_VENTES_NEUF = 5). Testé égal.
 */
export const MIN_VENTES_NEUF_MISSION = 5;

/** Paliers d'élargissement décidés par Albé (09/12). Le premier est celui de l'étude M05 (défaut de get_dvf_comparables). */
export const PALIERS_NEUF: readonly { readonly rayon_m: number | null; readonly horizon_months: number; readonly libelle: string }[] = [
  { rayon_m: 2000, horizon_months: 24, libelle: '2 km, 24 mois' },
  { rayon_m: 5000, horizon_months: 36, libelle: '5 km, 36 mois' },
  // dvf-comparables-v1 ne lit que les ventes de la commune du bien : un rayon de 50 km revient à la commune entière.
  { rayon_m: 50000, horizon_months: 60, libelle: 'commune entière, 60 mois' },
];

export const CHAMP_PRIX_SAISI = 'prix_vente_neuf_ht_m2';

export interface PrixNeufRetenu {
  readonly prixEurM2: number;
  readonly base: 'TTC' | 'HT';
  readonly provenance: 'etude' | 'utilisateur';
  readonly source: string;
  readonly ventes: number | null;
  readonly perimetre: string;
}

/** Neuf (appartements) d'un bloc d'étude : médiane publiée et nombre de ventes (0 si absent). Jamais l'ancien. */
export function neufDuBloc(b: BlocEtudeMarche): { mediane: number | null; ref: string | null; ventes: number } {
  const s = (b.segments ?? []).find((x) => x.segment === 'neuf' && x.typeBien === 'Appartement');
  const ventes = s?.transactions ?? 0;
  const mediane = s?.mediane && ventes >= MIN_VENTES_NEUF_MISSION ? s.mediane.valeur : null;
  return { mediane, ref: s?.mediane?.ref ?? null, ventes };
}

/** Ventes neuves comptées au niveau du segment « neuf » tous types (information seulement, jamais substitué). */
function ventesNeufToutes(b: BlocEtudeMarche): number {
  return (b.segments ?? []).find((x) => x.segment === 'neuf' && !x.typeBien)?.transactions ?? 0;
}

export interface OptionsPrealableM13 {
  /** Appel d'un outil du chat (get_dvf_comparables), avec l'identité du tour. */
  readonly appeler: (nom: string, input: Record<string, unknown>) => Promise<{ status: string; message?: string; data?: Record<string, unknown> }>;
}

/**
 * Préalable de M13 (exécuté AVANT le démarrage : aucun effet de facturation) : prix de vente du neuf.
 *  1. réponse de l'utilisateur à la question (reprise) : prix HT saisi ;
 *  2. étude M05 de la mission (2 km, 24 mois) si ≥ 5 ventes d'appartements neufs ;
 *  3. paliers 5 km / 36 mois puis commune entière / 60 mois (get_dvf_comparables) ;
 *  4. sinon SaisieRequise : la mission attend le prix (M13 et ses dépendants non démarrés).
 */
export function prealableM13(o: OptionsPrealableM13): Prealable {
  return async (c) => {
    const saisi = nb(c.saisies[CHAMP_PRIX_SAISI]);
    if (saisi !== null && saisi > 0) {
      return { prix: { prixEurM2: saisi, base: 'HT', provenance: 'utilisateur', source: 'prix de vente HT au m² SHAB saisi par l’utilisateur (logements neufs)', ventes: null, perimetre: 'saisie' } satisfies PrixNeufRetenu };
    }
    const f = obj(c.livres.get('M01')?.donnees);
    const idu = typeof f.idu === 'string' ? f.idu : null;
    if (!idu) throw new PanneModule('parcelle non identifiée');
    const lieu = { parcel_id: idu, ...(nb(f.lat) !== null && nb(f.lng) !== null ? { lat: f.lat, lng: f.lng } : {}), ...(typeof f.code_insee === 'string' ? { code_insee: f.code_insee } : {}) };
    const constats: string[] = [];
    const m05 = c.livres.get('M05')?.blocs.find((b): b is BlocEtudeMarche => b.type === 'etude_marche');
    for (const [i, palier] of PALIERS_NEUF.entries()) {
      let bloc: BlocEtudeMarche | undefined;
      if (i === 0 && m05) bloc = m05;
      else {
        const s = await o.appeler('get_dvf_comparables', { ...lieu, rayon_m: palier.rayon_m, horizon_months: palier.horizon_months });
        if (s.status !== 'ok') { constats.push(`${palier.libelle} : étude indisponible`); continue; }
        bloc = composantsDeSortie('get_dvf_comparables', s as never).find((b): b is BlocEtudeMarche => b.type === 'etude_marche');
      }
      if (!bloc) { constats.push(`${palier.libelle} : aucune étude exploitable`); continue; }
      const n = neufDuBloc(bloc);
      if (n.mediane !== null) {
        return {
          prix: {
            prixEurM2: n.mediane, base: 'TTC', provenance: 'etude', ventes: n.ventes, perimetre: palier.libelle,
            source: `médiane DVF des ventes d’appartements neufs (VEFA), ${palier.libelle}, ${n.ventes} ventes${i > 0 ? ' — périmètre élargi faute de ventes plus proches' : ''}${n.ref ? ` (${n.ref.slice(0, 100)})` : ''}`,
          } satisfies PrixNeufRetenu,
          constats,
        };
      }
      const toutes = ventesNeufToutes(bloc);
      constats.push(`${palier.libelle} : ${n.ventes} vente(s) d’appartements neufs${toutes > n.ventes ? ` (${toutes} VEFA tous types)` : ''}`);
    }
    throw new SaisieRequise({
      code: c.ligne.code, champ: CHAMP_PRIX_SAISI,
      question: 'Quel est votre prix de vente HT au m² habitable (logements neufs) pour ce projet ?',
      explication: `Le bilan promoteur a besoin d’un prix de vente du NEUF. Les ventes en VEFA publiées par DVF sont trop peu nombreuses autour du terrain (minimum ${MIN_VENTES_NEUF_MISSION} ventes, seuil de l’étude de marché) : ${constats.join(' ; ')}. Aucun prix n’est estimé à partir de l’ancien. Répondez dans le chat, par exemple « 7 500 € HT/m² » : le bilan, puis le dossier banque, reprendront avec votre prix.`,
    });
  };
}

/**
 * Prix saisi dans un message (« 7 500 € HT/m² », « 7500 €/m2 HT », « 7 500 euros HT le m² ») : nombre de 1 000 à
 * 50 000 suivi d'une mention d'euros ou de m². null si aucun prix, ou si l'utilisateur écrit TTC (la question demande
 * un prix HT : aucune conversion implicite).
 */
export function lirePrixSaisi(message: string | null | undefined): number | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message).replace(/(\d)[\s.](?=\d{3}\b)/g, '$1');
  if (/\bttc\b/.test(t)) return null;
  const m = /\b(\d{4,5})(?:,\d{1,2})?\s*(?:€|eur\b|euros?\b|e\/m|\/ ?m(?:2|²)|ht\b)/.exec(t);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 1000 && v <= 50000 ? v : null;
}

/**
 * Réponse à la question d'une mission en attente : le message de Mimmo précédent posait la question du prix HT
 * (texte du récapitulatif) et ce message donne un prix. La mission en attente est vérifiée en base à l'exécution.
 */
export function repriseDuTour(p: { message: string; texteAssistantPrecedent: string; outilsDisponibles: readonly string[]; lire: (k: string) => string | undefined }): { prixHtM2: number } | null {
  if (p.lire('COPILOT_MISSION_CARTE') !== 'actif' || !p.outilsDisponibles.includes('mission_carte')) return null;
  const avant = normaliser(p.texteAssistantPrecedent);
  if (!/prix de vente/.test(avant) || !/\bht\b/.test(avant) || !/\bm(?:2|²)/.test(avant)) return null;
  const prix = lirePrixSaisi(p.message);
  return prix === null ? null : { prixHtM2: prix };
}

// ── 2. Terrain déjà bâti ─────────────────────────────────────────────────────

export interface BatiParcelle {
  readonly surfaceParcelleM2: number | null;
  readonly empriseBatieM2: number;
  readonly tauxOccupation: number | null;
  readonly source: string;
}

/**
 * Seuil « terrain bâti » (choisi prudemment) : emprise ≥ 200 m², ou ≥ 10 % de la parcelle dès 20 m². 20 m² = emprise
 * en dessous de laquelle une construction nouvelle relève d'une simple déclaration préalable (code de l'urbanisme,
 * art. R*421-9) : abri, annexe, et les recouvrements de bord de parcelle des contours cadastraux. 10 % : un pavillon de
 * 80 m² sur 800 m² compte ; 200 m² : un immeuble sur une grande unité foncière compte même sous 10 %.
 */
export const SEUIL_BATI_M2 = 200;
export const SEUIL_BATI_TAUX = 0.10;
export const SEUIL_BATI_MIN_M2 = 20;
export function terrainBati(b: BatiParcelle | null): boolean {
  if (!b) return false;
  return b.empriseBatieM2 >= SEUIL_BATI_M2 || (b.empriseBatieM2 >= SEUIL_BATI_MIN_M2 && (b.tauxOccupation ?? 0) >= SEUIL_BATI_TAUX);
}

export const SOURCE_BATI = 'cadastre (DGFiP), bâti cadastral croisé avec la parcelle (vue v_parcelles_constructibilite)';

/** Lecture du bâti de la parcelle (client service_role) ; null si la parcelle n'est pas dans la base ou en cas d'erreur. */
export async function lireBatiParcelle(db: { from(t: string): any }, idu: string): Promise<BatiParcelle | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const { data, error } = await db.from('v_parcelles_constructibilite').select('surface_parcelle_m2, surface_batie_m2, taux_occupation_sol').eq('parcelle_id', idu).maybeSingle();
    if (error || !data) return null;
    const d = data as Obj;
    const emprise = nb(Number(d.surface_batie_m2));
    if (emprise === null) return null;
    return { surfaceParcelleM2: nb(Number(d.surface_parcelle_m2)), empriseBatieM2: emprise, tauxOccupation: nb(Number(d.taux_occupation_sol)), source: SOURCE_BATI };
  } catch {
    return null;
  }
}

/** Ligne du livrable M01 sur le bâti existant. */
export function ligneBati(b: BatiParcelle | null): string {
  if (!b) return '- Bâti existant : non vérifié (parcelle absente de la base cadastrale du bâti)';
  const taux = b.tauxOccupation !== null ? ` (${String(Math.round(b.tauxOccupation * 1000) / 10).replace('.', ',')} % de la parcelle)` : '';
  return `- Bâti existant : ${b.empriseBatieM2 > 0 ? `emprise bâtie ${m2(b.empriseBatieM2)}${taux}${terrainBati(b) ? ' — **terrain déjà construit**' : ''}` : 'aucun bâtiment cadastré sur la parcelle'}`;
}

export const TEXTE_TERRAIN_BATI = 'Terrain déjà construit : précisez le projet (démolition, surélévation, extension, réhabilitation…). Le programme affiché est un plafond théorique, pas un projet.';

/** M18 sur un terrain bâti : pas de brochure tirée du plafond théorique tant que le programme n'est pas confirmé. */
export function brochureSurTerrainBati(original: Executeur): Executeur {
  return (c) => {
    if (obj(c.livres.get('M06')?.donnees).terrain_bati === true) {
      return Promise.reject(new PanneModule('terrain déjà construit : aucune brochure n’annonce un nombre de logements tiré du plafond théorique tant que le programme (démolition, surélévation, extension…) n’est pas confirmé'));
    }
    return original(c);
  };
}

// ── Câblage du tour (index.ts) ───────────────────────────────────────────────

/** Clé du contexte du tour posée par index.ts (jamais persistée, jamais l'entrée du modèle) ; lue par mission-carte.ts. */
export const CLE_REPRISE_MISSION = 'mission_carte_reprise';

/** Consigne du tour de reprise (partie variable du prompt : aucun golden concerné). */
export function consigneRepriseMission(r: { prixHtM2: number }): string {
  return [
    '# RÉPONSE À UNE MISSION EN ATTENTE (détectée par le serveur)',
    `L’utilisateur répond à la question de la mission à la carte en attente (prix de vente du neuf : ${r.prixHtM2} € HT/m² SHAB, lu dans son message). ` +
      'Appelle `mission_carte` avec operation « valider » : le serveur reprend la mission avec ce prix (bilan, puis dossier banque).',
    '- Ne recalcule rien et n’annonce aucun montant qui ne vient pas de l’outil.',
  ].join('\n');
}
