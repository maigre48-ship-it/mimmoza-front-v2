// supabase/functions/_shared/auth/exigerAppelant.ts
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — enveloppe de contrôle d'appelant pour les
// Edge Functions déployées avec verify_jwt = false (la passerelle laisse tout
// passer : c'est au code de vérifier). Réutilise identifierAppelant() et
// reponseNonAutorise() de ./appelant.ts (SÉCURITÉ P0), sans rien y changer.
//
//   serve(exigerAppelant(['service', 'utilisateur'], corsHeaders, async (req) => { … }));
//
// · OPTIONS (pré-vol CORS) passe sans contrôle : le navigateur n'y joint jamais
//   d'en-tête Authorization ; le gestionnaire répond comme avant.
// · Sinon l'appelant est identifié AVANT que le gestionnaire ne lise le corps ;
//   refus = 401 JSON { success: false, error: 'UNAUTHORIZED' } avec les en-têtes
//   CORS de la fonction (le navigateur peut lire le refus).
// =============================================================================
import { identifierAppelant, reponseNonAutorise, type OptionsAppelant, type TypeAppelant } from './appelant.ts';

export type Gestionnaire = (req: Request) => Response | Promise<Response>;

export function exigerAppelant(
  accepter: readonly TypeAppelant[],
  entetes: Record<string, string>,
  gestionnaire: Gestionnaire,
  o: OptionsAppelant = {},
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return await gestionnaire(req);
    if (!(await identifierAppelant(req, accepter, o))) return reponseNonAutorise(entetes);
    return await gestionnaire(req);
  };
}
