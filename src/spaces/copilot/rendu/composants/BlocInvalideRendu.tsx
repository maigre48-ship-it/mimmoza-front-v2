// src/spaces/copilot/rendu/composants/BlocInvalideRendu.tsx
// UI-2 — Repli lisible d'un bloc refusé par le validateur (ou d'un composant qui a échoué à l'affichage).
import { texteFallback, type BlocInvalide } from '@shared/conversation/blocs';

export function BlocInvalideRendu({ bloc }: { bloc: BlocInvalide }) {
  return <p className="mzr-repli" role="status">{texteFallback(bloc)}</p>;
}
