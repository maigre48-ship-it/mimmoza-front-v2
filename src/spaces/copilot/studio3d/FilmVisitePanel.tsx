// src/spaces/copilot/studio3d/FilmVisitePanel.tsx
//
// FILM, VISITE 360° OU IMAGE PHOTORÉALISTE EN 3 CLICS (contrat docs/studio/CONTRAT_FILM_VISITE.md).
//
// Dans le dossier de l'Espace 3D, sous « Voir en 3D » :
//   clic 1 — « Film », « Visite 360° » ou « Image photoréaliste » ;
//   clic 2 — « Lancer » sur une feuille d'options déjà remplie ;
//   suivi en direct (temps réel + sondage 5 s), bouton Annuler ;
//   clic 3 — « Voir le film » (lecteur intégré, URL signée),
//            « Voir l’image » (image affichée, JPEG et PNG à télécharger) ou
//            « Ouvrir la visite » (/visite/<id>, lien à copier).
// Facturation : aucune — le film et la visite ne débitent pas de jetons ; l'image non plus (02/11/2026).
// IMAGES-2 (03/12/2026) : exception — la VERSION 4K d'un aperçu d'image se commande en jetons (« Commander en 4K »,
// CarteCommandeImage : devis, accord, réservation, débit des seules vues livrées). Les rendus lancés ici restent gratuits.
// Le Studio travaille en coulisses : l'utilisateur ne l'ouvre pas.
// Si la file n'existe pas encore en base : « Bientôt disponible », sans erreur.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, Clapperboard, Copy, ExternalLink, Image as IconeImage, Loader2, Orbit, Play, X } from 'lucide-react';
import type { JarvisDraft } from './jarvisDraft';
import { parcelleRetenue, retenirParcelle } from './parcelleConfirmee';
import type { ConfirmedTerrain } from './terrainCadastre';
import { ConfirmerParcelle } from './ConfirmerParcelle';
import { avecProchaineRevision, preparerChargeVoirEn3D, projetDeLaConversationRelu } from './chargeVoirEn3D';
// VIS-26 lot D : le bâtiment DESSINÉ en vigueur part avec l'aperçu et les images (fiche.modele_batiment, lu par la machine de rendu).
import { travailAvecModele } from './modeleTravail';
import {
  AMBIANCES_IMAGE, annulerTravail, construireTravail, creerTravail, dateCourte, dureeEstimeeApercu, dureeEstimeeImage, estActif, LIBELLES_AMBIANCE, LIBELLES_TYPE,
  LIBELLES_QUALITE_IMAGE, LIBELLES_VUE, libelleStatut, lienVisite, listerTravaux, MENTION_MACHINE_RENDU, optionsParDefaut, phraseElementsOmis,
  phraseSuivi, QUALITES_IMAGE, resumeOptions, suivreTravail, urlSigneeRendu, VUES_IMAGE,
  type Ambiance, type AmbianceImage, type OptionsFilm, type OptionsImage, type OptionsVisite, type QualiteImage, type ResultatFilm,
  type ResultatImage, type ResultatVisite, type TravailStudio, type TypeTravail, type VueImage,
} from '@/lib/studio/travaux';
import './FilmVisitePanel.css';
import { commandeLanceType, demandeDeDefilementFraiche, phraseLancementDansLeChat } from './defilementPanneau';
// LOT X9 — image d'extension : jamais montrée sans vraie photo de la maison.
import { extensionSansPhotoReelle } from './suiviRenduChat';
import { photoRequiseDuResultat } from '@/lib/studio/photoReelle';
// VIS-04 — vues du catalogue (pack plaquette pré-coché, vues à venir grisées « bientôt ») et brief projet de l'étude.
import { catalogueVues, LIBELLES_GROUPE_VUE, MAX_VUES_PAR_IMAGE, vueCochable, vuesPreCochees, type GroupeVue } from '@/lib/studio/catalogueVues';
// VIS-10 — badge étude / photoréaliste et livraison commerciale dans la visionneuse du Dossier 3D.
import { BadgeRealisme, BlocLivraisonImage, DefinitionLivree } from './BlocLivraisonImage';
import { champsBriefDeLaConversation } from '@/spaces/promoteur/shared/briefProjet.store';
// VIS-17 — parcours guidé : ouverture commandée par une étape, réglages film / visite gardés, validation de l'aperçu.
import { lireMemoireParcours, majMemoireParcours } from './parcours.store';
import type { ReglagesFilm, ReglagesVisite } from '@/lib/studio/parcours';
// VIS-28 (24/11) : écran d'une étape du parcours — feuille du type ouverte d'office, « Déjà réalisés » filtré par type,
// « Relancer » sur un rendu en échec.
import { estApercu, HistoriqueRendus } from './HistoriqueRendus';
import type { FeuilleEtape } from './renduParcours';
// VIS-46 — film commandé par le chat : la feuille « Film » montre la MÊME carte « Scénario du film » que le chat (seule
// commande : « Valider et lancer le film ») ; sans scénario proposé, un bouton demande les 3 scénarios à Mimmo.
import { CarteScenarioFilm } from './CarteScenarioFilm';
// VIS-57 — vraie barre de progression (étape en clair, %, temps restant estimé).
import { BarreProgressionRendu } from './BarreProgressionRendu';
// VIS-57 — « Habiller le projet » avant de lancer (matières, déco, extérieurs) ; l'aménagement extérieur part avec le travail.
import { CarteHabillageProjet, useDeleguerParDefaut, useHabillageProjet } from './CarteHabillageProjet';
import { ficheAvecHabillage, habillageAvecDefauts, phraseHabillageParDefaut } from '@/lib/studio/habillageProjet';
import { derniereCarteScenarios } from './scenarioFilmChat';
import { messageScenario } from '@/lib/studio/filmsChat';
import type { ChatMessage } from '../types/copilot.types';
// VIS-85 (VIS-84) : revue client — commentaires épinglés sur le film et les images livrés, lien de relecture.
import RevueDuRendu from '@/spaces/revue/RevueDuRendu';
import { LIBELLE_BOUTON_REVUE, mediasDuPanneau, type MediaAffichePanneau } from '@/lib/revue/mediasPanneau';
// IMAGES-2 — « Commander en 4K » depuis un aperçu d'image terminé : devis en jetons, réservation, suivi, livraison légendée.
import { CarteCommandeImage } from './CarteCommandeImage';
import { commandeImage, lireSoldeJetons } from '@/lib/studio/commandeImage';
// IMAGES-FILM-1 — commande d'images en cours retrouvée sur le compte (interrupteur du site, éteint par défaut).
import { retrouverCommandeImage } from '@/lib/studio/commandeImage';
import { repriseCommandeImageSiteActif } from '@/lib/studio/imagesSite';
import { peutCommanderImage } from '@/lib/studio/commandeImageParcours';
// SITE-CHAINE-1 : version des plans montrée avant le lancement (et mémorisée pour la création du travail).
import { LigneVersionPlans } from './LigneVersionPlans';
// PONT-VISITE-1 : plan de visite validé dans le Studio (reçu par le pont) joint à la visite 360° et montré avant le lancement.
import { usePlanVisite } from './usePlanVisite';
import { lignePlanVisite, planVisiteMemorise, planVisiteRetenu } from '@/lib/studio/chaineRendus/memoirePlanVisite';

