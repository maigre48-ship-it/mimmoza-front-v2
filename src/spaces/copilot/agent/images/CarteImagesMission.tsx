// src/spaces/copilot/agent/images/CarteImagesMission.tsx
// =============================================================================
// IMAGES-MISSION-1 (interface) — images (M14) d'une mission à la carte dans le rapport de mission : lecture
// (imagesMissionApi), URL signées 1 h de chaque vue livrée (`urlSigneeRendu`, comme CarteFilmMission), attente (jusqu'à
// 7 jours), vues non livrées remboursées avec leur raison. Relu à chaque changement de la mission (`version` = maj_le) et,
// en attente, toutes les 60 s. Interrupteur du site : MISSION_IMAGES_SITE_ACTIF (imagesSite.ts), vérifié par l'appelant.
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { urlSigneeRendu } from '@/lib/studio/travaux';
import { lireImagesMission, type DonneesImagesMission } from './imagesMissionApi';
import { bilanImagesMission, vueImagesMission } from './imagesMissionLogique';
// IMAGES-FILM-1 — rapprochement commande / règlement / livraison, et machine de rendu pendant l'attente (interrupteurs éteints).
import { imagesBilanSiteActif } from '@/lib/studio/imagesSite';
import { ligneMachineMission, suiviRenduLongSiteActif } from '@/lib/studio/suiviRenduLong';
import { lireSignalMachine } from '@/lib/studio/signalMachine';
import { SectionImagesMission } from './VueImagesMission';

const RELECTURE_ATTENTE_MS = 60_000;

export function CarteImagesMission({ missionId, version }: { missionId: string; version?: string | null }) {
  const [donnees, setDonnees] = useState<DonneesImagesMission | null>(null);
  const [tic, setTic] = useState(0);
  const [signes, setSignes] = useState<{ cle: string; liens: Record<string, string> | null; erreur: string | null } | null>(null);

  useEffect(() => {
    let vivant = true;
    lireImagesMission(missionId).then((d) => { if (vivant) setDonnees(d); }).catch(() => { /* état précédent gardé */ });
    return () => { vivant = false; };
  }, [missionId, version, tic]);

  const vue = useMemo(() => vueImagesMission(donnees?.ligne ?? null, donnees?.suivi ?? null), [donnees]);

  useEffect(() => {
    if (vue.etat !== 'attente') return;
    const h = window.setInterval(() => setTic((n) => n + 1), RELECTURE_ATTENTE_MS);
    return () => window.clearInterval(h);
  }, [vue.etat]);

  const chemins = vue.etat === 'livre' ? vue.images.map((i) => i.chemin) : [];
  const cle = chemins.join('|');
  useEffect(() => {
    if (!cle) return;
    let vivant = true;
    Promise.all(cle.split('|').map(async (c) => [c, await urlSigneeRendu(c)] as const))
      .then((paires) => { if (vivant) setSignes({ cle, liens: Object.fromEntries(paires), erreur: null }); })
      .catch((e) => { if (vivant) setSignes({ cle, liens: null, erreur: e instanceof Error ? e.message : 'Les images ne sont pas accessibles pour l’instant.' }); });
    return () => { vivant = false; };
  }, [cle]);
  const liens = cle && signes?.cle === cle ? signes.liens : null;
  const erreurLiens = cle && signes?.cle === cle ? signes.erreur : null;

  // IMAGES-FILM-1 — bilan de la commande (interrupteur éteint : null, affichage d'avant).
  const bilan = useMemo(() => (imagesBilanSiteActif() ? bilanImagesMission(donnees?.ligne ?? null, donnees?.suivi ?? null) : null), [donnees]);
  // IMAGES-FILM-1 — attente : machine de rendu hors ligne ou indisponible, dite seulement si le signal de vie l'établit.
  const suivreMachine = suiviRenduLongSiteActif() && vue.etat === 'attente';
  const [machine, setMachine] = useState<string | null>(null);
  useEffect(() => {
    if (!suivreMachine) return;
    let vivant = true;
    lireSignalMachine().then((s) => { if (vivant) setMachine(ligneMachineMission(s, Date.now(), 'image')); });
    return () => { vivant = false; };
  }, [suivreMachine, tic]);

  return <SectionImagesMission vue={vue} liens={liens} erreurLiens={erreurLiens} bilan={bilan} machine={suivreMachine ? machine : null} />;
}
