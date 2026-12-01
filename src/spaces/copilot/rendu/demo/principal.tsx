// src/spaces/copilot/rendu/demo/principal.tsx
// UI-2 — Point d'entrée de la page de démonstration (index.html du même dossier). Hors développement : refus.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Demo } from './Demo';
import '../../../../index.css';
import '../../components/CopilotMessage.css';

const racine = document.getElementById('racine')!;
if (!import.meta.env.DEV) {
  racine.textContent = 'Page de démonstration réservée au développement.';
} else {
  createRoot(racine).render(<StrictMode><Demo /></StrictMode>);
}
