import { giorniAllaScadenza } from '@/lib/analisi'
import { GIORNI_FREQUENZA_IN_SCADENZA } from '@/lib/scadenzeFrequenza'
import type { Situazione } from '@/lib/situazionePagamenti'

/**
 * I filtri della lista soci.
 *
 * Regola portante: **si filtra per quello che c'è scritto nella pastiglia.**
 * Chi vede «Scaduto» e sceglie «Scaduto» deve ritrovare esattamente quelle
 * righe. Per questo la classificazione del certificato sta qui e non dentro il
 * componente: `badgeScadenza` la usa per decidere cosa scrivere e il filtro la
 * usa per decidere cosa tenere, quindi non possono divergere. Erano due conti
 * separati sullo stesso dato — il modo classico in cui una tabella comincia a
 * mentire dopo qualche mese.
 */

export type StatoCertificato = 'mancante' | 'scaduto' | 'in_scadenza' | 'valido'

/** Entro quanti giorni un certificato è «in scadenza» e non più «valido». */
export const GIORNI_IN_SCADENZA = 30

export type SocioFiltrabile = {
  nome: string
  cognome: string
  email: string | null
  telefono: string | null
  dataRegistrazione: string | null
  scadenzaCert: string | null
  /** Il verdetto sui pagamenti, lo stesso scritto nella pastiglia. */
  situazione: Situazione
  /** Il nome dell'attivita' chiesta e non ancora confermata, o null. */
  richiestaInAttesa: string | null
}

export function statoCertificato(scadenza: string | null, oggi: Date = new Date()): StatoCertificato {
  if (!scadenza) return 'mancante'
  const giorni = giorniAllaScadenza(scadenza, oggi)
  if (Number.isNaN(giorni)) return 'mancante'
  if (giorni < 0) return 'scaduto'
  if (giorni <= GIORNI_IN_SCADENZA) return 'in_scadenza'
  return 'valido'
}

/**
 * Se un socio sta dentro un filtro dei pagamenti.
 *
 * «Da confermare» prende tutte le richieste in attesa, anche di chi intanto
 * deve pagare un'altra attività: il numero deve essere quello della Dashboard.
 */
export function nelFiltroPagamenti(
  s: Pick<SocioFiltrabile, 'situazione' | 'richiestaInAttesa'>,
  filtro: Situazione
): boolean {
  return filtro === 'da_confermare' ? !!s.richiestaInAttesa : s.situazione === filtro
}

export type Filtri = {
  /** La ricerca in alto: guarda nome, email e telefono insieme. */
  ovunque: string
  socio: string
  email: string
  telefono: string
  pagamenti: Situazione | ''
  certificato: StatoCertificato | ''
  /** Giorni: '7', '30', '90'. Vuoto = da sempre. */
  iscritto: string
}

export const FILTRI_VUOTI: Filtri = {
  ovunque: '',
  socio: '',
  email: '',
  telefono: '',
  pagamenti: '',
  certificato: '',
  iscritto: '',
}

/** Quanti filtri sono accesi. Serve a dirlo sul pulsante, così non si resta
 *  con una lista corta senza capire perché. */
export function quantiFiltriAttivi(f: Filtri): number {
  return Object.values(f).filter(v => v.trim() !== '').length
}

/** Senza accenti: dal telefono «Tarò» si scrive «taro». */
function semplice(testo: string): string {
  return testo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('it')
}

/** Tutte le parole, in qualunque ordine: «rossi mario» e «mario rossi» sono la stessa persona. */
function contieneParole(valore: string, cerca: string): boolean {
  const v = semplice(valore)
  return semplice(cerca).split(/\s+/).every(p => v.includes(p))
}

function contiene(valore: string | null | undefined, cerca: string): boolean {
  const c = cerca.trim().toLocaleLowerCase('it')
  if (!c) return true
  return (valore ?? '').toLocaleLowerCase('it').includes(c)
}

export function filtraSoci<T extends SocioFiltrabile>(
  soci: T[],
  f: Filtri,
  oggi: Date = new Date()
): T[] {
  return soci.filter(s => {
    if (!contieneParole(`${s.nome} ${s.cognome} ${s.email ?? ''} ${s.telefono ?? ''}`, f.ovunque)) return false

    // Il cognome prima del nome, come si legge nella tabella: chi cerca
    // "rossi m" deve trovare Rossi Mario.
    if (!contiene(`${s.cognome} ${s.nome}`, f.socio)) return false
    if (!contiene(s.email, f.email)) return false

    // Sul telefono si confrontano solo le cifre da tutte e due le parti: un
    // numero salvato "+39 340 1986561" non si trova cercando "3401986561", che
    // è esattamente come uno lo cerca leggendolo da un messaggio.
    if (f.telefono.trim() !== '') {
      const cifreCercate = f.telefono.replace(/\D/g, '')
      const cifreSocio = (s.telefono ?? '').replace(/\D/g, '')
      if (cifreCercate !== '' && !cifreSocio.includes(cifreCercate)) return false
    }

    if (f.pagamenti !== '' && !nelFiltroPagamenti(s, f.pagamenti)) return false
    if (f.certificato !== '' && statoCertificato(s.scadenzaCert, oggi) !== f.certificato) return false

    if (f.iscritto !== '') {
      if (!s.dataRegistrazione) return false
      const quanti = Number(f.iscritto)
      const giorniFa = -giorniAllaScadenza(s.dataRegistrazione.slice(0, 10), oggi)
      // `giorniFa` è negativo per una data futura: la escludiamo, se no
      // un'iscrizione con la data sbagliata comparirebbe in ogni finestra.
      if (Number.isNaN(giorniFa) || giorniFa < 0 || giorniFa > quanti) return false
    }

    return true
  })
}

/** Le voci dei due elenchi a tendina, scritte come le pastiglie in tabella. */
export const VOCI_PAGAMENTI: { valore: Situazione; testo: string; spiega: string }[] = [
  { valore: 'deve_pagare', testo: 'Deve pagare', spiega: 'Periodo scaduto, o mai pagato.' },
  { valore: 'in_scadenza', testo: 'In scadenza', spiega: `Il periodo pagato finisce entro ${GIORNI_FREQUENZA_IN_SCADENZA} giorni.` },
  { valore: 'da_confermare', testo: 'Da confermare', spiega: 'Ha mandato una richiesta: si accetta dalla Dashboard, dopo aver incassato.' },
  { valore: 'pagato', testo: 'Pagato', spiega: 'In regola: non c’è niente da dirgli.' },
]

export const VOCI_CERTIFICATO: { valore: StatoCertificato; testo: string }[] = [
  { valore: 'mancante', testo: 'Mancante' },
  { valore: 'scaduto', testo: 'Scaduto' },
  { valore: 'in_scadenza', testo: `In scadenza (entro ${GIORNI_IN_SCADENZA}g)` },
  { valore: 'valido', testo: 'Valido' },
]

export const VOCI_ISCRITTO: { valore: string; testo: string }[] = [
  { valore: '7', testo: 'Ultimi 7 giorni' },
  { valore: '30', testo: 'Ultimi 30 giorni' },
  { valore: '90', testo: 'Ultimi 90 giorni' },
]
