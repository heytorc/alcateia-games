// Pilotos dos elementos da rua (pixelcore): céu, prédios ao fundo, neon e luz, rua molhada, chuva, carros e pessoas.
// Tudo em Canvas 2D com pixels inteiros, cores só das rampas de palette-spec.js e luz calculada em passos
// (nada de degradê contínuo, shadowBlur ou alfa): é o mesmo caminho que o app usa, então o que for aprovado aqui
// é portado para src/components/games/city-draw.ts sem mudar de técnica.
import { RAMPS } from '../palette-spec.js'
import { rampFrom } from '../../../.claude/skills/pixelcore/assets/engine/gfx/palette.js'

const hex = (n) => '#' + n.toString(16).padStart(6, '0')
export const P = Object.fromEntries(Object.entries(RAMPS).map(([k, r]) => [k, rampFrom(r.anchors, r.steps).map(hex)]))

// Coordenadas iguais às do app: cena de 180 px, fachadas tocam a calçada em G.
export const G = 132
export const H = 180
export const W = 240
export const TICK = 1000 / 60

// ---------- cor ----------
const RGB = new Map()
function rgbOf(c) {
  let v = RGB.get(c)
  if (!v) {
    const n = parseInt(c.slice(1), 16)
    v = [n >> 16, (n >> 8) & 255, n & 255]
    RGB.set(c, v)
  }
  return v
}
const ALL = [...new Set(Object.values(P).flat())]
const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
/** sRGB → Oklab: a cor mais próxima é escolhida por percepção, e a mistura não cai em cinza. */
function oklab(r, g, b) {
  const R = lin(r), Gg = lin(g), B = lin(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * Gg + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * Gg + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * Gg + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const ALL_LAB = ALL.map((c) => oklab(...rgbOf(c)))
const SNAP = new Map()
/** Cor da paleta mais próxima em Oklab: toda mistura de luz volta para a paleta. */
function snap(r, g, b) {
  const key = (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)
  let c = SNAP.get(key)
  if (c) return c
  const [L, A, B] = oklab(r, g, b)
  let best = 1e9
  for (let i = 0; i < ALL.length; i++) {
    const [l2, a2, b2] = ALL_LAB[i]
    const d = (L - l2) ** 2 + 1.6 * ((A - a2) ** 2 + (B - b2) ** 2)
    if (d < best) (best = d), (c = ALL[i])
  }
  SNAP.set(key, c)
  return c
}
function mixRGB(a, b, t) {
  return snap(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
}
const mixHex = (a, b, t) => mixRGB(rgbOf(a), rgbOf(b), t)
const lum = (c) => (0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]) / 255

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((r) => r.map((v) => (v + 0.5) / 16))
const bayer = (x, y) => BAYER[y & 3][x & 3]
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
/** Passo inteiro com pontilhado só numa faixa estreita da transição (sem xadrez espalhado). */
function step(f, x, y, sharp = 3) {
  const base = Math.floor(f)
  const s = clamp((f - base - 0.5) * sharp + 0.5)
  return base + (s > bayer(x, y) ? 1 : 0)
}
export function hash(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

// ---------- buffer de pixels em coordenadas da cena ----------
export class Px {
  constructor(w, h, oy = 0) {
    this.w = w
    this.h = h
    this.oy = oy
    this.d = new Uint8ClampedArray(w * h * 4)
  }
  set(x, y, c) {
    x = Math.floor(x)
    y = Math.floor(y) - this.oy
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    const [r, g, b] = rgbOf(c)
    const i = (y * this.w + x) * 4
    this.d[i] = r
    this.d[i + 1] = g
    this.d[i + 2] = b
    this.d[i + 3] = 255
  }
  get(x, y) {
    x = Math.floor(x)
    y = Math.floor(y) - this.oy
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null
    const i = (y * this.w + x) * 4
    return this.d[i + 3] ? [this.d[i], this.d[i + 1], this.d[i + 2]] : null
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c)
  }
  /** Mistura a cor atual do px com `c` (resultado volta para a paleta). */
  tint(x, y, c, t) {
    const cur = this.get(x, y)
    if (cur) this.set(x, y, mixRGB(cur, rgbOf(c), t))
  }
  blit(src, ox, flip = false) {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const i = (y * src.w + x) * 4
        if (!src.d[i + 3]) continue
        const dx = flip ? ox + src.w - 1 - x : ox + x
        const yy = y + src.oy - this.oy
        if (dx < 0 || dx >= this.w || yy < 0 || yy >= this.h) continue
        const j = (yy * this.w + dx) * 4
        this.d[j] = src.d[i]
        this.d[j + 1] = src.d[i + 1]
        this.d[j + 2] = src.d[i + 2]
        this.d[j + 3] = 255
      }
  }
}

// ---------- fonte 3×5 (letreiros sem antialias) ----------
const FONT = {
  A: ['###', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['###', '#..', '#..', '#..', '###'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'], L: ['#..', '#..', '#..', '#..', '###'], O: ['###', '#.#', '#.#', '#.#', '###'],
  P: ['###', '#.#', '###', '#..', '#..'], R: ['##.', '#.#', '##.', '#.#', '#.#'], S: ['###', '#..', '###', '..#', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'], V: ['#.#', '#.#', '#.#', '#.#', '.#.'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Z: ['###', '..#', '.#.', '#..', '###'], 2: ['###', '..#', '###', '#..', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'],
}
function textMask(text, scale = 1) {
  const pts = []
  ;[...text].forEach((ch, k) => {
    FONT[ch]?.forEach((row, y) =>
      [...row].forEach((v, x) => {
        if (v !== '#') return
        for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) pts.push([k * 4 * scale + x * scale + i, y * scale + j])
      }),
    )
  })
  return pts
}
const textW = (text, scale = 1) => (text.length * 4 - 1) * scale

// =====================================================================
// 1. CÉU: faixas de rampa, ar iluminado pela lua, estrelas em passos, lua com volume, nuvens e holofotes
// =====================================================================
const STARS = Array.from({ length: 64 }, (_, i) => ({ x: hash(i * 3.1) * 640, y: 2 + hash(i * 7.7) * 84, big: hash(i * 1.3) < 0.12, ph: hash(i * 9.9) * 3000 }))
const CLOUDS = [
  { y: 19, segs: [[0, 26], [30, 12], [46, 30]], ms: 420, off: 0 },
  { y: 43, segs: [[0, 38], [44, 18], [66, 10]], ms: 300, off: 170 },
]
const MOON_LIGHT = (() => {
  const l = [-0.55, -0.4, 0.73]
  const n = Math.hypot(...l)
  return l.map((v) => v / n)
})()

export function drawSky(buf, t, cam = 0, { beams = true } = {}) {
  const sky = P.sky
  const mx = Math.round(W * 0.78 - cam * 0.03)
  const my = 26
  const q = Math.floor(t / 100) * 100 // holofotes giram em passos de 100 ms
  const bs = beams
    ? [
        { x: Math.round(W * 0.25 - cam * 0.15), a: Math.round((Math.sin(q * 0.00045) * 0.45) / 0.03) * 0.03 },
        { x: Math.round(W * 0.72 - cam * 0.15), a: Math.round((Math.sin(q * 0.00035 + 2) * 0.45) / 0.03) * 0.03 },
      ]
    : []
  const idx = new Int8Array(W * G)
  for (let y = 0; y < G; y++)
    for (let x = 0; x < W; x++) {
      let f = 6 * Math.pow(y / G, 1.7)
      const dm = Math.hypot(x - mx, y - my)
      if (dm < 44) f += 1.2 * (1 - dm / 44)
      for (const b of bs) {
        const dx = x - b.x
        const dy = y - (G - 36)
        const along = dx * Math.sin(b.a) - dy * Math.cos(b.a)
        const perp = dx * Math.cos(b.a) + dy * Math.sin(b.a)
        if (along > 0 && along < 150 && Math.abs(perp) < 1 + along * 0.06) f += 1.1 * (1 - along / 150)
      }
      const i = clamp(step(Math.min(f, 6), x, y), 0, 6)
      idx[y * W + x] = i
      buf.set(x, y, sky[i])
    }
  // estrelas: só no céu escuro; cintilam em três níveis segurados (~0,4 s)
  for (let i = 0; i < STARS.length; i++) {
    const s = STARS[i]
    const x = Math.round((((s.x - cam * 0.04) % 640) + 640) % 640)
    const y = Math.round(s.y)
    if (x >= W || idx[y * W + x] > 3 || Math.hypot(x - mx, y - my) < 14) continue
    const tw = hash(i * 5 + Math.floor((t + s.ph) / 420))
    const c = tw > 0.82 ? P.fur[5] : tw > 0.3 ? P.fur[4] : P.violet[2]
    buf.set(x, y, c)
    if (s.big && tw > 0.3) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) buf.set(x + dx, y + dy, P.violet[2])
  }
  // lua: esfera iluminada pela esquerda; o lado de sombra fica no tom do céu claro
  const M = [sky[4], P.fur[3], P.fur[4], P.orange[4], P.fur[5]]
  const craters = [[-3, -2, 2.2], [3, 3, 1.6], [4, -4, 1.3], [-1, 5, 1.2]]
  for (let y = my - 10; y <= my + 10; y++)
    for (let x = mx - 10; x <= mx + 10; x++) {
      const nx = (x - mx) / 10.5
      const ny = (y - my) / 10.5
      const d2 = nx * nx + ny * ny
      if (d2 > 1) continue
      const nz = Math.sqrt(1 - d2)
      const dot = nx * MOON_LIGHT[0] + ny * MOON_LIGHT[1] + nz * MOON_LIGHT[2]
      let lv = dot > 0.82 ? 4 : dot > 0.55 ? 3 : dot > 0.22 ? 2 : dot > -0.05 ? 1 : 0
      if (lv && craters.some(([cx, cy, r]) => Math.hypot(x - mx - cx, y - my - cy) < r)) lv -= 1
      buf.set(x, y, M[lv])
    }
  // nuvens finas: topo aceso pela lua, barriga mais escura que o céu; andam 1 px por passo
  for (const c of CLOUDS) {
    const x0 = (((c.off + Math.floor(t / c.ms) - Math.round(cam * 0.06)) % (W + 140)) + W + 140) % (W + 140) - 110
    for (const [dx, len] of c.segs) {
      const rows = [[2, len - 3, 2], [0, len, 1], [3, len - 4, -1]]
      rows.forEach(([a, b, k], r) => {
        for (let x = x0 + dx + a; x < x0 + dx + b; x++) {
          if (x < 0 || x >= W) continue
          const y = c.y + r
          const near = Math.hypot(x - mx, y - my) < 22
          const base = idx[y * W + x]
          buf.set(x, y, r === 0 && near ? P.fur[3] : sky[clamp(base + k + (near && k > 0 ? 1 : 0), 0, 6)])
        }
      })
    }
  }
  return idx
}

// =====================================================================
// 2. PRÉDIOS AO FUNDO: receita com variação por prédio, sem tile repetido; névoa magenta por plano
// =====================================================================
const BILLBOARDS = ['VHS', 'DISCO', 'PIZZA', 'ARCADE', 'HOTEL', 'RADIO']
const NEON_RAMPS = ['pink', 'cyan', 'gold', 'violet', 'green', 'orange']

/** Uma camada de prédios. `far` = silhueta com névoa forte; senão, plano do meio com janelas, faces e letreiros. */
export function buildSkyline(width, seed, far) {
  const buf = new Px(width, G, 0)
  const dyn = { beacons: [], tvs: [] }
  const rnd = (() => {
    let s = seed
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  })()
  const N = P.night
  const body = far ? N[2] : N[3]
  const litC = far ? N[3] : N[4]
  const topC = far ? N[3] : N[5]
  const hazeC = far ? P.sky[3] : P.sky[4]
  const hazeH = far ? 46 : 22
  const hazeMax = far ? 0.85 : 0.5
  const put = (x, y, c) => {
    // névoa: perto do chão o prédio some no ar magenta (pontilhado ordenado, não alfa)
    const hz = clamp((y - (G - hazeH)) / hazeH) * hazeMax
    buf.set(x, y, hz > bayer(x, y) ? hazeC : c)
  }
  let board = 0
  let x = -6
  while (x < width) {
    const w = far ? 14 + Math.floor(rnd() * 18) : 18 + Math.floor(rnd() * 24)
    const h = far ? 56 + Math.floor(rnd() * 46) : 34 + Math.floor(rnd() * 46)
    const top = G - h
    const roof = Math.floor(rnd() * 5) // 0 reto, 1 platibanda, 2 escalonado, 3 caixa d'água, 4 antena
    for (let y = top; y < G; y++)
      for (let i = 0; i < w; i++) {
        // face da direita recebe a lua (2 px), a esquerda fica na sombra
        const c = y === top ? topC : i >= w - (far ? 1 : 2) ? litC : !far && i === 0 ? N[2] : body
        put(x + i, y, c)
      }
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
      for (let y = top - 6; y < top - 1; y++) for (let i = 0; i < 6; i++) put(tx + i, y, y === top - 6 ? topC : i === 5 ? litC : (y - top) % 2 ? body : N[2])
    }
    if (roof === 4) {
      const ax = x + 2 + Math.floor(rnd() * (w - 4))
      const ah = 6 + Math.floor(rnd() * 9)
      for (let y = top - ah; y < top; y++) put(ax, y, litC)
      dyn.beacons.push({ x: ax, y: top - ah - 1, ph: rnd() * 2400 })
    }
    // janelas: aglomerados de 2 px (longe 2×1, meio 2×2), poucas acesas, algumas TVs que piscam
    const ww = far ? 2 : 2
    const wh = far ? 1 : 2
    const gx = far ? 4 : 4
    const gy = far ? 4 : 5
    for (let wy = top + 4; wy < G - 6; wy += gy)
      for (let wx = x + 3; wx + ww <= x + w - 3; wx += gx) {
        const r = rnd()
        const on = r < (far ? 0.1 : 0.2)
        if (!on && far) continue
        if (on && !far && rnd() < 0.15) {
          dyn.tvs.push({ x: wx, y: wy, ph: rnd() * 9 })
          continue
        }
        const c = on ? (far ? P.gold[1] : rnd() < 0.8 ? P.gold[3] : P.orange[3]) : N[2]
        for (let j = 0; j < wh; j++) for (let i = 0; i < ww; i++) put(wx + i, wy + j, on && j === wh - 1 && !far ? P.gold[2] : c)
      }
    // letreiro no telhado (só no plano do meio): pernas, placa acesa pelo próprio tubo
    if (!far && w > 26 && rnd() < 0.5) {
      const text = BILLBOARDS[board++ % BILLBOARDS.length]
      const ramp = P[NEON_RAMPS[Math.floor(rnd() * NEON_RAMPS.length)]]
      const tw = textW(text)
      const bw = tw + 4
      const bx = x + Math.floor((w - bw) / 2)
      const by = top - 11
      for (const lx of [bx + 2, bx + bw - 3]) for (let y = by + 9; y < top; y++) put(lx, y, N[1])
      for (let y = by; y < by + 9; y++) for (let i = 0; i < bw; i++) put(bx + i, y, i === 0 || i === bw - 1 || y === by || y === by + 8 ? ramp[1] : ramp[0])
      for (const [px, py] of textMask(text)) buf.set(bx + 2 + px, by + 2 + py, ramp[3])
      for (let i = 0; i < w; i++) buf.set(x + i, top, ramp[1]) // o telhado recebe a luz do letreiro
    }
    x += w + (rnd() < 0.3 ? 5 + Math.floor(rnd() * 10) : Math.floor(rnd() * 3))
  }
  return { buf, dyn }
}

export function drawSkylineDyn(buf, layer, ox, t) {
  for (const b of layer.dyn.beacons) {
    const on = (t + b.ph) % 2400 < 1200
    buf.set(b.x + ox, b.y, on ? P.red[4] : P.red[1])
    buf.set(b.x + ox + 1, b.y, on ? P.red[3] : P.red[1])
  }
  const tv = [P.cyan[1], P.cyan[2], P.blue[3], P.violet[2], P.cyan[3]]
  for (const w of layer.dyn.tvs) {
    const c = tv[Math.floor(hash(w.ph + Math.floor(t / 260)) * tv.length)]
    buf.rect(w.x + ox, w.y, 2, 2, c)
  }
}

// =====================================================================
// 3–7. FACHADA DE TESTE + RUA: luz local calculada, reflexo no asfalto molhado, vapor, chuva, carros, pessoas
// =====================================================================
export const TOP = G - 70 // a cena de rua começa aqui (fachada térrea + calçada + asfalto)

/** Letreiro rosa falha às vezes: três estalos de 60 ms a cada 5,2 s. A luz que ele joga segue o estado. */
const signOn = (t) => {
  const c = t % 5200
  return c < 4700 || Math.floor((c - 4700) / 60) % 2 === 1
}

function lightsAt(t) {
  return [
    { x: 115, y: G - 44, r: 56, k: signOn(t) ? 1 : 0, ramp: 'pink' },
    { x: 154, y: G - 49, r: 38, k: 0.85, ramp: 'cyan' },
    { x: 44, y: G - 14, r: 36, k: 0.75, ramp: 'orange' },
    { x: 209, y: G - 42, r: 58, k: 1, ramp: 'gold', down: true },
    { x: 27, y: G - 56, r: 16, k: 0.6, ramp: 'orange' },
  ]
}

function lightmap(lights) {
  const h = H - TOP
  const lv = new Float32Array(W * h)
  const dom = new Int8Array(W * h).fill(-1)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < W; x++) {
      let sum = 0
      let best = 0
      for (let i = 0; i < lights.length; i++) {
        const L = lights[i]
        if (!L.k) continue
        const sy = y + TOP
        // no chão, a poça de luz se alonga para baixo (o plano inclinado da calçada e do asfalto)
        const dy = sy > G ? (sy - G) * 0.55 + Math.max(0, G - L.y) : sy - L.y
        const d = Math.hypot(x - L.x, sy > G ? dy : sy - L.y)
        if (d >= L.r) continue
        let v = L.k * (1 - d / L.r) ** 2
        if (L.down && sy < L.y) v *= 0.25
        sum += v
        if (v > best) (best = v), (dom[y * W + x] = i)
      }
      lv[y * W + x] = Math.min(sum, 1.2)
    }
  return { lv, dom, lights }
}

