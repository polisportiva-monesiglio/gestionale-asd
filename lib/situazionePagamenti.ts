import { chiaveAmbito, formattaGiorno } from '@/lib/abbonamento'
import { giornoRomano } from '@/lib/dataRoma'
import { GIORNI_SCADUTA_DA_RICHIAMARE, statoCopertura } from '@/lib/scadenzeFrequenza'

/**
 * Come sta un socio coi pagamenti, detto in una parola sola.
 *
 * Nato il 24 dicembre 2026: chi sta in palestra vede entrare una persona e
 * deve sapere **se dirle di pagare**. «Attiva», «Scaduta», «Nessuna» non lo
 * dicevano: accanto c'era la pastiglia del certificato, che usa quasi le
 * stesse parole, e chi non aveva mai pagato era in grigio, come se non ci fosse
 * niente da fare.
 *
 * Si guarda **oggi**, su tutte le stagioni: il 1° settembre chi ha finito il 31
 * agosto e' ancora uno a cui dirlo.
 */
export type Situazione = 'deve_pagare' | 'in_scadenza' | 'da_confermare' | 'pagato'

export type PeriodoPagatoDelSocio = {
  id: string
  attivitaId: string | null
  tipo: string | null
  attivita: string
  inizio: string | null
  /** Null per i pacchetti a ingressi: pagati, ma senza un giorno in cui finiscono. */
  fine: string | null
}

export type RichiestaPendente = { attivitaId: string | null; tipo: string | null }

export type Copertura = {
  attivita: string
  fine: string | null
  /** La frase da leggere: «Pagato fino al…», «Scaduto da 3 giorni (…)». */
  testo: string
  /** Da sollecitare. Falso per un'attivita' smessa da tempo da chi ne ha un'altra. */
  scaduta: boolean
}

export type SituazioneSocio = {
  situazione: Situazione
  /** Cosa scrivere nella pastiglia. */
  etichetta: string
  /** Una riga per attivita' (la sala pesi e' una sola, ogni corso a se'). */
  coperture: Copertura[]
  /** La fine piu' vicina fra quelle che contano: serve a ordinare la lista. */
  finoAl: string | null
  /**
   * Il periodo di cui parlare nel sollecito: quello scaduto, se no quello che
   * sta per finire. Null se non c'e' niente da sollecitare, o se non ha mai
   * pagato e un periodo non esiste.
   */
  daSollecitare: string | null
}

type StatoAmbito = 'coperto' | 'in_scadenza' | 'scaduto' | 'non_iniziato'

function quantiGiorni(n: number): string {
  if (n === 1) return 'da ieri'
  return `da ${n} giorni`
}

