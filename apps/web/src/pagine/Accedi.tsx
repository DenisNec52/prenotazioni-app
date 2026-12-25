import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { api, ErroreApi } from '../api/client.ts'
import { useAuth } from '../auth/contesto.ts'
import { Avviso, Input } from '../componenti/ui.tsx'
import { ritornoSicuro } from '../lib/file.ts'

export default function Accedi() {
  const { utente, imposta } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const da = ritornoSicuro(params.get('da'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [messaggio, setMessaggio] = useState('')
  const [invio, setInvio] = useState(false)

  if (utente) return <Navigate to={da} replace />

  async function invia(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) err.email = 'Inserisci un indirizzo email valido.'
    if (!password) err.password = 'Inserisci la password.'
    setErrori(err)
    setMessaggio('')
    if (Object.keys(err).length) return
    setInvio(true)
    try {
      imposta(await api.accedi(email.trim(), password))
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
      <h1 className="mb-6 text-3xl font-bold">Accedi</h1>
      <form onSubmit={invia} noValidate className="card space-y-4">
        {messaggio && <Avviso tipo="errore">{messaggio}</Avviso>}
        <Input
          etichetta="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          errore={errori.email}
          required
        />
        <Input
          etichetta="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          errore={errori.password}
          required
        />
        <button type="submit" className="btn btn-primario w-full" disabled={invio}>
          {invio ? 'Accesso in corso…' : 'Accedi'}
        </button>
      </form>
      <p className="mt-4 text-center text-tenue">
        Non hai un account?{' '}
        <Link className="link" to={`/registrati?da=${encodeURIComponent(da)}`}>
          Registrati
        </Link>
      </p>
    </div>
  )
}