const LIT_MIX = [0, 0.22, 0.4, 0.58]
const LIT_RAMP = { pink: 'litPink', cyan: 'litCyan', gold: 'litGold', orange: 'litOrange' }
/**
 * Cor do material sob a luz local: passos 0–3 da luz dominante. Os tons `night` sobem pela rampa misturada
 * daquela luz (night[2] = degrau 0); outros materiais misturam com a cor da luz e voltam para a paleta.
 */
function litColor(lm, x, y, c) {
  const i = (y - TOP) * W + x
  const v = lm.lv[i]
  if (!v) return c
  const lev = clamp(step(v * 3.2, x, y, 4), 0, 3)
  if (!lev) return c
  const ramp = lm.lights[lm.dom[i]].ramp
  const ni = P.night.indexOf(c)
  if (ni >= 0) {
    const ri = Math.max(ni - 2, -1) + lev
    return ri < 0 ? c : P[LIT_RAMP[ramp]][Math.min(ri, 5)]
  }
  return mixHex(c, P[ramp][3], LIT_MIX[lev])
}

const PUDDLES = [
  [42, G + 24, 16, 2],
  [122, G + 41, 22, 3],
  [186, G + 27, 11, 2],
]
const inPuddle = (x, y) => PUDDLES.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)

function buildStreetBase(lm) {
  const buf = new Px(W, H - TOP, TOP)
  const N = P.night
  const L = (x, y, c) => buf.set(x, y, litColor(lm, x, y, c))
  // parede de tijolos 6×3 em amarração corrida; tons variam por tijolo, não por px
  for (let y = TOP; y < G; y++)
    for (let x = 0; x < W; x++) {
      const row = Math.floor((y - TOP) / 3)
      const shift = (row % 2) * 3
      const mortar = (y - TOP) % 3 === 2 || (x + shift) % 6 === 5
      const hb = hash(Math.floor((x + shift) / 6) * 7.3 + row * 13.1)
      L(x, y, mortar ? N[2] : hb < 0.15 ? N[2] : hb > 0.86 ? N[4] : N[3])
    }
  // janela do apartamento acesa (cortina rosa) e uma apagada
  for (let y = G - 62; y < G - 50; y++)
    for (let x = 20; x < 34; x++) {
      const edge = x === 20 || x === 33 || y === G - 62 || y === G - 51
      buf.set(x, y, edge ? N[4] : x < 23 ? P.pink[1] : y < G - 59 ? P.orange[3] : P.orange[2])
    }
  for (let y = G - 62; y < G - 50; y++)
    for (let x = 50; x < 64; x++) {
      const edge = x === 50 || x === 63 || y === G - 62 || y === G - 51
      L(x, y, edge ? N[4] : (x - y) % 11 === 0 || (x - y) % 11 === 1 ? N[3] : N[1])
    }
  // toldo listrado: topo aceso, borda recortada; a parede logo abaixo fica na sombra dele
  for (let y = G - 33; y < G - 28; y++)
    for (let x = 12; x < 77; x++) {
      if (y === G - 29 && x % 4 > 1) continue
      const stripe = Math.floor((x - 12) / 4) % 2
      const c = stripe ? (y === G - 33 ? P.fur[4] : P.fur[3]) : y === G - 33 ? P.pink[2] : P.pink[1]
      L(x, y, y === G - 30 ? mixHex(c, N[1], 0.35) : c)
    }
  for (let x = 14; x < 75; x++) buf.set(x, G - 28, N[2])
  // vitrine: interior quente (emissor, não recebe luz), prateleiras, produtos em aglomerados, reflexo diagonal no vidro
  const PROD = [P.pink[2], P.cyan[2], P.gold[3], P.green[2], P.red[3]]
  for (let y = G - 26; y < G - 3; y++)
    for (let x = 14; x < 75; x++) {
      if (x === 14 || x === 74 || y === G - 26) {
        L(x, y, N[4])
        continue
      }
      let c = y < G - 23 ? P.orange[3] : P.orange[2]
      if (y === G - 18 || y === G - 10) c = P.orange[1]
      const shelf = y > G - 21 && y < G - 18 ? G - 18 : y > G - 13 && y < G - 10 ? G - 10 : 0
      if (shelf && hash(Math.floor(x / 3) * 3.7 + shelf) < 0.6 && x % 3 !== 2) c = PROD[Math.floor(hash(Math.floor(x / 3) + shelf * 0.1) * PROD.length)]
      const g = (x + (y - G)) % 23
      if (g === 0 || g === 1) c = mixHex(c, P.fur[5], 0.45)
      buf.set(x, y, c)
    }
  for (let x = 13; x < 76; x++) {
    L(x, G - 3, N[5])
    L(x, G - 2, N[4])
    L(x, G - 1, N[3])
  }
  // porta
  for (let y = G - 25; y < G; y++)
    for (let x = 80; x < 93; x++) {
      const frame = x === 80 || x === 92 || y === G - 25
      const glass = x > 82 && x < 90 && y > G - 22 && y < G - 10
      if (glass) buf.set(x, y, y < G - 18 ? P.orange[2] : P.orange[1])
      else L(x, y, frame ? N[4] : N[2])
    }
  L(89, G - 13, P.gold[3])
  L(89, G - 12, P.gold[2])
  // placa do letreiro BAR (o tubo é desenhado por quadro, porque falha)
  for (let y = G - 53; y < G - 35; y++)
    for (let x = 101; x < 129; x++) L(x, y, x === 101 || x === 128 || y === G - 53 || y === G - 36 ? N[2] : N[1])
  for (const bx of [104, 125]) {
    L(bx, G - 55, N[4])
    L(bx, G - 54, N[4])
  }
  // placa vertical 24H (tubo ciano na borda)
  for (let y = G - 63; y < G - 36; y++)
    for (let x = 150; x < 159; x++) buf.set(x, y, x === 150 || x === 158 || y === G - 63 || y === G - 37 ? P.cyan[2] : N[1])
  for (const [px, py] of textMask('2')) buf.set(153 + px, G - 60 + py, P.cyan[4])
  for (const [px, py] of textMask('4')) buf.set(153 + px, G - 53 + py, P.cyan[4])
  for (const [px, py] of textMask('H')) buf.set(153 + px, G - 46 + py, P.cyan[4])
  L(149, G - 60, N[4])
  L(149, G - 40, N[4])
  // poste: coluna com lado aceso, braço, carcaça e lâmpada (emissora)
  for (let y = G - 46; y < G; y++) {
    L(214, y, N[3])
    L(215, y, N[5])
  }
  for (let x = 212; x < 218; x++) {
    L(x, G - 2, N[4])
    L(x, G - 1, N[3])
  }
  for (let x = 207; x < 216; x++) L(x, G - 47, N[4])
  for (let x = 205; x < 212; x++) L(x, G - 46, N[3])
  for (let x = 206; x < 211; x++) buf.set(x, G - 45, x === 206 || x === 210 ? P.gold[4] : P.gold[5])
  // calçada em perspectiva: juntas horizontais mais próximas ao fundo, verticais apontando para o ponto de fuga
  const vx = W / 2
  const vy = G - 80
  const joints = new Set([G + 2, G + 5, G + 9])
  for (let y = G; y < G + 14; y++) {
    const s = (y - vy) / (G + 13 - vy)
    const vj = new Set()
    for (let k = -8; k < 26; k++) vj.add(Math.round(vx + (k * 15 - vx) * s))
    for (let x = 0; x < W; x++) L(x, y, joints.has(y) || vj.has(x) ? N[2] : y === G ? N[2] : N[3])
  }
  // meio-fio: quina acesa, face, sarjeta
  for (let x = 0; x < W; x++) {
    L(x, G + 14, N[5])
    L(x, G + 15, N[4])
    L(x, G + 16, N[0])
  }
  // asfalto: grão em aglomerados de 2 px, faixa amarela gasta, poças (mais escuras e mais espelhadas), bueiro
  for (let y = G + 17; y < H; y++)
    for (let x = 0; x < W; x++) {
      let c = hash(Math.floor(x / 2) * 3.1 + y * 7.7) < 0.12 ? N[2] : N[1]
      if (y === G + 32 && x % 22 >= 4 && x % 22 < 14) c = P.gold[1]
      if (inPuddle(x, y)) c = N[0]
      L(x, y, c)
    }
  for (let x = 191; x < 202; x++) {
    L(x, G + 36, N[2])
    L(x, G + 37, (x - 191) % 3 === 1 ? N[0] : N[3])
  }
  return buf
}

