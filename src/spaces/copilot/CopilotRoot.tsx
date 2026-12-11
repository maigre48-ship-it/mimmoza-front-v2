// src/spaces/copilot/CopilotRoot.tsx
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { CopilotDrawer } from './components/CopilotDrawer';
import { CopilotFloatingButton } from './components/CopilotFloatingButton';
import { useCopilotStore } from './store/copilotStore';
import { isLandingRoute } from './welcome/copilotWelcome';
import { userStorage } from "@/lib/storage/userScopedStorage";

// Routes ou le Copilot ne doit PAS apparaitre.
// NB : l'accueil (/dashboard) n'est PLUS masque -> il sert le bot scripte.
const HIDDEN_PREFIXES = [
  '/login', '/connexion', '/inscription',
  '/cgv', '/cgu', '/politique-confidentialite', '/mentions-legales',
  '/admin',
  '/compte', '/account', '/abonnement', '/jetons',
  '/marchand-de-bien/planning',   // Rendu travaux (investisseur)
  // Visites 360° et maquettes 3D : pages plein écran montrées aux clients, sans rapport avec la parcelle.
  '/visite/', '/maquette-3d',
  // '/opportunites' et '/apporteur' RETIRÉS de cette liste : ce sont deux
  // espaces métier complets — opportunités détectées, dépôt et pool d'affaires
  // — où l'utilisateur a autant besoin du copilote qu'ailleurs. Les masquer
  // n'avait aucune justification fonctionnelle, contrairement aux pages de
  // compte, de facturation et d'administration ci-dessus, qui ne portent
  // aucune donnée immobilière.
];

// Routes cachees en correspondance EXACTE (evite qu'un prefixe '/' cache tout).
const HIDDEN_EXACT = [
  '/',            // page d'entree : analyse express + connexion
  '/decouvrir',   // presentation de Mimmoza (visiteurs non connectes)
];

function isHidden(pathname: string): boolean {
  if (HIDDEN_EXACT.includes(pathname)) return true;
  return HIDDEN_PREFIXES.some((p) => pathname.startsWith(p));
}

const WELCOME_KEY = 'mimmoza_copilot_welcome_v1';

export function CopilotRoot() {
  const location = useLocation();
  const openCopilot = useCopilotStore((s) => s.openCopilot);
  const closeCopilot = useCopilotStore((s) => s.closeCopilot);

  useEffect(() => {
    const path = location.pathname;

    if (isLandingRoute(path)) {
      // Auto-ouverture une seule fois (le drawer affichera le bot scripte).
      let seen = true;
      try { seen = userStorage.getItem(WELCOME_KEY) === '1'; } catch { /* no-op */ }
      if (!seen) {
        openCopilot();
        try { userStorage.setItem(WELCOME_KEY, '1'); } catch { /* no-op */ }
      }
    } else {
      // Tout changement de route hors accueil ferme le Copilot.
      closeCopilot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  if (isHidden(location.pathname)) return null;

  return (
    <>
      <CopilotFloatingButton />
      <CopilotDrawer />
    </>
  );
}