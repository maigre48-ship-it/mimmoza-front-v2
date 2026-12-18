// src/spaces/copilot/components/CopilotMessage.tsx
import type { Mission } from '../agent/agent.types';
import type { ChatMessage } from '../types/copilot.types';
import { CopilotWebResearchCard } from './CopilotToolCallCard';
import { CopilotApiResultCard } from './CopilotApiResultCard';
import { CopilotFinancialCard } from './CopilotFinancialCard';
import { CopilotActionCard } from './CopilotActionCard';
import { isActionTool, readAction, sameAction } from '../actions/copilotActions';
import { useCopilotStore } from '../store/copilotStore';
import { COPILOT_THEME as T } from './copilotTheme';
import { Download } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { exportCopilotResponseToPdf, markdownToSafeHtml } from '../utils/exportCopilotPdf';
import { htmlLisible, mettreEnForme } from '../utils/lisibilite';
import { hypotheseEnToutesLettres } from '../utils/hypotheseLisible';
import { structurerRapportFactuel } from '../utils/rapportAnalyse';
import { decouperSegments } from '../charts/copilotChart.types';
import { buildParcelDossier } from '../dossier/parcelDossier';
import './CopilotMessage.css';
import { isGeoCall } from '../maps/thematicMapModel';
import { CopilotRenderBoundary } from './CopilotRenderBoundary';
import { tertiaryReview } from '../results/tertiaryReview';
// LOT C3 : une carte par contenu (doublons masqués) ; un appel resté « en cours » après la fin de la réponse est dit interrompu.
import { preparerCartes } from '../results/cartesAffichees';
import { FollowupProposalCard } from '../followup/FollowupProposalCard';
import { withoutJarvisDraft } from '../studio3d/jarvisDraft';
import { useCopilotStreaming } from '../hooks/useCopilotStreaming';
import { trackFire } from '@/lib/mimmozia/track';
import { CarteDevisMission } from '../agent/CarteDevisMission';
import { devisAAfficher, estAppelDevis } from '../agent/agentLogique';
import { phraseStudioSansConception } from '../agent/projet3DMission';
// TOUT-EN-LIGNE-1 : carte « Ouvrir la maquette 3D » (3D préparée ou maquette proposée par M07), interrupteur du site.
import { CONVERGENCE_3D_SITE_ACTIF } from '@/lib/maquette3d/convergence';
import { cartesMaquette3D } from '../studio3d/carteMaquette3D';
import { CarteMaquette3D } from '../studio3d/BoutonMaquette3D';
// MISSION-PARCOURS-1 : bloc « Et maintenant ? » en tête de la réponse de la mission à la carte la plus récente.
import { actionsEtMaintenant, missionLivreeDesMessages } from '../studio3d/missionLivree';
import { EtMaintenantMission } from '../studio3d/EtMaintenantMission';
// LIVRABLES-UX-1 : bouton de la maquette proposée (M07) sous son bloc, dans le rendu riche (plus seulement en bas).
import { carteMaquetteEnLigne } from '../rendu/sectionsMission';
import { MaquettesDuMessage } from '../rendu/contexte';
import { CarteSuiviRendu } from '../studio3d/CarteSuiviRendu';
import { appelsSuiviRemplaces, cartesSuivi } from '../studio3d/suiviRenduChat';
import { CarteBriefCreatif } from '../studio3d/CarteBriefCreatif';
// LOT X3 (14/11/2026) — parcours « extension de maison » : carte des valeurs et de leurs statuts (calculés par le serveur).
import { CarteExtensionMaison } from '../studio3d/CarteExtensionMaison';
// LOT G7 (18/11/2026) — variantes d'extension (V1, V2…) côte à côte, sous la dernière carte du parcours.
import { CarteVariantesExtension } from '../studio3d/CarteVariantesExtension';
import { variantesDeConversation } from '../studio3d/variantesChat';
// FINITIONS 18/11 — carte « Utiliser cette photo pour l'image ? » (mode d'accord « bouton » côté serveur).
import { CarteAccordPhoto } from '../studio3d/CarteAccordPhoto';
import { dernierAppelPhotoProjet, lireDemandeAccordPhoto, OUTILS_PHOTO_PROJET } from '@/lib/studio/accordPhoto';
import { lireVueExtension, OUTIL_EXTENSION_MAISON } from '../studio3d/extensionMaison';
// VIS-22 (23/11/2026) — « dessiner le bâtiment » : carte « Votre bâtiment » (ce que Mimmo a compris, modifiable, UN bouton).
import { CarteDescriptionBatiment } from '../studio3d/CarteDescriptionBatiment';
import { lireCarteBatiment } from '../studio3d/descriptionBatimentChat';
import { sansBlocDescription } from '@/lib/studio/descriptionBatiment';
// VIS-25 lot B : carte « Votre bâtiment » du modèle composé (dessiner n'importe quoi, retouches en parlant).
import { CarteModeleBatiment } from '../studio3d/CarteModeleBatiment';
// VIS-45 : commande du chat exécutée par le Studio (compte rendu, plans) et activité du Studio rattachée au message.
import { CarteCommandeStudio, LignesStudio } from '../studio3d/CarteCommandeStudio';
import { lireCarteCommande, OUTIL_GRILLE_VENTE } from '../studio3d/pontCommandesSite';
// VIS-85 (VIS-83) : cartes « Variantes de façade » et « Finitions du lot » (outils variantes_facade / configurateur_lot).
import { CartesVis83Chat } from '../studio3d/CartesVis83Chat';
import { lireCartesVis83 } from '../studio3d/vis83Chat';
// BIM-04 : carte « BIM & coût des travaux » (outil bim_cout_travaux).
import { CarteBimChat } from '../studio3d/bim/CarteBimChat';
import { lireCarteBim } from '../studio3d/bim/bimChat';
// VIS-71 : cartes des lots du 27/11 — quartier (VIS-70), grille de vente (VIS-67), dossier client mis en évidence (VIS-60).
import { CarteQuartierChat } from '@/spaces/quartier/CarteQuartierChat';
import { lireCarteQuartier } from '@/lib/quartier/texteAtouts';
// Extensions explicites : CarteGrilleVente.tsx et carteGrilleVente.ts ne diffèrent que par la casse (Windows).
import { CarteGrilleVente } from '@/lib/vente/CarteGrilleVente.tsx';
import { lireCarteGrilleVente } from '@/lib/vente/carteGrilleVente.ts';
import { signalerDossierClient } from '@/lib/studio/dossierClient/evenement';
import { lireCarteModele } from '../studio3d/modeleBatimentChat';
// VIS-46 : films commandés par le chat — carte « Scénario du film » (seule commande du film) ; bloc du clic masqué.
import { CarteScenarioFilm } from '../studio3d/CarteScenarioFilm';
// VIS-57 : « Habiller le projet » demandé par le serveur avant le devis d'une image ou d'une visite (ou d'un film).
import { CarteHabillageProjet } from '../studio3d/CarteHabillageProjet';
import { lireDemandeHabillage } from '@/lib/studio/habillageProjet';
import { lireCarteScenarios } from '../studio3d/scenarioFilmChat';
import { lireBlocScenario, sansBlocScenario } from '@/lib/studio/filmsChat';
import { sansBlocReference } from '@/lib/studio/modeleBatimentMessage';
// Lot brief-unifié : avec le panneau Espace 3D, le chat n'affiche qu'une ligne qui ouvre l'habillage dans le panneau.
import { LigneHabillage } from '../studio3d/LigneHabillage';
// LOT P2 (11/11/2026) — image dans sa rue : carte « Fond de l'image » sous le devis d'une image.
import { ChoixFondImage } from '../studio3d/ChoixFondImage';
// LOT X9 (17/11/2026) — rendu d'extension non lancé faute de vraie photo : « Envoyer une photo de ma maison ».
import { DemandePhotoMaison } from '../studio3d/DemandePhotoMaison';
import { lireDemandePhotoMaison } from '@/lib/studio/photoReelle';
import type { DemandeBrief } from '../studio3d/briefCreatif';
import { demandePreremplie, lireBlocBrief, lireDemandeBrief } from '../studio3d/briefCreatif';
import { habillageDeLaConversation } from '@/spaces/promoteur/shared/briefProjet.store';
// VIS-17 : bloc ```mimmoza-parcours``` (aperçu validé) masqué dans la bulle de l'utilisateur.
import { lireBlocParcours } from '@/lib/studio/parcours';
import { ChoixCliquables, type RemplirSaisie } from './ChoixCliquables';
import { choixTerrainDeSecours, lireBlocChoix, situationChoix } from '../utils/choixCliquables';
// LOT D1 : réponse longue → aperçu dans le fil + document complet dans le panneau.
import { ApercuDocument } from '../document/ApercuDocument';
import { estReponseDocument } from '../document/documentModele';
import { useDocumentUi } from '../document/documentUi.store';
// UI-2 (MPP) : réponses structurées — blocs du contrat `_shared/conversation/blocs.ts` rendus par un registre fermé.
import { extraireRendus, texteBulleUtilisateur } from '../rendu/extraction';
import { sourcesRelecturePlans } from '../rendu/relecturePlan';
const CopilotThematicMaps = lazy(() => import('../maps/CopilotThematicMaps').then(m => ({ default: m.CopilotThematicMaps })));

