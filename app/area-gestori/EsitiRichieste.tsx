'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

export type Esito = {
  /** L'id della richiesta decisa. */
  id: string
  tipo: 'confermata' | 'rifiutata'
  messaggio: string
  /** Chi e quanto: con piu' esiti in fila si deve capire quale e' quale. */
  dettaglio: string
  ricevutaPath?: string
}

const Segnala = createContext<(e: Esito) => void>(() => {})

export const useSegnalaEsito = () => useContext(Segnala)

/**
 * Tiene in vista l'esito delle richieste appena decise.
 *
 * Non puo' stare nella scheda della richiesta: la risposta del server porta
 * insieme l'esito e l'elenco aggiornato, dove quella scheda non c'e' piu', e
 * il messaggio spariva prima di essere letto. Resta finche' non lo si chiude.
 */
export function EsitiRichieste({ children }: { children: React.ReactNode }) {
  const [esiti, setEsiti] = useState<Esito[]>([])
  const segnala = useCallback(
    (e: Esito) => setEsiti(prima => [e, ...prima.filter(x => x.id !== e.id)]),
    []
  )

  // La scheda toccata sparisce e la pagina si accorcia: senza, sul telefono
  // l'esito potrebbe restare fuori dallo schermo.
  const primo = useRef<HTMLDivElement>(null)
  const ultimoId = esiti[0]?.id
  useEffect(() => {
    if (!ultimoId) return
    primo.current?.focus({ preventScroll: true })
    primo.current?.scrollIntoView({ block: 'center' })
  }, [ultimoId])

  return (
    <Segnala.Provider value={segnala}>
      {esiti.length > 0 && (
        <div className="space-y-3 mb-5">
          {esiti.map((e, i) => {
            const ok = e.tipo === 'confermata'
            return (
              <div
                key={e.id}
                ref={i === 0 ? primo : undefined}
                tabIndex={-1}
                role="status"
                className={`rounded-2xl border p-4 outline-none ${
                  ok ? 'border-green-300 bg-green-50' : 'border-gray-300 bg-gray-50'
                }`}
              >
                <p className={`text-sm font-extrabold ${ok ? 'text-green-900' : 'text-gray-900'}`}>
                  {ok ? '✓' : '✕'} {e.messaggio}
                </p>
                <p className={`text-sm mt-0.5 ${ok ? 'text-green-900' : 'text-gray-700'}`}>{e.dettaglio}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  {e.ricevutaPath && (
                    <a
                      href={`/api/ricevuta-download?path=${encodeURIComponent(e.ricevutaPath)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 bg-green-700 hover:bg-green-800 text-white text-sm font-bold rounded-xl transition-colors"
                    >
                      Apri la ricevuta
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setEsiti(prima => prima.filter(x => x.id !== e.id))}
                    className="px-4 py-2.5 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-sm font-bold rounded-xl transition-colors"
                  >
                    Chiudi
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {children}
    </Segnala.Provider>
  )
}
