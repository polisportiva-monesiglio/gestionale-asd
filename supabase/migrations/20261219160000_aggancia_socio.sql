-- L'aggancio del socio al proprio account, fatto da una funzione (19 dicembre 2026).
--
-- Finora lo faceva un UPDATE permesso dalla policy "soci claim by email", che
-- vincola la riga e non le colonne: nella stessa UPDATE si poteva riscrivere
-- anche il resto della scheda. E' lo stesso difetto gia' tolto ai gestori il
-- 15 settembre con `aggancia_gestore()`, e qui si fa allo stesso modo: la
-- funzione scrive soltanto `user_id`.
--
-- Aggancia tutte le righe con quell'indirizzo, non una: un genitore che ha
-- iscritto piu' figli con la propria email le segue tutte.
--
-- Migrazione che aggiunge: si applica PRIMA del codice che la chiama. Le
-- policy vecchie si tolgono dopo il rilascio, in 20261219161000.
create or replace function public.aggancia_socio() returns boolean
  language plpgsql security definer set search_path = public
as $$
declare
  v_email text := lower(auth.jwt() ->> 'email');
begin
  if auth.uid() is null or v_email is null then
    return false;
  end if;

  update public.soci
     set user_id = auth.uid()
   where lower(email) = v_email
     and user_id is null;

  return exists (select 1 from public.soci where user_id = auth.uid());
end;
$$;

revoke all on function public.aggancia_socio() from public, anon;
grant execute on function public.aggancia_socio() to authenticated, service_role;
