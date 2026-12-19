-- I certificati medici li legge solo un gestore attivo (19 dicembre 2026).
--
-- La regola dell'archivio guardava soltanto se l'account compare in `gestori`,
-- non se e' ancora attivo: disattivando un gestore gli si toglieva l'area, ma
-- con la sua sessione poteva ancora scaricare i documenti sanitari. Moduli
-- firmati e ricevute usano gia' `is_gestore()`, che l'`attivo` lo controlla.
--
-- Migrazione che restringe, ma nessun codice dipende dal permesso tolto: si
-- puo' applicare prima o dopo il rilascio.

alter policy "certificati select gestori" on storage.objects
  using (bucket_id = 'certificati-medici' and public.is_gestore());
