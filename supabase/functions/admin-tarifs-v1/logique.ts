// supabase/functions/admin-tarifs-v1/logique.ts
// =============================================================================
// TARIFS-ADMIN (11/12/2026) — logique de la fonction admin-tarifs-v1, sans Deno ni Supabase (testée sous Node).
// Le « port » donne accès à la base (clé de service) ; index.ts vérifie d'abord que l'appelant est administrateur.
// =============================================================================

import {
  calculerNouvelleGrille, validerChangements, versionCompatible, versionSuivante,
  type DifferencePrix, type LigneServeur,
} from '../_shared/billing/grilleDynamique.ts';
import type { LigneCatalogue } from '../_shared/billing/catalogue.ts';

export class ErreurTarifs extends Error {
  constructor(readonly code: string, message: string, readonly statut = 400) { super(message); }
}

export interface PortTarifs {
  versionActive(): Promise<{ version: string; empreinte: string } | null>;
  versions(): Promise<{ version: string; empreinte: string }[]>;
  lignes(version: string): Promise<LigneServeur[]>;
  publier(p: { version: string; empreinte: string; lignes: LigneCatalogue[]; versionAttendue: string; auteur: string; changements: DifferencePrix[] }): Promise<void>;
  reactiver(p: { version: string; versionAttendue: string; auteur: string }): Promise<void>;
}

export type Reponse =
  | { ok: true; action: 'publier'; version: string; version_precedente: string; differences: DifferencePrix[]; alertes: string[] }
  | { ok: true; action: 'reactiver'; version: string; version_precedente: string };

const texte = (v: unknown, max = 32): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Traite une requête déjà authentifiée (auteur = administrateur vérifié). */
export async function traiter(corps: unknown, auteur: string, port: PortTarifs, maintenant = new Date()): Promise<Reponse> {
  const c = (corps ?? {}) as Record<string, unknown>;
  const action = texte(c['action']);
  const attendue = texte(c['version_attendue']);
  const active = await port.versionActive();
  if (!active) throw new ErreurTarifs('AUCUNE_GRILLE', 'Aucune grille active en base.', 409);
  if (!attendue || attendue !== active.version) {
    throw new ErreurTarifs('GRILLE_CHANGEE', `La grille active est désormais ${active.version} : rechargez la page avant de modifier les prix.`, 409);
  }

  if (action === 'publier') {
    let changements;
    try { changements = validerChangements(c['changements']); } catch (e) { throw new ErreurTarifs('SAISIE', (e as Error).message); }
    const lignesActives = await port.lignes(active.version);
    const existantes = (await port.versions()).map((v) => v.version);
    let nouvelle;
    try {
      nouvelle = calculerNouvelleGrille({ ...active, lignes: lignesActives }, changements, versionSuivante(existantes, maintenant));
    } catch (e) {
      throw new ErreurTarifs('GRILLE', (e as Error).message, 409);
    }
    await port.publier({
      version: nouvelle.version, empreinte: nouvelle.empreinte, lignes: nouvelle.lignes,
      versionAttendue: active.version, auteur, changements: nouvelle.differences,
    });
    return { ok: true, action: 'publier', version: nouvelle.version, version_precedente: active.version, differences: nouvelle.differences, alertes: nouvelle.alertes };
  }

  if (action === 'reactiver') {
    const cible = texte(c['version']);
    const v = (await port.versions()).find((x) => x.version === cible);
    if (!v) throw new ErreurTarifs('VERSION_INCONNUE', `Grille ${cible || '?'} introuvable.`, 404);
    if (v.version === active.version) throw new ErreurTarifs('DEJA_ACTIVE', `La grille ${cible} est déjà active.`);
    const r = versionCompatible(v.version, v.empreinte, await port.lignes(v.version));
    if (!r.ok) {
      throw new ErreurTarifs('INCOMPATIBLE', `La grille ${cible} ne correspond plus au code déployé (modules ou packs différents) : elle ne peut pas être réactivée.`, 409);
    }
    await port.reactiver({ version: v.version, versionAttendue: active.version, auteur });
    return { ok: true, action: 'reactiver', version: v.version, version_precedente: active.version };
  }

  throw new ErreurTarifs('ACTION', 'Action inconnue (publier ou reactiver).');
}
