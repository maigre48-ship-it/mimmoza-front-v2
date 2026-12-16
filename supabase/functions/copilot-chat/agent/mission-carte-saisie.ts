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

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { BlocEtudeMarche } from '../../_shared/conversation/blocs.ts';
import { PanneModule, SaisieRequise, type Executeur, type Prealable } from '../../_shared/mission-carte/execution.ts';
import { composantsDeSortie } from './reponse-blocs.ts';
import { normaliser } from './intention-mission.ts';
import { lireAction } from '../../_shared/conversation/blocs.ts';
import { DEFAUTS_PROGRAMME, entreesDepuisProgramme } from '../../_shared/finance/bilan/programme.ts';
// PARCOURS-MISSION-1 (PC-B, décision D-1 d'Albé du 09/12) : repère départemental du neuf ECLN (SDES), repris de banque-ecln-1.
import { referenceEcln } from '../../_shared/marche/ecln.ts';
// PARCOURS-MISSION-1 (PC-C, décision D-2) : même hauteur d'étage supposée que l'enveloppe constructible (3 m).
import { HAUTEUR_ETAGE_M } from '../../_shared/urbanisme/hauteurEtage.ts';
// PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES) : valeurs chiffrées LUES transmises par M03.
import { chiffresDeDonnees, empriseDepuisChiffres, hauteurNonChiffree, niveauxDepuisChiffres, questionHauteurNonChiffree } from '../../_shared/urbanisme/raccordementChiffres.ts';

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
  /** PARCOURS-MISSION-1 : `ecln` = moyenne départementale ECLN (SDES), repli quand DVF n'a pas assez de ventes en VEFA. */
  readonly provenance: 'etude' | 'utilisateur' | 'ecln';
  readonly source: string;
  readonly ventes: number | null;
  readonly perimetre: string;
  /** ECLN : libellé court affiché (« moyenne départementale ECLN 2026-T3 »). */
  readonly libelle?: string;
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
  /**
   * PARCOURS-MISSION-1 (PC-B, D-1) : après les paliers DVF, repli sur la moyenne départementale ECLN (SDES) des
   * appartements neufs réservés, présentée comme telle. Absent ou faux : comportement de banque-declenchement-1 (la
   * mission attend le prix). Branché en production par `dependancesReelles` (interrupteur COPILOT_MISSION_REPLI_ECLN).
   */
  readonly repliEcln?: boolean;
}

/** Libellé court du repère ECLN dans le bilan et le dossier (« moyenne départementale ECLN 2026-T3 »). */
export const libelleEcln = (trimestre: string) => `moyenne départementale ECLN ${trimestre}`;

/**
 * Préalable de M13 (exécuté AVANT le démarrage : aucun effet de facturation) : prix de vente du neuf.
 *  1. prix HT saisi par l'utilisateur (au configurateur, ou en réponse à la question de la mission) ;
 *  2. étude M05 de la mission (2 km, 24 mois) si ≥ 5 ventes d'appartements neufs ;
 *  3. paliers 5 km / 36 mois puis commune entière / 60 mois (get_dvf_comparables) ;
 *  4. (PARCOURS-MISSION-1, si `repliEcln`) moyenne départementale ECLN des appartements neufs, si le SDES la publie ;
 *  5. sinon SaisieRequise : la mission attend le prix (M13 et ses dépendants non démarrés).
 */
