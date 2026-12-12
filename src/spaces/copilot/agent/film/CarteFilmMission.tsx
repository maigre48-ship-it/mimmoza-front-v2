// src/spaces/copilot/agent/film/CarteFilmMission.tsx
// =============================================================================
// FILM-L5-1 (lot L6) — film (M15) d'une mission à la carte dans le rapport de mission : lecture (filmMissionApi), URL
// signées 1 h du 1080p et de l'affiche (`urlSigneeRendu`, comme CarteSuiviRendu), lien 4K signé AU CLIC, état d'attente
// (jusqu'à 7 jours) et remboursement motivé. Relu à chaque changement de la mission (`version` = maj_le) et, en attente,
// toutes les 60 s. Interrupteur du site : MISSION_FILM_SITE_ACTIF (filmSite.ts), vérifié par l'appelant.
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { lireTravailParId, urlSigneeRendu, type ResultatFilm } from '@/lib/studio/travaux';
// IMAGES-FILM-1 — définition réelle du fichier livré (relue dans le travail du worker) et machine de rendu pendant l'attente.
import { filmLivraisonReelleSiteActif } from '@/lib/studio/filmSite';
import { vueLivraisonFilm, type VueLivraisonFilm } from '@/lib/studio/filmLivraison';
import { ligneMachineMission, suiviRenduLongSiteActif } from '@/lib/studio/suiviRenduLong';
import { lireSignalMachine } from '@/lib/studio/signalMachine';
import { lireFilmMission, type DonneesFilmMission } from './filmMissionApi';
import { travailDuFilmLivre, vueFilmMission } from './filmMissionLogique';
import { SectionFilmMission, type LiensFilmMission } from './VueFilmMission';
import { useOuvrir4k } from './useOuvrir4k';

const RELECTURE_ATTENTE_MS = 60_000;

export function CarteFilmMission({ missionId, version }: { missionId: string; version?: string | null }) {
  const [donnees, setDonnees] = useState<DonneesFilmMission | null>(null);
  const [tic, setTic] = useState(0);
  // URL signées rangées avec le chemin qu'elles signent : un autre film (ou aucun) ne montre jamais d'anciens liens.
  const [signes, setSignes] = useState<{ video: string; liens: LiensFilmMission | null; erreur: string | null } | null>(null);
  const [signature, setSignature] = useState(0);

  useEffect(() => {
    let vivant = true;
    lireFilmMission(missionId).then((d) => { if (vivant) setDonnees(d); }).catch(() => { /* état précédent gardé */ });
    return () => { vivant = false; };
  }, [missionId, version, tic]);

  const vue = useMemo(() => vueFilmMission(donnees?.ligne ?? null, donnees?.suivi ?? null), [donnees]);

  useEffect(() => {
    if (vue.etat !== 'attente') return;
    const h = window.setInterval(() => setTic((n) => n + 1), RELECTURE_ATTENTE_MS);
    return () => window.clearInterval(h);
  }, [vue.etat]);

  const video = vue.etat === 'livre' ? vue.video : null;
  const affiche = vue.etat === 'livre' ? vue.affiche : null;
  useEffect(() => {
    if (!video) return;
    let vivant = true;
    Promise.all([urlSigneeRendu(video), affiche ? urlSigneeRendu(affiche).catch(() => null) : Promise.resolve(null)])
      .then(([u, a]) => { if (vivant) setSignes({ video, liens: { video: u, affiche: a }, erreur: null }); })
      .catch((e) => { if (vivant) setSignes({ video, liens: null, erreur: e instanceof Error ? e.message : 'Le film n’est pas accessible pour l’instant.' }); });
    return () => { vivant = false; };
  }, [video, affiche, signature]);
  const liens = video && signes?.video === video ? signes.liens : null;
  const erreurLiens = video && signes?.video === video ? signes.erreur : null;

  const { etat4k, ouvrir4k } = useOuvrir4k(vue.etat === 'livre' ? vue.video4k : null);

  // IMAGES-FILM-1 — film livré : définition réelle et qualité du rendu, relues dans le résultat du travail du worker
  // (RLS propriétaire). Interrupteur éteint, travail illisible ou résultat sans `livraison` : rien de plus n'est affiché.
  const travailId = filmLivraisonReelleSiteActif() && vue.etat === 'livre' ? travailDuFilmLivre(donnees?.suivi ?? null) : null;
  const copie4k = vue.etat === 'livre' && vue.video4k !== null;
  const [livraison, setLivraison] = useState<{ travailId: string; vue: VueLivraisonFilm } | null>(null);
  useEffect(() => {
    if (!travailId) return;
    let vivant = true;
    lireTravailParId(travailId).then((t) => {
      const l = t?.type === 'film' ? (t.resultat as ResultatFilm | null)?.livraison : undefined;
      if (vivant && l) setLivraison({ travailId, vue: vueLivraisonFilm({ livraison: l, options: t?.options, copie4k }) });
    }).catch(() => { /* rien de plus n'est affiché */ });
    return () => { vivant = false; };
  }, [travailId, copie4k]);

  // IMAGES-FILM-1 — attente : machine de rendu hors ligne ou indisponible, dite seulement si le signal de vie l'établit.
  const suivreMachine = suiviRenduLongSiteActif() && vue.etat === 'attente';
  const [machine, setMachine] = useState<string | null>(null);
  useEffect(() => {
    if (!suivreMachine) return;
    let vivant = true;
    lireSignalMachine().then((s) => { if (vivant) setMachine(ligneMachineMission(s, Date.now(), 'film')); });
    return () => { vivant = false; };
  }, [suivreMachine, tic]);

  return <SectionFilmMission vue={vue} liens={liens} erreurLiens={erreurLiens}
    livraison={travailId && livraison?.travailId === travailId ? livraison.vue : null} machine={suivreMachine ? machine : null}
    surErreurVideo={() => setSignature((n) => (n < 1 ? n + 1 : n))} surTelecharger4k={ouvrir4k} etat4k={etat4k} />;
}
