import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { api, ErroreApi } from '../api/client.ts'
import { useAuth } from '../auth/contesto.ts'
import { Avviso, Input } from '../componenti/ui.tsx'
import { ritornoSicuro } from '../lib/file.ts'

export default function Registrati() {
  const { utente, imposta } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const da = ritornoSicuro(params.get('da'))
  const [v, setV] = useState({ nome: '', email: '', telefono: '', password: '' })
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [messaggio, setMessaggio] = useState('')
  const [invio, setInvio] = useState(false)

  if (utente) return <Navigate to={da} replace />

  const campo = (k: keyof typeof v) => ({
    value: v[k],
    onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value })),
    errore: errori[k],
  })

  async function invia(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!v.nome.trim() || v.nome.trim().length > 80) err.nome = 'Inserisci il tuo nome (massimo 80 caratteri).'
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) err.email = 'Inserisci un indirizzo email valido.'
    if (v.password.length < 8 || v.password.length > 128) err.password = 'La password deve avere da 8 a 128 caratteri.'
    setErrori(err)
    setMessaggio('')
    if (Object.keys(err).length) return
    setInvio(true)
    try {
      imposta(
        await api.registrati({
          nome: v.nome.trim(),
          email: v.email.trim(),
          password: v.password,
          telefono: v.telefono.trim() || undefined,
        }),
      )
      navigate(da, { replace: true })
    } catch (x) {
      if (x instanceof ErroreApi) {
        setMessaggio(x.message)
        setErrori(x.campi ?? {})
      } else setMessaggio('Qualcosa è andato storto. Riprova.')
    } finally {
      setInvio(false)
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-6 text-3xl font-bold">Crea il tuo account</h1>
      <form onSubmit={invia} noValidate className="card space-y-4">
        {messaggio && <Avviso tipo="errore">{messaggio}</Avviso>}
        <Input etichetta="Nome e cognome" autoComplete="name" required {...campo('nome')} />
        <Input etichetta="Email" type="email" autoComplete="email" required {...campo('email')} />
        <Input
          etichetta="Telefono (facoltativo)"
          type="tel"
          autoComplete="tel"
          aiuto="Ci serve solo per avvisarti se cambia qualcosa."
          {...campo('telefono')}
        />
        <Input
          etichetta="Password"
          type="password"
          autoComplete="new-password"
          aiuto="Almeno 8 caratteri, non una password famosa come 12345678 o password123."
          required
          {...campo('password')}
        />
        <button type="submit" className="btn btn-primario w-full" disabled={invio}>
          {invio ? 'Creazione in corso…' : 'Registrati'}
        </button>
      </form>
      <p className="mt-4 text-center text-tenue">
        Hai già un account?{' '}
        <Link className="link" to={`/accedi?da=${encodeURIComponent(da)}`}>
          Accedi
        </Link>
      </p>
    </div>
  )
}
