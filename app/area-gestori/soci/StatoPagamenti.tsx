import { COLORE_SITUAZIONE } from './pastiglie'
import type { Socio } from './SchedaSocio'

const quando = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome',
  })

type Dati = Pick<
  Socio,
  'situazione' | 'etichettaPagamenti' | 'coperture' | 'richiestaInAttesa' | 'perPagamento' | 'sollecito'
>

export function PastigliaPagamenti({ socio: s, grande = false }: { socio: Dati; grande?: boolean }) {
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full font-bold ${COLORE_SITUAZIONE[s.situazione]} ${
        grande ? 'px-3 py-1 text-sm' : 'px-2.5 py-1 text-xs'
      }`}
    >
      {s.etichettaPagamenti}
    </span>
  )
}

/**
 * Le righe sotto la pastiglia: fino a quando, per ogni attivita', e cosa manca.
 *
 * Elenco, tabella e scheda usano questa: tre posti che devono dire la stessa
 * cosa della stessa persona. Solo `<span>`, perche' su telefono sta in un
 * pulsante.
 */
export function RighePagamenti({ socio: s, annoSportivo }: { socio: Dati; annoSportivo: string }) {
  const { tesserato, quotaVersata } = s.perPagamento
  // Il nome dell'attivita' serve sempre: dice anche che durata ha comprato.
  return (
    <span className="block space-y-0.5">
      {s.coperture.length === 0 && <span className="block font-semibold text-gray-800">Non ha mai pagato</span>}
      {s.coperture.map(c => (
        <span key={c.attivita + c.fine} className="block">
          <span className={`font-semibold ${c.scaduta ? 'text-red-700' : 'text-gray-800'}`}>{c.testo}</span>
          <span className="text-gray-500"> · {c.attivita}</span>
        </span>
      ))}
      {s.richiestaInAttesa && (
        <span className="block text-blue-700">Richiesta da confermare: {s.richiestaInAttesa}</span>
      )}
      {!tesserato ? (
        <span className="block text-amber-800">Tesseramento {annoSportivo} da rinnovare</span>
      ) : !quotaVersata ? (
        <span className="block text-amber-800">Quota associativa {annoSportivo} da versare</span>
      ) : null}
      {/* Anche nell'elenco: serve a non scrivere in due alla stessa persona. */}
      {s.sollecito?.il && (
        <span className="block text-gray-600">
          ✓ Avvisato da {s.sollecito.da ?? 'un gestore'} il {quando(s.sollecito.il)}
        </span>
      )}
    </span>
  )
}
