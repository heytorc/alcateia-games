// Renderiza as cenas em PNG (ampliação inteira, sem suavização) para revisão:
//   node art/pixelcore/lobby/render.mjs [t=3000] [escala=2] → art/pixelcore/lobby/shots/<cena>-<tamanho>.png
import { writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCENES } from './scenes.js'
import { Px } from './px.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const t = Number(process.argv[2] ?? 3000), k = Number(process.argv[3] ?? 2)
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = y * (w * 3 + 1) + 1 + x * 3; raw[j] = rgba[i]; raw[j + 1] = rgba[i + 1]; raw[j + 2] = rgba[i + 2] }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
for (const s of SCENES)
  for (const [name, W, H] of [['desktop', 480, 150], ['celular', 210, 120]]) {
    const b = new Px(W, H)
    const t0 = performance.now()
    s.make(W, H).frame(b, t)
    const ms = performance.now() - t0
    const out = new Uint8ClampedArray(W * k * H * k * 4)
    for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) { const i = (((y / k) | 0) * W + ((x / k) | 0)) * 4, j = (y * W * k + x) * 4; out.set(b.d.subarray(i, i + 4), j) }
    writeFileSync(join(HERE, 'shots', `${s.id}-${name}.png`), png(W * k, H * k, out))
    const cols = new Set(); for (let i = 0; i < b.d.length; i += 4) cols.add((b.d[i] << 16) | (b.d[i + 1] << 8) | b.d[i + 2])
    console.log(s.id, name, `${ms.toFixed(0)} ms (make+frame)`, `${cols.size} cores`)
  }
