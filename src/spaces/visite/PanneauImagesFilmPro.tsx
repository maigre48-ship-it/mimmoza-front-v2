// src/spaces/visite/PanneauImagesFilmPro.tsx
// =============================================================================
// MAQUETTE-EXPORT (11/12/2026) — « Images & film pro » dans la visionneuse de la maquette 3D
// (/visite/<id>?vue=maquette et /maquette-3d/<plan>) : les visuels pro sont calculés dans Unreal à partir de
// CETTE maquette (pièces, murs, ouvertures, meubles, finitions, extérieur), et non du bâtiment du Studio.
//
//   1. choix     : images extérieures, images intérieures (une commande d'images, 6 vues au plus), film 60 s ;
//                  ambiance ; estimation en jetons (catalogue MC-0) AVANT tout ;
//   2. préparer  : export .glb de la scène COMPLÈTE (VisionneuseMaquette.exporterGlb), empreinte SHA-256,
//                  instantané maquette-complete.json, dépôt dans le bucket privé « maquettes » sous le dossier du
//                  compte, puis devis signé du serveur (commande-image-v1, rien n'est réservé) ;
//   3. confirmer : accord explicite → commande d'images (jetons réservés) et/ou travail « film » (file studio_jobs) ;
//   4. suivi     : état RÉEL des travaux studio_jobs (statut, étape, progression) jusqu'à terminé / échec ;
//                  la commande d'images est en plus relue toutes les 10 s (règlement et livraison légendée).
// « Télécharger la maquette (.glb) » : le même export, sans compte ni envoi (contrôle, Studio).
// Les services (Supabase) sont INJECTÉS ; par défaut, chargés à la demande (servicesImagesFilmPro.ts).
// =============================================================================

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Clapperboard, Download, Loader2, X } from "lucide-react";
import type { Maquette, MeublePlace } from "../../lib/maquette3d/modele";
import type { Finitions } from "../../lib/maquette3d/finitions";
import type { ReglagesExterieur } from "../../lib/maquette3d/exterieur";
import { cheminsMaquette, empreinteSha256, idMaquetteSur, maquetteComplete } from "../../lib/maquette3d/maquetteComplete";
import { avecDelaiDeGarde, DELAI_EXPORT_MAQUETTE_MS, MESSAGE_DELAI_EXPORT, suivreMontage } from "./gardesExport";
import { placementPourRendu } from "../../lib/maquette3d/parcelle";
import { ordreRoles, TAILLE_CIBLE_GLB, type ExportGlbMaquette } from "../../lib/maquette3d/exportGlb";
import { construireMaquetteArchitecte, type MaquetteArchitecte } from "../../lib/studio/maquetteArchitecte";
import {
  AMBIANCES_PRO, CHOIX_DEPART, LIBELLES_AMBIANCE_PRO, VUES_EXTERIEURES_PRO, VUES_INTERIEURES_PRO, estimer, libelleVuesPro, optionsFilmPro,
  siteDepuis, vuesCommandees, vuesEcartees, type ChoixLivrables,
} from "../../lib/studio/commandeProMaquette";
import { libelleVue, type VueCatalogue } from "../../lib/studio/catalogueVues";
import type { ClientCommandeImage, DevisAffiche, EtatCommande, EtatVenteImages } from "../../lib/studio/commandeImageLogique";
import { phraseSuiviTravail, type EtatTravailLu, type SuivreTravail } from "../../lib/studio/suiviTravailRendu";
import { lireBonsMaquette, oublierBons, phraseBon, type BonRenduSite, type ModuleBonSite } from "../../lib/studio/bonsRenduMission";
import "./panneauImagesFilmPro.css";

const ChoixParcelle = lazy(() => import("./ChoixParcelle"));

/** Le bucket « maquettes » accepte 100 Mo par fichier. */
const TAILLE_MAX_GLB = 100 * 1024 * 1024;
const DELAI_SUIVI_MS = 10_000;

