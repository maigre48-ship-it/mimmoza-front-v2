// src/spaces/copilot/studio3d/visionneuseIfc/index.ts
//
// BIM-05 — POINT D'ENTRÉE de la visionneuse IFC.
//
//   import { Suspense } from 'react';
//   import { VisionneuseIfcParesseuse } from '<chemin>/studio3d/visionneuseIfc';
//   <Suspense fallback={null}>
//     <VisionneuseIfcParesseuse source={{ url }} chiffrage={chiffrage} onFermer={() => setOuvert(false)} />
//   </Suspense>
//
// `source` : { url } (URL signée ou publique), { fichier: File } (fichier déposé), ou
// { octets: Uint8Array } (ex. IFC tout juste exporté par le Studio). `chiffrage` : contrat
// `mimmoza-chiffrage` v1 (facultatif). three et web-ifc ne sont chargés qu'à l'ouverture.

import { lazy } from 'react';

export const VisionneuseIfcParesseuse = lazy(() => import('./VisionneuseIfc'));
export type { VisionneuseIfcProps } from './VisionneuseIfc';
export type { SourceIfc } from './chargeur';
