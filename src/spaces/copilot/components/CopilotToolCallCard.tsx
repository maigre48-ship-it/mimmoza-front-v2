// src/spaces/copilot/components/CopilotToolCallCard.tsx
import { AlertTriangle, Check, Info, Loader2, Wrench } from 'lucide-react';
import type { ActiveToolCall } from '../types/copilot.types';
import { COPILOT_THEME as T } from './copilotTheme';
// BIM-17 : étapes de l'agent (commande au Studio, attente, état du projet) affichées en clair.
import { libelleOutil, libelleStatutOutilInconnu } from '../lib/libellesOutils';

function readWebSources(output: unknown): { title: string; url: string }[] {
  if (!output || typeof output !== 'object') return [];
  const raw = (output as Record<string, unknown>).sources;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object' || typeof item.url !== 'string') return [];
    try {
      const url = new URL(item.url);
      if (!['http:', 'https:'].includes(url.protocol)) return [];
      return [{ url: url.href, title: typeof item.title === 'string' && item.title.trim() ? item.title : url.hostname }];
    } catch { return []; }
  });
}

// UX-IMAGES-1 (03/12) : libellés de TOUS les outils et repli français (jamais le nom interne) — lib/libellesOutils.ts.

// Le libellé doit distinguer TROIS situations que l'ancien vocabulaire
// confondait — « Non disponible » pour not_found, « Indisponible » pour error :
// deux mots quasi identiques pour des cas opposés.
//
//   • not_found  : l'outil a parfaitement fonctionné et la réponse est « zéro ».
//                  « Aucune veille active » est une INFORMATION, pas une panne.
//                  L'afficher comme une indisponibilité faisait douter de la
//                  réponse alors qu'elle était juste — et poussait à redemander.
//   • error      : l'outil a échoué. Là, il y a bien quelque chose de cassé.
//   • not_configured : l'outil n'est pas raccordé sur cet environnement.
function statusVisual(status: string) {
  if (status === 'running')
    return { icon: Loader2,        color: T.accent,               spin: true,  text: 'En cours…'      };
  if (status === 'success')
    return { icon: Check,          color: 'rgb(74 222 128)',       spin: false, text: 'Terminé'        };
  if (status === 'not_configured')
    return { icon: Info,           color: 'rgb(148 163 184)',      spin: false, text: 'Non connecté'   };
  if (status === 'not_found')
    // Coche, pas icône d'information : la recherche a abouti.
    return { icon: Check,          color: 'rgb(148 163 184)',      spin: false, text: 'Aucun résultat' };
  if (status === 'error')
    return { icon: AlertTriangle,  color: 'rgb(251 191 36)',       spin: false, text: 'Échec'          };
  // fallback
  return   { icon: Info,           color: 'rgb(148 163 184)',      spin: false, text: libelleStatutOutilInconnu(status) };
}

export function CopilotToolCallCard({ call }: { call: ActiveToolCall }) {
  const v = statusVisual(call.status);
  const isWeb = call.name === 'web_search' || call.name === 'web_fetch';
  const isFetch = call.name === 'web_fetch';
  const sources = isWeb ? readWebSources(call.output) : [];
  const webError = isWeb && call.status === 'error';
  const errorText = call.error === 'max_uses_exceeded' ? 'Limite de consultations atteinte.'
    : call.error === 'too_many_requests' ? 'Service temporairement saturé.'
    : isFetch ? 'Cette page n’a pas pu être lue. Les sources déjà trouvées par la recherche restent disponibles ; leur contenu intégral n’est pas confirmé par cette lecture.'
    : 'Cet appel de recherche n’a pas abouti. Les autres recherches et les outils métier conservent leurs résultats.';
  const Icon = v.icon;
  const label = libelleOutil(call.name, call.input, call.output);

  return (
    <div>
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '7px 11px', margin: '4px 0', borderRadius: 10,
      background: 'rgb(255 255 255 / 0.03)', border: `1px solid ${T.borderSoft}`,
      fontSize: 12.5, color: T.textMuted,
    }}>
      <Wrench size={13} color={T.textMuted} style={{ opacity: 0.6 }} />
      <span style={{ color: T.text, fontWeight: 600 }}>{label}</span>
      <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, color: v.color }}>
        <Icon size={13} style={v.spin ? { animation: 'copilot-spin 1s linear infinite' } : undefined} />
        {webError ? (isFetch ? 'Vérification partielle' : 'Recherche indisponible') : v.text}
        {call.durationMs
          ? <span style={{ opacity: 0.5, fontSize: 11 }}>· {(call.durationMs / 1000).toFixed(1)}s</span>
          : null}
      </span>
    </div>
    {webError && <p role="status" style={{ margin: '4px 11px 8px', fontSize: 12, color: T.textMuted }}>{errorText}</p>}
    {sources.length > 0 && <div style={{ margin: '4px 11px 8px', fontSize: 12, color: T.textMuted }}>
      {isFetch ? 'Page lue :' : 'Sources trouvées :'}{' '}
      {sources.filter((source) => /^https?:\/\//i.test(source.url)).map((source, index) => <span key={source.url}>
        {index > 0 ? ' · ' : ''}<a href={source.url} target="_blank" rel="noopener noreferrer" style={{ color: T.accent }}>{source.title}</a>
      </span>)}
    </div>}
    </div>
  );
}

/** Une page inaccessible ne doit pas masquer le résultat global des recherches. */
export function CopilotWebResearchCard({ calls }: { calls: ActiveToolCall[] }) {
  const running = calls.some((call) => call.status === 'running');
  const sources = new Map<string, string>();
  for (const call of calls) {
    if (call.status !== 'success') continue;
    for (const source of readWebSources(call.output)) {
      if (/^https?:\/\//i.test(source.url)) sources.set(source.url, source.title);
    }
  }
  const hasResults = sources.size > 0;
  const partial = calls.some((call) => call.status === 'error');
  const successful = calls.some((call) => call.status === 'success');
  const Icon = running ? Loader2 : hasResults || successful ? Check : Info;
  const status = running ? (hasResults ? 'Sources trouvées · vérification en cours' : 'En cours…')
    : hasResults ? 'Sources trouvées' : successful ? 'Aucun résultat' : 'Recherche indisponible';

  return <div style={{ padding: '10px 11px', margin: '4px 0', borderRadius: 10,
    border: `1px solid ${T.borderSoft}`, background: 'rgb(255 255 255 / 0.03)', fontSize: 12.5, color: T.textMuted }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <span style={{ color: T.text, fontWeight: 600 }}>Recherche sur Internet</span>
      <span role="status" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5,
        color: running ? T.accent : hasResults ? 'rgb(74 222 128)' : T.textMuted }}>
        <Icon size={13} style={running ? { animation: 'copilot-spin 1s linear infinite' } : undefined} />{status}
      </span>
    </div>
    {hasResults && <div style={{ marginTop: 7 }}>
      {[...sources].map(([url, title], index) => <span key={url}>
        {index > 0 ? ' · ' : ''}<a href={url} target="_blank" rel="noopener noreferrer" style={{ color: T.accent }}>{title}</a>
      </span>)}
    </div>}
    {!running && partial && hasResults && <p style={{ margin: '7px 0 0' }}>
      Vérification partielle : certaines consultations n’ont pas abouti. Les sources trouvées restent disponibles ; tous les documents n’ont pas pu être vérifiés intégralement.
    </p>}
    <details style={{ marginTop: 7 }}>
      <summary style={{ cursor: 'pointer' }}>Détail des consultations</summary>
      {calls.map((call) => <CopilotToolCallCard key={call.id} call={call} />)}
    </details>
  </div>;
}
