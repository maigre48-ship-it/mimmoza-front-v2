// src/spaces/copilot/components/DocumentsProjet.tsx
// DOSSIER-BANQUE-1 — Boutons « Dossier banque (PDF / Word) » et « Brochure (PDF / Word) » sous la DERNIÈRE réponse du
// chat. Les documents sont assemblés dans le navigateur depuis les données déjà produites dans la conversation
// (synthèse d'urbanisme, étude de marché, bilan promoteur, visuels) ; rien n'est recalculé ni envoyé à un serveur.
// Rien n'est affiché tant que la conversation ne porte aucune de ces données.
// BROCHURE-2 — la brochure est une brochure de promoteur (version publique : rubriques vides masquées). Le
// RÉCAPITULATIF de ce qui manque est affiché ICI (jamais dans le document) ; « Compléter la brochure » permet de saisir
// les informations commerciales que Mimmoza ne produit pas (nom, adresse, quartier, livraison, typologies et prix,
// prestations, contact). Ces saisies restent dans le navigateur (stockage local), par conversation.
// INTEGRATION-11 — à côté du bouton « Dossier banque », une petite liste pour CHANGER l'illustration de couverture :
// « Automatique (selon le programme) » par défaut + les six illustrations ; sans effet quand le projet a un vrai visuel
// (dit à l'écran). Choix gardé dans le navigateur, par conversation.
// BANQUE-PIECES-1 — « Compléter le dossier banque » ouvre le formulaire des pièces que Mimmoza ne produit pas
// (PiecesBanque.tsx), avec l'état de complétude ; pièces gardées dans le navigateur, par conversation, et relues par
// l'export du dossier. Aucune pièce n'est obligatoire.
// BANQUE-TABLEUR-1 — « Bilan et trésorerie (Excel) » à côté de « Dossier banque PDF · Word » : classeur pour la banque
// (bilan, trésorerie mensuelle, trimestres, hypothèses), généré dans le navigateur ; exceljs chargé au clic.
// BANQUE-INTEGRATION-3 — le formulaire des pièces reçoit le programme (pré-remplissage de la grille de prix, BANQUE-LOTS-1) ;
// les pièces jointes (PiecesJointesBanque.tsx, BANQUE-PJ-1, bouton « Dossier complet (.zip) ») s'ouvrent dessous.
import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EVENEMENT_DOCUMENTS_PROJET, type DemandeDocumentsProjet } from '../studio3d/missionLivree';
import { donneesProjetDepuisConversation, projetExploitable, type MessageProjet } from '../rendu/export/donneesProjet';
import { modeleBrochure, recapitulatifBrochure, typologiesDepuisTexte, type ComplementsBrochure } from '../rendu/export/brochure';
import type { NatureDocumentProjet } from '../rendu/export/exporterDossierProjet';
import {
  CHOIX_AUTOMATIQUE, illustrationDuChoix, lireChoixIllustration, NOTE_SANS_ILLUSTRATION, noteIllustrationCouverture, OPTIONS_ILLUSTRATION_COUVERTURE,
  visuelDuProjet, type ChoixIllustrationCouverture,
} from '../rendu/export/couverture';
import { clePiecesConversation, completude, complementsAvecContactDeclare, ecrirePiecesStockees, lirePiecesStockees, type PiecesDeclarees } from '../rendu/export/piecesDeclarees';
import { PiecesBanque } from './PiecesBanque';
import { PiecesJointesBanque } from './PiecesJointesBanque';
import { ECHEC_DOSSIER_COMPLET, LIBELLE_DOSSIER_COMPLET, texteDossierComplet, TITRE_DOSSIER_COMPLET } from './PiecesJointesBanque';
// BANQUE-ESPACE-1 : passerelle vers l'espace Banque, rendue seulement si VITE_ESPACE_BANQUE=actif.
import { ESPACE_BANQUE_ACTIF } from '../../banque/interrupteurs';
import { OuvrirDansEspaceBanque } from '../../banque/OuvrirDansEspaceBanque';

const LIBELLES: Readonly<Record<NatureDocumentProjet, string>> = { dossier_banque: 'Dossier banque', brochure: 'Brochure' };

