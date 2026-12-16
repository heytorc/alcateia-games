import { PAL, type RampName } from '@/components/games/city-palette'
import { clamp, hash, mixHex, nearNight, Px, rgbOf, step } from '@/components/games/city-pixel'
import { GROUND_Y as G, SCENE_H as H } from '@/lib/city-scene'

/*
 * Luz local e vida da rua no padrão pixelcore: poças de luz em até 3 passos tingidos pela fonte, pessoas de perfil
 * com ~24 px (esqueleto com joelho e cotovelo), carros dos anos 80 com fachos e reflexo, chuva em três camadas e
 * vapor, todos lendo o mesmo vento.
 */

export const TICK = 1000 / 60

// ---------- luz local ----------
export type Light = { x: number; y: number; r: number; k: number; ramp: RampName; down?: boolean }
export type Lightmap = { w: number; lv: Float32Array; dom: Int16Array; lights: Light[] }

/** Soma das luzes por px do mundo (linhas 0..H); cada luz só percorre a própria caixa. */
export function buildLightmap(w: number, lights: Light[]): Lightmap {
  const lv = new Float32Array(w * H)
  const best = new Float32Array(w * H)
  const dom = new Int16Array(w * H).fill(-1)
  lights.forEach((L, li) => {
    for (let y = Math.max(0, Math.floor(L.y - L.r)); y < H; y++)
      for (let x = Math.max(0, Math.floor(L.x - L.r * 1.2)); x < Math.min(w, L.x + L.r * 1.2); x++) {
        // no chão a poça se alonga para a frente (o plano inclinado da calçada e do asfalto)
        const dy = y > G ? (y - G) * 0.55 + Math.max(0, G - L.y) : y - L.y
        const d = Math.hypot(x - L.x, dy)
        if (d >= L.r) continue
        let v = L.k * (1 - d / L.r) ** 2
        if (L.down && y < L.y) v *= 0.25
        const i = y * w + x
        lv[i] += v
        if (v > best[i]) {
          best[i] = v
          dom[i] = li
        }
      }
  })
  for (let i = 0; i < lv.length; i++) lv[i] = Math.min(lv[i], 1.2)
  return { w, lv, dom, lights }
}

const LIT_MIX = [0, 0.22, 0.4, 0.58]
const LIT_RAMP: Partial<Record<RampName, RampName>> = { pink: 'litPink', cyan: 'litCyan', gold: 'litGold', orange: 'litOrange' }

/**
 * Cor de um material sob a luz local: passos 0–3 da luz dominante. Tons perto da rampa `night` sobem pela rampa
 * misturada daquela luz (night[2] = degrau 0); outros materiais misturam com a cor da luz e voltam para a paleta.
 */
export function litColor(lm: Lightmap, x: number, y: number, c: string) {
  if (x < 0 || x >= lm.w || y < 0 || y >= H) return c
  const i = y * lm.w + x
  const v = lm.lv[i]
  if (!v) return c
  const lev = clamp(step(v * 3.2, x, y, 4), 0, 3)
  if (!lev) return c
  const ramp = lm.lights[lm.dom[i]].ramp
  const mixed = LIT_RAMP[ramp]
  const ni = mixed ? nearNight(c) : -1
  if (mixed && ni >= 0) {
    const ri = Math.max(ni - 2, -1) + lev
    return ri < 0 ? c : PAL[mixed][Math.min(ri, 5)]
  }
  return mixHex(c, PAL[ramp][3], LIT_MIX[lev])
}

/** Luz dominante num px do mundo, para a borda das pessoas e as gotas de chuva. */
export function lightAt(lm: Lightmap, x: number, y: number) {
  if (x < 0 || x >= lm.w || y < 0 || y >= H) return null
  const i = y * lm.w + x
  return lm.lv[i] > 0 && lm.dom[i] >= 0 ? { v: lm.lv[i], light: lm.lights[lm.dom[i]] } : null
}

/** Vento único: chuva, vapor e fumaça leem o mesmo valor (rajada segurada a cada 7 s). */
export const windAt = (t: number) => (t % 7000 < 1800 ? 0.4 : 0.25)

