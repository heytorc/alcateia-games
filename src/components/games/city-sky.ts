import { PAL } from '@/components/games/city-palette'
import { bayer, clamp, hash, Px, rgbOf, step, textMask, textW } from '@/components/games/city-pixel'
import { GROUND_Y as G } from '@/lib/city-scene'

/*
 * Céu e prédios ao fundo da rua, no padrão pixelcore: o céu em faixas da rampa `sky` (pontilhado só na emenda),
 * a lua acendendo o ar em volta, estrelas e holofotes em passos segurados; os prédios saem de uma receita com
 * variação por prédio (sem ladrilho repetido) e somem na névoa magenta perto do chão.
 */

const SKY = PAL.sky.map(rgbOf)
const STAR_SPAN = 640
const STARS = Array.from({ length: 64 }, (_, i) => ({
  x: hash(i * 3.1) * STAR_SPAN,
  y: Math.round(2 + hash(i * 7.7) * 84),
  big: hash(i * 1.3) < 0.12,
  ph: hash(i * 9.9) * 3000,
}))
const CLOUDS = [
  { y: 19, segs: [[0, 26], [30, 12], [46, 30]], ms: 420, off: 0 },
  { y: 43, segs: [[0, 38], [44, 18], [66, 10]], ms: 300, off: 170 },
]
const MOON_LIGHT = (() => {
  const l = [-0.55, -0.4, 0.73]
  const n = Math.hypot(...l)
  return l.map((v) => v / n)
})()
const CRATERS = [[-3, -2, 2.2], [3, 3, 1.6], [4, -4, 1.3], [-1, 5, 1.2]]

let idxBuf = new Int8Array(0)

/** Céu inteiro (linhas 0..G) no buffer do quadro, que começa na linha 0. */
export function drawSky(buf: Px, t: number, cam: number, animate: boolean) {
  const W = buf.w
  if (idxBuf.length < W * G) idxBuf = new Int8Array(W * G)
  const idx = idxBuf
  const mx = Math.round(W * 0.78 - cam * 0.03)
  const my = 26
  const q = animate ? Math.floor(t / 100) * 100 : 0 // holofotes giram em passos de 100 ms
  const beams = [
    { x: Math.round(W * 0.25 - cam * 0.15), a: Math.round((Math.sin(q * 0.00045) * 0.45) / 0.03) * 0.03 },
    { x: Math.round(W * 0.72 - cam * 0.15), a: Math.round((Math.sin(q * 0.00035 + 2) * 0.45) / 0.03) * 0.03 },
  ].map((b) => ({ ...b, s: Math.sin(b.a), c: Math.cos(b.a) }))
  const d = buf.d
  for (let y = 0; y < G; y++) {
    const fy = 6 * Math.pow(y / G, 1.7)
    for (let x = 0; x < W; x++) {
      let f = fy
      const dm = Math.hypot(x - mx, y - my)
      if (dm < 44) f += 1.2 * (1 - dm / 44)
      for (const b of beams) {
        const dx = x - b.x
        const dy = y - (G - 36)
        const along = dx * b.s - dy * b.c
        if (along <= 0 || along >= 150) continue
        const perp = dx * b.c + dy * b.s
        if (Math.abs(perp) < 1 + along * 0.06) f += 1.1 * (1 - along / 150)
      }
      const i = clamp(step(Math.min(f, 6), x, y), 0, 6)
      idx[y * W + x] = i
      const c = SKY[i]
      const j = (y * W + x) * 4
      d[j] = c[0]
      d[j + 1] = c[1]
      d[j + 2] = c[2]
      d[j + 3] = 255
    }
  }
  // estrelas: só no céu escuro; cintilam em três níveis segurados (~0,4 s)
  STARS.forEach((s, i) => {
    const x = Math.round((((s.x - cam * 0.04) % STAR_SPAN) + STAR_SPAN) % STAR_SPAN)
    if (x >= W || idx[s.y * W + x] > 3 || Math.hypot(x - mx, s.y - my) < 14) return
    const tw = animate ? hash(i * 5 + Math.floor((t + s.ph) / 420)) : 0.5
    buf.set(x, s.y, tw > 0.82 ? PAL.fur[5] : tw > 0.3 ? PAL.fur[4] : PAL.violet[2])
    if (s.big && tw > 0.3)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) buf.set(x + dx, s.y + dy, PAL.violet[2])
  })
  // lua: esfera iluminada pela esquerda, com crateras; o lado de sombra fica no tom do céu claro
  const M = [PAL.sky[4], PAL.fur[3], PAL.fur[4], PAL.orange[4], PAL.fur[5]]
  for (let y = my - 10; y <= my + 10; y++)
    for (let x = mx - 10; x <= mx + 10; x++) {
      const nx = (x - mx) / 10.5
      const ny = (y - my) / 10.5
      const d2 = nx * nx + ny * ny
      if (d2 > 1) continue
      const dot = nx * MOON_LIGHT[0] + ny * MOON_LIGHT[1] + Math.sqrt(1 - d2) * MOON_LIGHT[2]
      let lv = dot > 0.82 ? 4 : dot > 0.55 ? 3 : dot > 0.22 ? 2 : dot > -0.05 ? 1 : 0
      if (lv && CRATERS.some(([cx, cy, r]) => Math.hypot(x - mx - cx, y - my - cy) < r)) lv -= 1
      buf.set(x, y, M[lv])
    }
  // nuvens finas: topo aceso pela lua, barriga mais escura que o céu; andam 1 px por passo
  for (const c of CLOUDS) {
    const span = W + 140
    const x0 = ((((c.off + (animate ? Math.floor(t / c.ms) : 0) - Math.round(cam * 0.06)) % span) + span) % span) - 110
    for (const [dx, len] of c.segs) {
      const rows: Array<[number, number, number]> = [[2, len - 3, 2], [0, len, 1], [3, len - 4, -1]]
      rows.forEach(([a, b, k], r) => {
        for (let x = x0 + dx + a; x < x0 + dx + b; x++) {
          if (x < 0 || x >= W) continue
          const y = c.y + r
          const near = Math.hypot(x - mx, y - my) < 22
          buf.set(x, y, r === 0 && near ? PAL.fur[3] : PAL.sky[clamp(idx[y * W + x] + k + (near && k > 0 ? 1 : 0), 0, 6)])
        }
      })
    }
  }
}

