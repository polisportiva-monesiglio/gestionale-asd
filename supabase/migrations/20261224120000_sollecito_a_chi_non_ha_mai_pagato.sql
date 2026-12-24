-- Chi ha sollecitato un socio che non ha mai pagato (24 dicembre 2026).
--
-- Per chi ha un periodo finito il segno sta gia' sul periodo stesso
-- (`abbonamenti_soci.avvisato_rinnovo_*`). Chi ha firmato il modulo e non ha
-- mai pagato non ha nessuna riga li': il segno sta quindi sul socio, e il sito
-- lo mostra solo finche' non c'e' un pagamento o una richiesta.
--
-- Il nome per esteso perche' un gestore non amministratore non legge le righe
-- degli altri in `gestori`.
--
-- Migrazione che aggiunge: si applica PRIMA del codice che la usa. Ai permessi
-- basta "gestori_update_soci", che c'e' gia'; il socio non scrive su `soci`.

alter table public.soci
  add column if not exists sollecitato_il timestamptz,
  add column if not exists sollecitato_da uuid references public.gestori(id) on delete set null,
  add column if not exists sollecitato_da_nome text;

comment on column public.soci.sollecitato_il is
  'Quando un gestore ha aperto WhatsApp per dire al socio che non risulta nessun pagamento. Dice che qualcuno ha scritto, non che il socio abbia pagato.';