/** Vapor do bueiro: tufos que crescem em passos inteiros enquanto sobem, levados pelo vento. */
export function steam(buf: Px, bx: number, by: number, t: number) {
  for (let i = 0; i < 6; i++) {
    const age = ((t + i * 520) % 3120) / 3120
    const rise = Math.floor(age * 30)
    const cx = bx + ((i * 3) % 5) - 2 + Math.floor(rise * windAt(t))
    const cy = by - rise
    const r = 1 + Math.floor(age * 3)
    const k = 0.42 * (1 - age)
    if (k < 0.08) continue
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r - 1; x <= cx + r + 1; x++)
        if (((x - cx) / (r + 1)) ** 2 + ((y - cy) / r) ** 2 <= 1) buf.tint(x, y, y < cy ? PAL.violet[3] : PAL.violet[2], k)
  }
}

// ---------- chuva ----------
const RAIN = [
  { n: 70, v: 3, len: 3, c: PAL.sky[4], floor: [G + 1, G + 15] },
  { n: 44, v: 4, len: 5, c: PAL.violet[2], floor: [G + 12, G + 32] },
  { n: 18, v: 6, len: 8, c: PAL.violet[3], floor: [G + 26, H - 2] },
]

/**
 * Chuva em três camadas (fosca e curta ao fundo, clara e longa na frente), inclinadas pelo vento. A densidade
 * acompanha a largura do quadro. As gotas da frente pegam a cor da luz que atravessam; respingos em 3 quadros.
 */
export function drawRain(buf: Px, t: number, lit: (x: number, y: number) => string | null, puddle: (x: number, y: number) => boolean) {
  const tick = Math.floor(t / TICK)
  const wind = windAt(t)
  const W = buf.w
  const dens = W / 240
  RAIN.forEach((L, li) => {
    const n = Math.round(L.n * dens)
    for (let i = 0; i < n; i++) {
      const seed = li * 1000 + i
      const ground = Math.round(L.floor[0] + hash(seed) * (L.floor[1] - L.floor[0]))
      const top = -10
      const fallTicks = Math.ceil((ground - top) / L.v)
      const cycle = fallTicks + 9
      const local = tick + Math.floor(hash(seed + 0.37) * cycle)
      const k = Math.floor(local / cycle)
      const tc = local - k * cycle
      const x0 = Math.floor(hash(seed * 7.1 + k * 13.7) * (W + 60)) - 30 - Math.floor(ground * wind * 0.5)
      if (tc < fallTicks) {
        const y = top + tc * L.v
        for (let j = 0; j < L.len; j++) {
          const yy = y + j
          if (yy >= ground) break
          const xx = x0 + Math.floor((yy - top) * wind)
          buf.set(xx, yy, (li === 2 && lit(xx, yy)) || L.c)
        }
      } else {
        const f = Math.floor((tc - fallTicks) / 3)
        const x = x0 + Math.floor((ground - top) * wind)
        const c = li === 0 ? PAL.violet[1] : PAL.violet[3]
        if (f === 0) buf.rect(x, ground, 2, 1, c)
        else if (f === 1) {
          buf.set(x - 1, ground - 1, c)
          buf.set(x + 2, ground - 1, c)
          if (li > 0) buf.rect(x, ground, 2, 1, PAL.violet[2])
        } else if (li > 0) {
          buf.set(x - 2, ground, PAL.violet[2])
          buf.set(x + 3, ground, PAL.violet[2])
        }
        if (li > 0 && f >= 1 && puddle(x, ground)) {
          buf.tint(x - f - 1, ground, PAL.violet[3], 0.6)
          buf.tint(x + f + 2, ground, PAL.violet[3], 0.6)
        }
      }
    }
  })
}

// ---------- carros ----------
type CarModel = { ramp: RampName; L: number; cabin: 'sedan' | 'hatch' | 'coupe'; sign?: boolean; checker?: boolean; trim?: boolean }
export const CAR_MODELS = {
  taxi: { ramp: 'gold', L: 40, cabin: 'sedan', sign: true, checker: true },
  sedan: { ramp: 'red', L: 40, cabin: 'sedan', trim: true },
  hatch: { ramp: 'violet', L: 35, cabin: 'hatch' },
  coupe: { ramp: 'cyan', L: 42, cabin: 'coupe', trim: true },
} satisfies Record<string, CarModel>
export type CarName = keyof typeof CAR_MODELS