const BILLBOARDS = ['VHS', 'DISCO', 'PIZZA', 'ARCADE', 'HOTEL', 'RADIO']
const NEON_RAMPS = ['pink', 'cyan', 'gold', 'violet', 'green', 'orange'] as const

/** Origem das camadas de prédios: começam antes do x 0 para cobrir a câmera centralizada (cena mais larga que a rua). */
export const SKYLINE_ORIGIN = -640

export type Skyline = {
  buf: Px
  beacons: Array<{ x: number; y: number; ph: number }>
  tvs: Array<{ x: number; y: number; ph: number }>
}

/** Uma camada de prédios. `far` = silhueta com névoa forte; senão, plano do meio com janelas, faces e letreiros. */
export function buildSkyline(width: number, seed: number, far: boolean): Skyline {
  const buf = new Px(width, G, 0)
  const out: Skyline = { buf, beacons: [], tvs: [] }
  let s = seed
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296
  const N = PAL.night
  const body = far ? N[2] : N[3]
  const litC = far ? N[3] : N[4]
  const topC = far ? N[3] : N[5]
  const hazeC = far ? PAL.sky[3] : PAL.sky[4]
  const hazeH = far ? 46 : 22
  const hazeMax = far ? 0.85 : 0.5
  // névoa: perto do chão o prédio some no ar magenta (pontilhado ordenado, não alfa)
  const put = (x: number, y: number, c: string) => buf.set(x, y, clamp((y - (G - hazeH)) / hazeH) * hazeMax > bayer(x, y) ? hazeC : c)
  let board = 0
  let x = -6
  while (x < width) {
    const w = far ? 14 + Math.floor(rnd() * 18) : 18 + Math.floor(rnd() * 24)
    const h = far ? 56 + Math.floor(rnd() * 46) : 34 + Math.floor(rnd() * 46)
    const top = G - h
    const roof = Math.floor(rnd() * 5) // 0 reto, 1 platibanda, 2 escalonado, 3 caixa d'água, 4 antena
    for (let y = top; y < G; y++)
      for (let i = 0; i < w; i++) put(x + i, y, y === top ? topC : i >= w - (far ? 1 : 2) ? litC : !far && i === 0 ? N[2] : body)
    if (roof === 1) for (let i = -1; i <= w; i++) put(x + i, top - 1, topC)
    if (roof === 2) {
      const sw = Math.floor(w * 0.55)
      const sh = 5 + Math.floor(rnd() * 8)
      const sx = x + Math.floor((w - sw) / 2)
      for (let y = top - sh; y < top; y++) for (let i = 0; i < sw; i++) put(sx + i, y, y === top - sh ? topC : i >= sw - 1 ? litC : body)
    }
    if (roof === 3) {
      const tx = x + 3 + Math.floor(rnd() * Math.max(1, w - 10))
      put(tx, top - 1, body)
      put(tx + 5, top - 1, body)
      for (let y = top - 6; y < top - 1; y++)
        for (let i = 0; i < 6; i++) put(tx + i, y, y === top - 6 ? topC : i === 5 ? litC : (y - top) % 2 ? body : N[2])
    }
    if (roof === 4) {
      const ax = x + 2 + Math.floor(rnd() * (w - 4))
      const ah = 6 + Math.floor(rnd() * 9)
      for (let y = top - ah; y < top; y++) put(ax, y, litC)
      out.beacons.push({ x: ax, y: top - ah - 1, ph: rnd() * 2400 })
    }
    // janelas em aglomerados de 2 px (longe 2×1, meio 2×2), poucas acesas, algumas TVs que piscam
    const wh = far ? 1 : 2
    for (let wy = top + 4; wy < G - 6; wy += far ? 4 : 5)
      for (let wx = x + 3; wx + 2 <= x + w - 3; wx += 4) {
        const on = rnd() < (far ? 0.1 : 0.2)
        if (!on && far) continue
        if (on && !far && rnd() < 0.15) {
          out.tvs.push({ x: wx, y: wy, ph: rnd() * 9 })
          continue
        }
        const c = on ? (far ? PAL.gold[1] : rnd() < 0.8 ? PAL.gold[3] : PAL.orange[3]) : N[2]
        for (let j = 0; j < wh; j++) for (let i = 0; i < 2; i++) put(wx + i, wy + j, on && j === wh - 1 && !far ? PAL.gold[2] : c)
      }
    // letreiro no telhado (plano do meio): pernas e placa acesa pelo próprio tubo, que também acende o telhado
    if (!far && w > 26 && rnd() < 0.5) {
      const text = BILLBOARDS[board++ % BILLBOARDS.length]
      const ramp = PAL[NEON_RAMPS[Math.floor(rnd() * NEON_RAMPS.length)]]
      const bw = textW(text) + 4
      const bx = x + Math.floor((w - bw) / 2)
      const by = top - 11
      for (const lx of [bx + 2, bx + bw - 3]) for (let y = by + 9; y < top; y++) put(lx, y, N[1])
      for (let y = by; y < by + 9; y++)
        for (let i = 0; i < bw; i++) put(bx + i, y, i === 0 || i === bw - 1 || y === by || y === by + 8 ? ramp[1] : ramp[0])
      for (const [px, py] of textMask(text)) buf.set(bx + 2 + px, by + 2 + py, ramp[3])
      for (let i = 0; i < w; i++) buf.set(x + i, top, ramp[1])
    }
    x += w + (rnd() < 0.3 ? 5 + Math.floor(rnd() * 10) : Math.floor(rnd() * 3))
  }
  return out
}

const TV = [PAL.cyan[1], PAL.cyan[2], PAL.blue[3], PAL.violet[2], PAL.cyan[3]]

/** Luzes de antena (piscam a cada 2,4 s) e TVs nas janelas (trocam de cor a cada 260 ms). */
export function drawSkylineDyn(buf: Px, layer: Skyline, ox: number, t: number, animate: boolean) {
  for (const b of layer.beacons) {
    const on = !animate || (t + b.ph) % 2400 < 1200
    buf.set(b.x + ox, b.y, on ? PAL.red[4] : PAL.red[1])
    buf.set(b.x + ox + 1, b.y, on ? PAL.red[3] : PAL.red[1])
  }
  for (const w of layer.tvs) buf.rect(w.x + ox, w.y, 2, 2, TV[Math.floor(hash(w.ph + (animate ? Math.floor(t / 260) : 0)) * TV.length)])
}
