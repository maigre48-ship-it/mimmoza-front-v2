import { writeFileSync } from 'node:fs';
import { buildRequest } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmozia-studio/src/core/architecture/defaults';
import { createArchitecturalProject } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmozia-studio/src/core/architecture/ArchitectureEngine';
import { exporterProjetIfc4 } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmozia-studio/src/core/bim/ifc4';
const { project } = createArchitecturalProject([buildRequest({ name: 'Petit collectif', programType: 'small-collective', length: 24, width: 12, standardFloors: 2, roofType: 'gable', roofSlopeDeg: 35, orientationDeg: 20, center: { x: 5, z: -4 } })]);
const r = exporterProjetIfc4(project, { horodatage: '2026-11-29T12:00:00Z' });
writeFileSync(process.argv[2]!, r.octets);
console.log(r.nomFichier, r.octets.length, 'octets');
