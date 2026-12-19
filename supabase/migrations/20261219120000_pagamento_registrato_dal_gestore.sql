-- Pagamenti registrati da un gestore senza richiesta del socio (19 dicembre 2026).
--
-- Chi paga a mano doveva poi entrare nel sito e mandare la richiesta, solo
-- perche' un gestore potesse confermarla. Ora il gestore registra il pagamento
-- lui stesso, e va detto: altrimenti nello storico sembrerebbe una richiesta
-- che il socio non ha mai fatto.
--
-- `inserito_il` nullo = l'ha chiesta il socio. Il nome per esteso per la stessa
-- ragione di `rifiutato_da_nome`: un gestore non amministratore non legge le
-- righe degli altri in `gestori`.
--
-- Non si restituisce l'INSERT al ruolo authenticated: la riga la scrive il
-- client di servizio, dopo i controlli del server, come per il socio.
--
-- Migrazione che aggiunge: si applica prima del codice che la usa.

alter table public.abbonamenti_soci
  add column if not exists inserito_il timestamptz,
  add column if not exists inserito_da uuid references public.gestori(id) on delete set null,
  add column if not exists inserito_da_nome text;

comment on column public.abbonamenti_soci.inserito_il is
  'Quando un gestore ha registrato il pagamento al posto del socio. Nullo se la richiesta l''ha mandata il socio.';