// recharts pèse plusieurs centaines de Ko et n'est utilisé QUE par les
// graphiques, réservés au mode `report` (offre Pro). Un import statique
// l'aurait fait entrer dans le chunk du chat pour tout le monde, y compris les
// comptes qui n'en verront jamais un seul.
const CopilotChart = lazy(() =>
  import('../charts/CopilotChart').then((m) => ({ default: m.CopilotChart })),
);
// UI-2 : module des composants chargé seulement pour un message qui porte des blocs (anciens messages : rien).
const RenduRiche = lazy(() => import('../rendu/RenduRiche').then((m) => ({ default: m.RenduRiche })));
// Intégration MPP 2 : carte « plan reconnu » (outil analyser_plan), chargée seulement si un message en porte une.
const CartesPlan = lazy(() => import('../rendu/composants/CartePlanReconnu').then((m) => ({ default: m.CartesPlan })));
const ParcelDecisionDossier = lazy(() =>
  import('../dossier/ParcelDecisionDossier').then((m) => ({ default: m.ParcelDecisionDossier })),
);
// DOSSIER-BANQUE-1 : dossier banque et brochure (PDF / Word) sous la dernière réponse, chargés à l'affichage.
const DocumentsProjet = lazy(() => import('./DocumentsProjet').then((m) => ({ default: m.DocumentsProjet })));

