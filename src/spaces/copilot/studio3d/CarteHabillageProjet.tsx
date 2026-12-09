// src/spaces/copilot/studio3d/CarteHabillageProjet.tsx
// =============================================================================
// VIS-57 — carte « Habiller le projet » : étape proposée par Mimmo AVANT un film, une image ou une visite 360° lancés
// depuis le chat. Trois thèmes (matières, déco des pièces, extérieurs et végétation) ; pour chacun :
//   · « Ouvrir … dans le Studio » : la page dédiée du Studio, par le pont du parcours (ouvrirLeStudio) ;
//     puis « Valider mes choix » une fois revenu (l'aménagement extérieur placé est relu dans le stockage partagé) ;
//   · « Laisser Mimmo choisir » : thème délégué (et, pour la déco et les extérieurs, commande du Studio
//     interieur-decorer / exterieur-mimmo-plante envoyée par le pont VIS-45).
// Chaque choix est une trace `copilot_action_runs` (aucun jeton, aucun message du chat) relue par le serveur.
// Le lancement n'est possible que lorsque CHAQUE thème est choisi ou délégué (garde du serveur et boutons grisés).
// Logique : src/lib/studio/habillageProjet.ts.
// VIS-71 — thème Matières : les 7 styles de façade du kit VIS-65 (un bouton par style ; le clic choisit le thème avec ce
// style). « Laisser Mimmo choisir » n'écrit aucun style : le Studio garde le style sobre (ou celui du dessin).
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { useCopilotStore } from '../store/copilotStore';
import type { ActionRun } from '../types/copilot.types';
import {
  DEFINITIONS_THEMES, habillageAvecDefauts, habillageComplet, habillageDesTraces, lireAmenagementPartage, messageHabillageTermine, paramsTraceHabillage,
  rappelHabillage, resumeAmenagement, THEMES_HABILLAGE, type HabillageProjet, type ModeTheme, type ThemeHabillage, type TypeRenduHabillage,
} from '@/lib/studio/habillageProjet';
import { dernierMessagePersiste, envoyerCommandeStudio } from './pontCommandesSite';
import { ouvrirLeStudio } from './CarteCommandeStudio';
import { projetIdChat } from './projetChat';
import { briefCourant, recapitulatif } from './briefCreatif';
import { libelleStyleFacade, STYLES_FACADE_KIT, styleFacadeKit } from '@/lib/studio/styleFacade';
import { getActiveStudyId } from '@/spaces/promoteur/shared/promoteurSnapshot.store';
import { estDessinMaison, estProjetPromoteur, paramsTraceUsageMaison, USAGES_MAISON, usageChoisiDesTraces, usageMaisonRetenu, type UsageMaison } from './usageMaisonStudio';
import { projetDeLaConversation, type DessinEnVigueur } from './chargeVoirEn3D';
import { chargerProjetEnVigueur, EVENEMENT_PREPARATION_BASE } from './preparationBase';
import './CarteHabillageProjet.css';

/**
 * FACADE-PMR-4 — dessin en vigueur de la conversation, lu comme `voirEn3D` (`projetDeLaConversation` : base, sinon
 * mémoire du chat). La base est relue une fois par conversation ; l'écran se remet à jour à son retour et à chaque
 * événement de préparation (les messages du chat, lus par la carte, la remettent aussi à jour).
 */
function useDessinDeLaConversation(conversationId: string | null): DessinEnVigueur | null {
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!conversationId) return;
    let vivant = true;
    void chargerProjetEnVigueur(conversationId).then(() => { if (vivant) setTic((t) => t + 1); }).catch(() => undefined);
    const maj = (e: Event) => { if ((e as CustomEvent<string>).detail === conversationId) setTic((t) => t + 1); };
    window.addEventListener(EVENEMENT_PREPARATION_BASE, maj);
    return () => { vivant = false; window.removeEventListener(EVENEMENT_PREPARATION_BASE, maj); };
  }, [conversationId]);
  try { return conversationId ? projetDeLaConversation(conversationId) : null; } catch { return null; }
}

/** Habillage de la conversation courante, d'après les traces relues (rechargement compris). */
export function useHabillageProjet(): HabillageProjet {
  const runs = useCopilotStore((s) => s.actionRuns);
  return useMemo(() => habillageDesTraces(runs.map((r) => r.params)), [runs]);
}