export function prealableM13(o: OptionsPrealableM13): Prealable {
  return async (c) => {
    // Phase 3 (décision d'Albé) : terrain déjà bâti → aucun bilan sur le plafond théorique tant que le projet n'est pas
    // confirmé (démolition-reconstruction, surélévation, extension, programme saisi). M17, qui dépend de M13, attend aussi.
    const m06 = obj(c.livres.get('M06')?.donnees);
    if (m06.terrain_bati === true && m06.programme_confirme !== true) {
      const incomplet = typeof c.saisies[CHAMP_PROJET_BATI] === 'string' ? String(c.saisies[CHAMP_PROJET_BATI]) : null;
      throw new SaisieRequise({ code: c.ligne.code, champ: CHAMP_PROJET_BATI, question: QUESTION_PROJET_BATI, explication: explicationProjetBati(incomplet) });
    }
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
    // PARCOURS-MISSION-1 (PC-B, D-1) : repli sur la moyenne départementale ECLN (SDES) des appartements neufs réservés.
    // Valeur PUBLIÉE seulement (secret statistique, aucune réservation, DOM : rien, jamais estimé) ; TTC hors parking.
    if (o.repliEcln) {
      const ref = referenceEcln(typeof f.code_insee === 'string' ? f.code_insee : idu.slice(0, 5), 'Appartement');
      if (ref.statut === 'disponible' && ref.valeurEurM2 !== null && ref.valeurEurM2 > 0) {
        const dep = ref.departement ? `${ref.departement.libelle ?? 'département'} (${ref.departement.code})` : 'département';
        return {
          prix: {
            prixEurM2: ref.valeurEurM2, base: 'TTC', provenance: 'ecln', ventes: ref.reservations, perimetre: `département ${ref.departement?.code ?? '?'}`,
            libelle: libelleEcln(ref.trimestre ?? "trimestre non publié"),
            source: `${libelleEcln(ref.trimestre ?? "trimestre non publié")} (SDES) — appartements neufs réservés, ${dep} : prix moyen ${Math.round(ref.valeurEurM2)} €/m² TTC hors parking, ${ref.reservations ?? '?'} réservation(s)${ref.indicatif ? ', indicatif' : ''} ; repère départemental faute de ventes en VEFA autour du terrain (${constats.join(' ; ')}), moins précis que des ventes proches — ${ref.source}`,
          } satisfies PrixNeufRetenu,
          constats: [...constats, ref.texte],
        };
      }
      constats.push(ref.texte);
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
export function consigneRepriseMission(r: ReponseMission): string {
  return [
    '# RÉPONSE À UNE MISSION EN ATTENTE (détectée par le serveur)',
    `L’utilisateur répond à la question de la mission à la carte en attente (${r.champ === CHAMP_PRIX_SAISI ? 'prix de vente HT du neuf' : r.champ === CHAMP_HAUTEUR_SAISIE ? 'hauteur ou nombre de niveaux du projet' : r.champ === CHAMP_REGLES_DECLAREES ? 'hauteur ou niveaux et emprise maximale déclarées (ou « je ne sais pas »)' : r.champ === CHAMP_PRIX_BAILLEUR ? 'prix de vente HT payé par le bailleur social (ou « je ne sais pas »)' : 'précision du projet sur un terrain déjà bâti'}, ${r.origine === 'carte' ? 'saisie sur la carte' : 'dans son message'}). ` +
      `Appelle \`mission_carte\` avec operation « valider » : le serveur lit la réponse et reprend la mission (${r.champ === CHAMP_HAUTEUR_SAISIE || r.champ === CHAMP_REGLES_DECLAREES ? 'programme, bilan, puis documents' : 'bilan, puis dossier banque'}).`,
    '- Ne recalcule rien et n’annonce aucun montant qui ne vient pas de l’outil.',
  ].join('\n');
}


// ── Phase 3 : terrain bâti — projet confirmé par l'utilisateur ───────────────────────────────────────────────

export const CHAMP_PROJET_BATI = 'projet_terrain_bati';
export const QUESTION_PROJET_BATI = 'Le terrain est déjà construit : précisez le projet — démolition-reconstruction, surélévation, extension, ou programme (nombre de logements ou surface de plancher) ?';
const explicationProjetBati = (incomplet: string | null) =>
  `${TEXTE_TERRAIN_BATI} Le bilan et le dossier banque ne partent pas de ce plafond : rien n’est débité pour eux tant que le projet n’est pas confirmé. ` +
  (incomplet === 'surelevation' || incomplet === 'extension'
    ? `Pour une ${incomplet === 'surelevation' ? 'surélévation' : 'extension'}, indiquez la surface de plancher créée (ex. « surélévation de 600 m² de SDP ») ou le nombre de logements créés.`
    : 'Répondez par exemple « démolition-reconstruction », « surélévation de 600 m² de SDP », « extension de 300 m² » ou « 40 logements ».');

export type ProjetBati =
  | { readonly type: 'demolition_reconstruction' }
  // MIXITE-SUITE-2 : 'rehabilitation' / 'construction_neuve' rendus SEULEMENT par lireProjetBatiMixite (COPILOT_URBA_MIXITE allumé).
  | { readonly type: 'surelevation' | 'extension' | 'programme' | 'rehabilitation' | 'construction_neuve'; readonly sdpM2: number | null; readonly logements: number | null };

/**
 * Précision du projet lue dans une réponse. null : rien de reconnu. Une surélévation ou une extension sans surface ni
 * nombre de logements est rendue telle quelle (sdpM2 et logements null) : la question est reposée, plus précise.
 */
export function lireProjetBati(message: string | null | undefined): ProjetBati | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message).replace(/(\d)[\s.](?=\d{3}\b)/g, '$1');
  const sdpM = /\b(\d{2,6})\s*(?:m2|m²|metres? carres?)(?:\s*(?:de\s*)?(?:sdp|surface de plancher|de plancher|shon))?/.exec(t);
  const logM = /\b(\d{1,4})\s*(?:logements?|appartements?|lots?)\b/.exec(t);
  const sdpM2 = sdpM ? Number(sdpM[1]) : null;
  const logements = logM ? Number(logM[1]) : null;
  if (/\bdemoli\w*/.test(t)) return { type: 'demolition_reconstruction' };
  if (/\bsurelev\w*/.test(t)) return { type: 'surelevation', sdpM2, logements };
  if (/\b(?:extension|agrandi\w*|extend\w*)\b/.test(t)) return { type: 'extension', sdpM2, logements };
  if (sdpM2 !== null || logements !== null) return { type: 'programme', sdpM2, logements };
  return null;
}

/** SDP retenue pour le projet confirmé ; null si la réponse est incomplète (surélévation / extension sans chiffre). */
export function sdpDuProjet(p: ProjetBati, sdpPlafond: number | null): number | null {
  if (p.type === 'demolition_reconstruction') return sdpPlafond;
  if (p.sdpM2 !== null && p.sdpM2 > 0) return p.sdpM2;
  if (p.logements !== null && p.logements > 0) {
    // Même moteur et mêmes défauts que M06 : SHAB = logements × surface moyenne ; SDP = SHAB ÷ ratio SHAB / SDP.
    return Math.ceil((p.logements * DEFAUTS_PROGRAMME.surfaceMoyenneLogementM2.valeur) / DEFAUTS_PROGRAMME.ratioShabSdp.valeur);
  }
  // MIXITE-SUITE-2 : construction neuve sans chiffre = programme du plafond (comme la démolition-reconstruction).
  if (p.type === 'construction_neuve') return sdpPlafond;
  return null;
}

const LIBELLE_PROJET: Readonly<Record<ProjetBati['type'], string>> = {
  demolition_reconstruction: 'démolition-reconstruction (coût de démolition NON compté au bilan)',
  surelevation: 'surélévation (surface créée seulement)', extension: 'extension (surface créée seulement)', programme: 'programme saisi',
  // MIXITE-SUITE-2 (COPILOT_URBA_MIXITE allumé seulement).
  rehabilitation: 'réhabilitation du bâtiment existant (surface réhabilitée)', construction_neuve: 'construction neuve',
};

// ── MIXITE-SUITE-2 : « réhabilitation / construction neuve » dans la question du terrain bâti (M13) ─────────────
// Interrupteur COPILOT_URBA_MIXITE (ÉTEINT : jamais posé ni lu, lireProjetBati d'avant). Posé par prealableMixiteM13
// quand la règle de mixité LUE par M03 a un cas de réhabilitation ET que M06 voit un terrain déjà bâti.

export const QUESTION_PROJET_BATI_MIXITE = 'Le terrain est déjà construit : précisez le projet — réhabilitation du bâtiment existant (avec la surface de plancher ou le nombre de logements), construction neuve, démolition-reconstruction, surélévation, extension, ou programme (nombre de logements ou surface de plancher) ?';
export const EXEMPLE_PROJET_BATI_MIXITE = '« réhabilitation de 600 m² de SDP », « réhabilitation en 8 logements », « construction neuve », « démolition-reconstruction », « 40 logements »';
const RE_REHAB = /\b(?:rehabilit\w*|transformation d\w* (?:batiment|immeuble|bati)\w*(?: existant\w*)?)/;
const RE_NEUVE = /\b(?:construction (?:neuve|nouvelle)|constructions? neuves?|construire (?:du )?neuf|batiment neuf|immeuble neuf)\b|^(?:du )?neu(?:f|ve)\.?$/;
const nie = (t: string, i: number) => /\b(?:pas|ni|sans|non|aucune?|plutot que)\b[^.!?]{0,15}$/.test(t.slice(Math.max(0, i - 25), i));

/**
 * MIXITE-SUITE-2 — réponse à la question du terrain bâti, avec « réhabilitation » et « construction neuve » en plus.
 * Une réhabilitation niée (« pas une réhabilitation ») ne compte pas ; les deux dites à la fois : null (question
 * reposée). Sinon : lecture d'avant (lireProjetBati). Pure.
 */
export function lireProjetBatiMixite(message: string | null | undefined): ProjetBati | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message);
  const r = RE_REHAB.exec(t);
  const rehab = !!r && !nie(t, r.index);
  const n = RE_NEUVE.exec(t);
  const neuve = !!n && !nie(t, n.index);
  if (rehab && neuve) return null;
  if (!rehab && !neuve) return lireProjetBati(message);
  const chiffres = lireProjetBati(message);
  const sdpM2 = chiffres && 'sdpM2' in chiffres ? chiffres.sdpM2 : null;
  const logements = chiffres && 'logements' in chiffres ? chiffres.logements : null;
  return { type: rehab ? 'rehabilitation' : 'construction_neuve', sdpM2, logements };
}

/**
 * Résultat M06 remplacé par le programme CONFIRMÉ (reprise) : SDP du projet, SHAB et logements par le MÊME moteur que
 * M06 (cohérence vérifiée par M17). null si la réponse ne suffit pas.
 */
export function programmeConfirme<R extends { readonly blocs: readonly unknown[]; readonly artefacts: readonly string[]; readonly donnees?: Readonly<Record<string, unknown>> }>(m06: R, projet: ProjetBati): R | null {
  const d = obj(m06.donnees);
  const sdp = sdpDuProjet(projet, nb(d.sdp_m2));
  if (sdp === null || sdp <= 0) return null;
  const p = entreesDepuisProgramme({ sdpM2: sdp, foncierEur: null }).programme;
  return { ...m06, donnees: { ...d, sdp_m2: p.sdp_m2, shab_m2: p.shab_m2, logements: p.logements, programme_confirme: true, projet: projet.type, projet_libelle: LIBELLE_PROJET[projet.type] } };
}

// ── Phase 3 : réponse déterministe (carte ou chat) ───────────────────────────────────────────────────────────

/** Réponse attendue par une mission en attente, lue côté serveur. `valeur` null : réponse illisible (question reposée). */
export interface ReponseMission {
  readonly champ: string;
  readonly valeur: number | ProjetBati | HauteurSaisie | ReglesDeclarees | PrixBailleurSaisi | null;
  readonly origine: 'carte' | 'chat';
  /** Identifiant de la mission visée par la carte (cle_mission) ; absent pour une réponse dans le chat. */
  readonly missionCle?: string;
  /** M06-NIVEAUX-1 : question en attente quand c'est celle de l'emprise seule (pour la reposer telle quelle). */
  readonly question?: string;
}

/** Valeur d'un champ lue dans un texte. */
export function valeurDuChamp(champ: string, texte: string): number | ProjetBati | HauteurSaisie | ReglesDeclarees | PrixBailleurSaisi | null {
  if (champ === CHAMP_PRIX_SAISI) {
    const v = lirePrixSaisi(texte) ?? (/^\s*\d[\d\s.]*(?:,\d+)?\s*$/.test(texte) && !/ttc/i.test(texte) ? Number(texte.replace(/[\s.]/g, '').replace(',', '.')) : null);
    return v !== null && v >= 1000 && v <= 50000 ? Math.round(v) : null;
  }
  // MIXITE-SUITE-2 : « réhabilitation / construction neuve » lus seulement interrupteur COPILOT_URBA_MIXITE allumé.
  if (champ === CHAMP_PROJET_BATI) return urbaMixiteSaisieActive() ? lireProjetBatiMixite(texte) : lireProjetBati(texte);
  if (champ === CHAMP_HAUTEUR_SAISIE) return lireHauteurSaisie(texte);
  // MIXITE-SUITE-1 : champ posé seulement interrupteur COPILOT_URBA_MIXITE allumé (unité exigée, TTC refusé).
  if (champ === CHAMP_PRIX_BAILLEUR) return lirePrixBailleur(texte);
  // MISSION-M06-1 : champ posé seulement interrupteur COPILOT_MISSION_M06_QUESTION allumé.
  // M06-NIVEAUX-1 : emprise seule (hauteur déjà lue par Mimmoza), seulement si COPILOT_MISSION_M06_QUESTION ET
  // COPILOT_URBA_CHIFFRES sont allumés ; sinon, lecture d'avant (hauteur ET emprise, ou « je ne sais pas »).
  if (champ === CHAMP_REGLES_DECLAREES) return lireReglesDeclarees(texte) ?? (empriseSeuleActive() ? lireEmpriseSeule(texte) : null);
  return null;
}

