'use client'

import { startTransition, useActionState, useState } from 'react'
import Link from 'next/link'
import { registraPagamento, type GestoreResult } from '../actions'
import { Spinner } from '@/app/components/Spinner'
import {
  periodoAbbonamento,
  decorrenzeAmmesse,
  decorrenzeLibere,
  disponibilitaAttivita,
  coperturaFinoAl,
  formattaGiorno,
  etichettaInizio,
  INIZI,
  QUOTA_TESSERAMENTO,
  type InizioScelto,
  type PeriodoPagato,
} from '@/lib/abbonamento'
import { METODI_PAGAMENTO } from '@/lib/pagamenti'

export type AttivitaAListino = {
  id: string
  nome_attivita: string
  tipo: string | null
  prezzo_base: number | null
  durata_mesi: number | null
}

/** Com'e' messo il socio nella stagione in corso. */
export type SituazionePagamenti = {
  tesserato: boolean
  inAttesa: boolean
  /** La quota annuale di questa stagione: si versa col primo pagamento. */
  quotaVersata: boolean
  periodiPagati: PeriodoPagato[]
}

const CLASSE_OPZIONE =
  'flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ' +
  'has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50'

/**
 * Il gestore registra un pagamento gia' ricevuto, al posto del socio.
 *
 * Le date e il totale che si vedono qui sono un'anteprima: li ricalcola il
 * server. Si mostrano prima di premere perche' dopo c'e' una ricevuta numerata
 * e un'email gia' partita.
 */