/**
 * UX-IMAGES-1 — « Mimmo choisit » par défaut : délègue d'un coup les thèmes non choisis, EXACTEMENT comme le bouton
 * « Laisser Mimmo choisir » (trace de la conversation relue par le serveur + commande du Studio pour la déco et les
 * extérieurs). Renvoie false si aucun message n'est encore rangé dans la conversation (rien n'est alors tracé).
 */
export function useDeleguerParDefaut(messageId: string): (themes: readonly ThemeHabillage[]) => boolean {
  const conversationId = useCopilotStore((s) => s.currentConversationId);
  const messages = useCopilotStore((s) => s.messages);
  const remember = useCopilotStore((s) => s.rememberActionRun);
  return (themes) => {
    const attache = !messageId.startsWith('local-') ? messageId : dernierMessagePersiste(messages as never);
    if (!attache || !themes.length) return false;
    const le = new Date().toISOString();
    for (const theme of themes) {
      remember({
        messageId: attache, actionKind: 'run_step', outcome: 'done', decidedBy: 'user', createdAt: le,
        message: `${DEFINITIONS_THEMES[theme].titre} : Mimmo choisit (par défaut)`,
        params: paramsTraceHabillage(theme, 'delegue', { resume: null, le }),
      });
      const c = DEFINITIONS_THEMES[theme].commandeMimmo;
      if (c && conversationId) {
        void envoyerCommandeStudio({
          projetId: projetIdChat(conversationId), conversationId, messageId: attache, appelId: `habillage-${theme}-${attache}`,
          libelle: c.libelle, commande: { id: c.id, params: c.params },
        });
      }
    }
    return true;
  };
}

interface Props {
  /** Message qui porte la carte (les traces s'y rattachent ; id local → dernier message persisté). */
  messageId: string;
  type: TypeRenduHabillage;
  /** Image, visite : une fois tout choisi, UN message relance le devis. Absent (film) : la carte de scénario lance. */
  onSend?: (texte: string) => void;
  /** Dans la carte de scénario : titre discret, sans bouton de suite. */
  integree?: boolean;
}

