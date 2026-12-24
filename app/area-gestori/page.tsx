import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getAnnoSportivo } from '@/lib/stagione'
import { AzioniRichiesta } from './AzioniRichiesta'
import { EsitiRichieste } from './EsitiRichieste'
import { etichettaInizio, formattaGiorno, coperturaFinoAl } from '@/lib/abbonamento'
import { MenuDrawer } from './MenuDrawer'
import { etichettaMetodo } from '@/lib/pagamenti'
import { contaPer, andamentoIscrizioni, giorniAllaScadenza } from '@/lib/analisi'
import { chiaveAmbito } from '@/lib/abbonamento'
import {
  ultimiPeriodi, statoCopertura, GIORNI_FREQUENZA_IN_SCADENZA, GIORNI_SCADUTA_DA_RICHIAMARE,
} from '@/lib/scadenzeFrequenza'
import { AvvisoRinnovo } from './AvvisoRinnovo'
import { ContattiRichiesta } from './ContattiRichiesta'
import type { DatiSocio } from '@/lib/contattiSocio'
import { statoInLista, type AbbonamentoGrezzo } from '@/lib/statoInLista'
import { SchedaGrafico, BarreOrizzontali, Colonne, Riquadro } from './Grafici'

function formatData(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function badgeScadenza(scadenza: string | null) {
  if (!scadenza) return { label: 'Mancante', cls: 'bg-gray-100 text-gray-500' }
  const days = Math.ceil((new Date(scadenza).getTime() - Date.now()) / 86400000)
  if (days < 0) return { label: 'Scaduto', cls: 'bg-red-100 text-red-600' }
  if (days <= 14) return { label: `Scade in ${days}g`, cls: 'bg-red-100 text-red-600' }
  if (days <= 30) return { label: `Scade in ${days}g`, cls: 'bg-yellow-100 text-yellow-700' }
  return { label: `Valido (${days}g)`, cls: 'bg-green-100 text-green-700' }
}

export default async function AreaGestoriPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: gestore } = await supabase
    .from('gestori')
    .select('nome, is_admin')
    .eq('user_id', user.id)
    .eq('attivo', true)
    .maybeSingle()

  if (!gestore) redirect('/auth/non-autorizzato')

  const annoSportivo = getAnnoSportivo()
  const oggi = new Date()
  const tra30Giorni = new Date(oggi.getTime() + 30 * 86400000).toISOString().slice(0, 10)
  const limiteRichiamo = new Date(oggi.getTime() - GIORNI_SCADUTA_DA_RICHIAMARE * 86400000).toISOString().slice(0, 10)

  const [
    { data: richiesteRaw },
    { data: certInScadenzaRaw },
    { data: impostazione },
    { data: tesseramentiRaw },
    { data: abbonamentiRaw },
    { data: recentiRaw },
    { data: sociRaw },
  ] = await Promise.all([
    // Senza filtro di stagione: una richiesta aspetta finche' qualcuno la
    // decide. Filtrando, il 15 agosto sparivano quelle mandate prima.
    supabase
      .from('abbonamenti_soci')
      .select(`
        id, anno_sportivo, socio_id, attivita_id, importo_tesseramento_uisp, prezzo_richiesto, metodo_pagamento, data_acquisto, note_socio,
        inizio_scelto, data_inizio_validita, data_fine_validita,
        contattato_il, contattato_da_nome,
        catalogo_attivita(nome_attivita, prezzo_base, tipo),
        soci(nome, cognome, email, telefono, minorenne, genitore_nome, genitore_cognome, genitore_email, genitore_recapito)
      `)
      .eq('stato_pagamento', 'da_saldare')
      .order('data_acquisto', { ascending: true }),
    supabase
      .from('tesseramenti_annuali')
      .select(`id, data_scadenza_certificato, soci(nome, cognome, email)`)
      .eq('anno_sportivo', annoSportivo)
      .lte('data_scadenza_certificato', tra30Giorni)
      .order('data_scadenza_certificato', { ascending: true }),
    supabase
      .from('impostazioni')
      .select('valore')
      .eq('chiave', 'codice_cassetta')
      .maybeSingle(),
    // Per i grafici. `timestamp_firma` e non `soci.data_registrazione`: la
    // seconda dice quando una persona si e' iscritta la prima volta in
    // assoluto, e a stagione nuova un socio che rinnova non comparirebbe mai
    // piu' nell'andamento.
    supabase
      .from('tesseramenti_annuali')
      .select('id, timestamp_firma')
      .eq('anno_sportivo', annoSportivo),
    supabase
      .from('abbonamenti_soci')
      .select(`
        id, socio_id, attivita_id, stato_pagamento, metodo_pagamento, data_fine_validita,
        catalogo_attivita(nome_attivita, tipo),
        soci(nome, cognome)
      `)
      .eq('anno_sportivo', annoSportivo),
    // Per le frequenze da rinnovare: senza filtro di stagione, se no il 1°
    // settembre sparirebbe proprio chi aveva il periodo fino al 31 agosto.
    supabase
      .from('abbonamenti_soci')
      .select(`
        id, socio_id, attivita_id, data_fine_validita,
        avvisato_rinnovo_il, avvisato_rinnovo_da_nome,
        catalogo_attivita(nome_attivita, tipo),
        soci(nome, cognome, email, telefono, minorenne, genitore_nome, genitore_cognome, genitore_email, genitore_recapito)
      `)
      .eq('stato_pagamento', 'pagato')
      .gte('data_fine_validita', limiteRichiamo),
    // Per «Deve pagare»: tutti i soci e tutte le stagioni, come nella lista.
    supabase
      .from('soci')
      .select(`
        id,
        tesseramenti_annuali(anno_sportivo),
        abbonamenti_soci(id, anno_sportivo, stato_pagamento, attivita_id, data_inizio_validita, data_fine_validita, catalogo_attivita(nome_attivita, tipo))
      `),
  ])

  type RawRichiesta = {
    id: string
    anno_sportivo: string | null
    socio_id: string
    attivita_id: string | null
    importo_tesseramento_uisp: number | null
    prezzo_richiesto: number | null
    metodo_pagamento: string | null
    data_acquisto: string | null
    note_socio: string | null
    inizio_scelto: string | null
    data_inizio_validita: string | null
    data_fine_validita: string | null
    contattato_il: string | null
    contattato_da_nome: string | null
    catalogo_attivita: { nome_attivita: string; prezzo_base: number | null; tipo: string | null }[] | { nome_attivita: string; prezzo_base: number | null; tipo: string | null } | null
    soci: DatiSocio[] | DatiSocio | null
  }

  const richiesteGrezze = ((richiesteRaw ?? []) as unknown as RawRichiesta[]).map(r => {
    const att = Array.isArray(r.catalogo_attivita) ? r.catalogo_attivita[0] : r.catalogo_attivita
    const s = Array.isArray(r.soci) ? r.soci[0] : r.soci
    const nomeAttivita = att?.nome_attivita ?? '—'
    return {
      id: r.id,
      stagione: r.anno_sportivo,
      nomeSocio: s ? `${s.nome} ${s.cognome}` : '—',
      emailSocio: s?.email ?? null,
      // Grezzo: chi contattare lo decide `ContattiRichiesta`, perche' per un
      // minorenne non e' il socio.
      socio: s ?? null,
      nomeAttivita,
      prezzoBase: Number(r.prezzo_richiesto ?? att?.prezzo_base ?? 0),
      uisp: Number(r.importo_tesseramento_uisp ?? 0),
      metodo: r.metodo_pagamento,
      dataRichiesta: r.data_acquisto,
      note: r.note_socio,
      inizioScelto: r.inizio_scelto,
      dataInizio: r.data_inizio_validita,
      dataFine: r.data_fine_validita,
      contattatoIl: r.contattato_il,
      contattatoDa: r.contattato_da_nome,
      socioId: r.socio_id,
      attivitaId: r.attivita_id,
      tipo: att?.tipo ?? null,
    }
  })

  /* ---------------- I conti per i grafici ---------------- */

  type RawAbbonamento = {
    id: string
    stato_pagamento: string | null
    metodo_pagamento: string | null
    data_fine_validita: string | null
    socio_id: string
    attivita_id: string | null
    catalogo_attivita: { nome_attivita: string; tipo: string | null }[] | { nome_attivita: string; tipo: string | null } | null
    soci: { nome: string; cognome: string }[] | { nome: string; cognome: string } | null
  }

  const abbonamenti = ((abbonamentiRaw ?? []) as unknown as RawAbbonamento[]).map(a => {
    const att = Array.isArray(a.catalogo_attivita) ? a.catalogo_attivita[0] : a.catalogo_attivita
    const s = Array.isArray(a.soci) ? a.soci[0] : a.soci
    return {
      id: a.id,
      stato: a.stato_pagamento,
      metodo: a.metodo_pagamento,
      fine: a.data_fine_validita,
      attivita: att?.nome_attivita ?? null,
      socio: s ? `${s.cognome} ${s.nome}` : 'Socio non trovato',
      socioId: a.socio_id,
      attivitaId: a.attivita_id,
      tipo: att?.tipo ?? null,
    }
  })

  const pagati = abbonamenti.filter(a => a.stato === 'pagato')

  type RawRecente = {
    id: string
    socio_id: string
    attivita_id: string | null
    data_fine_validita: string | null
    avvisato_rinnovo_il: string | null
    avvisato_rinnovo_da_nome: string | null
    catalogo_attivita: { nome_attivita: string; tipo: string | null }[] | { nome_attivita: string; tipo: string | null } | null
    soci: DatiSocio[] | DatiSocio | null
  }

  const recenti = ((recentiRaw ?? []) as unknown as RawRecente[]).map(r => {
    const att = Array.isArray(r.catalogo_attivita) ? r.catalogo_attivita[0] : r.catalogo_attivita
    const s = Array.isArray(r.soci) ? r.soci[0] : r.soci
    return {
      id: r.id,
      socioId: r.socio_id,
      attivitaId: r.attivita_id,
      tipo: att?.tipo ?? null,
      fine: r.data_fine_validita,
      attivita: att?.nome_attivita ?? 'Periodo di frequenza',
      socio: s ?? null,
      nomeSocio: s ? `${s.cognome ?? ''} ${s.nome ?? ''}`.trim() : 'Socio non trovato',
      avvisatoIl: r.avvisato_rinnovo_il,
      avvisatoDa: r.avvisato_rinnovo_da_nome,
    }
  })

  // Se la richiesta ripaga giorni gia' coperti. Il 29 settembre 2026 una
  // richiesta cosi' e' stata confermata senza che niente lo facesse notare:
  // il socio aveva scelto "dal mese in corso" pensando al mese dopo. Il sito
  // ora non la lascia piu' inviare, ma quelle gia' in coda e quelle fatte a
  // mano vanno fermate qui, prima che parta una ricevuta.
  const richieste = richiesteGrezze.map(r => {
    const copertura = r.attivitaId
      ? coperturaFinoAl(
          { id: r.attivitaId, tipo: r.tipo },
          // Anche i periodi recenti delle altre stagioni: ad agosto il doppio
          // pagamento sta a cavallo fra la vecchia e la nuova.
          [...pagati, ...recenti]
            .filter(p => p.socioId === r.socioId)
            .map(p => ({ attivitaId: p.attivitaId, tipo: p.tipo, fine: p.fine }))
        )
      : null
    const giaCopertaFinoAl = r.dataInizio && copertura && r.dataInizio <= copertura ? copertura : null
    return { ...r, giaCopertaFinoAl }
  })

  const andamento = andamentoIscrizioni(
    ((tesseramentiRaw ?? []) as { timestamp_firma: string | null }[]).map(t => t.timestamp_firma)
  )

  // Solo sui pagati: un metodo indicato in una richiesta ancora da confermare
  // e' un'intenzione, non un incasso, e mescolarlo falserebbe il conto.
  const metodi = contaPer(pagati, a => etichettaMetodo(a.metodo))

  // Su tutte le richieste invece, comprese le rifiutate: la domanda e' cosa
  // chiede la gente, e una richiesta rifiutata l'ha chiesta lo stesso.
  const tipiRichiesti = contaPer(abbonamenti, a => a.attivita)

  const GIORNI_DI_PREAVVISO = 30

  const attiviOggi = pagati.filter(a => a.fine !== null && giorniAllaScadenza(a.fine as string) >= 0).length

  // Le stesse persone che la Lista soci mostra toccando il riquadro.
  const situazioni = ((sociRaw ?? []) as unknown as {
    tesseramenti_annuali: { anno_sportivo: string }[] | null
    abbonamenti_soci: AbbonamentoGrezzo[] | null
  }[])
    .map(s => statoInLista(s, annoSportivo, annoSportivo))
    .filter(s => s.inElenco)
    .map(s => s.pagamenti.situazione)
  const devonoPagare = situazioni.filter(s => s === 'deve_pagare').length
  const staPerScadere = situazioni.filter(s => s === 'in_scadenza').length

  /* ---------------- Frequenze da rinnovare ----------------
     L'ultimo giorno pagato per socio e per ambito: chi ha gia' rinnovato ha
     una fine piu' avanti e non compare. Restano quelli che finiscono entro
     una settimana e quelli finiti da meno di un mese senza un periodo dopo —
     cioe' quelli a cui va detto. Vedi `lib/scadenzeFrequenza.ts`. */

  // Chi ha gia' una richiesta di rinnovo in attesa non va inseguito: va
  // confermato, e lo si fa nel riquadro delle richieste.
  const rinnoviChiesti = new Set(
    richieste.map(r => `${r.socioId}|${chiaveAmbito(r.attivitaId, r.tipo)}`)
  )

  const daRinnovareSenzaEmail = ultimiPeriodi(recenti)
    .map(p => ({ ...p, ...statoCopertura(p.fine as string, oggi) }))
    .filter(p => p.stato !== 'attiva' && p.giorni >= -GIORNI_SCADUTA_DA_RICHIAMARE)
    .map(p => ({ ...p, rinnovoChiesto: rinnoviChiesti.has(`${p.socioId}|${chiaveAmbito(p.attivitaId, p.tipo)}`) }))
    // Prima chi va ancora sentito, poi in ordine di data: dal piu' vecchio.
    .sort((a, b) => Number(a.rinnovoChiesto) - Number(b.rinnovoChiesto) || a.giorni - b.giorni)

  // Se l'email automatica e' partita: chi l'ha ricevuta e non ha rinnovato
  // e' esattamente quello per cui "la mail non basta".
  const { data: emailRaw } = daRinnovareSenzaEmail.length
    ? await supabase
        .from('invii_promemoria_frequenza')
        .select('abbonamento_id, aggiornato_il')
        .eq('esito', 'inviato')
        .in('abbonamento_id', daRinnovareSenzaEmail.map(p => p.id))
    : { data: [] }
  const emailInviata = new Map(
    ((emailRaw ?? []) as { abbonamento_id: string; aggiornato_il: string }[]).map(e => [e.abbonamento_id, e.aggiornato_il])
  )
  const daRinnovare = daRinnovareSenzaEmail.map(p => ({ ...p, emailIl: emailInviata.get(p.id) ?? null }))

  const daSentire = daRinnovare.filter(p => !p.rinnovoChiesto)
  const scaduteDaSentire = daSentire.filter(p => p.stato === 'scaduta').length
  const inScadenzaDaSentire = daSentire.length - scaduteDaSentire

  type RawCert = {
    id: string
    data_scadenza_certificato: string | null
    soci: { nome: string; cognome: string; email: string | null }[] | { nome: string; cognome: string; email: string | null } | null
  }

  const certInScadenza = ((certInScadenzaRaw ?? []) as unknown as RawCert[]).map(c => {
    const s = Array.isArray(c.soci) ? c.soci[0] : c.soci
    return {
      id: c.id,
      nomeSocio: s ? `${s.nome} ${s.cognome}` : '—',
      emailSocio: s?.email ?? null,
      scadenza: c.data_scadenza_certificato,
    }
  })

  return (
    <>

      <main className="min-h-screen bg-[#FAFAFA] py-10 px-4 font-sans text-gray-800">
        <div className="max-w-4xl mx-auto space-y-5">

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
                    Area Gestori
                  </h1>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {gestore.nome ?? user.email} · Stagione {annoSportivo}
                  </p>
                </div>
              </div>
              <MenuDrawer codiceAttuale={impostazione?.valore ?? null} isAdmin={!!gestore.is_admin} />
            </div>
          </div>

          {/* La domanda che ci si fa piu' spesso, col telefono in mano e
              qualcuno davanti: la lista soci stava solo dentro il menu. */}
          <Link
            href="/area-gestori/soci"
            className="flex items-center justify-between gap-3 bg-blue-600 hover:bg-blue-700 text-white rounded-3xl px-5 sm:px-7 py-4 transition-colors"
          >
            <span>
              <span className="block text-base font-extrabold">Chi ha pagato?</span>
              <span className="block text-xs text-blue-100 mt-0.5">Cerca un socio e guarda se è in regola</span>
            </span>
            <span aria-hidden className="text-2xl leading-none">›</span>
          </Link>

          {/* ---------------- Dashboard ----------------
              In cima i numeri della stagione, poi le richieste da decidere a
              tutta larghezza, e in fondo le scadenze chiuse in due righe da
              aprire. Ordine scelto da Luca il 18 settembre 2026: prima era il
              contrario, con i grafici in fondo. */}
          <div className="pt-2">
            <h2 className="text-base font-bold text-gray-900 px-1">Dashboard</h2>
            <p className="text-xs text-gray-400 px-1 mt-0.5">
              Stagione {annoSportivo}. I conti si aggiornano da soli a ogni apertura.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Riquadro
              etichetta="Tesserati"
              valore={(tesseramentiRaw ?? []).length}
              nota={`Moduli firmati per la stagione ${annoSportivo}`}
            />
            <Riquadro
              etichetta="Frequenze attive"
              valore={attiviOggi}
              nota="Periodi pagati e non ancora finiti"
            />
            <Riquadro
              etichetta="Deve pagare"
              valore={devonoPagare}
              nota={
                'Soci scaduti o che non hanno mai pagato' +
                (staPerScadere > 0
                  ? `. ${staPerScadere === 1 ? 'Un altro scade' : `Altri ${staPerScadere} scadono`} entro ${GIORNI_FREQUENZA_IN_SCADENZA} giorni`
                  : '')
              }
              tono={devonoPagare > 0 ? 'attenzione' : 'neutro'}
              href="/area-gestori/soci?pagamenti=deve_pagare"
            />
            <Riquadro
              etichetta="Da confermare"
              valore={richieste.length}
              nota="Richieste in attesa di una decisione"
              tono={richieste.length > 0 ? 'attenzione' : 'neutro'}
              href="#richieste"
            />
          </div>

          <SchedaGrafico
            titolo="Andamento delle iscrizioni"
            sottotitolo={
              andamento.totale === 0
                ? 'Nessun modulo firmato per ora.'
                : `${andamento.totale} ${andamento.totale === 1 ? 'modulo firmato' : 'moduli firmati'}, ` +
                  `contati per ${andamento.passo}`
            }
          >
            <Colonne punti={andamento.punti} />
          </SchedaGrafico>

          <div className="grid md:grid-cols-2 gap-5">
            <SchedaGrafico
              titolo="Come hanno pagato"
              sottotitolo="Solo i periodi gia' incassati"
            >
              <BarreOrizzontali dati={metodi} vuoto="Nessun pagamento incassato per ora." />
            </SchedaGrafico>

            <SchedaGrafico
              titolo="Periodi richiesti"
              sottotitolo="Tutte le richieste, comprese quelle rifiutate"
            >
              <BarreOrizzontali dati={tipiRichiesti} vuoto="Nessuna richiesta per ora." />
            </SchedaGrafico>
          </div>

          {/* ---------------- Richieste di pagamento ----------------
              A tutta larghezza e col bordo acceso quando c'e' qualcosa da
              decidere: e' l'unico riquadro che chiede di fare qualcosa. */}
          <section
            id="richieste"
            className={`bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-3xl border border-t-[6px] border-t-blue-600 p-6 sm:p-8 ${
              richieste.length > 0 ? 'border-blue-300 ring-4 ring-blue-50' : 'border-gray-100'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">Richieste di pagamento</h2>
                <p className="text-xs text-gray-400 mt-0.5">Da confermare o rifiutare, dalla più vecchia.</p>
              </div>
              <span
                className={`px-3 py-1 text-sm font-bold rounded-full ${
                  richieste.length > 0 ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700'
                }`}
              >
                {richieste.length} in attesa
              </span>
            </div>

            <EsitiRichieste>
            {richieste.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-6">Nessuna richiesta in attesa.</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4 items-start">
                {richieste.map(r => (
                  <div key={r.id} className="rounded-2xl border border-gray-100 p-4 bg-gray-50 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-gray-900">{r.nomeSocio}</p>
                        {r.emailSocio && <p className="text-xs text-gray-400 break-all">{r.emailSocio}</p>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-lg font-extrabold text-blue-700">
                          € {(r.prezzoBase + r.uisp).toFixed(2)}
                        </p>
                        <p className="text-[10px] text-gray-400">{etichettaMetodo(r.metodo)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="px-2 py-0.5 bg-white border border-gray-200 rounded-lg text-gray-600">
                        {r.nomeAttivita}
                      </span>
                      {r.stagione && r.stagione !== annoSportivo && (
                        <span className="px-2 py-0.5 bg-orange-50 border border-orange-200 rounded-lg text-orange-700 font-semibold">
                          Stagione {r.stagione}
                        </span>
                      )}
                      {r.uisp > 0 && (
                        <span className="px-2 py-0.5 bg-yellow-50 border border-yellow-200 rounded-lg text-yellow-700">
                          +€{r.uisp} tesseramento
                        </span>
                      )}
                      <span className="px-2 py-0.5 bg-white border border-gray-200 rounded-lg text-gray-400">
                        {formatData(r.dataRichiesta)}
                      </span>
                    </div>

                    {r.dataInizio ? (
                      <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-blue-500">
                          Decorrenza scelta dal socio
                        </p>
                        <p className="text-sm font-bold text-blue-900 mt-0.5">
                          {etichettaInizio(r.inizioScelto)} — dal {formattaGiorno(r.dataInizio)} al{' '}
                          {formattaGiorno(r.dataFine)}
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-gray-200 bg-white px-3 py-2">
                        <p className="text-xs text-gray-500">
                          Richiesta inviata prima che la decorrenza fosse una scelta: non ha un
                          periodo di validità.
                        </p>
                      </div>
                    )}

                    {r.giaCopertaFinoAl && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
                        <p className="text-xs font-bold text-amber-900">
                          ⚠️ Già pagato fino al {formattaGiorno(r.giaCopertaFinoAl)}
                        </p>
                        <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                          Il periodo richiesto si sovrappone a uno già pagato: il socio pagherebbe
                          due volte gli stessi giorni. Prima di accettare, sentilo: forse voleva
                          partire dal mese successivo.
                        </p>
                      </div>
                    )}

                    {r.note && (
                      <p className="text-xs text-gray-500 italic border-l-2 border-gray-200 pl-2">
                        {r.note}
                      </p>
                    )}

                    {/* Per chiedere un chiarimento prima di decidere. */}
                    <ContattiRichiesta
                      socio={r.socio}
                      abbonamentoId={r.id}
                      contattatoDa={r.contattatoDa}
                      contattatoIl={r.contattatoIl}
                    />

                    <AzioniRichiesta
                      abbonamentoId={r.id}
                      riepilogo={{
                        nomeSocio: r.nomeSocio,
                        nomeAttivita: r.nomeAttivita,
                        prezzo: r.prezzoBase,
                        uisp: r.uisp,
                        periodo: r.dataInizio
                          ? `dal ${formattaGiorno(r.dataInizio)} al ${formattaGiorno(r.dataFine)}`
                          : null,
                        metodo: r.metodo,
                        giaPagatoFinoAl: r.giaCopertaFinoAl ? formattaGiorno(r.giaCopertaFinoAl) : null,
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
            </EsitiRichieste>
          </section>

          {/* ---------------- Scadenze ----------------
              Chiuse, con il solo conteggio in vista: si aprono quando serve.
              `<details>` e non un bottone con stato: funziona senza
              JavaScript, e la tastiera e i lettori di schermo lo capiscono da
              soli. */}
          <div className="pt-2">
            <h2 className="text-base font-bold text-gray-900 px-1">Scadenze</h2>
            <p className="text-xs text-gray-400 px-1 mt-0.5">
              Tocca una riga per vedere chi.
            </p>
          </div>

          <details className="group bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-3xl border border-gray-100 border-l-[6px] border-l-amber-400">
            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none px-6 py-4 [&::-webkit-details-marker]:hidden">
              <span className="text-sm font-bold text-gray-900">
                {daSentire.length === 0
                  ? 'Nessuna frequenza da rinnovare'
                  : [
                      scaduteDaSentire > 0
                        ? `${scaduteDaSentire} ${scaduteDaSentire === 1 ? 'frequenza scaduta' : 'frequenze scadute'} e non ${scaduteDaSentire === 1 ? 'rinnovata' : 'rinnovate'}`
                        : null,
                      inScadenzaDaSentire > 0
                        ? `${inScadenzaDaSentire} in scadenza entro ${GIORNI_FREQUENZA_IN_SCADENZA} giorni`
                        : null,
                    ].filter(Boolean).join(' · ')}
              </span>
              <span className="text-gray-400 text-xs transition-transform group-open:rotate-180" aria-hidden="true">
                ▼
              </span>
            </summary>
            <div className="px-6 pb-5 space-y-2">
              <p className="text-xs text-gray-400">
                L&apos;ultimo periodo pagato di ogni socio: chi ha già rinnovato non compare. Chi è
                scaduto resta qui per {GIORNI_SCADUTA_DA_RICHIAMARE} giorni. Chi non ha mai pagato, o è
                scaduto da più tempo, è solo in{' '}
                <Link href="/area-gestori/soci?pagamenti=deve_pagare" className="font-semibold text-blue-700 underline">
                  Deve pagare
                </Link>.
              </p>
              {daRinnovare.length === 0 ? (
                <p className="text-sm text-gray-400 py-2">Niente da richiamare per ora.</p>
              ) : (
                <ul className="space-y-2">
                  {daRinnovare.map(p => (
                    <AvvisoRinnovo key={p.id} periodo={p} />
                  ))}
                </ul>
              )}
            </div>
          </details>

          <details className="group bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-3xl border border-gray-100 border-l-[6px] border-l-orange-400">
            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none px-6 py-4 [&::-webkit-details-marker]:hidden">
              <span className="text-sm font-bold text-gray-900">
                {certInScadenza.length === 0
                  ? `Nessun certificato scaduto o in scadenza entro ${GIORNI_DI_PREAVVISO} giorni`
                  : certInScadenza.length === 1
                    ? "C'è 1 certificato scaduto o in scadenza"
                    : `Ci sono ${certInScadenza.length} certificati scaduti o in scadenza`}
              </span>
              <span className="text-gray-400 text-xs transition-transform group-open:rotate-180" aria-hidden="true">
                ▼
              </span>
            </summary>
            <div className="px-6 pb-5">
              {certInScadenza.length === 0 ? (
                <p className="text-sm text-gray-400 py-2">Tutti i certificati sono validi oltre i {GIORNI_DI_PREAVVISO} giorni.</p>
              ) : (
                <ul className="space-y-2">
                  {certInScadenza.map(c => {
                    const badge = badgeScadenza(c.scadenza)
                    return (
                      <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 px-4 py-3 bg-gray-50">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{c.nomeSocio}</p>
                          {c.emailSocio && <p className="text-xs text-gray-400 truncate">{c.emailSocio}</p>}
                        </div>
                        <div className="text-right shrink-0">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <p className="text-[10px] text-gray-400 mt-0.5">{formatData(c.scadenza)}</p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </details>

        </div>
      </main>
    </>
  )
}
