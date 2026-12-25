import { useState } from 'react'
import { ErroreApi } from '../api/client.ts'
import { Avviso, Modale } from '../componenti/ui.tsx'

/** Conferma di eliminazione usata da servizi e operatori. */
export function ConfermaElimina({
  nome,
  onChiudi,
  elimina,
  onFatto,
}: {
  nome: string
  onChiudi: () => void
  elimina: () => Promise<unknown>
  onFatto: () => void
}) {
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState('')
  async function conferma() {
    setInvio(true)
    setErrore('')
    try {
      await elimina()
      onFatto()
      onChiudi()
    } catch (x) {
      setErrore(x instanceof ErroreApi ? x.message : 'Qualcosa è andato storto. Riprova.')
      setInvio(false)
    }
  }
  return (
    <Modale titolo={`Eliminare «${nome}»?`} onChiudi={onChiudi}>
      <p>Non comparirà più nell'elenco. Le prenotazioni già fatte restano nello storico.</p>
      {errore && (
        <div className="mt-3">
          <Avviso tipo="errore">{errore}</Avviso>
        </div>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button type="button" className="btn btn-secondario" onClick={onChiudi}>
          Annulla
        </button>
        <button type="button" className="btn btn-pericolo" disabled={invio} onClick={conferma}>
          {invio ? 'Elimino…' : 'Elimina'}
        </button>
      </div>
    </Modale>
  )
}
