// src/spaces/copilot/components/CopilotInput.tsx
// V1.8 — Pièces jointes + dictée ajoutées au composeur.
//   Les deux fonctions existaient déjà mais uniquement dans l'écran d'ACCUEIL
//   de MimmozIA : dès qu'une conversation était ouverte, ce composeur prenait
//   le relais et le trombone comme le micro disparaissaient. La logique est
//   désormais partagée via useComposerTools (voir le hook pour le détail).
// UI-1 (01/12/2026) — barre de saisie « à la ChatGPT » (cahier § 15) :
//   · zone extensible, pièces jointes en petites cartes lisibles (type, nom, poids ou détail, retrait) ;
//   · glisser-déposer de fichiers sur toute la barre (images, PDF, plans DXF) ;
//   · micro (seulement si le navigateur sait dicter), envoi, et bouton d'arrêt pendant une génération ;
//   · styles par classes et jetons `--mpp-*` (plus de couleurs codées en dur).
import { ArrowUp, FileText, Image as IconeImage, Mic, Paperclip, PenTool, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { CopilotMode } from '../types/copilot.types';
import { CopilotModeSelector } from './CopilotModeSelector';
import { useComposerTools, ACCEPT_FILES, type CopilotAttachment } from '../hooks/useComposerTools';
import { AVERTISSEMENT_TAILLE, estPlanCao, estPlanDwg, estPlanDxf } from '../pieces-jointes/piecesJointesLogique';
import { useCopilotStore } from '../store/copilotStore';
// MISSION-CHAT-1 : brouillon conservé par conversation (VITE_CHAT_REPRISE_SESSION, éteint par défaut).
import { useBrouillonConserve } from '../hooks/useRepriseSession';
import { CLE_NOUVELLE } from '../store/repriseSession';
import '../theme/mpp-tokens.css';
import './CopilotInput.css';

/**
 * LOT CHOIX-CLIQUABLES — demande d'écriture dans le champ, venue de l'écran hôte (puces de réponse).
 * `jeton` change à chaque demande ; `transformer` reçoit le texte actuel et rend le nouveau. Rien n'est envoyé.
 */
export interface RemplissageSaisie { jeton: number; transformer: (actuel: string) => string }

/** Poids lisible d'une pièce jointe (« 840 Ko », « 2,4 Mo »). */
function poids(octets: number): string {
  if (!Number.isFinite(octets) || octets <= 0) return '';
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024))} Ko`;
  return `${(octets / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

function IconePiece({ nom, type }: { nom: string; type: string }) {
  if (estPlanCao({ name: nom, type })) return <PenTool size={16} aria-hidden="true" />;
  if (type.startsWith('image/')) return <IconeImage size={16} aria-hidden="true" />;
  return <FileText size={16} aria-hidden="true" />;
}

const libelleType = (nom: string, type: string): string =>
  estPlanDxf({ name: nom, type }) ? 'Plan DXF' : estPlanDwg({ name: nom, type }) ? 'Plan DWG' : type === 'application/pdf' ? 'PDF' : type.startsWith('image/') ? 'Image' : 'Fichier';

export function CopilotInput({
  mode, onChangeMode, onSend, onCancel, isStreaming, hideModeSelector, toolbar, remplissage,
}: {
  mode: CopilotMode;
  onChangeMode: (m: CopilotMode) => void;
  /**
   * `options.attachments` est optionnel : les appelants qui ne le transmettent
   * pas continuent de fonctionner, le message part simplement sans pièce jointe.
   */
  onSend: (text: string, options?: { attachments?: CopilotAttachment[] }) => void;
  onCancel: () => void;
  isStreaming: boolean;
  hideModeSelector?: boolean;
  /**
   * Contrôles propres à l'écran hôte, rendus au-dessus du champ de saisie.
   *
   * Sert au sélecteur de niveau d'analyse (MimmozIAModelPicker) : il ne vivait
   * que dans l'écran d'accueil de MimmozIA, et disparaissait dès le premier
   * message — le seul moyen de changer de niveau était d'ouvrir une nouvelle
   * conversation, alors que le `tier` est relu du store à CHAQUE envoi et
   * qu'aucun verrou ne l'interdisait en cours d'échange.
   *
   * Le composeur ne connaît pas ce qu'il affiche : l'écran hôte fournit le
   * nœud, ce qui évite d'importer ici la notion de plan ou de tier.
   */
  toolbar?: ReactNode;
  /** LOT CHOIX-CLIQUABLES : texte écrit dans le champ par l'écran hôte (sans envoi, sans voler le focus). */
  remplissage?: RemplissageSaisie | null;
}) {
  const [value, setValue] = useState('');
  useBrouillonConserve(useCopilotStore((s) => s.currentConversationId) ?? CLE_NOUVELLE, value, setValue);
  const ref = useRef<HTMLTextAreaElement>(null);
  // UI-1 : survol d'un glisser-déposer (compteur : dragenter/dragleave se déclenchent sur chaque enfant).
  const [depot, setDepot] = useState(false);
  const profondeurDepot = useRef(0);

  // Déstructuré : l'objet du hook porte une ref (fileInputRef) ; lire ses champs au rendu la ferait lire aussi.
  const {
    attachments, error, preparation, fileInputRef, handleFiles, removeAttachment, clearAttachments, openFilePicker,
    toPayload, recording, dictationSupported, toggleDictation,
  } = useComposerTools({
    getValue: () => value,
    setValue,
  });
  // V1.8 : ce que le serveur a lu des documents au dernier envoi, et son surcoût.
  const avisDocuments = useCopilotStore((s) => s.avisDocuments);

  // LOT CHOIX-CLIQUABLES : chaque nouveau jeton est appliqué une fois (pas au montage : un composeur
  // remonté ne rejoue pas un ancien clic). Le focus reste sur la puce (clavier, et pas de clavier
  // virtuel qui masquerait les puces sur mobile).
  const jetonApplique = useRef(remplissage?.jeton ?? 0);
  useEffect(() => {
    if (!remplissage || remplissage.jeton === jetonApplique.current) return;
    jetonApplique.current = remplissage.jeton;
    setValue((actuel) => remplissage.transformer(actuel));
  }, [remplissage]);

  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = Math.min(ref.current.scrollHeight, 220) + 'px';
    }
  }, [value]);

  const submit = () => {
    const t = value.trim();
    // V1.8 : on n'envoie pas tant qu'une pièce est en cours de téléversement.
    if (!t || isStreaming || preparation) return;
    const files = toPayload();
    onSend(t, files.length ? { attachments: files } : undefined);
    setValue('');
    clearAttachments();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };

  const porteFichiers = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const surEntree = (e: DragEvent<HTMLDivElement>) => {
    if (!porteFichiers(e) || isStreaming) return;
    e.preventDefault();
    profondeurDepot.current += 1;
    setDepot(true);
  };
  const surSortie = (e: DragEvent<HTMLDivElement>) => {
    if (!porteFichiers(e)) return;
    profondeurDepot.current = Math.max(0, profondeurDepot.current - 1);
    if (profondeurDepot.current === 0) setDepot(false);
  };
  const surDessus = (e: DragEvent<HTMLDivElement>) => {
    if (!porteFichiers(e) || isStreaming) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const surDepot = (e: DragEvent<HTMLDivElement>) => {
    if (!porteFichiers(e)) return;
    e.preventDefault();
    profondeurDepot.current = 0;
    setDepot(false);
    if (isStreaming) return;
    void handleFiles(e.dataTransfer.files);
    ref.current?.focus();
  };

  const peutEnvoyer = Boolean(value.trim()) && !preparation;

  return (
    <div
      className={`copilot-composer${depot ? ' is-depot' : ''}`}
      onDragEnter={surEntree}
      onDragLeave={surSortie}
      onDragOver={surDessus}
      onDrop={surDepot}
    >
      {(!hideModeSelector || toolbar) && (
        <div className="copilot-composer__barre">
          {!hideModeSelector && (
            <CopilotModeSelector mode={mode} onChange={onChangeMode} disabled={isStreaming} />
          )}
          {/* Un toolbar seul (cas de MimmozIA, où le sélecteur de mode est masqué) reste aligné à droite,
              comme sur l'écran d'accueil (sinon le contrôle sautait d'un bord à l'autre au premier message). */}
          {toolbar && <div className="copilot-composer__hote">{toolbar}</div>}
        </div>
      )}

      {/* V1.8 : téléversement en cours / documents lus au dernier envoi */}
      {(preparation || avisDocuments) && (
        <div role="status" className="copilot-composer__avis">
          {preparation ?? avisDocuments}
        </div>
      )}

      {/* Sélecteur de fichiers caché, déclenché par le trombone. On remet
          value='' après coup pour pouvoir rechoisir le même fichier. */}
      <input
        ref={fileInputRef}
        type="file"
        hidden
        multiple
        accept={ACCEPT_FILES}
        onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }}
      />

      <div className="copilot-composer__field">
        {/* Pièces jointes : petites cartes lisibles + message d'erreur (taille, micro refusé…) */}
        {(attachments.length > 0 || error) && (
          <div className="copilot-composer__pieces">
            {attachments.length > 0 && (
              <ul className="copilot-piece-liste" aria-label="Pièces jointes">
                {attachments.map((a) => (
                  <li key={a.id} className="copilot-piece" title={a.detail ? `${a.name} — ${a.detail}` : a.name}>
                    <span className="copilot-piece__icone"><IconePiece nom={a.name} type={a.mediaType} /></span>
                    <span className="copilot-piece__texte">
                      <span className="copilot-piece__nom">{a.name}</span>
                      <span className="copilot-piece__info">{a.detail ?? [libelleType(a.name, a.mediaType), poids(a.size)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <button
                      type="button"
                      className="copilot-piece__retirer"
                      onClick={() => removeAttachment(a.id)}
                      aria-label={`Retirer ${a.name}`}
                      title="Retirer"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && <p role="alert" className="copilot-composer__erreur">{error}</p>}
            {/* V1.8 : le coût suit le poids du document (décision d'Albé). Un plan DXF n'est jamais lu par le modèle. */}
            {attachments.some((a) => !estPlanCao({ name: a.name, type: a.mediaType })) && (
              <p className="copilot-composer__note">{AVERTISSEMENT_TAILLE}</p>
            )}
          </div>
        )}

        <label className="copilot-sr-only" htmlFor="copilot-saisie">Votre message à Mimmo</label>
        <textarea
          id="copilot-saisie"
          ref={ref}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKey}
          placeholder="Écrivez ou dictez votre message…"
          rows={1}
          className="copilot-composer__saisie"
        />

        <div className="copilot-composer__outils">
          <button
            type="button"
            className="copilot-composer__tool"
            onClick={openFilePicker}
            disabled={isStreaming}
            title="Joindre un fichier (image, PDF, plan DXF) — ou glissez-le ici"
            aria-label="Joindre un fichier"
          >
            <Paperclip size={18} aria-hidden="true" />
          </button>

          {dictationSupported && (
            <button
              type="button"
              className={`copilot-composer__tool${recording ? ' is-enregistrement' : ''}`}
              onClick={toggleDictation}
              disabled={isStreaming}
              aria-pressed={recording}
              title={recording ? 'Arrêter la dictée' : 'Dicter'}
              aria-label={recording ? 'Arrêter la dictée' : 'Dicter votre message'}
            >
              <Mic size={18} aria-hidden="true" />
            </button>
          )}

          <span className="copilot-composer__espace" />

          {isStreaming ? (
            // Clés distinctes : sans elles, React réutilise le bouton « Envoyer » qui a
            // le focus, et un Espace/Entrée après l'envoi déclenchait « Arrêter ».
            <button key="arreter" type="button" className="copilot-composer__tool copilot-composer__arret" onClick={onCancel} title="Arrêter la réponse" aria-label="Arrêter la réponse">
              <Square size={14} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button key="envoyer" type="button" className="copilot-composer__tool copilot-composer__envoi" onClick={submit} disabled={!peutEnvoyer}
              title={preparation ? 'Pièce jointe en préparation…' : 'Envoyer (Entrée)'} aria-label="Envoyer le message">
              <ArrowUp size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {depot && <div className="copilot-composer__depot" aria-hidden="true">Déposez vos fichiers : images, PDF ou plans DXF</div>}
    </div>
  );
}
