-- Due chiusure del controllo di dicembre (19 dicembre 2026).
--
-- 1. Il socio non scrive piu' direttamente nell'archivio dei certificati.
--    Le due policy lasciavano aggiungere e sostituire file nella propria
--    cartella chiamando l'API a mano: un certificato gia' registrato, con la
--    sua scadenza, poteva diventare un altro file senza lasciare traccia.
--    Il sito non le usa: si carica con un permesso firmato dal server, che
--    vale per un percorso solo e non sovrascrive. Le letture non cambiano.
drop policy if exists "certificati upload socio" on storage.objects;
drop policy if exists "certificati update socio" on storage.objects;

-- 2. La conferma del tecnico a cavallo d'anno. Se a dicembre una conferma si
--    interrompe dopo aver preso il numero, a gennaio il sito ne chiede uno
--    dell'anno nuovo, ma la funzione rifiutava perche' un numero c'era gia'.
--    Ora blocca solo un numero dello stesso anno.
create or replace function public.genera_numero_ricevuta_corso(p_abbonamento uuid, p_anno integer)
returns text
  language plpgsql security definer set search_path = public
as $$
declare
  v_attivita uuid;
  v_numero integer;
begin
  select ab.attivita_id into v_attivita
    from public.abbonamenti_soci ab
   where ab.id = p_abbonamento
     and ab.stato_pagamento = 'pagato'
     and (ab.numero_ricevuta_riservato is null
          or ab.numero_ricevuta_riservato not like 'RIC-' || p_anno || '-%')
     and not exists (select 1 from public.pagamenti_ricevute r where r.abbonamento_id = ab.id);

  if v_attivita is null or not public.tecnico_segue_corso(v_attivita) then
    raise exception 'Solo il tecnico del corso puo'' emettere questa ricevuta'
      using errcode = '42501';
  end if;

  insert into public.contatori_ricevute (anno, ultimo)
  values (p_anno, 1)
  on conflict (anno) do update set ultimo = public.contatori_ricevute.ultimo + 1
  returning ultimo into v_numero;

  return 'RIC-' || p_anno || '-' || lpad(v_numero::text, 4, '0');
end;
$$;