export interface ServicesImagesFilmPro {
  utilisateur(): Promise<string | null>;
  deposer(chemin: string, contenu: Blob, type: string, surProgres?: (envoye: number, total: number) => void): Promise<void>;
  client: Pick<ClientCommandeImage, "devis" | "confirmer" | "suivre" | "vente"> & Partial<Pick<ClientCommandeImage, "devisBon">>;
  lireSolde(): Promise<number | null>;
  lancerFilm(p: { fiche: Record<string, unknown>; options: Record<string, unknown>; maquetteId: string }): Promise<{ ok: true; id: string } | { ok: false; message: string }>;
  suivreTravail: SuivreTravail;
  selectionParcelle(): { focusParcelId: string | null; communeInsee?: string | null; adresse?: string | null } | null;
}

export interface ProprietesPanneauImagesFilmPro {
  readonly maquette: Maquette;
  readonly visiteId: string;
  readonly meubles: readonly MeublePlace[];
  readonly finitions: Finitions;
  readonly exterieur: ReglagesExterieur;
  readonly exporter: (o: { cree_le: string; maquette_id: string }) => Promise<ExportGlbMaquette>;
  readonly onFermer: () => void;
  readonly services?: ServicesImagesFilmPro;
  readonly delaiSuiviMs?: number;
  /** Choix de la parcelle (adresse ou carte cadastrale) : même effet que dans Extérieur › Jardin. */
  readonly onChoisirParcelle?: (geo: unknown, libelle: string) => void;
  /** MISSION-IMAGES-1 : bons de la mission (tests) ; absent : lus sur l'appareil pour cette maquette (interrupteur du site). */
  readonly bons?: readonly BonRenduSite[];
}

type Phase = "choix" | "preparation" | "devis" | "suivi";

interface Prepare {
  readonly fiche: MaquetteArchitecte;
  readonly devis: DevisAffiche | null;
  /** MISSION-IMAGES-1 : devis du film commandé (bon de mission M15) ; null : film d'avant (sans débit) ou pas de film. */
  readonly devisFilm: DevisAffiche | null;
  /** MISSION-IMAGES-1 : commande des rendus de la mission (bons). */
  readonly mission: boolean;
  readonly solde: number | null;
  readonly taille: number;
  readonly resume: string;
}

interface Memo { commandeId?: string; filmId?: string; filmCommandeId?: string }
const cleMemo = (id: string) => `mzia-images-film-pro:${id}`;
const lireMemo = (id: string): Memo | null => {
  try { const v = JSON.parse(localStorage.getItem(cleMemo(id)) ?? "null") as Memo | null; return v && (v.commandeId || v.filmId || v.filmCommandeId) ? v : null; } catch { return null; }
};
const ecrireMemo = (id: string, m: Memo | null): void => {
  try { if (m) localStorage.setItem(cleMemo(id), JSON.stringify(m)); else localStorage.removeItem(cleMemo(id)); } catch { /* navigation privée */ }
};