const SPRITES = new Map<string, Px>()
/** Carro de perfil virado para a direita, numa grade 44×18 (linha 17 = contato com o chão). Gerado e guardado. */
function carSprite(name: CarName, spoke: number, bob: number) {
  const key = `${name}${spoke}${bob}`
  const hit = SPRITES.get(key)
  if (hit) return hit
  const m: CarModel = CAR_MODELS[name]
  const R = PAL[m.ramp]
  const n = R.length
  const [lit, mid, lo, dark] = [R[n - 2], R[n - 3], R[n - 4], R[1]]
  const buf = new Px(44, 18, 0)
  const L = m.L
  const b = -bob
  const cab = (r: number): [number, number] | null =>
    m.cabin === 'sedan' ? [13 - (r - 2), 26 + (r - 2)] : m.cabin === 'hatch' ? [6 - Math.floor((r - 2) / 2), 22 + (r - 2)] : r < 4 ? null : [14 - (r - 4) * 2, 27 + (r - 4) * 3]
  // cabine: vidro com reflexo diagonal e coluna do meio
  for (let r = 2; r <= 6; r++) {
    const span = cab(r)
    if (!span) continue
    const [a, z] = span
    for (let x = a; x <= z; x++) {
      const edge = r === (m.cabin === 'coupe' ? 4 : 2) || x === a || x === z
      const pillar = x === Math.round((a + z) / 2) && m.cabin !== 'coupe'
      const streak = (x - r * 2) % 9 === 0 || (x - r * 2) % 9 === 1
      buf.set(x, r + b, edge ? (r <= 3 ? lit : mid) : pillar ? mid : streak ? PAL.cyan[2] : PAL.blue[1])
    }
  }
  if (m.sign) {
    buf.rect(17, b, 6, 1, PAL.gold[5])
    buf.rect(17, 1 + b, 6, 1, PAL.night[2])
  }
  // carroceria: cintura acesa, lateral, parte baixa e soleira escura; frisos ou xadrez do táxi
  for (let r = 7; r <= 13; r++) {
    const inset = r === 7 ? 2 : r === 8 || r === 13 ? 1 : 0
    for (let x = inset; x < L - inset; x++) {
      let c: string = r === 7 ? lit : r <= 10 ? mid : r <= 12 ? lo : dark
      if (m.trim && r === 10) c = PAL.fur[3]
      if (m.checker && r === 10) c = x % 2 ? PAL.night[0] : PAL.fur[5]
      buf.set(x, r + b, c)
    }
  }
  const seam = Math.round(L * 0.48)
  for (let r = 8; r <= 12; r++) buf.set(seam, r + b, dark)
  buf.set(seam + 2, 9 + b, PAL.fur[4])
  for (let r = 9; r <= 11; r++) {
    buf.set(L - 1, r + b, PAL.fur[4])
    buf.set(0, r + b, PAL.fur[2])
  }
  buf.rect(L - 2, 8 + b, 2, 2, PAL.gold[5])
  buf.rect(0, 8 + b, 2, 2, PAL.red[4])
  // rodas: caixa escura, pneu, aro e um raio que gira em 4 posições
  const SP = [[0, -1], [1, 0], [0, 1], [-1, 0]]
  for (const cx of [9, L - 10]) {
    for (let y = 9; y <= 16; y++)
      for (let x = cx - 4; x <= cx + 4; x++) {
        const d = Math.hypot(x - cx, y - 13)
        if (y <= 12 + b && d <= 4.4) buf.set(x, y, PAL.night[0])
        if (d <= 3.4) buf.set(x, y, Math.abs(x - cx) <= 1 && Math.abs(y - 13) <= 1 ? PAL.fur[3] : PAL.fur[0])
      }
    buf.set(cx, 13, PAL.fur[1])
    buf.set(cx + SP[spoke][0], 13 + SP[spoke][1], PAL.fur[5])
  }
  SPRITES.set(key, buf)
  return buf
}