/** Saisie brute du formulaire (textes libres), convertie en ComplementsBrochure sans rien déduire. */
interface SaisieBrochure {
  nomProgramme: string; adresse: string; quartier: string; livraison: string; typologies: string; prestations: string;
  contactNom: string; contactTelephone: string; contactEmail: string; contactSite: string;
}
const SAISIE_VIDE: SaisieBrochure = { nomProgramme: '', adresse: '', quartier: '', livraison: '', typologies: '', prestations: '', contactNom: '', contactTelephone: '', contactEmail: '', contactSite: '' };
const CHAMPS: readonly { cle: keyof SaisieBrochure; libelle: string; aide?: string; multiligne?: boolean }[] = [
  { cle: 'nomProgramme', libelle: 'Nom du programme' },
  { cle: 'adresse', libelle: 'Adresse du programme' },
  { cle: 'quartier', libelle: 'Quartier (description factuelle)', multiligne: true },
  { cle: 'livraison', libelle: 'Livraison prévisionnelle', aide: 'ex. 4e trimestre 2028' },
  { cle: 'typologies', libelle: 'Typologies et prix (une ligne par typologie)', aide: 'ex. T2 : 6 logements, 42 à 46 m², à partir de 189 000 €', multiligne: true },
  { cle: 'prestations', libelle: 'Prestations (une par ligne)', multiligne: true },
  { cle: 'contactNom', libelle: 'Commercialisateur (nom)' },
  { cle: 'contactTelephone', libelle: 'Téléphone' },
  { cle: 'contactEmail', libelle: 'E-mail' },
  { cle: 'contactSite', libelle: 'Site internet' },
];
const complementsDepuisSaisie = (s: SaisieBrochure): ComplementsBrochure => ({
  nomProgramme: s.nomProgramme, adresse: s.adresse, quartier: s.quartier, livraison: s.livraison,
  typologies: typologiesDepuisTexte(s.typologies), prestations: s.prestations.split(/\r?\n/),
  contact: { nom: s.contactNom, telephone: s.contactTelephone, email: s.contactEmail, site: s.contactSite },
});
const cleStockage = (messages: readonly MessageProjet[]) => `mimmoza.brochure.complements.v1:${messages.find((m) => m.id)?.id ?? 'conversation'}`;
function lireSaisie(cle: string): SaisieBrochure {
  try { const v = window.localStorage.getItem(cle); return v ? { ...SAISIE_VIDE, ...(JSON.parse(v) as Partial<SaisieBrochure>) } : SAISIE_VIDE; } catch { return SAISIE_VIDE; }
}
const cleIllustration = (messages: readonly MessageProjet[]) => `mimmoza.couverture.illustration.v1:${messages.find((m) => m.id)?.id ?? 'conversation'}`;
const stockageNavigateur = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
function lireIllustration(cle: string): ChoixIllustrationCouverture {
  try { return lireChoixIllustration(window.localStorage.getItem(cle)); } catch { return lireChoixIllustration(null); }
}

/** INTEGRATION-11 : liste « Illustration de couverture » du dossier banque, avec la phrase qui dit son effet réel. */
export function ChoixIllustrationDossier({ valeur, note, onChange, disabled = false }: {
  readonly valeur: ChoixIllustrationCouverture; readonly note: string; readonly onChange: (v: ChoixIllustrationCouverture) => void; readonly disabled?: boolean;
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'inherit', fontSize: 'inherit' }}>
      <select value={valeur} disabled={disabled} aria-label="Illustration de couverture du dossier banque" title={note}
        onChange={(e) => onChange(lireChoixIllustration(e.target.value))}>
        {OPTIONS_ILLUSTRATION_COUVERTURE.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
      </select>
      <span className="copilot-message-export-label" role="note">{note}</span>
    </span>
  );
}

