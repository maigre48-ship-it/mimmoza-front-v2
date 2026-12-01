// src/spaces/copilot/lib/etapesAgent.ts
// BIM-17 (30/11/2026) — progression visible de l'agent Mimmo dans le chat : chaque appel d'outil d'agent s'affiche comme
// une ÉTAPE lisible (« Studio : Chiffrer les travaux — 2/4 chiffrer en DPGF », « Lecture de l'état du projet »…).
// Module PUR (testé par node --test).

export const OUTILS_AGENT_BIM17 = ['studio_catalogue', 'studio_commande', 'studio_attendre', 'projet_etat'] as const;

const LIBELLES: Readonly<Record<string, string>> = {
  studio_catalogue: 'Recherche d’une commande du Studio',
  studio_commande: 'Commande au Studio',
  studio_attendre: 'Attente du compte rendu du Studio',
  projet_etat: 'Lecture de l’état du projet',
};

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);

/** Libellé d'étape d'un appel d'outil d'agent, ou null (autre outil : libellé habituel). */
export function libelleEtapeAgent(nom: string, entree: unknown, sortie?: unknown): string | null {
  const base = LIBELLES[nom];
  if (!base) return null;
  const e = objet(entree);
  if (nom === 'studio_commande') {
    const d = objet(objet(sortie).data);
    const quoi = texte(d.libelle, 80) ?? texte(e.commande, 60);
    const etape = texte(e.etape_du_plan, 120);
    return [`Studio : ${quoi ?? 'commande'}`, etape].filter(Boolean).join(' — ');
  }
  if (nom === 'projet_etat') {
    const s = Array.isArray(e.sections) ? (e.sections as unknown[]).filter((x) => typeof x === 'string').join(', ') : '';
    return s ? `${base} (${s})` : base;
  }
  if (nom === 'studio_catalogue') {
    const q = texte(e.recherche, 60) ?? texte(e.id, 60) ?? texte(e.domaine, 30);
    return q ? `${base} : « ${q} »` : base;
  }
  if (nom === 'studio_attendre') {
    const st = texte(objet(objet(sortie).data).statut, 20);
    return st === 'en_attente' ? `${base} — pas encore de réponse (Studio fermé ou calcul long)` : base;
  }
  return base;
}