/** Carro na rua: sombra de contato, sprite, reflexo no asfalto e os fachos (chão + ar), lanterna atrás. */
export function drawCar(buf: Px, name: CarName, x: number, yb: number, dir: 1 | -1, dist: number) {
  const spoke = Math.floor(dist / 3) % 4
  const bob = Math.floor(dist / 18) % 5 === 0 ? 1 : 0
  const spr = carSprite(name, spoke, bob)
  const L = CAR_MODELS[name].L
  const ox = dir > 0 ? x : x - (44 - L)
  const top = yb - 17
  for (let i = 3; i < L - 3; i++) buf.tint(x + i, yb, PAL.night[0], 0.7)
  const placed = new Px(44, 18, top)
  placed.d.set(spr.d)
  buf.blit(placed, ox, dir < 0)
  for (let k = 1; k <= 7; k++)
    for (let i = 0; i < 44; i++) {
      const si = ((17 - k) * 44 + i) * 4
      if (!spr.d[si + 3]) continue
      const c = `#${((spr.d[si] << 16) | (spr.d[si + 1] << 8) | spr.d[si + 2]).toString(16).padStart(6, '0')}`
      buf.tint(dir > 0 ? ox + i : ox + 43 - i, yb + k, c, 0.34 * (1 - k / 8))
    }
  const front = dir > 0 ? x + L : x - 1
  const back = dir > 0 ? x - 1 : x + L
  for (let d = 0; d < 30; d++) {
    const fx = front + dir * d
    const k = 1 - d / 30
    buf.tint(fx, yb - 1, PAL.gold[4], 0.5 * k)
    buf.tint(fx, yb, PAL.gold[4], 0.5 * k)
    const yl = top + 8
    for (let yy = yl - 1 - Math.floor(d * 0.12); yy <= yl + 1 + Math.floor(d * 0.28); yy++) buf.tint(fx, yy, PAL.gold[4], 0.3 * k)
  }
  for (let d = 0; d < 7; d++) {
    buf.tint(back - dir * d, yb - 1, PAL.red[3], 0.4 * (1 - d / 7))
    buf.tint(back - dir * d, yb, PAL.red[3], 0.4 * (1 - d / 7))
  }
}

// ---------- pessoas ----------
/** Ciclo de 8 quadros (pé, elevação, joelho) da perna da frente; a de trás usa o quadro + 4. */
const LEG: Array<[number, number, number]> = [
  [4, 0, 2],
  [2, 0, 2],
  [0, 0, 1],
  [-2, 0, 0],
  [-4, 0, -1],
  [-3, -2, -1],
  [0, -2, 2],
  [3, -1, 3],
]
const BOB = [0, 1, 0, -1, 0, 1, 0, -1]

const OUTFITS = ['tee', 'jacket', 'hoodie', 'puffer', 'dress', 'tank'] as const
const TOPS: RampName[] = ['pink', 'cyan', 'gold', 'violet', 'green', 'orange', 'red', 'blue']
const PANTS: Array<[RampName, number]> = [['blue', 2], ['blue', 1], ['night', 3], ['fur', 2], ['orange', 1], ['violet', 1]]
const SHOES: Array<[string, string]> = [
  [PAL.fur[5], PAL.fur[3]],
  [PAL.night[1], PAL.night[0]],
  [PAL.pink[2], PAL.fur[5]],
  [PAL.orange[1], PAL.night[0]],
  [PAL.cyan[2], PAL.fur[5]],
]
const HAIRS: Array<[RampName, number]> = [['night', 1], ['orange', 1], ['gold', 3], ['red', 1], ['fur', 4], ['orange', 0]]
const HAIR_STYLES = ['buzz', 'mullet', 'long', 'afro', 'ponytail', 'mohawk', 'bun', 'cap'] as const
const ACCS = ['none', 'none', 'backpack', 'bag', 'headphones', 'shades'] as const

type Tone = [string, string, string, string]
const tone = (name: RampName, i: number): Tone => {
  const r: readonly string[] = PAL[name]
  return [r[Math.max(0, i - 1)], r[i], r[Math.min(r.length - 1, i + 1)], r[Math.min(r.length - 1, i + 2)]]
}

export type Look = {
  skin: number
  outfit: (typeof OUTFITS)[number]
  top: Tone
  inner: Tone
  pants: Tone
  shorts: boolean
  shoes: [string, string]
  hair: Tone
  style: (typeof HAIR_STYLES)[number]
  accent: Tone
  acc: (typeof ACCS)[number]
  pack: Tone
}

