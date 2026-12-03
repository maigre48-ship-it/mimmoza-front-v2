// supabase/functions/_shared/plans/relecture.fixtures.ts
// RELECTURE-PLANS-1 — données de test FICTIVES (aucun plan de tiers) partagées par les tests du module et de l'Edge.
import type { PlanResume } from './relecture.ts';

/** En-tête PNG synthétique (signature + IHDR) suivi d'octets neutres : suffit au contrôle des dimensions. */
export function pngFactice(largeur: number, hauteur: number): string {
  const o: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  o.push(...u32(largeur), ...u32(hauteur), 8, 6, 0, 0, 0, 0, 0, 0, 0);
  while (o.length % 3 !== 0 || o.length < 60) o.push(0);
  return btoa(String.fromCharCode(...o));
}

export const PLAN: PlanResume = {
  niveau: { id: 'n0', libelle: 'Rez-de-chaussée' },
  echelle: { metresParUnite: 0.001, nature: 'lu' },
  pieces: [
    { id: 'p1', nom: 'Séjour', surfaceEcrite: 24.1, aireMesuree: 24.05, statut: 'lu', contourIsole: true },
    { id: 'p2', nom: 'Chambre', surfaceEcrite: null, aireMesuree: 11.2, statut: 'mesure', contourIsole: true },
    { id: 'p3', nom: 'Cuisne', surfaceEcrite: 8.4, aireMesuree: null, statut: 'lu', contourIsole: false },
  ],
  murs: 14, ouvertures: 6,
};