/** Réponse saisie sur la carte (action `repondre_mission` du message reçu). null si le message n'en porte pas. */
export function reponseDeLaCarte(message: string): ReponseMission | null {
  if (typeof message !== 'string' || !message.includes('```mimmoza-action')) return null;
  const { action } = lireAction(message);
  if (!action || action.action !== 'repondre_mission' || action.objet.type !== 'mission') return null;
  const champ = action.contexte?.champ;
  const brut = action.contexte?.valeur;
  if (typeof champ !== 'string' || (brut !== null && brut !== undefined && typeof brut !== 'string' && typeof brut !== 'number')) return null;
  return { champ, valeur: brut === null || brut === undefined ? null : valeurDuChamp(champ, String(brut)), origine: 'carte', missionCle: action.objet.id };
}

/** Mission à la carte de l'utilisateur en attente de réponse : la donnée attendue (lecture seule). null sinon. */
export async function lireAttenteMission(db: { from(t: string): any }, userId: string | null): Promise<{ champ: string; question?: string } | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!userId) return null;
  try {
    const { data, error } = await db.from('agent_missions').select('etat').eq('user_id', userId).eq('type', 'mission_carte')
      .eq('statut', 'attente_utilisateur').order('cree_le', { ascending: false }).limit(1);
    if (error || !Array.isArray(data) || !data.length) return null;
    const saisie = obj(obj(obj((data[0] as Obj).etat).mission_carte_reprise).saisie);
    const champ = saisie.champ;
    // M06-NIVEAUX-1 : la question n'est rendue que si c'est celle de l'emprise seule (sinon : objet d'avant).
    return typeof champ === 'string' ? { champ, ...(estQuestionEmpriseM06(saisie.question) ? { question: saisie.question as string } : {}) } : null;
  } catch {
    return null;
  }
}

/**
 * Point d'entrée d'index.ts (phase 3, DÉTERMINISTE) : réponse à une mission en attente.
 *  · carte : action `repondre_mission` du message → toujours retenue (la mission est vérifiée en base par l'outil) ;
 *  · chat : le message contient un prix ou une précision de projet ET une mission de l'utilisateur attend EN BASE ce
 *    champ-là (lecture faite seulement dans ce cas). Plus aucune déduction depuis le texte précédent de Mimmo.
 * null si l'interrupteur est éteint ou si l'outil n'est pas offert.
 */
export async function repriseDuTour(p: {
  message: string; outilsDisponibles: readonly string[]; lire: (k: string) => string | undefined;
  lireAttente: () => Promise<{ champ: string; question?: string } | null>;
}): Promise<ReponseMission | null> {
  if (valeurInterrupteur(p.lire, 'COPILOT_MISSION_CARTE') !== 'actif' || !p.outilsDisponibles.includes('mission_carte')) return null;
  const carte = reponseDeLaCarte(p.message);
  if (carte) return carte;
  if (p.message.includes('```mimmoza-')) return null;
  const prix = lirePrixSaisi(p.message);
  // MIXITE-SUITE-2 (COPILOT_URBA_MIXITE, éteint : lecture d'avant) : « réhabilitation / construction neuve » en plus.
  const projet = urbaMixiteSaisieActive(p.lire) ? lireProjetBatiMixite(p.message) : lireProjetBati(p.message);
  // PARCOURS-MISSION-1 (PC-C) : hauteur ou nombre de niveaux (« 12 m », « 4 niveaux », « R+3 »).
  const hauteur = lireHauteurSaisie(p.message);
  // MISSION-M06-1 (COPILOT_MISSION_M06_QUESTION, éteint : null, comportement d'avant) : hauteur ET emprise, ou « je ne sais pas ».
  const regles = m06QuestionActif(p.lire) ? lireReglesDeclarees(p.message) : null;
  // M06-NIVEAUX-1 (COPILOT_MISSION_M06_QUESTION et COPILOT_URBA_CHIFFRES allumés ; sinon null, comportement d'avant) :
  // emprise seule, retenue seulement si la mission attend la question de l'emprise (hauteur déjà lue par Mimmoza).
  const empriseSeule = empriseSeuleActive(p.lire) ? lireEmpriseSeule(p.message) : null;
  // MIXITE-SUITE-1 (COPILOT_URBA_MIXITE, éteint : null, comportement d'avant) : prix payé par le bailleur social.
  const bailleur = urbaMixiteSaisieActive(p.lire) ? lirePrixBailleur(p.message) : null;
  if (prix === null && projet === null && hauteur === null && regles === null && empriseSeule === null && bailleur === null) return null;
  const attente = await p.lireAttente();
  if (!attente) return null;
  if (attente.champ === CHAMP_REGLES_DECLAREES && empriseSeuleActive(p.lire) && estQuestionEmpriseM06(attente.question) && (regles !== null || empriseSeule !== null || hauteur !== null)) {
    return { champ: attente.champ, valeur: regles ?? empriseSeule, origine: 'chat', question: attente.question };
  }
  // Réponse incomplète (hauteur sans emprise) : valeur null → la question est reposée, rien n'est repris.
  if (attente.champ === CHAMP_REGLES_DECLAREES && m06QuestionActif(p.lire) && (regles !== null || hauteur !== null)) return { champ: attente.champ, valeur: regles, origine: 'chat' };
  if (attente.champ === CHAMP_PRIX_SAISI && prix !== null) return { champ: attente.champ, valeur: prix, origine: 'chat' };
  if (attente.champ === CHAMP_PROJET_BATI && projet !== null) return { champ: attente.champ, valeur: projet, origine: 'chat' };
  if (attente.champ === CHAMP_HAUTEUR_SAISIE && hauteur !== null) return { champ: attente.champ, valeur: hauteur, origine: 'chat' };
  if (attente.champ === CHAMP_PRIX_BAILLEUR && bailleur !== null) return { champ: attente.champ, valeur: bailleur, origine: 'chat' };
  return null;
}

// ── PARCOURS-MISSION-1 (PC-C, décision D-2 d'Albé du 09/12) : hauteur / niveaux saisis quand le PLU ne les donne pas ──

export const CHAMP_HAUTEUR_SAISIE = 'hauteur_ou_niveaux';
export const QUESTION_HAUTEUR = 'Le règlement du PLU lu par Mimmoza ne donne pas de hauteur maximale : quelle hauteur (en mètres) ou quel nombre de niveaux retenez-vous pour ce projet ?';
export const EXEMPLE_HAUTEUR = 'ex. 12 m ; 4 niveaux ; R+3';
export const MENTION_SAISI = 'saisi par l’utilisateur';

/** Hauteur ou niveaux donnés par l'utilisateur ; `niveaux` est toujours renseigné (hauteur ÷ 3 m sinon). */
export interface HauteurSaisie {
  readonly hauteurM: number | null;
  readonly niveaux: number;
  /** Ce qui a été lu, tel que restitué (« R+3 soit 4 niveaux », « 12 m soit 4 niveaux de 3 m »). */
  readonly lu: string;
}

const HAUTEUR_MIN_M = 2.5, HAUTEUR_MAX_M = 200, NIVEAUX_MAX = 60;

/**
 * Hauteur ou nombre de niveaux lus dans une réponse (pur). null si rien de reconnu ou hors bornes (2,5 à 200 m,
 * 1 à 60 niveaux). Conventions (affichées) : « R+N » = N + 1 niveaux ; « N étages » = R+N ; une hauteur seule donne
 * ⌊hauteur ÷ 3 m⌋ niveaux (même hauteur d'étage que l'enveloppe constructible). Les m² (surfaces) ne sont jamais lus.
 */
