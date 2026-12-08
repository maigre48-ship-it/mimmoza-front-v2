// supabase/functions/couts-renovation-v1/calcul.ts
// =============================================================
// BILAN-INDICES-2 — calcul de couts-renovation-v1 sur le BARÈME UNIQUE de Mimmoza
// (supabase/functions/_shared/finance/marchand/travaux/bareme.ts, valeur T3 2026, HT), le même que le simulateur de
// travaux du site et le bilan marchand. Plus aucun prix propre à cette fonction.
//   - Poste par poste : prix du poste du barème à la gamme demandée (économique → eco, standard, premium), × quantité,
//     × coefficient régional (code commune) ; fourchette basse / haute = ± 15 % (validée par Albé le 08/12/2026) autour de ce montant.
//   - Forfait global : simulateur du barème, profil de référence du niveau (PROFILS_NIVEAU), complexité 1, même
//     coefficient régional ; montant AVANT aléas ± 15 % (validée par Albé le 08/12/2026) ; les aléas de la fonction (12 % par défaut) s'ajoutent.
//   Contrat de sortie INCHANGÉ ({ status, summary, stats, source }) ; stats gagne region, coef_regional, bareme.
// BILAN-INDICES-3 (décisions d'Albé du 08/12/2026) : fourchette ± 15 % VALIDÉE par Albé le 08/12/2026 ; forfait cuisine
//   selon la surface habitable (< 45 / 45–80 / > 80 m², prixPackCuisine) ; actualisation IPEA Insee (résidentiel) vers
//   le dernier trimestre publié ; sans code commune exploitable, la sortie dit « zone inconnue : tarif province ».
// =============================================================
import {
  BAREME_TRAVAUX_DATE_VALEUR, BAREME_TRAVAUX_VERSION, LIBELLES_NIVEAU, fourchetteNiveau, MENTION_COEFFICIENT_REGIONAL,
  PROFILS_NIVEAU, actualisationIpea, coefficientRegionalTravaux, codeCommuneValide, mentionZoneTravaux, prixPackCuisine, prixPoste,
} from '../_shared/finance/marchand/travaux/bareme.ts';
import { computeTravauxSimulation } from '../_shared/finance/marchand/travaux/simulateur.ts';
import type { RenovationLevel, TravauxRange } from '../_shared/finance/marchand/travaux/types.ts';

type Unite = 'forfait' | 'm2_habitable' | 'm2' | 'm2_toiture' | 'm2_facade' | 'ouverture';
interface PosteDef { libelle: string; unite: Unite; composants: ReadonlyArray<readonly [string, number]>; }

/** Postes reconnus → postes du barème unique (code, quantité par unité). */
export const CATALOGUE: Record<string, PosteDef> = {
  cuisine:            { libelle: 'Cuisine équipée',                        unite: 'forfait',      composants: [['cuisine_pack', 1], ['cuisine_pose', 1]] },
  salle_de_bains:     { libelle: 'Salle de bains complète',               unite: 'forfait',      composants: [['sdb_pack', 1], ['sdb_spec_etancheite', 1]] },
  wc:                 { libelle: 'WC',                                    unite: 'forfait',      composants: [['sdb_wc_complet', 1]] },
  chauffage_pac:      { libelle: 'Chauffage (PAC/chaudière + émetteurs)', unite: 'forfait',      composants: [['chauff_generateur', 1]] },
  cuve_fioul:         { libelle: 'Neutralisation/dépose cuve fioul',      unite: 'forfait',      composants: [['ext_cuve_fioul', 1]] },
  assainissement:     { libelle: 'Assainissement individuel',             unite: 'forfait',      composants: [['ext_assainissement', 1]] },
  electricite:        { libelle: 'Électricité (mise aux normes)',         unite: 'm2_habitable', composants: [['elec_reseau_complet', 1]] },
  plomberie:          { libelle: 'Plomberie (reprise complète)',          unite: 'm2_habitable', composants: [['plomb_reseau_complet', 1]] },
  sols:               { libelle: 'Sols (dépose + pose)',                  unite: 'm2',           composants: [['demol_depose_sols', 1], ['sol_parquet', 1]] },
  peinture:           { libelle: 'Peinture (murs + plafonds)',            unite: 'm2',           composants: [['mur_peinture_simple', 1]] },
  isolation_combles:  { libelle: 'Isolation combles',                     unite: 'm2',           composants: [['isol_th_combles', 1]] },
  isolation_murs_iti: { libelle: 'Isolation murs (ITI)',                  unite: 'm2',           composants: [['isol_th_murs', 1]] },
  toiture:            { libelle: 'Toiture (réfection couverture)',        unite: 'm2_toiture',   composants: [['ext_toiture', 1]] },
  ravalement:         { libelle: 'Ravalement façade',                     unite: 'm2_facade',    composants: [['ext_ravalement', 1]] },
  menuiseries:        { libelle: 'Menuiseries ext. (double vitrage)',     unite: 'ouverture',    composants: [['menuis_fenetres', 1]] },
  piscine:            { libelle: 'Piscine (remise en état / rénovation)', unite: 'forfait',      composants: [['ext_piscine', 1]] },
  amenagements_ext:   { libelle: 'Aménagements extérieurs (VRD, clôture, abords)', unite: 'forfait', composants: [['ext_amenagements', 1]] },
};

