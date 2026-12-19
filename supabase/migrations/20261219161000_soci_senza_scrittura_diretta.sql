-- Il socio non scrive piu' direttamente in tabella (19 dicembre 2026).
--
-- Da applicare DOPO il rilascio del codice che usa `aggancia_socio()`: prima,
-- chi entra per la prima volta non verrebbe agganciato alla propria scheda.
--
-- 1. "soci update own" lasciava riscrivere ogni colonna della propria riga:
--    codice fiscale, data di nascita, email del genitore. Al rinnovo quei dati
--    si leggono dal database proprio perche' li' non li sceglie chi firma. Il
--    sito non la usa: il rinnovo scrive con la chiave di servizio, e i gestori
--    hanno la loro policy, che resta.
drop policy if exists "soci update own" on public.soci;

-- 2. L'aggancio per indirizzo lo fa ora la funzione.
drop policy if exists "soci claim by email" on public.soci;

-- 3. Lo storico dei certificati accettava dal socio una scadenza qualsiasi, e
--    il rinnovo se ne fida per non chiedere un certificato nuovo. Anche qui il
--    sito scrive gia' con la chiave di servizio.
drop policy if exists "socio insert proprio storico certificati" on public.certificati_medici_storico;