export function DocumentsProjet({ messages }: { readonly messages: readonly MessageProjet[] }) {
  const donnees = useMemo(() => donneesProjetDepuisConversation(messages), [messages]);
  const exploitable = projetExploitable(donnees);
  const cle = useMemo(() => cleStockage(messages), [messages]);
  // ESLINT : l'état garde la clé lue ; quand la conversation change, le stockage est relu pendant le rendu (pas d'effet).
  const [saisieLue, setSaisieLue] = useState<{ readonly cle: string; readonly valeur: SaisieBrochure }>(() => ({ cle, valeur: lireSaisie(cle) }));
  if (saisieLue.cle !== cle) setSaisieLue({ cle, valeur: lireSaisie(cle) });
  const saisie = saisieLue.valeur;
  const setSaisie = (valeur: SaisieBrochure) => setSaisieLue({ cle, valeur });
  const complements = useMemo(() => complementsDepuisSaisie(saisie), [saisie]);
  // BANQUE-PIECES-1 : pièces du dossier banque de cette conversation ; le récapitulatif de la brochure tient compte du
  // contact déclaré, seule pièce que la brochure peut reprendre (comme à l'export).
  const clePieces = useMemo(() => clePiecesConversation(messages), [messages]);
  const [piecesLues, setPiecesLues] = useState<{ readonly cle: string; readonly valeur: PiecesDeclarees }>(() => ({ cle: clePieces, valeur: lirePiecesStockees(stockageNavigateur(), clePieces) }));
  if (piecesLues.cle !== clePieces) setPiecesLues({ cle: clePieces, valeur: lirePiecesStockees(stockageNavigateur(), clePieces) });
  const pieces = piecesLues.valeur;
  const setPieces = (valeur: PiecesDeclarees) => setPiecesLues({ cle: clePieces, valeur });
  const [formulairePieces, setFormulairePieces] = useState(false);
  const etatPieces = useMemo(() => completude(pieces), [pieces]);
  const recap = useMemo(() => recapitulatifBrochure(modeleBrochure(donnees, new Date().toISOString().slice(0, 10), complementsAvecContactDeclare(complements, pieces))), [donnees, complements, pieces]);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [formulaire, setFormulaire] = useState(false);
  const racineRef = useRef<HTMLDivElement | null>(null);
  const cleIllu = useMemo(() => cleIllustration(messages), [messages]);
  const [illustrationLue, setIllustrationLue] = useState<{ readonly cle: string; readonly valeur: ChoixIllustrationCouverture }>(() => ({ cle: cleIllu, valeur: lireIllustration(cleIllu) }));
  if (illustrationLue.cle !== cleIllu) setIllustrationLue({ cle: cleIllu, valeur: lireIllustration(cleIllu) });
  const illustration = illustrationLue.valeur;
  const setIllustration = (valeur: ChoixIllustrationCouverture) => setIllustrationLue({ cle: cleIllu, valeur });
  // BANQUE-RACCORD-1 : sans visuel réel et sans illustration choisie, le dossier banque n'a pas d'illustration (l'écran le dit).
  const noteIllustration = useMemo(() => (illustration === CHOIX_AUTOMATIQUE && !visuelDuProjet(donnees.visuels)
    ? NOTE_SANS_ILLUSTRATION : noteIllustrationCouverture(donnees, illustration)), [donnees, illustration]);
  // MISSION-PARCOURS-1 : défini avant le retour anticipé pour servir aussi au bloc « Et maintenant ? » (même geste).
  const exporter = async (nature: NatureDocumentProjet, format: 'pdf' | 'docx') => {
    if (enCours) return;
    setEnCours(`${nature}:${format}`); setInfo(null);
    try {
      const { exporterDossierProjet } = await import('../rendu/export/exporterDossierProjet');
      const d = await exporterDossierProjet(nature, format, messages, complements, { illustration: illustrationDuChoix(illustration) });
      if (nature === 'brochure') setInfo(recap);
      else if (d.manques.length) setInfo(`${LIBELLES[nature]} : ${d.manques.length} donnée(s) non renseignée(s), listées dans le document.`);
    } catch {
      setInfo('Le document n’a pas pu être préparé. Réessayez dans quelques instants.');
    } finally { setEnCours(null); }
  };
  // MISSION-PARCOURS-1 : « Télécharger le dossier banque » / « Compléter la brochure » du bloc « Et maintenant ? » de la
  // réponse de mission → MÊMES gestes que les boutons ci-dessous (export PDF du dossier, formulaire de la brochure).
  useEffect(() => {
    const surDemande = (e: Event) => {
      const d = (e as CustomEvent<DemandeDocumentsProjet>).detail;
      if (!d || d.prise || !exploitable) return;
      d.prise = true;
      if (d.action === 'dossier-banque') void exporter('dossier_banque', 'pdf');
      else setFormulaire(true);
      try { racineRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); } catch { /* défilement facultatif */ }
    };
    window.addEventListener(EVENEMENT_DOCUMENTS_PROJET, surDemande);
    return () => window.removeEventListener(EVENEMENT_DOCUMENTS_PROJET, surDemande);
  });
  if (!exploitable) return null;
  const modifierPieces = (p: PiecesDeclarees) => {
    setPieces(p);
    ecrirePiecesStockees(stockageNavigateur(), clePieces, p); // stockage indisponible : pièces gardées pour la session seulement
  };
  const choisirIllustrationDossier = (v: ChoixIllustrationCouverture) => {
    setIllustration(v);
    try { window.localStorage.setItem(cleIllu, v); } catch { /* stockage indisponible : choix gardé pour la session */ }
  };
  const modifier = (k: keyof SaisieBrochure, v: string) => {
    const s = { ...saisie, [k]: v };
    setSaisie(s);
    try { window.localStorage.setItem(cle, JSON.stringify(s)); } catch { /* stockage indisponible : saisie gardée pour la session */ }
  };
  const exporterTableur = async () => {
    if (enCours) return;
    setEnCours('dossier_banque:xlsx'); setInfo(null);
    try {
      const { exporterBilanTresorerie } = await import('../rendu/export/exporterBilanTresorerie');
      const r = await exporterBilanTresorerie(messages);
      if (r.tresorerieIndisponible) setInfo(`Bilan et trésorerie (Excel) : trésorerie mensuelle non renseignée (${r.tresorerieIndisponible}).`);
    } catch {
      setInfo('Le classeur n’a pas pu être préparé. Réessayez dans quelques instants.');
    } finally { setEnCours(null); }
  };
  // BANQUE-DECISIONS-1 : « Dossier complet (.zip) » dès que le dossier banque peut être produit (même condition que les
  // boutons PDF / Word), sans ouvrir le formulaire ; pièces jointes lues dans le stockage du navigateur (IndexedDB).
  // Formulaire ouvert : le bouton du panneau des pièces jointes prend le relais (un seul bouton à l'écran).
  const exporterArchive = async () => {
    if (enCours) return;
    setEnCours('dossier_banque:zip'); setInfo(null);
    try {
      const [{ exporterDossierComplet }, { stockagePiecesJointesNavigateur }] = await Promise.all([
        import('../rendu/export/exporterDossierProjet'), import('../rendu/export/piecesJointesIndexedDb')]);
      const acces = await stockagePiecesJointesNavigateur();
      setInfo(texteDossierComplet(await exporterDossierComplet(messages, complements, { illustration: illustrationDuChoix(illustration) }, acces.stockage)));
    } catch {
      setInfo(ECHEC_DOSSIER_COMPLET);
    } finally { setEnCours(null); }
  };
  return (
    <div ref={racineRef} className="copilot-message-actions" aria-busy={enCours !== null} aria-label="Documents du projet" style={{ flexWrap: 'wrap' }}>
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
          {nature === 'dossier_banque' && (
            <button type="button" onClick={() => void exporterTableur()} disabled={enCours !== null}
              aria-label="Télécharger le bilan et la trésorerie du dossier banque en Excel"
              title="Bilan détaillé, trésorerie mensuelle et trimestrielle, hypothèses (Excel), établi depuis les données du projet">
              <Download size={14} aria-hidden="true" /> {enCours === 'dossier_banque:xlsx' ? 'Préparation…' : 'Bilan et trésorerie (Excel)'}
            </button>
          )}
          {nature === 'dossier_banque' && !formulairePieces && (
            <button type="button" onClick={() => void exporterArchive()} disabled={enCours !== null}
              aria-label="Télécharger le dossier banque complet (.zip)" title={TITRE_DOSSIER_COMPLET}>
              <Download size={14} aria-hidden="true" /> {enCours === 'dossier_banque:zip' ? 'Préparation…' : LIBELLE_DOSSIER_COMPLET}
            </button>
          )}
          {nature === 'dossier_banque' && <ChoixIllustrationDossier valeur={illustration} note={noteIllustration} onChange={choisirIllustrationDossier} disabled={enCours !== null} />}
        </span>
      ))}
      <button type="button" onClick={() => setFormulairePieces((v) => !v)} aria-expanded={formulairePieces}
        title={`Pièces du dossier banque déclarées : ${etatPieces.texte}`}>Compléter le dossier banque ({etatPieces.renseignees}/{etatPieces.total})</button>
      <button type="button" onClick={() => setFormulaire((v) => !v)} aria-expanded={formulaire}>Compléter la brochure</button>
      {ESPACE_BANQUE_ACTIF && <OuvrirDansEspaceBanque donnees={donnees} cleProjet={messages.find((m) => m.id)?.id ?? 'conversation'} />}
      {info && <span role="status" style={{ flexBasis: '100%' }}>{info}</span>}
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} programme={donnees.bilan?.programme ?? donnees.programme ?? null} chiffresEntreeBilan={donnees.bilan?.chiffresEntree ?? null} />}
      {formulairePieces && <PiecesJointesBanque key={`pj:${clePieces}`} messages={messages} complements={complements} optionsExport={{ illustration: illustrationDuChoix(illustration) }} />}
      {formulaire && (
        <form onSubmit={(e) => e.preventDefault()} aria-label="Compléter la brochure" style={{ flexBasis: '100%', display: 'grid', gap: 8, marginTop: 6, padding: 12, border: '1px solid #e8ebf1', borderRadius: 10, background: '#f7f6fc' }}>
          <p style={{ margin: 0, color: '#5b5f78' }}>
            {recap ?? 'Toutes les rubriques de la brochure sont renseignées.'} Ces informations restent dans votre navigateur ; elles ne sont publiées dans la brochure que telles que vous les écrivez.
          </p>
          {CHAMPS.map((c) => (
            <label key={c.cle} style={{ display: 'grid', gap: 2 }}>
              <span style={{ fontWeight: 600, color: '#0f172a' }}>{c.libelle}</span>
              {c.multiligne
                ? <textarea rows={3} value={saisie[c.cle]} placeholder={c.aide} onChange={(e) => modifier(c.cle, e.target.value)} />
                : <input type="text" value={saisie[c.cle]} placeholder={c.aide} onChange={(e) => modifier(c.cle, e.target.value)} />}
            </label>
          ))}
        </form>
      )}
    </div>
  );
}
