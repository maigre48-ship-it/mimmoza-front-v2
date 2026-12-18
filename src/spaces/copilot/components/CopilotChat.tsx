// src/spaces/copilot/components/CopilotChat.tsx
import { lireMissionParId } from '../agent/agentApi';
import { demanderOuvertureProjet3D } from '../agent/BoutonProjet3D';
import type { Mission } from '../agent/agent.types';
import { createElement, Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useCopilot } from '../hooks/useCopilot';
// MISSION-ECARTS-1 : un configurateur déjà validé se réaffiche validé (sélection et total réservés), pas avec sa sélection de départ.
import { ValidationsMissionDuFil, validationsMissionDuFil } from '../rendu/validationsMission';
import { useCopilotContext } from '../hooks/useCopilotContext';
import { getCopilotQuickQuestions } from '../utils/quickQuestions';
import { useLocation } from 'react-router-dom';
import { CopilotEmptyState } from './CopilotEmptyState';
import { CopilotInput, type RemplissageSaisie } from './CopilotInput';
import { CopilotMessage } from './CopilotMessage';
import type { RemplirSaisie } from './ChoixCliquables';
import { COPILOT_THEME as T } from './copilotTheme';
import type { CopilotMode } from '../types/copilot.types';
import { FollowupPanel } from '../followup/FollowupPanel';
import { JarvisDraftPanel, type IssueOuvertureStudio } from '../studio3d/JarvisDraftPanel';
// Lot brief-unifié : l'habillage se choisit dans l'Espace 3D ; le chat l'y ouvre (et Mimmo aussi, quand il le demande).
import { demandeEnCours, type DemandeBrief } from '../studio3d/briefCreatif';
import { EVENEMENT_CONVERSATION_PREMIER_PLAN } from '../agent/projet3DMission';
import type { EtatHabillage } from '../studio3d/FicheProjet3D';
import type { ConfirmedTerrain } from '../studio3d/terrainCadastre';
import { is3DPreparationRequest, readJarvisDraft, withoutJarvisDraft, type JarvisDraft } from '../studio3d/jarvisDraft';
import { ArrowLeft, ClipboardList, Maximize2, Minimize2, PanelRight, Plus, Volume2, VolumeX } from 'lucide-react';
import { BoutonFenetre, GlypheAgrandir, GlypheFermer, GlypheRestaurer } from './FenetreBoutons';
import './CopilotFenetres.css';
// VIS-17 — parcours guidé (image / film / visite) : calculé une fois ici, montré dans l'Espace 3D et dans le chat.
import { useParcours } from '../studio3d/useParcours';
import { CarteParcours, type ActionnerParcours } from '../studio3d/ParcoursGuide';
import { EtapesBimChat } from '../studio3d/bim/EtapesBimChat'; // BIM-10 : étapes BIM et Plans dans la carte du parcours
// VIS-20 : champs des étapes 1 (terrain) et 2 (programme) aussi dans la carte du chat.
import { reglageDeLEtape } from '../studio3d/ReglagesParcours';
import { affichageCarteParcours } from '../studio3d/parcoursEcran';
import type { CommandeParcours } from '../studio3d/JarvisDraftPanel';
import { EVENEMENT_PARCOURS_STUDIO, type DemandeParcoursStudio } from '../studio3d/parcours.store';
import { messageValidationApercu } from '@/lib/studio/parcours';
import { lancerMissionDuDevis, suivreMissionUi } from '../agent/lancementMission';
import { adresseCatalogueConversation } from '../studio3d/selectionCatalogue';
// BIM-04 : « Voir le détail » / « Voir les lots sur la maquette » de la carte du chat → Espace 3D sur l'étape BIM.
import { ETAPE_BIM, EVENEMENT_OUVRIR_BIM, type DemandeOuvertureBim } from '../studio3d/bim/bimChat';
// UI-1 (01/12) : l'ancien panneau « Espace 3D » devient le WORKSPACE du chat — fermé par défaut, ouvert à la demande
// (à droite, agrandi ou en plein écran), même style que le chat. API : ouvrirWorkspace({ type, projetId, livrableId }).
import { changerAffichageWorkspace, fermerWorkspace, ouvrirWorkspace, useWorkspaceStore, vueWorkspace } from '../workspace/workspace.store';
import { classeAffichage, etapeDuDossier, EVENEMENT_OUVRIR_WORKSPACE, LIBELLES_WORKSPACE, montreParLeDossier, typeDepuisCibleUi2, workspacePrendCible } from '../workspace/workspaceLogique';
import { estPlanDxf } from '../pieces-jointes/piecesJointesLogique';
import { champsBriefDeLaConversation } from '@/spaces/promoteur/shared/briefProjet.store';
import { changementFil, doitSuivreLeBas, estEnBas, signatureFil, type SignatureFil } from './defilementChat';
// CONVERGENCE-3D-1 : interrupteur allumé → les étapes qui ouvraient le Studio (bâtiment, intérieur, extérieurs, dimensions)
// ouvrent la maquette 3D ; les feuilles Images / Film / Visite, son panneau « Images & film pro » (export .glb).
import { CONVERGENCE_3D_SITE_ACTIF, EVENEMENT_OUVRIR_MAQUETTE_3D, type DemandeOuvertureMaquette } from '@/lib/maquette3d/convergence';
// MISSION-PARCOURS-1 : maquette de la mission à la carte (M07 livré) ouverte par les étapes du parcours.
import { carteMaquetteMission, cibleMaquetteMission } from '../studio3d/missionLivree';
import { demanderOuvertureMaquette } from '../studio3d/carteMaquette3D';
import { MESSAGE_SANS_ECOUTEUR } from '../studio3d/BoutonMaquette3D';

