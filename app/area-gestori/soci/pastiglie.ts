import { statoCertificato, statoFrequenza } from '@/lib/filtraSoci'
import { giorniAllaScadenza } from '@/lib/analisi'
import { quandoScade } from '@/lib/scadenzeFrequenza'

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
    case 'in_scadenza':
      return { label: `${giorniAllaScadenza(scadenza as string)}g`, cls: 'bg-yellow-100 text-yellow-700' }
    default:
      return { label: 'Valido', cls: 'bg-green-100 text-green-700' }
  }
}

// Come per il certificato: la pastiglia e il filtro usano `statoFrequenza`,
// cosi' «Scaduta» nel filtro trova esattamente le righe con scritto «Scaduta».
export function badgeFrequenza(finoAl: string | null) {
  switch (statoFrequenza(finoAl)) {
    case 'nessuna':
      return { label: 'Nessuna', cls: 'bg-gray-100 text-gray-500' }
    case 'scaduta':
      return { label: 'Scaduta', cls: 'bg-red-100 text-red-700' }
    case 'in_scadenza':
      return { label: quandoScade(giorniAllaScadenza(finoAl as string)), cls: 'bg-yellow-100 text-yellow-700' }
    default:
      return { label: 'Attiva', cls: 'bg-green-100 text-green-700' }
  }
}
