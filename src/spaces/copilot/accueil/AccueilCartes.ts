// src/spaces/copilot/accueil/AccueilCartes.ts
// =============================================================================
// Intégration MPP 2 — grille d'accueil de /mimmozia (9 cartes, style UI-1) + « Voir toutes les analyses » (anciennes
// entrées, aucune ne disparaît). Écrit sans JSX (React.createElement) pour être rendu par les tests node --test
// (renderToStaticMarkup) sans outil de compilation. Données et règles : cartesAccueil.ts.
// Accessibilité : liste de boutons natifs (clavier), « bientôt » dans le nom accessible, explications annoncées dans
// une zone `role="status"`, bouton de dépliage avec aria-expanded / aria-controls.
// =============================================================================
import { createElement as h, useId, useState, type ReactElement } from 'react';
import {
  Boxes, Calculator, ChevronDown, Clapperboard, ClipboardList, DraftingCompass, FileUp, LandPlot, LineChart, Ruler, type LucideIcon,
} from 'lucide-react';
import { activerCarte, cartesAccueil, nomAccessible, type CarteAccueil, type ModuleGrilleAccueil } from './cartesAccueil.ts';

const ICONES: Readonly<Record<string, LucideIcon>> = {
  'deposer-plan': FileUp, 'mission-complete': ClipboardList, 'etudier-terrain': LandPlot, 'etude-marche': LineChart,
  faisabilite: Ruler, 'bilan-promoteur': Calculator, 'bim-cout': Boxes, 'plans-architecte': DraftingCompass, visuels: Clapperboard,
};

export interface AnalyseHistorique { readonly title: string; readonly subtitle: string; readonly icon: LucideIcon; readonly onClick: () => void }

export interface AccueilCartesProps {
  readonly lecturePlans: boolean;
  /** ACCUEIL-CARTES-1 : modules de la grille active publiée (état des cartes) ; absent/null = états du code. */
  readonly grille?: readonly ModuleGrilleAccueil[] | null;
  readonly onPreremplir: (texte: string) => void;
  readonly onOuvrirFichiers: () => void;
  /** Anciennes entrées (estimer un bien, rentabilité, DPE, opportunités…), dépliées par « Voir toutes les analyses ». */
  readonly analysesHistoriques: readonly AnalyseHistorique[];
  /** Pour les tests : état initial du dépliage. */
  readonly deplieInitial?: boolean;
}

function Carte({ c, onClick }: { c: CarteAccueil; onClick: () => void }): ReactElement {
  const Icone = ICONES[c.id] ?? FileUp;
  return h('li', { className: 'mpp-accueil__item' },
    h('button', { type: 'button', className: `mpp-accueil__carte${c.etat === 'bientot' ? ' mpp-accueil__carte--bientot' : ''}`, 'data-carte': c.id, 'aria-label': nomAccessible(c), onClick },
      h('span', { className: 'mpp-accueil__icone', 'aria-hidden': true }, h(Icone, { size: 18, strokeWidth: 1.75 })),
      h('span', { className: 'mpp-accueil__texte' },
        h('span', { className: 'mpp-accueil__titre' }, c.titre, c.etat === 'bientot' ? h('span', { className: 'mpp-accueil__bientot', 'aria-hidden': true }, 'bientôt') : null),
        h('span', { className: 'mpp-accueil__explication' }, c.explication))));
}

export function AccueilCartes(p: AccueilCartesProps): ReactElement {
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [deplie, setDeplie] = useState(Boolean(p.deplieInitial));
  const idAutres = useId();
  const cartes = cartesAccueil({ lecturePlans: p.lecturePlans, grille: p.grille ?? null });
  const effets = { preremplir: p.onPreremplir, ouvrirFichiers: p.onOuvrirFichiers, annoncer: setAnnonce };
  return h('section', { className: 'mpp-accueil', 'aria-label': 'Ce que Mimmo peut faire' },
    h('ul', { className: 'mpp-accueil__grille', role: 'list' }, cartes.map((c) => h(Carte, { key: c.id, c, onClick: () => activerCarte(c, effets) }))),
    h('p', { className: 'mpp-accueil__annonce', role: 'status', 'aria-live': 'polite' }, annonce ?? ''),
    h('button', { type: 'button', className: 'mpp-accueil__toutes', 'aria-expanded': deplie, 'aria-controls': idAutres, onClick: () => setDeplie((d) => !d) },
      deplie ? 'Masquer les autres analyses' : 'Voir toutes les analyses', h(ChevronDown, { size: 14, 'aria-hidden': true, className: deplie ? 'is-ouvert' : undefined })),
    h('ul', { id: idAutres, className: 'mpp-accueil__autres', role: 'list', hidden: !deplie },
      p.analysesHistoriques.map((a) => h('li', { key: a.title, className: 'mpp-accueil__item' },
        h('button', { type: 'button', className: 'mpp-accueil__carte mpp-accueil__carte--compacte', 'aria-label': `${a.title} — ${a.subtitle}`, onClick: a.onClick },
          h('span', { className: 'mpp-accueil__icone', 'aria-hidden': true }, h(a.icon, { size: 16, strokeWidth: 1.75 })),
          h('span', { className: 'mpp-accueil__texte' }, h('span', { className: 'mpp-accueil__titre' }, a.title), h('span', { className: 'mpp-accueil__explication' }, a.subtitle)))))));
}
