import { type NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { ipDellaRichiesta } from '@/lib/ip'

const ARCHIVIO = 'certificati-medici'

// Le stesse estensioni che il bucket accetta come tipo. L'elenco sta qui
// perche' il nome del file lo compone il server, non il browser: senza,
// basterebbe dichiarare un'estensione qualsiasi per depositare nell'archivio
// un file con un nome che non dice cosa contiene.
const ESTENSIONI: Record<string, string> = {
  pdf: 'pdf',
  jpg: 'jpg', jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  heic: 'heic',
}

// Ripiego quando il nome del file non porta un'estensione utile: capita con gli
// allegati salvati da certe app di messaggistica, che arrivano chiamati solo
// "certificato". Prima di questo, `split('.').pop()` restituiva l'intero nome e
// il caricamento veniva rifiutato dicendo che il file non era un PDF — mentre
// un PDF lo era. Il tipo dichiarato dal browser e' un indizio migliore del
// nome, e comunque non e' l'ultima parola: l'archivio controlla per conto suo
// i tipi che accetta.
const DA_TIPO: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
}

/**
 * Il permesso di caricare un certificato, firmato dal server.
 *
 * Il file non passa di qui: un PDF fino a 10 MB non entrerebbe nei limiti di
 * corpo di una funzione. Passa di qui l'*autorizzazione* — un collegamento
 * firmato, valido per un percorso solo e per pochi minuti — e il browser
 * carica direttamente sull'archivio come faceva prima.
 *
 * Serve perche' il caricamento avviene prima della firma, quindi prima che
 * esista un account: finche' la policy dell'archivio era aperta al ruolo
 * anonimo, chiunque avesse la chiave pubblica poteva depositare file senza
 * limite e senza lasciare traccia di sé. Qui invece si conta la provenienza,
 * e il percorso lo decide il server.
 */
export async function POST(req: NextRequest) {
  let estensioneRichiesta: string
  let tipoDichiarato: string
  let perFirma: boolean
  try {
    const corpo = await req.json()
    estensioneRichiesta = String(corpo?.estensione ?? '').toLowerCase()
    tipoDichiarato = String(corpo?.tipo ?? '').toLowerCase().split(';')[0].trim()
    perFirma = corpo?.perFirma === true
  } catch {
    return NextResponse.json({ error: 'Richiesta non valida' }, { status: 400 })
  }

  // `Object.hasOwn` e non la sola lettura: su un oggetto letterale le chiavi
  // ereditate rispondono lo stesso. `constructor` e `__proto__` restituiscono
  // valori veri, superano il controllo qui sotto e producono nomi come
  // `iscrizioni/<uuid>.[object Object]`. Non si esce dalla cartella e
  // l'archivio controlla comunque il tipo, ma un nome di file non deve venire
  // dalla catena dei prototipi.
  const daNome = Object.hasOwn(ESTENSIONI, estensioneRichiesta) ? ESTENSIONI[estensioneRichiesta] : undefined
  const daTipo = Object.hasOwn(DA_TIPO, tipoDichiarato) ? DA_TIPO[tipoDichiarato] : undefined

  const estensione = daNome ?? daTipo
  if (!estensione) {
    return NextResponse.json(
      { error: 'Il certificato deve essere un PDF o una foto (JPG, PNG, WEBP, HEIC).' },
      { status: 400 }
    )
  }

  let admin
  try {
    admin = createAdminClient()
  } catch (e) {
    console.error('Client di servizio non disponibile:', e)
    return NextResponse.json({ error: 'Configurazione del server incompleta' }, { status: 500 })
  }

  const { data: esito, error: erroreLimite } = await admin
    .rpc('registra_upload_certificato', { p_ip: ipDellaRichiesta(req) })

  if (erroreLimite) {
    // Come per gli OTP: fallire aperti qui vorrebbe dire che basta far cadere
    // il controllo per riavere la rotta senza limiti.
    console.error('Errore rate limit upload certificato:', erroreLimite)
    return NextResponse.json({ error: 'Errore interno del server' }, { status: 500 })
  }

  if (esito !== 'ok') {
    return NextResponse.json(
      { error: "Troppi caricamenti da questa connessione. Attendi un'ora e riprova." },
      { status: 429 }
    )
  }

  // Nome casuale: il percorso di un documento sanitario non deve contenere
  // nome e cognome dell'interessato. Lo compone il server anche perche' il
  // collegamento firmato vale per questo percorso e per nessun altro.
  //
  // Dall'area socio si carica nella propria cartella: e' li' che l'azione di
  // registrazione va a cercare il file, e il fatto che il percorso cominci col
  // suo identificativo e' quello che impedisce di far registrare a se' il
  // certificato di un altro.
  //
  // Iscrizione e rinnovo (`perFirma`) vanno invece sempre in `iscrizioni/`,
  // anche a sessione aperta. E' l'unica cartella che le due rotte di firma
  // accettano e che la pulizia degli orfani guarda; e chi iscrive un'altra
  // persona dal proprio accesso non deve ritrovarsene il certificato nella
  // propria cartella, dove potrebbe leggerlo e sostituirlo.
  const user = perFirma
    ? null
    : (await (await createClient()).auth.getUser()).data.user
  const percorso = user
    ? `${user.id}/${Date.now()}-certificato.${estensione}`
    : `iscrizioni/${crypto.randomUUID()}.${estensione}`

  const { data, error } = await admin.storage
    .from(ARCHIVIO)
    .createSignedUploadUrl(percorso)

  if (error || !data) {
    console.error('Firma del caricamento fallita:', error?.message)
    return NextResponse.json({ error: 'Non è stato possibile preparare il caricamento.' }, { status: 500 })
  }

  return NextResponse.json({ percorso: data.path, token: data.token })
}