export function lireHauteurSaisie(message: string | null | undefined): HauteurSaisie | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message);
  let niveaux: number | null = null;
  let lu: string | null = null;
  const rPlus = /\br\s*\+\s*(\d{1,2})\b/.exec(t);
  const niv = /\b(\d{1,2})\s*niveaux?\b/.exec(t);
  const etg = /\b(\d{1,2})\s*etages?\b/.exec(t);
  if (rPlus) { niveaux = Number(rPlus[1]) + 1; lu = `R+${rPlus[1]}, soit ${niveaux} niveau(x)`; }
  else if (niv) { niveaux = Number(niv[1]); lu = `${niveaux} niveau(x)`; }
  else if (etg) { niveaux = Number(etg[1]) + 1; lu = `${etg[1]} étage(s), lu R+${etg[1]}, soit ${niveaux} niveau(x)`; }
  const h = /\b(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m|metres?)\b(?!\s*(?:2|²|carres?))(?!²)/.exec(t);
  const hauteurM = h ? Number(h[1].replace(',', '.')) : null;
  if (hauteurM !== null && (hauteurM < HAUTEUR_MIN_M || hauteurM > HAUTEUR_MAX_M)) return null;
  if (niveaux === null && hauteurM !== null) {
    niveaux = Math.floor(hauteurM / HAUTEUR_ETAGE_M);
    lu = `${String(hauteurM).replace('.', ',')} m, soit ${niveaux} niveau(x) de ${HAUTEUR_ETAGE_M} m`;
  } else if (niveaux !== null && hauteurM !== null) {
    lu = `${lu} (hauteur ${String(hauteurM).replace('.', ',')} m)`;
  }
  if (niveaux === null || niveaux < 1 || niveaux > NIVEAUX_MAX || !lu) return null;
  return { hauteurM, niveaux, lu };
}

/** Saisie relue dans les données de reprise (objet JSON) ; null si absente ou illisible. */
function hauteurDesSaisies(v: unknown): HauteurSaisie | null {
  const o = obj(v);
  const n = nb(o.niveaux);
  if (n === null || !Number.isInteger(n) || n < 1 || n > NIVEAUX_MAX || typeof o.lu !== 'string') return null;
  return { hauteurM: nb(o.hauteurM), niveaux: n, lu: o.lu };
}

/** Programme tiré d'une hauteur saisie : SDP = emprise plafond de la synthèse × niveaux (formule de l'enveloppe). */
export interface ProgrammeHauteurSaisie {
  readonly sdp_m2: number;
  readonly emprise_m2: number;
  readonly niveaux: number;
  readonly hauteur_m: number | null;
  readonly lu: string;
  readonly source: string;
}

/**
 * PARCOURS-INTEGRATION-2 : programme tiré des valeurs LUES au règlement (`chiffres` de M03 : hauteur ou nombre de niveaux,
 * avec article et page) quand l'enveloppe ne les a pas pris en compte (« H ≤ 9 m » lu par la lecture complémentaire).
 */
export interface ProgrammeHauteurLue {
  readonly sdp_m2: number;
  readonly emprise_m2: number;
  readonly niveaux: number;
  readonly hauteur_m: number | null;
  readonly lu: string;
  readonly references: readonly string[];
  readonly source: string;
}
export const MENTION_LU = 'lue au règlement';

/**
 * Préalable de M06 (exécuté AVANT le démarrage : aucun effet de facturation). N'agit QUE si la synthèse d'urbanisme
 * (M03) a chiffré l'emprise plafond mais n'a lu NI hauteur NI nombre de niveaux (Lyon PLU-H, essai du 09/12) :
 *  · réponse de l'utilisateur (reprise) → programme « saisi par l’utilisateur » : SDP = emprise × niveaux ;
 *  · sinon SaisieRequise : la mission attend la hauteur (M06 et ses dépendants non démarrés) au lieu d'un arrêt.
 * Emprise inconnue, hauteur lue, ou SDP déjà calculée : rien (M06 se comporte comme avant). Aucune hauteur supposée.
 */
export function prealableM06(o: { readonly chiffres?: boolean; readonly question?: boolean } = {}): Prealable {
  return (c) => Promise.resolve().then(() => {
    const u = obj(c.livres.get('M03')?.donnees);
    if (!c.livres.has('M03')) return undefined;
    const sdp = nb(u.sdp_brute_m2);
    if (sdp !== null && sdp > 0) return undefined;
    // MISSION-M06-1 (interrupteur COPILOT_MISSION_M06_QUESTION, éteint : jamais atteint) : M03 n'a lu AUCUNE règle chiffrée.
    if (o.question && u.a_completer === true) return reglesDeclareesOuQuestion(c, u);
    // PARCOURS-INTEGRATION-2 : valeurs LUES transmises par M03 (interrupteur COPILOT_URBA_CHIFFRES ; éteint : null).
    const ch = o.chiffres ? chiffresDeDonnees(u.chiffres) : null;
    const empLue = ch && !((nb(u.emprise_max_m2) ?? 0) > 0) ? empriseDepuisChiffres(ch, nb(u.surface_terrain_m2)) : null;
    const emprise = empLue ? empLue.emprise_m2 : nb(u.emprise_max_m2);
    if (emprise === null || emprise <= 0) {
      // M06-NIVEAUX-1 (les DEUX interrupteurs allumés ; sinon panne d'avant) : hauteur ou niveaux LUS, emprise non lue →
      // M06 demande la seule emprise, niveaux lus proposés avec leur source, au lieu de tomber en panne.
      const nlSeul = o.question && ch ? niveauxDepuisChiffres(ch, HAUTEUR_ETAGE_M) : null;
      return nlSeul ? empriseDeclareeOuQuestion(c, u, ch!, nlSeul) : undefined;
    }
    if (nb(u.hauteur_max_m) !== null || (nb(u.niveaux) ?? 0) > 0) return undefined;
    // Hauteur ou niveaux LUS (avec article et page) : programme calculé sans rien demander.
    const nl = ch ? niveauxDepuisChiffres(ch, HAUTEUR_ETAGE_M) : null;
    if (nl) {
      const programme: ProgrammeHauteurLue = {
        sdp_m2: Math.round(emprise * nl.niveaux), emprise_m2: emprise, niveaux: nl.niveaux, hauteur_m: nl.hauteur_m, lu: nl.lu, references: nl.references,
        source: `emprise plafond ${empLue ? `(${empLue.source})` : `de la synthèse d’urbanisme (${m2(emprise)})`} × ${nl.niveaux} niveau(x) ${MENTION_LU} (${nl.lu})`,
      };
      return { programme_lu: programme };
    }
    // Hauteur dans `non_chiffres` (Lyon : « indiquée au document graphique ») : on questionne, avec le motif lu.
    const nonLu = ch ? hauteurNonChiffree(ch) : null;
    const s = hauteurDesSaisies(c.saisies[CHAMP_HAUTEUR_SAISIE]);
    if (s) {
      const programme: ProgrammeHauteurSaisie = {
        sdp_m2: Math.round(emprise * s.niveaux), emprise_m2: emprise, niveaux: s.niveaux, hauteur_m: s.hauteurM, lu: s.lu,
        source: `emprise plafond de la synthèse d’urbanisme (${m2(emprise)}) × ${s.niveaux} niveau(x) ${MENTION_SAISI} (${s.lu}) — le PLU lu ne donne pas de hauteur`,
      };
      return { programme_saisi: programme };
    }
    const manque = (Array.isArray(u.manquants) ? (u.manquants as unknown[]) : []).filter((x): x is string => typeof x === 'string').slice(0, 3);
    throw new SaisieRequise({
      code: c.ligne.code, champ: CHAMP_HAUTEUR_SAISIE, question: nonLu ? questionHauteurNonChiffree(nonLu) : QUESTION_HAUTEUR,
      explication: `La synthèse d’urbanisme${typeof u.zone === 'string' ? ` (zone ${u.zone})` : ''} chiffre une emprise plafond de ${m2(emprise)}, mais aucune hauteur maximale ni aucun nombre de niveaux n’a été lu dans le règlement${manque.length ? ` (non lus : ${manque.join(' ; ')})` : ''}.${nonLu ? ` Motif lu : ${nonLu.raison}${nonLu.article || nonLu.page !== null ? ` (${[nonLu.article, nonLu.page !== null ? `p. ${nonLu.page}` : null].filter(Boolean).join(', ')})` : ''}.` : ''} Aucune hauteur n’est supposée. Répondez par exemple « 12 m », « 4 niveaux » ou « R+3 » : le programme sera calculé avec votre réponse, marquée « ${MENTION_SAISI} », puis le bilan et les documents reprendront. Vérifiez la hauteur au règlement (article sur la hauteur des constructions).`,
    });
  });
}

