import 'server-only'
import type { createClient } from '@/lib/supabase/server'

/**
 * Dove mandare chi ha appena provato la propria email, e a cosa agganciarlo.
 *
 * Vive qui perché i percorsi che concludono un accesso sono due — il link
 * ricevuto per posta e il codice a sei cifre digitato sul sito — e sono
 * destinati a restare due. Due copie della stessa procedura divergono: in
 * questo progetto è già successo con la firma, quando l'indirizzo a cui
 * spedire il codice era scelto da una parte e verificato dall'altra, e per un
 * minorenne le due scelte non coincidevano.
 *
 * L'aggancio lo fanno tre funzioni del database, chiamate con la sessione
 * appena creata: l'indirizzo lo leggono dal token di chi si è autenticato, non
 * da un parametro, e scrivono soltanto `user_id`. Gestori e tecnici si
 * agganciano solo se la riga è ancora libera; la scheda di un socio segue
 * invece il suo indirizzo, perché al rinnovo o con una correzione può cambiare.
 */
export type EsitoAccesso = { destinazione: string }

export async function agganciaEDecidiDove(
  supabase: Awaited<ReturnType<typeof createClient>>,
  email: string | undefined
): Promise<EsitoAccesso> {
  if (!email) {
    console.error('Accesso senza indirizzo email associato all’utente')
    return { destinazione: '/auth/non-autorizzato' }
  }

  // Gestore? Come per i tecnici, l'aggancio lo fa una funzione del database
  // che scrive soltanto `user_id`. Fino al 15 settembre 2026 lo faceva un
  // update permesso da una policy di aggancio per indirizzo, che vincolava la
  // riga e non le colonne: un gestore invitato, prima del primo accesso,
  // poteva impostarsi `is_admin = true` da solo. Risponde se chi e' entrato e'
  // un gestore attivo.
  const { data: eGestore, error: erroreGestore } = await supabase.rpc('aggancia_gestore')
  if (erroreGestore) console.error('Aggancio del gestore fallito:', erroreGestore.message)
  if (eGestore === true) return { destinazione: '/area-gestori' }

  // Tecnico di un corso? L'aggancio lo fa una funzione del database e non un
  // update come per i gestori: una policy di aggancio vincola le righe, non le
  // colonne, e `aggancia_tecnico()` invece scrive soltanto `user_id`. Risponde
  // se chi e' entrato e' un tecnico attivo.
  const { data: eTecnico, error: erroreTecnico } = await supabase.rpc('aggancia_tecnico')
  if (erroreTecnico) console.error('Aggancio del tecnico fallito:', erroreTecnico.message)

  if (eTecnico === true) {
    // Un istruttore e' spesso anche socio: le sue righe di socio si agganciano
    // lo stesso, cosi' dall'area tecnico raggiunge anche la propria area.
    const { error } = await supabase.rpc('aggancia_socio')
    if (error) console.error('Aggancio del socio all’account fallito:', error.message)
    return { destinazione: '/area-tecnico' }
  }

  // Socio? Anche più d'uno: un genitore indica la propria email sul modulo di
  // ciascun figlio, quindi allo stesso indirizzo possono corrispondere più
  // soci, e la funzione li aggancia tutti. Fino al 19 dicembre 2026 lo faceva
  // un update permesso da una policy, che vincolava la riga e non le colonne.
  const { data: eSocio, error: erroreSocio } = await supabase.rpc('aggancia_socio')

  if (erroreSocio) {
    console.error('Aggancio del socio all’account fallito:', erroreSocio.message)
    return { destinazione: '/auth/non-autorizzato?motivo=link' }
  }
  if (eSocio === true) return { destinazione: '/area-socio' }

  return { destinazione: '/auth/non-autorizzato' }
}
