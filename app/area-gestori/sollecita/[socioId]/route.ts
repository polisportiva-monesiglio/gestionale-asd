import { NextResponse, type NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { contattoDi, linkWhatsAppMaiPagato, type DatiSocio } from '@/lib/contattiSocio'

/**
 * Apre WhatsApp verso un socio che non ha mai pagato, lasciando il segno.
 *
 * E' la gemella di `contatta/[id]?per=rinnovo`, che parte da un periodo
 * pagato: qui un periodo non c'e', quindi si parte dal socio e il segno sta in
 * `soci.sollecitato_*`. Rotta e non JavaScript per la stessa ragione di quella.
 */
export async function GET(req: NextRequest, ctx: RouteContext<'/area-gestori/sollecita/[socioId]'>) {
  const { socioId } = await ctx.params
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.redirect(new URL('/login', req.nextUrl))

  const { data: gestore } = await supabase
    .from('gestori')
    .select('id, nome')
    .eq('user_id', user.id)
    .eq('attivo', true)
    .maybeSingle()

  if (!gestore) return NextResponse.redirect(new URL('/auth/non-autorizzato', req.nextUrl))

  const scheda = new URL(`/area-gestori/soci?socio=${encodeURIComponent(socioId)}`, req.nextUrl)

  const [{ data: socio }, { data: giaMossi, error: erroreLettura }] = await Promise.all([
    supabase
      .from('soci')
      .select('nome, cognome, email, telefono, minorenne, genitore_nome, genitore_cognome, genitore_email, genitore_recapito')
      .eq('id', socioId)
      .maybeSingle(),
    supabase
      .from('abbonamenti_soci')
      .select('id')
      .eq('socio_id', socioId)
      .in('stato_pagamento', ['pagato', 'da_saldare'])
      .limit(1),
  ])

  // La pagina puo' essere aperta da un'ora e intanto il socio aver pagato:
  // dirgli «non risulta nessun pagamento» sarebbe falso. Si torna alla scheda,
  // che mostra come stanno le cose adesso. Lo stesso se non si riesce a saperlo.
  if (!socio || erroreLettura || (giaMossi ?? []).length > 0) return NextResponse.redirect(scheda)

  const link = linkWhatsAppMaiPagato(contattoDi(socio as DatiSocio))
  if (!link) return NextResponse.redirect(scheda)

  const { error } = await supabase
    .from('soci')
    .update({
      sollecitato_il: new Date().toISOString(),
      sollecitato_da: gestore.id,
      sollecitato_da_nome: gestore.nome ?? user.email ?? 'Un gestore',
    })
    .eq('id', socioId)
  if (error) console.error('Segno del sollecito non riuscito:', error.message)
  else revalidatePath('/area-gestori/soci')

  return NextResponse.redirect(link)
}