const BASES = new Map()
function streetBase(t) {
  const key = signOn(t) ? 1 : 0
  let v = BASES.get(key)
  if (!v) {
    const lm = lightmap(lightsAt(t))
    v = { buf: buildStreetBase(lm), lm }
    BASES.set(key, v)
  }
  return v
}

function drawSignTube(buf, t) {
  const on = signOn(t)
  const pts = textMask('BAR', 2)
  const set = new Set(pts.map(([x, y]) => x + ',' + y))
  for (const [px, py] of pts) buf.set(104 + px, G - 49 + py, on ? P.pink[4] : P.pink[1])
  if (!on) return
  // vidro do tubo: 1 px em volta das letras, dentro da placa
  for (const [px, py] of pts)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (!set.has(px + dx + ',' + (py + dy))) buf.set(104 + px + dx, G - 49 + py + dy, P.pink[2])
}

/** Asfalto molhado: espelha o que está acima do meio-fio (comprimido 2×, o mais claro de 5 linhas vira risco vertical). */
function reflect(buf, t, ripple) {
  const axis = G + 14
  for (let y = G + 17; y < H; y++) {
    const fade = 1 - (y - axis) / 46
    const rip = ripple ? Math.floor(t / 160) : 0
    for (let x = 0; x < W; x++) {
      const pud = inPuddle(x, y)
      let sx = x
      if (pud && ripple) sx += hash(y * 3 + rip) < 0.35 ? (hash(y + rip) < 0.5 ? -1 : 1) : 0
      const s = axis - (y - axis) * 2
      let src = null
      let sl = -1
      for (let k = -2; k <= 2; k++) {
        const c = buf.get(sx, s + k)
        if (c && lum(c) > sl) (sl = lum(c)), (src = c)
      }
      if (!src) continue
      // fora das poças o reflexo é riscado: colunas e linhas alternam força (asfalto áspero)
      const streak = pud ? 1 : (hash(x * 1.7) < 0.55 ? 1 : 0.45) * (y % 3 === 0 ? 0.55 : 1)
      const r = (pud ? 0.7 : 0.5 * clamp((sl - 0.28) / 0.45)) * fade * streak
      if (r < 0.08) continue
      const base = buf.get(x, y)
      buf.set(x, y, mixRGB(base, src, r))
    }
  }
}