/** VIS-46 — texte EXACT du bouton « Proposer des scénarios » (demande de film reconnue par le serveur). */
export const DEMANDE_SCENARIOS_FILM = 'Propose-moi 3 scénarios de film pour ce projet.';

/** VIS-17 — commande d'une étape du parcours : ouvrir une feuille (et sa définition) ou montrer les rendus réalisés. */
export interface CommandeRendu { feuille: TypeTravail | null; qualite?: QualiteImage; jeton: number; /** UX-IMAGES-1 : date du clic (ms) — défilement seulement si la demande est fraîche. */ emiseLe?: number;
  /** UX-IMAGES-1 (défaut n° 4) : l'étape 7 / 8 du chat LANCE le rendu (options de la feuille) — demande fraîche seulement. */
  lancer?: boolean }
/**
 * VIS-28 — écran d'une étape du parcours : type du parcours (pas de nouveau choix Film / Visite / Image), étape affichée
 * et feuille à ouvrir d'office (null : rendus à revoir ou étape bloquée).
 */
export interface ParcoursRendu { type: TypeTravail; cle: string; feuille: FeuilleEtape | null }
const reglagesFilm = (f: OptionsFilm): ReglagesFilm => ({ duree_s: f.duree_s, format: f.format, musique: f.musique, interieurs: f.interieurs, ambiance: f.ambiance });
const reglagesVisite = (v: OptionsVisite): ReglagesVisite => ({ interieurs: v.interieurs, resolution: v.resolution, ambiance: v.ambiance });

/**
 * VIS-14 (I1 e) — vues de départ : celles du brief projet si l'utilisateur en a ENREGISTRÉ (et qu'elles sont
 * produisibles), sinon UNE vue (3/4 gauche) comme avant le chantier. Le pack plaquette reste à un clic.
 */
function vuesInitiales(conversationId: string): VueImage[] {
  let duBrief: readonly VueImage[] = [];
  try { duBrief = champsBriefDeLaConversation(conversationId)?.brief.rendu.vues ?? []; } catch { duBrief = []; }
  // UX-IMAGES-1 : sans vues dans le brief, celles validées dans l'étape 6 du parcours (mémoire de la conversation).
  if (!duBrief.length) duBrief = (lireMemoireParcours(conversationId).vues ?? []) as readonly VueImage[];
  const dispo = VUES_IMAGE.filter(v => duBrief.includes(v));
  return dispo.length ? dispo.slice(0, MAX_VUES_PAR_IMAGE) : [...optionsParDefaut('image').vues];
}

/** VIS-14 (I2) — ambiance du brief projet de l'étude (null : non renseignée ou nuit, non proposée pour l'image). */
function ambianceDuBrief(conversationId: string): AmbianceImage | null {
  try {
    const a = champsBriefDeLaConversation(conversationId)?.brief.rendu.ambiance ?? null;
    return a && (AMBIANCES_IMAGE as readonly string[]).includes(a) ? a as AmbianceImage : null;
  } catch { return null; }
}

const AMBIANCES: Ambiance[] = ['jour', 'fin_de_journee', 'nuit'];
/** VIS-28 — titre de l'écran quand le parcours a fixé le type. */
const TITRES_PARCOURS: Record<TypeTravail, string> = { film: 'Votre film', visite360: 'Votre visite 360°', image: 'Vos images photoréalistes' };