// ── MISSION-M06-1 (recommandation retenue par Albé le 09/12) : M06 pose une question quand aucune règle chiffrée n'est lue ──
// Banc élargi PARCOURS-BANC-4 (règlement non collecté, RNU, carte communale) : M06 tombait en panne sans rien demander.
// Interrupteur COPILOT_MISSION_M06_QUESTION=actif (ÉTEINT par défaut ; éteint : rien de ce qui suit n'est atteint, la
// mission est identique à l'octet près). Allumé :
//  · M03 reste livré mais affiche « aucune règle chiffrée lue — à compléter » (`a_completer`, transmis aux modules suivants) ;
//  · M06 demande la hauteur (ou le nombre de niveaux) ET l'emprise maximale lues par l'utilisateur dans son règlement ;
//    ses valeurs sont marquées « déclarées par l’utilisateur, non vérifiées » ; « je ne sais pas » → M06 remboursé avec
//    sa raison, la mission continue avec ce qui ne dépend pas de M06. Aucune hauteur ni emprise n'est jamais supposée.

/** Interrupteur de MISSION-M06-1 (seule la valeur exacte « actif » l'allume). */
export function m06QuestionActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, 'COPILOT_MISSION_M06_QUESTION') === 'actif';
}

export const CHAMP_REGLES_DECLAREES = 'regles_m06_declarees';
export const MENTION_DECLARE = 'déclarées par l’utilisateur, non vérifiées';
export const TEXTE_M03_A_COMPLETER = 'Aucune règle chiffrée lue — à compléter';
export const QUESTION_REGLES_M06 = 'Mimmoza n’a lu aucune règle chiffrée pour ce terrain : quelle hauteur maximale (en mètres) ou quel nombre de niveaux, et quelle emprise au sol maximale (en % du terrain ou en m²) lisez-vous dans votre règlement ? Vous pouvez aussi répondre « je ne sais pas ».';
export const EXEMPLE_REGLES_M06 = '« R+2, emprise 40 % », « 9 m et 300 m² d’emprise », « je ne sais pas »';

/** Emprise au sol déclarée : en % du terrain OU en m² (jamais les deux), telle que lue. */
export interface EmpriseDeclaree { readonly pct: number | null; readonly m2: number | null; readonly lu: string }
/** Réponse à la question de M06 : valeurs déclarées, ou « je ne sais pas ». */
export type ReglesDeclarees =
  | { readonly inconnu: true }
  // M06-NIVEAUX-1 : `hauteur` null = emprise seule (réponse à la question de l'emprise, hauteur déjà lue par Mimmoza).
  | { readonly inconnu: false; readonly hauteur: HauteurSaisie | null; readonly emprise: EmpriseDeclaree };

const RE_NE_SAIT_PAS = /\b(?:je ne sais pas|je sais pas|sais pas|ne sait pas|je ne le sais pas|aucune idee|je n'en sais rien|je ne connais pas|on ne sait pas|inconnue?s?)\b/;
const fr = (v: number) => String(v).replace('.', ',');

/**
 * Lit la réponse à la question de M06 (pur). « je ne sais pas » (sans aucune valeur) → `{ inconnu: true }` ; hauteur ou
 * niveaux (mêmes conventions que lireHauteurSaisie) ET emprise (« 40 % », « CES 0,4 », « 300 m² ») → valeurs ; sinon
 * null (réponse incomplète ou ambiguë : la question est reposée). Plusieurs pourcentages : seul celui qui suit « emprise »
 * ou « CES » est retenu ; sinon null. Bornes : emprise 1 à 100 %, 1 à 1 000 000 m².
 */
export function lireReglesDeclarees(message: string | null | undefined): ReglesDeclarees | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message).replace(/m²/g, 'm2');
  const hauteur = lireHauteurSaisie(message);
  const { emprise, pcts, m2s, horsBornes } = lireEmpriseDeclaree(t);
  if (horsBornes) return null;
  if (hauteur && emprise) return { inconnu: false, hauteur, emprise };
  if (!hauteur && !emprise && pcts === 0 && m2s === 0 && RE_NE_SAIT_PAS.test(t)) return { inconnu: true };
  return null;
}

/** Emprise déclarée lue dans un texte normalisé (code de lireReglesDeclarees, inchangé) ; `horsBornes` : valeur refusée. */
function lireEmpriseDeclaree(t: string): { emprise: EmpriseDeclaree | null; pcts: number; m2s: number; horsBornes: boolean; nommee: boolean } {
  let emprise: EmpriseDeclaree | null = null;
  const ces = /\bces\s*(?:de\s*|=\s*|:\s*)?(0[.,]\d{1,3}|1(?:[.,]0+)?)\b/.exec(t);
  const pcts = [...t.matchAll(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|pour\s*cent|pourcents?)/g)];
  const pctEmprise = [...t.matchAll(/\b(?:emprise|ces)\b[^0-9%]{0,30}(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|pour\s*cent|pourcents?)/g)];
  const m2s = [...t.matchAll(/(\d{1,3}(?:[ .]\d{3})+|\d{1,7})(?:,(\d{1,2}))?\s*(?:m2|metres?\s*carres?)/g)];
  if (ces) {
    const v = Math.round(Number(ces[1].replace(',', '.')) * 10000) / 100;
    emprise = { pct: v, m2: null, lu: `CES ${ces[1]}, soit ${fr(v)} % du terrain` };
  } else if (pcts.length === 1 || pctEmprise.length === 1) {
    const brut = pctEmprise.length === 1 ? pctEmprise[0][1] : pcts[0][1];
    const v = Number(brut.replace(',', '.'));
    emprise = { pct: v, m2: null, lu: `${fr(v)} % du terrain` };
  } else if (pcts.length === 0 && m2s.length === 1) {
    const v = Number(m2s[0][1].replace(/[ .]/g, '')) + (m2s[0][2] ? Number(`0.${m2s[0][2]}`) : 0);
    emprise = { pct: null, m2: v, lu: `${fr(v)} m²` };
  }
  const horsBornes = !!emprise && ((emprise.pct !== null && (emprise.pct < 1 || emprise.pct > 100)) || (emprise.m2 !== null && (emprise.m2 < 1 || emprise.m2 > 1_000_000)));
  return { emprise, pcts: pcts.length, m2s: m2s.length, horsBornes, nommee: /\b(?:emprise|ces)\b/.test(t) };
}

// ── M06-NIVEAUX-1 : hauteur ou niveaux LUS par Mimmoza, emprise non lue → M06 ne demande que l'emprise ───────────────
// Constat PARCOURS-BANC-8 (Castelnau-le-Lez, 12/12/2026) : avec COPILOT_URBA_RUPTURES et COPILOT_URBA_CHIFFRES allumés
// ensemble, « R+2+A » lu au document graphique devient une valeur lue ; M03 n'est plus « à compléter », M06 ne posait
// plus sa question et tombait en panne faute d'emprise. Désormais (COPILOT_MISSION_M06_QUESTION ET COPILOT_URBA_CHIFFRES
// allumés ; sinon rien de ce qui suit n'est atteint) : M06 demande la SEULE grandeur manquante, l'emprise, et propose les
// niveaux lus avec leur source. L'emprise répondue reste « déclarée par l’utilisateur, non vérifiée » ; jamais présentée
// comme lue. Le périmètre d'attente signalé par la synthèse (alertes de contexte) est redit dans la question et le livrable.

export const MENTION_EMPRISE_DECLAREE = 'déclarée par l’utilisateur, non vérifiée';
/** Début FIXE de la question de l'emprise seule (sert à la reconnaître dans les données de reprise). */
export const DEBUT_QUESTION_EMPRISE_M06 = 'Mimmoza a lu la hauteur mais pas l’emprise au sol de ce terrain';
export const EXEMPLE_EMPRISE_M06 = '« emprise 40 % », « 300 m² d’emprise », « je ne sais pas »';
export const estQuestionEmpriseM06 = (q: unknown): q is string => typeof q === 'string' && q.startsWith(DEBUT_QUESTION_EMPRISE_M06);
/** Les deux interrupteurs (question de M06, chiffres lus) : sans eux, une emprise seule n'est jamais lue. */
export function empriseSeuleActive(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return m06QuestionActif(lire) && valeurInterrupteur(lire, 'COPILOT_URBA_CHIFFRES') === 'actif';
}

/**
 * Emprise SEULE (« emprise 40 % », « CES 0,4 », « 300 m² ») : réponse à la question de l'emprise. null si une hauteur
 * est aussi donnée (lireReglesDeclarees la lit), si la valeur est hors bornes ou ambiguë, ou si le message est long sans
 * nommer l'emprise (un pourcentage quelconque dans une phrase n'est pas une emprise). Pur.
 */