/** Vento único: chuva, vapor e fumaça leem o mesmo valor (rajada segurada a cada 7 s). */
export const windAt = (t) => (t % 7000 < 1800 ? 0.4 : 0.25)

function steam(buf, t) {
  const bx = 196
  const by = G + 35
  for (let i = 0; i < 6; i++) {
    const age = ((t + i * 520) % 3120) / 3120
    const rise = Math.floor(age * 30)
    const cx = bx + ((i * 3) % 5) - 2 + Math.floor(rise * windAt(t))
    const cy = by - rise
    const r = 1 + Math.floor(age * 3) // tufo cresce em passos inteiros enquanto sobe e some
    const k = 0.42 * (1 - age)
    if (k < 0.08) continue
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r - 1; x <= cx + r + 1; x++)
        if (((x - cx) / (r + 1)) ** 2 + ((y - cy) / r) ** 2 <= 1) buf.tint(x, y, y < cy ? P.violet[3] : P.violet[2], k)
  }
}

// ---------- chuva ----------
const RAIN = [
  { n: 70, v: 3, len: 3, c: P.sky[4], floor: [G + 1, G + 15] },
  { n: 44, v: 4, len: 5, c: P.violet[2], floor: [G + 12, G + 32] },
  { n: 18, v: 6, len: 8, c: P.violet[3], floor: [G + 26, H - 2] },
]
export function drawRain(buf, t, lm) {
  const tick = Math.floor(t / TICK)
  const wind = windAt(t)
  RAIN.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) {
      const seed = li * 1000 + i
      const ground = Math.round(L.floor[0] + hash(seed) * (L.floor[1] - L.floor[0]))
      const top = buf.oy - 10
      const fallTicks = Math.ceil((ground - top) / L.v)
      const cycle = fallTicks + 9
      const local = tick + Math.floor(hash(seed + 0.37) * cycle)
      const k = Math.floor(local / cycle)
      const tc = local - k * cycle
      const x0 = Math.floor(hash(seed * 7.1 + k * 13.7) * (W + 60)) - 30
      if (tc < fallTicks) {
        const y = top + tc * L.v
        for (let j = 0; j < L.len; j++) {
          const yy = y + j
          if (yy >= ground) break
          const xx = x0 + Math.floor((yy - top) * wind)
          let c = L.c
          // gota da frente acende quando cruza uma poça de luz (rosa, ciano, ouro)
          if (li === 2 && lm && yy >= TOP) {
            const ii = (yy - TOP) * W + xx
            if (xx >= 0 && xx < W && lm.lv[ii] > 0.35) c = P[lm.lights[lm.dom[ii]].ramp][3]
          }
          buf.set(xx, yy, c)
        }
      } else {
        // respingo em três quadros segurados (3 ticks cada): traço de 2 px, coroa, gotinhas
        const f = Math.floor((tc - fallTicks) / 3)
        const x = x0 + Math.floor((ground - top) * wind)
        const c = li === 0 ? P.violet[1] : P.violet[3]
        if (f === 0) buf.rect(x, ground, 2, 1, c)
        else if (f === 1) {
          buf.set(x - 1, ground - 1, c)
          buf.set(x + 2, ground - 1, c)
          if (li > 0) buf.rect(x, ground, 2, 1, P.violet[2])
        } else if (li > 0) {
          buf.set(x - 2, ground, P.violet[2])
          buf.set(x + 3, ground, P.violet[2])
        }
        if (li > 0 && inPuddle(x, ground) && f >= 1) {
          const r = f + 1
          buf.tint(x - r, ground, P.violet[3], 0.6)
          buf.tint(x + r + 1, ground, P.violet[3], 0.6)
        }
      }
    }
  })
}