export function FilmVisitePanel({ draft, conversationId, assurerValidation, commande, terrainParDefaut, onValiderApercu, apercuValide, parcoursRendu, messages, onSend }: {
  draft: JarvisDraft;
  conversationId: string;
  /** Valide la fiche si elle ne l'est pas encore (comme « Voir en 3D »). */
  assurerValidation?: () => Promise<void>;
  /** VIS-17 : étape du parcours cliquée (feuille à ouvrir, ou rendus réalisés si `feuille` est null). */
  commande?: CommandeRendu | null;
  /** VIS-17 : terrain de la 3D préparée (parcours mission), retenu pour la conversation s'il n'y en a pas. */
  terrainParDefaut?: ConfirmedTerrain & { adresse?: string | null };
  /** VIS-17 : « Valider cet aperçu » (étape 7) — envoie la validation dans la conversation. */
  onValiderApercu?: (travailId: string) => void;
  apercuValide?: string | null;
  /** VIS-28 : parcours choisi (Images, Film, Visite 360°) et étape affichée — null : écran libre (trois choix). */
  parcoursRendu?: ParcoursRendu | null;
  /** VIS-46 : messages de la conversation (carte « Scénario du film » en vigueur) et envoi dans le chat. */
  messages?: readonly ChatMessage[];
  onSend?: (texte: string) => void;
}) {
  // VIS-46 : avec le chat branché, le film se commande par la carte de scénario (plus de feuille d'options en double).
  const filmParScenario = Boolean(onSend && messages);
  const carteFilm = filmParScenario ? derniereCarteScenarios(messages as never) : null;
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [travaux, setTravaux] = useState<TravailStudio[]>([]);
  const habillage = useHabillageProjet();
  // UX-IMAGES-1 (défaut n° 1) : thème non choisi = « Mimmo choisit » par défaut, jamais bloquant.
  const deleguerParDefaut = useDeleguerParDefaut(`local-espace3d-habillage-${conversationId}`);
  const phraseParDefaut = phraseHabillageParDefaut(habillageAvecDefauts(habillage, '').parDefaut);
  // PONT-VISITE-1 : plan de visite validé dans le Studio, relu dans les traces de la conversation.
  const planVisite = usePlanVisite(conversationId);
  const [feuille, setFeuille] = useState<TypeTravail | null>(null);
  // VIS-17 : réglages film / visite repris de la mémoire du parcours (personnalisation gardée d'une visite à l'autre).
  const [film, setFilm] = useState<OptionsFilm>(() => ({ ...optionsParDefaut('film'), ...(lireMemoireParcours(conversationId).film as Partial<OptionsFilm> | null ?? {}) }));
  const [visite, setVisite] = useState<OptionsVisite>(() => ({ ...optionsParDefaut('visite360'), ...(lireMemoireParcours(conversationId).visite as Partial<OptionsVisite> | null ?? {}) }));
  // VIS-18b : définition du film / de la visite (aperçu court basse définition ou finale) — jamais mémorisée : chaque
  // lancement la choisit (l'étape 7 ouvre la feuille en « aperçu », l'étape 8 en « finale »).
  const [definitionFV, setDefinitionFV] = useState<QualiteImage>('finale');
  const changerFilm = (maj: Partial<OptionsFilm>) => { const n = { ...film, ...maj }; setFilm(n); majMemoireParcours(conversationId, { film: reglagesFilm(n) }); };
  const changerVisite = (maj: Partial<OptionsVisite>) => { const n = { ...visite, ...maj }; setVisite(n); majMemoireParcours(conversationId, { visite: reglagesVisite(n) }); };
  const racine = useRef<HTMLElement | null>(null);
  const [image, setImage] = useState<OptionsImage>(() => ({ ...optionsParDefaut('image'), vues: vuesInitiales(conversationId), ambiance: ambianceDuBrief(conversationId) ?? 'jour' }));
  // VIS-14 (I2) : l'ambiance n'est envoyée que si l'utilisateur l'a CHOISIE ; sinon le worker applique celle du brief.
  const [ambianceChoisie, setAmbianceChoisie] = useState(false);
  // VIS-94 (03/12) : consigne libre pour la retouche IA des abords (les bâtiments ne sont jamais modifiés) ; gardée par conversation.
  const [ambianceIA, setAmbianceIA] = useState<string>(() => lireMemoireParcours(conversationId).ambianceIA ?? '');
  const changerAmbianceIA = (v: string) => { const t = v.slice(0, 300); setAmbianceIA(t); majMemoireParcours(conversationId, { ambianceIA: t || null }); };
  const [visionneuse, setVisionneuse] = useState<{ id: string; images: { libelle: string; url: string; jpeg: string; png: string | null; vue: VueImage }[]; avertissements: string[]; resultat: ResultatImage } | null>(null);
  // 23/11 — image vue EN GRAND (plein écran, par-dessus toute la page) : index dans la visionneuse ; Échap, ← → .
  const [grand, setGrand] = useState<number | null>(null);
  useEffect(() => {
    if (grand === null) return;
    const n = visionneuse?.images.length ?? 0;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGrand(null);
      else if (e.key === 'ArrowRight' && n > 1) setGrand((g) => (g === null ? g : (g + 1) % n));
      else if (e.key === 'ArrowLeft' && n > 1) setGrand((g) => (g === null ? g : (g - 1 + n) % n));
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [grand, visionneuse]);
  const [terrainManquant, setTerrainManquant] = useState(false);
  // INTEGRATION-9 : lancement demandé dans la conversation alors que le terrain manquait — il part dès le terrain confirmé
  // (le panneau ne porte plus de bouton « Lancer » : un seul endroit pour lancer, le fil du chat).
  const [enAttenteTerrain, setEnAttenteTerrain] = useState<{ type: TypeTravail; options: unknown } | null>(null);
  const [lancement, setLancement] = useState(false);
  /** VIS-28 : rendu en échec en cours de relance (identifiant). */
  const [relance, setRelance] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [annonce, setAnnonce] = useState<TravailStudio | null>(null);
  const [lecteur, setLecteur] = useState<{ id: string; url: string; poster: string | null; apercu?: boolean; resultat?: unknown } | null>(null);
  // VIS-85 (VIS-84) : revue ouverte (plein écran) sur le film ou les images affichés.
  const [revueOuverte, setRevueOuverte] = useState<{ jobId: string; support: 'film' | 'image'; medias: MediaAffichePanneau[] } | null>(null);
  const [copie, setCopie] = useState<string | null>(null);
  // IMAGES-2 — aperçu dont la version 4K est en cours de commande (carte ouverte).
  const [commandeSource, setCommandeSource] = useState<TravailStudio | null>(null);
  // IMAGES-4 — « Commander en 4K » n'apparaît que si le serveur dit la vente OUVERTE pour ce compte (sinon : rien).
  const [venteOuverte, setVenteOuverte] = useState(false);
  useEffect(() => {
    let vivant = true;
    void commandeImage.vente().then((v) => { if (vivant) setVenteOuverte(v?.ouverte === true); }).catch(() => { /* inconnu : fermé */ });
    return () => { vivant = false; };
  }, []);
  const suivis = useRef(new Map<string, () => void>());

  // Historique de la conversation (et détection « file pas encore installée »).
  useEffect(() => {
    let vivant = true;
    void listerTravaux(conversationId).then(r => {
      if (!vivant) return;
      setDisponible(r.disponible);
      if (r.disponible) setTravaux(r.valeur);
    }).catch(() => { if (vivant) setDisponible(true); });
    const actifs = suivis.current;
    return () => { vivant = false; actifs.forEach(arreter => arreter()); actifs.clear(); };
  }, [conversationId]);

  const recevoir = useCallback((t: TravailStudio) => {
    setTravaux(liste => {
      const avant = liste.find(x => x.id === t.id);
      if (avant && estActif(avant.statut) && t.statut === 'termine') setAnnonce(t);
      return avant ? liste.map(x => (x.id === t.id ? t : x)) : [t, ...liste];
    });
    if (!estActif(t.statut)) suivis.current.delete(t.id);
  }, []);

  // Suivi en direct de chaque travail actif.
  useEffect(() => {
    for (const t of travaux) {
      if (estActif(t.statut) && !suivis.current.has(t.id)) suivis.current.set(t.id, suivreTravail(t.id, recevoir));
    }
  }, [travaux, recevoir]);

  const ouvrirFeuille = (type: TypeTravail) => {
    // VIS-17 : parcours « mission » — le terrain de la 3D préparée vaut parcelle de la conversation.
    if (!parcelleRetenue(conversationId) && terrainParDefaut) retenirParcelle(conversationId, terrainParDefaut);
    setFeuille(type);
    setMessage('');
    setTerrainManquant(!parcelleRetenue(conversationId));
  };
  // VIS-17 : une étape du parcours ouvre la feuille voulue (aperçu rapide ou définition finale) ou montre les rendus.
  const jetonCommande = commande?.jeton ?? 0;
  const dernierJetonCommande = useRef(0);
  useEffect(() => {
    if (!commande || jetonCommande === 0 || jetonCommande === dernierJetonCommande.current) return;
    const precedentJeton = dernierJetonCommande.current;
    dernierJetonCommande.current = jetonCommande;
    if (commande.feuille) {
      ouvrirFeuille(commande.feuille);
      if (commande.feuille === 'image' && commande.qualite) setImage(o => ({ ...o, qualite: commande.qualite! }));
      // VIS-18b : film / visite — l'étape 7 ouvre la feuille en aperçu, l'étape 8 en finale.
      if (commande.feuille !== 'image') setDefinitionFV(commande.qualite ?? 'finale');
    } else setFeuille(null);
    // UX-IMAGES-1 (défaut n° 7) : au remontage du panneau pendant le suivi, le même vieux jeton ne refait plus défiler.
    const fraiche = demandeDeDefilementFraiche({ jeton: jetonCommande, dejaTraite: precedentJeton, emiseLe: commande.emiseLe, maintenant: Date.now() });
    if (fraiche) racine.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    // UX-IMAGES-1 (défaut n° 4) : lancement commandé par le chat (jamais au remontage : demande fraîche et datée exigée).
    const typeLance = commandeLanceType(commande, fraiche, filmParScenario);
    if (typeLance === 'image') {
      const optionsImage: OptionsImage = ambianceChoisie ? image : (({ ambiance: _a, ...reste }) => reste)(image);
      void lancerTravail('image', { ...optionsImage, ...(commande.qualite ? { qualite: commande.qualite } : {}) });
    } else if (typeLance) {
      const apercuFV = commande.qualite === 'apercu' ? { qualite: 'apercu' as const } : {};
      void lancerTravail(typeLance, typeLance === 'film' ? { ...film, ...apercuFV } : { ...visite, ...apercuFV });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jetonCommande]);
  // VIS-28 : l'écran d'une étape de rendu s'ouvre DIRECTEMENT sur la feuille du type du parcours — à l'arrivée (étape
  // courante par défaut), au clic d'une pastille de l'en-tête ou d'une étape du chat. Une fois par étape affichée
  // (fermer la feuille la laisse fermée jusqu'au prochain changement d'étape).
  const cleParcours = parcoursRendu ? `${parcoursRendu.cle}|${parcoursRendu.feuille?.feuille ?? '-'}|${parcoursRendu.feuille?.qualite ?? '-'}` : null;
  useEffect(() => {
    const f = parcoursRendu?.feuille;
    // Étape de rendu sans feuille (rendus à revoir, étape bloquée) : la feuille d'une autre étape ne reste pas ouverte.
    if (!f) { if (parcoursRendu?.cle) setFeuille(null); return; }
    ouvrirFeuille(f.feuille);
    if (f.qualite) {
      if (f.feuille === 'image') setImage(o => ({ ...o, qualite: f.qualite! }));
      else setDefinitionFV(f.qualite);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleParcours]);

  /**
   * Lancement d'un rendu (clic « Lancer » de la feuille, ou VIS-28 « Relancer » d'un rendu en échec avec ses options).
   * Aucun jeton débité : l'insertion dans studio_jobs n'appelle aucune facturation (rendus non facturés aujourd'hui).
   */
  const lancerTravail = async (type: TypeTravail, options: unknown, relanceDe?: string) => {
    if (lancement) return;
    // UX-IMAGES-1 (remplace la garde VIS-57 côté site) : les thèmes non choisis partent en « Mimmo choisit ».
    const { habillage: habillageLance, parDefaut } = habillageAvecDefauts(habillage, new Date().toISOString());
    const terrain = parcelleRetenue(conversationId);
    if (!terrain) { if (relanceDe) ouvrirFeuille(type); else { setTerrainManquant(true); setEnAttenteTerrain({ type, options }); } return; }
    setEnAttenteTerrain(null);
    setLancement(true);
    if (parDefaut.length) deleguerParDefaut(parDefaut);
    if (relanceDe) setRelance(relanceDe);
    setMessage('');
    try {
      await assurerValidation?.().catch(() => undefined);
      // Même charge Studio que « Voir en 3D » (terrain, relief connu, architecture, plans).
      const { construit } = await preparerChargeVoirEn3D(draft, conversationId, terrain);
      if (!construit.ok) { setMessage(`Le projet n’a pas pu être préparé : ${construit.erreur}.`); return; }
      const chargeBase = avecProchaineRevision(construit.projet, conversationId);
      // VIS-94 : la consigne d'ambiance voyage dans la charge (lue par le worker : charge.json → ambianceIA).
      const consigneIA = type === 'image' ? ambianceIA.trim() : '';
      const charge = consigneIA ? ({ ...chargeBase, ambianceIA: consigneIA } as typeof chargeBase) : chargeBase;
      const travail = construireTravail(type, draft, conversationId, charge, options);
      if (!travail.ok) { setMessage(travail.erreur); return; }
      // VIS-26 lot D : même dessin que « Voir en 3D » (dernier « Reproduire en 3D »), ramené à la hauteur de la 3D préparée.
      // VIS-34 : dessin ET portée lus dans la 3D préparée de la conversation (base) — plus seulement la mémoire du chat :
      // conversation rechargée, autre onglet → le rendu porte toujours le projet en vigueur (`fiche.modele_batiment.portee`).
      const dessin = await projetDeLaConversationRelu(conversationId);
      const avecDessin = travailAvecModele(travail.valeur, dessin?.modele ?? null, dessin?.portee ?? null);
      // VIS-57 : habillage choisi + aménagement extérieur placé par l'utilisateur (fiche.amenagement_exterieur).
      // PONT-VISITE-1 : visite 360° → plan de visite validé dans le Studio (le plus récent reçu), relu sans confiance par creerTravail
      // (joint seulement si les options de la chaîne sont actives : chaineRendusOptionsActives, essai local de FILM-VISITE-2).
      const r = await creerTravail({ ...avecDessin.travail, fiche: ficheAvecHabillage(avecDessin.travail.fiche, habillageLance) },
        type === 'visite360' ? { planVisite: planVisiteRetenu(planVisiteMemorise(conversationId), planVisite) } : {});
      if (!r.disponible) { setDisponible(false); setFeuille(null); return; }
      setTravaux(liste => [r.valeur, ...liste.filter(x => x.id !== r.valeur.id)]);
      if (!relanceDe) setFeuille(null);
      if (avecDessin.note) setMessage(avecDessin.note);
    } catch (erreur) {
      setMessage(erreur instanceof Error ? erreur.message : 'Le lancement n’a pas abouti.');
    } finally {
      setLancement(false);
      setRelance(null);
    }
  };

  /** VIS-28 — « Relancer » : même rendu, mêmes options que le rendu en échec (un clic, pas de nouvelle feuille). */
  const relancer = (t: TravailStudio) => { void lancerTravail(t.type, t.options, t.id); };

  const annuler = async (id: string) => {
    try {
      const t = await annulerTravail(id);
      if (t) recevoir(t);
    } catch (erreur) {
      setMessage(erreur instanceof Error ? erreur.message : 'Annulation impossible.');
    }
  };

  const voirFilm = async (t: TravailStudio) => {
    const r = t.resultat as ResultatFilm | null;
    if (!r?.video_path) return;
    setMessage('');
    try {
      const [url, poster] = await Promise.all([
        urlSigneeRendu(r.video_path),
        r.poster_path ? urlSigneeRendu(r.poster_path).catch(() => null) : Promise.resolve(null),
      ]);
      setLecteur({ id: t.id, url, poster, apercu: estApercu(t), resultat: r });
      setAnnonce(null);
    } catch (erreur) {
      setMessage(erreur instanceof Error ? erreur.message : 'Le film n’est pas accessible.');
    }
  };

  const voirImage = async (t: TravailStudio) => {
    const r = t.resultat as ResultatImage | null;
    if (extensionSansPhotoReelle(t)) { setMessage(photoRequiseDuResultat(t.resultat)?.texte ?? ''); return; }
    if (!r?.images?.length) return;
    setMessage('');
    try {
      const images = await Promise.all(r.images.map(async i => {
        const nom = `mimmoza-${i.vue}`;
        const [url, jpeg, png] = await Promise.all([
          urlSigneeRendu(i.jpeg_path),
          urlSigneeRendu(i.jpeg_path, 3600, `${nom}.jpg`),
          i.png_path ? urlSigneeRendu(i.png_path, 3600, `${nom}.png`).catch(() => null) : Promise.resolve(null),
        ]);
        return { libelle: i.libelle, url, jpeg, png, vue: i.vue };
      }));
      setVisionneuse({ id: t.id, images, avertissements: r.avertissements ?? [], resultat: r });
      setAnnonce(null);
    } catch (erreur) {
      setMessage(erreur instanceof Error ? erreur.message : 'L’image n’est pas accessible.');
    }
  };

  // VIS-14 (M5) : le calcul se fait sur l'état courant, l'écriture du brief (store) HORS de l'updater de setState
  // (un updater doit rester pur : React peut le rejouer en mode strict).
  const choisirVues = (vues: VueImage[]) => {
    setImage(o => ({ ...o, vues }));
    // VIS-04 : le choix des vues est enregistré dans le brief projet de l'étude (repris par le chat et les relances).
    try { champsBriefDeLaConversation(conversationId, { reglages: { vues } }); } catch { /* sans étude : choix local */ }
  };
  const basculerVue = (v: VueImage) => {
    const avec = image.vues.includes(v);
    if (avec && image.vues.length === 1) return; // au moins une vue
    if (!avec && image.vues.length >= MAX_VUES_PAR_IMAGE) return; // au plus 6 vues par image (machine de rendu)
    choisirVues(VUES_IMAGE.filter(x => (x === v ? !avec : image.vues.includes(x))));
  };
  /** VIS-14 (I1 e) — pack plaquette (produisible) en un clic, durée totale affichée avant lancement. */
  const packPlaquette = vuesPreCochees();

  const copierLien = async (visiteId: string) => {
    const lien = lienVisite(visiteId, window.location.origin);
    try {
      await navigator.clipboard.writeText(lien);
      setCopie(visiteId);
      window.setTimeout(() => setCopie(c => (c === visiteId ? null : c)), 2500);
    } catch {
      window.prompt('Copiez ce lien :', lien);
    }
  };

  const confirmerTerrain = (terrain: ConfirmedTerrain & { adresse: string | null }) => {
    retenirParcelle(conversationId, terrain);
    setTerrainManquant(!parcelleRetenue(conversationId));
    // INTEGRATION-9 : le lancement demandé dans la conversation part maintenant (aucun second clic dans le panneau).
    if (enAttenteTerrain && parcelleRetenue(conversationId)) {
      const attente = enAttenteTerrain;
      setEnAttenteTerrain(null);
      void lancerTravail(attente.type, attente.options);
    }
  };

  const actifs = travaux.filter(t => estActif(t.statut));
  // VIS-57 — horloge de la barre de progression (temps restant estimé) tant qu'un rendu est actif.
  const [horloge, setHorloge] = useState(() => Date.now());
  const nbActifs = actifs.length;
  useEffect(() => {
    if (!nbActifs) return;
    setHorloge(Date.now());
    const h = window.setInterval(() => setHorloge(Date.now()), 10_000);
    return () => window.clearInterval(h);
  }, [nbActifs, travaux]);
  const historique = travaux.filter(t => !estActif(t.statut));
  const typeParcours = parcoursRendu?.type ?? null;
  const indispo = disponible === false;

  return (
    <section className="mzia-rendu" aria-label={typeParcours ? TITRES_PARCOURS[typeParcours] : 'Film, visite 360° ou image'} ref={racine}>
      {/* VIS-28 : avec un parcours, le type est DÉJÀ choisi (sélecteur de la carte du chat) — l'écran porte son nom, sans
          les trois cartes Film / Visite 360° / Image. */}
      <div className="mzia-rendu__entete">
        <strong>{typeParcours ? TITRES_PARCOURS[typeParcours] : 'Film, visite 360° ou image'}</strong>
        <span>{typeParcours ? 'Type choisi dans « Votre parcours » (conversation). Calculé en qualité photo, prêt à partager.' : 'Calculés en qualité photo, prêts à partager.'}</span>
      </div>

      {indispo && <p className="mzia-rendu__bientot" role="status">Films, visites 360° et images : bientôt disponible.</p>}

      {typeParcours && !feuille && parcoursRendu?.feuille && !indispo && <button type="button" className="mzia-rendu__rouvrir"
        onClick={() => ouvrirFeuille(typeParcours)}>Ouvrir les réglages — {LIBELLES_TYPE[typeParcours]}</button>}

      {!typeParcours && <div className="mzia-rendu__choix">
        <button type="button" className={feuille === 'film' ? 'is-actif' : ''} disabled={indispo || disponible === null}
          aria-pressed={feuille === 'film'} onClick={() => ouvrirFeuille('film')}>
          <Clapperboard size={22} strokeWidth={1.6} /><b>Film</b><small>Vidéo de présentation</small>
        </button>
        <button type="button" className={feuille === 'visite360' ? 'is-actif' : ''} disabled={indispo || disponible === null}
          aria-pressed={feuille === 'visite360'} onClick={() => ouvrirFeuille('visite360')}>
          <Orbit size={22} strokeWidth={1.6} /><b>Visite 360°</b><small>À parcourir dans le navigateur</small>
        </button>
        <button type="button" className={feuille === 'image' ? 'is-actif' : ''} disabled={indispo || disponible === null}
          aria-pressed={feuille === 'image'} onClick={() => ouvrirFeuille('image')}>
          <Camera size={22} strokeWidth={1.6} /><b>Image photoréaliste</b><small>Vue depuis la rue, JPEG et PNG</small>
        </button>
      </div>}

      {annonce && <div className="mzia-rendu__annonce" role="status">
        <Check size={16} /> <span>{phraseSuivi(annonce)}</span>
        {annonce.type === 'film'
          ? <button type="button" className="is-primaire" onClick={() => void voirFilm(annonce)}><Play size={14} /> Voir le film</button>
          : annonce.type === 'image'
          ? <button type="button" className="is-primaire" onClick={() => void voirImage(annonce)}><IconeImage size={14} /> Voir l’image</button>
          : annonce.resultat && <>
            <a className="mzia-rendu__bouton is-primaire" href={`/visite/${encodeURIComponent((annonce.resultat as ResultatVisite).visite_id)}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Ouvrir la visite</a>
            <button type="button" onClick={() => void copierLien((annonce.resultat as ResultatVisite).visite_id)}>{copie === (annonce.resultat as ResultatVisite).visite_id ? <><Check size={13} /> Copié</> : <><Copy size={13} /> Copier le lien</>}</button>
          </>}
        <button type="button" className="mzia-rendu__fermer" aria-label="Fermer la notification" onClick={() => setAnnonce(null)}><X size={14} /></button>
        {phraseElementsOmis(annonce.elements_omis) && <small className="mzia-rendu__omis">{phraseElementsOmis(annonce.elements_omis)}</small>}
      </div>}

      {feuille && <div className="mzia-rendu__feuille" role="dialog" aria-label={`Options — ${LIBELLES_TYPE[feuille]}`}>
        <div className="mzia-rendu__feuille-barre">
          <span>{feuille === 'film' ? 'Votre film' : feuille === 'image' ? 'Votre image photoréaliste' : 'Votre visite 360°'}</span>
          <button type="button" className="mzia-rendu__fermer" aria-label="Fermer" onClick={() => setFeuille(null)}><X size={14} /></button>
        </div>
        {feuille === 'film' && filmParScenario && <div className="mzia-rendu__feuille-corps">
          {carteFilm
            ? <CarteScenarioFilm carte={carteFilm} messageId={`local-espace3d-${carteFilm.appelId}`} onSend={onSend} compacte />
            : <>
              <p className="mzia-rendu__estimation">Mimmo propose 3 scénarios construits sur votre projet (arrivée par la rue, visite intérieure, format réseaux) ; vous les modifiez ou les validez ici ou dans le chat.</p>
              <button type="button" className="mzia-rendu__lancer" onClick={() => onSend?.(DEMANDE_SCENARIOS_FILM)}>Proposer des scénarios de film</button>
            </>}
        </div>}
        {!(feuille === 'film' && filmParScenario) && <div className="mzia-rendu__feuille-corps">
          {feuille === 'film' && <Choix titre="Durée" valeur={film.duree_s} options={[[30, '30 s'], [60, '1 min'], [90, '1 min 30']]}
            onChange={v => changerFilm({ duree_s: v })} />}
          {feuille === 'image' && (['exterieur', 'privatif', 'interieur'] as GroupeVue[]).map(groupe => (
            <fieldset key={groupe} className="mzia-rendu__groupe">
              <legend>{groupe === 'exterieur' ? `Vues · ${LIBELLES_GROUPE_VUE[groupe]} (1 à ${String(Math.min(MAX_VUES_PAR_IMAGE, VUES_IMAGE.length))})` : LIBELLES_GROUPE_VUE[groupe]}</legend>
              <div>{catalogueVues().filter(c => c.groupe === groupe).map(c => vueCochable(c)
                ? <button key={c.id} type="button" aria-pressed={image.vues.includes(c.id)} title={c.condition ? `Produite ${c.condition} ; sinon refusée avec sa raison.` : undefined}
                  className={image.vues.includes(c.id) ? 'is-actif' : ''} onClick={() => basculerVue(c.id)}>{LIBELLES_VUE[c.id]}{c.statut === 'sous_condition' ? ' · selon projet' : ''}</button>
                : <button key={c.id} type="button" disabled aria-disabled="true" title="Vue prévue, pas encore produite par la machine de rendu"
                  style={{ opacity: 0.5, cursor: 'not-allowed' }}>{c.libelle} · bientôt</button>)}</div>
            </fieldset>))}
          {feuille === 'image' && <p className="mzia-rendu__estimation">
            <button type="button" aria-pressed={packPlaquette.length === image.vues.length && packPlaquette.every(v => image.vues.includes(v))}
              onClick={() => choisirVues(packPlaquette)}>Pack plaquette</button>{' '}
            {packPlaquette.map(v => LIBELLES_VUE[v]).join(', ')} — {String(packPlaquette.length)} vue{packPlaquette.length > 1 ? 's' : ''}, durée totale {dureeEstimeeImage(packPlaquette.length, image.qualite, undefined, packPlaquette)}.
          </p>}
          {feuille === 'image'
            ? <Choix titre="Lumière" valeur={image.ambiance ?? 'jour'}
              options={AMBIANCES_IMAGE.map(a => [a, LIBELLES_AMBIANCE[a]] as [AmbianceImage, string])}
              onChange={v => {
                setAmbianceChoisie(true); setImage(o => ({ ...o, ambiance: v }));
                // VIS-17 : la lumière choisie rejoint le brief projet (étape 6 « Vues & ambiance »).
                try { champsBriefDeLaConversation(conversationId, { reglages: { ambiance: v } }); } catch { /* sans étude : choix local */ }
              }} />
            : <Choix titre="Lumière" valeur={feuille === 'film' ? film.ambiance : visite.ambiance}
              options={AMBIANCES.map(a => [a, LIBELLES_AMBIANCE[a]] as [Ambiance, string])}
              onChange={v => (feuille === 'film' ? changerFilm({ ambiance: v }) : changerVisite({ ambiance: v }))} />}
          {feuille === 'film' && <Choix titre="Format" valeur={film.format} options={[['16:9', 'Paysage'], ['9:16', 'Vertical (téléphone)']]}
            onChange={v => changerFilm({ format: v })} />}
          {feuille === 'visite360' && definitionFV === 'finale' && <Choix titre="Qualité" valeur={visite.resolution} options={[['6k', 'Haute'], ['8k', 'Très haute (plus long)']]}
            onChange={v => changerVisite({ resolution: v })} />}
          {/* VIS-18b : aperçu du film (court, basse définition, mêmes plans) / de la visite (panoramas basse définition). */}
          {feuille !== 'image' && <Choix titre="Définition" valeur={definitionFV}
            options={[['apercu', feuille === 'film' ? 'Aperçu (film court, basse définition)' : 'Aperçu (panoramas basse définition)'], ['finale', feuille === 'film' ? 'Film final' : 'Visite finale']] as [QualiteImage, string][]}
            onChange={setDefinitionFV} />}
          {feuille !== 'image' && definitionFV === 'apercu' && <p className="mzia-rendu__estimation" role="note">
            Durée estimée : {dureeEstimeeApercu(feuille)}. {feuille === 'film' ? 'Mêmes plans que le film final, 1,5 s par plan, sans musique ni format vertical' : 'Mêmes points de vue que la visite finale'} : de quoi vérifier avant le rendu final.
          </p>}
          {feuille === 'image' && <Choix titre="Définition" valeur={image.qualite}
            options={QUALITES_IMAGE.map(q => [q, LIBELLES_QUALITE_IMAGE[q]] as [QualiteImage, string])}
            onChange={v => setImage(o => ({ ...o, qualite: v }))} />}
          {feuille === 'image' && <p className="mzia-rendu__estimation" role="note">
            Durée estimée : {dureeEstimeeImage(image.vues.length, image.qualite, undefined, image.vues)}. {!ambianceChoisie && ambianceDuBrief(conversationId) ? 'Lumière du brief projet. ' : ''}{MENTION_MACHINE_RENDU} Seuls les éléments disposant d’un modèle photoréaliste figurent sur l’image ; les autres sont omis et listés.
          </p>}
          {feuille !== 'image' && <label className="mzia-rendu__case">
            <input type="checkbox" checked={feuille === 'film' ? film.interieurs : visite.interieurs}
              onChange={e => (feuille === 'film' ? changerFilm({ interieurs: e.target.checked }) : changerVisite({ interieurs: e.target.checked }))} />
            Montrer aussi l’intérieur des logements
          </label>}
          {feuille === 'film' && <label className="mzia-rendu__case">
            <input type="checkbox" checked={film.musique} onChange={e => changerFilm({ musique: e.target.checked })} />
            Ajouter une musique d’ambiance
          </label>}
          {terrainManquant && <div className="mzia-rendu__terrain">
            <p>Il manque l’emplacement du terrain.</p>
            <ConfirmerParcelle adresseInitiale={draft.localisation} libelleConfirmer="Confirmer ce terrain"
              onConfirmer={confirmerTerrain} onAnnuler={() => setFeuille(null)} />
          </div>}
          <CarteHabillageProjet messageId={`local-espace3d-habillage-${conversationId}`} type={feuille} integree />
          {feuille === 'image' && <label className="mzia-rendu__consigne-ia">
            <span>Consigne pour l’IA <em>(facultatif)</em></span>
            <textarea rows={3} maxLength={300} value={ambianceIA} onChange={e => changerAmbianceIA(e.target.value)}
              placeholder="Ex. : village basque, maisons blanches aux volets rouges, platanes, fronton de pelote au loin, fin d’après-midi d’été" />
            <small>Elle s’applique aux abords (rue, jardins, voisins, passants). Vos bâtiments ne sont jamais modifiés. {ambianceIA.length}/300</small>
          </label>}
          <LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />
          {feuille === 'visite360' && <p className="mzia-rendu__estimation" role="note">{lignePlanVisite(planVisite)}</p>}
          {message && <p className="mzia-rendu__erreur" role="alert">{message}</p>}
          {phraseParDefaut && <p className="mzia-rendu__estimation" role="note">{phraseParDefaut}</p>}
          {/* INTEGRATION-9 (UX-IMAGES-1, principe validé par Albé) : un seul endroit pour lancer, le fil du chat ; le panneau
              montre (réglages, suivi), il ne commande pas — plus de bouton « Lancer » ici. */}
          {lancement
            ? <p className="mzia-rendu__estimation" role="status"><Loader2 size={14} className="mzia-rendu__tourne" /> Lancement…</p>
            : <p className="mzia-rendu__estimation" role="note">{phraseLancementDansLeChat(terrainManquant, enAttenteTerrain !== null)}</p>}
          <small>Vous serez prévenu ici quand ce sera prêt. Vous pouvez continuer à travailler.</small>
        </div>}
      </div>}

      {!feuille && message && <p className="mzia-rendu__erreur" role="alert">{message}</p>}

      {actifs.map(t => <div key={t.id} className="mzia-rendu__suivi">
        <div className="mzia-rendu__suivi-titre"><b>{LIBELLES_TYPE[t.type]}</b><span>{libelleStatut(t.statut)}</span></div>
        <BarreProgressionRendu travail={t} maintenant={horloge} />
        <p>{phraseSuivi(t)}</p>
        <button type="button" onClick={() => void annuler(t.id)}>Annuler</button>
      </div>)}

      {lecteur && <div className="mzia-rendu__lecteur">
        <video src={lecteur.url} poster={lecteur.poster ?? undefined} controls autoPlay playsInline preload="metadata" />
        <div><a className="mzia-rendu__bouton" href={lecteur.url} download target="_blank" rel="noreferrer">Télécharger</a>
          {/* VIS-85 (VIS-84) : commentaires épinglés sur le film, lien de relecture pour le client. */}
          <button type="button" onClick={() => setRevueOuverte({ jobId: lecteur.id, support: 'film', medias: mediasDuPanneau('film', lecteur.resultat, { film: { url: lecteur.url, urlPoster: lecteur.poster } }) })}>{LIBELLE_BOUTON_REVUE}</button>
          <button type="button" onClick={() => setLecteur(null)}>Fermer le lecteur</button></div>
        {/* VIS-18b : étape 7 du parcours Film — l'aperçu regardé se valide ici (message dans la conversation). */}
        {lecteur.apercu && onValiderApercu && (apercuValide === lecteur.id
          ? <p className="mzia-rendu__estimation" role="status"><Check size={13} /> Aperçu validé : passez au film final.</p>
          : <p className="mzia-rendu__estimation">C’est bon ? <button type="button" className="is-primaire" onClick={() => onValiderApercu(lecteur.id)}>Valider cet aperçu</button> — sinon, corrigez l’étape voulue (style, scénario…) et relancez un aperçu.</p>)}
      </div>}

      {visionneuse && grand !== null && visionneuse.images[grand] && createPortal(
        <div className="mzia-grand" role="dialog" aria-modal="true" aria-label="Image en grand" onClick={() => setGrand(null)}>
          <img src={visionneuse.images[grand].url} alt={`Image du projet — vue ${visionneuse.images[grand].libelle}`} onClick={(e) => e.stopPropagation()} />
          <div className="mzia-grand__barre" onClick={(e) => e.stopPropagation()}>
            {visionneuse.images.length > 1 && <button type="button" onClick={() => setGrand((grand - 1 + visionneuse.images.length) % visionneuse.images.length)}>← Précédente</button>}
            <strong>{visionneuse.images[grand].libelle}{visionneuse.images.length > 1 ? ` · ${String(grand + 1)} / ${String(visionneuse.images.length)}` : ''}</strong>
            {visionneuse.images.length > 1 && <button type="button" onClick={() => setGrand((grand + 1) % visionneuse.images.length)}>Suivante →</button>}
            <a href={visionneuse.images[grand].url} target="_blank" rel="noreferrer">Ouvrir dans un onglet</a>
            <button type="button" onClick={() => setGrand(null)}>Fermer (Échap)</button>
          </div>
        </div>, document.body)}
      {visionneuse && <div className="mzia-rendu__lecteur mzia-rendu__images">
        {visionneuse.images.map((i, n) => <figure key={i.url}>
          <button type="button" className="mzia-rendu__agrandir" onClick={() => setGrand(n)} title="Voir en grand" aria-label={`Voir en grand — vue ${i.libelle}`}>
            <img src={i.url} alt={`Image du projet — vue ${i.libelle}`} loading="lazy" />
            <span>Voir en grand</span>
          </button>
          {/* VIS-14 : badge PAR VUE et définition réellement livrée. */}
          <figcaption>{i.libelle} <BadgeRealisme resultat={visionneuse.resultat} image={visionneuse.resultat.images.find(x => x.vue === i.vue)} /><DefinitionLivree image={visionneuse.resultat.images.find(x => x.vue === i.vue)} /> — <a href={i.jpeg} download>JPEG</a>{i.png && <> · <a href={i.png} download>PNG</a></>}</figcaption>
        </figure>)}
        {/* VIS-10 : brief appliqué, vues non produites, livraison commerciale (liens signés au clic). */}
        <BlocLivraisonImage resultat={visionneuse.resultat} avecVuesNonProduites />
        {/* VIS-17 : étape 7 du parcours — l'aperçu regardé se valide ici (message dans la conversation). */}
        {visionneuse.resultat.qualite === 'apercu' && onValiderApercu && (apercuValide === visionneuse.id
          ? <p className="mzia-rendu__estimation" role="status"><Check size={13} /> Aperçu validé : passez au rendu final.</p>
          : <p className="mzia-rendu__estimation">C’est bon ? <button type="button" className="is-primaire" onClick={() => onValiderApercu(visionneuse.id)}>Valider cet aperçu</button> — sinon, corrigez l’étape voulue (style, vues…) et relancez un aperçu.</p>)}
        {visionneuse.avertissements.length > 0 && <ul className="mzia-rendu__avertissements">
          {visionneuse.avertissements.map(a => <li key={a}>{a}</li>)}
        </ul>}
        <div>
          {/* VIS-85 (VIS-84) : commentaires épinglés sur les images, lien de relecture pour le client. */}
          <button type="button" onClick={() => setRevueOuverte({ jobId: visionneuse.id, support: 'image', medias: mediasDuPanneau('image', visionneuse.resultat, Object.fromEntries(visionneuse.images.map((i) => [i.vue, { url: i.url }]))) })}>{LIBELLE_BOUTON_REVUE}</button>
          {/* IMAGES-2 : l'aperçu regardé se commande en 4K (devis en jetons avant toute réservation). */}
          {(() => { const t = travaux.find(x => x.id === visionneuse.id); return t && venteOuverte && peutCommanderImage(t)
            ? <button type="button" className="is-primaire" onClick={() => { setCommandeSource(t); setVisionneuse(null); }}>Commander en 4K</button> : null; })()}
          <button type="button" onClick={() => setVisionneuse(null)}>Fermer</button>
        </div>
      </div>}
      {revueOuverte && <RevueDuRendu jobId={revueOuverte.jobId} support={revueOuverte.support} medias={revueOuverte.medias} onFermer={() => setRevueOuverte(null)} />}

      {/* VIS-28 : rendus du type du parcours seulement (les autres derrière « Autres rendus (n) ») ; « Relancer » en échec. */}
      {/* IMAGES-2 : commande de la version 4K (jetons) d'un aperçu terminé. */}
      {commandeSource && <CarteCommandeImage key={commandeSource.id} source={commandeSource} client={commandeImage}
        lireSolde={lireSoldeJetons} conversationId={conversationId} onFermer={() => setCommandeSource(null)}
        stockage={typeof window !== 'undefined' ? window.localStorage : null}
        suivreTravail={suivreTravail} retrouverCommande={repriseCommandeImageSiteActif() ? retrouverCommandeImage : undefined} />}
      <HistoriqueRendus travaux={historique} tous={travaux} type={typeParcours} onVoirFilm={t => void voirFilm(t)} onVoirImage={t => void voirImage(t)}
        onCopierLien={id => void copierLien(id)} copie={copie} onValiderApercu={onValiderApercu} apercuValide={apercuValide}
        onRelancer={indispo ? undefined : relancer} relance={relance} onCommanderImage={indispo || !venteOuverte ? undefined : setCommandeSource}
        onScenario={onSend ? (action, s) => onSend(messageScenario(action, s, 1, action === 'lancer' ? 'Relance le film avec ce scénario' : 'Je repars de ce scénario')) : undefined} />
    </section>
  );
}

function Choix<T extends string | number>({ titre, valeur, options, onChange }: {
  titre: string; valeur: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return <fieldset className="mzia-rendu__groupe">
    <legend>{titre}</legend>
    <div>{options.map(([v, libelle]) => <button key={String(v)} type="button" aria-pressed={v === valeur}
      className={v === valeur ? 'is-actif' : ''} onClick={() => onChange(v)}>{libelle}</button>)}</div>
  </fieldset>;
}
