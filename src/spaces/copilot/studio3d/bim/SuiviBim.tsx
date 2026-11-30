// src/spaces/copilot/studio3d/bim/SuiviBim.tsx — BIM-04 : compte rendu du Studio d'un geste BIM (boutons, réglages).
import { useCommandesStudio } from '../pontCommandesSite';
import { ResultatCommandeStudio, ouvrirLeStudio } from '../CarteCommandeStudio';

export function SuiviBim({ appelIds }: { appelIds: readonly string[] }) {
  const parAppel = useCommandesStudio((s) => s.parAppel);
  const suivis = appelIds.map((id) => parAppel[id]).filter((x): x is NonNullable<typeof x> => !!x);
  if (suivis.length === 0) return null;
  return <>{suivis.map((s) => <ResultatCommandeStudio key={s.requeteId || s.appelId || s.libelle} suivi={s} onOuvrirStudio={() => ouvrirLeStudio('batiment', 'batiment')} />)}</>;
}