export function lireEmpriseSeule(message: string | null | undefined): ReglesDeclarees | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  if (lireHauteurSaisie(message)) return null;
  const t = normaliser(message).replace(/m²/g, 'm2');
  const { emprise, horsBornes, nommee } = lireEmpriseDeclaree(t);
  if (!emprise || horsBornes || !(nommee || t.trim().length <= 30)) return null;
  return { inconnu: false, hauteur: null, emprise };
}

/** Réponse relue dans les données de reprise (objet JSON) ; null si absente ou illisible. */
function reglesDesSaisies(v: unknown): ReglesDeclarees | null {
  const o = obj(v);
  if (o.inconnu === true) return { inconnu: true };
  if (o.inconnu !== false) return null;
  const h = hauteurDesSaisies(o.hauteur);
  const e = obj(o.emprise);
  const pct = nb(e.pct), m = nb(e.m2);
  // M06-NIVEAUX-1 : `hauteur: null` explicite = emprise seule (jamais écrit sans les deux interrupteurs).
  if ((!h && o.hauteur !== null) || typeof e.lu !== 'string' || (pct === null) === (m === null)) return null;
  if ((pct !== null && (pct < 1 || pct > 100)) || (m !== null && (m < 1 || m > 1_000_000))) return null;
  return { inconnu: false, hauteur: h, emprise: { pct, m2: m, lu: e.lu } };
}

/** Programme tiré des règles DÉCLARÉES (aucune règle chiffrée lue) : SDP = emprise déclarée × niveaux déclarés. */
export interface ProgrammeReglesDeclarees {
  readonly sdp_m2: number;
  readonly emprise_m2: number;
  readonly emprise_lu: string;
  readonly niveaux: number;
  readonly hauteur_m: number | null;
  readonly hauteur_lu: string;
  readonly surface_terrain_m2: number | null;
  readonly motif_m03: string | null;
  readonly source: string;
  /** FIABILITE-M06-M13-1 : d'autres règles chiffrées sont lues, mais ni hauteur ni emprise (absent : aucune règle lue). */
  readonly regles_partielles?: true;
}

type ContextePrealable = Parameters<Prealable>[0];

/**
 * MULTI-EMPRISE-1 (D-MEP25-1) : surface à laquelle s'applique une emprise déclarée EN %, et comment la nommer.
 * - Une seule parcelle (interrupteur COPILOT_MISSION_MULTI_PARCELLES éteint, ou une seule référence) : surface de
 *   l'enveloppe, sinon contenance de M01 ; `nom` null → texte d'avant (« 40 % du terrain de 601 m² »), à l'identique.
 * - Unité foncière APPLIQUÉE par M03 (un seul tenant, une zone, un document) : surface de l'enveloppe (calculée sur
 *   l'unité), sinon somme des contenances de M01 ; jamais la seule parcelle de référence. Inconnue → question en m².
 * - Plusieurs parcelles, unité NON appliquée : la parcelle de référence seule (le calcul ne porte que sur elle), dit.
 * Une emprise déclarée en m² n'utilise pas cette surface (sauf pour le contrôle « emprise > terrain »).
 */
function terrainDuPourcentage(c: ContextePrealable, u: Obj): { surface: number | null; nom: string | null } {
  const m01 = obj(c.livres.get('M01')?.donnees);
  const uf = obj(m01.unite_fonciere);
  const parcelles = Array.isArray(uf.parcelles) ? uf.parcelles : [];
  const enveloppe = nb(u.surface_terrain_m2);
  if (parcelles.length < 2) return { surface: enveloppe ?? nb(m01.contenance_m2), nom: null };
  if (obj(u.unite_fonciere).appliquee === true) {
    return { surface: enveloppe ?? nb(uf.surface_totale_m2), nom: 'de l’unité foncière' };
  }
  const ref = typeof uf.reference === 'string' && uf.reference ? ` ${uf.reference}` : '';
  return { surface: enveloppe ?? nb(m01.contenance_m2), nom: `de la seule parcelle de référence${ref}` };
}

/** « 40 % du terrain de 601 m², soit 240 m² » (nom null, texte d'avant) ou « 40 % de l’unité foncière de 1 000 m², soit 400 m² ». */
function empriseEnPctLue(lu: string, nom: string | null, terrain: number, emprise: number): string {
  const l = nom ? lu.replace(/ du terrain$/, ` ${nom}`) : lu;
  return `${l} de ${m2(terrain)}, soit ${m2(emprise)}`;
}

/**
 * FIABILITE-M06-M13-1 (interrupteur COPILOT_MISSION_M06_M13_ROBUSTES) : M03 a lu des règles chiffrées (recul, pleine terre…)
 * mais NI la hauteur (ou les niveaux) NI l'emprise au sol : même question que « aucune règle chiffrée », textes exacts.
 */
export const QUESTION_REGLES_M06_PARTIELLES = 'Mimmoza n’a lu ni la hauteur maximale (ou le nombre de niveaux) ni l’emprise au sol maximale pour ce terrain : quelle hauteur maximale (en mètres) ou quel nombre de niveaux, et quelle emprise au sol maximale (en % du terrain ou en m²) lisez-vous dans votre règlement ? Vous pouvez aussi répondre « je ne sais pas ».';
const LU_PARTIEL = 'ni hauteur maximale (ou nombre de niveaux) ni emprise au sol maximale lues par Mimmoza';

/**
 * Préalable de M06 quand M03 n'a lu aucune règle chiffrée (interrupteur allumé) : valeurs déclarées, panne motivée, ou question.
 * FIABILITE-M06-M13-1 : `o.partielle` (interrupteur COPILOT_MISSION_M06_M13_ROBUSTES seulement) — d'autres règles sont lues,
 * mais ni la hauteur ni l'emprise ; absent : textes d'avant, à l'identique.
 */
