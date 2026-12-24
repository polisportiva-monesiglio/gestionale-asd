'use client'

import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { confermaPagamento, rifiutaPagamento, type GestoreResult } from './actions'
import { useSegnalaEsito } from './EsitiRichieste'
import { Spinner } from '@/app/components/Spinner'
import { METODI_PAGAMENTO, etichettaMetodo, metodoAccettabile } from '@/lib/pagamenti'

/** Quello che finira' sulla ricevuta, gia' pronto da leggere. */
export type RiepilogoRichiesta = {
  nomeSocio: string
  nomeAttivita: string
  prezzo: number
  uisp: number
  /** «dal … al …», o null per le richieste senza decorrenza. */
  periodo: string | null
  /** Quello indicato dal socio nella richiesta: puo' mancare. */
  metodo: string | null
  /** Se il periodo ripaga giorni gia' coperti, fino a quando lo sono. */
  giaPagatoFinoAl: string | null
}

const euro = (n: number) => `€ ${n.toFixed(2)}`

/**
 * Le due decisioni possibili su una richiesta di pagamento: confermarla o
 * rifiutarla spiegando perché.
 *
 * Il rifiuto sta qui accanto alla conferma e non altrove perché è la stessa
 * decisione vista da due lati, e perché da quando la decorrenza la sceglie il
 * socio serve una via d'uscita per gli sbagli: senza, l'unico rimedio a una
 * data sbagliata sarebbe confermare e poi correggere a mano nel database.
 *
 * Il motivo si scrive prima di poter rifiutare, non dopo: è quello che il
 * socio legge, ed è l'unica cosa che gli dice che deve rifare la richiesta.
 */
