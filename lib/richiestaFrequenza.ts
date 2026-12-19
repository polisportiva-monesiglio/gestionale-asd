import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAnnoSportivo } from '@/lib/stagione'
import { metodoAccettabile } from '@/lib/pagamenti'
import {
  periodoAbbonamento,
  inizioValido,
  decorrenzeAmmesse,
  decorrenzeLibere,
  coperturaFinoAl,
  formattaGiorno,
  QUOTA_TESSERAMENTO,
  type InizioScelto,
  type Periodo,
  type PeriodoPagato,
} from '@/lib/abbonamento'

/**
 * Le regole di una richiesta di frequenza, in un posto solo.
 *
 * Stavano dentro l'azione del socio. Dal 19 dicembre 2026 anche un gestore puo'
 * registrare un pagamento fatto a mano, e due copie di questi controlli
 * finirebbero per dire cose diverse: un periodo rifiutato al socio passerebbe
 * dall'altra porta, o viceversa.
 *
 * Qui si controlla e si prepara la riga, non la si scrive. Chi chiama deve
 * avere gia' accertato di poter agire su quel socio.
 */

/** A chi si parla: il socio legge di se', il gestore legge di un altro. */
export type Interlocutore = 'socio' | 'gestore'

export type RigaRichiesta = {
  socio_id: string
  attivita_id: string
  anno_sportivo: string
  stato_pagamento: 'da_saldare'
  importo_tesseramento_uisp: number
  /** Il listino di questo momento: se cambia dopo, la richiesta resta a questo. */
  prezzo_richiesto: number
  metodo_pagamento: string | null
  inizio_scelto: InizioScelto | null
  data_inizio_validita: string | null
  data_fine_validita: string | null
}

export type RichiestaPreparata = {
  attivita: { id: string; nome_attivita: string | null; prezzo_base: number | null; tipo: string | null }
  periodo: Periodo | null
  riga: RigaRichiesta
}

export function messaggioGiaInAttesa(chi: Interlocutore): string {
  return chi === 'socio'
    ? 'Hai già una richiesta in attesa di conferma. Potrai farne un’altra quando la segreteria l’avrà decisa.'
    : 'Questo socio ha già una richiesta in attesa: confermala dalla Dashboard.'
}