export function reglesDeclareesOuQuestion(c: ContextePrealable, u: Obj, o: { readonly partielle?: boolean } = {}): Readonly<Record<string, unknown>> {
  const partielle = o.partielle === true;
  const r = reglesDesSaisies(c.saisies[CHAMP_REGLES_DECLAREES]);
  const motif = typeof u.motif_a_completer === 'string' ? u.motif_a_completer : null;
  const { surface: terrain, nom: nomTerrain } = terrainDuPourcentage(c, u);
  // Point d'accroche urba-rnu-1 (`synthese.rnu`, transmis par M03) : secteur de carte communale NON OUVERT à la
  // construction (TYPESECT 03) → aucun programme, M06 remboursé avec ce motif ; jamais de question de hauteur.
  if (u.rnu_statut === 'non_ouvert_a_la_construction') {
    throw new PanneModule(`secteur de la carte communale non ouvert à la construction${typeof u.rnu_secteur === 'string' ? ` (${u.rnu_secteur})` : ''}, sauf exceptions prévues par la loi : aucun programme calculé ; à vérifier en mairie sur le plan de la carte communale (un certificat d’urbanisme peut le confirmer)`);
  }
  // URBA-SUITE-1 (décision D-M06-3 retenue par Albé) : secteur de carte communale « réservé aux activités » (TYPESECT 02 du
  // standard CNIG CC v2024 rév. 2025-11, énumération SecteurType ; art. R161-5 du code de l'urbanisme cité par le standard :
  // secteur « réservé à l'implantation d'activités, notamment celles qui sont incompatibles avec le voisinage des zones
  // habitées ») → pas de programme de logements calculé : M06 arrêté avec ce motif et remboursé ; jamais de question.
  if (u.rnu_statut === 'reserve_aux_activites') {
    throw new PanneModule(`secteur réservé aux activités : logement non admis, à vérifier en mairie (carte communale${typeof u.rnu_secteur === 'string' ? `, ${u.rnu_secteur}` : ''} ; standard CNIG « Secteur réservé aux activités », art. R161-5 du code de l’urbanisme) : aucun programme de logements calculé ; un certificat d’urbanisme peut le confirmer`);
  }
  if (r?.inconnu) {
    throw new PanneModule(`${partielle ? LU_PARTIEL : 'aucune règle chiffrée lue par Mimmoza'}${motif ? ` (${motif})` : ''} et règles non connues de l’utilisateur (« je ne sais pas ») : programme non calculé, aucune hauteur ni emprise n’est supposée ; les modules qui ne dépendent pas du programme continuent`);
  }
  const graphiques = (Array.isArray(u.valeurs_graphiques) ? (u.valeurs_graphiques as unknown[]) : []).filter((x): x is string => typeof x === 'string').slice(0, 3);
  const question = (precision: string) => new SaisieRequise({
    code: c.ligne.code, champ: CHAMP_REGLES_DECLAREES, question: partielle ? QUESTION_REGLES_M06_PARTIELLES : QUESTION_REGLES_M06,
    explication: `${precision}La synthèse d’urbanisme n’a lu ${partielle ? 'ni hauteur maximale (ou nombre de niveaux) ni emprise au sol maximale' : 'aucune règle chiffrée'} pour ce terrain${typeof u.zone === 'string' ? ` (zone ${u.zone})` : ''} : à compléter${motif ? ` (${motif})` : ''}.` +
      (graphiques.length ? ` Valeur(s) lue(s) au document graphique, non reprises dans un calcul : ${graphiques.join(' ; ')}.` : '') +
      ` Aucune hauteur ni emprise n’est supposée. Répondez par exemple ${EXEMPLE_REGLES_M06} : le programme sera calculé avec vos valeurs, marquées « ${MENTION_DECLARE} », puis le bilan et les documents reprendront. Si vous répondez « je ne sais pas », le module « Programme et faisabilité » est remboursé et la mission continue avec les modules qui n’en dépendent pas.`,
  });
  if (!r) throw question('');
  // M06-NIVEAUX-1 : emprise seule alors qu'aucune hauteur n'est lue → la question (hauteur ET emprise) est reposée.
  if (!r.hauteur) throw question('Hauteur ou nombre de niveaux manquant dans votre réponse : donnez-le avec l’emprise. ');
  const emprise = r.emprise.m2 ?? (r.emprise.pct !== null && terrain !== null && terrain > 0 ? Math.round((terrain * r.emprise.pct) / 100) : null);
  if (emprise === null) throw question('Emprise déclarée en % mais surface du terrain inconnue : donnez-la en m². ');
  if (terrain !== null && emprise > terrain) throw question(`Emprise déclarée (${m2(emprise)}) supérieure à la surface du terrain (${m2(terrain)}) : vérifiez-la. `);
  const programme: ProgrammeReglesDeclarees = {
    sdp_m2: Math.round(emprise * r.hauteur.niveaux), emprise_m2: emprise,
    emprise_lu: r.emprise.m2 !== null ? r.emprise.lu : empriseEnPctLue(r.emprise.lu, nomTerrain, terrain!, emprise),
    niveaux: r.hauteur.niveaux, hauteur_m: r.hauteur.hauteurM, hauteur_lu: r.hauteur.lu, surface_terrain_m2: terrain, motif_m03: motif,
    source: `emprise ${m2(emprise)} × ${r.hauteur.niveaux} niveau(x) — hauteur et emprise ${MENTION_DECLARE} (${partielle ? 'ni hauteur ni emprise lues par Mimmoza' : 'aucune règle chiffrée lue par Mimmoza'})`,
    ...(partielle ? { regles_partielles: true as const } : {}),
  };
  return { programme_declare: programme };
}

// ── M06-NIVEAUX-1 : préalable « niveaux lus, emprise à déclarer » ───────────────────────────────────────────────────

/** Programme « emprise DÉCLARÉE × niveaux » : niveaux LUS par Mimmoza (repris, sourcés) ou déclarés s'ils diffèrent. */
export interface ProgrammeEmpriseDeclaree {
  readonly sdp_m2: number;
  readonly emprise_m2: number;
  /** Emprise telle que déclarée (« 40 % du terrain de 601 m², soit 240 m² »). Jamais une valeur lue. */
  readonly emprise_lu: string;
  readonly niveaux: number;
  /** « lus » : valeur lue par Mimmoza, reprise. « declares » : l'utilisateur en a donné une AUTRE, retenue telle quelle. */
  readonly niveaux_origine: 'lus' | 'declares';
  readonly hauteur_m: number | null;
  /** Niveaux lus par Mimmoza, avec leur source (toujours cités, même si l'utilisateur en déclare d'autres). */
  readonly niveaux_lus: number;
  readonly niveaux_lus_texte: string;
  readonly niveaux_lus_source: string;
  readonly references: readonly string[];
  /** Niveaux déclarés par l'utilisateur quand ils diffèrent de la valeur lue ; null sinon. */
  readonly niveaux_declares_texte: string | null;
  readonly reserves: readonly string[];
  /** Alertes de contexte de la synthèse (périmètre d'attente, terrain bâti…), telles que lues. */
  readonly alertes: readonly string[];
  readonly perimetre_attente: boolean;
  readonly motif_emprise: string | null;
  readonly surface_terrain_m2: number | null;
  readonly source: string;
}

type ChiffresLus = NonNullable<ReturnType<typeof chiffresDeDonnees>>;
const RE_PERIMETRE_ATTENTE = /p[ée]rim[èe]tre d.attente/i;

/** Ce qui a été lu pour la hauteur, dit avec sa source (document graphique : jamais « article, page »). */
function niveauxLusDits(ch: ChiffresLus, nl: { niveaux: number; lu: string }): { texte: string; source: string; ou: string; reserves: string[] } {
  const n = ch.niveaux_max, h = ch.hauteur_max_m;
  if (n && n.origine === 'prescription_graphique' && nl.niveaux === n.valeur) {
    const doc = typeof n.source?.document === 'string' && n.source.document ? n.source.document : 'document graphique du Géoportail de l’urbanisme';
    return {
      texte: `${n.valeur} niveau(x), lus « ${n.notation ?? `${n.valeur} niveaux`} » au document graphique${n.attique || n.combles ? ' (attique ou combles non comptés)' : ''}`,
      source: doc, ou: 'au document graphique', reserves: (Array.isArray(n.reserves) ? n.reserves : []).filter((x): x is string => typeof x === 'string').slice(0, 3),
    };
  }
  const reserves = [...(Array.isArray(n?.reserves) ? n!.reserves : []), ...(Array.isArray(h?.reserves) ? h!.reserves : [])].filter((x): x is string => typeof x === 'string').slice(0, 3);
  const doc = [n?.source?.document, h?.source?.document].filter((x): x is string => typeof x === 'string' && !!x);
  return { texte: nl.lu, source: [...new Set(doc)].join(' ; ') || 'règlement lu par Mimmoza', ou: 'au règlement', reserves };
}

