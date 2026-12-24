'use client'

import { METODI_PAGAMENTO, etichettaMetodo } from '@/lib/pagamenti'

/**
 * «Come ha pagato?», per chi conferma di aver ricevuto i soldi: gestori e
 * tecnici. Manda il campo `metodo_pagamento`.
 */
export function SceltaMetodo({
  indicato,
  valore,
  onScegli,
  disabled,
  tono = 'blu',
}: {
  /** Quello scritto dal socio nella richiesta: puo' mancare. */
  indicato: string | null
  valore: string
  onScegli: (metodo: string) => void
  disabled?: boolean
  tono?: 'blu' | 'verde'
}) {
  const scelto =
    tono === 'verde' ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-blue-600 bg-blue-50 text-blue-900'
  return (
    <fieldset disabled={disabled}>
      <legend className="text-sm font-bold text-gray-900">Come ha pagato?</legend>
      <p className="text-xs text-gray-600 mt-0.5 mb-2">
        {indicato ? `Nella richiesta ha indicato: ${etichettaMetodo(indicato)}.` : 'Nella richiesta non l’ha indicato.'}
      </p>
      <div className="space-y-2">
        {METODI_PAGAMENTO.map(m => (
          <label
            key={m.valore}
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer transition-colors ${
              valore === m.valore ? scelto : 'border-gray-200 text-gray-800'
            }`}
          >
            <input
              type="radio"
              name="metodo_pagamento"
              value={m.valore}
              required
              checked={valore === m.valore}
              onChange={() => onScegli(m.valore)}
              className={`h-4 w-4 shrink-0 ${tono === 'verde' ? 'accent-emerald-600' : 'accent-blue-600'}`}
            />
            {m.etichetta}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
