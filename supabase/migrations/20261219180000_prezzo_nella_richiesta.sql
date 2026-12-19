-- Il prezzo si fissa quando si fa la richiesta (19 dicembre 2026).
--
-- La riga non teneva il prezzo: ricevuta, Dashboard e area del socio lo
-- rileggevano dal catalogo. Cambiando il listino con una richiesta in attesa,
-- la ricevuta riportava una cifra diversa da quella chiesta al socio.
--
-- Si applica **prima** del codice: e' una colonna in piu', il sito di prima la
-- ignora. Puo' restare vuota: chi legge ripiega sul listino.
alter table public.abbonamenti_soci
  add column if not exists prezzo_richiesto numeric(10,2)
  check (prezzo_richiesto >= 0);

comment on column public.abbonamenti_soci.prezzo_richiesto is
  'Prezzo del periodo al momento della richiesta, senza la quota di tesseramento. Vuoto: vale il listino.';

-- Le righe gia' presenti prendono il listino di oggi. E' il prezzo giusto:
-- controllato lo stesso giorno, tutte le ricevute emesse coincidono col listino.
update public.abbonamenti_soci ab
   set prezzo_richiesto = c.prezzo_base
  from public.catalogo_attivita c
 where c.id = ab.attivita_id
   and ab.prezzo_richiesto is null;

-- Il tecnico vede la stessa cifra. Cambia solo l'origine del prezzo.
create or replace function public.richieste_miei_corsi()
 returns table(abbonamento_id uuid, attivita_id uuid, corso text, nome text, cognome text, prezzo numeric, quota_tesseramento numeric, metodo text, richiesta_il timestamp with time zone, inizio_scelto text, data_inizio date, data_fine date, note text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select ab.id, c.id, c.nome_attivita, s.nome, s.cognome,
         coalesce(ab.prezzo_richiesto, c.prezzo_base), ab.importo_tesseramento_uisp, ab.metodo_pagamento, ab.data_acquisto,
         ab.inizio_scelto, ab.data_inizio_validita, ab.data_fine_validita, ab.note_socio
    from public.abbonamenti_soci ab
    join public.catalogo_attivita c on c.id = ab.attivita_id
    join public.soci s on s.id = ab.socio_id
   where ab.stato_pagamento = 'da_saldare'
     and c.tipo = 'corso'
     and public.tecnico_segue_corso(c.id)
   order by ab.data_acquisto;
$function$;
