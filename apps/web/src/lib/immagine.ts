/** Peso massimo accettato dal server per una foto (stesso valore dell'API). */
export const MAX_BYTE_FOTO = 500 * 1024

/**
 * Rimpicciolisce una foto nel browser prima di caricarla: lato lungo al massimo 1400 px, JPEG.
 * Se pesa ancora troppo riprova più piccola. Così anche le foto del telefono (5–10 MB) vanno bene.
 */
export async function rimpicciolisci(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    for (const [lato, qualita] of [[1400, 0.82], [1200, 0.75], [1000, 0.7], [800, 0.65]] as const) {
      const scala = Math.min(1, lato / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bitmap.width * scala)
      canvas.height = Math.round(bitmap.height * scala)
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', qualita))
      if (blob && blob.size <= MAX_BYTE_FOTO) return blob
    }
  } finally {
    bitmap.close()
  }
  throw new Error('La foto è troppo pesante anche rimpicciolita.')
}