/** Niveaux du forfait global (clés de l'outil du tchat, inchangées) → niveaux du barème unique. */
export const NIVEAUX_GLOBAUX: Record<string, RenovationLevel> = {
  rafraichissement: 'refresh', partielle: 'standard', moyenne: 'full', complete: 'full', lourde: 'heavy',
};

const GAMMES: Record<string, TravauxRange> = { economique: 'eco', eco: 'eco', standard: 'standard', premium: 'premium' };
/** Incertitude retenue autour du montant du barème : ± 15 %, validée par Albé le 08/12/2026. */
export const MARGE_FOURCHETTE = 0.15;
export const MENTION_FOURCHETTE = `± ${MARGE_FOURCHETTE * 100} % (validée par Albé le 08/12/2026)`;

// ─── Synonymes tolérés (le LLM n'emploie pas toujours la clé exacte) ───
const SYNONYMES: Record<string, string> = {
  cuisine_equipee: 'cuisine',
  salle_de_bain: 'salle_de_bains', sdb: 'salle_de_bains', sde: 'salle_de_bains', bain: 'salle_de_bains',
  toilettes: 'wc',
  chauffage: 'chauffage_pac', pac: 'chauffage_pac', pompe_a_chaleur: 'chauffage_pac', chaudiere: 'chauffage_pac',
  fioul: 'cuve_fioul', cuve: 'cuve_fioul',
  fosse: 'assainissement', anc: 'assainissement', assainissement_individuel: 'assainissement',
  elec: 'electricite', electrique: 'electricite',
  sol: 'sols', revetement_de_sol: 'sols', carrelage: 'sols', parquet: 'sols',
  peintures: 'peinture',
  combles: 'isolation_combles',
  iti: 'isolation_murs_iti', isolation_murs: 'isolation_murs_iti', isolation: 'isolation_murs_iti',
  couverture: 'toiture', charpente: 'toiture',
  facade: 'ravalement',
  fenetres: 'menuiseries', fenetre: 'menuiseries', menuiseries_exterieures: 'menuiseries',
  bassin: 'piscine',
  exterieurs: 'amenagements_ext', jardin: 'amenagements_ext', cloture: 'amenagements_ext', terrassement: 'amenagements_ext', vrd: 'amenagements_ext',
};

function normalizeKey(raw: string): string | null {
  const base = raw.toLowerCase().trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // retire les accents
    .replace(/[^a-z0-9 _]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/ /g, '_');
  if (CATALOGUE[base]) return base;
  if (SYNONYMES[base]) return SYNONYMES[base];
  return null;
}

const round100 = (x: number) => Math.round(x / 100) * 100;
const round5   = (x: number) => Math.round(x / 5) * 5;

interface PosteInput { poste: string; quantite?: number; niveau?: string; hypothese?: string; }
export interface Body {
  surface_habitable_m2?: number;
  gamme?: string;
  alea_pct?: number;
  restructuration?: boolean;
  niveau_global?: string;
  postes?: PosteInput[];
  /** Code commune INSEE (BILAN-INDICES-2) : coefficient régional ; absent → province. */
  code_commune?: string;
  code_insee?: string;
}

