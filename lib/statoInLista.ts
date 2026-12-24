import { giorniAllaScadenza } from '@/lib/analisi'
import { GIORNI_SCADUTA_DA_RICHIAMARE } from '@/lib/scadenzeFrequenza'
import { situazionePagamenti, type SituazioneSocio } from '@/lib/situazionePagamenti'

/**
 * Com'e' messo un socio e se compare nella Lista soci.
 *
 * La usano la lista e la Dashboard: «Deve pagare» deve essere lo stesso numero
 * nei due posti, e lo e' solo se sono contate le stesse persone con le stesse
 * regole. Prima la Dashboard contava i periodi da rinnovare e i due numeri non
 * tornavano mai.
 */

type Attivita = { nome_attivita: string; tipo: string | null }

export type AbbonamentoGrezzo = {
  id: string
  anno_sportivo: string | null
  stato_pagamento: string | null
  attivita_id: string | null
  data_inizio_validita: string | null
  data_fine_validita: string | null
  catalogo_attivita: Attivita[] | Attivita | null
}

export function unaAttivita(a: Pick<AbbonamentoGrezzo, 'catalogo_attivita'>): Attivita | null {
  return Array.isArray(a.catalogo_attivita) ? a.catalogo_attivita[0] ?? null : a.catalogo_attivita
}

export function statoInLista<A extends AbbonamentoGrezzo>(
  s: { tesseramenti_annuali: { anno_sportivo: string }[] | null; abbonamenti_soci: A[] | null },
  /** La stagione che si sta guardando. */
  stagione: string,
  /** Quella in corso oggi. */
  annoCorrente: string
): {
  pagamenti: SituazioneSocio
  /** Di tutte le stagioni: una richiesta rimasta in attesa e' ancora da decidere. */
  pendenti: A[]
  iscrittoStagione: boolean
  inElenco: boolean
} {
  const abbonamenti = s.abbonamenti_soci ?? []
  const pendenti = abbonamenti.filter(a => a.stato_pagamento === 'da_saldare')

  // Com'e' messo oggi, qualunque stagione si stia guardando: la domanda e'
  // se va detto di pagare a chi si ha davanti.
  const pagamenti = situazionePagamenti(
    abbonamenti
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

  const iscrittoStagione =
    (s.tesseramenti_annuali ?? []).some(t => t.anno_sportivo === stagione) ||
    abbonamenti.some(
      a => a.anno_sportivo === stagione && (a.stato_pagamento === 'pagato' || a.stato_pagamento === 'da_saldare')
    )

  // A inizio stagione chi non ha ancora rinnovato continua a venire: senza
  // questo, cercandolo per nome a settembre non si troverebbe nessuno.
  const ultimaFine = pagamenti.coperture.reduce<string | null>(
    (m, c) => (c.fine && (!m || c.fine > m) ? c.fine : m),
    null
  )
  const daPoco =
    stagione === annoCorrente &&
    (pendenti.length > 0 || (!!ultimaFine && giorniAllaScadenza(ultimaFine) >= -GIORNI_SCADUTA_DA_RICHIAMARE))

  return { pagamenti, pendenti, iscrittoStagione, inElenco: iscrittoStagione || daPoco }
}