/** Aparência sorteada pela semente: roupa, cores, cabelo, sapatos e acessório. */
export function lookFor(seed: number): Look {
  const pick = <T>(list: readonly T[], salt: number) => list[Math.floor(hash(seed * 3.3 + salt) * list.length)]
  const outfit = pick(OUTFITS, 3)
  const top = pick(TOPS, 6)
  return {
    skin: 1 + Math.floor(hash(seed * 3.3 + 1) * 4),
    outfit,
    top: tone(top, 2),
    inner: tone(pick(TOPS.filter((r) => r !== top), 7), 3),
    pants: tone(...pick(PANTS, 4)),
    shorts: outfit !== 'dress' && hash(seed + 11.3) < 0.2,
    shoes: pick(SHOES, 5),
    hair: tone(...pick(HAIRS, 2)),
    style: pick(HAIR_STYLES, 9),
    accent: tone(pick<RampName>(['pink', 'green', 'cyan', 'gold'], 10), 3),
    acc: pick(ACCS, 12),
    pack: tone(pick<RampName>(['orange', 'red', 'green', 'violet'], 13), 2),
  }
}

export type Pose = 'walk' | 'umbrella' | 'skate' | 'stand' | 'phone'
/** Luz de borda: cor e lado (`back` = a fonte está atrás da pessoa). */
export type Rim = { c: string; back: boolean } | null

/**
 * Pessoa de perfil com até 24 px, pés em (x, y-1), virada para a direita e espelhada por `dir`.
 * Esqueleto: quadril, joelho, tornozelo, ombro, cotovelo e mão; membros de 2 px (frente clara, trás escura).
 */
