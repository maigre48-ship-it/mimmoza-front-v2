import { writeFileSync } from 'node:fs';
import { buildRequest } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmozia-studio/src/core/architecture/defaults';
import { createArchitecturalProject } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmozia-studio/src/core/architecture/ArchitectureEngine';
import { exporterProjetIfc4 } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmozia-studio/src/core/bim/ifc4';
const { project: p } = createArchitecturalProject([buildRequest({ name: 'Petit collectif', programType: 'small-collective', length: 24, width: 12, standardFloors: 2, roofType: 'gable', roofSlopeDeg: 35, orientationDeg: 20, center: { x: 5, z: -4 } })]);
const b = p.buildings[0]!;
const bas = [...b.floors].sort((x, y) => x.elevation - y.elevation)[0]!;
const facades = b.walls.filter((w) => w.kind === 'facade' && w.floorKey === bas.key);
const fenetres = b.facades.flatMap((f) => f.windows).filter((w) => w.floorKey === bas.key);
const lignes = [
  { id: `03.voile-beton-ext-20.${b.id}.${bas.key}`, lot: '03', ouvrage: 'voile-beton-ext-20', designation: 'Voile béton extérieur 20 cm', unite: 'm2', quantite: 100, source: 'mesure', regle: 'longueur × hauteur − baies', elements: facades.map((w) => w.id) },
  { id: `06.ite-pse-14.${b.id}.${bas.key}`, lot: '06', ouvrage: 'ite-pse-14', designation: 'ITE PSE 14 cm', unite: 'm2', quantite: 90, source: 'mesure', regle: 'surface nette de façade', elements: facades.slice(0, 2).map((w) => w.id) },
  { id: `02.semelle-filante.${b.id}.${bas.key}`, lot: '02', ouvrage: 'semelle-filante', designation: 'Semelle filante béton armé', unite: 'm3', quantite: 12, source: 'estime', regle: 'section supposée', elements: facades.map((w) => `${w.id}/semelle`) },
  { id: `07.fenetre-pvc.${b.id}.${bas.key}`, lot: '07', ouvrage: 'fenetre-pvc', designation: 'Fenêtre PVC', unite: 'U', quantite: fenetres.length, source: 'mesure', regle: 'comptage', elements: fenetres.map((f) => f.id) },
  { id: `00.installation.${b.id}`, lot: '00', ouvrage: 'installation', designation: 'Installation de chantier', unite: 'forfait', quantite: 1, source: 'estime', regle: 'forfait' },
];
const q = { format: 'mimmoza-quantitatif', version: 1, empreinteModele: 'essai-bim05', lignes, nonQuantifie: [], hypotheses: ['quantitatif d\'essai'] };
const r = exporterProjetIfc4(p, { horodatage: '2026-11-29T12:00:00Z', quantitatif: q as never });
writeFileSync(process.argv[2]!, r.octets);
writeFileSync(process.argv[3]!, JSON.stringify(lignes.map(({ elements, ...l }) => l), null, 1));
console.log(r.octets.length, 'octets', JSON.stringify(r.rapport.enrichissement ?? {}).slice(0, 300));
