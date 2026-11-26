/**
 * Hide a .seatplan bundle inside a PNG as a private ancillary chunk ("seRp"),
 * so a shared picture can be re-opened for editing. Image viewers ignore it.
 */
const CHUNK = 'seRp'
const SIG = [137, 80, 78, 71, 13, 10, 26, 10]

let table: Uint32Array | null = null
function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function isPng(b: Uint8Array) {
  return SIG.every((v, i) => b[i] === v)
}

export async function embedInPng(png: Blob, payload: Blob): Promise<Blob> {
  const b = new Uint8Array(await png.arrayBuffer())
  if (!isPng(b)) throw new Error('Not a PNG')
  const data = new Uint8Array(await payload.arrayBuffer())
  // Find IEND (last 12 bytes in a well-formed PNG).
  const iend = b.length - 12
  const chunk = new Uint8Array(12 + data.length)
  const dv = new DataView(chunk.buffer)
  dv.setUint32(0, data.length)
  const typeAndData = new Uint8Array(4 + data.length)
  for (let i = 0; i < 4; i++) typeAndData[i] = CHUNK.charCodeAt(i)
  typeAndData.set(data, 4)
  chunk.set(typeAndData, 4)
  dv.setUint32(8 + data.length, crc32(typeAndData))
  return new Blob([b.slice(0, iend), chunk, b.slice(iend)], { type: 'image/png' })
}

/** Returns the embedded bundle, or null if the PNG has none. */
export async function extractFromPng(file: Blob): Promise<Blob | null> {
  const b = new Uint8Array(await file.arrayBuffer())
  if (!isPng(b)) return null
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let i = 8
  while (i + 12 <= b.length) {
    const len = dv.getUint32(i)
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7])
    if (type === CHUNK) return new Blob([b.slice(i + 8, i + 8 + len)], { type: 'application/zip' })
    if (type === 'IEND') break
    i += 12 + len
  }
  return null
}

export { crc32 }
