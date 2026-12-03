// src/spaces/copilot/components/DocumentsProjet.tsx
// DOSSIER-BANQUE-1 — Boutons « Dossier banque (PDF / Word) » et « Brochure (PDF / Word) » sous la DERNIÈRE réponse du
// chat. Les documents sont assemblés dans le navigateur depuis les données déjà produites dans la conversation
// (synthèse d'urbanisme, étude de marché, bilan promoteur, visuels) ; rien n'est recalculé ni envoyé à un serveur.
// Rien n'est affiché tant que la conversation ne porte aucune de ces données.
import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { donneesProjetDepuisConversation, projetExploitable, type MessageProjet } from '../rendu/export/donneesProjet';
import type { NatureDocumentProjet } from '../rendu/export/exporterDossierProjet';

const LIBELLES: Readonly<Record<NatureDocumentProjet, string>> = { dossier_banque: 'Dossier banque', brochure: 'Brochure' };

export function DocumentsProjet({ messages }: { readonly messages: readonly MessageProjet[] }) {
  const exploitable = useMemo(() => projetExploitable(donneesProjetDepuisConversation(messages)), [messages]);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  if (!exploitable) return null;
  const exporter = async (nature: NatureDocumentProjet, format: 'pdf' | 'docx') => {
    if (enCours) return;
    setEnCours(`${nature}:${format}`); setInfo(null);
    try {
      const { exporterDossierProjet } = await import('../rendu/export/exporterDossierProjet');
      const d = await exporterDossierProjet(nature, format, messages);
      if (d.manques.length) setInfo(`${LIBELLES[nature]} : ${d.manques.length} donnée(s) non renseignée(s), listées dans le document.`);
    } catch {
      setInfo('Le document n’a pas pu être préparé. Réessayez dans quelques instants.');
    } finally { setEnCours(null); }
  };
  return (
    <div className="copilot-message-actions" aria-busy={enCours !== null} aria-label="Documents du projet">
      {(['dossier_banque', 'brochure'] as const).map((nature) => (
        <span key={nature} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'inherit', fontSize: 'inherit' }}>
          <span className="copilot-message-export-label">{LIBELLES[nature]}</span>
          {([{ format: 'pdf', label: 'PDF' }, { format: 'docx', label: 'Word' }] as const).map(({ format, label }) => (
            <button key={format} type="button" onClick={() => void exporter(nature, format)} disabled={enCours !== null}
              aria-label={`Télécharger ${nature === 'dossier_banque' ? 'le dossier banque' : 'la brochure'} en ${label}`}
              title={`${nature === 'dossier_banque' ? 'Dossier de financement pour la banque' : 'Brochure commerciale'} (${label}), établi depuis les données du projet`}>
              <Download size={14} aria-hidden="true" /> {enCours === `${nature}:${format}` ? 'Préparation…' : label}
            </button>
          ))}
        </span>
      ))}
      {info && <span role="status">{info}</span>}
    </div>
  );
}