type MessageProps = {
  onVisualiserMission?: (mission: Mission) => void;
  message: ChatMessage; question?: string | null; conversationId?: string | null; onSend?: (text: string) => void;
  /** LOT CHOIX-CLIQUABLES : écrit dans le champ de saisie du chat (sans envoyer). */
  onRemplirSaisie?: RemplirSaisie;
  /** Lot brief-unifié : ouvre l'habillage dans le panneau Espace 3D (absent : carte complète dans le fil, comme avant). */
  onOuvrirHabillage?: (demande: DemandeBrief) => void;
};

export function CopilotMessage(props: MessageProps) {
  return <CopilotRenderBoundary key={props.message.id} label="Réponse" fallback={<div role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: 12 }}>
    <p>Un élément de cette réponse n’a pas pu être affiché. Voici le texte reçu :</p>
    {props.message.text || 'La réponse est en cours de réception…'}
    {props.message.error && <p>{props.message.error}</p>}
  </div>}><CopilotMessageContent {...props} /></CopilotRenderBoundary>;
}

/** VIS-71 — appels `studio_dossier_client` déjà signalés (un seul signal par appel, rechargements compris). */
const DOSSIERS_SIGNALES = new Set<string>();

function CopilotMessageContent({ message, question, conversationId, onSend, onVisualiserMission, onRemplirSaisie, onOuvrirHabillage }: MessageProps) {
  // MULTI-PARCELLES-UI-2 : le configurateur de mission peut écrire une demande dans la zone de saisie (sans l'envoyer).
  const preRemplir = useMemo(() => (onRemplirSaisie ? (texte: string) => onRemplirSaisie(() => texte) : undefined), [onRemplirSaisie]);
  const isUser = message.role === 'user';
  const actionRuns = useCopilotStore((s) => s.actionRuns);
  const messages = useCopilotStore((s) => s.messages);
  // Réponse arrêtée ou coupée avant la fin : « Reprendre » relit la réponse
  // complète en base (sans coût) ou demande la suite une seule fois.
  const incomplet = useCopilotStore((s) => Boolean(s.incomplets?.[message.id]));
  const { resume } = useCopilotStreaming();
  // UI-2 : blocs validés (sorties d'outils, flux, ```mimmoza-blocs```) ; texte sans les blocs techniques.
  const rendus = useMemo(() => extraireRendus(message), [message]);
  // RELECTURE-PLANS-1 : pièce jointe relisible de chaque carte « plan reconnu » (relecture visuelle, validée pièce par pièce).
  // RELECTURE-PLANS-2 : avec l'entrée de la lecture (mêmes fichiers et réponses) pour écrire les corrections dans le projet.
  const sourcesRelecture = useMemo(() => (rendus.plans.length ? sourcesRelecturePlans(message.toolCalls, message.createdAt, Date.now(), { avecEntree: true }) : []), [rendus.plans.length, message.toolCalls, message.createdAt]);
  // VIS-60 / VIS-71 : Mimmo propose le dossier client (outil studio_dossier_client, `pret`) → le bouton de l'Espace 3D
  // se met en évidence. Une fois par appel ; aucune préparation automatique.
  useEffect(() => {
    if (!conversationId || message.status !== 'complete') return;
    for (const tc of message.toolCalls) {
      if (DOSSIERS_SIGNALES.has(tc.id)) continue;
      if (signalerDossierClient(conversationId, tc)) DOSSIERS_SIGNALES.add(tc.id);
    }
  }, [conversationId, message.status, message.toolCalls]);
  // DOSSIER-BANQUE-1 : conversation jusqu'à ce message ; boutons du dossier seulement sous la dernière réponse.
  const messagesProjet = useMemo(() => { const i = messages.findIndex((m) => m.id === message.id); return i < 0 ? [] : messages.slice(0, i + 1); }, [messages, message.id]);
  const estDerniereReponse = useMemo(() => [...messages].reverse().find((m) => m.role === 'assistant')?.id === message.id, [messages, message.id]);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | 'docx' | 'pptx' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Recalculé à chaque paquet de tokens pendant le streaming : c'est ce qui
  // permet au graphique d'apparaître dès que son bloc se referme, sans attendre
  // la fin de la réponse.
  const dossier = useMemo(() => buildParcelDossier(message.toolCalls, message.createdAt), [message.toolCalls, message.createdAt]);
  const { visibleText, factualReport } = useMemo(() => {
    const texte = rendus.texteVisible;
    if (!dossier || message.status !== 'complete') return { visibleText: texte, factualReport: '' };
    const match = /(^|\n)#{1,3}\s+Ce qu['’]il faut retenir\b/im.exec(texte);
    if (!match || match.index < 100) return { visibleText: texte, factualReport: '' };
    const splitAt = match.index + match[1].length;
    return { visibleText: texte.slice(splitAt), factualReport: texte.slice(0, splitAt).trim() };
  }, [dossier, message.status, rendus.texteVisible]);
  // LOT CHOIX-CLIQUABLES : le bloc ```mimmoza-choix n'est jamais affiché tel quel (puces sous le texte).
  const choix = useMemo(() => {
    const lu = lireBlocChoix(visibleText);
    // 24/11 : confirmation du terrain demandée sans bloc → deux boutons Oui / Non quand même.
    return lu.bloc || isUser ? lu : { ...lu, bloc: choixTerrainDeSecours(lu.visible) };
  }, [visibleText, isUser]);
  const segments = useMemo(() => decouperSegments(withoutJarvisDraft(choix.visible)), [choix.visible]);
  // LOT F1 : la première phrase-réponse n'est mise en évidence qu'une fois la réponse complète.
  const premierTexte = segments.findIndex((s) => s.kind !== 'chart');

  const linkedQuestion = question ?? (() => {
    const index = messages.findIndex((item) => item.id === message.id);
    // Brief créatif : le bloc technique n'est ni affiché ni exporté (seule la ligne lisible).
    for (let i = index - 1; i >= 0; i--) if (messages[i].role === 'user') return lireBlocBrief(messages[i].text).visible;
    return null;
  })();
  const decisionLimits = tertiaryReview(linkedQuestion, message.toolCalls);
  // Agent autonome : une carte de devis par mission proposée (sans doublon).
  const devisMissions = useMemo(() => devisAAfficher(message.toolCalls, message.status === 'streaming'), [message.toolCalls, message.status]);
  // LOT C3 : cartes de résultat au contenu identique → une seule ; appel sans réponse à la fin du message → « interrompu ».
  const cartesResultat = useMemo(() => preparerCartes(message.toolCalls, message.status), [message.toolCalls, message.status]);
  // LOT E1-suivi : carte de suivi vivante d'un rendu Studio (dernier appel qui cite chaque travail).
  const suivisRendu = useMemo(() => cartesSuivi(messages), [messages]);
  const variantesExtension = useMemo(() => variantesDeConversation(messages), [messages]);
  const appelPhotoCourant = useMemo(() => dernierAppelPhotoProjet(messages), [messages]);
  // LOT P2 : un appel de suivi plus ancien (sortie figée « en_attente ») renvoie vers la carte vivante du même travail.
  const suivisRemplaces = useMemo(() => appelsSuiviRemplaces(messages), [messages]);
  // LOT CHOIX-CLIQUABLES : puces actives sur le dernier message seulement ; sinon figées avec la réponse donnée.
  // La carte « Brief créatif » fait déjà le choix d'habillage : pas de puces en double sous elle.
  const situation = useMemo(() => situationChoix(messages, message.id), [messages, message.id]);
  const carteBriefDemandee = message.toolCalls.some((tc) => lireDemandeBrief(tc)?.origine === 'demande');
  // LOT D1 : seulement si un panneau document est monté (sinon affichage complet, comme avant).
  const panneauDocument = useDocumentUi((s) => s.hotes > 0);
  const enDocument = !isUser && panneauDocument && message.status === 'complete' && estReponseDocument(choix.visible);
  // Ouverture automatique quand une réponse longue VIENT de se terminer (pas à la relecture d'une conversation).
  const statutPrecedent = useRef(message.status);
  useEffect(() => {
    const avant = statutPrecedent.current;
    statutPrecedent.current = message.status;
    if (enDocument && avant === 'streaming') useDocumentUi.getState().ouvrir({ genre: 'reponse', messageId: message.id, question: linkedQuestion });
  }, [enDocument, message.status, message.id, linkedQuestion]);

  const handleResponseExport = async (format: 'pdf' | 'xlsx' | 'docx' | 'pptx') => {
    if (exporting) return;
    setExporting(format); setExportError(null);
    try {
      if (format === 'pdf') {
        trackFire('report_download', { format: 'pdf' });
        const result = await exportCopilotResponseToPdf({ response: message, question: linkedQuestion });
        if (result === 'popup_blocked') setExportError('Autorisez les fenêtres contextuelles pour exporter le PDF.');
      } else {
        const { exportCopilotOffice } = await import('../exports/exportCopilotOffice');
        await exportCopilotOffice(format, { response: message, question: linkedQuestion });
      }
    } catch {
      setExportError('Le fichier n’a pas pu être préparé. Réessayez dans quelques instants.');
    } finally { setExporting(null); }
  };

  if (isUser) {
    // LOT BRIEF-CRÉATIF : le bloc ```mimmoza-brief``` (relu par le serveur) est masqué ; une pastille le signale.
    const blocBrief = lireBlocBrief(message.text);
    // VIS-22 : le bloc ```mimmoza-batiment``` du bouton « Reproduire en 3D » est masqué lui aussi ; une pastille le signale.
    // VIS-25 lot B : la référence du bâtiment dessiné (```mimmoza-modele-ref```) est masquée aussi (même pastille).
    const blocBatiment = sansBlocDescription(sansBlocReference(blocBrief.visible).visible);
    const blocParcours = lireBlocParcours(blocBatiment.visible);
    // VIS-46 : bloc ```mimmoza-scenario``` (clic de la carte « Scénario du film ») masqué ; une pastille le signale.
    const blocFilm = lireBlocScenario(blocParcours.visible);
    // UI-2 : bloc ```mimmoza-action``` (action d'un composant : projet, version, objet) masqué ; une pastille le signale.
    const blocAction = texteBulleUtilisateur(blocFilm ? sansBlocScenario(blocParcours.visible) : blocParcours.visible);
    const texteVisible = blocAction.visible;
    return (
      <div className="copilot-message copilot-message--utilisateur" style={{ display: 'flex', justifyContent: 'flex-end', margin: '10px 0' }}>
        <div className="copilot-message__bulle" style={{
          maxWidth: '82%', padding: '10px 14px', borderRadius: '14px 14px 4px 14px',
          background: T.userBubble, border: `1px solid ${T.border}`,
          color: T.text, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap',
        }}>
          {blocBrief.brief && <span style={{ display: 'inline-block', marginBottom: 4, padding: '1px 8px', borderRadius: 999, background: '#ede9fe', color: '#5b21b6', fontSize: 11, fontWeight: 600 }}>{blocBatiment.description ? 'Bâtiment à reproduire' : 'Brief créatif'}</span>}
          {blocBrief.brief && <br />}
          {blocParcours.apercuValide && <span style={{ display: 'inline-block', marginBottom: 4, padding: '1px 8px', borderRadius: 999, background: '#dcfce7', color: '#15803d', fontSize: 11, fontWeight: 600 }}>Aperçu validé</span>}
          {blocParcours.apercuValide && <br />}
          {blocFilm && <span style={{ display: 'inline-block', marginBottom: 4, padding: '1px 8px', borderRadius: 999, background: '#dbeafe', color: '#1e3a8a', fontSize: 11, fontWeight: 600 }}>Scénario du film</span>}
          {blocFilm && <br />}
          {blocAction.action && <span style={{ display: 'inline-block', marginBottom: 4, padding: '1px 8px', borderRadius: 999, background: '#e0f2fe', color: '#075985', fontSize: 11, fontWeight: 600 }}>Action</span>}
          {blocAction.action && <br />}
          {texteVisible}
        </div>
      </div>
    );
  }

  // Ordre de lecture (19/11) : les cartes qui attendent une action de l'utilisateur (devis, brief, suivi de
  // rendu, accord photo, proposition) sont rendues APRÈS le texte de Mimmo, qui y renvoie (« validez avec le
  // bouton… ») ; les résultats d'outils purement informatifs restent avant le texte.
  const rendreAppel = (tc: (typeof message.toolCalls)[number]) => {
            if (estAppelDevis(tc.name)) { const d = devisMissions.get(tc.id); return d ? <CarteDevisMission affichage={d} onSend={onSend} conversationId={conversationId} onVisualiserMission={onVisualiserMission} /> : null; }
            { const suivi = suivisRendu.get(tc.id); if (suivi) return <CarteSuiviRendu indice={suivi} onSend={onSend} />; }
            if (suivisRemplaces.has(tc.id)) return <p style={{ margin: '4px 0', color: T.textMuted, fontSize: 12 }}>Suivi de ce rendu : voir la carte à jour plus bas dans la conversation.</p>;
            // VIS-22 : description du bâtiment comprise par Mimmo → carte modifiable (à la place de la carte d'outil).
            { const batiment = lireCarteBatiment(tc); if (batiment) return <CarteDescriptionBatiment key={tc.id} carte={batiment} messageId={message.id} onSend={onSend} />; }
            // VIS-25 lot B : bâtiment dessiné (modèle composé) ou retouché → carte « Votre bâtiment » (à la place de la carte d'outil).
            { const modele = lireCarteModele(tc); if (modele) return <CarteModeleBatiment key={tc.id} carte={modele} messageId={message.id} onSend={onSend} />; }
            // VIS-67 / VIS-71 : grille de vente → synthèse (si les lots sont connus) + carte de la commande `grille-vente`
            // (envoi UNIQUE au Studio, compte rendu ; « Ouvrir le Studio » seulement si la commande attend).
            { const gv = tc.name === OUTIL_GRILLE_VENTE && tc.status !== 'running' ? lireCarteGrilleVente((tc.output as { data?: unknown } | null | undefined)?.data) : null;
              if (gv) { const cmd = lireCarteCommande(tc); return <><CarteGrilleVente carte={gv} />{cmd && <CarteCommandeStudio key={tc.id} carte={cmd} messageId={message.id} />}</>; } }
            // VIS-85 (VIS-83) : variantes de façade / finitions du lot → carte (un bouton par action) + carte de la commande.
            if (lireCartesVis83(tc)) return <CartesVis83Chat key={tc.id} tc={tc} messageId={message.id} conversationId={conversationId} />;
            if (lireCarteBim(tc)) return <CarteBimChat key={tc.id} tc={tc} messageId={message.id} conversationId={conversationId} />;
            // VIS-45 : le chat commande le Studio → carte de la commande (envoi unique, compte rendu, fichiers des plans).
            { const cmd = lireCarteCommande(tc); if (cmd) return <CarteCommandeStudio key={tc.id} carte={cmd} messageId={message.id} />; }
            // VIS-70 / VIS-71 : atouts du quartier → carte « Le quartier » et bouton « Ouvrir la page Quartier ».
            { const q = lireCarteQuartier(tc); if (q) return <CarteQuartierChat key={tc.id} carte={q} />; }
            // VIS-46 : scénarios de film proposés → carte modifiable, « Valider et lancer le film », « Aperçu ».
            { const film = lireCarteScenarios(tc); if (film) return <CarteScenarioFilm key={tc.id} carte={film} messageId={message.id} onSend={onSend} />; }
            { const hab = lireDemandeHabillage(tc); if (hab) return <CarteHabillageProjet key={tc.id} messageId={message.id} type={hab.type} onSend={hab.type === 'film' ? undefined : onSend} />; }
            { const photo = lireDemandePhotoMaison(tc); if (photo) return <DemandePhotoMaison requise={photo} contour={photo.contour} onSend={onSend} afficherTexte />; }
            // LOT BRIEF-CRÉATIF : demande de brief → carte à la place de la carte d'outil ; devis → carte + « Modifier l'habillage ».
            // LOT BRIEF-UNIFIÉ : panneau Espace 3D présent → une seule ligne compacte qui l'ouvre sur l'habillage.
            { const demandeLue = lireDemandeBrief(tc);
              // VIS-16 : carte d'action pré-remplie avec l'habillage du brief projet de l'étude (dit dans la carte).
              const demande = demandeLue ? demandePreremplie(demandeLue, habillageDeLaConversation(conversationId)) : null;
              if (demande) {
              const brief = onOuvrirHabillage
                ? <LigneHabillage demande={demande} messageId={message.id} onOuvrir={onOuvrirHabillage} onSend={onSend} />
                : <CarteBriefCreatif demande={demande} messageId={message.id} onSend={onSend} />;
              return demande.origine === 'demande' ? brief : <><CopilotApiResultCard call={tc} />{brief}<ChoixFondImage call={tc} demande={demande} messageId={message.id} onSend={onSend} /></>;
            } }
            { const accord = OUTILS_PHOTO_PROJET.has(tc.name) && tc.status !== 'running' ? lireDemandeAccordPhoto(tc.output) : null;
              if (accord && tc.name !== OUTIL_EXTENSION_MAISON) {
                const carte = cartesResultat.get(tc.id);
                return <><CarteAccordPhoto demande={accord} actif={appelPhotoCourant === tc.id} onSend={onSend} />{carte?.masquee ? null : <CopilotApiResultCard call={tc} occurrences={carte?.occurrences} interrompue={carte?.interrompue} />}</>;
              } }
            if (tc.name === OUTIL_EXTENSION_MAISON && tc.status !== 'running') {
              const vue = lireVueExtension(tc.output);
              const accord = lireDemandeAccordPhoto(tc.output);
              const carteAccord = accord ? <CarteAccordPhoto demande={accord} actif={appelPhotoCourant === tc.id} onSend={onSend} /> : null;
              if (vue) return <><CarteExtensionMaison vue={vue} />{carteAccord}{variantesExtension.appelId === tc.id && <CarteVariantesExtension variantes={variantesExtension.variantes} />}</>;
              if (carteAccord) return carteAccord;
            }
            // VIS-15 : 3D demandée sans conception (ou sur une conception qui ne couvre pas l'assiette) → une phrase claire.
            { const phrase = phraseStudioSansConception(tc); if (phrase) return <p key={tc.id} style={{ margin: '4px 0', color: T.textMuted, fontSize: 13 }}>{phrase}</p>; }
            if (tc.name === 'proposer_suivi_projet') return <FollowupProposalCard call={tc} complete={message.status === 'complete'} />;
            if (tc.name === 'calculer_bilan_financier') return <CopilotFinancialCard key={tc.id} call={tc} onSend={onSend} />;
            // Un outil d'action ne raconte pas ce qu'il a lu : il propose de
            // faire quelque chose. Tant qu'il tourne, on garde la carte
            // technique ; dès qu'il a répondu, on rend la carte d'action.
            if (isActionTool(tc.name) && tc.status !== 'running') {
              const action = readAction(tc.output);
              if (action) {
                // Si cette action a déjà été tranchée, la carte affiche le
                // résultat au lieu de reproposer — et ne se relance pas.
                const past = actionRuns.find((r) => sameAction(r, message.id, action));
                return (
                  <CopilotActionCard
                    key={tc.id}
                    action={action}
                    messageId={message.id}
                    run={past}
                  />
                );
              }
            }
            if (tc.name === 'web_search' || tc.name === 'web_fetch') {
              const webCalls = message.toolCalls.filter((call) => call.name === 'web_search' || call.name === 'web_fetch');
              return tc.id === webCalls[0]?.id ? <CopilotWebResearchCard key={tc.id} calls={webCalls} /> : null;
            }
            { const carte = cartesResultat.get(tc.id);
              if (carte?.masquee) return null;
              return <CopilotApiResultCard key={tc.id} call={tc} occurrences={carte?.occurrences} interrompue={carte?.interrompue} />; }
  };
  const estInteractif = (tc: (typeof message.toolCalls)[number]): boolean =>
    estAppelDevis(tc.name)
    || suivisRendu.has(tc.id)
    || !!lireDemandePhotoMaison(tc)
    || !!lireCarteBatiment(tc)
    || !!lireCarteModele(tc)
    || !!lireCarteCommande(tc)
    || !!lireCarteBim(tc)
    || !!lireCarteQuartier(tc)
    || !!lireCarteScenarios(tc)
    || !!lireDemandeBrief(tc)
    || (OUTILS_PHOTO_PROJET.has(tc.name) && tc.status !== 'running' && !!lireDemandeAccordPhoto(tc.output))
    || (tc.name === OUTIL_EXTENSION_MAISON && tc.status !== 'running')
    || tc.name === 'proposer_suivi_projet'
    || (isActionTool(tc.name) && tc.status !== 'running' && !!readAction(tc.output));
  // TOUT-EN-LIGNE-1 : éteint (CONVERGENCE_3D_SITE_ACTIF false) → liste vide, rien de rendu (affichage d'avant).
  const cartesMaquette = CONVERGENCE_3D_SITE_ACTIF && message.status === 'complete' ? cartesMaquette3D(message.toolCalls) : [];
  // LIVRABLES-UX-1 : la carte de M07 rendue sous le bloc « Maquette 3D et volumétrie » n'est pas répétée en bas.
  const carteEnLigne = carteMaquetteEnLigne(rendus.rendus, cartesMaquette);
  const cartesMaquetteBas = carteEnLigne ? cartesMaquette.filter((c) => c !== carteEnLigne) : cartesMaquette;
  // MISSION-PARCOURS-1 : seulement sous la réponse qui porte l'avancement de la mission la plus récente du fil ; les gestes
  // de la maquette n'existent que si CONVERGENCE_3D_SITE_ACTIF (sinon ils sont retirés, et le bloc avec s'il reste < 2).
  const missionFil = message.status === 'complete' ? missionLivreeDesMessages(messages as never) : null;
  const etMaintenant = missionFil && missionFil.messageId === message.id
    ? actionsEtMaintenant(missionFil).filter((a) => CONVERGENCE_3D_SITE_ACTIF || (a.id !== 'maquette' && a.id !== 'rendus')) : [];
  const appelsInfo = message.toolCalls.filter((tc) => !estInteractif(tc));
  const appelsAction = message.toolCalls.filter(estInteractif);

  return (
    <div className="copilot-message copilot-message--assistant" data-message-id={message.id} style={{ margin: '10px 0' }}>
      {missionFil && etMaintenant.length >= 2 && <CopilotRenderBoundary label="Et maintenant ?"><EtMaintenantMission mission={missionFil} actions={etMaintenant} /></CopilotRenderBoundary>}
      {decisionLimits.length > 0 && <aside role="status" style={{ padding: 12, marginBottom: 12, background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10, color: '#9a3412', fontSize: 13 }}>
        <strong>Comparaison exploratoire · décision à confirmer</strong>
        <ul>{decisionLimits.map(reason => <li key={reason}>{reason}</li>)}</ul>
        <p>Ce contrôle porte sur les résultats d’outils de cette réponse. Une pièce fournie ou un contexte antérieur peut apporter des preuves complémentaires.</p>
      </aside>}
      {appelsInfo.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          {appelsInfo.map((tc) => <CopilotRenderBoundary key={tc.id} label="Résultat d’outil">{rendreAppel(tc)}</CopilotRenderBoundary>)}
        </div>
      )}
      {message.status === 'complete' && message.toolCalls.some(isGeoCall) && <CopilotRenderBoundary label="Cartes thématiques"><Suspense fallback={<div>Préparation des cartes thématiques…</div>}><CopilotThematicMaps calls={message.toolCalls} onSend={onSend} /></Suspense></CopilotRenderBoundary>}
      {message.status === 'complete' && dossier && conversationId && (
        <CopilotRenderBoundary label="Dossier de parcelle"><Suspense fallback={<div>Préparation du dossier…</div>}>
          <ParcelDecisionDossier dossier={dossier} conversationId={conversationId} messageId={message.id} onAnalyze={onSend} demande={linkedQuestion} />
        </Suspense></CopilotRenderBoundary>
      )}
      {/* Texte et graphiques sont entrelacés : le modèle place ses blocs
          ```mimmoza-chart là où ils éclairent son propos, pas tous à la fin.
          Pendant le streaming, un bloc encore ouvert est masqué — son JSON est
          tronqué, donc invalide, et le laisser défiler serait illisible. */}
      {enDocument && <CopilotRenderBoundary label="Document"><ApercuDocument message={message} texte={choix.visible} question={linkedQuestion} /></CopilotRenderBoundary>}
      {message.text && !enDocument && segments.map((seg, i) =>
        seg.kind === 'chart' ? (
          // Réserve de hauteur pendant le chargement du module : sans elle, le
          // fil sauterait au moment où recharts arrive.
          <CopilotRenderBoundary key={`c${i}`} label="Graphique" fallback={<div role="status"><p>Le graphique ne peut pas être affiché. Ses données restent disponibles :</p><div style={{ overflowX: 'auto' }}><table><caption>{seg.spec.title}</caption><thead><tr><th>Libellé</th>{(seg.spec.series ?? ['value']).map(s => <th key={s}>{s === 'value' ? 'Valeur' : s}{seg.spec.unit ? ` (${seg.spec.unit})` : ''}</th>)}</tr></thead><tbody>{seg.spec.data.map((p, index) => <tr key={index}><td>{p.label}</td>{(seg.spec.series ?? ['value']).map(s => <td key={s}>{p[s] ?? '—'}</td>)}</tr>)}</tbody></table></div>{seg.spec.source && <p>Source : {seg.spec.source}</p>}</div>}><Suspense fallback={<div style={{ height: 240 }} />}>
            <CopilotChart spec={seg.spec} />
          </Suspense></CopilotRenderBoundary>
        ) : (
          <div
            key={`m${i}`}
            className="copilot-message-markdown"
            style={{ color: T.text, fontSize: 14, lineHeight: 1.6 }}
            dangerouslySetInnerHTML={{ __html: htmlLisible(hypotheseEnToutesLettres(seg.text), markdownToSafeHtml, { reponseDabord: i === premierTexte && message.status === 'complete' }) }}
          />
        ),
      )}
      {/* Intégration MPP 2 : plan joint lu par analyser_plan (aperçu, natures des valeurs, incertitudes, questions). */}
      {rendus.plans.length > 0 && <CopilotRenderBoundary label="Plan reconnu"><Suspense fallback={<div style={{ minHeight: 120 }} />}>
        <CartesPlan cartes={rendus.plans} envoyer={onSend} sources={sourcesRelecture} conversationId={conversationId} />
      </Suspense></CopilotRenderBoundary>}
      {/* UI-2 : composants métiers des réponses structurées (registre fermé, données validées). */}
      {rendus.rendus.length > 0 && <CopilotRenderBoundary label="Contenu structuré"><Suspense fallback={<div style={{ minHeight: 120 }} />}>
        <MaquettesDuMessage.Provider value={cartesMaquette}>
        <RenduRiche rendus={rendus.rendus} envoyer={onSend} preRemplir={preRemplir} />
        </MaquettesDuMessage.Provider>
      </Suspense></CopilotRenderBoundary>}
      {appelsAction.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {appelsAction.map((tc) => <CopilotRenderBoundary key={tc.id} label="Action proposée">{rendreAppel(tc)}</CopilotRenderBoundary>)}
        </div>
      )}
      {cartesMaquetteBas.length > 0 && <CopilotRenderBoundary label="Maquette 3D">
        {cartesMaquetteBas.map((c) => <CarteMaquette3D key={c.cle} carte={c} />)}
      </CopilotRenderBoundary>}
      {/* VIS-45 : comptes rendus automatiques du Studio (« Bâtiment posé… », « Relief mesuré… »), sans jetons. */}
      <LignesStudio messageId={message.id} />
      {choix.bloc && message.status === 'complete' && !carteBriefDemandee && <CopilotRenderBoundary label="Réponses proposées">
        <ChoixCliquables bloc={choix.bloc} messageId={message.id} actif={situation.actif}
          reponse={situation.reponse === null ? null : lireBlocBrief(situation.reponse).visible} onRemplirSaisie={onRemplirSaisie} />
      </CopilotRenderBoundary>}
      {factualReport && <details className="copilot-message-source-report">
        <summary>Ouvrir le rapport factuel complet et les sources</summary>
        <div className="copilot-message-markdown copilot-rapport" dangerouslySetInnerHTML={{ __html: structurerRapportFactuel(factualReport, (md) => markdownToSafeHtml(mettreEnForme(hypotheseEnToutesLettres(md)))).annexeHtml }} />
      </details>}
      {message.status === 'complete' && (message.text.trim() || message.toolCalls.length > 0) && (
        <div className="copilot-message-actions" aria-busy={exporting !== null} aria-label="Exporter cette réponse">
          <span className="copilot-message-export-label">Exporter</span>
          {([{ format: 'pdf', label: 'PDF' }, { format: 'xlsx', label: 'Excel' }, { format: 'docx', label: 'Word' }, { format: 'pptx', label: 'PowerPoint' }] as const).map(({ format, label }) => <button key={format} type="button" onClick={() => void handleResponseExport(format)} disabled={exporting !== null} aria-label={`Exporter cette réponse en ${label}`} title={`Télécharger cette réponse en ${label}`}>
            <Download size={14} aria-hidden="true" /> {exporting === format ? 'Préparation…' : label}
          </button>)}
          {exportError && <span role="alert">{exportError}</span>}
        </div>
      )}
      {message.status === 'complete' && estDerniereReponse && <CopilotRenderBoundary label="Documents du projet"><Suspense fallback={null}>
        <DocumentsProjet messages={messagesProjet} />
      </Suspense></CopilotRenderBoundary>}
      {/* Le mode `quick` n'existe que sur l'offre Basique (PLAN_POLICY côté
          serveur) : la mention est donc toujours pertinente quand il s'affiche.
          Elle est rendue à partir du mode RÉELLEMENT appliqué renvoyé par le
          serveur, jamais du niveau demandé — le serveur écrase la demande selon
          le plan, et afficher le niveau demandé reviendrait à annoncer une
          profondeur d'analyse qui n'a pas eu lieu. Les messages relus depuis la
          base n'ont pas ce champ : aucune mention n'est alors affichée, plutôt
          qu'une mention devinée. */}
      {message.status === 'complete' && message.effectiveMode === 'quick' && message.text.trim() && (
        <div className="copilot-message-upgrade">
          <span aria-hidden="true">⚡</span>
          <span>
            Réponse produite au niveau <strong>Standard</strong>. Le niveau{' '}
            <strong>Approfondi</strong> croise davantage de sources — comparables DVF,
            risques, DPE, score de marché — et développe l'analyse.{' '}
            <Link to="/abonnement">Voir les niveaux</Link>
          </span>
        </div>
      )}
      {message.status === 'streaming' && !message.text && message.toolCalls.length === 0 && (
        <div style={{ display: 'inline-flex', gap: 4, padding: '4px 0' }}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{
              width: 6, height: 6, borderRadius: '50%', background: T.accent,
              animation: `copilot-bounce 1.2s ${i * 0.15}s infinite ease-in-out`,
            }} />
          ))}
        </div>
      )}
      {message.status === 'error' && (
        <div style={{ color: 'rgb(248 113 113)', fontSize: 13, marginTop: 6 }}>
          ⚠️ {message.error ?? 'Une erreur est survenue.'}
          {incomplet && (
            <button
              type="button"
              onClick={() => void resume(message.id)}
              style={{ marginLeft: 10, padding: '3px 10px', borderRadius: 8, border: `1px solid ${T.accent}`, background: 'transparent', color: T.accent, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              Reprendre
            </button>
          )}
        </div>
      )}
    </div>
  );
}
