// src/spaces/copilot/studio3d/CarteSuiviRendu.tsx
// =============================================================================
// LOT E1-suivi — Carte « Rendu en cours » dans le fil du chat.
//
// Affichée sous la réponse de Mimmo qui a lancé (ou vérifié) un rendu Studio :
// elle suit le travail `studio_jobs` sous l'identité de l'utilisateur (RLS,
// temps réel + sondage toutes les 12 s via suivreTravail ; arrêt automatique à
// la fin) et, dès que le rendu est terminé, affiche directement les images, le
// film ou le lien de la visite 360° — sans que l'utilisateur ait à demander.
// Toute la logique (états, phrases, fichiers du résultat) est dans
// suiviRenduChat.ts ; les URL signées (1 h) viennent de travaux.ts, comme dans
// le Dossier 3D. Aucune clé de service côté front.
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { Clapperboard, ExternalLink, Image as IconeImage, Loader2, Orbit } from 'lucide-react';
import { lienVisite, lireCauseEchec, phrasesVuesNonProduites, suivreTravail, urlSigneeRendu, type ResultatFilm, type ResultatImage, type TravailStudio } from '@/lib/studio/travaux';
// FILM-L5-1 — raccord FILM-WORKER-4K-1 : lien « Télécharger en 4K » signé au clic (interrupteur du site, éteint).
import { film4kSiteActif, filmDeclinaisonsSiteActif, libelleLien4k, libelleLienDeclinaison } from '@/lib/studio/filmSite';
import { useOuvrir4k } from '../agent/film/useOuvrir4k';
// VIS-57 — vraie barre de progression (étape, %, temps restant estimé).
import { BarreProgressionRendu } from './BarreProgressionRendu';
import { fichiersResultat, SONDAGE_SUIVI_CHAT_MS, vueCarteSuivi, type IndiceSuivi } from './suiviRenduChat';
// LOT P2 (11/11/2026) — image dans sa rue : atelier « Ajuster le placement » puis nouveau travail avec le calage.
import { AtelierPlacement } from './AtelierPlacement';
// LOT X3 (14/11/2026) — projet d'extension : « maison existante conservée » et extension demandée.
import { BlocExistantConserve } from './CarteExtensionMaison';
// LOT X9 (17/11/2026) — image d'extension sans vraie photo : aucune image, « Envoyer une photo de ma maison ».
import { DemandePhotoMaison } from './DemandePhotoMaison';
// LOT G4 (17/11/2026) — plans de l'extension (PDF, DXF) dessinés depuis le même modèle que l'image.
import { CartePlansExtension } from './CartePlansExtension';
// VIS-10 (19/11/2026) — badge étude / photoréaliste, brief appliqué, livraison commerciale (liens signés au clic).
import { BadgeRealisme, BlocLivraisonImage, DefinitionLivree, imageDuLibelle } from './BlocLivraisonImage';
import './CarteSuiviRendu.css';

type Liens =
  | { genre: 'images'; images: { libelle: string; url: string }[] }
  | { genre: 'film'; url: string; affiche: string | null }
  | { genre: 'visite'; url: string };

/** Rafraîchissement de l'horloge (durées d'attente, signal « machine éteinte »). */
const HORLOGE_MS = 10_000;

