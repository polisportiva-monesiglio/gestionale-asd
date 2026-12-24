'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ListaDecisioni } from '../ListaDecisioni'
import type { Decisione } from '@/lib/storicoDecisioni'
import { contattoDi, linkWhatsAppSemplice, type DatiSocio } from '@/lib/contattiSocio'
import { formattaGiorno } from '@/lib/abbonamento'
import { CAMPI } from '@/lib/correzioniSoci'
import { ModificaSocio, type SocioDaCorreggere } from './ModificaSocio'
import { RegistraPagamento, type AttivitaAListino, type SituazionePagamenti } from './RegistraPagamento'
import { badgeScadenza, formatData } from './pastiglie'
import { PastigliaPagamenti, RighePagamenti } from './StatoPagamenti'
import type { Copertura, Situazione } from '@/lib/situazionePagamenti'

export type Socio = {
  id: string
  nome: string
  cognome: string
  email: string | null
  telefono: string | null
  dataRegistrazione: string | null
  scadenzaCert: string | null
  /** Com'e' messo oggi coi pagamenti: vedi `lib/situazionePagamenti.ts`. */
  situazione: Situazione
  etichettaPagamenti: string
  coperture: Copertura[]
  frequenzaFinoAl: string | null
  richiestaInAttesa: string | null
  /** La richiesta da decidere, per lasciare il segno di chi ha scritto. */
  richiestaId: string | null
  /** Il collegamento per ricordargli di pagare, e chi l'ha gia' fatto. Null se non serve. */
  sollecito: { href: string; il: string | null; da: string | null } | null
  tesseramentoId: string | null
  haModulo: boolean
  haCertificato: boolean
  nuovoIscritto: boolean
  contatti: DatiSocio
  daCorreggere: SocioDaCorreggere
  perPagamento: SituazionePagamenti
}

const TITOLO = 'text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-2'
const AZIONE =
  'flex-1 min-w-[6rem] inline-flex items-center justify-center rounded-xl border px-3 py-2.5 ' +
  'text-sm font-semibold transition-colors'

/**
 * Tutto quello che si sa di un socio, e quello che un gestore puo' farci.
 *
 * Su telefono copre lo schermo, sul computer sta di lato. E' un `<dialog>` vero
 * e non un riquadro disegnato sopra: il browser tiene il fuoco dentro, chiude
 * con Esc e rende inerte l'elenco che sta sotto.
 */
