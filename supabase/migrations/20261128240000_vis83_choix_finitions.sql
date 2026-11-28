-- =============================================================
-- VIS-83 (28/11/2026) — CONFIGURATEUR ACQUÉREUR : choix de finitions d'un lot (sol, faïence, cuisine, peinture),
-- plus-values et prix avec finitions. À VALIDER PAR ALBÉ AVANT APPLICATION (non appliquée par l'agent VIS-83).
--
-- Projet = conversation Mimmoza (`mzchat-<copilot_conversations.id>`). RLS STRICTE : seul le PROPRIÉTAIRE de la
-- conversation (copilot_conversations.user_id = auth.uid()) lit et écrit ; aucune lecture anonyme ; le rôle service
-- (Edge copilot-chat) peut relire pour citer les choix d'un lot.
--
--   vente_choix_finitions : une ligne par (conversation, empreinte du modèle, lot) : instantané calculé par le Studio
--   (src/core/configurateur/configurateur.ts › ligneChoixFinitions) — choix par poste, lignes de plus-values, totaux.
--   Indépendante de la migration VIS-67 (aucune clé étrangère vers vente_lots, fonction d'horodatage propre).
-- =============================================================

create table if not exists public.vente_choix_finitions (
  conversation_id uuid not null references public.copilot_conversations(id) on delete cascade,
  empreinte_modele text not null check (empreinte_modele ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  lot_id text not null check (lot_id ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- { sol, faience, cuisine, peinture } : identifiants d'options du catalogue (catalogueFinitions.ts).
  choix jsonb not null check (
    jsonb_typeof(choix) = 'object' and pg_column_size(choix) < 2048
    and (choix ?& array['sol', 'faience', 'cuisine', 'peinture'])
    and (choix->>'sol') in ('parquet_chene_clair', 'parquet_fonce', 'carrelage_grand_format')
    and (choix->>'faience') in ('faience_blanche', 'faience_grand_format', 'faience_effet_beton')
    and (choix->>'cuisine') in ('cuisine_blanc_mat', 'cuisine_chene', 'cuisine_anthracite')
    and (choix->>'peinture') in ('peinture_blanc_casse', 'peinture_gris_perle', 'peinture_vert_sauge', 'peinture_gris_profond')
  ),
  -- [{ poste, option, quantite, unite, prix_unitaire_eur, montant_eur }]
  lignes jsonb not null default '[]'::jsonb check (jsonb_typeof(lignes) = 'array' and jsonb_array_length(lignes) <= 12 and pg_column_size(lignes) < 8192),
  plus_values_eur numeric(12, 0) not null default 0 check (plus_values_eur between 0 and 10000000),
  prix_lot_eur numeric(12, 0) check (prix_lot_eur >= 0),
  prix_avec_options_eur numeric(12, 0) check (prix_avec_options_eur >= 0),
  acquereur text check (char_length(acquereur) <= 120),
  -- Fiche signée par l'acquéreur (saisie manuelle du promoteur) ; null tant que la fiche n'est qu'un récapitulatif.
  signe_le timestamptz,
  maj_le timestamptz not null default now(),
  primary key (conversation_id, empreinte_modele, lot_id)
);

alter table public.vente_choix_finitions enable row level security;
alter table public.vente_choix_finitions force row level security;

revoke all on public.vente_choix_finitions from anon;
revoke all on public.vente_choix_finitions from public;
grant select, insert, update, delete on public.vente_choix_finitions to authenticated;

-- Propriétaire de la conversation, et la ligne porte son identifiant (aucune écriture pour le compte d'un autre).
create policy vente_choix_finitions_proprietaire on public.vente_choix_finitions
  for all to authenticated
  using (user_id = (select auth.uid())
         and exists (select 1 from public.copilot_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.copilot_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));

create or replace function public.vente_finitions_touche_maj() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.maj_le := now();
  return new;
end;
$$;

drop trigger if exists vente_choix_finitions_maj on public.vente_choix_finitions;
create trigger vente_choix_finitions_maj before update on public.vente_choix_finitions for each row execute function public.vente_finitions_touche_maj();

comment on table public.vente_choix_finitions is 'VIS-83 — choix de finitions d''un lot (configurateur acquéreur) et plus-values ; RLS : propriétaire de la conversation.';