// ---------- carros ----------
export const CAR_MODELS = {
  taxi: { ramp: 'gold', L: 40, cabin: 'sedan', sign: true, checker: true },
  sedan: { ramp: 'red', L: 40, cabin: 'sedan', trim: true },
  hatch: { ramp: 'violet', L: 35, cabin: 'hatch' },
  coupe: { ramp: 'cyan', L: 42, cabin: 'coupe', trim: true },
}
const CARS = new Map()
/** Carro de perfil virado para a direita, numa grade 44×18 (linha 17 = contato com o chão). */
function carSprite(model, spoke, bob) {
  const key = model + spoke + bob
  if (CARS.has(key)) return CARS.get(key)
  const m = CAR_MODELS[model]
  const R = P[m.ramp]
  const n = R.length
  const lit = R[n - 2]
  const mid = R[n - 3]
  const lo = R[n - 4]
  const dark = R[1]
  const buf = new Px(44, 18, 0)
  const L = m.L
  const wheels = [9, L - 10]
  const b = -bob
  // cabine: trapézio por modelo; vidro com reflexo diagonal; coluna do meio
  const cab = (r) =>
    m.cabin === 'sedan' ? [13 - (r - 2), 26 + (r - 2)] : m.cabin === 'hatch' ? [6 - Math.floor((r - 2) / 2), 22 + (r - 2)] : r < 4 ? null : [14 - (r - 4) * 2, 27 + (r - 4) * 3]
  for (let r = 2; r <= 6; r++) {
    const span = cab(r)
    if (!span) continue
    const [a, z] = span
    for (let x = a; x <= z; x++) {
      const edge = r === (m.cabin === 'coupe' ? 4 : 2) || x === a || x === z
      const pillar = Math.abs(x - Math.round((a + z) / 2)) <= 0 && m.cabin !== 'coupe'
      const streak = (x - r * 2) % 9 === 0 || (x - r * 2) % 9 === 1
      buf.set(x, r + b, edge ? (r <= 3 ? lit : mid) : pillar ? mid : streak ? P.cyan[2] : P.blue[1])
    }
  }
  if (m.sign) {
    buf.rect(17, 0 + b, 6, 1, P.gold[5])
    buf.rect(17, 1 + b, 6, 1, P.night[2])
  }
  // carroceria: linha de cintura acesa, lateral, parte baixa e soleira escura; cantos arredondados
  for (let r = 7; r <= 13; r++) {
    const inset = r === 7 ? 2 : r === 8 || r === 13 ? 1 : 0
    for (let x = inset; x < L - inset; x++) {
      let c = r === 7 ? lit : r <= 10 ? mid : r <= 12 ? lo : dark
      if (m.trim && r === 10) c = P.fur[3]
      if (m.checker && r === 10) c = x % 2 ? P.night[0] : P.fur[5]
      buf.set(x, r + b, c)
    }
  }
  const seam = Math.round(L * 0.48)
  for (let r = 8; r <= 12; r++) buf.set(seam, r + b, dark)
  buf.set(seam + 2, 9 + b, P.fur[4])
  for (let r = 9; r <= 11; r++) {
    buf.set(L - 1, r + b, P.fur[4])
    buf.set(0, r + b, P.fur[2])
  }
  buf.rect(L - 2, 8 + b, 2, 2, P.gold[5]) // farol
  buf.rect(0, 8 + b, 2, 2, P.red[4]) // lanterna
  // rodas: caixa escura, pneu, aro e um raio que gira em 4 posições
  const SP = [[0, -1], [1, 0], [0, 1], [-1, 0]]
  for (const cx of wheels) {
    for (let y = 9; y <= 16; y++)
      for (let x = cx - 4; x <= cx + 4; x++) {
        const d = Math.hypot(x - cx, y - 13)
        if (y <= 12 + b && d <= 4.4) buf.set(x, y, P.night[0])
        if (d <= 3.4) buf.set(x, y, Math.abs(x - cx) <= 1 && Math.abs(y - 13) <= 1 ? P.fur[3] : P.fur[0])
      }
    buf.set(cx, 13, P.fur[1])
    buf.set(cx + SP[spoke][0], 13 + SP[spoke][1], P.fur[5])
  }
  CARS.set(key, buf)
  return buf
}