export function SchedaSocio({
  socio: s,
  storico,
  attivita,
  annoSportivo,
  onChiudi,
}: {
  socio: Socio
  storico: Decisione[]
  attivita: AttivitaAListino[]
  annoSportivo: string
  onChiudi: () => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [paga, setPaga] = useState(false)
  const [corregge, setCorregge] = useState(false)

  useEffect(() => {
    const d = dialogo.current
    if (d && !d.open) d.showModal()
    // Senza, scorrendo la scheda fino in fondo comincerebbe a scorrere
    // l'elenco, e chiudendo ci si ritroverebbe su un altro socio.
    const prima = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prima
      d?.close()
    }
  }, [])

  // WhatsApp si apre in un'altra scheda e il segno lo scrive la rotta: tornando
  // qui si rilegge, se no «Avvisato da…» comparirebbe solo ricaricando.
  const router = useRouter()
  const sollecitoAperto = useRef(false)
  useEffect(() => {
    function alRitorno() {
      if (document.visibilityState !== 'visible' || !sollecitoAperto.current) return
      sollecitoAperto.current = false
      router.refresh()
    }
    document.addEventListener('visibilitychange', alRitorno)
    window.addEventListener('focus', alRitorno)
    return () => {
      document.removeEventListener('visibilitychange', alRitorno)
      window.removeEventListener('focus', alRitorno)
    }
  }, [router])

  const contatto = contattoDi(s.contatti)
  // Con una richiesta da decidere si passa dalla rotta che lascia il segno
  // «gia' contattato», come dalla Dashboard: se no due gestori scrivono alla
  // stessa persona. Senza richiesta non c'e' niente da segnare.
  const whatsapp = contatto.telefono && s.richiestaId
    ? `/area-gestori/contatta/${s.richiestaId}`
    : linkWhatsAppSemplice(contatto)

  const certificato = badgeScadenza(s.scadenzaCert)
  const anagrafica = s.daCorreggere as unknown as Record<string, unknown>
  const genitore = s.contatti.minorenne
    ? [s.contatti.genitore_cognome, s.contatti.genitore_nome].filter(Boolean).join(' ')
    : ''

  return (
    <dialog
      ref={dialogo}
      aria-labelledby="titolo-scheda"
      onCancel={e => {
        e.preventDefault()
        onChiudi()
      }}
      // Il tocco fuori dal pannello arriva al <dialog> stesso; dentro, arriva
      // ai figli.
      onClick={e => {
        if (e.target === e.currentTarget) onChiudi()
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none sm:max-w-lg bg-transparent text-gray-800 backdrop:bg-black/30"
    >
      <div className="h-full overflow-y-auto overscroll-contain bg-white shadow-2xl">
        <div className="sticky top-0 z-10 bg-white border-b border-gray-100 px-4 sm:px-6 py-3 flex items-center gap-3">
          <button
            type="button"
            onClick={onChiudi}
            className="shrink-0 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
          >
            ‹ Soci
          </button>
          <div className="min-w-0">
            <h2 id="titolo-scheda" className="text-base font-extrabold text-gray-900 leading-tight break-words">
              {s.cognome} {s.nome}
            </h2>
            {(s.nuovoIscritto || s.contatti.minorenne) && (
              <p className="text-[11px] text-gray-500">
                {[s.nuovoIscritto && '🆕 Nuovo iscritto', s.contatti.minorenne && 'Minorenne'].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-6 pb-12">
          {/* Prima di tutto se ha pagato: e' il motivo per cui si apre. */}
          <section aria-label="Pagamenti" className="rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-2">
            <PastigliaPagamenti socio={s} grande />
            <div className="text-sm">
              <RighePagamenti socio={s} annoSportivo={annoSportivo} />
              {s.perPagamento.quotaVersata && (
                <span className="block text-gray-500 mt-0.5">Quota associativa {annoSportivo} versata</span>
              )}
            </div>
          </section>

          {/* Le tre cose che servono subito: pagamento, contatti, documenti. */}
          <div className="space-y-3">
            {paga ? (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
                <p className={TITOLO}>Registra pagamento</p>
                <RegistraPagamento
                  socioId={s.id}
                  situazione={s.perPagamento}
                  attivita={attivita}
                  annoSportivo={annoSportivo}
                  onChiudi={() => setPaga(false)}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPaga(true)}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-4 py-3 transition-colors"
              >
                Registra pagamento
              </button>
            )}

            {s.sollecito && contatto.telefono && (
              <a
                href={s.sollecito.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => { sollecitoAperto.current = true }}
                className={`w-full ${AZIONE} ${
                  s.sollecito.il
                    ? 'border-gray-200 text-gray-700 hover:bg-gray-50'
                    : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {s.sollecito.il ? 'Ricorda di nuovo su WhatsApp' : 'Ricorda di pagare su WhatsApp'}
              </a>
            )}

            {(contatto.telefono || contatto.email) ? (
              <div>
                {contatto.perConto && (
                  <p className="text-xs text-gray-500 mb-1.5">
                    Si contatta <strong className="text-gray-700">{contatto.destinatario}</strong>, per {contatto.perConto}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {contatto.telefono && (
                    <a href={`tel:${contatto.telefono}`} className={`${AZIONE} border-gray-200 text-gray-700 hover:bg-gray-50`}>
                      Chiama
                    </a>
                  )}
                  {whatsapp && (
                    <a
                      href={whatsapp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${AZIONE} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}
                    >
                      WhatsApp
                    </a>
                  )}
                  {contatto.email && (
                    <a href={`mailto:${contatto.email}`} className={`${AZIONE} border-gray-200 text-gray-700 hover:bg-gray-50`}>
                      Email
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500">Nessun contatto registrato.</p>
            )}

            {s.tesseramentoId && (s.haModulo || s.haCertificato) && (
              <div className="flex flex-wrap gap-2">
                {s.haModulo && (
                  <a
                    href={`/api/modulo-download?tesseramento_id=${encodeURIComponent(s.tesseramentoId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${AZIONE} border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}
                  >
                    📄 Modulo firmato
                  </a>
                )}
                {s.haCertificato && (
                  <a
                    href={`/api/certificato-download?tesseramento_id=${encodeURIComponent(s.tesseramentoId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${AZIONE} border-green-200 bg-green-50 text-green-700 hover:bg-green-100`}
                  >
                    🩺 Certificato
                  </a>
                )}
              </div>
            )}
          </div>

          <section>
            <h3 className={TITOLO}>Certificato medico</h3>
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${certificato.cls}`}>{certificato.label}</span>
            {s.scadenzaCert && <span className="text-sm ml-2">scadenza {formatData(s.scadenzaCert)}</span>}
          </section>

          <section>
            <h3 className={TITOLO}>Dati</h3>
            {corregge ? (
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <ModificaSocio socio={s.daCorreggere} onFatto={() => setCorregge(false)} />
              </div>
            ) : (
              <>
                <dl className="divide-y divide-gray-100 border-y border-gray-100">
                  {[
                    ...CAMPI.filter(c => c.chiave !== 'nome' && c.chiave !== 'cognome').map(c => ({
                      nome: c.etichetta,
                      valore: c.tipo === 'data'
                        ? formattaGiorno(anagrafica[c.chiave] as string | null)
                        : (anagrafica[c.chiave] as string | null) || '—',
                    })),
                    { nome: 'Email', valore: s.email || '—' },
                    ...(genitore ? [{ nome: 'Genitore', valore: genitore }] : []),
                    { nome: 'Iscritto il', valore: formatData(s.dataRegistrazione) },
                  ].map(r => (
                    <div key={r.nome} className="flex justify-between gap-4 py-2 text-sm">
                      <dt className="text-gray-500 shrink-0">{r.nome}</dt>
                      <dd className="text-right font-medium text-gray-800 min-w-0 break-words">{r.valore}</dd>
                    </div>
                  ))}
                </dl>
                <button
                  type="button"
                  onClick={() => setCorregge(true)}
                  className="mt-3 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  Correggi i dati
                </button>
              </>
            )}
          </section>

          <section>
            <h3 className={TITOLO}>Storico richieste{storico.length > 0 ? ` (${storico.length})` : ''}</h3>
            <ListaDecisioni decisioni={storico} mostraSocio={false} />
          </section>
        </div>
      </div>
    </dialog>
  )
}
