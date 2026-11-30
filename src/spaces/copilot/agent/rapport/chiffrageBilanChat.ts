// src/spaces/copilot/agent/rapport/chiffrageBilanChat.ts — BIM-04 (29/11/2026)
// =============================================================================
// Bilan du CHAT (bilan « à rebours », bilanCalcul.ts / bilanExcel.ts) alimenté par le chiffrage du modèle 3D.
// Le bilan du chat calcule travaux = SDP × coût €/m² SDP et aléas = travaux × taux : le chiffrage du modèle y entre par
// ces deux hypothèses (ratio € HT / m² SDP DU MODÈLE et taux d'aléas du chiffrage), avec leur SOURCE dite
// (« Chiffrage du modèle 3D … — estimation à confronter aux prix de vos entreprises »). Aucune formule n'est dupliquée.
// L'export Excel ajoute l'onglet « Travaux par lot » (travauxLotsExcel.ts), RELIÉ à l'onglet « Hypothèses ».
// Module PUR (testé par node --test).
// =============================================================================
import type { CoutTravauxModele } from '../../../../lib/bim/chiffrageVersBilan.ts';
import type { JeuHypotheses, ModeleRapport, Nombre, TerrainModele } from './rapportModele.ts';

const CLES_TRAVAUX = ['cout_travaux_eur_m2_sdp', 'aleas_pct_travaux'] as const;

export const sourceChiffrageModele = (c: CoutTravauxModele): string =>
  `Chiffrage du modèle 3D — ${c.libelleNiveau}, précision ${c.precisionTexte}, valeur ${c.provenance.dateValeur} (${c.mention.toLowerCase()})`;

/** Coût € HT / m² SDP du modèle (ratio du chiffrage, sinon total ÷ SDP du modèle) ; null si inconnu. */
export function coutM2SdpDuModele(c: CoutTravauxModele, sdpModeleM2: Nombre = null): Nombre {
  if (c.parM2SDP != null && c.parM2SDP > 0) return c.parM2SDP;
  return sdpModeleM2 != null && sdpModeleM2 > 0 ? c.totalHT / sdpModeleM2 : null;
}

export interface JeuAvecChiffrage { jeu: JeuHypotheses; applique: boolean; raison: string | null }

/** Remplace coût des travaux et aléas du jeu par ceux du chiffrage (sinon jeu inchangé, raison dite). */
export function jeuAvecChiffrage(jeu: JeuHypotheses, c: CoutTravauxModele | null, sdpModeleM2: Nombre = null): JeuAvecChiffrage {
  if (!c) return { jeu, applique: false, raison: null };
  const m2 = coutM2SdpDuModele(c, sdpModeleM2);
  if (m2 == null) return { jeu, applique: false, raison: 'surface de plancher du modèle inconnue : le ratio du bilan est conservé' };
  const source = sourceChiffrageModele(c);
  return {
    jeu: { ...jeu, cout_travaux_eur_m2_sdp: { valeur: Math.round(m2 * 100) / 100, source }, aleas_pct_travaux: { valeur: c.aleas.taux, source } },
    applique: true, raison: null,
  };
}

/** Le terrain ne garde pas de coût des travaux « propre » qui masquerait celui du modèle. */
export function terrainSansCoutPropre<T extends Pick<TerrainModele, 'hypothesesSpecifiques'>>(t: T): T {
  const spec = { ...t.hypothesesSpecifiques };
  for (const k of CLES_TRAVAUX) delete spec[k];
  return { ...t, hypothesesSpecifiques: spec };
}

/**
 * Modèle de rapport (bilan du chat, export Excel) avec le chiffrage du modèle : hypothèses communes remplacées, coûts
 * propres des terrains retirés (un seul terrain : celui du modèle), détail par lot attaché (`chiffrageTravaux`), source
 * et mention ajoutées. Plusieurs terrains : rien n'est remplacé (le modèle n'en décrit qu'un).
 */
export function modeleAvecChiffrage(m: ModeleRapport, c: CoutTravauxModele | null, sdpModeleM2: Nombre = null): ModeleRapport {
  if (!c || m.terrains.length > 1) return m;
  const r = jeuAvecChiffrage(m.hypotheses, c, sdpModeleM2);
  if (!r.applique) return m;
  const source = sourceChiffrageModele(c);
  return {
    ...m,
    hypotheses: r.jeu,
    terrains: m.terrains.map(terrainSansCoutPropre),
    chiffrageTravaux: c,
    sources: m.sources.includes(source) ? m.sources : [...m.sources, source],
    limites: [...m.limites, `Coût des travaux : ${c.mention.toLowerCase()} (${c.libelleNiveau}, ${c.precisionTexte}).`],
  };
}
