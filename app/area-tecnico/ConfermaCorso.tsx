'use client'

import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { confermaPagamentoCorso, type EsitoTecnico } from './actions'
import { useSegnalaEsito } from '../area-gestori/EsitiRichieste'
import { SceltaMetodo } from '@/app/components/SceltaMetodo'
import { Spinner } from '@/app/components/Spinner'
import { etichettaMetodo, metodoAccettabile } from '@/lib/pagamenti'

/**
 * Il pulsante con cui il tecnico conferma di aver ricevuto il pagamento.
 *
 * Porta scritto l'importo: chi conferma deve aver davanti la cifra che sta
 * dichiarando di aver incassato, non un "Conferma" generico. Prima chiede come
 * sono arrivati i soldi: il socio puo' non averlo indicato, e la ricevuta
 * usciva «Contanti» da sola.
 */
export function ConfermaCorso({
  abbonamentoId,
  nomeSocio,
  totale,
  metodoIndicato,
}: {
  abbonamentoId: string
  nomeSocio: string
  totale: number
  metodoIndicato: string | null
}) {
  const segnala = useSegnalaEsito()
  const [stato, azione, inCorso] = useActionState(
    async (prima: EsitoTecnico | null, dati: FormData) => {
      const esito = await confermaPagamentoCorso(prima, dati)
      if (esito.ok) {
        segnala({
          id: abbonamentoId,
          tipo: 'confermata',
          messaggio: esito.message,
          dettaglio:
            `${nomeSocio} · € ${totale.toFixed(2)} · ${etichettaMetodo(String(dati.get('metodo_pagamento')))}. ` +
            'La ricevuta parte per email al socio.',
        })
      }
      return esito
    },
    null
  )
  const [aperto, setAperto] = useState(false)
  // Gia' scelto solo se l'ha detto il socio, come per i gestori.
  const metodoDelSocio = metodoIndicato && metodoAccettabile(metodoIndicato) ? metodoIndicato : ''
  const [metodo, setMetodo] = useState(metodoDelSocio)

  // Il pulsante toccato non c'e' piu': la tastiera riparte da qui.
  const modulo = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (aperto) modulo.current?.focus({ preventScroll: true })
  }, [aperto])

  // Gia' decisa: l'esito lo mostra `EsitiRichieste`, in cima ai corsi.
  if (stato?.ok) return null

  if (!aperto) {
    return (
      <button
        type="button"
        onClick={() => setAperto(true)}
        className="w-full sm:w-auto px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl transition-colors"
      >
        Conferma pagamento
      </button>
    )
  }

  return (
    <form
      ref={modulo}
      tabIndex={-1}
      aria-label={`Conferma il pagamento di ${nomeSocio}`}
      // `onSubmit` e non `action`: con `action` React azzera i campi dopo ogni
      // risposta, anche un errore.
      onSubmit={e => {
        e.preventDefault()
        const dati = new FormData(e.currentTarget)
        startTransition(() => azione(dati))
      }}
      className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3 outline-none"
    >
      <input type="hidden" name="abbonamento_id" value={abbonamentoId} />
      <SceltaMetodo
        tono="verde"
        indicato={metodoIndicato}
        valore={metodo}
        onScegli={setMetodo}
        disabled={inCorso}
      />
      <p className="text-xs text-gray-600">Viene emessa una ricevuta numerata, e parte subito per email.</p>
      {stato?.ok === false && <p role="alert" className="text-sm text-red-600">{stato.error}</p>}
      <div className="flex flex-col-reverse sm:flex-row gap-2">
        <button
          type="button"
          onClick={() => {
            setAperto(false)
            setMetodo(metodoDelSocio)
          }}
          disabled={inCorso}
          className="px-4 py-3 border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 text-sm font-bold rounded-xl transition-colors"
        >
          Indietro
        </button>
        <button
          type="submit"
          disabled={inCorso || !metodo}
          className="flex-1 px-4 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
        >
          {inCorso && <Spinner className="h-4 w-4" />}
          {inCorso ? 'Conferma in corso…' : `Ho ricevuto € ${totale.toFixed(2)}`}
        </button>
      </div>
    </form>
  )
}
