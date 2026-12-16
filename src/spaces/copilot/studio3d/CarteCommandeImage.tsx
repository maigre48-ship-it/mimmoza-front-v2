// src/spaces/copilot/studio3d/CarteCommandeImage.tsx
// =============================================================================
// IMAGES-2 (03/12/2026) — « Commander la version 4K » d'un aperçu d'image terminé (Espace 3D, écran des rendus).
//
//   1. choix  : vues RÉELLEMENT produites par l'aperçu (cochées), ambiance (celle de l'aperçu si elle se commande) ;
//   2. devis  : demandé au serveur (rien n'est réservé), prix en jetons + € HT, solde et solde après réservation,
//               règles de débit (vues livrées seulement), légende des images, expiration ;
//   3. accord : case à cocher explicite + bouton « Confirmer et réserver N jetons » (désactivé sans accord, devis
//               périmé ou solde insuffisant) ;
//   4. suivi  : sondage toutes les 10 s (la commande est retrouvée à la réouverture), annulation en deux temps ;
//   5. fin    : images livrées avec leur légende « Rendu du projet — non contractuel » et la nature de l'image
//               (synthèse / photomontage), jetons débités et rendus ; échec / annulation : remboursement affiché.
//
// Aucun prix n'est calculé ici (devis signé du serveur, catalogue MC-0 module M14). Aucune image n'est montrée
// hors de la livraison du serveur. Le client (transport) et le solde sont INJECTÉS : FilmVisitePanel les lie à
// Supabase (commandeImage.ts, fetchBalance) ; les tests à des faux.
// INTEGRATION-8 : seules les vues et ambiances que l'exécutant ACTIF sait produire sont proposées (capacités données
// par le serveur : action « capacites » à l'ouverture, puis réponse au devis ; aucune : comportement d'avant) ; phrase
// honnête : la 4K est un rendu de commercialisation, son cadrage peut différer de l'aperçu.
// IMAGES-4 : vente FERMÉE (réponse explicite du serveur) → « Bientôt disponible » et sa raison, sans formulaire ni
// bouton de commande ; une commande déjà passée reste suivie. Le serveur refuse de toute façon devis et confirmation.
// Imports relatifs (pas d'alias « @ ») : le composant se rend dans les tests node (react-dom/server).
// =============================================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Loader2, X } from 'lucide-react';
import type { TravailStudio } from '../../../lib/studio/travauxLogique.ts';
import { libelleVue, type VueCatalogue } from '../../../lib/studio/catalogueVues.ts';
import type { Ambiance, CapacitesCommande, ClientCommandeImage, DevisAffiche, EtatCommande, EtatVenteImages } from '../../../lib/studio/commandeImageLogique.ts';
import {
  ambianceDeDepart, ambiancesProposees, bilanCommande, commandeMemorisee, DELAI_SUIVI_MS, devisPerime, LIBELLES_AMBIANCE_COMMANDE,
  libelleVues, memoriserCommande, noteAmbiance, noteCapacites, oublierCommande, phraseAvancement, phraseExpiration, phraseJetons, phraseSolde,
  PHRASE_RENDU_COMMERCIALISATION, vuesProposees, type StockageSimple,
} from '../../../lib/studio/commandeImageParcours.ts';
// MAQUETTE-EXPORT (11/12/2026) — défaut du 10/12 : le suivi lit l'état RÉEL du travail studio_jobs de la commande.
import { phraseSuiviTravail, type EtatTravailLu, type SuivreTravail } from '../../../lib/studio/suiviTravailRendu.ts';
// IMAGES-FILM-1 (12/12/2026) — commande en cours retrouvée sur le compte quand le navigateur n'en a plus la mémoire.
import { NOTE_COMMANDE_RETROUVEE } from '../../../lib/studio/commandeImageReprise.ts';
import { suivreMontage } from '../../visite/gardesExport.ts';

