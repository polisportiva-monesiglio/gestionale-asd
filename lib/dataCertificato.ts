import { giornoRomano } from './dataRoma'

/**
 * Da quando e' stata fatta la visita a quando scade il certificato.
 *
 * Stava in tre copie, e nessuna guardava se la data fosse nel futuro: con un
 * anno sbagliato il certificato risultava valido per anni, e nessun promemoria
 * di scadenza sarebbe mai partito. La usano sia i moduli, per dirlo subito, sia
 * il server, che e' quello che decide.
 */
export type EsitoData = { ok: true; scadenza: string } | { ok: false; errore: string }

export function scadenzaDaEmissione(emissione: string, adesso: Date = new Date()): EsitoData {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(emissione) ? new Date(`${emissione}T00:00:00Z`) : null
  // Il confronto scarta i giorni che non esistono, come il 30 febbraio: `Date`
  // li sposterebbe in silenzio al mese dopo.
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== emissione || emissione < '2000') {
    return { ok: false, errore: 'La data del certificato non è valida.' }
  }
  if (emissione > giornoRomano(adesso)) {
    return { ok: false, errore: 'La data del certificato è nel futuro: indica il giorno della visita, non la scadenza.' }
  }
  d.setUTCFullYear(d.getUTCFullYear() + 1)
  return { ok: true, scadenza: d.toISOString().slice(0, 10) }
}