function prixUnitaire(def: PosteDef, range: TravauxRange, surface?: number): number {
  let s = 0;
  for (const [code, k] of def.composants) {
    // BILAN-INDICES-3 : pack cuisine au forfait de la surface habitable (surface inconnue → prix du catalogue).
    const p = code === 'cuisine_pack' ? prixPackCuisine(surface ?? 0) : prixPoste(code);
    if (p) s += p[range] * k;
  }
  return s;
}

export function compute(body: Body) {
  const surface = Number(body.surface_habitable_m2) || undefined;
  const gamme = (body.gamme ?? 'standard').toLowerCase();
  const range: TravauxRange = GAMMES[gamme] ?? 'standard';
  const aleaPct = Math.min(30, Math.max(0, Number(body.alea_pct ?? 12)));
  const codeCommune = body.code_commune ?? body.code_insee;
  const regional = coefficientRegionalTravaux(codeCommune);
  const zoneConnue = codeCommuneValide(codeCommune);
  const ipea = actualisationIpea();
  const bas = (x: number) => round100(x * (1 - MARGE_FOURCHETTE));
  const haut = (x: number) => round100(x * (1 + MARGE_FOURCHETTE));

  const lignes: Array<Record<string, unknown>> = [];
  const inconnus: string[] = [];
  const ignores: Array<{ poste: string; motif: string }> = [];
  let sousBas = 0, sousHaut = 0;

  for (const p of Array.isArray(body.postes) ? body.postes : []) {
    if (!p || typeof p.poste !== 'string') continue;
    const key = normalizeKey(p.poste);
    if (!key || !CATALOGUE[key]) { inconnus.push(p.poste); continue; }
    const def = CATALOGUE[key];

    let qte = Number(p.quantite);
    if (!Number.isFinite(qte) || qte <= 0) {
      if (def.unite === 'forfait') qte = 1;                            // 1 exemplaire par défaut
      else if (def.unite === 'm2_habitable' && surface) qte = surface; // repli surface habitable
      else { ignores.push({ poste: def.libelle, motif: 'quantité manquante' }); continue; }
    }

    const montant = prixUnitaire(def, range, surface) * qte * regional.coef * ipea.coef;
    const b = bas(montant), h = haut(montant);
    sousBas += b; sousHaut += h;
    lignes.push({
      poste: def.libelle, unite: def.unite, quantite: qte,
      niveau: p.niveau ?? null, hypothese: p.hypothese ?? null,
      cout_bas: b, cout_haut: h,
    });
  }

  // Mode global : aucun poste exploitable mais niveau + surface fournis.
  let modeGlobal = false;
  if (lignes.length === 0 && body.niveau_global && surface) {
    const niveau = NIVEAUX_GLOBAUX[String(body.niveau_global).toLowerCase()];
    if (niveau) {
      modeGlobal = true;
      const sim = computeTravauxSimulation({
        version: 1, mode: 'simple', range, renovationLevel: niveau, surfaceTotalM2: surface, complexity: 1,
        codeCommune: body.code_commune ?? body.code_insee, options: PROFILS_NIVEAU[niveau], pieces: [], updatedAt: '',
      });
      sousBas  = bas(sim.total);
      sousHaut = haut(sim.total);
      lignes.push({
        poste: `Rénovation ${body.niveau_global} (forfait global : ${LIBELLES_NIVEAU[niveau]})`, unite: 'm2_habitable',
        quantite: surface, niveau: body.niveau_global, hypothese: null,
        cout_bas: sousBas, cout_haut: sousHaut,
        avertissement_mode:
          "FORFAIT GLOBAL, mode le moins précis (fourchette large). À n'utiliser que si aucun " +
          "poste n'est identifiable. Si des postes sont visibles, préférer le chiffrage poste par poste.",
      });
    }
  }

  if (lignes.length === 0) {
    return {
      status: 'no_data',
      summary: inconnus.length
        ? `Aucun poste reconnu au barème (${inconnus.join(', ')}).`
        : "Aucun poste chiffrable : fournis des postes avec quantité, ou un niveau_global + surface.",
      stats: { postes_inconnus: inconnus, postes_ignores: ignores },
    };
  }

  const aleaBas  = round100(sousBas  * aleaPct / 100);
  const aleaHaut = round100(sousHaut * aleaPct / 100);
  let totalBas  = sousBas  + aleaBas;
  let totalHaut = sousHaut + aleaHaut;

  let mo: Record<string, unknown> | null = null;
  if (body.restructuration) {
    const moBas  = round100(totalBas  * 0.08);
    const moHaut = round100(totalHaut * 0.12);
    mo = { pct: '8–12 %', mo_bas: moBas, mo_haut: moHaut };
    totalBas += moBas; totalHaut += moHaut;
  }

  let ratio: { bas: number; haut: number } | null = null;
  let coherence: string | null = null;
  if (surface) {
    ratio = { bas: round5(totalBas / surface), haut: round5(totalHaut / surface) };
    const rMed = (ratio.bas + ratio.haut) / 2;
    // Profil le plus proche parmi les fourchettes validées de la zone (rafraîchissement < partielle < complète < lourde).
    const ordre: RenovationLevel[] = ['refresh', 'standard', 'full', 'heavy'];
    // BILAN-INDICES-4/5 : fourchette de la surface (complète des petits logements < 50 m², borne validée par Albé le 08/12/2026).
    const niv = ordre.find((n) => rMed <= fourchetteNiveau(n, regional.region, surface)[1]) ?? 'heavy';
    coherence = LIBELLES_NIVEAU[niv];
  }

  const nb = modeGlobal ? 1 : lignes.length;
  const summary =
    `Chiffrage rénovation ≈ ${totalBas.toLocaleString('fr-FR')} – ${totalHaut.toLocaleString('fr-FR')} € ` +
    `(${nb} poste${nb > 1 ? 's' : ''}, gamme ${gamme}${ratio ? `, ~${ratio.bas}–${ratio.haut} €/m²` : ''})` +
    (coherence ? ` — cohérent avec un profil « ${coherence} ».` : '.') +
    (zoneConnue ? '' : ` ${mentionZoneTravaux(codeCommune)[0].toUpperCase()}${mentionZoneTravaux(codeCommune).slice(1)}.`);

  return {
    status: 'ok',
    summary,
    stats: {
      surface_habitable_m2: surface ?? null,
      gamme,
      alea_pct: aleaPct,
      postes: lignes,
      sous_total_bas: sousBas,  sous_total_haut: sousHaut,
      alea_bas: aleaBas,        alea_haut: aleaHaut,          // MONTANT des aléas (pas le total)
      maitrise_oeuvre: mo,
      total_bas: totalBas,      total_haut: totalHaut,        // total TOUT COMPRIS
      ratio_implicite_eur_m2: ratio,
      coherence,
      region: regional.region,
      coef_regional: regional.coef,
      zone: mentionZoneTravaux(codeCommune),
      bareme: {
        version: BAREME_TRAVAUX_VERSION, date_valeur: BAREME_TRAVAUX_DATE_VALEUR, fourchette: MENTION_FOURCHETTE,
        actualisation_ipea: { de: ipea.de, vers: ipea.vers, indice_de: ipea.indiceDe, indice_vers: ipea.indiceVers, coef: ipea.coef, source: ipea.mention },
      },
      postes_inconnus: inconnus,
      postes_ignores: ignores,
      avertissement:
        `Barème rénovation Mimmoza (hypothèse, valeur T3 2026, barème unique du simulateur de travaux, fourchette ${MENTION_FOURCHETTE}) : ordres de grandeur à confirmer par devis. ` +
        `Actualisation : ${ipea.mention}. ` +
        "Montants hors taxes (TVA rénovation 5,5 % / 10 % / 20 % selon travaux, à ajouter), " +
        "hors désamiantage/plomb et hors aléas structurels non visibles sur photos. " +
        (zoneConnue ? `Zone ${regional.region} (× ${regional.coef}) : ${MENTION_COEFFICIENT_REGIONAL}.` : `${mentionZoneTravaux(codeCommune)[0].toUpperCase()}${mentionZoneTravaux(codeCommune).slice(1)} (× 1 ; ${MENTION_COEFFICIENT_REGIONAL}).`) +
        (body.restructuration ? "" : " Honoraires de maîtrise d'œuvre non inclus (restructuration=true pour les provisionner)."),
    },
    source: 'barème rénovation Mimmoza',
  };
}