export function situazionePagamenti(
  pagati: readonly PeriodoPagatoDelSocio[],
  pendenti: readonly RichiestaPendente[],
  oggi: Date = new Date()
): SituazioneSocio {
  const giornoOggi = giornoRomano(oggi)

  const perAmbito = new Map<string, PeriodoPagatoDelSocio[]>()
  for (const p of pagati) {
    const chiave = chiaveAmbito(p.attivitaId, p.tipo)
    perAmbito.set(chiave, [...(perAmbito.get(chiave) ?? []), p])
  }

  const ambiti = [...perAmbito].map(([chiave, periodi]) => {
    const conFine = periodi.filter(p => p.fine)
    if (conFine.length === 0) {
      return {
        id: periodi[0].id, chiave, stato: 'coperto' as StatoAmbito, giorni: 0, inizio: null,
        attivita: periodi[0].attivita, fine: null, testo: 'Pagato, senza scadenza',
      }
    }
    const ultimo = conFine.reduce((a, b) => ((b.fine as string) > (a.fine as string) ? b : a))
    const fine = ultimo.fine as string
    const base = { id: ultimo.id, chiave, attivita: ultimo.attivita, fine, inizio: ultimo.inizio }
    const { stato, giorni } = statoCopertura(fine, oggi)

    if (stato === 'scaduta') {
      return { ...base, giorni, stato: 'scaduto' as StatoAmbito, testo: `Scaduto ${quantiGiorni(-giorni)} (${formattaGiorno(fine)})` }
    }
    // Chi ha pagato «dal mese successivo» non e' coperto oggi: dirgli solo
    // «pagato fino al 31 gennaio» il 24 dicembre sarebbe falso.
    const copertoOggi = conFine.some(p => (!p.inizio || p.inizio <= giornoOggi) && (p.fine as string) >= giornoOggi)
    if (!copertoOggi) {
      return {
        ...base, giorni, stato: 'non_iniziato' as StatoAmbito,
        testo: `Pagato dal ${formattaGiorno(ultimo.inizio)} al ${formattaGiorno(fine)}, oggi non ancora coperto`,
      }
    }
    return {
      ...base, giorni, stato: (stato === 'in_scadenza' ? 'in_scadenza' : 'coperto') as StatoAmbito,
      testo: `Pagato fino al ${formattaGiorno(fine)}`,
    }
  }).sort((a, b) => (a.fine ?? '9999').localeCompare(b.fine ?? '9999'))

  const chiesti = new Set(pendenti.map(r => chiaveAmbito(r.attivitaId, r.tipo)))

  // Un'attivita' finita da oltre un mese, per chi intanto ne ha un'altra, e'
  // una cosa smessa e non un debito: un corso di ottobre non deve far passare
  // per moroso chi ha la sala pesi pagata fino a giugno. Se invece non ha
  // altro, e lo si vede in palestra, va detto comunque.
  const haAltro = pendenti.length > 0 || ambiti.some(a => a.stato !== 'scaduto')
  const contano = ambiti.filter(
    a => a.stato !== 'scaduto' || !haAltro || a.giorni >= -GIORNI_SCADUTA_DA_RICHIAMARE
  )

  // Quello che e' gia' stato chiesto non va sollecitato: va confermato.
  const scoperti = contano.filter(a => !chiesti.has(a.chiave))
  const inScadenza = scoperti.find(a => a.stato === 'in_scadenza')
  const nonIniziato = contano.find(a => a.stato === 'non_iniziato')

  let situazione: Situazione
  let etichetta: string
  if (scoperti.some(a => a.stato === 'scaduto') || (ambiti.length === 0 && pendenti.length === 0)) {
    situazione = 'deve_pagare'
    etichetta = 'Deve pagare'
  } else if (pendenti.length > 0) {
    situazione = 'da_confermare'
    etichetta = 'Da confermare'
  } else if (inScadenza) {
    situazione = 'in_scadenza'
    etichetta =
      inScadenza.giorni === 0 ? 'Scade oggi'
      : inScadenza.giorni === 1 ? 'Scade domani'
      : `Scade fra ${inScadenza.giorni} giorni`
  } else {
    situazione = 'pagato'
    // Il giorno e il mese bastano: parte sempre il mese dopo.
    etichetta = nonIniziato ? `Pagato dal ${formattaGiorno(nonIniziato.inizio).slice(0, 5)}` : 'Pagato'
  }

  return {
    situazione,
    etichetta,
    // Prima quello che conta, in fondo e senza allarme le attivita' smesse.
    coperture: [
      ...contano.map(a => ({ attivita: a.attivita, fine: a.fine, testo: a.testo, scaduta: a.stato === 'scaduto' })),
      ...ambiti.filter(a => !contano.includes(a)).map(a => ({
        attivita: a.attivita, fine: a.fine, testo: `Finito il ${formattaGiorno(a.fine)}`, scaduta: false,
      })),
    ],
    finoAl: contano.find(a => a.fine)?.fine ?? null,
    daSollecitare: (scoperti.find(a => a.stato === 'scaduto') ?? inScadenza)?.id ?? null,
  }
}