export function CarteSuiviRendu({ indice, onSend }: { indice: IndiceSuivi; onSend?: (texte: string) => void }) {
  const [travail, setTravail] = useState<TravailStudio | null>(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const [liens, setLiens] = useState<Liens | null>(null);
  const [erreurLiens, setErreurLiens] = useState('');
  // Les URL signées expirent après 1 h : une image qui ne se charge plus déclenche UNE nouvelle signature.
  const [signature, setSignature] = useState(0);

  useEffect(() => {
    setTravail(null);
    setIntrouvable(false);
    return suivreTravail(indice.jobId, setTravail, { sondageMs: SONDAGE_SUIVI_CHAT_MS, surAbsent: () => setIntrouvable(true) });
  }, [indice.jobId]);

  // VIS-57 — échec : cause technique relue (RPC réservée au propriétaire ; migration non appliquée → null, phrase honnête).
  const [detailEchec, setDetailEchec] = useState<string | null>(null);
  const enEchec = travail?.statut === 'echec';
  useEffect(() => {
    setDetailEchec(null);
    if (!enEchec) return;
    let vivant = true;
    void lireCauseEchec(indice.jobId).then((d) => { if (vivant) setDetailEchec(d); });
    return () => { vivant = false; };
  }, [enEchec, indice.jobId]);

  const vue = useMemo(() => vueCarteSuivi(travail, indice, maintenant, introuvable, detailEchec), [travail, indice, maintenant, introuvable, detailEchec]);

  useEffect(() => {
    if (!vue.actif) return;
    const h = window.setInterval(() => setMaintenant(Date.now()), HORLOGE_MS);
    return () => window.clearInterval(h);
  }, [vue.actif]);

  const fichiers = useMemo(() => fichiersResultat(travail), [travail]);
  useEffect(() => {
    if (!fichiers.length) { setLiens(null); return; }
    let vivant = true;
    setErreurLiens('');
    const preparer = async (): Promise<Liens> => {
      const f0 = fichiers[0];
      if (f0.genre === 'visite') return { genre: 'visite', url: lienVisite(f0.visiteId, window.location.origin) };
      if (f0.genre === 'video') {
        const [url, affiche] = await Promise.all([urlSigneeRendu(f0.chemin), f0.affiche ? urlSigneeRendu(f0.affiche).catch(() => null) : Promise.resolve(null)]);
        return { genre: 'film', url, affiche };
      }
      const images = await Promise.all(fichiers.flatMap(f => (f.genre === 'image'
        ? [urlSigneeRendu(f.chemin).then(url => ({ libelle: f.libelle, url })).catch(() => null)] : [])));
      const lisibles = images.filter((i): i is { libelle: string; url: string } => i !== null);
      if (!lisibles.length) throw new Error('Les images ne sont pas encore accessibles. Réessayez dans un instant.');
      return { genre: 'images', images: lisibles };
    };
    preparer().then(l => { if (vivant) setLiens(l); })
      .catch(e => { if (vivant) setErreurLiens(e instanceof Error ? e.message : 'Le résultat n’est pas accessible.'); });
    return () => { vivant = false; };
  }, [fichiers, signature]);

  // LOT P5-SITE (12/11/2026) — bâtiment existant effacé : lien signé vers l'image des zones reconstituées, si le
  // résultat en donne une (jamais d'adresse devinée).
  const zonesPath = vue.etat === 'termine' ? vue.image?.effacement?.zonesPath ?? null : null;
  const [zonesUrl, setZonesUrl] = useState<string | null>(null);
  const [zonesErreur, setZonesErreur] = useState(false);
  useEffect(() => {
    setZonesUrl(null);
    setZonesErreur(false);
    if (!zonesPath) return;
    let vivant = true;
    urlSigneeRendu(zonesPath).then(u => { if (vivant) setZonesUrl(u); }).catch(() => { if (vivant) setZonesErreur(true); });
    return () => { vivant = false; };
  }, [zonesPath, signature]);

  const resigner = () => setSignature(n => (n < 1 ? n + 1 : n));
  // FILM-L5-1 : 4K du film (résultat lu par travauxLogique seulement interrupteur allumé) ; le lecteur reste sur le 1080p.
  const film4k = film4kSiteActif() && travail?.type === 'film' ? (travail.resultat as ResultatFilm | null) : null;
  const { etat4k, ouvrir4k } = useOuvrir4k(film4k?.video_4k_path ?? null);
  // FILM-DECLINAISONS-1 : 9:16, affiche verticale et teaser (lus seulement interrupteur allumé), signés au clic.
  const filmDecl = filmDeclinaisonsSiteActif() && travail?.type === 'film' ? (travail.resultat as ResultatFilm | null) : null;
  const vertical = useOuvrir4k(filmDecl?.video_9x16_path ?? null, 'film-9x16.mp4');
  const afficheVerticale = useOuvrir4k(filmDecl?.poster_9x16_path ?? null, 'affiche-9x16.jpg');
  const teaser = useOuvrir4k(filmDecl?.teaser_path ?? null, 'teaser-15s.mp4');
  const styleLien = { background: 'none', border: 0, padding: 0, marginLeft: 12, cursor: 'pointer', font: 'inherit' } as const;
  const Icone = travail?.type === 'film' || indice.type === 'film' ? Clapperboard : travail?.type === 'visite360' || indice.type === 'visite360' ? Orbit : IconeImage;

  return (
    <section className={`mz-suivi-rendu is-${vue.etat}`} aria-label={`Suivi du rendu : ${vue.titre}`}>
      <header className="mz-suivi-rendu__tete">
        <Icone size={16} aria-hidden="true" />
        <strong>{vue.titre}</strong>
        <span className="mz-suivi-rendu__pastille">{vue.actif && vue.etat !== 'chargement' && <Loader2 size={12} className="mz-suivi-rendu__tourne" aria-hidden="true" />}{vue.pastille}</span>
      </header>

      {(vue.etat === 'en_attente' || vue.etat === 'en_cours') && <BarreProgressionRendu travail={travail} maintenant={maintenant} />}

      <p className="mz-suivi-rendu__phrase" role="status" aria-live="polite">{vue.phrase}</p>
      {vue.alerte && <p className="mz-suivi-rendu__alerte">{vue.alerte}</p>}
      {vue.details.map(d => <p key={d} className="mz-suivi-rendu__detail">{d}</p>)}
      {vue.actif && vue.etat !== 'chargement' && <p className="mz-suivi-rendu__detail">Le résultat s’affichera ici dès qu’il sera prêt ; vous pouvez continuer à échanger avec Mimmo.</p>}

      {vue.etat === 'termine' && liens?.genre === 'images' && <div className="mz-suivi-rendu__images">
        {liens.images.map(i => <figure key={i.url}>
          <a href={i.url} target="_blank" rel="noopener noreferrer" title="Ouvrir l’image en grand">
            <img src={i.url} alt={`${vue.image?.titre ?? 'Image du projet'} — vue ${i.libelle}`} loading="lazy" onError={resigner} />
          </a>
          {/* VIS-14 : badge PAR VUE et définition réellement livrée. */}
          <figcaption>{i.libelle} {travail?.type === 'image' && <><BadgeRealisme resultat={travail.resultat as ResultatImage | null} image={imageDuLibelle(travail.resultat as ResultatImage | null, i.libelle)} /><DefinitionLivree image={imageDuLibelle(travail.resultat as ResultatImage | null, i.libelle)} /></>}</figcaption>
        </figure>)}
      </div>}
      {vue.etat === 'termine' && vue.image?.mention && <p className="mz-suivi-rendu__mention">{vue.image.mention}</p>}
      {vue.etat === 'termine' && travail?.type === 'image' && liens?.genre === 'images' && <BlocLivraisonImage resultat={travail.resultat as ResultatImage | null} />}
      {vue.etat === 'termine' && vue.photoRequise && <DemandePhotoMaison requise={vue.photoRequise} travail={travail} onSend={onSend} />}
      {vue.etat === 'termine' && travail && <CartePlansExtension travail={travail} />}
      {vue.existant && <BlocExistantConserve existant={vue.existant} />}
      {vue.etat === 'termine' && vue.image?.effacement && <div className="mz-suivi-rendu__effacement" role="note">
        <p className="mz-suivi-rendu__mention"><strong>{vue.image.effacement.mention}</strong></p>
        {vue.image.effacement.masque && <p className="mz-suivi-rendu__detail">{vue.image.effacement.masque}</p>}
        {zonesUrl && <a href={zonesUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true" /> Voir les zones reconstituées</a>}
        {zonesErreur && <p className="mz-suivi-rendu__detail">L’image des zones reconstituées n’est pas accessible pour l’instant. Réessayez dans un instant.</p>}
      </div>}
      {vue.etat === 'termine' && vue.image && !vue.image.inseree && vue.image.raison && <p className="mz-suivi-rendu__detail">
        <strong>Image d’étude :</strong> {vue.image.raison}
      </p>}
      {vue.etat === 'termine' && vue.image?.inseree && vue.image.raison && <p className="mz-suivi-rendu__detail">Insertion indicative : {vue.image.raison}.</p>}
      {vue.etat === 'termine' && vue.image?.aValider && travail && <AtelierPlacement travail={travail} />}
      {vue.etat === 'termine' && liens?.genre === 'film' && <div className="mz-suivi-rendu__film">
        <video src={liens.url} poster={liens.affiche ?? undefined} controls playsInline preload="metadata" onError={resigner} />
        <a href={liens.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true" /> Ouvrir le film</a>
        {film4k?.video_4k_path && <button type="button" className="mz-suivi-rendu__bouton" style={{ background: 'none', border: 0, padding: 0, marginLeft: 12, cursor: 'pointer', font: 'inherit' }} disabled={etat4k === 'signature'} onClick={ouvrir4k}>
          <ExternalLink size={13} aria-hidden="true" /> {etat4k === 'signature' ? 'Préparation du lien 4K…' : libelleLien4k(film4k.video_4k_taille_mo)}
        </button>}
        {etat4k === 'erreur' && <p className="mz-suivi-rendu__alerte" role="alert">Le fichier 4K n’est pas encore accessible. Réessayez dans un instant.</p>}
        {(filmDecl?.video_9x16_path || filmDecl?.teaser_path) && <p className="mz-suivi-rendu__detail" aria-label="Autres formats du film">
          {filmDecl.video_9x16_path && <button type="button" className="mz-suivi-rendu__bouton" style={{ ...styleLien, marginLeft: 0 }} disabled={vertical.etat4k === 'signature'} onClick={vertical.ouvrir4k}>
            <ExternalLink size={13} aria-hidden="true" /> {libelleLienDeclinaison('vertical', { tailleMo: filmDecl.video_9x16_taille_mo })}
          </button>}
          {filmDecl.poster_9x16_path && <button type="button" className="mz-suivi-rendu__bouton" style={styleLien} disabled={afficheVerticale.etat4k === 'signature'} onClick={afficheVerticale.ouvrir4k}>
            <ExternalLink size={13} aria-hidden="true" /> {libelleLienDeclinaison('affiche')}
          </button>}
          {filmDecl.teaser_path && <button type="button" className="mz-suivi-rendu__bouton" style={filmDecl.video_9x16_path ? styleLien : { ...styleLien, marginLeft: 0 }} disabled={teaser.etat4k === 'signature'} onClick={teaser.ouvrir4k}>
            <ExternalLink size={13} aria-hidden="true" /> {libelleLienDeclinaison('teaser', { tailleMo: filmDecl.teaser_taille_mo, dureeS: filmDecl.teaser_duree_s })}
          </button>}
        </p>}
        {[vertical, afficheVerticale, teaser].some((h) => h.etat4k === 'erreur') && <p className="mz-suivi-rendu__alerte" role="alert">Ce format n’est pas encore accessible. Réessayez dans un instant.</p>}
      </div>}
      {vue.etat === 'termine' && liens?.genre === 'visite' && <a className="mz-suivi-rendu__bouton" href={liens.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={14} aria-hidden="true" /> Ouvrir la visite 360°
      </a>}
      {vue.etat === 'termine' && fichiers.length > 0 && !liens && !erreurLiens && <p className="mz-suivi-rendu__detail">Préparation des liens…</p>}
      {erreurLiens && <p className="mz-suivi-rendu__alerte" role="alert">{erreurLiens}</p>}
      {vue.omis && <p className="mz-suivi-rendu__detail">{vue.omis}</p>}
      {vue.avertissements.length > 0 && <ul className="mz-suivi-rendu__avertissements">{vue.avertissements.map(a => <li key={a}>{a}</li>)}</ul>}
      {/* VIS-04 — vues demandées que la machine de rendu n'a pas produites, avec la raison (jamais retirées en silence). */}
      {vue.etat === 'termine' && travail?.type === 'image' && phrasesVuesNonProduites(travail.resultat as ResultatImage | null).length > 0
        && <ul className="mz-suivi-rendu__avertissements" aria-label="Vues non produites">{phrasesVuesNonProduites(travail.resultat as ResultatImage | null).map(a => <li key={a}>{a}</li>)}</ul>}
      {vue.etat === 'termine' && liens && liens.genre !== 'visite' && <p className="mz-suivi-rendu__detail">Liens valables 1 heure ; le rendu reste disponible dans le Dossier 3D.</p>}
    </section>
  );
}
