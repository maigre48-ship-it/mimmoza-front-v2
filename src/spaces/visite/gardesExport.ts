// src/spaces/visite/gardesExport.ts
// GLB-EXPORT-1 (16/12/2026) — deux gardes pour « Images & film pro » (export .glb, commande d'images) :
//
//   suivreMontage(ref) : effet React qui remet ref.current à true AU MONTAGE et à false au démontage.
//     Cause du blocage du 16/12 : le panneau faisait `useRef(true)` + `useEffect(() => () => { ref.current = false })`.
//     En développement, React (StrictMode) monte, démonte puis remonte chaque composant : le démontage simulé passait
//     ref.current à false et rien ne le remettait à true. L'export se terminait bien, mais le panneau croyait être
//     démonté : il n'offrait pas les fichiers et ne quittait jamais l'état « Export de la maquette 3D… ».
//
//   avecDelaiDeGarde(promesse, ms, message) : rejette avec un message clair si la promesse n'aboutit pas à temps,
//     au lieu de laisser la roue tourner sans fin.
// =============================================================================

/** Délai de garde de l'export .glb de la maquette (les plus grosses maquettes s'exportent en moins de 30 s). */
export const DELAI_EXPORT_MAQUETTE_MS = 120_000;

export const MESSAGE_DELAI_EXPORT =
  "l'export de la maquette 3D n'a pas abouti en 2 minutes. Rechargez la page (F5) puis réessayez ; si cela se reproduit, signalez-le à Mimmoza.";

/** Effet de montage : à passer tel quel à useEffect(suivreMontage(ref), []). */
export function suivreMontage(ref: { current: boolean }): () => () => void {
  return () => {
    ref.current = true;
    return () => {
      ref.current = false;
    };
  };
}

/** La promesse, ou un rejet `Error(message)` après `ms` millisecondes ; le minuteur est toujours libéré. */
export function avecDelaiDeGarde<T>(promesse: Promise<T>, ms: number, message: string): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const garde = new Promise<never>((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new Error(message)), ms);
  });
  return Promise.race([promesse, garde]).finally(() => {
    if (minuteur !== undefined) clearTimeout(minuteur);
  });
}