const mo = (o: number): string => `${(o / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;

export default function PanneauImagesFilmPro(p: ProprietesPanneauImagesFilmPro) {
  const { maquette, visiteId, onFermer } = p;
  const maquetteId = useMemo(() => idMaquetteSur(visiteId), [visiteId]);
  const [services, setServices] = useState<ServicesImagesFilmPro | null>(p.services ?? null);
  const [choix, setChoix] = useState<ChoixLivrables>(CHOIX_DEPART);
  const [phase, setPhase] = useState<Phase>("choix");
  const [etape, setEtape] = useState<string>("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [vente, setVente] = useState<EtatVenteImages | null>(null);
  const [prepare, setPrepare] = useState<Prepare | null>(null);
  const [accord, setAccord] = useState(false);
  const [commande, setCommande] = useState<EtatCommande | null>(null);
  const [filmId, setFilmId] = useState<string | null>(null);
  const [changerParcelle, setChangerParcelle] = useState(false);
  const [travailImages, setTravailImages] = useState<EtatTravailLu | null>(null);
  const [travailFilm, setTravailFilm] = useState<EtatTravailLu | null>(null);
  const [telechargement, setTelechargement] = useState<{ glb: string; json: string; resume: string } | null>(null);
  // MISSION-IMAGES-1 : bons des rendus commandés dans la mission (M14 / M15) et commande du film qui en est issue.
  const [bons, setBons] = useState<readonly BonRenduSite[]>(() => p.bons ?? lireBonsMaquette(visiteId));
  const [commandeFilm, setCommandeFilm] = useState<EtatCommande | null>(null);
  const monte = useRef(true);
  useEffect(suivreMontage(monte), []);

  // Services du site, chargés à la demande (la visite publique ne les charge pas sans ce panneau).
  useEffect(() => {
    if (services) return;
    void import("./servicesImagesFilmPro").then((m) => { if (monte.current) setServices(m.servicesImagesFilmPro); })
      .catch(() => { if (monte.current) setErreur("Commande indisponible pour l’instant ; le téléchargement de la maquette reste possible."); });
  }, [services]);

  // Vente des images ouverte pour ce compte ? (IMAGES-4 : fermée par défaut) ; capacités de l'exécutant actif.
  useEffect(() => {
    if (!services) return;
    void services.client.vente().then((v) => { if (monte.current) setVente(v); }).catch(() => undefined);
    // Reprise : commande ou film lancé depuis cette maquette.
    const memo = lireMemo(visiteId);
    if (memo) {
      setPhase("suivi");
      if (memo.filmId) setFilmId(memo.filmId);
      if (memo.commandeId) void services.client.suivre(memo.commandeId).then((r) => { if (monte.current && r.ok) setCommande(r.valeur); });
      if (memo.filmCommandeId) void services.client.suivre(memo.filmCommandeId).then((r) => { if (monte.current && r.ok) setCommandeFilm(r.valeur); });
    }
  }, [services, visiteId]);

  const capacites = vente?.capacites ?? null;
  const vues = vuesCommandees(choix, capacites);
  const ecartees = vuesEcartees(choix, capacites);
  const estimation = estimer(choix, capacites);
  const imagesFermees = vente?.ouverte === false;
  const rien = (!vues.length || imagesFermees) && !choix.film;

  // ── export (commun à « Préparer » et « Télécharger ») ──
  const exporter = useCallback(async (creeLe: Date) => {
    setEtape("Export de la maquette 3D…");
    const r = await avecDelaiDeGarde(p.exporter({ cree_le: creeLe.toISOString(), maquette_id: maquetteId }), DELAI_EXPORT_MAQUETTE_MS, MESSAGE_DELAI_EXPORT);
    const empreinte = await empreinteSha256(r.glb);
    const json = maquetteComplete({ maquette, meubles: p.meubles, finitions: p.finitions, exterieur: p.exterieur, cree_le: creeLe.toISOString(), empreinte_glb: empreinte });
    const roles = ordreRoles(r.bilan).map(([role, n]) => `${role} ${n}`).join(", ");
    const lourd = r.glb.byteLength > TAILLE_CIBLE_GLB ? " (au-delà de la cible de 80 Mo du rendu)" : "";
    return { ...r, empreinte, json, resume: `${mo(r.glb.byteLength)}${lourd} · ${roles}` };
  }, [p, maquette, maquetteId]);

  const telecharger = async (): Promise<void> => {
    setErreur(null);
    setPhase("preparation");
    try {
      const r = await exporter(new Date());
      if (!monte.current) return;
      const glb = URL.createObjectURL(new Blob([r.glb], { type: "model/gltf-binary" }));
      const json = URL.createObjectURL(new Blob([JSON.stringify(r.json, null, 1)], { type: "application/json" }));
      setTelechargement({ glb, json, resume: r.resume });
    } catch (e) {
      setErreur(`Export impossible : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (monte.current) setPhase("choix");
    }
  };
  useEffect(() => () => { if (telechargement) { URL.revokeObjectURL(telechargement.glb); URL.revokeObjectURL(telechargement.json); } }, [telechargement]);

  // ── 2. préparer : export, dépôt, devis ──
  const preparer = async (): Promise<void> => {
    if (!services || rien) return;
    setErreur(null);
    setAccord(false);
    const uid = await services.utilisateur();
    if (!uid) { setErreur("Connectez-vous à Mimmoza pour commander des images ou un film ; le téléchargement de la maquette reste possible."); return; }
    setPhase("preparation");
    try {
      const { fiche, taille, resume } = await deposerMaquette(services, uid);
      let devis: DevisAffiche | null = null;
      if (vues.length && !imagesFermees) {
        setEtape("Calcul du devis…");
        const d = await services.client.devis({ maquetteArchitecte: fiche, vues, ambiance: choix.ambiance });
        if (!d.ok) throw new Error(d.message);
        devis = d.valeur;
      }
      const solde = devis ? await services.lireSolde().catch(() => null) : null;
      if (!monte.current) return;
      setPrepare({ fiche, devis, devisFilm: null, mission: false, solde, taille, resume });
      setPhase("devis");
    } catch (e) {
      echecPreparation(e);
    }
  };

  // MISSION-IMAGES-1 — rendus commandés dans la mission : même export / dépôt, puis devis de CHAQUE bon (prix ≤ mission).
  const preparerMission = async (): Promise<void> => {
    if (!services?.client.devisBon || !bons.length) return;
    setErreur(null);
    setAccord(false);
    const uid = await services.utilisateur();
    if (!uid) { setErreur("Connectez-vous à Mimmoza (le compte de la mission) pour lancer les rendus de la mission."); return; }
    setPhase("preparation");
    try {
      const { fiche, taille, resume } = await deposerMaquette(services, uid);
      setEtape("Devis de la mission…");
      let devis: DevisAffiche | null = null;
      let devisFilm: DevisAffiche | null = null;
      for (const b of bons) {
        const d = await services.client.devisBon({ bon: b.bon, maquetteArchitecte: fiche, ambiance: choix.ambiance, interieurs: choix.interieur });
        if (!d.ok) throw new Error(`${b.libelle} : ${d.message}`);
        if (b.module === "M15") devisFilm = d.valeur; else devis = d.valeur;
      }
      const solde = await services.lireSolde().catch(() => null);
      if (!monte.current) return;
      setPrepare({ fiche, devis, devisFilm, mission: true, solde, taille, resume });
      setPhase("devis");
    } catch (e) {
      echecPreparation(e);
    }
  };

  const echecPreparation = (e: unknown): void => {
    if (!monte.current) return;
    const texte = e instanceof Error ? e.message : String(e);
    // Bucket « maquettes » absent (migration 20261211120000 non appliquée) : on le dit clairement.
    setErreur(/bucket not found|bucket.*(introuvable|absent)|not found.*bucket/i.test(texte)
      ? "Le stockage des maquettes n'est pas encore activé sur le serveur Mimmoza : les images et le film ne peuvent pas encore être commandés depuis la maquette. « Télécharger la maquette » reste possible."
      : texte);
    setPhase("choix");
  };

  const deposerMaquette = async (sv: ServicesImagesFilmPro, uid: string): Promise<{ fiche: MaquetteArchitecte; taille: number; resume: string }> => {
      const date = new Date();
      const r = await exporter(date);
      if (r.glb.byteLength > TAILLE_MAX_GLB) throw new Error(`maquette trop lourde (${mo(r.glb.byteLength)}, 100 Mo au plus)`);
      const chemins = cheminsMaquette(uid, maquetteId, date, r.empreinte);
      setEtape("Envoi de la maquette…");
      await sv.deposer(chemins.glb, new Blob([r.glb], { type: "model/gltf-binary" }), "model/gltf-binary", (envoye, total) => {
        if (monte.current && total > 0) setEtape(`Envoi de la maquette… ${Math.round((envoye / total) * 100)} %`);
      });
      await sv.deposer(chemins.json, new Blob([JSON.stringify(r.json)], { type: "application/json" }), "application/json");
      // Site du rendu : parcelle choisie dans la maquette (cadastre IGN ou Foncier), sinon sélection Promoteur › Foncier.
      const pj = p.exterieur.parcelle;
      const selection = pj && (pj.idu || pj.adresse)
        ? { focusParcelId: pj.idu ?? null, communeInsee: pj.insee ?? null, adresse: pj.adresse ?? null }
        : sv.selectionParcelle();
      // Placement complet (contour placé, dx, dy, rot_deg, centre WGS84) : le rendu pose la maison sur la parcelle réelle.
      const site = siteDepuis({ parcelleJardin: pj, selection, placement: placementPourRendu(pj) });
      const fiche = construireMaquetteArchitecte({ chemin: chemins.glb, json: chemins.json, empreinte: r.empreinte, maquetteId, titre: maquette.titre, site });
      return { fiche, taille: r.glb.byteLength, resume: r.resume };
  };

  // ── 3. confirmer ──
  const confirmer = async (): Promise<void> => {
    if (!services || !prepare || !accord) return;
    setErreur(null);
    setPhase("preparation");
    setEtape("Commande en cours…");
    const memo: Memo = {};
    const erreurs: string[] = [];
    const convertis: ModuleBonSite[] = [];
    if (prepare.devis) {
      const r = await services.client.confirmer(prepare.devis.jetonDevis);
      if (r.ok) { memo.commandeId = r.valeur.commandeId; setCommande(r.valeur); if (prepare.mission) convertis.push("M14"); } else erreurs.push(`Images : ${r.message}`);
    }
    // MISSION-IMAGES-1 : film de la mission = commande payée à la livraison (jamais le film gratuit d'avant en plus).
    if (prepare.devisFilm) {
      const r = await services.client.confirmer(prepare.devisFilm.jetonDevis);
      if (r.ok) {
        memo.filmCommandeId = r.valeur.commandeId; setCommandeFilm(r.valeur);
        if (r.valeur.travailId) { memo.filmId = r.valeur.travailId; setFilmId(r.valeur.travailId); }
        if (prepare.mission) convertis.push("M15");
      } else erreurs.push(`Film : ${r.message}`);
    } else if (choix.film && !prepare.mission) {
      const f = await services.lancerFilm({ fiche: { maquette_architecte: prepare.fiche, titre: maquette.titre }, options: optionsFilmPro(choix), maquetteId });
      if (f.ok) { memo.filmId = f.id; setFilmId(f.id); } else erreurs.push(`Film : ${f.message}`);
    }
    if (convertis.length) { oublierBons(visiteId, convertis); setBons((b) => b.filter((x) => !convertis.includes(x.module))); }
    if (!monte.current) return;
    if (memo.commandeId || memo.filmId || memo.filmCommandeId) { ecrireMemo(visiteId, memo); setPhase("suivi"); } else setPhase("devis");
    if (erreurs.length) setErreur(erreurs.join(" "));
  };

  // ── 4. suivi : travaux studio_jobs (état réel) + commande d'images (règlement, livraison) ──
  const travailImagesId = commande && !commande.final ? commande.travailId ?? null : null;
  useEffect(() => {
    if (!services || !travailImagesId) return;
    return services.suivreTravail(travailImagesId, (t) => { if (monte.current) setTravailImages(t); });
  }, [services, travailImagesId]);
  useEffect(() => {
    if (!services || !filmId) return;
    return services.suivreTravail(filmId, (t) => { if (monte.current) setTravailFilm(t); });
  }, [services, filmId]);
  useEffect(() => {
    if (!services || !commande || commande.final) return;
    const minuterie = setTimeout(() => {
      void services.client.suivre(commande.commandeId).then((r) => { if (monte.current) { if (r.ok) setCommande(r.valeur); else setCommande({ ...commande }); } });
    }, p.delaiSuiviMs ?? DELAI_SUIVI_MS);
    return () => clearTimeout(minuterie);
  }, [services, commande, p.delaiSuiviMs]);

  // MISSION-IMAGES-1 : la commande du film est relue toutes les 10 s jusqu'à son règlement (débit au film final, sinon rendu).
  useEffect(() => {
    if (!services || !commandeFilm || commandeFilm.final) return;
    const minuterie = setTimeout(() => {
      void services.client.suivre(commandeFilm.commandeId).then((r) => { if (monte.current) { if (r.ok) setCommandeFilm(r.valeur); else setCommandeFilm({ ...commandeFilm }); } });
    }, p.delaiSuiviMs ?? DELAI_SUIVI_MS);
    return () => clearTimeout(minuterie);
  }, [services, commandeFilm, p.delaiSuiviMs]);

  const nouvelle = (): void => {
    ecrireMemo(visiteId, null);
    setCommandeFilm(null);
    setCommande(null); setFilmId(null); setTravailFilm(null); setTravailImages(null); setPrepare(null); setAccord(false); setPhase("choix");
  };

  const basculer = (cle: "vuesExterieures" | "vuesInterieures", v: VueCatalogue): void => {
    setChoix((c) => ({ ...c, [cle]: c[cle].includes(v) ? c[cle].filter((x) => x !== v) : [...c[cle], v] }));
  };

  const totalReserve = (prepare?.devis?.jetons ?? 0) + (prepare?.devisFilm?.jetons ?? 0);
  const suiviImages = travailImages ? phraseSuiviTravail(travailImages, "Le rendu des images") : null;
  const suiviFilm = travailFilm ? phraseSuiviTravail(travailFilm, "Le film") : filmId ? { texte: "Le film attend une machine de rendu.", pourcentage: null, final: false, ton: "attente" as const } : null;

  return (
    <aside className="m3d-panneau m3d-pro" aria-label="Images et film pro">
      <div className="m3d-panneau-tete">
        <h2><Clapperboard aria-hidden="true" /> Images &amp; film pro</h2>
        <button type="button" className="m3d-fermer" onClick={onFermer} aria-label="Fermer"><X aria-hidden="true" /></button>
      </div>
      <p className="m3d-aide">Calculés dans Unreal à partir de cette maquette : pièces, meubles, finitions et extérieur tels que vous les voyez.</p>
      {phase === "choix" && (
        <section className="m3d-pro-terrain" aria-label="Terrain">
          {p.exterieur.parcelle && !changerParcelle ? (
            <p className="m3d-aide">
              <strong>Terrain : {p.exterieur.parcelle.libelle}</strong> · {p.exterieur.parcelle.surface_m2.toLocaleString("fr-FR")} m² — le jardin de la maquette en a la forme
              {p.exterieur.parcelle.idu ? "" : " (référence cadastrale inconnue : terrain posé tel que dessiné)"}.{" "}
              {p.onChoisirParcelle && <button type="button" className="m3d-outil" onClick={() => setChangerParcelle(true)}>Changer de parcelle (référence, adresse ou carte)</button>}
            </p>
          ) : p.onChoisirParcelle ? (
            <>
              <p className="m3d-aide"><strong>Terrain</strong> : indiquez la parcelle (référence cadastrale ou adresse) pour que la maison soit posée dessus (sinon, terrain neutre).</p>
              <Suspense fallback={<p className="m3d-aide">Chargement…</p>}>
                <ChoixParcelle onChoisir={(geo, libelle) => { setChangerParcelle(false); p.onChoisirParcelle?.(geo, libelle); }} />
              </Suspense>
            </>
          ) : null}
        </section>
      )}

      <div className="m3d-pro-corps">
        {phase === "choix" && bons.length > 0 && <section className="m3d-pro-groupe m3d-pro-mission" aria-label="Commandé dans votre mission">
          <strong>Commandé dans votre mission</strong>
          {bons.map((b) => <p key={b.module}>{phraseBon(b, (v) => libelleVuesPro(v as VueCatalogue[]))}</p>)}
          <small>Prix figé par la mission (jamais plus) ; rien n’a été débité dans la mission : les jetons sont réservés au lancement et débités seulement à la livraison. Rien de livré sous 7 jours : tout vous est rendu.</small>
          <button type="button" className="m3d-outil m3d-outil-fort" disabled={!services?.client.devisBon} onClick={() => void preparerMission()}>Lancer les rendus de la mission</button>
        </section>}
        {phase === "choix" && <>
          <fieldset className="m3d-pro-groupe">
            <legend>Livrables</legend>
            <label className="m3d-pro-case"><input type="checkbox" checked={choix.exterieur} onChange={(e) => setChoix((c) => ({ ...c, exterieur: e.target.checked }))} /> Images extérieures</label>
            {choix.exterieur && <div className="m3d-pro-vues" role="group" aria-label="Vues extérieures">
              {VUES_EXTERIEURES_PRO.map((v) => <button key={v} type="button" className="m3d-puce" aria-pressed={choix.vuesExterieures.includes(v)} onClick={() => basculer("vuesExterieures", v)}>{libelleVue(v)}</button>)}
            </div>}
            <label className="m3d-pro-case"><input type="checkbox" checked={choix.interieur} onChange={(e) => setChoix((c) => ({ ...c, interieur: e.target.checked }))} /> Images intérieures</label>
            {choix.interieur && <div className="m3d-pro-vues" role="group" aria-label="Vues intérieures">
              {VUES_INTERIEURES_PRO.map((v) => <button key={v} type="button" className="m3d-puce" aria-pressed={choix.vuesInterieures.includes(v)} onClick={() => basculer("vuesInterieures", v)}>{libelleVue(v)}</button>)}
            </div>}
            <label className="m3d-pro-case"><input type="checkbox" checked={choix.film} onChange={(e) => setChoix((c) => ({ ...c, film: e.target.checked }))} /> Film 60 s (extérieur{choix.interieur ? " et intérieur" : ""})</label>
          </fieldset>
          <fieldset className="m3d-pro-groupe">
            <legend>Ambiance</legend>
            <div className="m3d-pro-vues">
              {AMBIANCES_PRO.map((a) => <button key={a} type="button" className="m3d-puce" aria-pressed={choix.ambiance === a} onClick={() => setChoix((c) => ({ ...c, ambiance: a }))}>{LIBELLES_AMBIANCE_PRO[a]}</button>)}
            </div>
          </fieldset>
          <div className="m3d-pro-estimation" role="status">
            <strong>Estimation</strong>
            {estimation.lignes.length ? estimation.lignes.map((l) => <p key={l}>{l}</p>) : <p>Choisissez au moins un livrable.</p>}
            {vues.length > 0 && <small>Vues : {libelleVuesPro(vues)}.</small>}
            {ecartees.length > 0 && <small>Non commandées (6 vues au plus par commande, ou vue non produite aujourd’hui) : {libelleVuesPro(ecartees)}.</small>}
            {imagesFermees && vente?.raison && <small className="m3d-pro-alerte">Images : {vente.raison}</small>}
          </div>
          <button type="button" className="m3d-outil m3d-outil-fort" disabled={rien || !services} onClick={() => void preparer()}>Préparer la commande</button>
          <button type="button" className="m3d-outil" onClick={() => void telecharger()}><Download aria-hidden="true" /> Télécharger la maquette (.glb)</button>
          {telechargement && <p className="m3d-pro-fichiers">
            <a href={telechargement.glb} download="maquette.glb">maquette.glb</a> · <a href={telechargement.json} download="maquette-complete.json">maquette-complete.json</a>
            <small>{telechargement.resume}</small>
          </p>}
        </>}

        {phase === "preparation" && <p className="m3d-pro-etape" role="status"><Loader2 className="m3d-tourne" aria-hidden="true" /> {etape}</p>}

        {phase === "devis" && prepare && <div className="m3d-pro-devis" role="group" aria-label="Devis">
          <p className="m3d-aide">Maquette déposée ({prepare.resume}).</p>
          {prepare.devis && <>
            {prepare.devisFilm && <strong>Images</strong>}
            <p className="m3d-pro-prix"><b>{prepare.devis.jetons} jetons</b> ({String(prepare.devis.prixHtEur).replace(".", ",")} € HT)</p>
            <p>{prepare.devis.vues.length} image{prepare.devis.vues.length > 1 ? "s" : ""} 4K — {libelleVuesPro(prepare.devis.vues as VueCatalogue[])} — ambiance {LIBELLES_AMBIANCE_PRO[prepare.devis.ambiance].toLowerCase()}.</p>
            {prepare.solde !== null && !prepare.devisFilm && <p className={prepare.solde < prepare.devis.jetons ? "m3d-pro-alerte" : ""}>Votre solde : {prepare.solde} jetons.</p>}
            <small>Seules les vues livrées sont débitées ; aucune image livrée : tout vous est rendu. Chaque image est légendée « Rendu du projet — non contractuel ».</small>
            {prepare.devis.note && <small>{prepare.devis.note}</small>}
          </>}
          {prepare.devisFilm && <>
            <p className="m3d-pro-prix"><b>{prepare.devisFilm.jetons} jetons</b> ({String(prepare.devisFilm.prixHtEur).replace(".", ",")} € HT)</p>
            <p>Film 60 s de la maquette — débité seulement à la livraison du film final ; rien de livré sous 7 jours : tout vous est rendu.</p>
          </>}
          {prepare.mission && <small>Commandé dans votre mission : prix figé par le devis de la mission (jamais plus).</small>}
          {!prepare.devisFilm && !prepare.mission && choix.film && <p>Film 60 s : lancé avec la commande, aucun jeton débité aujourd’hui.</p>}
          {!prepare.fiche.site && <small>Aucune parcelle ni adresse connue : la maison sera posée sur un terrain neutre.</small>}
          <label className="m3d-pro-case">
            <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} />
            {totalReserve > 0 ? ` J’accepte que ${totalReserve} jetons soient réservés.` : " Je lance le film."}
          </label>
          {prepare.devisFilm && prepare.solde !== null && <p className={prepare.solde < totalReserve ? "m3d-pro-alerte" : ""}>Votre solde : {prepare.solde} jetons.</p>}
          <button type="button" className="m3d-outil m3d-outil-fort" disabled={!accord || (totalReserve > 0 && prepare.solde !== null && prepare.solde < totalReserve)} onClick={() => void confirmer()}>
            Confirmer la commande
          </button>
          <button type="button" className="m3d-outil" onClick={() => setPhase("choix")}>Modifier</button>
        </div>}

        {phase === "suivi" && <div className="m3d-pro-suivi">
          {commande && <section aria-label="Suivi des images" role="status">
            <strong>Images</strong>
            {!commande.final && <>
              <p>{suiviImages && !suiviImages.final ? suiviImages.texte : commande.texte || "Commande transmise à la machine de rendu."}</p>
              {suiviImages?.pourcentage != null && !suiviImages.final && <progress max={100} value={suiviImages.pourcentage}>{suiviImages.pourcentage} %</progress>}
            </>}
            {commande.final && <>
              <p>{commande.statut === "livree" ? <><Check aria-hidden="true" /> Images livrées.</> : commande.statut === "annulee" ? "Commande annulée." : "Aucune image livrée : vos jetons vous ont été rendus."}</p>
              <div className="m3d-pro-images">{commande.images.map((i) => <figure key={i.vue}>
                <img src={i.url} alt={`${i.libelle} — ${i.legende}`} loading="lazy" />
                <figcaption>{i.libelle} — {i.legende} · <a href={i.url} target="_blank" rel="noreferrer" download>Télécharger</a></figcaption>
              </figure>)}</div>
              {commande.nature && <small>{commande.nature}</small>}
            </>}
          </section>}
          {suiviFilm && <section aria-label="Suivi du film" role="status">
            <strong>Film</strong>
            {commandeFilm?.final ? <>
              <p>{commandeFilm.statut === "livree" ? <><Check aria-hidden="true" /> Film livré.</> : "Aucun film livré : vos jetons vous ont été rendus."}</p>
              {commandeFilm.film && <p><a href={commandeFilm.film.url} target="_blank" rel="noreferrer" download>Télécharger le film (MP4)</a></p>}
            </> : <p>{suiviFilm.texte}</p>}
            {suiviFilm.pourcentage != null && !suiviFilm.final && <progress max={100} value={suiviFilm.pourcentage}>{suiviFilm.pourcentage} %</progress>}
            {suiviFilm.final && suiviFilm.ton === "succes" && !commandeFilm && <small>Retrouvez le film dans l’Espace 3D de Mimmoza.</small>}
          </section>}
          <small>Vous pouvez fermer ce panneau : la commande continue et sera retrouvée ici.</small>
          <button type="button" className="m3d-outil" onClick={nouvelle}>Nouvelle commande</button>
        </div>}

        {erreur && <p className="m3d-pro-erreur" role="alert">{erreur}</p>}
      </div>
    </aside>
  );
}