export function CarteHabillageProjet({ messageId, type, onSend, integree }: Props) {
  const conversationId = useCopilotStore((s) => s.currentConversationId);
  const messages = useCopilotStore((s) => s.messages);
  const remember = useCopilotStore((s) => s.rememberActionRun);
  const h = useHabillageProjet();
  // FACADE-PMR-3 (décision d'Albé du 07/12/2026) — usage de la maison : choisi (trace), sinon « vente ou location » par
  // défaut pour un projet de promoteur, sinon inconnu. Envoyé au Studio avec le dessin (MimmozIAPage › voirEn3D).
  const runs = useCopilotStore((s) => s.actionRuns);
  const usageChoisi = useMemo(() => usageChoisiDesTraces(runs), [runs]);
  let stockage: Storage | null = null;
  try { stockage = localStorage; } catch { stockage = null; }
  const usage = usageMaisonRetenu(usageChoisi, estProjetPromoteur(conversationId, getActiveStudyId(), stockage));
  // FACADE-PMR-4 (décision d'Albé du 07/12/2026) — le choix n'est montré que si le dessin est une MAISON (modèle
  // `type: 'maison'`) ; collectif, autre bâtiment ou aucun dessin connu : masqué (et rien n'est envoyé au Studio).
  const dessin = useDessinDeLaConversation(conversationId);
  const choixUsageVisible = estDessinMaison(dessin?.modele);
  const [ouverts, setOuverts] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
  const [modifie, setModifie] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
  const [note, setNote] = useState<string | null>(null);
  const [suiteEnvoyee, setSuiteEnvoyee] = useState(false);
  const complet = habillageComplet(h);
  const rappel = rappelHabillage(h);
  // UX-IMAGES-1 : un thème non choisi = « Mimmo choisit » par défaut (montré tel quel, modifiable, jamais bloquant).
  const parDefaut = habillageAvecDefauts(h, '').parDefaut;
  const deleguerParDefaut = useDeleguerParDefaut(messageId);

  const attache = !messageId.startsWith('local-') ? messageId : dernierMessagePersiste(messages as never);

  const tracer = (theme: ThemeHabillage, mode: ModeTheme, resume: string | null, amenagement: Record<string, unknown> | null = null, styleFacade: string | null = null) => {
    if (!attache) { setNote('Envoyez d’abord un message à Mimmo : le choix se range dans la conversation.'); return false; }
    const le = new Date().toISOString();
    const run: ActionRun = {
      messageId: attache, actionKind: 'run_step', outcome: 'done', decidedBy: 'user', createdAt: le,
      message: `${DEFINITIONS_THEMES[theme].titre} : ${mode === 'delegue' ? 'Mimmo choisit' : 'choisi dans le Studio'}`,
      params: paramsTraceHabillage(theme, mode, { resume, amenagement, le, styleFacade }),
    };
    remember(run);
    setModifie((m) => ({ ...m, [theme]: false }));
    return true;
  };

  const ouvrir = (theme: ThemeHabillage) => {
    const d = DEFINITIONS_THEMES[theme].studio;
    setNote(null);
    ouvrirLeStudio(d.etape, d.sous, (m) => setNote(m));
    setOuverts((o) => ({ ...o, [theme]: true }));
  };

  const valider = (theme: ThemeHabillage) => {
    if (theme === 'exterieur') {
      let s: Storage | null = null;
      try { s = localStorage; } catch { s = null; }
      const lu = conversationId ? lireAmenagementPartage(s, projetIdChat(conversationId)) : null;
      if (!lu) setNote('Le Studio n’a transmis aucun élément placé pour ce projet : le jardin sera composé automatiquement au rendu. Placez vos plantations dans Aménagement › Extérieurs, puis validez à nouveau.');
      tracer('exterieur', 'choisi', lu ? resumeAmenagement(lu.amenagement) : null, lu?.amenagement ?? null);
      return;
    }
    const brief = theme === 'matieres' ? briefCourant(messages as never) : null;
    // VIS-71 : le style de façade déjà choisi est gardé quand les matières sont validées après le Studio.
    const style = theme === 'matieres' ? h.styleFacade?.id ?? null : null;
    tracer(theme, 'choisi', theme === 'matieres'
      ? `${style ? `style de façade « ${libelleStyleFacade(style)} » ; ` : ''}${brief ? `${recapitulatif(brief)} ; ` : ''}façade, toiture et sols réglés dans Bâtiment › Matériaux`.slice(0, 300)
      : 'déco posée pièce par pièce dans l’onglet Déco', null, style);
  };

  /** VIS-71 — un clic sur un style = thème Matières choisi avec ce style de façade (rien n'est lancé ni débité). */
  const choisirStyle = (id: string) => {
    if (!styleFacadeKit(id)) return;
    tracer('matieres', 'choisi', `style de façade « ${libelleStyleFacade(id)} »`, null, id);
  };

  /** FACADE-PMR-3 — un clic sur un usage = trace de la conversation (rien n'est lancé ni débité ; le serveur l'ignore). */
  const choisirUsage = (u: UsageMaison) => {
    if (!attache) { setNote('Envoyez d’abord un message à Mimmo : le choix se range dans la conversation.'); return; }
    const le = new Date().toISOString();
    remember({
      messageId: attache, actionKind: 'run_step', outcome: 'done', decidedBy: 'user', createdAt: le,
      message: `Usage de la maison : ${USAGES_MAISON.find((x) => x.id === u)!.libelle.toLowerCase()}`,
      params: paramsTraceUsageMaison(u, le),
    });
  };

  const deleguer = (theme: ThemeHabillage) => {
    if (!tracer(theme, 'delegue', null)) return;
    const c = DEFINITIONS_THEMES[theme].commandeMimmo;
    if (c && conversationId) {
      void envoyerCommandeStudio({
        projetId: projetIdChat(conversationId), conversationId, messageId: attache, appelId: `habillage-${theme}-${attache ?? 'local'}`,
        libelle: c.libelle, commande: { id: c.id, params: c.params },
      });
    }
  };

  const suite = () => {
    if (!onSend || suiteEnvoyee) return;
    // UX-IMAGES-1 : les thèmes non choisis partent en « Mimmo choisit » (traces écrites avant le message : le serveur les relit).
    if (!complet && !deleguerParDefaut(parDefaut)) { setNote('Envoyez d’abord un message à Mimmo : le choix se range dans la conversation.'); return; }
    setSuiteEnvoyee(true);
    onSend(messageHabillageTermine(type));
  };

  return (
    <section className={`mz-hab${integree ? ' is-integree' : ''}`} aria-label="Habiller le projet">
      <div className="mz-hab__tete">
        <strong>{integree ? 'Habillage du projet' : 'Habiller le projet'}</strong>
        <span className={`mz-hab__etat${complet ? ' is-ok' : ''}`}>{complet ? 'Tout est choisi' : `${THEMES_HABILLAGE.filter((t) => h.themes[t]).length} / 3 choisis · le reste : Mimmo`}</span>
      </div>
      {!integree && <p className="mz-hab__sous">Mimmo choisit par défaut ; modifiez un thème dans le Studio si vous le souhaitez. Rien n’est débité ici.</p>}
      <ul className="mz-hab__themes">
        {THEMES_HABILLAGE.map((t, i) => {
          const d = DEFINITIONS_THEMES[t];
          const c = h.themes[t];
          const enEdition = !c || modifie[t];
          return (
            <li key={t} className={`mz-hab__theme${c ? ' is-fait' : ''}`}>
              <div className="mz-hab__ligne">
                <span className="mz-hab__titre">{d.titre}</span>
                {c && <span className={`mz-hab__pastille${c.mode === 'delegue' ? ' is-delegue' : ''}`}>{c.mode === 'delegue' ? 'Mimmo choisit' : `${d.choisi.charAt(0).toUpperCase()}${d.choisi.slice(1)}`}</span>}
                {!c && <span className="mz-hab__pastille is-delegue">Mimmo choisit (par défaut)</span>}
              </div>
              <p className="mz-hab__detail">{c ? rappel[i]!.replace(`${d.titre} : `, '') : d.detail}</p>
              <div className="mz-hab__actions">
                {enEdition ? <>
                  <button type="button" className={`mz-hab__btn${ouverts[t] ? ' is-actif' : ''}`} onClick={() => ouvrir(t)}>Ouvrir {d.studio.libelle} dans le Studio</button>
                  {ouverts[t] && <button type="button" className="mz-hab__btn is-principal" onClick={() => valider(t)}>Valider mes choix</button>}
                  <button type="button" className="mz-hab__btn" onClick={() => deleguer(t)}>Laisser Mimmo choisir</button>
                </> : <button type="button" className="mz-hab__btn" onClick={() => setModifie((m) => ({ ...m, [t]: true }))}>Modifier</button>}
              </div>
              {t === 'matieres' && enEdition && (
                <div className="mz-hab__styles" role="group" aria-label="Style de façade">
                  <span className="mz-hab__styles-titre">Style de façade</span>
                  <div className="mz-hab__actions">
                    {STYLES_FACADE_KIT.map((s) => (
                      <button key={s.id} type="button" title={s.description} aria-pressed={h.styleFacade?.id === s.id}
                        className={`mz-hab__btn${h.styleFacade?.id === s.id ? ' is-actif' : ''}`} onClick={() => choisirStyle(s.id)}>
                        {libelleStyleFacade(s.id).charAt(0).toUpperCase()}{libelleStyleFacade(s.id).slice(1)}
                      </button>
                    ))}
                  </div>
                  <span className="mz-hab__styles-note">« Laisser Mimmo choisir » garde le style contemporain sobre (ou celui de votre dessin). Les volumes et les ouvertures ne changent pas.</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {choixUsageVisible && <div className="mz-hab__styles" role="group" aria-label="Usage de la maison">
        <span className="mz-hab__styles-titre">Usage de la maison</span>
        <div className="mz-hab__actions">
          {USAGES_MAISON.map((u) => (
            <button key={u.id} type="button" title={u.description} aria-pressed={usage.usage === u.id}
              className={`mz-hab__btn${usage.usage === u.id ? ' is-actif' : ''}`} onClick={() => choisirUsage(u.id)}>
              {u.libelle}{usage.usage === u.id && usage.source === 'defaut-promoteur' ? ' (par défaut : projet de promoteur)' : ''}
            </button>
          ))}
        </div>
        <span className="mz-hab__styles-note">{usage.source === 'inconnu'
          ? 'Usage non indiqué : le contrôle d’accessibilité d’une maison dira « à vérifier selon l’usage (vente/location : obligatoire) ».'
          : 'Sert au contrôle d’accessibilité d’une maison (unité de vie au niveau d’accès) ; le dessin ne change pas.'}</span>
      </div>}
      {note && <p className="mz-hab__note" role="status">{note}</p>}
      {!integree && onSend && (
        <div className="mz-hab__pied">
          <button type="button" className="mz-hab__btn is-principal" disabled={suiteEnvoyee} onClick={suite}>
            {suiteEnvoyee ? 'Devis demandé…' : 'Continuer : établir le devis'}
          </button>
          {!complet && !suiteEnvoyee && <small className="mz-hab__note">Les thèmes non choisis seront choisis par Mimmo.</small>}
        </div>
      )}
    </section>
  );
}
