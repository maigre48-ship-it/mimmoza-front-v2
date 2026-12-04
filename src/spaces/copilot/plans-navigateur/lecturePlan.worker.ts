// src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — WEB WORKER de lecture d'un plan lourd : l'onglet reste fluide pendant les 10 à 60 s de
// calcul. Imports STATIQUES seulement (format iife des workers Vite : aucun import dynamique) :
//   · paquet importPlans du Studio (copie identique, supabase/functions/_shared/importPlans/importPlans.mjs) ;
//   · pdf.js du site (pdfjs-dist), dont le moteur d'analyse est chargé DANS ce Worker (`globalThis.pdfjsWorker`) :
//     pas de second Worker imbriqué, même calcul que sous Node (service moteur, tests).
// Annulation : la page termine ce Worker (terminate) — rien ne reste en mémoire.
// =============================================================================
/// <reference lib="webworker" />
// @ts-expect-error -- paquet ESM généré par le Studio, sans déclarations de types
import * as paquetImportPlans from '../../../../supabase/functions/_shared/importPlans/importPlans.mjs';
import * as pdfjsDist from 'pdfjs-dist';
// @ts-expect-error -- module du moteur pdf.js (sans déclarations de types)
import * as pdfjsMoteur from 'pdfjs-dist/build/pdf.worker.min.mjs';
import { traiterMessageLecteur, type MessageDuLecteurPlan, type MessageVersLecteurPlan, type PaquetLecture, type PdfjsLecture } from './lecturePlanCoeur.ts';

(globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsMoteur;

const portee = self as unknown as DedicatedWorkerGlobalScope;
const poster = (m: MessageDuLecteurPlan) => portee.postMessage(m);

portee.onmessage = (e: MessageEvent<MessageVersLecteurPlan>) => {
  if (e.data?.type !== 'lire') return;
  void traiterMessageLecteur(e.data, {
    paquet: paquetImportPlans as unknown as PaquetLecture,
    pdfjs: pdfjsDist as unknown as PdfjsLecture,
    poster,
  });
};
