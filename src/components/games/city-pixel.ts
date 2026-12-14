import { PAL } from '@/components/games/city-palette'

/**
 * Base de pixel art da rua e do lobby (regras do pixelcore): um buffer de pixels inteiros em coordenadas da cena,
 * cores só da paleta (`city-palette.ts`) e misturas de luz que voltam para a paleta pela cor mais próxima em Oklab.
 */

export type RGB = readonly [number, number, number]

const RGB_CACHE = new Map<string, RGB>()
export function rgbOf(c: string): RGB {
  let v = RGB_CACHE.get(c)
  if (!v) {
    const n = parseInt(c.slice(1), 16)
    v = [n >> 16, (n >> 8) & 255, n & 255]
    RGB_CACHE.set(c, v)
  }
  return v
}

const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
function oklab(r: number, g: number, b: number): RGB {
  const R = lin(r)
  const Gg = lin(g)
  const B = lin(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * Gg + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * Gg + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * Gg + 0.6299787005 * B)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const ALL = [...new Set(Object.values(PAL).flat())] as string[]
const ALL_LAB = ALL.map((c) => oklab(...rgbOf(c)))
const SNAP = new Map<number, string>()

/** Cor da paleta mais próxima em Oklab (o croma pesa mais, para a luz não virar cinza). */
export function snap(r: number, g: number, b: number) {
  const key = (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)
  let c = SNAP.get(key)
  if (c) return c
  const [L, A, B] = oklab(r, g, b)
  let best = Infinity
  c = ALL[0]
  for (let i = 0; i < ALL.length; i++) {
    const [l2, a2, b2] = ALL_LAB[i]
    const d = (L - l2) ** 2 + 1.6 * ((A - a2) ** 2 + (B - b2) ** 2)
    if (d < best) {
      best = d
      c = ALL[i]
    }
  }
  SNAP.set(key, c)
  return c
}

export const mixRGB = (a: RGB, b: RGB, t: number) => snap(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
export const mixHex = (a: string, b: string, t: number) => mixRGB(rgbOf(a), rgbOf(b), t)
export const lum = (c: RGB) => (0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]) / 255

/** Índice na rampa `night` de uma cor próxima o bastante (Oklab), ou -1: decide se a luz usa a rampa misturada. */
const NIGHT_LAB = PAL.night.map((c) => oklab(...rgbOf(c)))
const NEAR_NIGHT = new Map<string, number>()
export function nearNight(c: string) {
  let v = NEAR_NIGHT.get(c)
  if (v !== undefined) return v
  const [L, A, B] = oklab(...rgbOf(c))
  let best = 0.0036
  v = -1
  NIGHT_LAB.forEach(([l2, a2, b2], i) => {
    const d = (L - l2) ** 2 + (A - a2) ** 2 + (B - b2) ** 2
    if (d < best) {
      best = d
      v = i
    }
  })
  NEAR_NIGHT.set(c, v)
  return v
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16))
export const bayer = (x: number, y: number) => BAYER[y & 3][x & 3]
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

/** Passo inteiro com pontilhado só numa faixa estreita da transição (sem xadrez espalhado). */
export function step(f: number, x: number, y: number, sharp = 3) {
  const base = Math.floor(f)
  const s = clamp((f - base - 0.5) * sharp + 0.5)
  return base + (s > bayer(x, y) ? 1 : 0)
}

/** Tom `f` (contínuo) da rampa, em passo inteiro. */
export const tone = (ramp: readonly string[], f: number, x: number, y: number, sharp = 3) =>
  ramp[clamp(step(f, x, y, sharp), 0, ramp.length - 1)]

/** Hash determinístico 0..1, para sortear sem guardar estado entre quadros. */
export function hash(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}
export const hash2 = (x: number, y: number, s = 0) => hash(x * 157.31 + y * 311.7 + s * 71.3)

/** Ruído de valor 1D suave, 0..1. */
export function vnoise(x: number, seed = 0) {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  return hash(i + seed * 1013) * (1 - u) + hash(i + 1 + seed * 1013) * u
}
/** Ruído fractal 1D (3 oitavas), 0..1. */
export const fbm = (x: number, seed = 0) => vnoise(x, seed) * 0.57 + vnoise(x * 2.1, seed + 7) * 0.29 + vnoise(x * 4.3, seed + 13) * 0.14