/** Préalable de M06 quand la hauteur (ou les niveaux) est LUE mais pas l'emprise : emprise déclarée, panne motivée, ou question. */
function empriseDeclareeOuQuestion(c: ContextePrealable, u: Obj, ch: ChiffresLus, nl: { niveaux: number; hauteur_m: number | null; lu: string; references: readonly string[] }): Readonly<Record<string, unknown>> {
  const r = reglesDesSaisies(c.saisies[CHAMP_REGLES_DECLAREES]);
  const { surface: terrain, nom: nomTerrain } = terrainDuPourcentage(c, u);
  const dit = niveauxLusDits(ch, nl);
  const alertes = (Array.isArray(ch.alertes_prealables) ? ch.alertes_prealables : []).map((a) => obj(a).message).filter((x): x is string => typeof x === 'string' && !!x).slice(0, 3);
  const attente = alertes.filter((a) => RE_PERIMETRE_ATTENTE.test(a));
  const motifEmprise = ch.non_chiffres.find((x) => x.champ === 'emprise_max_pct')?.raison ?? null;
  const zone = typeof u.zone === 'string' ? `M03, zone ${u.zone}` : 'M03';
  const phrase1 = (t: string) => t.split('. ')[0].replace(/[.\s]+$/, '');
  const ditAttente = attente.length ? ` Attention — ${attente.join(' ')} Un programme calculé ici reste un plafond théorique qui ne tient pas compte de ce gel.` : '';
  if (r?.inconnu) {
    throw new PanneModule(`emprise au sol non lue par Mimmoza${motifEmprise ? ` (${motifEmprise.split(' : ')[0].slice(0, 200)})` : ''} et non connue de l’utilisateur (« je ne sais pas ») : programme non calculé, aucune emprise n’est supposée (hauteur lue ${dit.ou} : ${dit.texte})${attente.length ? ` ; ${attente.map(phrase1).join(' ; ').slice(0, 300)}` : ''} ; les modules qui ne dépendent pas du programme continuent`);
  }
  const question = (precision: string) => new SaisieRequise({
    code: c.ligne.code, champ: CHAMP_REGLES_DECLAREES,
    question: `${DEBUT_QUESTION_EMPRISE_M06} : quelle emprise au sol maximale (en % du terrain ou en m²) lisez-vous dans votre règlement ? Hauteur proposée : ${dit.texte} — indiquez-en une autre si votre règlement diffère. Vous pouvez aussi répondre « je ne sais pas ».`,
    explication: `${precision}La synthèse d’urbanisme (${zone}) a lu la hauteur ${dit.ou} — ${dit.texte} ; source : ${dit.source} — mais aucune emprise au sol${motifEmprise ? ` (${motifEmprise})` : ''}.` +
      ` Sans emprise, aucune surface de plancher n’est calculée et aucune n’est supposée.${ditAttente}` +
      ` Répondez par exemple ${EXEMPLE_EMPRISE_M06} : le programme sera calculé avec votre emprise, marquée « ${MENTION_EMPRISE_DECLAREE} », et les niveaux lus (valeur lue, indicative, à valider par un professionnel), puis le bilan et les documents reprendront. Si vous répondez « je ne sais pas », le programme (M06) est remboursé et la mission continue avec les modules qui n’en dépendent pas.`,
  });
  if (!r) throw question('');
  const emprise = r.emprise.m2 ?? (r.emprise.pct !== null && terrain !== null && terrain > 0 ? Math.round((terrain * r.emprise.pct) / 100) : null);
  if (emprise === null) throw question('Emprise déclarée en % mais surface du terrain inconnue : donnez-la en m². ');
  if (terrain !== null && emprise > terrain) throw question(`Emprise déclarée (${m2(emprise)}) supérieure à la surface du terrain (${m2(terrain)}) : vérifiez-la. `);
  // Niveaux : la valeur LUE est reprise ; si l'utilisateur en donne une AUTRE, c'est la sienne (déclarée), l'écart est dit.
  const autres = r.hauteur && r.hauteur.niveaux !== nl.niveaux ? r.hauteur : null;
  const niveaux = autres ? autres.niveaux : nl.niveaux;
  const empriseLu = r.emprise.m2 !== null ? r.emprise.lu : empriseEnPctLue(r.emprise.lu, nomTerrain, terrain!, emprise);
  const programme: ProgrammeEmpriseDeclaree = {
    sdp_m2: Math.round(emprise * niveaux), emprise_m2: emprise, emprise_lu: empriseLu,
    niveaux, niveaux_origine: autres ? 'declares' : 'lus', hauteur_m: autres ? autres.hauteurM : nl.hauteur_m,
    niveaux_lus: nl.niveaux, niveaux_lus_texte: dit.texte, niveaux_lus_source: dit.source,
    // Document graphique : ni article ni page → la source est le document lui-même (jamais « référence non repérée »).
    references: dit.ou === 'au document graphique' ? [dit.source] : nl.references,
    niveaux_declares_texte: autres ? autres.lu : null, reserves: dit.reserves, alertes, perimetre_attente: attente.length > 0,
    motif_emprise: motifEmprise, surface_terrain_m2: terrain,
    source: autres
      ? `emprise ${m2(emprise)} × ${niveaux} niveau(x) — emprise et niveaux déclarés par l’utilisateur, non vérifiés (Mimmoza a lu ${dit.texte})`
      : `emprise ${m2(emprise)} ${MENTION_EMPRISE_DECLAREE} × ${niveaux} niveau(x) lus ${dit.ou} (${dit.source})`,
  };
  return { programme_emprise_declaree: programme };
}


// ── MIXITE-SUITE-1 (13/12/2026) : prix payé par le bailleur social, demandé par M13 ──────────────────────────────────
// Interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut ; éteint, ce champ n'est jamais posé ni lu). Règle de mixité LUE par
// M03 et seuil atteint : la mission ATTEND le prix HT que le bailleur paiera (€ HT/m² SHAB ou € HT par logement), une
// question unique, unité dite et exigée, TTC refusé ; « je ne sais pas » → M13 non calculé (panne remboursée, comme
// avant). Jamais de prix supposé, jamais les logements sociaux au prix du libre.

/** Même clé que la donnée lue par M13 (`c.prealable.prix_bailleur_lls_ht_m2`, mission-carte-reels.ts). */
export const CHAMP_PRIX_BAILLEUR = 'prix_bailleur_lls_ht_m2';
export const QUESTION_PRIX_BAILLEUR = 'Quel prix de vente HT le bailleur social vous paiera-t-il pour les logements sociaux — en € HT par m² habitable (SHAB) ou en € HT par logement ?';
export const EXEMPLE_PRIX_BAILLEUR = '« 2 100 € HT/m² SHAB », « 150 000 € HT par logement » ou « je ne sais pas »';
export const PRIX_BAILLEUR_M2_MIN = 300;
export const PRIX_BAILLEUR_M2_MAX = 20_000;
export const PRIX_BAILLEUR_LOGEMENT_MIN = 10_000;
export const PRIX_BAILLEUR_LOGEMENT_MAX = 2_000_000;

/** Prix bailleur saisi : valeur HT et son unité (dite par l'utilisateur), ou « je ne sais pas ». */
export type PrixBailleurSaisi =
  | { readonly valeur: number; readonly unite: 'm2_shab' | 'logement'; readonly lu: string }
  | { readonly inconnu: true; readonly lu: string };

/** MIXITE-SUITE-1 — SEULE la valeur exacte « actif » de COPILOT_URBA_MIXITE pose et lit ce champ. */
export function urbaMixiteSaisieActive(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, 'COPILOT_URBA_MIXITE') === 'actif';
}

const frEntier = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

/**
 * Prix bailleur dans une réponse : « 2 100 € HT/m² », « 2100 €/m2 SHAB », « 150 000 € HT par logement », « 150 k€ le
 * logement » ; « je ne sais pas » / « inconnu » → inconnu. null : rien de lisible, unité absente (€/m² ou €/logement),
 * prix TTC (la question demande un prix HT : aucune conversion implicite), ou valeur hors bornes. Pure.
 */
export function lirePrixBailleur(message: string | null | undefined): PrixBailleurSaisi | null {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return null;
  const t = normaliser(message).replace(/(\d)[\s.\u00a0\u202f](?=\d{3}\b)/g, '$1');
  if (/\bttc\b|toutes taxes/.test(t)) return null;
  const m = /\b(\d{2,7})(?:,(\d{1,2}))?\s*(k\s?€|k\s?eur\w*|€|eur\b|euros?\b)\s*(?:ht\b|hors taxes?\b)?\s*(?:\/|par|le|du|au|chaque)?\s*(m2|m²|metres? carres?|logements?|lots?)(?![a-z0-9])/.exec(t);
  if (m) {
    let v = Number(`${m[1]}${m[2] ? `.${m[2]}` : ''}`);
    if (/^k/.test(m[3])) v *= 1000;
    const unite = /^(?:logement|lot)/.test(m[4]) ? 'logement' as const : 'm2_shab' as const;
    const ok = unite === 'm2_shab' ? v >= PRIX_BAILLEUR_M2_MIN && v <= PRIX_BAILLEUR_M2_MAX : v >= PRIX_BAILLEUR_LOGEMENT_MIN && v <= PRIX_BAILLEUR_LOGEMENT_MAX;
    if (!ok) return null;
    return { valeur: Math.round(v * 100) / 100, unite, lu: unite === 'm2_shab' ? `${frEntier(v)} € HT/m² SHAB` : `${frEntier(v)} € HT par logement` };
  }
  if (/\b(?:je ne (?:le )?(?:sais|connais) pas|je n'en sais rien|aucune idee|inconnu|pas (?:encore )?de prix|pas connu|ne sais pas)\b/.test(t)) return { inconnu: true, lu: 'prix bailleur inconnu de l’utilisateur' };
  return null;
}

/** Prix bailleur relu dans les saisies de la mission (objet persisté en JSON). null : rien de saisi. Pure. */
export function prixBailleurDesSaisies(v: unknown): PrixBailleurSaisi | null {
  const o = obj(v);
  if (o.inconnu === true) return { inconnu: true, lu: typeof o.lu === 'string' ? o.lu : 'prix bailleur inconnu de l’utilisateur' };
  const x = nb(o.valeur);
  if (x === null || x <= 0 || (o.unite !== 'm2_shab' && o.unite !== 'logement')) return null;
  return { valeur: x, unite: o.unite, lu: typeof o.lu === 'string' ? o.lu : `${frEntier(x)} € HT ${o.unite === 'logement' ? 'par logement' : '/m² SHAB'}` };
}
