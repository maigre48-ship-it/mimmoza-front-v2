-- RLS-PERF-1 — sonde du banc : pour l'utilisateur courant (rôle + request.jwt.claim.sub), et pour CHACUNE des tables
-- de essai_src, relève ce que la RLS laisse faire :
--   lire    : nombre de lignes visibles + empreinte md5 des lignes visibles ;
--   modifier: nombre de lignes modifiées par « update … set <1re colonne> = <1re colonne> » (ou code d'erreur) ;
--   effacer : nombre de lignes supprimées (ou code d'erreur) ;
--   ajouter : empreinte de la liste des 64 lignes source dont l'insertion est acceptée.
-- Tout est annulé (bloc d'exception) : la sonde ne change rien. Deux relevés identiques = mêmes droits.
create or replace function public.essai_sonde() returns table (cle text, val text)
language plpgsql security invoker as $$
declare
  t text;
  c1 text;
  n bigint;
  h text;
  ok text;
  cid tid;
begin
  for t in select c.relname::text from pg_class c where c.relnamespace = 'essai_src'::regnamespace and c.relkind = 'r' order by 1 loop
    select quote_ident(attname) into c1 from pg_attribute where attrelid = format('public.%I', t)::regclass and attnum = 1;

    execute format('select count(*), coalesce(md5(string_agg(x::text, ''|'' order by x::text)), ''-'') from public.%I x', t) into n, h;
    cle := t || ' lire'; val := n || ' ' || h; return next;

    begin
      execute format('update public.%I set %s = %s', t, c1, c1);
      get diagnostics n = row_count;
      raise exception using errcode = 'P0001', message = 'essai_annule';
    exception when others then
      if sqlerrm = 'essai_annule' then val := n::text; else val := 'erreur ' || sqlstate; end if;
    end;
    cle := t || ' modifier'; return next;

    begin
      execute format('delete from public.%I', t);
      get diagnostics n = row_count;
      raise exception using errcode = 'P0001', message = 'essai_annule';
    exception when others then
      if sqlerrm = 'essai_annule' then val := n::text; else val := 'erreur ' || sqlstate; end if;
    end;
    cle := t || ' effacer'; return next;

    ok := '';
    for cid in execute format('select ctid from essai_src.%I order by ctid', t) loop
      begin
        execute format('insert into public.%I select * from essai_src.%I where ctid = $1', t, t) using cid;
        ok := ok || cid::text || ':o ';
        raise exception using errcode = 'P0001', message = 'essai_annule';
      exception when others then
        if sqlerrm <> 'essai_annule' then ok := ok || cid::text || ':' || sqlstate || ' '; end if;
      end;
    end loop;
    cle := t || ' ajouter'; val := (length(ok) - length(replace(ok, ':o ', ''))) / 3 || ' ' || md5(ok); return next;
  end loop;
end;
$$;
grant execute on function public.essai_sonde() to anon, authenticated;