export interface ProprietesCarteCommandeImage {
  /** Aperçu d'image terminé dont la maquette 3D sera reprise. */
  source: TravailStudio;
  client: ClientCommandeImage;
  /** Solde en jetons ; null : inconnu (la confirmation le vérifie de toute façon). */
  lireSolde: () => Promise<number | null>;
  conversationId?: string | null;
  onFermer: () => void;
  /** Mémoire de la commande en cours (localStorage dans le site) ; null : pas de reprise à la réouverture. */
  stockage?: StockageSimple | null;
  delaiSuiviMs?: number;
  /**
   * MAQUETTE-EXPORT — suivi direct du travail studio_jobs de la commande (statut, étape, progression), jusqu'à la fin.
   * Absent : seul le texte du serveur est affiché (comportement d'avant).
   */
  suivreTravail?: SuivreTravail;
  /**
   * IMAGES-FILM-1 — commande EN COURS de cet aperçu retrouvée sur le compte (identifiant, ou null), appelée seulement
   * quand le stockage du navigateur n'en garde aucune. Absent : comportement d'avant (mémoire du navigateur seule).
   */
  retrouverCommande?: (sourceId: string) => Promise<string | null>;
  /** Tests et reprise : état de départ (devis affiché ou commande suivie). */
  initial?: { devis?: DevisAffiche | null; solde?: number | null; etat?: EtatCommande | null; capacites?: CapacitesCommande | null; vente?: EtatVenteImages | null };
}

type Occupation = 'devis' | 'confirmer' | 'annuler' | 'suivre' | null;

