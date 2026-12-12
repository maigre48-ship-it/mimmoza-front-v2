// src/spaces/copilot/agent/suiviModules/CarteSuiviModules.tsx
// MISSION-CHAT-1 (manque 1) — carte « Suivi des modules » du détail d'une mission à la carte : chaque module commandé,
// son état (livré, en cours, attend votre réponse, non livré — remboursé), le forfait et le montant rendu.
// Affichée seulement si VITE_MISSION_SUIVI_MODULES=actif (voir suiviModulesLogique.ts).
// MISSION-CHAT-3 : « Non livré — remboursé » en pastille neutre à part ; « Attend votre réponse » mène à la question ;
// codes internes (M01…) discrets, après le libellé.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { JETON_VALEUR_EUR, MODULES_MISSION } from '@/lib/billing/mission';
import { formatEuros } from '../agentLogique';
import { aideReponse, CLASSE_BLOC_QUESTION, codeDiscret, construireSuivi, type TonModule } from './suiviModulesLogique';
import { lireModulesMission } from './suiviModulesApi';

const PASTILLE: Readonly<Record<TonModule, string>> = { ok: 'succes', attente: 'attente', neutre: 'neutre', alerte: 'alerte', rembourse: 'rembourse' };
// MISSION-CHAT-3 : texte réservé aux lecteurs d'écran (« , code » avant le code interne du module).
const LECTEUR_SEUL: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };

/** Bloc de question de la mission (formulaire ou champ de réponse), frère de la carte dans le panneau ; null s'il n'y en a pas. */
function blocQuestion(carte: HTMLElement | null): HTMLElement | null {
  for (let e = carte?.nextElementSibling ?? null; e; e = e.nextElementSibling) {
    if (e instanceof HTMLElement && e.classList.contains(CLASSE_BLOC_QUESTION)) return e;
  }
  return null;
}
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
  // MISSION-CHAT-3 : « Attend votre réponse » mène à la question, affichée plus bas dans le même panneau.
  const carte = useRef<HTMLElement | null>(null);
  const [blocPresent, setBlocPresent] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setBlocPresent(blocQuestion(carte.current) !== null); }, [brutes, relecture]);
  const allerRepondre = useCallback(() => {
    const bloc = blocQuestion(carte.current);
    if (!bloc) { setBlocPresent(false); return; }
    const doux = typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bloc.scrollIntoView({ behavior: doux ? 'smooth' : 'auto', block: 'center' });
    const champ = bloc.querySelector<HTMLElement>('textarea, input:not([type="hidden"]), select, button');
    if (champ) champ.focus({ preventScroll: true });
    else { bloc.setAttribute('tabindex', '-1'); bloc.focus({ preventScroll: true }); }
  }, []);
  const aide = aideReponse(blocPresent);

  if (erreur) return <p className="mzag-alerte" role="alert">{erreur}</p>;
  if (!brutes || suivi.modules.length === 0) return null;
  return (
    <section className="mzag-carte" aria-label="Suivi des modules" ref={carte}>
      <span className="mzag-sur">Suivi des modules</span>
      {suivi.resume && <p className="mzag-petit" style={{ margin: '6px 0 10px' }}>{suivi.resume}</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {suivi.modules.map((m) => (
          <li key={m.code}>
            <div className="mzag-item__haut">
              <span>
                <strong>{m.libelle}</strong>{m.quantite > 1 ? ` × ${m.quantite}` : ''}
                {codeDiscret(m) && (
                  <span className="mzag-suivi__code" title="Code interne du module"><span style={LECTEUR_SEUL}>, code </span>{codeDiscret(m)}</span>
                )}
                {m.ajouteParDependance ? <span className="mzag-petit"> (ajouté : nécessaire à un autre module)</span> : null}
              </span>
              <span className={`mzag-pastille mzag-pastille--${PASTILLE[m.ton]}`}>{m.libelleEtat}</span>
            </div>
            <span className="mzag-petit">
              Forfait {euros(m.prixJetons)}{m.jetonsRembourses > 0 ? ` · ${euros(m.jetonsRembourses)} rendus` : ''}
              {m.raison ? ` · ${m.raison}` : ''}
            </span>
            {m.etat === 'attend_vous' && (aide.bouton
              ? <div style={{ marginTop: 6 }}><button type="button" className="mzag-btn mzag-btn--petit" onClick={allerRepondre} aria-label={`${aide.bouton} — ${m.libelle}`}>{aide.bouton} ↓</button></div>
              : <p className="mzag-petit" style={{ margin: '4px 0 0', color: 'var(--ag-texte)' }}>{aide.texte}</p>)}
          </li>
        ))}
      </ul>
      {suivi.lignesIllisibles > 0 && <p className="mzag-petit" style={{ margin: '8px 0 0' }}>{suivi.lignesIllisibles} ligne(s) de suivi illisible(s), non affichée(s).</p>}
    </section>
  );
}
