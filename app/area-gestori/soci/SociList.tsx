'use client'

import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type { Decisione } from '@/lib/storicoDecisioni'
import { ordinaSoci, type Colonna, type Verso } from '@/lib/ordinaSoci'
import {
  filtraSoci, quantiFiltriAttivi, FILTRI_VUOTI,
  VOCI_FREQUENZA, VOCI_CERTIFICATO, VOCI_ISCRITTO, type Filtri,
} from '@/lib/filtraSoci'
import { formattaGiorno } from '@/lib/abbonamento'
import { SchedaSocio, type Socio } from './SchedaSocio'
import type { AttivitaAListino } from './RegistraPagamento'
import { badgeScadenza, badgeFrequenza, formatData } from './pastiglie'

/* Le regole di ordinamento stanno in `lib/ordinaSoci.ts`: hanno due eccezioni
   volute (certificato e frequenza si ordinano per urgenza, non per valore) e
   dentro un file di JSX non si potevano provare senza aprire un browser. */

const CLASSE_FILTRO =
  'w-full min-w-[7rem] px-2 py-1.5 text-xs font-normal border border-gray-200 rounded-lg bg-white ' +
  'text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500'

const CLASSE_FILTRO_TELEFONO =
  'mt-1 w-full px-3 py-2.5 text-sm font-normal border border-gray-200 rounded-xl bg-white ' +
  'text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500'

const INTESTAZIONI: { chiave: Colonna; testo: string }[] = [
  { chiave: 'socio', testo: 'Socio' },
  { chiave: 'frequenza', testo: 'Frequenza' },
  { chiave: 'certificato', testo: 'Certificato' },
  { chiave: 'iscritto', testo: 'Iscritto il' },
  { chiave: 'email', testo: 'Email' },
  { chiave: 'telefono', testo: 'Telefono' },
]

/* Su telefono non ci sono le intestazioni da toccare: gli ordini che servono
   stanno in una tendina. */
const ORDINI: { valore: string; testo: string; colonna: Colonna; verso: Verso }[] = [
  { valore: 'socio', testo: 'Cognome', colonna: 'socio', verso: 'su' },
  { valore: 'frequenza', testo: 'Frequenza: prima chi scade', colonna: 'frequenza', verso: 'su' },
  { valore: 'certificato', testo: 'Certificato: prima chi scade', colonna: 'certificato', verso: 'su' },
  { valore: 'iscritto', testo: 'Ultimi iscritti', colonna: 'iscritto', verso: 'giu' },
]

/* -------------------------------------------------------------------- */