export function AzioniRichiesta({
  abbonamentoId,
  riepilogo: r,
}: {
  abbonamentoId: string
  riepilogo: RiepilogoRichiesta
}) {
  // L'esito si segnala da dentro l'azione e non da un effetto: quando arriva la
  // risposta questa scheda e' gia' tolta dall'elenco, e l'effetto non parte.
  const segnala = useSegnalaEsito()
  const [statoConferma, azioneConferma, confermaInCorso] = useActionState(
    async (prima: GestoreResult | null, dati: FormData) => {
      const esito = await confermaPagamento(prima, dati)
      if (esito.ok) {
        segnala({
          id: abbonamentoId,
          tipo: 'confermata',
          messaggio: esito.message,
          dettaglio: `${r.nomeSocio} · ${euro(r.prezzo + r.uisp)} · ${etichettaMetodo(String(dati.get('metodo_pagamento')))}`,
          ricevutaPath: esito.ricevutaPath,
        })
      }
      return esito
    },
    null
  )
  const [statoRifiuto, azioneRifiuto, rifiutoInCorso] = useActionState(
    async (prima: GestoreResult | null, dati: FormData) => {
      const esito = await rifiutaPagamento(prima, dati)
      if (esito.ok) {
        segnala({
          id: abbonamentoId,
          tipo: 'rifiutata',
          messaggio: esito.message,
          dettaglio: `${r.nomeSocio} · ${r.nomeAttivita}`,
        })
      }
      return esito
    },
    null
  )
  const [apriRifiuto, setApriRifiuto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [apriConferma, setApriConferma] = useState(false)
  const [saDelDoppio, setSaDelDoppio] = useState(false)
  // Gia' scelto solo se l'ha detto il socio: uno messo da noi passerebbe
  // inosservato, e finirebbe sulla ricevuta.
  const metodoDelSocio = r.metodo && metodoAccettabile(r.metodo) ? r.metodo : ''
  const [metodo, setMetodo] = useState(metodoDelSocio)

  // Il pulsante appena toccato non c'e' piu': chi usa la tastiera o un lettore
  // di schermo riparte dal riepilogo, non dall'inizio della pagina.
  const titolo = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (apriConferma) titolo.current?.focus({ preventScroll: true })
  }, [apriConferma])

  // Gia' decisa: l'esito lo mostra `EsitiRichieste`, in cima all'elenco.
  if (statoConferma?.ok || statoRifiuto?.ok) return null

  if (apriRifiuto) {
    return (
      <form action={azioneRifiuto} className="space-y-2">
        <input type="hidden" name="abbonamento_id" value={abbonamentoId} />
        <label className="block text-xs font-semibold text-gray-600">
          Perché la rifiuti — lo legge il socio
        </label>
        <textarea
          name="motivo"
          rows={2}
          maxLength={500}
          required
          value={motivo}
          onChange={e => setMotivo(e.target.value)}
          placeholder="Es.: hai chiesto la partenza dal mese in corso, ma volevi dal mese prossimo."
          className="w-full rounded-xl border border-gray-200 bg-white p-2.5 text-xs text-gray-800 shadow-sm transition-all focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100 resize-none"
        />
        {statoRifiuto?.ok === false && (
          <p className="text-xs text-red-500">{statoRifiuto.error}</p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setApriRifiuto(false)}
            disabled={rifiutoInCorso}
            className="px-4 py-2.5 text-sm font-bold text-gray-600 hover:text-gray-800 transition-colors"
          >
            Annulla
          </button>
          <button
            type="submit"
            disabled={rifiutoInCorso || motivo.trim().length === 0}
            className="px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-1.5"
          >
            {rifiutoInCorso && <Spinner className="h-3.5 w-3.5" />}
            {rifiutoInCorso ? 'Rifiuto in corso…' : 'Rifiuta richiesta'}
          </button>
        </div>
      </form>
    )
  }

  // Il riepilogo prima di confermare: la conferma numera una ricevuta e la
  // manda per email, e tornare indietro vuol dire rettificarla. Prima bastava
  // un tocco, su un pulsante piccolo accanto a «Rifiuta».
  if (apriConferma) {
    const righe = [
      { nome: 'Socio', valore: r.nomeSocio },
      { nome: r.nomeAttivita, valore: euro(r.prezzo) },
      ...(r.uisp > 0 ? [{ nome: 'Quota di tesseramento', valore: euro(r.uisp) }] : []),
      { nome: 'Periodo', valore: r.periodo ?? 'Non indicato' },
    ]
    return (
      <form
        // `onSubmit` e non `action`: con `action` React azzera i campi dopo
        // ogni risposta, anche un errore, e il metodo scelto si perderebbe.
        onSubmit={e => {
          e.preventDefault()
          const dati = new FormData(e.currentTarget)
          startTransition(() => azioneConferma(dati))
        }}
        className="rounded-2xl border border-blue-200 bg-white p-4 space-y-3"
      >
        <input type="hidden" name="abbonamento_id" value={abbonamentoId} />
        <p ref={titolo} tabIndex={-1} className="text-sm font-extrabold text-gray-900 outline-none">
          Controlla prima di confermare
        </p>
        <dl className="divide-y divide-gray-100 border-y border-gray-100 text-sm">
          {righe.map(v => (
            <div key={v.nome} className="flex justify-between gap-4 py-2">
              <dt className="text-gray-600">{v.nome}</dt>
              <dd className="text-right font-semibold text-gray-900">{v.valore}</dd>
            </div>
          ))}
        </dl>

        <fieldset disabled={confermaInCorso}>
          <legend className="text-sm font-bold text-gray-900">Come ha pagato?</legend>
          <p className="text-xs text-gray-600 mt-0.5 mb-2">
            {r.metodo ? `Nella richiesta ha indicato: ${etichettaMetodo(r.metodo)}.` : 'Nella richiesta non l’ha indicato.'}
          </p>
          <div className="space-y-2">
            {METODI_PAGAMENTO.map(m => (
              <label
                key={m.valore}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer transition-colors ${
                  metodo === m.valore ? 'border-blue-600 bg-blue-50 text-blue-900' : 'border-gray-200 text-gray-800'
                }`}
              >
                <input
                  type="radio"
                  name="metodo_pagamento"
                  value={m.valore}
                  required
                  checked={metodo === m.valore}
                  onChange={() => setMetodo(m.valore)}
                  className="h-4 w-4 accent-blue-600 shrink-0"
                />
                {m.etichetta}
              </label>
            ))}
          </div>
        </fieldset>

        <p className="text-xs text-gray-600">
          Viene emessa una ricevuta numerata, e parte subito per email.
        </p>

        {r.giaPagatoFinoAl && (
          <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <input
              type="checkbox"
              required
              checked={saDelDoppio}
              onChange={e => setSaDelDoppio(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <span>Ha già pagato fino al {r.giaPagatoFinoAl}. Ho verificato: confermo lo stesso.</span>
          </label>
        )}

        {statoConferma?.ok === false && (
          <p role="alert" className="text-sm text-red-600">{statoConferma.error}</p>
        )}
        <div className="flex flex-col-reverse sm:flex-row gap-2">
          <button
            type="button"
            onClick={() => {
              setApriConferma(false)
              setSaDelDoppio(false)
              setMetodo(metodoDelSocio)
            }}
            disabled={confermaInCorso}
            className="px-4 py-3 border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 text-sm font-bold rounded-xl transition-colors"
          >
            Indietro
          </button>
          <button
            type="submit"
            disabled={confermaInCorso || !metodo || (!!r.giaPagatoFinoAl && !saDelDoppio)}
            className="flex-1 px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
          >
            {confermaInCorso && <Spinner className="h-4 w-4" />}
            {confermaInCorso ? 'Conferma in corso…' : `Ho ricevuto ${euro(r.prezzo + r.uisp)}`}
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setApriRifiuto(true)}
        className="px-4 py-2.5 border border-gray-200 bg-white hover:border-red-300 hover:text-red-700 text-gray-700 text-sm font-bold rounded-xl transition-colors"
      >
        Rifiuta
      </button>
      <button
        type="button"
        onClick={() => setApriConferma(true)}
        className="flex-1 px-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl transition-colors"
      >
        Conferma pagamento
      </button>
    </div>
  )
}
