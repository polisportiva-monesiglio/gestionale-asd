import { statoCertificato } from '@/lib/filtraSoci'
import { giorniAllaScadenza } from '@/lib/analisi'
import type { Situazione } from '@/lib/situazionePagamenti'

/* Le pastiglie dei soci, usate dalla tabella, dall'elenco su telefono e dalla
   scheda: tre posti che devono dire la stessa cosa della stessa persona. */

export function formatData(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

// Quello che scrive la pastiglia e quello per cui filtra l'elenco a tendina
// vengono dalla **stessa** funzione: erano due conti separati sullo stesso
// dato, ed e' il modo classico in cui una tabella comincia a mentire — filtri
// "Scaduto" e ti restano righe che dicono "Valido".
export function badgeScadenza(scadenza: string | null) {
  switch (statoCertificato(scadenza)) {
    case 'mancante':
      return { label: 'Mancante', cls: 'bg-gray-100 text-gray-500' }
    case 'scaduto':
      return { label: 'Scaduto', cls: 'bg-red-100 text-red-700' }
    case 'in_scadenza': {
      const giorni = giorniAllaScadenza(scadenza as string)
      const quando = giorni === 0 ? 'oggi' : giorni === 1 ? 'domani' : `fra ${giorni} giorni`
      return { label: `Scade ${quando}`, cls: 'bg-yellow-100 text-yellow-700' }
    }
    default:
      return { label: 'Valido', cls: 'bg-green-100 text-green-700' }
  }
}

/** Le parole le decide `lib/situazionePagamenti.ts`, qui c'e' solo il colore. */
export const COLORE_SITUAZIONE: Record<Situazione, string> = {
  deve_pagare: 'bg-red-600 text-white',
  in_scadenza: 'bg-amber-100 text-amber-900',
  da_confermare: 'bg-blue-100 text-blue-800',
  pagato: 'bg-green-100 text-green-800',
}