export function CopilotChat({
  forceMode,
  hideQuickQuestions,
  composerToolbar,
  onIntercept,
  onMessageSent,
  showStudioDraft = false,
  onOpenStudioDraft,
  onPrepareStudioDetailed,
  onVisualiserMission,
  onNewConversation,
}: {
  onVisualiserMission?: (mission: Mission) => void;
  /**
   * « Nouvelle conversation » dans la barre de titre de la fenêtre Atelier 3D.
   * Auparavant, ce bouton flottait en `position:absolute; left:16px` dans
   * `.mzia-page`, c'est-à-dire DANS la marge réservée au menu latéral fixe :
   * il passait sous le rail d'icônes (et totalement sous le menu déployé).
   * Dans la barre de titre, il suit la fenêtre à toutes les largeurs,
   * y compris en plein écran.
   */
  onNewConversation?: () => void;
  forceMode?: CopilotMode;
  hideQuickQuestions?: boolean;
  /** Contrôles de l'écran hôte affichés au-dessus du composeur (cf. CopilotInput). */
  composerToolbar?: ReactNode;
  /** CH2 — l'écran hôte peut prendre en charge un message (ex. « génère la prévisualisation ») : true = ne pas l'envoyer. */
  onIntercept?: (text: string, options?: { attachments?: { mediaType: string; data: string; name?: string }[] }) => boolean;
  onMessageSent?: (text: string, options?: Parameters<ReturnType<typeof useCopilot>['sendMessage']>[1]) => void | Promise<void>;
  showStudioDraft?: boolean;
  /** R2 — « Voir en 3D » : `parcelle-requise` fait poser la question minimale dans le dossier. */
  onOpenStudioDraft?: (draft: JarvisDraft, conversationId: string, terrain?: ConfirmedTerrain & { adresse?: string | null }) => Promise<IssueOuvertureStudio>;
  /** R2 — l'ancienne fenêtre de transfert, en mode détaillé (photos, plans, 360°). */
  onPrepareStudioDetailed?: (draft: JarvisDraft, conversationId: string) => Promise<void>;
} = {}) {
  const { messages, sendMessage, cancel, isStreaming, mode, setMode, loadingMessages, currentConversationId } = useCopilot();
  // `vertical` est désormais une valeur mémorisée exposée par le hook.
  // AVANT : `buildContext().vertical` était évalué à chaque rendu — donc à
  // chaque paquet de tokens pendant le streaming — pour lire un seul champ.
  // Chaque appel parcourait tout le localStorage deux fois, désérialisait deux
  // snapshots et imprimait douze lignes de trace. Voir useCopilotContext.
  const { vertical } = useCopilotContext();
  const { pathname } = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [studioRecoveryHint, setStudioRecoveryHint] = useState(false);
  const [avisDxf, setAvisDxf] = useState<string | null>(null);
  // UI-1 : état du workspace (fermé par défaut à chaque chargement et à chaque conversation).
  const workspace = useWorkspaceStore((s) => s.affichage);
  const demandeWorkspace = useWorkspaceStore((s) => s.demande);
  useWorkspaceStore((s) => s.versionVues); // relit le registre quand une vue est enregistrée
  const [pleinEcran, setPleinEcran] = useState(false);
  // LOT CHOIX-CLIQUABLES : les puces d'une question à choix écrivent dans le champ de saisie (sans envoyer).
  const [remplissage, setRemplissage] = useState<RemplissageSaisie | null>(null);
  const remplirSaisie = useCallback<RemplirSaisie>((transformer) => {
    setRemplissage((precedent) => ({ jeton: (precedent?.jeton ?? 0) + 1, transformer }));
  }, []);
  // Lot brief-unifié : section habillage du panneau (ouverte, demande du chat, jeton = une ouverture par demande),
  // propre à la conversation (une autre conversation repart fermée).
  const [habillage, setHabillage] = useState<EtatHabillage & { conversation: string | null }>({ ouverte: false, demande: null, jeton: 0, conversation: null });
  // Nouvelle conversation (ou autre conversation) : le workspace repart fermé.
  useEffect(() => { fermerWorkspace(); }, [currentConversationId]);
  // UI-2 : ses composants (cartes de livrables, bilan, BIM…) émettent `mimmoza:workspace:ouvrir` (annulable). Le workspace
  // le prend (preventDefault) seulement s'il montre vraiment la cible ; sinon le composant applique son propre repli.
  useEffect(() => {
    if (!showStudioDraft) return;
    const surOuvrir = (e: Event) => {
      const d = (e as CustomEvent<Record<string, unknown> | null>).detail;
      if (!d || typeof d !== 'object') return;
      const type = typeDepuisCibleUi2(d.genre, d.typeLivrable);
      if (!workspacePrendCible(type, type !== null && vueWorkspace(type) !== null) || !type) return;
      const ok = ouvrirWorkspace({
        type, conversationId: currentConversationId ?? null, cible: d,
        projetId: typeof d.projetId === 'string' ? d.projetId : null,
        livrableId: typeof d.id === 'string' ? d.id : null,
      });
      if (ok) { e.preventDefault(); setPleinEcran(false); }
    };
    window.addEventListener(EVENEMENT_OUVRIR_WORKSPACE, surOuvrir);
    return () => window.removeEventListener(EVENEMENT_OUVRIR_WORKSPACE, surOuvrir);
  }, [showStudioDraft, currentConversationId]);
  /**
   * Lot brief-unifié : ouvre le workspace sur l'habillage. Grand écran : agrandi (la carte d'habillage y est plus
   * confortable) ; petit écran : ouvert (plein écran sous 900 px).
   */
  const ouvrirHabillage = useCallback((demande: DemandeBrief | null) => {
    const large = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1200px)').matches;
    ouvrirWorkspace({ type: 'projet3d', conversationId: currentConversationId ?? null, ...(large ? { affichage: 'large' as const } : {}) });
    setPleinEcran(false);
    setHabillage((p) => ({ ouverte: true, demande, jeton: p.jeton + 1, emiseLe: Date.now(), conversation: currentConversationId ?? null }));
  }, [currentConversationId]);
  const habillageConversation = habillage.conversation === (currentConversationId ?? null) ? habillage : { ...habillage, ouverte: false, demande: null };
  const changerHabillage = useCallback((ouverte: boolean) => {
    setHabillage((p) => ({ ...p, ouverte, demande: ouverte ? p.demande : null, conversation: currentConversationId ?? null }));
  }, [currentConversationId]);
  // Quand Mimmo demande le brief (sortie partial + brief_requis de studio_lancer_rendu), le panneau s'ouvre de lui-même,
  // une fois par demande (message), y compris au rechargement d'une conversation où la demande est encore en suspens.
  const demandeOuverteRef = useRef<string | null>(null);
  const enCoursHabillage = showStudioDraft ? demandeEnCours(messages) : null;
  const cleDemande = enCoursHabillage ? `${currentConversationId ?? 'new'}:${enCoursHabillage.messageId}` : null;
  useEffect(() => {
    if (!cleDemande || !enCoursHabillage || demandeOuverteRef.current === cleDemande) return;
    demandeOuverteRef.current = cleDemande;
    ouvrirHabillage(enCoursHabillage.demande);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleDemande, ouvrirHabillage]);

  // Échap quitte le plein écran (comme une fenêtre agrandie qu'on restaure) ; workspace en plein écran : retour au chat.
  useEffect(() => {
    if (!pleinEcran && workspace !== 'plein') return;
    const surTouche = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (workspace === 'plein') { changerAffichageWorkspace('cote'); return; }
      setPleinEcran(false);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [pleinEcran, workspace]);
  const lastSpokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!showStudioDraft || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const latest = [...messages].reverse().find(message => message.role === 'assistant');
    const key = latest ? `${currentConversationId ?? 'new'}:${latest.id}` : null;
    if (!voiceReplies) {
      lastSpokenRef.current = key;
      window.speechSynthesis.cancel();
      return;
    }
    if (isStreaming || !latest || !key || lastSpokenRef.current === key) return;
    lastSpokenRef.current = key;
    const spoken = withoutJarvisDraft(latest.text)
      .replace(/```[\s\S]*?```/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_#|>`]/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!spoken || /massing 3d/i.test(spoken) && is3DPreparationRequest(messages.find(message => message.role === 'user')?.text ?? '')) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = 'fr-FR';
    utterance.rate = 1.03;
    window.speechSynthesis.speak(utterance);
  }, [messages, currentConversationId, isStreaming, showStudioDraft, voiceReplies]);

  useEffect(() => () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  // Mode effectif : si forceMode est fourni (ex. MimmozIA en "advanced"),
  // il prime sur le mode global du store — sans jamais écrire dans le store,
  // pour ne pas impacter le drawer flottant partagé.
  const effectiveMode: CopilotMode = forceMode ?? mode;

  // Si le mode est forcé, on envoie toujours dans ce mode (setMode reste global,
  // donc on passe par un sendMessage qui garantit le bon mode à l'appel).
  // V1.8 : `options` relaie les pièces jointes du composeur. Sans ce paramètre,
  // les fichiers joints étaient silencieusement perdus à l'envoi.
  const handleSend = (
    text: string,
    options?: Parameters<typeof sendMessage>[1],
  ) => {
    if (showStudioDraft && /^préparer la demande (?:jarvis|mimmo)[.!?\s]*$/i.test(text.trim().normalize('NFC'))) {
      setStudioRecoveryHint(true);
      return;
    }
    setStudioRecoveryHint(false);
    if (onIntercept?.(text, options as never)) return;
    // UI-1 : un plan DXF n'est jamais envoyé au modèle. Sans écran hôte pour le lire (tiroir global), il est retiré et on le dit.
    // Intégration MPP 2 : un plan DÉPOSÉ (référence Storage) part en référence, sans son contenu, pour l'outil analyser_plan.
    const pieces = options?.attachments?.map((a) => (estPlanDxf({ name: a.name, type: a.mediaType }) && a.storagePath ? { ...a, data: undefined } : a));
    const sansDxf = pieces?.filter((a) => !estPlanDxf({ name: a.name, type: a.mediaType }) || Boolean(a.storagePath));
    if (pieces && sansDxf && sansDxf.length < pieces.length) {
      options = { ...options, attachments: sansDxf.length ? sansDxf : undefined };
      setAvisDxf('Les plans DXF se lisent depuis la page Mimmo (barre de saisie de la conversation) : le plan n’a pas été envoyé.');
    } else setAvisDxf(null);
    if (voiceReplies && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    if (forceMode && mode !== forceMode) {
      setMode(forceMode);
    }
    void sendMessage(text, options).then(() => onMessageSent?.(text, options));
  };

  // UX-IMAGES-1 (défaut n° 8) : on ne suit le bas que si l'utilisateur y est DÉJÀ (position relevée à chacun de ses
  // défilements, donc AVANT le changement) et seulement à l'arrivée d'un nouveau message (ou pendant l'écriture de la
  // réponse). Une mise à jour en place (carte de progression d'un rendu…) ne reprend jamais le défilement.
  const enBasRef = useRef(true);
  const signatureRef = useRef<SignatureFil | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const surDefilement = () => { enBasRef.current = estEnBas(el); };
    el.addEventListener('scroll', surDefilement, { passive: true });
    return () => el.removeEventListener('scroll', surDefilement);
  }, []);
  useEffect(() => {
    const apres = signatureFil(currentConversationId ?? null, messages);
    const changement = changementFil(signatureRef.current, apres);
    signatureRef.current = apres;
    const el = scrollRef.current;
    if (!el || !doitSuivreLeBas(changement, enBasRef.current, apres)) return;
    // Saut immédiat (pas d'animation) : une animation émettrait des positions intermédiaires « pas en bas » et ferait
    // perdre le suivi de la réponse qui s'écrit.
    el.scrollTo({ top: el.scrollHeight, behavior: 'auto' });
    enBasRef.current = true;
  }, [messages, currentConversationId]);

  // VIS-17 — parcours guidé : mêmes étapes et mêmes actions dans le panneau et dans la carte du chat.
  const parcoursEcran = useParcours(messages, currentConversationId ?? null, showStudioDraft);
  const validationsMission = useMemo(() => validationsMissionDuFil(messages as never), [messages]);
  const [commandeParcours, setCommandeParcours] = useState<CommandeParcours & { conversation: string | null } | null>(null);
  const [noticeParcours, setNoticeParcours] = useState<string | null>(null);
  const [etapePanneau, setEtapePanneau] = useState<{ cle: string; jeton: number } | null>(null);
  // CHAT-COHERENCE-1 : 'carte' sous une réponse qui touche au parcours visuel ; 'bouton' si le parcours existe mais
  // que la dernière réponse est hors sujet (la carte ne s'ouvre qu'à la demande) ; null sans parcours.
  const affichageParcours = useMemo(() => (showStudioDraft ? affichageCarteParcours(messages as never, parcoursEcran.sources) : null), [showStudioDraft, messages, parcoursEcran.sources]);
  // Réponse sous laquelle l'utilisateur a ouvert la carte (« Afficher votre parcours ») : une nouvelle réponse la referme.
  const [parcoursOuvertSous, setParcoursOuvertSous] = useState<string | null>(null);
  const montrerPanneau3D = (type: 'projet3d' | 'bim' | 'plan' = 'projet3d') => {
    ouvrirWorkspace({ type, conversationId: currentConversationId ?? null });
    setPleinEcran(false);
  };
  // UI-1 : une demande ouvrirWorkspace({ type… }) venue d'ailleurs (colonne, carte de UI-2) amène le dossier sur la
  // bonne étape quand il sait montrer ce livrable (3D, terrain, BIM, plans, rendus).
  // (Abonnement au store plutôt qu'un effet sur le jeton : l'étape suit chaque ouverture, sans rendu en cascade.)
  useEffect(() => useWorkspaceStore.subscribe((etat, avant) => {
    if (etat.jeton === avant.jeton || !etat.demande) return;
    const d = etat.demande;
    if (d.conversationId && d.conversationId !== (currentConversationId ?? null)) return;
    const cle = etapeDuDossier(d.type, ETAPE_BIM);
    if (cle && d.type !== 'projet3d') setEtapePanneau((p) => ({ cle, jeton: (p?.jeton ?? 0) + 1 }));
  }), [currentConversationId]);
  useEffect(() => {
    const ouvrirBim = (e: Event) => {
      const d = (e as CustomEvent<DemandeOuvertureBim>).detail;
      if (!d || d.conversationId !== (currentConversationId ?? null)) return;
      ouvrirWorkspace({ type: d.vue === 'plans' ? 'plan' : 'bim', conversationId: currentConversationId ?? null });
      setPleinEcran(false);
      setEtapePanneau((p) => ({ cle: d.vue === 'plans' ? 'plans' : ETAPE_BIM, jeton: (p?.jeton ?? 0) + 1 }));
    };
    window.addEventListener(EVENEMENT_OUVRIR_BIM, ouvrirBim);
    return () => window.removeEventListener(EVENEMENT_OUVRIR_BIM, ouvrirBim);
  }, [currentConversationId]);
  const commanderPanneau = (cible: CommandeParcours['cible']) => {
    montrerPanneau3D();
    setCommandeParcours((p) => ({ cible, type: parcoursEcran.parcours.type, jeton: (p?.jeton ?? 0) + 1, conversation: currentConversationId ?? null }));
  };
  // MISSION-PARCOURS-1 : M07 livré dans le fil → la maquette de la MISSION (sa proposition, ses bons de rendu) s'ouvre par
  // le même geste que son bouton « Ouvrir la maquette 3D ». false : pas de maquette de mission (geste d'avant).
  const ouvrirMaquetteMission = (pro: boolean): boolean => {
    const carte = CONVERGENCE_3D_SITE_ACTIF ? carteMaquetteMission(parcoursEcran.mission, pro) : null;
    if (!carte) return false;
    if (!demanderOuvertureMaquette(carte, setNoticeParcours)) setNoticeParcours(MESSAGE_SANS_ECOUTEUR);
    return true;
  };
  const actionHabituelle: ActionnerParcours = (etape, action) => {
    setNoticeParcours(null);
    // 23/11 : l'Espace 3D affiche l'écran de l'étape cliquée (et seulement celui-là).
    setEtapePanneau((p) => ({ cle: etape.cle, jeton: (p?.jeton ?? 0) + 1 }));
    if (action.cible === 'chat') { if (action.message) handleSend(action.message); return; }
    { const vers = cibleMaquetteMission(parcoursEcran.mission, action.cible);
      if (vers && ouvrirMaquetteMission(vers === 'pro')) return; }
    // VIS-21 : devis de mission en attente → la MÊME fonction que « Lancer la mission » de la carte du devis ; mission en
    // cours → son suivi. Jamais de message à Mimmo (qui reproposait une mission).
    if (action.cible === 'mission') {
      const id = action.missionId;
      if (!id) { setNoticeParcours('Le devis de la mission est plus haut dans la conversation : utilisez son bouton « Lancer la mission ».'); return; }
      if (action.operation === 'projet3d') {
        setNoticeParcours('Préparation de la 3D…');
        lireMissionParId(id)
          .then((mission) => {
            if (!mission) throw new Error('Mission de conception introuvable : ouvrez-la depuis le menu « Missions ».');
            return demanderOuvertureProjet3D(mission);
          })
          .then((issue) => { setNoticeParcours(issue.ok ? null : issue.message); if (issue.ok) parcoursEcran.rafraichir(); })
          .catch((e: unknown) => setNoticeParcours(e instanceof Error ? e.message : 'Préparation de la 3D impossible.'));
        return;
      }
      if (action.operation === 'suivre') {
        if (!suivreMissionUi(id)) setNoticeParcours('Suivez son avancement depuis la page MimmozIA, menu « Missions ».');
        return;
      }
      setNoticeParcours('Lancement de la mission…');
      lancerMissionDuDevis(id)
        .then(() => setNoticeParcours('Mission lancée : les jetons du devis sont mis de côté, seul le consommé sera débité.'))
        .catch((e: unknown) => setNoticeParcours(e instanceof Error ? e.message : 'Le lancement a échoué.'));
      return;
    }
    // VIS-24 : page catalogue (matières et éléments 3D d'extérieur) dans un nouvel onglet — le chat reste ici.
    // VIS-33 : la conversation part dans l'adresse : les matières choisies dans la page reviennent dans SA carte d'habillage.
    if (action.cible === 'catalogue-exterieur') { window.open(adresseCatalogueConversation(currentConversationId ?? null), '_blank', 'noopener'); return; }
    if (action.cible === 'habillage') { ouvrirHabillage(null); return; }
    if (CONVERGENCE_3D_SITE_ACTIF && (action.cible === 'studio-interieur' || action.cible === 'studio-batiment' || action.cible === 'studio-exterieur'
      || action.cible === 'dimensions' || action.cible === 'feuille-image' || action.cible === 'feuille-film' || action.cible === 'feuille-visite')) {
      const pro = action.cible === 'feuille-image' || action.cible === 'feuille-film' || action.cible === 'feuille-visite';
      const demande: DemandeOuvertureMaquette = { ...(pro ? { panneau: 'pro' as const } : {}), repondre: setNoticeParcours };
      window.dispatchEvent(new CustomEvent(EVENEMENT_OUVRIR_MAQUETTE_3D, { detail: demande }));
      if (!demande.prise) setNoticeParcours('La maquette 3D s’ouvre depuis la page MimmozIA.');
      return;
    }
    if (action.cible === 'studio-interieur' || action.cible === 'studio-batiment' || action.cible === 'studio-exterieur') {
      montrerPanneau3D();
      const demande: DemandeParcoursStudio = action.cible === 'studio-interieur'
        ? { etape: 'amenagement', sous: 'interieur', repondre: setNoticeParcours }
        : action.cible === 'studio-exterieur'
          ? { etape: 'amenagement', sous: 'vegetation', repondre: setNoticeParcours }
          : { etape: 'batiment', sous: 'batiment', repondre: setNoticeParcours };
      window.dispatchEvent(new CustomEvent(EVENEMENT_PARCOURS_STUDIO, { detail: demande }));
      if (!demande.prise) setNoticeParcours('Le Studio ne peut pas s’ouvrir depuis cette page.');
      return;
    }
    // UX-IMAGES-1 (défaut n° 4) : « Lancer » de l'étape 7 / 8 lance le rendu (une seule commande) ; l'espace de travail montre le suivi.
    if (action.cible === 'apercu' || action.cible === 'final') setNoticeParcours('Lancement demandé : l’avancement s’affiche dans l’espace de travail, à droite.');
    commanderPanneau(action.cible);
  };
  // 23/11 — le chat est la trame principale : un clic sur une étape fait TOUJOURS son action ici (habillage, feuille des
  // rendus, dimensions…). Avant (VIS-18a/b), un Studio déjà ouvert « prenait » l'étape et accusait « ok » : avec le Studio
  // dans un autre onglet, le clic semblait sans effet. Seules les actions « Ouvrir dans le Studio » y mènent.
  const actionnerParcours: ActionnerParcours = (etape, action) => actionHabituelle(etape, action);
  const validerApercu = (travailId: string) => handleSend(messageValidationApercu(travailId, parcoursEcran.parcours.type));
  const commandeConversation = commandeParcours && commandeParcours.conversation === (currentConversationId ?? null) ? commandeParcours : null;
  // VIS-16 : action du panneau Missions (« Préparer la plaquette », « Ouvrir mon projet en 3D ») → la conversation
  // revient au premier plan : défilement jusqu'à la dernière réponse (après fermeture du panneau).
  useEffect(() => {
    const surPremierPlan = () => {
      window.requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
    };
    window.addEventListener(EVENEMENT_CONVERSATION_PREMIER_PLAN, surPremierPlan);
    return () => window.removeEventListener(EVENEMENT_CONVERSATION_PREMIER_PLAN, surPremierPlan);
  }, []);

  // Filet de sécurité : si on entre dans MimmozIA alors que le store est resté
  // sur "quick" (usage précédent du drawer), on aligne une fois sur le mode forcé.
  useEffect(() => {
    if (forceMode && mode !== forceMode) {
      setMode(forceMode);
    }
    // volontairement sur le montage / changement de forceMode uniquement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceMode]);

  const empty = messages.length === 0 && !loadingMessages;
  const projetEnCours = showStudioDraft && messages.some(m => m.role === 'assistant' && Boolean(readJarvisDraft(m.text)));
  const strategyQuestions = pathname === '/promoteur/strategie-projet'
    ? getCopilotQuickQuestions({ pathname, mode: effectiveMode === 'quick' ? 'quick' : 'advanced' }) : null;

  // UI-1 : contenu du workspace — le dossier de projet (3D, terrain, BIM, plans, rendus) reste monté ; les autres
  // livrables passent par la vue enregistrée (registre), sinon par un repli qui dit honnêtement ce qui manque.
  const typeWorkspace = demandeWorkspace?.type ?? 'projet3d';
  const vueEnregistree = montreParLeDossier(typeWorkspace) ? null : vueWorkspace(typeWorkspace);
  const titreWorkspace = LIBELLES_WORKSPACE[typeWorkspace];
  const workspaceOuvert = workspace !== 'ferme';
  const basculerWorkspace = () => (workspaceOuvert ? fermerWorkspace() : ouvrirWorkspace({ type: 'projet3d', conversationId: currentConversationId ?? null }));

  return (
    <div className={`copilot-chat${showStudioDraft ? ` copilot-chat--jarvis ${classeAffichage(workspace)}${pleinEcran ? ' is-plein-ecran' : ''}` : ''}`}>
      {showStudioDraft && <header className="mzia-fen__barre" onDoubleClick={event => {
        if ((event.target as HTMLElement).closest('button')) return;
        setPleinEcran(value => !value);
      }}>
        <div className="mzia-fen__titre">Mimmo</div>
        <div className="mzia-fen__espace" />
        <div className="mzia-fen__outils">
          {onNewConversation && <button type="button" className="mzia-fen__outil mzia-fen__outil--nouvelle"
            title="Nouvelle conversation" aria-label="Nouvelle conversation"
            onClick={onNewConversation}>
            <Plus size={15} /><span>Nouvelle conversation</span>
          </button>}
          <span className={`mzia-fen__statut${isStreaming ? ' is-actif' : ''}`} role="status">
            <i aria-hidden="true" /><span>{isStreaming ? 'Analyse en cours…' : 'En ligne'}</span>
          </span>
          {'speechSynthesis' in window && <button type="button" className="mzia-fen__outil"
            aria-pressed={voiceReplies} title={voiceReplies ? 'Désactiver la lecture vocale' : 'Lire les réponses à voix haute'}
            aria-label={voiceReplies ? 'Désactiver la lecture vocale' : 'Activer la lecture vocale'}
            onClick={() => setVoiceReplies(value => !value)}>
            {voiceReplies ? <Volume2 size={15} /> : <VolumeX size={15} />}<span>Voix</span>
          </button>}
          {/* UI-1 : le « Suivi de projet » (bandeau permanent au-dessus du fil) s'ouvre dans le workspace. */}
          <button type="button" className="mzia-fen__outil" aria-pressed={workspaceOuvert && typeWorkspace === 'suivi'}
            title="Suivi du projet (tâches, relances, échéances)" aria-label="Ouvrir le suivi du projet"
            onClick={() => (workspaceOuvert && typeWorkspace === 'suivi' ? fermerWorkspace() : ouvrirWorkspace({ type: 'suivi', conversationId: currentConversationId ?? null }))}>
            <ClipboardList size={15} /><span>Suivi</span>
          </button>
          <button type="button" className="mzia-fen__outil" aria-pressed={workspaceOuvert}
            aria-controls="mzia-workspace"
            title={workspaceOuvert ? 'Fermer l’espace de travail' : 'Ouvrir l’espace de travail (projet, 3D, plans, rendus)'}
            aria-label={workspaceOuvert ? 'Fermer l’espace de travail' : 'Ouvrir l’espace de travail'}
            onClick={basculerWorkspace}>
            <PanelRight size={15} /><span>Espace de travail</span>
            {!workspaceOuvert && projetEnCours && <i className="mzia-fen__pastille" aria-hidden="true" />}
          </button>
        </div>
        <div className="mzia-fen__boutons">
          <BoutonFenetre libelle={pleinEcran ? 'Restaurer (Échap)' : 'Agrandir la conversation'} onClick={() => setPleinEcran(value => !value)}>
            {pleinEcran ? <GlypheRestaurer /> : <GlypheAgrandir />}
          </BoutonFenetre>
        </div>
      </header>}
      {!showStudioDraft && <FollowupPanel conversationId={currentConversationId} onSend={handleSend} isStreaming={isStreaming} />}
      {showStudioDraft && <div className="jarvis-console-rail">
        {/* Le contenu reste monté quand le workspace est fermé : une saisie en cours n'est pas perdue. */}
        <section id="mzia-workspace" className="mzia-fen3d mpp-workspace" role="region" aria-label={`Espace de travail : ${titreWorkspace}`}>
          <header className="mzia-fen__barre" onDoubleClick={event => {
            if ((event.target as HTMLElement).closest('button')) return;
            changerAffichageWorkspace(workspace === 'cote' ? 'large' : 'cote');
          }}>
            <button type="button" className="mzia-fen__outil mpp-workspace__retour" onClick={fermerWorkspace}
              title="Revenir à la conversation (Échap en plein écran)" aria-label="Revenir à la conversation">
              <ArrowLeft size={15} /><span>Conversation</span>
            </button>
            <div className="mzia-fen__titre">{titreWorkspace}</div>
            <div className="mzia-fen__espace" />
            <div className="mzia-fen__boutons">
              <span className="mzia-fen__btn--agrandir3d">
                <BoutonFenetre libelle={workspace === 'large' ? 'Réduire la largeur' : 'Agrandir (moitié de l’écran)'}
                  onClick={() => changerAffichageWorkspace(workspace === 'large' ? 'cote' : 'large')}>
                  {workspace === 'large' ? <GlypheRestaurer /> : <GlypheAgrandir />}
                </BoutonFenetre>
              </span>
              <button type="button" className="mzia-fen__btn mpp-workspace__plein"
                title={workspace === 'plein' ? 'Quitter le plein écran (Échap)' : 'Plein écran'}
                aria-label={workspace === 'plein' ? 'Quitter le plein écran' : 'Afficher en plein écran'}
                aria-pressed={workspace === 'plein'}
                onClick={() => changerAffichageWorkspace(workspace === 'plein' ? 'cote' : 'plein')}>
                {workspace === 'plein' ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
              </button>
              <BoutonFenetre libelle="Fermer l’espace de travail" fermer onClick={fermerWorkspace}><GlypheFermer /></BoutonFenetre>
            </div>
          </header>
          <div className="mzia-fen3d__contenu">
            <div hidden={!montreParLeDossier(typeWorkspace)}>
              <JarvisDraftPanel key={currentConversationId ?? 'new'} messages={messages} conversationId={currentConversationId} onOpenStudio={onOpenStudioDraft} onPrepareDetailed={onPrepareStudioDetailed} onSend={(texte) => handleSend(texte)} habillage={habillageConversation} onHabillage={changerHabillage}
                parcours={parcoursEcran.charge ? parcoursEcran.parcours : undefined} onParcours={actionnerParcours} onTypeParcours={parcoursEcran.choisirType} commandeParcours={commandeConversation} etapeDemandee={etapePanneau}
                noticeParcours={noticeParcours} onValiderApercu={validerApercu} apercuValide={parcoursEcran.sources.apercuValide} />
            </div>
            {typeWorkspace === 'suivi' && <div className="mpp-workspace__vue">
              <FollowupPanel conversationId={currentConversationId} onSend={handleSend} isStreaming={isStreaming} ouvertParDefaut />
            </div>}
            {!montreParLeDossier(typeWorkspace) && typeWorkspace !== 'suivi' && (vueEnregistree && demandeWorkspace
              ? <div className="mpp-workspace__vue">{createElement(vueEnregistree, { demande: demandeWorkspace, conversationId: currentConversationId ?? null,
                  onSend: (texte: string) => handleSend(texte), isStreaming, fermer: fermerWorkspace })}</div>
              : <div className="mpp-workspace__repli" role="status">
                  <h2>{titreWorkspace}</h2>
                  <p>Ce livrable ne s’affiche pas encore dans l’espace de travail. Demandez-le à Mimmo dans la conversation : il le présente directement dans sa réponse.</p>
                </div>)}
          </div>
        </section>
      </div>}
      <ValidationsMissionDuFil.Provider value={validationsMission}>
      <div ref={scrollRef} className="copilot-chat__messages">
        {avisDxf && <p role="status" className="jarvis-legacy-reply">{avisDxf}</p>}
        {studioRecoveryHint && <div role="status" className="jarvis-legacy-reply">
          <strong>Cette action se fait dans l’onglet Mimmoza Studio.</strong>
          <p>Dans la fenêtre « Sauvegarde locale disponible », cliquez sur « Charger la nouvelle maquette ». Si Studio n’est pas ouvert, utilisez « Préparer dans Studio » dans le dossier 3D ci-dessus.</p>
        </div>}
        {empty ? (
          <CopilotEmptyState
            vertical={vertical}
            mode={effectiveMode}
            onPick={(s) => handleSend(s)}
            hideQuickQuestions={hideQuickQuestions}
          />
        ) : (
          messages.map((m, index) => {
            const previousUser = [...messages.slice(0, index)].reverse().find(item => item.role === 'user');
            const oldMassingReply = showStudioDraft && m.role === 'assistant'
              && is3DPreparationRequest(previousUser?.text ?? '')
              && /massing 3d/i.test(m.text) && !readJarvisDraft(m.text);
            if (oldMassingReply) return <div key={m.id} role="status" className="jarvis-legacy-reply">
              <strong>Votre projet est prêt dans le Dossier 3D.</strong>
              <p>Vérifiez les dimensions et les logements, puis choisissez « Valider et préparer dans Studio ».</p>
              <details><summary>Voir la réponse de Mimmo utilisant l’ancien parcours Massing 3D</summary>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
              </details>
            </div>;
            if (showStudioDraft && m.role === 'assistant' && /je ne connais pas de fonction ou de module appelé/i.test(m.text) && /jarvis/i.test(m.text)) {
              return <div key={m.id} role="status" className="jarvis-legacy-reply">
                <strong>Correction : Mimmo prépare bien vos maquettes dans l’atelier 3D de Mimmoza.</strong>
                <p>Pour préparer la nouvelle maquette, passez dans l’onglet Mimmoza Studio et cliquez sur « Charger la nouvelle maquette » dans la fenêtre de sauvegarde locale.</p>
                <details><summary>Voir la réponse erronée</summary><div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div></details>
              </div>;
            }
            const message = <CopilotMessage key={m.id} message={m} conversationId={currentConversationId} onSend={handleSend} onVisualiserMission={onVisualiserMission} onRemplirSaisie={remplirSaisie} onOuvrirHabillage={showStudioDraft ? ouvrirHabillage : undefined} />;
            // VIS-17 : UNE carte « Votre parcours » par conversation, sous la dernière réponse qui touche au parcours, mise à jour en place.
            // 23/11 : la carte « Votre parcours » est la TRAME PRINCIPALE — toujours EN BAS du fil (après le dernier
            // message), une seule, dès que la conversation touche au parcours (ancre trouvée) ; jamais pendant une réponse.
            if (index !== messages.length - 1 || !affichageParcours || isStreaming || m.status === 'streaming' || !parcoursEcran.charge) return message;
            if (affichageParcours === 'bouton' && parcoursOuvertSous !== m.id) return <Fragment key={m.id}>{message}
              <button type="button" className="mz-parcours-ouvrir" onClick={() => setParcoursOuvertSous(m.id)}
                style={{ alignSelf: 'flex-start', margin: '4px 0 8px', border: `1px solid ${T.border}`, borderRadius: 999, background: 'transparent',
                  color: T.textMuted, padding: '4px 10px', fontSize: 11, cursor: 'pointer' }}>Afficher votre parcours (images, film, visite)</button></Fragment>;
            return <Fragment key={m.id}>{message}<CarteParcours parcours={parcoursEcran.parcours} onAction={actionnerParcours} conversationId={currentConversationId ?? null}
              onType={parcoursEcran.choisirType} onDetail={CONVERGENCE_3D_SITE_ACTIF ? () => {
                if (ouvrirMaquetteMission(false)) return;
                const demande: DemandeOuvertureMaquette = { repondre: setNoticeParcours };
                window.dispatchEvent(new CustomEvent(EVENEMENT_OUVRIR_MAQUETTE_3D, { detail: demande }));
                if (!demande.prise) setNoticeParcours('La maquette 3D s’ouvre depuis la page MimmozIA.');
              } : () => commanderPanneau('parcours')}
              {...(CONVERGENCE_3D_SITE_ACTIF ? { libelleDetail: 'Voir la maquette 3D' } : {})} notice={noticeParcours}
              bim={<EtapesBimChat conversationId={currentConversationId ?? null} statutVolume={parcoursEcran.parcours.etapes.find((x) => x.cle === 'volume')?.statut ?? null}
                mission={parcoursEcran.mission} onPreremplir={(texte) => remplirSaisie(() => texte)} />}
              reglage={(e, ouvert) => reglageDeLEtape(e, { conversationId: currentConversationId ?? null, messages: messages as never, onSend: (t) => handleSend(t), dansLeChat: true, onOuvrirCarte: () => commanderPanneau('terrain-carte'),
                vuesEtape: parcoursEcran.sources.rendu.vues, onValiderVues: (vues) => { try { if (currentConversationId) champsBriefDeLaConversation(currentConversationId, { reglages: { vues } }); } catch { /* sans étude : mémoire du parcours */ } },
                ouvert: ouvert ? { cle: ouvert.cle, carte: false, jeton: ouvert.jeton } : null })} /></Fragment>;
          })
        )}
      </div>
      </ValidationsMissionDuFil.Provider>
      {!empty && strategyQuestions && <div aria-label="Questions pour cette étude" style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '9px 12px', borderTop: `1px solid ${T.borderSoft}` }}>
        {strategyQuestions.map((question) => <button key={question.label} type="button" onClick={() => handleSend(question.prompt)} disabled={isStreaming}
          style={{ flexShrink: 0, border: `1px solid ${T.border}`, borderRadius: 999, background: T.accentSoft,
            color: T.text, padding: '6px 10px', fontSize: 11, cursor: isStreaming ? 'not-allowed' : 'pointer', opacity: isStreaming ? 0.5 : 1 }}>{question.label}</button>)}
      </div>}
      <CopilotInput
        mode={effectiveMode}
        onChangeMode={setMode}
        onSend={(t, options) => handleSend(t, options)}
        onCancel={cancel}
        isStreaming={isStreaming}
        hideModeSelector={Boolean(forceMode)}
        toolbar={composerToolbar}
        remplissage={remplissage}
      />
      <div className="copilot-chat__disclaimer" style={{ color: T.textMuted, borderTop: `1px solid ${T.borderSoft}` }}>
        ⚠️ Mimmo peut commettre des erreurs. Les analyses doivent être vérifiées,
        notamment pour les données juridiques, urbanistiques, fiscales ou financières.
      </div>
    </div>
  );
}