/** Carro na rua: sombra de contato, sprite, reflexo no asfalto e os fachos (chão + ar com chuva). */
export function drawCar(buf, model, x, yb, dir, dist) {
  const spoke = Math.floor(dist / 3) % 4
  const bob = Math.floor(dist / 18) % 5 === 0 ? 1 : 0
  const spr = carSprite(model, spoke, bob)
  const L = CAR_MODELS[model].L
  const ox = dir > 0 ? x : x - (44 - L)
  const top = yb - 17
  for (let i = 3; i < L - 3; i++) buf.tint(dir > 0 ? x + i : x + L - 1 - i, yb, P.night[0], 0.7)
  const sprY = new Px(44, 18, top)
  sprY.d.set(spr.d)
  buf.blit(sprY, ox, dir < 0)
  // reflexo: as linhas de baixo do carro, espelhadas e fracas
  for (let k = 1; k <= 7; k++)
    for (let i = 0; i < 44; i++) {
      const si = ((17 - k) * 44 + i) * 4
      if (!spr.d[si + 3]) continue
      const xx = dir > 0 ? ox + i : ox + 43 - i
      buf.tint(xx, yb + k, hex((spr.d[si] << 16) | (spr.d[si + 1] << 8) | spr.d[si + 2]), 0.34 * (1 - k / 8))
    }
  // farol: poça no asfalto à frente e cone no ar (pontilhado), lanterna: poça vermelha curta atrás
  const front = dir > 0 ? x + L : x - 1
  const back = dir > 0 ? x - 1 : x + L
  for (let d = 0; d < 30; d++) {
    const fx = front + dir * d
    const k = 1 - d / 30
    for (const yy of [yb - 1, yb]) buf.tint(fx, yy, P.gold[4], 0.5 * k)
    const yl = top + 8
    for (let yy = yl - 1 - Math.floor(d * 0.12); yy <= yl + 1 + Math.floor(d * 0.28); yy++) buf.tint(fx, yy, P.gold[4], 0.3 * k)
  }
  for (let d = 0; d < 7; d++) for (const yy of [yb - 1, yb]) buf.tint(back - dir * d, yy, P.red[3], 0.4 * (1 - d / 7))
}

// ---------- pessoas ----------
// Figura de perfil com 22–23 px (acima do piso de 14 px da skill), virada para a direita e espelhada por `dir`.
// Esqueleto: quadril, joelho, tornozelo, ombro, cotovelo e mão; membros com 2 px (frente clara, trás escura).
// Ordem: braço de trás, perna de trás, mochila, tronco e quadril, perna da frente, saia, braço da frente, cabeça, cabelo, acessórios.

/** Ciclo de 8 quadros (pé, elevação, joelho), da perna da frente; a de trás usa o quadro + 4. */
const LEG = [
  [4, 0, 2], // contato à frente
  [2, 0, 2], // apoio, corpo desce
  [0, 0, 1], // passagem
  [-2, 0, 0], // impulso, corpo sobe
  [-4, 0, -1], // contato atrás
  [-3, -2, -1], // calcanhar sobe
  [0, -2, 2], // perna passa dobrada
  [3, -1, 3], // estica para a frente
]
const BOB = [0, 1, 0, -1, 0, 1, 0, -1]

const OUTFITS = ['tee', 'jacket', 'hoodie', 'puffer', 'dress', 'tank']
const TOPS = ['pink', 'cyan', 'gold', 'violet', 'green', 'orange', 'red', 'blue']
const PANTS = [['blue', 2], ['blue', 1], ['night', 3], ['fur', 2], ['orange', 1], ['violet', 1]]
const SHOES = [
  [P.fur[5], P.fur[3]], // tênis branco
  [P.night[1], P.night[0]], // bota preta
  [P.pink[2], P.fur[5]], // cano alto rosa
  [P.orange[1], P.night[0]], // bota marrom
  [P.cyan[2], P.fur[5]], // tênis ciano
]
const HAIRS = [['night', 1], ['orange', 1], ['gold', 3], ['red', 1], ['fur', 4], ['orange', 0]]
const HAIR_STYLES = ['buzz', 'mullet', 'long', 'afro', 'ponytail', 'mohawk', 'bun', 'cap']
const ACCS = ['none', 'none', 'backpack', 'bag', 'headphones', 'shades']

const tone = (name, i) => {
  const r = P[name]
  return [r[Math.max(0, i - 1)], r[i], r[Math.min(r.length - 1, i + 1)], r[Math.min(r.length - 1, i + 2)]]
}

export function lookFor(seed) {
  const pick = (list, salt) => list[Math.floor(hash(seed * 3.3 + salt) * list.length)]
  const outfit = pick(OUTFITS, 3)
  const [pr, pi] = pick(PANTS, 4)
  const [hr, hi] = pick(HAIRS, 2)
  const top = pick(TOPS, 6)
  return {
    skin: 1 + Math.floor(hash(seed * 3.3 + 1) * 4),
    outfit,
    top: tone(top, 2),
    inner: tone(pick(TOPS.filter((t) => t !== top), 7), 3),
    pants: tone(pr, pi),
    shorts: outfit !== 'dress' && hash(seed + 11.3) < 0.2,
    shoes: pick(SHOES, 5),
    hair: tone(hr, hi),
    style: pick(HAIR_STYLES, 9),
    accent: tone(pick(['pink', 'green', 'cyan', 'gold'], 10), 3),
    acc: pick(ACCS, 12),
    pack: tone(pick(['orange', 'red', 'green', 'violet'], 13), 2),
  }
}

