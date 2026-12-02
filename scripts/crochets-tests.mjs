// scripts/crochets-tests.mjs — QUALITE-1
// Crochets de chargement pour `npm test` (node --test). Le code du front est écrit pour Vite, qui accepte deux formes
// que Node refuse : les imports relatifs SANS extension (« ./modele ») et les composants .tsx. Ces crochets ne
// changent rien au code testé ; ils ne servent qu'au lanceur de tests :
//   · résolution : un import relatif sans extension introuvable est cherché en .ts, .tsx, /index.ts, /index.tsx ;
//   · chargement : un fichier .tsx est transformé par esbuild (JSX automatique, comme Vite), en mémoire.
// ESBUILD_MODULE (facultatif, jamais deviné) : chemin du main.js d'un AUTRE paquet esbuild, pour une VM Linux dont
// le node_modules ne porte que le binaire Windows. Il sert à la transformation des .tsx ET remplace « esbuild »
// pour les tests qui le chargent eux-mêmes (require compris). Sous Windows : ne pas le poser.
import * as module from 'node:module';
import { pathToFileURL } from 'node:url';
module.register('./crochets-tests-impl.mjs', import.meta.url);
const autreEsbuild = process.env.ESBUILD_MODULE;
if (autreEsbuild && typeof module.registerHooks === 'function') {
  const cible = pathToFileURL(autreEsbuild).href;
  module.registerHooks({ resolve: (s, c, next) => (s === 'esbuild' ? { url: cible, shortCircuit: true } : next(s, c)) });
}
