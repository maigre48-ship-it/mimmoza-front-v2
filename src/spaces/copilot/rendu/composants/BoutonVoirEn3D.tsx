// src/spaces/copilot/rendu/composants/BoutonVoirEn3D.tsx
// =============================================================================
// « Voir en 3D » sur la carte « plan reconnu » du chat : le plan (PDF vectoriel ou DXF) est repris tel quel — gardé
// dans l'onglet s'il a été lu sur cet appareil, sinon relu depuis les pièces jointes de l'utilisateur — puis ouvert
// dans la maquette 3D (/maquette-3d), qui le lit à nouveau SUR L'APPAREIL (aucun jeton). Depuis la maquette :
// finitions, extérieur, jardin, et « Images & film pro ».
// =============================================================================
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box } from 'lucide-react';
import { deposerPlanEnAttente } from '../../../../lib/maquette3d/planLocal';

/** Seuls les PDF vectoriels et les DXF se lisent sur l'appareil pour la maquette. */
export const planOuvrableEn3D = (fichier: string): boolean => /\.(pdf|dxf)$/i.test(fichier);

const MIME: Record<string, string> = { pdf: 'application/pdf', dxf: 'application/dxf' };

export function BoutonVoirEn3D({ fichier, chemin }: { fichier: string; chemin: string | null }) {
  const naviguer = useNavigate();
  const [etat, setEtat] = useState<string | null>(null);
  if (!planOuvrableEn3D(fichier)) return null;
  const ouvrir = async (): Promise<void> => {
    setEtat('Préparation du plan…');
    let blob: Blob | null = null;
    try {
      const { cheminDuPlanDeLOnglet, planDeLOnglet } = await import('../../plans-navigateur/reponsesPlan');
      const c = chemin ?? cheminDuPlanDeLOnglet(fichier);
      blob = c ? planDeLOnglet(c)?.fichier ?? null : null;
      if (!blob && c) {
        // Plan lu par le service de calcul (ou page rechargée) : copie déposée dans les pièces jointes du compte.
        const [{ supabase }, { BUCKET_PIECES_JOINTES }] = await Promise.all([import('@/lib/supabaseClient'), import('../../pieces-jointes/piecesJointesLogique')]);
        const { data } = await supabase.storage.from(BUCKET_PIECES_JOINTES).download(c);
        blob = data ?? null;
      }
    } catch {
      blob = null;
    }
    if (blob) {
      const ext = fichier.split('.').pop()?.toLowerCase() ?? '';
      deposerPlanEnAttente(new File([blob], fichier, { type: blob.type || MIME[ext] || 'application/octet-stream' }));
      naviguer('/maquette-3d');
      return;
    }
    setEtat("Le plan n'est plus disponible ici : déposez-le de nouveau sur la page de la maquette 3D.");
    naviguer('/maquette-3d');
  };
  return (
    <div className="mzr-actions">
      <button type="button" className="mzr-bouton" onClick={() => void ouvrir()} disabled={etat === 'Préparation du plan…'}
        title="Ouvrir ce plan en maquette 3D : visite, aménagement, finitions, extérieur, images et film">
        <Box size={16} aria-hidden /> Voir en 3D
      </button>
      {etat && <span className="mzr-secondaire" role="status">{etat}</span>}
    </div>
  );
}

export default BoutonVoirEn3D;