export function CarteCommandeImage({ source, client, lireSolde, conversationId, onFermer, stockage = null, delaiSuiviMs = DELAI_SUIVI_MS, initial, suivreTravail, retrouverCommande }: ProprietesCarteCommandeImage) {
  // INTEGRATION-8 : capacités de l'exécutant actif (null : aucune restriction connue, comportement d'avant).
  const [capacites, setCapacites] = useState<CapacitesCommande | null>(initial?.capacites ?? initial?.devis?.capacites ?? null);
  const proposees = vuesProposees(source, capacites);
  const [vues, setVues] = useState<VueCatalogue[]>(() => (initial?.devis?.vues as VueCatalogue[] | undefined) ?? proposees);
  const [ambiance, setAmbiance] = useState<Ambiance>(() => initial?.devis?.ambiance ?? ambianceDeDepart(source, capacites));
  const [devis, setDevis] = useState<DevisAffiche | null>(initial?.devis ?? null);
  const [solde, setSolde] = useState<number | null>(initial?.solde ?? null);
  const [accord, setAccord] = useState(false);
  const [etat, setEtat] = useState<EtatCommande | null>(initial?.etat ?? null);
  // IMAGES-4 : null = inconnu (formulaire d'avant ; le serveur tranche) ; ouverte: false = « Bientôt disponible ».
  const [vente, setVente] = useState<EtatVenteImages | null>(initial?.vente ?? null);
  // Réouverture d'une commande mémorisée : « suivre » dès le premier rendu (au lieu d'un setState dans l'effet).
  // IMAGES-FILM-1 : idem pendant la recherche d'une commande en cours sur le compte (aucun devis proposé entre-temps).
  const [occupe, setOccupe] = useState<Occupation>(() => (!initial?.etat && (commandeMemorisee(stockage, source.id) || retrouverCommande) ? 'suivre' : null));
  const [retrouvee, setRetrouvee] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annulationDemandee, setAnnulationDemandee] = useState(false);
  const monte = useRef(true);
  useEffect(suivreMontage(monte), []);

  // Une commande finie reste mémorisée : à la réouverture, la livraison est relue (liens de téléchargement neufs).
  // « Nouvelle commande » l'oublie.
  const appliquerEtat = useCallback((e: EtatCommande) => {
    if (!monte.current) return;
    setEtat(e);
  }, []);

  // Capacités reçues du serveur : la sélection est ramenée à ce que l'exécutant sait produire (un devis devenu
  // différent de la sélection est alors périmé : « Mettre à jour le devis »).
  const appliquerCapacites = useCallback((c: CapacitesCommande | null) => {
    if (!monte.current) return;
    setCapacites(c);
    if (!c) return;
    setVues((o) => o.filter((v) => c.vues.includes(v)));
    setAmbiance((a) => (c.ambiances.includes(a) ? a : ambianceDeDepart(source, c)));
  }, [source]);

  useEffect(() => {
    if (initial?.etat || initial?.capacites !== undefined || initial?.vente !== undefined) return;
    // IMAGES-4 : même appel (« capacites ») qui dit aussi si la vente est ouverte pour ce compte.
    if (typeof client.vente === 'function') {
      void client.vente().then((v) => {
        if (!monte.current || !v) return;
        setVente(v);
        appliquerCapacites(v.capacites);
      }).catch(() => { /* inconnu : le serveur tranche */ });
      return;
    }
    if (typeof client.capacites !== 'function') return;
    void client.capacites().then(appliquerCapacites).catch(() => { /* rien n'est restreint ; le serveur tranche */ });
  }, [client, initial?.etat, initial?.capacites, initial?.vente, appliquerCapacites]);

  const nouvelleCommande = () => {
    oublierCommande(stockage, source.id);
    setRetrouvee(false);
    setEtat(null); setDevis(null); setAccord(false); setErreur(null); setAnnulationDemandee(false);
  };

  // Réouverture : la commande en cours de cet aperçu est retrouvée et suivie.
  useEffect(() => {
    if (initial?.etat) return;
    const id = commandeMemorisee(stockage, source.id);
    const suivreCommande = (commandeId: string) => client.suivre(commandeId).then((r) => {
      if (!monte.current) return;
      setOccupe(null);
      if (r.ok) appliquerEtat(r.valeur);
      else if (r.code === 'commande_introuvable') oublierCommande(stockage, source.id);
      else setErreur(r.message);
    });
    if (!id) {
      // IMAGES-FILM-1 : pas de mémoire dans ce navigateur → commande en cours cherchée sur le compte (si le site la fournit).
      if (!retrouverCommande) return; // « suivre » : état de départ de `occupe` (même condition)
      void retrouverCommande(source.id).catch(() => null).then((trouvee) => {
        if (!monte.current) return;
        if (!trouvee) { setOccupe(null); return; }
        memoriserCommande(stockage, source.id, trouvee);
        setRetrouvee(true);
        return suivreCommande(trouvee);
      });
      return;
    }
    void suivreCommande(id);
  }, [client, stockage, source.id, initial?.etat, appliquerEtat, retrouverCommande]);

  // Suivi automatique tant que la commande n'est pas finie.
  useEffect(() => {
    if (!etat || etat.final) return;
    const minuterie = setTimeout(() => {
      void client.suivre(etat.commandeId).then((r) => {
        if (!monte.current) return;
        if (r.ok) { setErreur(null); appliquerEtat(r.valeur); }
        else { setErreur(r.message); setEtat({ ...etat }); } // relance du sondage malgré une erreur passagère
      });
    }, delaiSuiviMs);
    return () => clearTimeout(minuterie);
  }, [etat, client, delaiSuiviMs, appliquerEtat]);

  // MAQUETTE-EXPORT : état réel du travail de rendu de la commande (temps réel + sondage), jusqu'à sa fin.
  const [travailLu, setTravailLu] = useState<EtatTravailLu | null>(null);
  const travailId = etat && !etat.final ? etat.travailId ?? null : null;
  useEffect(() => {
    if (!travailId || !suivreTravail) return;
    return suivreTravail(travailId, (t) => { if (monte.current) setTravailLu(t); });
  }, [travailId, suivreTravail]);
  const suiviReel = travailId && travailLu ? phraseSuiviTravail(travailLu) : null;

  const perime = devisPerime(devis, vues, ambiance);
  const ligneSolde = devis ? phraseSolde(solde, devis.jetons) : null;

  const demanderDevis = async () => {
    if (!vues.length) return;
    setOccupe('devis'); setErreur(null); setAccord(false);
    const [r, s] = await Promise.all([
      client.devis({ sourceTravailId: source.id, vues, ambiance, conversationId: conversationId ?? null }),
      lireSolde().catch(() => null),
    ]);
    if (!monte.current) return;
    setOccupe(null);
    setSolde(s);
    if (r.ok) {
      setDevis(r.valeur);
      if (r.valeur.capacites !== undefined) appliquerCapacites(r.valeur.capacites ?? null);
    } else { setDevis(null); setErreur(r.message); }
  };

  const confirmer = async () => {
    if (!devis || perime || !accord) return;
    setOccupe('confirmer'); setErreur(null);
    const r = await client.confirmer(devis.jetonDevis);
    if (!monte.current) return;
    setOccupe(null);
    if (!r.ok) {
      setErreur(r.message);
      // Devis expiré ou falsifié : on en redemande un ; solde insuffisant : le devis reste affiché.
      if (r.code.startsWith('devis_')) { setDevis(null); setAccord(false); }
      return;
    }
    memoriserCommande(stockage, source.id, r.valeur.commandeId);
    if (typeof r.valeur.soldeRestant === 'number') setSolde(r.valeur.soldeRestant);
    appliquerEtat(r.valeur);
  };

  const annuler = async () => {
    if (!etat || etat.final) return;
    if (!annulationDemandee) { setAnnulationDemandee(true); return; }
    setOccupe('annuler'); setErreur(null);
    const r = await client.annuler(etat.commandeId);
    if (!monte.current) return;
    setOccupe(null); setAnnulationDemandee(false);
    if (r.ok) appliquerEtat(r.valeur); else setErreur(r.message);
  };

  const basculerVue = (v: VueCatalogue) => {
    setVues((o) => (o.includes(v) ? o.filter((x) => x !== v) : proposees.filter((x) => x === v || o.includes(x))));
  };

  const bilan = etat ? bilanCommande(etat) : null;

  return <section className="mzia-commande" aria-label="Commander la version 4K de l’image">
    <div className="mzia-commande__entete">
      <strong>Version 4K pour la commercialisation</strong>
      <span>Reprend la maquette 3D de l’aperçu du {new Date(source.cree_le).toLocaleDateString('fr-FR')}.</span>
      <button type="button" className="mzia-commande__fermer" aria-label="Fermer" onClick={onFermer}><X size={14} /></button>
    </div>
    <p className="mzia-commande__note">{PHRASE_RENDU_COMMERCIALISATION}</p>

    {/* ── IMAGES-4 : vente fermée → aucun formulaire, aucun bouton de commande ── */}
    {!etat && vente?.ouverte === false && <div className="mzia-commande__ferme" role="status">
      <p><b>Bientôt disponible</b></p>
      <p>{vente.raison}</p>
    </div>}

    {/* ── 1-3. Choix, devis, confirmation (avant toute commande) ── */}
    {!etat && vente?.ouverte !== false && <>
      <fieldset className="mzia-commande__groupe" disabled={occupe !== null}>
        <legend>Vues (produites par l’aperçu)</legend>
        <div>{proposees.map((v) => <label key={v} className="mzia-commande__case">
          <input type="checkbox" checked={vues.includes(v)} onChange={() => basculerVue(v)} /> {libelleVue(v)}
        </label>)}</div>
        {!proposees.length && <small>Aucune vue de cet aperçu n’est produite en 4K aujourd’hui.</small>}
        {noteCapacites(source, capacites) && <small>{noteCapacites(source, capacites)}</small>}
      </fieldset>
      <fieldset className="mzia-commande__groupe" disabled={occupe !== null}>
        <legend>Ambiance</legend>
        <div>{ambiancesProposees(capacites).map((a) => <button key={a} type="button" aria-pressed={a === ambiance} className={a === ambiance ? 'is-actif' : ''}
          onClick={() => setAmbiance(a)}>{LIBELLES_AMBIANCE_COMMANDE[a]}</button>)}</div>
        {noteAmbiance(source) && <small>{noteAmbiance(source)}</small>}
      </fieldset>

      {(!devis || perime) && <button type="button" className="is-primaire" disabled={!vues.length || occupe !== null} onClick={() => void demanderDevis()}>
        {occupe === 'devis' ? <><Loader2 size={13} className="mzia-rendu__tourne" /> Calcul du devis…</> : devis ? 'Mettre à jour le devis' : 'Voir le devis'}
      </button>}
      {!vues.length && proposees.length > 0 && <small>Cochez au moins une vue.</small>}

      {devis && !perime && <div className="mzia-commande__devis" role="group" aria-label="Devis">
        <p className="mzia-commande__prix"><b>{phraseJetons(devis.jetons)}</b> <span>({String(devis.prixHtEur).replace('.', ',')} € HT)</span></p>
        <p>{devis.vues.length} image{devis.vues.length > 1 ? 's' : ''} 4K — {libelleVues(devis.vues)} — ambiance {LIBELLES_AMBIANCE_COMMANDE[devis.ambiance].toLowerCase()}.</p>
        {ligneSolde && <p className={ligneSolde.suffisant === false ? 'mzia-commande__alerte' : ''}>{ligneSolde.texte}</p>}
        <ul>
          <li>Les jetons sont réservés à la confirmation ; seules les vues livrées sont débitées, le reste vous est rendu.</li>
          <li>Aucune image livrée (échec ou annulation) : tous les jetons vous sont rendus.</li>
          <li>Chaque image est un rendu de la maquette 3D du projet, légendé « Rendu du projet — non contractuel ».</li>
        </ul>
        {devis.note && <p className="mzia-commande__note">{devis.note}</p>}
        <small>{phraseExpiration(devis.expireLe)}</small>
        <label className="mzia-commande__accord">
          <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} disabled={occupe !== null} />
          {' '}J’accepte que {phraseJetons(devis.jetons)} soient réservés pour cette commande.
        </label>
        <button type="button" className="is-primaire" disabled={!accord || occupe !== null || ligneSolde?.suffisant === false} onClick={() => void confirmer()}>
          {occupe === 'confirmer' ? <><Loader2 size={13} className="mzia-rendu__tourne" /> Réservation…</> : <>Confirmer et réserver {phraseJetons(devis.jetons)}</>}
        </button>
      </div>}
    </>}

    {retrouvee && etat && <p className="mzia-commande__note" role="status">{NOTE_COMMANDE_RETROUVEE}</p>}

    {/* ── 4. Suivi ── */}
    {etat && !etat.final && <div className="mzia-commande__suivi" role="status">
      <p><Loader2 size={13} className="mzia-rendu__tourne" /> {suiviReel && !suiviReel.final ? suiviReel.texte : phraseAvancement(etat)}</p>
      {suiviReel && !suiviReel.final
        ? typeof suiviReel.pourcentage === 'number' && <progress max={100} value={suiviReel.pourcentage}>{suiviReel.pourcentage} %</progress>
        : typeof etat.progression === 'number' && <progress max={100} value={etat.progression}>{etat.progression} %</progress>}
      {typeof etat.jetonsReserves === 'number' && <small>{phraseJetons(etat.jetonsReserves)} réservés{typeof etat.soldeRestant === 'number' ? ` · solde restant : ${phraseJetons(etat.soldeRestant)}` : ''}. Seules les vues livrées seront débitées.</small>}
      <small>Vous pouvez fermer cette fenêtre : la commande continue et sera retrouvée ici.</small>
      <button type="button" disabled={occupe !== null} onClick={() => void annuler()}>
        {occupe === 'annuler' ? <><Loader2 size={13} className="mzia-rendu__tourne" /> Annulation…</> : annulationDemandee ? 'Confirmer l’annulation' : 'Annuler la commande'}
      </button>
      {annulationDemandee && occupe === null && <small>Les jetons des vues non livrées vous seront rendus. <button type="button" onClick={() => setAnnulationDemandee(false)}>Continuer le rendu</button></small>}
    </div>}

    {/* ── 5. Livraison / remboursement ── */}
    {etat && bilan && <div className={`mzia-commande__bilan is-${bilan.ton}`} role="status">
      <p><b>{bilan.ton === 'succes' && <Check size={13} />} {bilan.titre}</b></p>
      {bilan.lignes.map((l) => <p key={l}>{l}</p>)}
      {etat.statut === 'livree' && etat.images.length > 0 && <>
        <div className="mzia-commande__images">{etat.images.map((i) => <figure key={i.vue}>
          <img src={i.url} alt={`${i.libelle} — ${i.legende}`} loading="lazy" />
          <figcaption>{i.libelle} — {i.legende}</figcaption>
          <a href={i.url} target="_blank" rel="noreferrer" download><Download size={12} /> Télécharger</a>
        </figure>)}</div>
        {etat.nature && <p className="mzia-commande__nature">{etat.nature}</p>}
        <small>Liens de téléchargement valables 7 jours ; rouvrez cette fenêtre pour en obtenir de nouveaux.</small>
      </>}
      <button type="button" onClick={nouvelleCommande}>Nouvelle commande</button>
    </div>}

    {erreur && <p className="mzia-commande__erreur" role="alert">{erreur}</p>}
  </section>;
}
