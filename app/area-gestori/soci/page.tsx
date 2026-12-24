import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getAnnoSportivo } from '@/lib/stagione'
import { SociList } from './SociList'
import { StagioneSelect } from './StagioneSelect'
import { leggiDecisioni, type Decisione } from '@/lib/storicoDecisioni'
import { situazionePagamenti } from '@/lib/situazionePagamenti'
import { GIORNI_SCADUTA_DA_RICHIAMARE } from '@/lib/scadenzeFrequenza'
import { giorniAllaScadenza } from '@/lib/analisi'

const GIORNI_NUOVO_ISCRITTO = 7

function calcolaSogliaNuovoIscritto(giorni: number): number {
  return Date.now() - giorni * 24 * 60 * 60 * 1000
}

export default async function ListaSociPage({
  searchParams,
}: {
  searchParams: Promise<{ stagione?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: gestore } = await supabase
    .from('gestori')
    .select('nome')
    .eq('user_id', user.id)
    .eq('attivo', true)
    .maybeSingle()

  if (!gestore) redirect('/auth/non-autorizzato')

  const annoCorrente = getAnnoSportivo()
  const { stagione: stagioneParam } = await searchParams
  const stagioneSelezionata = stagioneParam || annoCorrente
  const sogliaNuovoIscritto = calcolaSogliaNuovoIscritto(GIORNI_NUOVO_ISCRITTO)

  const [{ data: tessStagioni }, { data: abbStagioni }] = await Promise.all([
    supabase.from('tesseramenti_annuali').select('anno_sportivo'),
    supabase.from('abbonamenti_soci').select('anno_sportivo'),
  ])

  const stagioniDisponibili = Array.from(
    new Set([
      annoCorrente,
      ...(tessStagioni ?? []).map(t => t.anno_sportivo),
      ...(abbStagioni ?? []).map(a => a.anno_sportivo).filter((s): s is string => !!s),
    ])
  ).sort((a, b) => b.localeCompare(a))

  // Per registrare un pagamento: il listino e' uguale per tutti, e vale sempre
  // la stagione in corso, anche guardando l'elenco di una passata.
  const { data: attivita } = await supabase
    .from('catalogo_attivita')
    .select('id, nome_attivita, tipo, prezzo_base, durata_mesi')
    .eq('attivo', true)
    .order('tipo')
    .order('durata_mesi')
    .order('nome_attivita')

  const { data: sociRaw } = await supabase
    .from('soci')
    .select(`
      id, nome, cognome, email, telefono, data_registrazione,
      luogo_nascita, provincia_nascita, data_nascita, cf,
      indirizzo, cap, citta, provincia_residenza, minorenne,
      genitore_nome, genitore_cognome, genitore_email, genitore_recapito,
      sollecitato_il, sollecitato_da_nome,
      tesseramenti_annuali(id, anno_sportivo, data_scadenza_certificato, url_modulo_firmato_pdf, url_certificato_pdf),
      abbonamenti_soci(id, anno_sportivo, stato_pagamento, data_acquisto, attivita_id, data_inizio_validita, data_fine_validita, avvisato_rinnovo_il, avvisato_rinnovo_da_nome, catalogo_attivita(nome_attivita, tipo))
    `)
    .order('cognome')

  type RawSocio = {
    id: string
    nome: string
    cognome: string
    email: string | null
    telefono: string | null
    data_registrazione: string | null
    luogo_nascita: string | null
    provincia_nascita: string | null
    data_nascita: string | null
    cf: string | null
    indirizzo: string | null
    cap: string | null
    citta: string | null
    provincia_residenza: string | null
    minorenne: boolean | null
    genitore_nome: string | null
    genitore_cognome: string | null
    genitore_email: string | null
    genitore_recapito: string | null
    sollecitato_il: string | null
    sollecitato_da_nome: string | null
    tesseramenti_annuali: { id: string; anno_sportivo: string; data_scadenza_certificato: string | null; url_modulo_firmato_pdf: string | null; url_certificato_pdf: string | null }[] | null
    abbonamenti_soci: {
      id: string
      anno_sportivo: string | null
      stato_pagamento: string | null
      data_acquisto: string | null
      attivita_id: string | null
      data_inizio_validita: string | null
      data_fine_validita: string | null
      avvisato_rinnovo_il: string | null
      avvisato_rinnovo_da_nome: string | null
      catalogo_attivita: { nome_attivita: string; tipo: string | null }[] | { nome_attivita: string; tipo: string | null } | null
    }[] | null
  }

  const sociConStagione = ((sociRaw ?? []) as unknown as RawSocio[])
    .map(s => {
      const tess = (s.tesseramenti_annuali ?? []).find(t => t.anno_sportivo === stagioneSelezionata) ?? null
      const absCorrenti = (s.abbonamenti_soci ?? []).filter(a => a.anno_sportivo === stagioneSelezionata)
      // Di tutte le stagioni, come i pagamenti: una richiesta rimasta in attesa
      // da quella prima e' ancora da decidere.
      const pendenti = (s.abbonamenti_soci ?? []).filter(a => a.stato_pagamento === 'da_saldare')
      const abPending = pendenti[0]
      const unaAttivita = (a: (typeof absCorrenti)[number]) =>
        Array.isArray(a.catalogo_attivita) ? a.catalogo_attivita[0] ?? null : a.catalogo_attivita

      // Com'e' messo oggi, qualunque stagione si stia guardando: la domanda e'
      // se va detto di pagare a chi si ha davanti.
      const pagamenti = situazionePagamenti(
        (s.abbonamenti_soci ?? [])
          .filter(a => a.stato_pagamento === 'pagato')
          .map(a => ({
            id: a.id,
            attivitaId: a.attivita_id,
            tipo: unaAttivita(a)?.tipo ?? null,
            attivita: unaAttivita(a)?.nome_attivita ?? 'Periodo di frequenza',
            inizio: a.data_inizio_validita,
            fine: a.data_fine_validita,
          })),
        pendenti.map(a => ({ attivitaId: a.attivita_id, tipo: unaAttivita(a)?.tipo ?? null }))
      )

      // Il segno vale per cio' di cui parla: quello su un periodo sparisce da
      // solo col rinnovo, quello sul socio conta finche' non ha mai pagato.
      const periodoDaSollecitare = (s.abbonamenti_soci ?? []).find(a => a.id === pagamenti.daSollecitare)
      const sollecito = periodoDaSollecitare
        ? {
            href: `/area-gestori/contatta/${periodoDaSollecitare.id}?per=rinnovo`,
            il: periodoDaSollecitare.avvisato_rinnovo_il,
            da: periodoDaSollecitare.avvisato_rinnovo_da_nome,
          }
        : pagamenti.situazione === 'deve_pagare'
          ? { href: `/area-gestori/sollecita/${s.id}`, il: s.sollecitato_il, da: s.sollecitato_da_nome }
          : null

      const absStagioneInCorso = (s.abbonamenti_soci ?? []).filter(a => a.anno_sportivo === annoCorrente)

      const tesserato = (s.tesseramenti_annuali ?? []).some(t => t.anno_sportivo === annoCorrente)
      const quotaVersata = absStagioneInCorso.some(a => a.stato_pagamento === 'pagato')
      const iscrittoStagione =
        !!tess || absCorrenti.some(a => a.stato_pagamento === 'pagato' || a.stato_pagamento === 'da_saldare')
      // A inizio stagione chi non ha ancora rinnovato continua a venire: senza
      // questo, cercandolo per nome a settembre non si troverebbe nessuno.
      const ultimaFine = pagamenti.coperture.reduce<string | null>((m, c) => (c.fine && (!m || c.fine > m) ? c.fine : m), null)
      const daPoco =
        stagioneSelezionata === annoCorrente &&
        (pendenti.length > 0 || (!!ultimaFine && giorniAllaScadenza(ultimaFine) >= -GIORNI_SCADUTA_DA_RICHIAMARE))

      const nuovoIscritto = !!s.data_registrazione && new Date(s.data_registrazione).getTime() >= sogliaNuovoIscritto

      return {
        id: s.id,
        nome: s.nome,
        cognome: s.cognome,
        email: s.email,
        telefono: s.telefono,
        dataRegistrazione: s.data_registrazione,
        scadenzaCert: tess?.data_scadenza_certificato ?? null,
        situazione: pagamenti.situazione,
        etichettaPagamenti: pagamenti.etichetta,
        coperture: pagamenti.coperture,
        frequenzaFinoAl: pagamenti.finoAl,
        richiestaInAttesa: abPending ? unaAttivita(abPending)?.nome_attivita ?? 'Richiesta' : null,
        richiestaId: abPending?.id ?? null,
        sollecito,
        tesseramentoId: tess?.id ?? null,
        haModulo: !!tess?.url_modulo_firmato_pdf,
        haCertificato: !!tess?.url_certificato_pdf,
        nuovoIscritto,
        iscrittoStagione,
        inElenco: iscrittoStagione || daPoco,
        // Per un minorenne si contatta il genitore: lo decide `contattoDi`.
        contatti: {
          nome: s.nome,
          cognome: s.cognome,
          email: s.email,
          telefono: s.telefono,
          minorenne: s.minorenne,
          genitore_nome: s.genitore_nome,
          genitore_cognome: s.genitore_cognome,
          genitore_email: s.genitore_email,
          genitore_recapito: s.genitore_recapito,
        },
        perPagamento: {
          tesserato,
          inAttesa: pendenti.length > 0,
          quotaVersata,
          // Di tutte le stagioni: fra il 15 e il 31 agosto i giorni gia'
          // pagati stanno in quella precedente.
          periodiPagati: (s.abbonamenti_soci ?? [])
            .filter(a => a.stato_pagamento === 'pagato')
            .map(a => ({
              attivitaId: a.attivita_id,
              tipo: unaAttivita(a)?.tipo ?? null,
              fine: a.data_fine_validita,
            })),
        },
        // I campi che il gestore puo' correggere, tenuti a parte dal resto:
        // la tabella ne mostra alcuni, il modulo di correzione ne tocca altri,
        // e mescolarli renderebbe difficile capire quali finiscono dove.
        daCorreggere: {
          id: s.id,
          nome: s.nome,
          cognome: s.cognome,
          email: s.email,
          telefono: s.telefono,
          luogo_nascita: s.luogo_nascita,
          provincia_nascita: s.provincia_nascita,
          data_nascita: s.data_nascita,
          cf: s.cf,
          indirizzo: s.indirizzo,
          cap: s.cap,
          citta: s.citta,
          provincia_residenza: s.provincia_residenza,
          minorenne: s.minorenne,
          haModuloFirmato: !!tess?.url_modulo_firmato_pdf,
        },
      }
    })
    .filter(s => s.inElenco)

  const iscritti = sociConStagione.filter(s => s.iscrittoStagione).length
  const soci = sociConStagione.map(({ iscrittoStagione, inElenco, ...rest }) => rest)

  // Lo storico di tutti, raggruppato per socio, in una lettura sola. Senza
  // filtro di stagione: la lista mostra i soci della stagione scelta, ma
  // aprendo una persona si vuole vedere la sua storia intera.
  const { decisioni } = await leggiDecisioni(supabase)
  const decisioniPerSocio = decisioni.reduce<Record<string, Decisione[]>>((acc, d) => {
    if (!d.socioId) return acc
    ;(acc[d.socioId] ??= []).push(d)
    return acc
  }, {})

  return (
    <>

      <main className="min-h-screen bg-[#FAFAFA] py-10 px-4 font-sans text-gray-800">
        <div className="max-w-3xl mx-auto space-y-5">

          {/* Header */}
          <div className="bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-3xl border border-gray-100 p-5 sm:p-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <img src="/logo-asd-monesiglio.png" alt="Logo" className="w-11 h-11 object-contain" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-0.5">
                    ASD Polisportiva Monesiglio
                  </p>
                  <h1 className="text-lg font-extrabold text-gray-900 tracking-tight leading-tight">
                    Lista Soci
                  </h1>
                  <p className="text-xs text-gray-400 mt-0.5">{iscritti} iscritti</p>
                </div>
              </div>
              <Link
                href="/area-gestori"
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors px-3 py-1.5 border border-blue-200 rounded-xl"
              >
                ← Dashboard
              </Link>
            </div>
          </div>

          <StagioneSelect stagioni={stagioniDisponibili} selezionata={stagioneSelezionata} />

          {stagioneSelezionata !== annoCorrente && (
            <p className="text-xs text-gray-500 px-2">
              Sono i soci della stagione {stagioneSelezionata}, ma i pagamenti mostrati sono quelli di oggi.
            </p>
          )}

          <SociList
            soci={soci}
            decisioniPerSocio={decisioniPerSocio}
            attivita={attivita ?? []}
            annoSportivo={annoCorrente}
          />

        </div>
      </main>
    </>
  )
}
