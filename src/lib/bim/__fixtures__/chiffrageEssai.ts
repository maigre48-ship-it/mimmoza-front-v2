// Chiffrage d'essai CONFORME au contrat (BIM-04, tests) : 3 lots, 4 lignes, aléas 3 %, TVA 20 %.
import type { Chiffrage, LigneChiffree } from '../contratChiffrage.ts';

const ligne = (id: string, lot: LigneChiffree['lot'], q: number, pu: number, source: LigneChiffree['source'] = 'mesure', provenancePrix: LigneChiffree['provenancePrix'] = 'grille-mimmoza'): LigneChiffree => ({
  id, lot, ouvrage: id.split('.')[1]!, designation: `Ouvrage ${id}`, unite: 'm2', quantite: q, source, regle: 'surface mesurée sur la maquette',
  prixUnitaireHT: pu, provenancePrix, montantHT: q * pu,
});

export function chiffrageEssai(o: Partial<Chiffrage> = {}): Chiffrage {
  const lignes = [
    ligne('03.voile-ext-20.b1', '03', 1000, 300),        // 300 000
    ligne('03.dalle-20.b1', '03', 800, 125, 'estime'),  // 100 000
    ligne('06.ite-enduit.b1', '06', 1200, 100),          // 120 000
    ligne('01.vrd-reseaux.b1', '01', 400, 200, 'mesure', 'utilisateur'), // 80 000
  ];
  const totalHT = 600_000;
  const aleas = { taux: 0.03, montantHT: 18_000 };
  return {
    format: 'mimmoza-chiffrage', version: 1, niveau: 'dpgf', empreinteModele: 'a1b2c3d4', empreinte: 'fnv1a32:0badc0de',
    dateValeur: '2026-11', departement: '64', coefficientRegional: 1,
    lignes,
    lots: [
      { lot: '01', libelle: 'Terrassements – VRD', montantHT: 80_000, partMesuree: 1, lignes: 1 },
      { lot: '03', libelle: 'Gros œuvre – Maçonnerie', montantHT: 400_000, partMesuree: 0.75, lignes: 2 },
      { lot: '06', libelle: 'Façades – Isolation thermique par l’extérieur – Ravalement', montantHT: 120_000, partMesuree: 1, lignes: 1 },
    ],
    totalHT, aleas, totalAvecAleasHT: 618_000, tauxTVA: 0.2, totalTTC: 741_600,
    ratios: { parM2SDP: 1500, parM2SHAB: 1800, parLogement: 100_000 },
    precision: 0.08, hypotheses: ['Voiles extérieurs de 20 cm'], nonChiffre: [{ lot: '17', ouvrage: 'ascenseur', raison: 'aucun ascenseur dans le modèle' }],
    emisLe: '2026-11-29T10:00:00.000Z',
    ...o,
  };
}
