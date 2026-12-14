// Base de pixel art das variações do lobby: os mesmos helpers de src/components/games/city-pixel.ts (cores só da
// paleta de palette-spec.js, mistura de luz que volta para a paleta em Oklab, passos com pontilhado estreito), para que
// a variação aprovada seja portada para o app sem mudar de técnica.
import { RAMPS } from '../palette-spec.js'
import { rampFrom } from '../../../.claude/skills/pixelcore/assets/engine/gfx/palette.js'

const hex = (n) => '#' + n.toString(16).padStart(6, '0')
/** Rampas da paleta, escuro → claro, como strings #rrggbb. */
export const P = Object.fromEntries(Object.entries(RAMPS).map(([k, r]) => [k, rampFrom(r.anchors, r.steps).map(hex)]))

const RGB = new Map()
export function rgbOf(c) {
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
function oklab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const ALL_LAB = ALL.map((c) => oklab(...rgbOf(c)))
const SNAP = new Map()
/** Cor da paleta mais próxima em Oklab (o croma pesa mais, para a luz não virar cinza). */
export function snap(r, g, b) {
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
export const mixRGB = (a, b, t) => snap(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
export const mixHex = (a, b, t) => mixRGB(rgbOf(a), rgbOf(b), t)

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((r) => r.map((v) => (v + 0.5) / 16))
export const bayer = (x, y) => BAYER[y & 3][x & 3]
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
/** Passo inteiro com pontilhado só numa faixa estreita da transição (sem xadrez espalhado). */
export function step(f, x, y, sharp = 3) {
  const base = Math.floor(f)
  const s = clamp((f - base - 0.5) * sharp + 0.5)
  return base + (s > bayer(x, y) ? 1 : 0)
}
/** Tom `f` (contínuo) da rampa, em passo inteiro. */
export const tone = (ramp, f, x, y, sharp = 3) => ramp[clamp(step(f, x, y, sharp), 0, ramp.length - 1)]

export function hash(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}
export const hash2 = (x, y, s = 0) => hash(x * 157.31 + y * 311.7 + s * 71.3)
/** Ruído de valor 1D suave, 0..1. */
export function vnoise(x, seed = 0) {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  return hash(i + seed * 1013) * (1 - u) + hash(i + 1 + seed * 1013) * u
}
/** Ruído fractal 1D (3 oitavas), 0..1. */
export const fbm = (x, seed = 0) => (vnoise(x, seed) * 0.57 + vnoise(x * 2.1, seed + 7) * 0.29 + vnoise(x * 4.3, seed + 13) * 0.14)

/** Tempo em degraus: o mesmo valor durante `ms` (movimento em poses seguradas, nunca sub-px). */
export const held = (t, ms) => Math.floor(t / ms)

/** Buffer RGBA de pixels inteiros. */
export class Px {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.d = new Uint8ClampedArray(w * h * 4)
  }
  set(x, y, c) {
    x = Math.floor(x)
    y = Math.floor(y)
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
    y = Math.floor(y)
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null
    const i = (y * this.w + x) * 4
    return this.d[i + 3] ? [this.d[i], this.d[i + 1], this.d[i + 2]] : null
  }
  getHex(x, y) {
    const c = this.get(x, y)
    return c ? snap(...c) : null
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c)
  }
  /** Mistura a cor atual do px com `c`; o resultado volta para a paleta. */
  tint(x, y, c, t) {
    const cur = this.get(x, y)
    if (cur) this.set(x, y, mixRGB(cur, rgbOf(c), t))
  }
  copyFrom(o) {
    this.d.set(o.d)
  }
}
