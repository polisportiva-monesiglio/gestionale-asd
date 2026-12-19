-- La scheda del socio segue il suo indirizzo email (19 dicembre 2026).
--
-- `aggancia_socio()` agganciava solo le righe con `user_id` vuoto. Ma
-- l'indirizzo puo' cambiare, al rinnovo o per una correzione del gestore, e la
-- riga restava legata al vecchio account: con la vecchia email non si entrava
-- piu' (non risulta a nessuno), con la nuova si apriva un account senza scheda.
--
-- Ora chi entra con l'indirizzo scritto nella scheda la prende, anche se era
-- legata a un altro account. L'indirizzo viene dal token, quindi e' di chi ha
-- appena dimostrato di riceverne la posta; e a scriverlo nella scheda possono
-- essere solo il rinnovo firmato e un gestore. Chi era gia' dentro col vecchio
-- account ci resta fino al primo accesso con il nuovo.
--
-- Stessa firma: il codice che la chiama non cambia. Si applica in qualsiasi
-- momento.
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
     and user_id is distinct from auth.uid();

  return exists (select 1 from public.soci where user_id = auth.uid());
end;
$$;