export function RegistraPagamento({
  socioId,
  situazione,
  attivita,
  annoSportivo,
  onChiudi,
}: {
  socioId: string
  situazione: SituazionePagamenti
  attivita: AttivitaAListino[]
  annoSportivo: string
  onChiudi: () => void
}) {
  const [esito, azione, inCorso] = useActionState<GestoreResult | null, FormData>(registraPagamento, null)
  const [attivitaId, setAttivitaId] = useState('')
  const [inizio, setInizio] = useState<InizioScelto | ''>('')
  const [metodo, setMetodo] = useState<string>('contanti')

  const chiudi = (
    <button
      type="button"
      onClick={onChiudi}
      className="rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 text-sm font-semibold px-4 py-2 transition-colors"
    >
      Chiudi
    </button>
  )

  // Prima di tutto il resto: appena registrato, la situazione del socio si
  // aggiorna sotto questo modulo, e la conferma non deve sparire.
  if (esito?.ok) {
    return (
      <div className="space-y-3">
        <p className="text-sm font-semibold text-green-700">✓ {esito.message}</p>
        <p className="text-xs text-gray-500">La ricevuta parte anche per email al socio.</p>
        <div className="flex items-center gap-3">
          {esito.ricevutaPath && (
            <a
              href={`/api/ricevuta-download?path=${encodeURIComponent(esito.ricevutaPath)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-blue-600 underline"
            >
              Scarica ricevuta PDF
            </a>
          )}
          {chiudi}
        </div>
      </div>
    )
  }

  const blocco = !situazione.tesserato
    ? `Il socio non ha ancora il tesseramento ${annoSportivo}. Va prima rinnovato dal sito: il modulo lo può firmare solo il socio, o il genitore.`
    : situazione.inAttesa
      ? 'C’è già una richiesta in attesa per questo socio: confermala dalla Dashboard invece di registrarne un’altra.'
      : null

  if (blocco) {
    return (
      <div className="space-y-3">
        {esito?.ok === false && <p className="text-sm text-red-600">{esito.error}</p>}
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
          {blocco}
        </p>
        <div className="flex items-center gap-3">
          {situazione.tesserato && (
            <Link href="/area-gestori" className="text-sm font-medium text-blue-600 underline">
              Vai alla Dashboard
            </Link>
          )}
          {chiudi}
        </div>
      </div>
    )
  }

  const { periodiPagati, quotaVersata } = situazione
  const scelta = attivita.find(a => a.id === attivitaId)
  const durata = scelta?.durata_mesi ?? 0
  const conPeriodo = durata >= 1
  const copertura = scelta ? coperturaFinoAl(scelta, periodiPagati) : null
  const ammesse = decorrenzeAmmesse(durata, annoSportivo)
  const libere = decorrenzeLibere(durata, copertura)
  const periodo = conPeriodo && inizio ? periodoAbbonamento(inizio, durata) : null

  const quota = quotaVersata ? 0 : QUOTA_TESSERAMENTO
  const prezzo = Number(scelta?.prezzo_base ?? 0)
  const pronto = !!scelta && (!conPeriodo || !!inizio)

  return (
    <form
      // `onSubmit` e non `action`: con `action` React azzera i campi dopo ogni
      // risposta, anche un errore. Il metodo tornava da solo su «Contanti», e
      // riprovando sarebbe finito quello sulla ricevuta.
      onSubmit={e => {
        e.preventDefault()
        const dati = new FormData(e.currentTarget)
        startTransition(() => azione(dati))
      }}
      className="space-y-4 max-w-xl"
    >
      <input type="hidden" name="socio_id" value={socioId} />

      <div>
        <label htmlFor={`p-${socioId}-attivita`} className="block text-xs font-semibold text-gray-600 mb-1">
          Attività
        </label>
        <select
          id={`p-${socioId}-attivita`}
          name="attivita_id"
          required
          value={attivitaId}
          onChange={e => {
            setAttivitaId(e.target.value)
            setInizio('')
          }}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Scegli l&apos;attività…</option>
          {attivita.map(a => {
            const d = disponibilitaAttivita(a, annoSportivo, periodiPagati)
            return (
              <option key={a.id} value={a.id} disabled={d !== 'si'}>
                {a.nome_attivita}
                {a.prezzo_base != null ? ` — €${a.prezzo_base}` : ''}
                {d === 'stagione' ? ' — finirebbe oltre la stagione' : ''}
                {d === 'coperto' ? ` — già pagato fino al ${formattaGiorno(coperturaFinoAl(a, periodiPagati))}` : ''}
              </option>
            )
          })}
        </select>
      </div>

      {conPeriodo && (
        <fieldset>
          <legend className="block text-xs font-semibold text-gray-600 mb-1">Da quando parte</legend>
          <div className="grid sm:grid-cols-2 gap-2">
            {INIZI.map(i => {
              const ok = ammesse[i] && libere[i]
              return (
                <label
                  key={i}
                  className={`${CLASSE_OPZIONE} ${
                    ok ? 'border-gray-200 bg-white cursor-pointer' : 'border-gray-200 bg-gray-100 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="radio"
                    name="inizio"
                    value={i}
                    required
                    disabled={!ok}
                    checked={inizio === i}
                    onChange={() => setInizio(i)}
                    className="accent-blue-600 shrink-0"
                  />
                  <span>
                    <span className="block font-semibold text-gray-800">{etichettaInizio(i)}</span>
                    {!ok && (
                      <span className="block text-[11px] text-gray-500">
                        {ammesse[i] ? `già pagato fino al ${formattaGiorno(copertura)}` : 'finirebbe oltre la stagione'}
                      </span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="block text-xs font-semibold text-gray-600 mb-1">Come ha pagato</legend>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {METODI_PAGAMENTO.map(m => (
            <label key={m.valore} className={`${CLASSE_OPZIONE} border-gray-200 bg-white cursor-pointer`}>
              <input
                type="radio"
                name="metodo_pagamento"
                value={m.valore}
                required
                checked={metodo === m.valore}
                onChange={() => setMetodo(m.valore)}
                className="accent-blue-600 shrink-0"
              />
              <span className="font-semibold text-gray-800">{m.etichetta}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {pronto && (
        <div className="rounded-xl bg-white border border-blue-200 px-4 py-3 flex items-start justify-between gap-3">
          <div className="text-xs text-gray-500 space-y-0.5">
            {periodo && (
              <p className="font-semibold text-gray-800">
                dal {formattaGiorno(periodo.dataInizio)} al {formattaGiorno(periodo.dataFine)}
              </p>
            )}
            {quota > 0 && (
              <p>€{prezzo} + €{quota} di quota tesseramento (primo pagamento della stagione)</p>
            )}
          </div>
          <p className="text-xl font-extrabold text-gray-900 shrink-0">€{prezzo + quota}</p>
        </div>
      )}

      {esito?.ok === false && <p className="text-sm text-red-600">{esito.error}</p>}

      <p className="text-[11px] text-gray-500 leading-relaxed">
        Registra solo soldi già ricevuti: la ricevuta viene numerata e spedita subito al socio.
      </p>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={inCorso || !pronto}
          className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 transition-colors inline-flex items-center gap-2"
        >
          {inCorso && <Spinner className="h-4 w-4" />}
          {inCorso ? 'Registrazione…' : 'Registra ed emetti la ricevuta'}
        </button>
        {chiudi}
      </div>
    </form>
  )
}