export function person(buf: Px, x: number, y: number, look: Look, pose: Pose, t: number, dir: 1 | -1, rim: Rim = null, seed = 0) {
  const X = (dx: number) => x + dir * dx
  const S = (dx: number, dy: number, c: string) => buf.set(X(dx), y + dy, c)
  const R = (dx: number, dy: number, w: number, h: number, c: string) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) S(dx + i, dy + j, c)
  }
  const limb = (ax: number, ay: number, bx: number, by: number, front: string, back: string) => {
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1)
    for (let i = 0; i <= n; i++) {
      const px = Math.round(ax + ((bx - ax) * i) / n)
      const py = Math.round(ay + ((by - ay) * i) / n)
      S(px - 1, py, back)
      S(px, py, front)
    }
  }
  const sk = PAL.skin
  const Sk = [sk[look.skin - 1], sk[look.skin], sk[look.skin + 1]]
  const [T0, T1, T2, T3] = look.top
  const [B0, B1] = look.pants
  const [H0, H1, H2] = look.hair
  const [shoe, sole] = look.shoes
  const dark = (c: string) => mixHex(c, PAL.night[1], 0.4)
  for (let i = -3; i <= 3; i++) buf.tint(x + i, y, PAL.night[0], Math.abs(i) === 3 ? 0.3 : 0.55)

  // pose: pés, joelhos e mãos
  const f = ((Math.floor((t + seed * 137) / 90) % 8) + 8) % 8
  const walking = pose === 'walk' || pose === 'umbrella'
  let legs: Array<[number, number, number, number]>
  let arms: Array<[number, number, number, number]>
  let bob = 0
  let base = 0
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
    const shift = Math.floor((t + seed * 900) / 4000) % 2
    legs = [[-1 - shift, 0, -1, 0], [1, 0, 1, 0]]
    bob = (t + seed * 400) % 1800 < 500 ? -1 : 0
    arms = [[-1, -13, -1, -10], [0, -13, 0, -10]]
  }
  const U = (dy: number) => base + dy + bob
  const hipY = U(-10)
  const longSleeve = look.outfit === 'jacket' || look.outfit === 'hoodie' || look.outfit === 'puffer'
  const bareLegs = look.outfit === 'dress'

  const legDraw = ([fx, lift, kx, drop]: [number, number, number, number], front: string, back: string, shoeC: string, soleC: string) => {
    const ay = base - 3 + lift + drop
    const ky = base - 6 + Math.min(0, lift)
    limb(0, hipY, kx, ky, bareLegs ? Sk[1] : front, bareLegs ? Sk[0] : back)
    limb(kx, ky, fx, ay, look.shorts || bareLegs ? Sk[1] : front, look.shorts || bareLegs ? Sk[0] : back)
    R(fx - 1, ay + 1, 3, 1, shoeC)
    R(fx - 1, ay + 2, 4, 1, soleC)
  }
  const armDraw = ([ex, ey, hx, hy]: [number, number, number, number], front: string, back: string) => {
    const tank = look.outfit === 'tank'
    limb(0, U(-16), ex, U(ey), tank ? Sk[1] : front, tank ? Sk[0] : back)
    limb(ex, U(ey), hx, U(hy), longSleeve ? front : Sk[1], longSleeve ? back : Sk[0])
    S(hx, U(hy + 1), Sk[1])
  }

  if (pose === 'skate') {
    R(-5, -3, 11, 1, PAL.pink[2])
    S(-6, -4, PAL.pink[2])
    S(6, -4, PAL.pink[2])
    R(-4, -3, 9, 1, PAL.pink[3])
    R(-4, -2, 2, 1, PAL.fur[3])
    R(3, -2, 2, 1, PAL.fur[3])
    R(-4, -1, 2, 1, PAL.gold[3])
    R(3, -1, 2, 1, PAL.gold[3])
  }

  // de trás para a frente
  if (pose !== 'umbrella') armDraw(arms[0], dark(T1), dark(T0))
  legDraw(legs[0], dark(B1), dark(B0), dark(shoe), dark(sole))
  if (look.acc === 'backpack') {
    R(-5, U(-17), 3, 6, look.pack[1])
    R(-5, U(-17), 3, 1, look.pack[2])
    R(-5, U(-17), 1, 6, look.pack[0])
    R(-4, U(-14), 2, 1, look.pack[0])
  }
  const wide = look.outfit === 'puffer' ? -3 : -2
  for (let r = -17; r <= -11; r++)
    for (let i = wide; i <= 2; i++) {
      let c = i === wide ? T0 : r === -17 ? T2 : T1
      if (r === -11 || (look.outfit === 'puffer' && (r === -15 || r === -13))) c = T0
      S(i, U(r), c)
    }
  if (!bareLegs) {
    R(-2, hipY, 4, 2, B1)
    R(-2, hipY, 1, 2, B0)
    if (look.outfit !== 'jacket') S(1, hipY, PAL.gold[4])
  }
  if (look.outfit === 'tee' || look.outfit === 'tank') S(1, U(-17), Sk[1])
  if (look.outfit === 'tee') S(-1, U(-14), T3)
  if (look.outfit === 'jacket') {
    for (let r = -16; r <= -11; r++) S(2, U(r), look.inner[1])
    S(1, U(-17), T3)
    S(2, U(-17), T2)
    R(-2, U(-10), 5, 1, T0)
  }
  if (look.outfit === 'hoodie') {
    R(-3, U(-18), 2, 2, T0)
    S(-3, U(-16), T0)
    R(0, U(-12), 3, 1, T0)
    S(1, U(-16), PAL.fur[5])
    S(1, U(-15), PAL.fur[4])
  }
  if (look.outfit === 'puffer') R(-1, U(-18), 3, 1, T1)
  if (rim) for (let r = -17; r <= -11; r++) S(rim.back ? wide : 2, U(r), rim.c)
  legDraw(legs[1], B1, B0, shoe, sole)
  if (look.outfit === 'dress')
    [[-2, 2], [-3, 2], [-3, 3], [-3, 3], [-4, 3]].forEach(([a, z], k) => {
      for (let i = a; i <= z; i++) S(i, U(-10 + k), k === 4 || i === a ? T0 : T1)
    })
  if (look.acc === 'bag') {
    for (let k = 0; k < 6; k++) S(2 - Math.round(k * 0.7), U(-17 + k), PAL.night[1])
    R(-4, U(-11), 4, 3, look.pack[1])
    R(-4, U(-11), 4, 1, look.pack[2])
  }
  if (look.acc === 'backpack') {
    S(0, U(-17), PAL.night[1])
    S(1, U(-16), PAL.night[1])
    S(1, U(-15), PAL.night[1])
  }
  if (pose === 'umbrella' || pose === 'phone') {
    limb(0, U(-16), 1, U(-13), T1, T0)
    limb(1, U(-13), 2, U(-18), longSleeve ? T1 : Sk[1], longSleeve ? T0 : Sk[0])
    if (pose === 'umbrella') S(2, U(-19), Sk[1])
    else {
      S(3, U(-19), PAL.cyan[4])
      S(3, U(-18), PAL.cyan[3])
    }
  } else armDraw(arms[1], T1, T0)

  // cabeça (5×5 + nariz), orelha, olho, boca e pescoço
  const HEAD = ['.###.', '#####', '#####', '######', '.####']
  const hd = pose === 'phone' ? 1 : 0
  HEAD.forEach((row, r) =>
    [...row].forEach((v, i) => {
      if (v === '#') S(i - 2, U(-23 + r), i === 0 ? Sk[0] : r === 0 && i > 1 ? Sk[2] : Sk[1])
    }),
  )
  R(-1, U(-18), 2, 1, Sk[0])
  S(-1, U(-21), Sk[0])
  S(-1, U(-20), Sk[0])
  S(1, U(-21 + hd), PAL.night[1])
  S(2, U(-19), Sk[0])
  if (pose === 'phone') {
    S(2, U(-20), mixHex(Sk[1], PAL.cyan[3], 0.45))
    S(3, U(-20), mixHex(Sk[1], PAL.cyan[3], 0.45))
  }
  if (rim) for (let r = -22; r <= -19; r++) S(rim.back ? -2 : r === -22 ? 2 : 3, U(r), rim.c)

  // cabelo
  const st = look.style
  const top = () => {
    R(-1, U(-24), 3, 1, H2)
    R(-2, U(-23), 4, 1, H1)
    S(2, U(-23), H2)
    R(-2, U(-22), 1, 2, H1)
  }
  if (st === 'buzz' || st === 'mullet' || st === 'ponytail' || st === 'bun') top()
  if (st === 'mullet') {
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
        if (Math.hypot(xx + 0.5, yy + 24) > 4.3 || (xx >= 0 && yy >= -22) || (xx >= 1 && yy >= -23)) continue
        S(xx, U(yy), xx + yy < -25 ? H2 : xx < -2 && yy > -23 ? H0 : H1)
      }
  if (st === 'ponytail') {
    S(-3, U(-22), look.accent[1])
    const sway = walking && f >= 4 ? 1 : 0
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
  if (look.acc === 'shades') {
    R(0, U(-21), 3, 1, PAL.night[0])
    S(2, U(-21), PAL.violet[3])
  }
  if (look.acc === 'headphones') {
    R(-2, U(st === 'afro' ? -28 : st === 'mohawk' ? -24 : -25), 4, 1, PAL.night[1])
    R(-1, U(-21), 2, 2, look.accent[1])
    S(-1, U(-21), look.accent[2])
  }
  if (pose === 'umbrella') {
    // cabo e copa com varetas, topo aceso e borda em bicos; uma gota escorre da ponta
    for (let r = -29; r <= -20; r++) S(2, U(r), PAL.fur[2])
    const C = look.inner
    ;[[0, 4], [-3, 7], [-5, 9], [-6, 10]].forEach(([a, z], k) => {
      for (let i = a; i <= z; i++) S(i, U(-34 + k), k === 0 ? C[2] : (i - 2) % 4 === 0 ? C[0] : k === 1 ? C[2] : C[1])
    })
    for (let i = -6; i <= 10; i++) if ((i + 6) % 4 !== 3) S(i, U(-30), C[0])
    S(2, U(-35), PAL.fur[3])
    const drip = (t + seed * 211) % 1400
    if (drip < 600) S(-6, U(-29 + Math.floor(drip / 120)), PAL.violet[3])
  }
}

/** Rampa da paleta mais parecida com uma cor de neon (para tingir a luz de um letreiro com a cor do lote). */
export function rampForColor(hex: string): RampName {
  const [r, g, b] = rgbOf(hex)
  let best: RampName = 'pink'
  let bd = Infinity
  for (const name of ['pink', 'cyan', 'gold', 'violet', 'green', 'orange', 'red', 'blue'] as RampName[]) {
    const [R2, G2, B2] = rgbOf(PAL[name][2])
    const d = (r - R2) ** 2 + (g - G2) ** 2 + (b - B2) ** 2
    if (d < bd) {
      bd = d
      best = name
    }
  }
  return best
}
