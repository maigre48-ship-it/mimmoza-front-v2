// src/spaces/copilot/agent/suiviModules/CarteSuiviModules.tsx
// MISSION-CHAT-1 (manque 1) — carte « Suivi des modules » du détail d'une mission à la carte : chaque module commandé,
// son état (livré, en cours, attend votre réponse, non livré — remboursé), le forfait et le montant rendu.
// Affichée seulement si VITE_MISSION_SUIVI_MODULES=actif (voir suiviModulesLogique.ts).
import { useEffect, useMemo, useState } from 'react';
import { JETON_VALEUR_EUR, MODULES_MISSION } from '@/lib/billing/mission';
import { formatEuros } from '../agentLogique';
import { construireSuivi, type TonModule } from './suiviModulesLogique';
import { lireModulesMission } from './suiviModulesApi';

const PASTILLE: Readonly<Record<TonModule, string>> = { ok: 'succes', attente: 'attente', neutre: 'neutre', alerte: 'alerte' };
const LIBELLES: Readonly<Record<string, string>> = Object.fromEntries(MODULES_MISSION.map((m) => [m.code, m.libelle]));
const euros = (j: number) => formatEuros(j, JETON_VALEUR_EUR);

/** `relecture` : change à chaque relecture de la mission (maj_le) → les lignes sont relues en même temps. */
export function CarteSuiviModules({ missionId, relecture }: { missionId: string; relecture: string | null }) {
  const [brutes, setBrutes] = useState<unknown[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    lireModulesMission(missionId)
      .then((l) => { if (vivant) { setBrutes(l); setErreur(null); } })
      .catch((e: unknown) => { if (vivant) setErreur(e instanceof Error ? e.message : 'Lecture impossible.'); });
    return () => { vivant = false; };
  }, [missionId, relecture]);
  const suivi = useMemo(() => construireSuivi(brutes, LIBELLES, euros), [brutes]);

  if (erreur) return <p className="mzag-alerte" role="alert">{erreur}</p>;
  if (!brutes || suivi.modules.length === 0) return null;
  return (
    <section className="mzag-carte" aria-label="Suivi des modules">
      <span className="mzag-sur">Suivi des modules</span>
      {suivi.resume && <p className="mzag-petit" style={{ margin: '6px 0 10px' }}>{suivi.resume}</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {suivi.modules.map((m) => (
          <li key={m.code}>
            <div className="mzag-item__haut">
              <span>
                <strong>{m.code}</strong> · {m.libelle}{m.quantite > 1 ? ` × ${m.quantite}` : ''}
                {m.ajouteParDependance ? <span className="mzag-petit"> (ajouté : nécessaire à un autre module)</span> : null}
              </span>
              <span className={`mzag-pastille mzag-pastille--${PASTILLE[m.ton]}`}>{m.libelleEtat}</span>
            </div>
            <span className="mzag-petit">
              Forfait {euros(m.prixJetons)}{m.jetonsRembourses > 0 ? ` · ${euros(m.jetonsRembourses)} rendus` : ''}
              {m.raison ? ` · ${m.raison}` : ''}
            </span>
          </li>
        ))}
      </ul>
      {suivi.lignesIllisibles > 0 && <p className="mzag-petit" style={{ margin: '8px 0 0' }}>{suivi.lignesIllisibles} ligne(s) de suivi illisible(s), non affichée(s).</p>}
    </section>
  );
}