export async function preparaRichiesta({
  db,
  socioId,
  attivitaId,
  inizio,
  metodo,
  chi,
}: {
  db: SupabaseClient
  socioId: string
  attivitaId: string | null
  inizio: unknown
  metodo: string | null
  chi: Interlocutore
}): Promise<({ ok: true } & RichiestaPreparata) | { ok: false; error: string }> {
  if (!attivitaId) return { ok: false, error: "Seleziona un'attività." }

  // Il metodo arrivava dal modulo e finiva in tabella senza che nessuno lo
  // guardasse: togliere un bottone nascondeva la scelta a chi usa il sito, non
  // a chi manda la richiesta a mano. Il `CHECK` in tabella non basta a
  // sostituire questo controllo, perche' continua ad ammettere 'carta' per le
  // tre righe che ce l'hanno gia' scritta.
  if (metodo !== null && !metodoAccettabile(metodo)) {
    return { ok: false, error: 'Scegli un metodo di pagamento fra quelli proposti.' }
  }

  // La chiave esterna garantisce che l'attività esista, non che sia ancora in
  // vendita. Senza questo controllo, chi rimanda l'identificativo di
  // un'attività ritirata ottiene il listino vecchio: la ricevuta verrebbe poi
  // emessa su quel prezzo, che si fissa qui e alla conferma non si ricontrolla.
  const { data: attivita } = await db
    .from('catalogo_attivita')
    .select('id, nome_attivita, prezzo_base, durata_mesi, tipo')
    .eq('id', attivitaId)
    .eq('attivo', true)
    .maybeSingle()

  if (!attivita) {
    return { ok: false, error: "Questa attività non è più disponibile. Ricarica la pagina e scegli fra quelle a listino." }
  }

  // Le date le calcola il server: se le mandasse il browser, basterebbe
  // cambiarle per farsi dare mesi che non si sono pagati.
  const annoSportivo = getAnnoSportivo()
  const durata = Number(attivita.durata_mesi ?? 0)
  let periodo: Periodo | null = null
  let inizioScelto: InizioScelto | null = null

  if (durata >= 1) {
    if (!inizioValido(inizio)) {
      return {
        ok: false,
        error: chi === 'socio'
          ? 'Scegli da quando vuoi far partire il periodo di frequenza.'
          : 'Scegli da quando parte il periodo di frequenza.',
      }
    }

    // Il modulo disattiva le decorrenze che sforerebbero nella stagione dopo,
    // ma un campo disabilitato nel browser non e' un controllo: chi chiama
    // l'azione a mano lo ignora. Qui si rifa' la stessa verifica, ed e'
    // questa che conta.
    if (!decorrenzeAmmesse(durata, annoSportivo)[inizio]) {
      return {
        ok: false,
        error: `Questo periodo di frequenza finirebbe oltre la stagione ${annoSportivo}. Scegli una decorrenza diversa o una durata più breve.`,
      }
    }

    inizioScelto = inizio
    periodo = periodoAbbonamento(inizio, durata)
  }

  // I periodi pagati servono a due cose: non ripagare giorni gia' coperti, e
  // sapere se la quota di tesseramento e' gia' stata versata. Per la prima
  // contano quelli di tutte le stagioni — fra il 15 e il 31 agosto il periodo in
  // corso e' di quella precedente — per la seconda solo questa. Se la
  // lettura fallisce ci si ferma: proseguire vorrebbe dire chiedere di nuovo
  // 20 euro a chi li ha gia' dati.
  const { data: pagatiRaw, error: pagatiErr } = await db
    .from('abbonamenti_soci')
    .select('attivita_id, anno_sportivo, data_fine_validita, catalogo_attivita(tipo)')
    .eq('socio_id', socioId)
    .eq('stato_pagamento', 'pagato')

  if (pagatiErr) {
    return { ok: false, error: 'Non è stato possibile controllare i periodi già pagati. Riprova.' }
  }

  type RigaPagata = {
    attivita_id: string | null
    anno_sportivo: string | null
    data_fine_validita: string | null
    catalogo_attivita: { tipo: string | null } | { tipo: string | null }[] | null
  }
  const righePagate = (pagatiRaw ?? []) as unknown as RigaPagata[]
  const quotaVersata = righePagate.some(r => r.anno_sportivo === annoSportivo)
  const pagati: PeriodoPagato[] = righePagate.map(r => {
    const c = Array.isArray(r.catalogo_attivita) ? r.catalogo_attivita[0] : r.catalogo_attivita
    return { attivitaId: r.attivita_id, tipo: c?.tipo ?? null, fine: r.data_fine_validita }
  })

  // Non si ripagano giorni gia' coperti: il 29 settembre 2026 una socia pagata
  // fino al 30 ha chiesto "dal mese in corso" ed e' stata confermata, pagando
  // due volte gli stessi due giorni.
  if (inizioScelto) {
    const copertura = coperturaFinoAl({ id: attivita.id, tipo: attivita.tipo ?? null }, pagati)
    if (!decorrenzeLibere(durata, copertura)[inizioScelto]) {
      const fino = formattaGiorno(copertura)
      return {
        ok: false,
        error: chi === 'socio'
          ? `Hai già pagato fino al ${fino}: con questa decorrenza pagheresti due volte gli stessi giorni. Scegli una decorrenza che parta dopo quella data.`
          : `Il socio ha già pagato fino al ${fino}: con questa decorrenza pagherebbe due volte gli stessi giorni. Scegli una decorrenza che parta dopo quella data.`,
      }
    }
  }

  // Blocco "soft" lato applicazione (UX immediata); il blocco reale e
  // atomico è il vincolo UNIQUE parziale su (socio_id, anno_sportivo)
  // WHERE stato_pagamento = 'da_saldare' — evita richieste duplicate e
  // doppio addebito UISP anche in caso di richieste quasi simultanee.
  // Qui si guardano tutte le stagioni: dopo il 15 agosto una richiesta ancora
  // in attesa della stagione prima e' comunque da decidere per prima.
  const { data: pending, error: pendingErr } = await db
    .from('abbonamenti_soci')
    .select('id')
    .eq('socio_id', socioId)
    .eq('stato_pagamento', 'da_saldare')
    .limit(1)

  if (pendingErr) return { ok: false, error: 'Non è stato possibile controllare le richieste in attesa. Riprova.' }
  if (pending && pending.length > 0) return { ok: false, error: messaggioGiaInAttesa(chi) }

  return {
    ok: true,
    attivita,
    periodo,
    riga: {
      socio_id: socioId,
      attivita_id: attivita.id,
      anno_sportivo: annoSportivo,
      stato_pagamento: 'da_saldare',
      // La quota si versa col primo pagamento della stagione.
      importo_tesseramento_uisp: quotaVersata ? 0 : QUOTA_TESSERAMENTO,
      prezzo_richiesto: Number(attivita.prezzo_base ?? 0),
      metodo_pagamento: metodo,
      inizio_scelto: inizioScelto,
      data_inizio_validita: periodo?.dataInizio ?? null,
      data_fine_validita: periodo?.dataFine ?? null,
    },
  }
}
