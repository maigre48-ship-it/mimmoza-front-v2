// src/spaces/banque/shared/types/banque.types.ts
//
// BANQUE-ESPACE-1 (17/12/2026) — types du store localStorage de l'espace Banque
// (store/banqueSnapshot.store.ts). Ce fichier était VIDE dans _drafts/banque :
// c'est la « migration de types inachevée » qui avait sorti l'espace du build
// en juin. Les types sont écrits d'après ce que le store et les pages lisent
// réellement (un seul dossier actif + modules à plat), pas d'après le modèle
// « dossiersById » de store/banqueSnapshot.types.ts, que rien ne persiste.
//
// Volontairement permissif sur le dossier (index `any`) : les pages ramenées
// lisent des champs historiques variés (origination, analyse, comite, operation…).

export type RiskLevel = "faible" | "modere" | "eleve" | "critique";
export type AlertSeverity = "info" | "warning" | "critical";
export type CommitteeDecision =
  | "en_attente"
  | "favorable"
  | "favorable_sous_conditions"
  | "defavorable"
  | "ajourne";
export type CommitteeTone = "neutre" | "prudent" | "favorable" | "defavorable";

/** Statut libre : les pages historiques écrivent « BROUILLON », « decision_rendue »… */
export type BanqueDossierStatut = string;

export interface BanqueTag {
  label: string;
  color?: string;
}

export interface BanqueDossierDates {
  creation?: string;
  derniereMaj?: string;
  decisionRendue?: string;
  [cle: string]: string | undefined;
}

export interface BanqueDossier {
  id: string;
  nom?: string;
  sponsor?: string;
  montant?: number;
  projectType?: string;
  statut?: BanqueDossierStatut;
  reference?: string;
  label?: string;
  dates?: BanqueDossierDates;
  tags?: BanqueTag[];
  /** Champs historiques (origination, analyse, garanties, documents, comite, decision, operation…). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [cle: string]: any;
}

// ── Risques ─────────────────────────────────────────────────────

export interface RiskItem {
  id?: string;
  category?: string;
  label: string;
  level?: RiskLevel | string;
  description?: string;
  source?: string;
}

export interface RiskSubscore {
  key: string;
  label: string;
  score: number;
}

export interface BanqueRiskAnalysis {
  globalLevel?: RiskLevel | string;
  score?: number;
  items?: RiskItem[];
  subscores?: RiskSubscore[];
  lastComputedAt?: string;
  updatedAt?: string;
}

// ── Documents ───────────────────────────────────────────────────

export interface DocumentItem {
  id: string;
  type: string;
  nom?: string;
  statut?: string;
  dateReception?: string;
  url?: string;
  commentaire?: string;
}

export interface BanqueDocuments {
  required?: string[];
  list?: DocumentItem[];
  missing?: string[];
  updatedAt?: string;
}

// ── Garanties ───────────────────────────────────────────────────

export interface GuaranteeItem {
  id: string;
  label: string;
  type: string;
  statut?: "demandee" | "obtenue" | "refusee" | string;
  valeurEstimee?: number;
}

export interface BanqueGuarantees {
  requested?: GuaranteeItem[];
  obtained?: GuaranteeItem[];
  gaps?: string[];
  updatedAt?: string;
}

// ── Comité ──────────────────────────────────────────────────────

export interface CommitteeCondition {
  id?: string;
  label: string;
  levee?: boolean;
}

export interface BanqueCommittee {
  decision?: CommitteeDecision;
  tone?: CommitteeTone;
  conditions?: CommitteeCondition[];
  note?: string;
  updatedAt?: string;
}

// ── SmartScore ──────────────────────────────────────────────────

export interface SmartScoreSubscore {
  key: string;
  label: string;
  score: number;
  weight?: number;
}

export interface ScorePenalty {
  key: string;
  label: string;
  points: number;
}

export interface BanqueSmartScore {
  score?: number;
  grade?: string;
  subscores?: SmartScoreSubscore[];
  penalties?: ScorePenalty[];
  updatedAt?: string;
}

// ── Marché ──────────────────────────────────────────────────────

export interface BanqueMarketData {
  pricePerSqm?: number;
  transactionsCount?: number;
  sources?: string[];
  updatedAt?: string;
  [cle: string]: unknown;
}

// ── Suivi ───────────────────────────────────────────────────────

export interface MonitoringAlert {
  id: string;
  dossierId: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  ruleKey?: string;
  createdAt: string;
  updatedAt?: string;
  acknowledgedAt?: string;
}

export interface MonitoringRule {
  key: string;
  label?: string;
  enabled: boolean;
  threshold?: number;
}

export interface BanqueMonitoring {
  alerts: MonitoringAlert[];
  rulesConfig: MonitoringRule[];
  lastRunAt?: string;
  updatedAt: string;
}

// ── Snapshot ────────────────────────────────────────────────────

export interface BanqueSnapshot {
  version: string;
  updatedAt: string;
  dossier?: BanqueDossier;
  activeDossierId?: string;
  riskAnalysis?: BanqueRiskAnalysis;
  guarantees?: BanqueGuarantees;
  documents?: BanqueDocuments;
  committee?: BanqueCommittee;
  monitoring?: BanqueMonitoring;
  smartScore?: BanqueSmartScore;
  market?: BanqueMarketData;
  /** BANQUE-ESPACE-1 : dossiers rangés (non actifs), par id, avec leurs modules. */
  classeur?: Record<string, BanqueDossierRange>;
  /** Journal lu par AnalysePage (5 derniers) ; rien ne l'écrit dans ce store. */
  events?: BanqueEvent[];
}

export interface BanqueEvent {
  id?: string;
  type?: string;
  message?: string;
  timestamp?: string;
  createdAt?: string;
}

/** Dossier non actif rangé dans le classeur, avec ses modules. */
export interface BanqueDossierRange {
  dossier: BanqueDossier;
  riskAnalysis?: BanqueRiskAnalysis;
  guarantees?: BanqueGuarantees;
  documents?: BanqueDocuments;
  committee?: BanqueCommittee;
  monitoring?: BanqueMonitoring;
  smartScore?: BanqueSmartScore;
  market?: BanqueMarketData;
}

/** Modules du snapshot patchables par clé (patchModule / clearModule / readModule). */
export type BanqueModuleKey =
  | "riskAnalysis"
  | "guarantees"
  | "documents"
  | "committee"
  | "monitoring"
  | "smartScore"
  | "market";