export function person(buf, x, y, look, pose, t, dir, lm, seed = 0) {
  const X = (dx) => x + dir * dx
  const S = (dx, dy, c) => buf.set(X(dx), y + dy, c)
  const R = (dx, dy, w, h, c) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) S(dx + i, dy + j, c)
  }
  /** Membro de 2 px: o px de trás (dx-1) um tom abaixo do da frente. */
  const limb = (ax, ay, bx, by, front, back) => {
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1)
    for (let i = 0; i <= n; i++) {
      const px = Math.round(ax + ((bx - ax) * i) / n)
      const py = Math.round(ay + ((by - ay) * i) / n)
      S(px - 1, py, back)
      S(px, py, front)
    }
  }
  const sk = P.skin
  const Sk = [sk[look.skin - 1], sk[look.skin], sk[look.skin + 1]]
  const [T0, T1, T2, T3] = look.top
  const [B0, B1] = look.pants
  const [H0, H1, H2] = look.hair
  const [shoe, sole] = look.shoes
  const dark = (c) => mixHex(c, P.night[1], 0.4)

  // luz de borda: a fonte dominante na altura do peito acende o contorno do lado dela
  let rim = null
  if (lm) {
    const sy = y - 14
    const i = (sy - TOP) * W + x
    if (sy >= TOP && x >= 0 && x < W && lm.lv[i] > 0.4) {
      const L = lm.lights[lm.dom[i]]
      rim = { c: P[L.ramp][3], back: (L.x - x) * dir < 0 }
    }
  }
  for (let i = -3; i <= 3; i++) buf.tint(x + i, y, P.night[0], Math.abs(i) === 3 ? 0.3 : 0.55)

  // ---- pose: posição dos pés, joelhos e mãos ----
  const f = (((Math.floor((t + seed * 137) / 90)) % 8) + 8) % 8
  let legs // [perna de trás, perna da frente]: [pé x, elevação, joelho x, chão]
  let arms // [mão de trás, mão da frente]: [cotovelo x, cotovelo y, mão x, mão y]
  let bob = 0
  let base = 0 // altura dos pés sobre a calçada (skate)
  const walking = pose === 'walk' || pose === 'umbrella'
  if (walking) {
    const n = LEG[f]
    const b = LEG[(f + 4) % 8]
    legs = [[b[0], b[1], b[2], 0], [n[0], n[1], n[2], 0]]
    bob = BOB[f]
    const hx = Math.round(-n[0] * 0.75)
    arms = [[Math.round(-hx * 0.4), -13, -hx, -10], [Math.round(hx * 0.4), -13, hx, -10]]
  } else if (pose === 'skate') {
    base = -3
    const p = ((t + seed * 300) % 1600) / 1600
    const push = p < 0.45 ? Math.sin((Math.PI * p) / 0.45) : 0
    legs = [[-2 - Math.round(push * 3), 0, -1, Math.round(push * 3)], [2, 0, 2, 0]]
    arms = [[-2, -13, -4, -12], [2, -14, 4, -13]]
  } else {
    // parada: peso alterna entre os pés a cada 4 s; ombros respiram
    const shift = Math.floor((t + seed * 900) / 4000) % 2
    legs = [[-1 - shift, 0, -1, 0], [1, 0, 1, 0]]
    bob = (t + seed * 400) % 1800 < 500 ? -1 : 0
    arms = [[-1, -13, -1, -10], [0, -13, 0, -10]]
  }
  const yb = base // linha da sola
  const U = (dy) => yb + dy + bob // tronco e cabeça
  const hipY = U(-10)

  const legDraw = ([fx, lift, kx, drop], front, back, shoeC, soleC) => {
    const ay = yb - 3 + lift + drop
    const ky = yb - 6 + Math.min(0, lift)
    const shortsLeg = look.shorts || look.outfit === 'dress'
    limb(0, hipY, kx, ky, shortsLeg && look.outfit === 'dress' ? Sk[1] : front, shortsLeg && look.outfit === 'dress' ? Sk[0] : back)
    limb(kx, ky, fx, ay, shortsLeg ? Sk[1] : front, shortsLeg ? Sk[0] : back)
    R(fx - 1, ay + 1, 3, 1, shoeC)
    R(fx - 1, ay + 2, 4, 1, soleC)
  }
  const longSleeve = look.outfit === 'jacket' || look.outfit === 'hoodie' || look.outfit === 'puffer'
  const armDraw = ([ex, ey, hx, hy], front, back, far) => {
    limb(0, U(-16), ex, U(ey), front, back)
    const fc = longSleeve || far === 'sleeve' ? front : Sk[1]
    const bc = longSleeve || far === 'sleeve' ? back : Sk[0]
    if (look.outfit === 'tank') limb(0, U(-16), ex, U(ey), Sk[1], Sk[0])
    limb(ex, U(ey), hx, U(hy), look.outfit === 'tank' ? Sk[1] : fc, look.outfit === 'tank' ? Sk[0] : bc)
    S(hx, U(hy + 1), Sk[1])
  }

  // skate: shape com bico levantado, rodas e trucks
  if (pose === 'skate') {
    R(-5, -3, 11, 1, P.pink[2])
    S(-6, -4, P.pink[2])
    S(6, -4, P.pink[2])
    R(-4, -3, 9, 1, P.pink[3])
    R(-4, -2, 2, 1, P.fur[3])
    R(3, -2, 2, 1, P.fur[3])
    R(-4, -1, 2, 1, P.gold[3])
    R(3, -1, 2, 1, P.gold[3])
  }

  // ---- de trás para a frente ----
  if (pose !== 'umbrella') armDraw(arms[0], dark(longSleeve ? T1 : T1), dark(T0))
  legDraw(legs[0], dark(B1), dark(B0), dark(shoe), dark(sole))
  if (look.acc === 'backpack') {
    R(-5, U(-17), 3, 6, look.pack[1])
    R(-5, U(-17), 3, 1, look.pack[2])
    R(-5, U(-17), 1, 6, look.pack[0])
    R(-4, U(-14), 2, 1, look.pack[0])
  }
  // tronco por roupa (x -2..2, linhas -17..-11), quadril -10..-9
  const wide = look.outfit === 'puffer' ? -3 : -2
  for (let r = -17; r <= -11; r++)
    for (let i = wide; i <= 2; i++) {
      let c = i === wide ? T0 : r === -17 ? T2 : T1
      if (r === -11) c = T0
      if (look.outfit === 'puffer' && (r === -15 || r === -13)) c = T0
      S(i, U(r), c)
    }
  if (look.outfit !== 'dress') {
    R(-2, hipY, 4, 2, B1)
    R(-2, hipY, 1, 2, B0)
    if (look.outfit !== 'jacket') S(1, hipY, P.gold[4]) // fivela
  }
  if (look.outfit === 'tee' || look.outfit === 'tank') S(1, U(-17), Sk[1]) // gola
  if (look.outfit === 'tee') S(-1, U(-14), T3) // estampa
  if (look.outfit === 'jacket') {
    for (let r = -16; r <= -11; r++) S(2, U(r), look.inner[1])
    S(1, U(-17), T3)
    S(2, U(-17), T2)
    R(-2, U(-10), 5, 1, T0) // barra da jaqueta sobre o quadril
  }
  if (look.outfit === 'hoodie') {
    R(-3, U(-18), 2, 2, T0)
    S(-3, U(-16), T0)
    R(0, U(-12), 3, 1, T0)
    S(1, U(-16), P.fur[5])
    S(1, U(-15), P.fur[4])
  }
  if (look.outfit === 'puffer') R(-1, U(-18), 3, 1, T1)
  if (rim) for (let r = -17; r <= -11; r++) S(rim.back ? wide : 2, U(r), rim.c)
  legDraw(legs[1], B1, B0, shoe, sole)
  if (look.outfit === 'dress') {
    const rows = [[-2, 2], [-3, 2], [-3, 3], [-3, 3], [-4, 3]]
    rows.forEach(([a, z], k) => {
      for (let i = a; i <= z; i++) S(i, U(-10 + k), k === 4 ? T0 : i === a ? T0 : T1)
    })
  }
  if (look.acc === 'bag') {
    for (let k = 0; k < 6; k++) S(2 - Math.round(k * 0.7), U(-17 + k), P.night[1])
    R(-4, U(-11), 4, 3, look.pack[1])
    R(-4, U(-11), 4, 1, look.pack[2])
  }
  if (look.acc === 'backpack') {
    S(0, U(-17), P.night[1])
    S(1, U(-16), P.night[1])
    S(1, U(-15), P.night[1])
  }

  // braço da frente por pose
  if (pose === 'umbrella') {
    limb(0, U(-16), 1, U(-13), T1, T0)
    limb(1, U(-13), 2, U(-18), T1, T0)
    S(2, U(-19), Sk[1])
  } else if (pose === 'phone') {
    limb(0, U(-16), 1, U(-13), longSleeve ? T1 : T1, T0)
    limb(1, U(-13), 2, U(-18), longSleeve ? T1 : Sk[1], longSleeve ? T0 : Sk[0])
    S(3, U(-19), P.cyan[4])
    S(3, U(-18), P.cyan[3])
  } else armDraw(arms[1], T1, T0)

  // ---- cabeça (5×5 + nariz), orelha, olho, boca ----
  const HEAD = ['.###.', '#####', '#####', '######', '.####']
  const hd = pose === 'phone' ? 1 : 0 // olhando para baixo
  HEAD.forEach((row, r) =>
    [...row].forEach((v, i) => {
      if (v === '#') S(i - 2, U(-23 + r), i === 0 ? Sk[0] : r === 0 && i > 1 ? Sk[2] : Sk[1])
    }),
  )
  R(-1, U(-18), 2, 1, Sk[0]) // pescoço
  S(-1, U(-21), Sk[0])
  S(-1, U(-20), Sk[0])
  S(1, U(-21 + hd), P.night[1])
  S(2, U(-19), Sk[0])
  if (pose === 'phone') {
    S(2, U(-20), mixHex(Sk[1], P.cyan[3], 0.45))
    S(3, U(-20), mixHex(Sk[1], P.cyan[3], 0.45))
  }
  if (rim) for (let r = -22; r <= -19; r++) S(rim.back ? -2 : 3 - (r === -22 ? 1 : 0), U(r), rim.c)

  // ---- cabelo ----
  const st = look.style
  const top = () => {
    R(-1, U(-24), 3, 1, H2)
    R(-2, U(-23), 4, 1, H1)
    S(2, U(-23), H2)
    R(-2, U(-22), 1, 2, H1)
  }
  if (st === 'buzz') top()
  if (st === 'mullet') {
    top()
    R(-3, U(-22), 2, 5, H1)
    R(-3, U(-18), 1, 2, H0)
  }
  if (st === 'long') {
    R(-2, U(-24), 4, 1, H2)
    R(-3, U(-23), 6, 1, H1)
    R(1, U(-22), 2, 1, H1)
    R(-3, U(-22), 2, 7, H1)
    R(-3, U(-17), 1, 2, H0)
    S(-1, U(-21), H0)
    S(-1, U(-20), H0)
  }
  if (st === 'afro')
    for (let yy = -28; yy <= -20; yy++)
      for (let xx = -4; xx <= 3; xx++) {
        const d = Math.hypot(xx + 0.5, yy + 24)
        if (d > 4.3 || (xx >= 0 && yy >= -22) || (xx >= 1 && yy >= -23)) continue
        S(xx, U(yy), xx + yy < -25 ? H2 : xx < -2 && yy > -23 ? H0 : H1)
      }
  if (st === 'ponytail') {
    top()
    S(-3, U(-22), look.accent[1])
    const sway = walking ? (f < 4 ? 0 : 1) : 0
    R(-4 - sway, U(-22), 1, 2, H1)
    R(-5 - sway, U(-20), 1, 2, H1)
    S(-5 - sway, U(-18), H0)
  }
  if (st === 'mohawk') {
    R(-2, U(-23), 4, 1, Sk[0])
    R(-1, U(-26), 3, 1, look.accent[2])
    R(-2, U(-25), 4, 1, look.accent[1])
    R(-2, U(-24), 4, 1, look.accent[0])
  }
  if (st === 'bun') {
    top()
    R(-4, U(-26), 3, 2, H1)
    S(-3, U(-26), H2)
  }
  if (st === 'cap') {
    const C = look.inner
    R(-2, U(-25), 4, 1, C[2])
    R(-2, U(-24), 5, 1, C[1])
    R(3, U(-24), 2, 1, C[0])
    S(-2, U(-23), C[0])
    R(-2, U(-22), 1, 2, H1)
  }
  // ---- acessórios ----
  if (look.acc === 'shades') {
    R(0, U(-21), 3, 1, P.night[0])
    S(2, U(-21), P.violet[3])
  }
  if (look.acc === 'headphones') {
    R(-2, U(st === 'afro' ? -28 : st === 'mohawk' ? -24 : -25), 4, 1, P.night[1])
    R(-1, U(-21), 2, 2, look.accent[1])
    S(-1, U(-21), look.accent[2])
  }
  if (pose === 'umbrella') {
    // cabo do guarda-chuva e copa com varetas, topo aceso e borda em bicos; uma gota escorre da ponta
    for (let r = -29; r <= -20; r++) S(2, U(r), P.fur[2])
    const C = look.inner
    const rows = [[0, 4], [-3, 7], [-5, 9], [-6, 10]]
    rows.forEach(([a, z], k) => {
      for (let i = a; i <= z; i++) S(i, U(-34 + k), k === 0 ? C[2] : (i - 2) % 4 === 0 ? C[0] : k === 1 ? C[2] : C[1])
    })
    for (let i = -6; i <= 10; i++) if ((i + 6) % 4 !== 3) S(i, U(-30), C[0])
    S(2, U(-35), P.fur[3])
    const drip = (t + seed * 211) % 1400
    if (drip < 600) S(-6, U(-29 + Math.floor(drip / 120)), P.violet[3])
  }
}