export function SociList({
  soci,
  decisioniPerSocio = {},
  attivita,
  annoSportivo,
}: {
  soci: Socio[]
  /**
   * Lo storico di ogni socio, già pronto: arriva dalla pagina in una lettura
   * sola invece di una richiesta per riga aperta. Non è filtrato per stagione
   * di proposito — la lista mostra i soci della stagione scelta, ma la storia
   * di una persona non si ferma a fine agosto.
   */
  decisioniPerSocio?: Record<string, Decisione[]>
  attivita: AttivitaAListino[]
  /** La stagione in corso, non quella scelta per l'elenco: si paga solo questa. */
  annoSportivo: string
}) {
  // Quale scheda e' aperta sta nell'indirizzo, non in uno stato: su telefono il
  // gesto «indietro» e' il modo naturale di chiudere, e deve tornare
  // all'elenco invece di uscire dalla pagina.
  const parametri = useSearchParams()
  const aperto = parametri.get('socio')
  // «Indietro» non e' immediato: un doppio tocco su chiudi tornerebbe indietro
  // due volte, uscendo dall'elenco.
  const inChiusura = useRef(false)
  const [colonna, setColonna] = useState<Colonna>('socio')
  const [verso, setVerso] = useState<Verso>('su')
  const [filtri, setFiltri] = useState<Filtri>(FILTRI_VUOTI)
  // La riga dei filtri sta nascosta finche' non serve: su venti soci la si usa
  // di rado, e sei caselle sempre aperte sopra la tabella la allontanano.
  const [mostraFiltri, setMostraFiltri] = useState(false)

  const attivi = quantiFiltriAttivi(filtri)
  const cambia = (campo: keyof Filtri, valore: string) =>
    setFiltri(f => ({ ...f, [campo]: valore }) as Filtri)

  function ordinaPer(c: Colonna) {
    if (c === colonna) {
      setVerso(v => (v === 'su' ? 'giu' : 'su'))
      return
    }
    setColonna(c)
    // Cambiando colonna si riparte sempre dal verso naturale: più urgente
    // prima per certificato e frequenza, A–Z o dal più vecchio per le altre.
    // Ereditare il verso della colonna precedente confonde.
    setVerso('su')
  }

  const righe = useMemo(
    () => ordinaSoci(filtraSoci(soci, filtri), colonna, verso),
    [soci, filtri, colonna, verso]
  )

  const socioAperto = aperto ? soci.find(s => s.id === aperto) ?? null : null

  function apriScheda(id: string) {
    inChiusura.current = false
    const p = new URLSearchParams(parametri.toString())
    p.set('socio', id)
    window.history.pushState({ schedaAperta: true }, '', `?${p.toString()}`)
  }

  function chiudiScheda() {
    if (inChiusura.current) return
    inChiusura.current = true
    // Se la scheda l'ha aperta questa pagina si torna indietro, cosi' non resta
    // una voce in piu' da attraversare. Se si e' arrivati da un collegamento,
    // «indietro» porterebbe altrove: si toglie solo il parametro.
    if (window.history.state?.schedaAperta) {
      window.history.back()
      return
    }
    const p = new URLSearchParams(parametri.toString())
    p.delete('socio')
    window.history.replaceState(null, '', p.size > 0 ? `?${p.toString()}` : window.location.pathname)
  }

  const ordineScelto = ORDINI.find(o => o.colonna === colonna && o.verso === verso)?.valore ?? ''

  return (
    <>
      <div className="bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-3xl border border-gray-100 p-4 sm:p-5">
        <div className="flex gap-2">
          <input
            type="text"
            value={filtri.ovunque}
            onChange={e => cambia('ovunque', e.target.value)}
            placeholder="Cerca per nome, email o telefono…"
            className="flex-1 min-w-0 px-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={() => setMostraFiltri(v => !v)}
            aria-expanded={mostraFiltri}
            className={`shrink-0 px-3 py-2.5 text-sm font-semibold rounded-xl border transition-colors ${
              attivi > 0
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            Filtri{attivi > 0 ? ` (${attivi})` : ''}
          </button>
          {/* Il pulsante per azzerare compare **solo con un filtro acceso**, e
              accanto al conteggio: e' la via d'uscita da "la lista e' vuota e
              non capisco perche'". */}
          {attivi > 0 && (
            <button
              type="button"
              onClick={() => setFiltri(FILTRI_VUOTI)}
              className="shrink-0 px-3 py-2.5 text-sm font-semibold rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors"
            >
              Azzera
            </button>
          )}
        </div>

        {/* Su telefono i filtri non possono stare sotto le intestazioni, che
            non ci sono. Cognome, email e telefono li trova gia' la ricerca. */}
        {mostraFiltri && (
          <div className="md:hidden grid grid-cols-2 gap-3 mt-3">
            {([
              { campo: 'frequenza', testo: 'Frequenza', vuoto: 'Tutte', voci: VOCI_FREQUENZA },
              { campo: 'certificato', testo: 'Certificato', vuoto: 'Tutti', voci: VOCI_CERTIFICATO },
              { campo: 'iscritto', testo: 'Iscritto', vuoto: 'Da sempre', voci: VOCI_ISCRITTO },
            ] as const).map(f => (
              <label key={f.campo} className="block text-xs font-semibold text-gray-500">
                {f.testo}
                <select
                  value={filtri[f.campo]}
                  onChange={e => cambia(f.campo, e.target.value)}
                  className={CLASSE_FILTRO_TELEFONO}
                >
                  <option value="">{f.vuoto}</option>
                  {f.voci.map(v => (
                    <option key={v.valore} value={v.valore}>{v.testo}</option>
                  ))}
                </select>
              </label>
            ))}
            <label className="block text-xs font-semibold text-gray-500">
              Ordina per
              <select
                value={ordineScelto}
                onChange={e => {
                  const o = ORDINI.find(x => x.valore === e.target.value)
                  if (!o) return
                  setColonna(o.colonna)
                  setVerso(o.verso)
                }}
                className={CLASSE_FILTRO_TELEFONO}
              >
                {ordineScelto === '' && <option value="">Scelto dal computer</option>}
                {ORDINI.map(o => (
                  <option key={o.valore} value={o.valore}>{o.testo}</option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      <div className="bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-3xl border border-gray-100 border-t-[6px] border-t-blue-600 overflow-hidden">
        {righe.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-10 px-6">
            {soci.length === 0 ? 'Nessun socio trovato.' : 'Nessun risultato per questa ricerca.'}
          </p>
        ) : (
          <>
            {/* Su un telefono la tabella non ci sta: scorrerla di lato per
                leggere una riga era scomodo. Qui resta chi e' e le due cose
                che chiedono di agire; il resto sta nella scheda. */}
            <ul className="md:hidden divide-y divide-gray-100">
              {righe.map(s => {
                const cert = badgeScadenza(s.scadenzaCert)
                const freq = badgeFrequenza(s.frequenzaFinoAl)
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => apriScheda(s.id)}
                      className="w-full text-left px-4 py-3.5 flex items-center gap-3 active:bg-blue-50 transition-colors"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-sm text-gray-900 break-words">
                          {s.cognome} {s.nome}
                        </span>
                        <span className="block text-xs text-gray-500 mt-0.5">
                          {s.frequenzaFinoAl
                            ? `Frequenza fino al ${formattaGiorno(s.frequenzaFinoAl)}`
                            : 'Nessuna frequenza pagata'}
                          {s.frequenze.length > 1 && ` (+${s.frequenze.length - 1})`}
                        </span>
                        <span className="flex flex-wrap gap-1.5 mt-1.5">
                          {s.frequenzaFinoAl && (
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${freq.cls}`}>
                              {freq.label}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${cert.cls}`}>
                            Cert. {cert.label.toLowerCase()}
                          </span>
                          {s.richiestaInAttesa && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-700">
                              Richiesta in attesa
                            </span>
                          )}
                          {s.nuovoIscritto && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700">
                              Nuovo
                            </span>
                          )}
                        </span>
                      </span>
                      <span aria-hidden className="text-gray-300 text-xl leading-none shrink-0">›</span>
                    </button>
                  </li>
                )
              })}
            </ul>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    {INTESTAZIONI.map((h, i) => {
                      const attiva = colonna === h.chiave
                      return (
                        <th
                          key={h.chiave}
                          scope="col"
                          aria-sort={attiva ? (verso === 'su' ? 'ascending' : 'descending') : 'none'}
                          className={`text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${
                            attiva ? 'text-blue-700' : 'text-gray-500'
                          } ${i === 0 ? 'sticky left-0 z-20 bg-gray-50' : ''}`}
                        >
                          <button
                            type="button"
                            onClick={() => ordinaPer(h.chiave)}
                            className="w-full text-left px-3 py-2.5 hover:text-blue-700 transition-colors"
                          >
                            {h.testo}
                            <span className={`ml-1 ${attiva ? '' : 'text-gray-300'}`}>
                              {attiva ? (verso === 'su' ? '▲' : '▼') : '↕'}
                            </span>
                          </button>
                        </th>
                      )
                    })}
                    <th
                      scope="col"
                      className="text-[10px] font-bold uppercase tracking-wide text-gray-500 px-3 py-2.5 whitespace-nowrap"
                    >
                      Documenti
                    </th>
                  </tr>

                  {/* La riga dei filtri sta **dentro la tabella, sotto le
                      intestazioni**: ogni controllo cade nella colonna che
                      filtra, e scorre insieme a lei. Sopra la tabella
                      avrebbe voluto dire ripetere il nome di ogni colonna
                      accanto alla sua casella. */}
                  {mostraFiltri && (
                    <tr className="border-b border-gray-200 bg-gray-50">
                      <th scope="col" className="sticky left-0 z-20 bg-gray-50 px-3 pb-2.5 font-normal">
                        <input
                          type="text"
                          value={filtri.socio}
                          onChange={e => cambia('socio', e.target.value)}
                          placeholder="Cognome"
                          aria-label="Filtra per cognome o nome"
                          className={CLASSE_FILTRO}
                        />
                      </th>

                      <th scope="col" className="px-3 pb-2.5 font-normal">
                        <select
                          value={filtri.frequenza}
                          onChange={e => cambia('frequenza', e.target.value)}
                          aria-label="Filtra per stato della frequenza"
                          className={CLASSE_FILTRO}
                        >
                          <option value="">Tutte</option>
                          {VOCI_FREQUENZA.map(v => (
                            <option key={v.valore} value={v.valore}>{v.testo}</option>
                          ))}
                        </select>
                      </th>

                      <th scope="col" className="px-3 pb-2.5 font-normal">
                        <select
                          value={filtri.certificato}
                          onChange={e => cambia('certificato', e.target.value)}
                          aria-label="Filtra per stato del certificato"
                          className={CLASSE_FILTRO}
                        >
                          <option value="">Tutti</option>
                          {VOCI_CERTIFICATO.map(v => (
                            <option key={v.valore} value={v.valore}>{v.testo}</option>
                          ))}
                        </select>
                      </th>

                      <th scope="col" className="px-3 pb-2.5 font-normal">
                        <select
                          value={filtri.iscritto}
                          onChange={e => cambia('iscritto', e.target.value)}
                          aria-label="Filtra per data di iscrizione"
                          className={CLASSE_FILTRO}
                        >
                          <option value="">Da sempre</option>
                          {VOCI_ISCRITTO.map(v => (
                            <option key={v.valore} value={v.valore}>{v.testo}</option>
                          ))}
                        </select>
                      </th>

                      <th scope="col" className="px-3 pb-2.5 font-normal">
                        <input
                          type="text"
                          value={filtri.email}
                          onChange={e => cambia('email', e.target.value)}
                          placeholder="Indirizzo"
                          aria-label="Filtra per email"
                          className={CLASSE_FILTRO}
                        />
                      </th>

                      <th scope="col" className="px-3 pb-2.5 font-normal">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={filtri.telefono}
                          onChange={e => cambia('telefono', e.target.value)}
                          placeholder="Numero"
                          aria-label="Filtra per telefono"
                          className={CLASSE_FILTRO}
                        />
                      </th>

                      {/* I documenti non si filtrano: sono due bottoni, non un
                          valore. */}
                      <th scope="col" className="px-3 pb-2.5" />
                    </tr>
                  )}
                </thead>

                <tbody>
                  {righe.map(s => {
                    const certBadge = badgeScadenza(s.scadenzaCert)
                    const abBadge = badgeFrequenza(s.frequenzaFinoAl)
                    const apertoQui = aperto === s.id

                    return (
                      <tr
                        key={s.id}
                        className={`border-b border-gray-100 last:border-0 align-top ${
                          apertoQui ? 'bg-blue-50/50' : 'hover:bg-gray-50/60'
                        }`}
                      >
                        <td className={`px-3 py-3 sticky left-0 z-10 ${apertoQui ? 'bg-[#F4F8FF]' : 'bg-white'}`}>
                          <button
                            type="button"
                            onClick={() => apriScheda(s.id)}
                            className="font-bold text-sm text-gray-900 hover:text-blue-700 hover:underline whitespace-nowrap text-left transition-colors"
                          >
                            {s.cognome} {s.nome}
                          </button>
                          {s.nuovoIscritto && (
                            <span className="block w-fit mt-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-blue-100 text-blue-700">
                              🆕 Nuovo iscritto
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${abBadge.cls}`}>
                            {abBadge.label}
                          </span>
                          {s.frequenze.map(f => (
                            <p key={f.attivita + f.fine} className="text-[10px] text-gray-500 mt-1">
                              <span className="font-semibold text-gray-700">fino al {formattaGiorno(f.fine)}</span>
                              <span className="text-gray-400"> · {f.attivita}</span>
                            </p>
                          ))}
                          {s.richiestaInAttesa && (
                            <span className="inline-block mt-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-blue-50 text-blue-700">
                              Richiesta in attesa: {s.richiestaInAttesa}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${certBadge.cls}`}>
                            {certBadge.label}
                          </span>
                          {s.scadenzaCert && (
                            <p className="text-[10px] text-gray-400 mt-1">{formatData(s.scadenzaCert)}</p>
                          )}
                        </td>

                        <td className="px-3 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {formatData(s.dataRegistrazione)}
                        </td>

                        <td className="px-3 py-3 text-xs text-gray-500">
                          {s.email ? (
                            <a href={`mailto:${s.email}`} className="hover:text-blue-700 transition-colors">
                              {s.email}
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="px-3 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {s.telefono ? (
                            <a href={`tel:${s.telefono}`} className="hover:text-blue-700 transition-colors">
                              {s.telefono}
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex gap-1.5">
                            {s.tesseramentoId && s.haModulo && (
                              <a
                                href={`/api/modulo-download?tesseramento_id=${encodeURIComponent(s.tesseramentoId)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Modulo firmato"
                                aria-label={`Modulo firmato di ${s.cognome} ${s.nome}`}
                                className="text-xs px-2 py-1 bg-blue-50 border border-blue-200 rounded-lg text-blue-700 hover:bg-blue-100 transition-colors"
                              >
                                📄
                              </a>
                            )}
                            {s.tesseramentoId && s.haCertificato && (
                              <a
                                href={`/api/certificato-download?tesseramento_id=${encodeURIComponent(s.tesseramentoId)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Certificato medico"
                                aria-label={`Certificato medico di ${s.cognome} ${s.nome}`}
                                className="text-xs px-2 py-1 bg-green-50 border border-green-200 rounded-lg text-green-700 hover:bg-green-100 transition-colors"
                              >
                                🩺
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

          </>
        )}
      </div>

      <p className="text-[11px] text-gray-400 px-2">
        {righe.length} {righe.length === 1 ? 'socio' : 'soci'}
        {attivi > 0 ? ` su ${soci.length}, con ${attivi} ${attivi === 1 ? 'filtro' : 'filtri'}` : ''}
        <span className="hidden md:inline">
          {' · tocca un nome per aprire la scheda, l’intestazione di una colonna per ordinare'}
        </span>
      </p>

      {socioAperto && (
        <SchedaSocio
          key={socioAperto.id}
          socio={socioAperto}
          storico={decisioniPerSocio[socioAperto.id] ?? []}
          attivita={attivita}
          annoSportivo={annoSportivo}
          onChiudi={chiudiScheda}
        />
      )}
    </>
  )
}