/** Tempo em degraus: o mesmo valor durante `ms` (movimento em poses seguradas, nunca sub-px). */
export const held = (t: number, ms: number) => Math.floor(t / ms)

/** Buffer RGBA de pixels inteiros; `oy` é a linha da cena onde ele começa. */
export class Px {
  readonly d: Uint8ClampedArray<ArrayBuffer>
  constructor(
    readonly w: number,
    readonly h: number,
    readonly oy = 0,
  ) {
    this.d = new Uint8ClampedArray(w * h * 4)
  }
  setRGB(x: number, y: number, c: RGB) {
    x = Math.floor(x)
    y = Math.floor(y) - this.oy
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    const i = (y * this.w + x) * 4
    this.d[i] = c[0]
    this.d[i + 1] = c[1]
    this.d[i + 2] = c[2]
    this.d[i + 3] = 255
  }
  set(x: number, y: number, c: string) {
    this.setRGB(x, y, rgbOf(c))
  }
  get(x: number, y: number): RGB | null {
    x = Math.floor(x)
    y = Math.floor(y) - this.oy
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null
    const i = (y * this.w + x) * 4
    return this.d[i + 3] ? [this.d[i], this.d[i + 1], this.d[i + 2]] : null
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c)
  }
  /** Mistura a cor atual do px com `c`; o resultado volta para a paleta. */
  tint(x: number, y: number, c: string, t: number) {
    const cur = this.get(x, y)
    if (cur) this.set(x, y, mixRGB(cur, rgbOf(c), t))
  }
  /** Copia os px opacos de `src` com o canto em (ox, linha src.oy), recortando fora deste buffer. */
  blit(src: Px, ox: number, flip = false) {
    const dy0 = src.oy - this.oy
    const x0 = flip ? 0 : Math.max(0, -ox)
    const x1 = flip ? src.w : Math.min(src.w, this.w - ox)
    for (let y = 0; y < src.h; y++) {
      const yy = y + dy0
      if (yy < 0 || yy >= this.h) continue
      for (let x = x0; x < x1; x++) {
        const i = (y * src.w + x) * 4
        if (!src.d[i + 3]) continue
        const dx = flip ? ox + src.w - 1 - x : ox + x
        if (dx < 0 || dx >= this.w) continue
        const j = (yy * this.w + dx) * 4
        this.d[j] = src.d[i]
        this.d[j + 1] = src.d[i + 1]
        this.d[j + 2] = src.d[i + 2]
        this.d[j + 3] = 255
      }
    }
  }
  /** Compõe uma camada RGBA de canvas (com alfa) por cima; px translúcidos misturam e voltam para a paleta. */
  over(src: Uint8ClampedArray, sw: number, sh: number, ox: number, oy: number) {
    for (let y = 0; y < sh; y++) {
      const yy = y + oy - this.oy
      if (yy < 0 || yy >= this.h) continue
      for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4
        const a = src[i + 3]
        if (!a) continue
        const dx = x + ox
        if (dx < 0 || dx >= this.w) continue
        const j = (yy * this.w + dx) * 4
        if (a > 250 || !this.d[j + 3]) {
          this.d[j] = src[i]
          this.d[j + 1] = src[i + 1]
          this.d[j + 2] = src[i + 2]
        } else {
          const c = rgbOf(mixRGB([this.d[j], this.d[j + 1], this.d[j + 2]], [src[i], src[i + 1], src[i + 2]], a / 255))
          this.d[j] = c[0]
          this.d[j + 1] = c[1]
          this.d[j + 2] = c[2]
        }
        this.d[j + 3] = 255
      }
    }
  }
}

/** Fonte 3×5 dos letreiros de fundo (sem antialias). */
const FONT3: Record<string, string[]> = {
  A: ['###', '#.#', '###', '#.#', '#.#'],
  C: ['###', '#..', '#..', '#..', '###'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  L: ['#..', '#..', '#..', '#..', '###'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  P: ['###', '#.#', '###', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['###', '#..', '###', '..#', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
}
export function textMask(text: string) {
  const pts: Array<[number, number]> = []
  ;[...text].forEach((ch, k) =>
    FONT3[ch]?.forEach((row, y) => [...row].forEach((v, x) => v === '#' && pts.push([k * 4 + x, y]))),
  )
  return pts
}
export const textW = (text: string) => text.length * 4 - 1