// ---------- cena de rua completa ----------
const WALKERS = [
  { seed: 3, dir: 1, k: 4, y: G + 6, off: 10, pose: 'walk' },
  { seed: 8, dir: -1, k: 5, y: G + 9, off: 140, pose: 'walk' },
  { seed: 15, dir: 1, k: 4, y: G + 12, off: 200, pose: 'umbrella' },
  { seed: 21, dir: -1, k: 4, y: G + 4, off: 60, pose: 'walk' },
  { seed: 27, dir: 1, k: 2, y: G + 11, off: 120, pose: 'skate' },
]
const STANDERS = [
  { seed: 33, x: 96, y: G + 3, pose: 'phone', dir: 1 },
  { seed: 40, x: 166, y: G + 4, pose: 'stand', dir: -1 },
]
const TRAFFIC = [
  { model: 'taxi', dir: -1, k: 2, yb: G + 30, off: 0 },
  { model: 'hatch', dir: -1, k: 3, yb: G + 30, off: 170 },
  { model: 'sedan', dir: 1, k: 2, yb: G + 45, off: 40 },
  { model: 'coupe', dir: 1, k: 1, yb: G + 45, off: 230 },
]

const wrap = (v, span) => ((v % span) + span) % span

/** Desenha a cena de rua em `buf` (oy = TOP). Opções ligam cada elemento, para os pilotos isolados. */
export function drawStreet(buf, t, o = {}) {
  const { buf: base, lm } = streetBase(t)
  buf.d.set(base.d)
  drawSignTube(buf, t)
  const tick = Math.floor(t / TICK)
  if (o.people) {
    const all = [
      ...STANDERS.map((s) => ({ ...s, x: s.x, dir: hash(s.seed + Math.floor(t / 3200)) > 0.75 ? -s.dir : s.dir })),
      ...WALKERS.map((w) => ({ ...w, x: wrap(w.off + w.dir * Math.floor(tick / w.k), W + 40) - 20 })),
    ].sort((a, b) => a.y - b.y)
    for (const p of all) person(buf, p.x, p.y, lookFor(p.seed), p.pose, t, p.dir, lm, p.seed)
  }
  reflect(buf, t, !!o.rain)
  if (o.cars) {
    const cars = TRAFFIC.map((c) => {
      const dist = Math.floor(tick / c.k)
      return { ...c, dist, x: wrap(c.off + c.dir * dist, W + 100) - 50 }
    }).sort((a, b) => a.yb - b.yb)
    for (const c of cars) drawCar(buf, c.model, c.x, c.yb, c.dir, c.dist)
  }
  if (o.steam) steam(buf, t)
  if (o.rain) drawRain(buf, t, lm)
  return lm
}

export { lightsAt, signOn }
