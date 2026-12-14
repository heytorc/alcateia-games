import { PAL } from '@/components/games/city-palette'
import { hash, lum, mixRGB, Px, rgbOf } from '@/components/games/city-pixel'
import { buildSkyline, drawSky, drawSkylineDyn, SKYLINE_ORIGIN, type Skyline } from '@/components/games/city-sky'
import {
  buildLightmap,
  drawCar,
  drawRain,
  lightAt,
  litColor,
  lookFor,
  person,
  rampForColor,
  steam,
  TICK,
  type CarName,
  type Light,
  type Lightmap,
  type Look,
  type Pose,
  type Rim,
} from '@/components/games/city-life'
import { GROUND_Y as G, SCENE_H as H, type Lot } from '@/lib/city-scene'

/**
 * Pixel art procedural da rua no padrão pixelcore: o quadro é montado num buffer de pixels inteiros (céu, prédios
 * ao fundo, fachadas com luz local calculada, calçada em perspectiva, asfalto molhado com reflexo, pessoas, carros,
 * vapor e chuva) e vai para o canvas de uma vez. Detalhes animados dos lotes ainda são desenhados em canvas e compostos.
 */

const BG = '#0a0618'
const FONT = '8px Silkscreen, monospace'
const NEON = ['#ff2e93', '#14e4f5', '#ffe14a', '#a29bfe', '#00b894', '#ff9f43']
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t)
  return `#${[16, 8, 0].map((shift) => ch(shift).toString(16).padStart(2, '0')).join('')}`
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

type Ctx = CanvasRenderingContext2D

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

function circle(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

function bitmap(ctx: Ctx, rows: string[], x: number, y: number, color: string) {
  ctx.fillStyle = color
  rows.forEach((row, j) => [...row].forEach((c, i) => c === '#' && ctx.fillRect(x + i, y + j, 1, 1)))
}

function glow<T>(ctx: Ctx, color: string, blur: number, draw: () => T) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = blur
  const out = draw()
  ctx.restore()
  return out
}

/** Corpo do prédio com janelas, caixa d'água/antena, ar-condicionado, escada de incêndio e pichação. */
function tower(ctx: Ctx, rnd: () => number, lot: Lot, h = lot.h) {
  const { x, w, color } = lot
  const top = G - h
  rect(ctx, x, top, w, h, mix(color, BG, 0.84))
  rect(ctx, x + w - 4, top, 4, h, mix(color, BG, 0.92))
  rect(ctx, x - 2, top - 3, w + 4, 3, mix(color, BG, 0.65))
  rect(ctx, x - 2, top - 3, w + 4, 1, mix(color, '#ffffff', 0.1))
  if (rnd() < 0.55) {
    const tx = x + 6 + Math.floor(rnd() * (w - 24))
    rect(ctx, tx + 1, top - 6, 1, 3, '#1a1030')
    rect(ctx, tx + 8, top - 6, 1, 3, '#1a1030')
    rect(ctx, tx, top - 14, 10, 8, '#2a1a3a')
    rect(ctx, tx + 1, top - 16, 8, 2, '#2a1a3a')
    for (let i = 0; i < 3; i++) rect(ctx, tx, top - 12 + i * 3, 10, 1, '#1d1230')
  } else {
    const ax = x + w - 12
    rect(ctx, ax, top - 14, 1, 11, '#2a1a3a')
    rect(ctx, ax - 3, top - 11, 7, 1, '#2a1a3a')
    rect(ctx, ax - 2, top - 8, 5, 1, '#2a1a3a')
    rect(ctx, ax, top - 15, 1, 1, '#ff3b3b')
  }
  const floors: number[] = []
  for (let wy = top + 7; wy < G - 44; wy += 11) {
    floors.push(wy)
    for (let wx = x + 6; wx < x + w - 10; wx += 10) {
      const on = rnd() < 0.45
      rect(ctx, wx, wy, 6, 7, on ? (rnd() < 0.75 ? '#ffd27a' : mix(color, '#ffffff', 0.4)) : '#0d0820')
      rect(ctx, wx, wy + 3, 6, 1, on ? 'rgba(0,0,0,.25)' : '#1b1236')
      if (on && rnd() < 0.12) {
        rect(ctx, wx + 2, wy + 2, 2, 2, '#1a0f2a')
        rect(ctx, wx + 1, wy + 4, 4, 3, '#1a0f2a')
      }
      if (rnd() < 0.12) {
        rect(ctx, wx, wy + 8, 6, 3, '#3a2f55')
        rect(ctx, wx + 1, wy + 9, 4, 1, '#251c3c')
      }
    }
  }
  if (w >= 76 && rnd() < 0.5) {
    for (const wy of floors) {
      rect(ctx, x + 2, wy + 8, 18, 1, '#4a3a6e')
      rect(ctx, x + 2, wy + 5, 1, 3, '#4a3a6e')
      rect(ctx, x + 19, wy + 5, 1, 3, '#4a3a6e')
      for (let i = 0; i < 10; i++) rect(ctx, x + 6 + i, wy + 9 + i, 1, 1, '#3a2c55')
    }
  }
  if (rnd() < 0.5) {
    const gc = NEON[Math.floor(rnd() * NEON.length)]
    const gx = x + 3 + Math.floor(rnd() * 8)
    for (let i = 0; i < 9; i++) rect(ctx, gx + i, G - 40 + Math.round(Math.sin(i * 1.7) * 2), 1, 2, gc)
  }
}

function storefront(ctx: Ctx, lot: Lot, doorAt: 'left' | 'right' | 'center' = 'right') {
  const { x, w, color } = lot
  rect(ctx, x, G - 34, w - 4, 34, mix(color, BG, 0.9))
  const doorX = doorAt === 'left' ? x + 5 : doorAt === 'center' ? x + w / 2 - 7 : x + w - 18
  rect(ctx, doorX, G - 27, 11, 27, '#07040f')
  rect(ctx, doorX + 8, G - 12, 1, 2, color)
  const winX = doorAt === 'left' ? doorX + 15 : x + 5
  const winW = doorAt === 'center' ? doorX - x - 9 : w - 32
  const win = (wx: number) => {
    rect(ctx, wx, G - 26, winW, 18, mix(color, BG, 0.7))
    rect(ctx, wx, G - 26, winW, 1, color)
  }
  win(winX)
  if (doorAt === 'center') win(doorX + 15)
  return { winX, winW, doorX }
}

/** Escreve `text` com o centro óptico das letras (não da caixa da fonte) na altura `cy`. */
function textAt(ctx: Ctx, text: string, x: number, cy: number) {
  ctx.font = FONT
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(text)
  ctx.fillText(text, x, Math.round(cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2))
}

/** Letreiro neon: a placa escura fica no mundo; o tubo e o texto vão na camada `signs`, que falha por lote. A luz dele é calculada. */
function neonSign(ctx: Ctx, text: string, cx: number, y: number, color: string, box = true) {
  ctx.font = FONT
  const tw = Math.ceil(ctx.measureText(text).width)
  const x = Math.round(cx - tw / 2)
  if (box) rect(boardCtx ?? ctx, x - 4, y - 3, tw + 8, 13, '#07040f')
  if (box) {
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.strokeRect(x - 3.5, y - 2.5, tw + 7, 12)
  }
  ctx.fillStyle = mix(color, '#ffffff', 0.55)
  textAt(ctx, text, x, y + 3.5)
  signLog?.push({ x: cx, y: y + 3, w: tw, color, lot: currentLot })
  return { x, w: tw }
}

type Paper = { x: number; y: number; w: number; h: number; color: string; torn?: boolean; tabs?: boolean }

const MURAL_PAPERS: Paper[] = [
  { x: 1, y: 1, w: 7, h: 8, color: '#f4efe0' },
  { x: 9, y: 1, w: 6, h: 5, color: '#ffe9a0' },
  { x: 16, y: 2, w: 7, h: 7, color: '#ffc2dd', torn: true },
  { x: 31, y: 1, w: 7, h: 6, color: '#bfefff' },
  { x: 1, y: 10, w: 6, h: 6, color: '#d8f5c0', torn: true },
  { x: 9, y: 7, w: 8, h: 9, color: '#f4efe0', tabs: true },
  { x: 19, y: 10, w: 6, h: 6, color: '#ffe9a0' },
]

/** Um aviso no quadro: linhas de texto, tachinha e, opcionalmente, canto rasgado ou tiras de destacar. */
function notice(ctx: Ctx, px: number, py: number, paper: Paper, rnd: () => number) {
  const { w, h, color } = paper
  rect(ctx, px + 1, py + 1, w, h, 'rgba(0,0,0,.3)')
  rect(ctx, px, py, w, h, color)
  const body = paper.tabs ? h - 3 : h
  for (let ly = py + 2; ly < py + body - 1; ly += 2) rect(ctx, px + 1, ly, Math.max(2, w - 2 - Math.floor(rnd() * 3)), 1, '#9a8f80')
  if (paper.tabs) {
    rect(ctx, px, py + h - 3, w, 1, '#c8bfae')
    for (let tx = px + 1; tx < px + w; tx += 2) rect(ctx, tx, py + h - 2, 1, 2, '#8a5a2e')
    rect(ctx, px + 4, py + h - 2, 2, 2, '#8a5a2e')
  }
  if (paper.torn) for (let i = 0; i < 3; i++) rect(ctx, px + w - 3 + i, py + h - 1 - i, 3 - i, 1 + i, '#8a5a2e')
  rect(ctx, px + Math.floor(w / 2), py + 1, 1, 1, ['#ff3b3b', '#14e4f5', '#ffe14a'][Math.floor(rnd() * 3)])
}

function drawLot(ctx: Ctx, sg: Ctx, lot: Lot, rnd: () => number) {
  const { x, w, h, color, sign } = lot
  const cx = x + w / 2
  switch (lot.kind) {
    case 'biblioteca': {
      // biblioteca: frontão, colunas, janelas com estantes iluminadas, porta central e escadaria
      const stone = '#2e2746'
      const light = '#4a4068'
      rect(ctx, x + 2, G - 62, w - 4, 62, stone)
      ctx.fillStyle = light
      ctx.beginPath()
      ctx.moveTo(x - 1, G - 62)
      ctx.lineTo(cx, G - 77)
      ctx.lineTo(x + w + 1, G - 62)
      ctx.fill()
      ctx.fillStyle = stone
      ctx.beginPath()
      ctx.moveTo(x + 7, G - 64)
      ctx.lineTo(cx, G - 73)
      ctx.lineTo(x + w - 7, G - 64)
      ctx.fill()
      rect(ctx, x - 1, G - 62, w + 2, 3, light)
      rect(ctx, x + 1, G - 46, w - 2, 2, light)
      ;[x + 6, x + 22, x + w - 26, x + w - 10].forEach((colX) => {
        rect(ctx, colX - 1, G - 44, 6, 2, light)
        rect(ctx, colX, G - 42, 4, 36, '#5a5080')
        rect(ctx, colX + 3, G - 42, 1, 36, '#3e3560')
        rect(ctx, colX - 1, G - 7, 6, 1, light)
      })
      ;[x + 11, x + w - 21].forEach((wx) => {
        rect(ctx, wx, G - 38, 10, 26, '#ffcf6a')
        for (let row = 0; row < 4; row++) {
          rect(ctx, wx, G - 31 + row * 6, 10, 1, '#5a3418')
          for (let bx = 0; bx < 10; bx += 2) rect(ctx, wx + bx, G - 36 + row * 6, 1, 5, NEON[Math.floor(rnd() * NEON.length)])
        }
        rect(ctx, wx + 4, G - 38, 1, 26, '#5a3418')
      })
      rect(ctx, cx - 7, G - 31, 14, 25, '#140c08')
      circle(ctx, cx, G - 31, 7, '#140c08')
      rect(ctx, cx - 5, G - 30, 10, 24, '#3a2410')
      rect(ctx, cx, G - 30, 1, 24, '#1a0f08')
      rect(ctx, x, G - 6, w, 2, light)
      rect(ctx, x + 2, G - 4, w - 4, 2, '#3e3560')
      rect(ctx, x + 4, G - 2, w - 8, 2, light)
      neonSign(sg, sign, cx, G - 56, color)
      break
    }
    case 'mercearia': {
      tower(ctx, rnd, lot)
      storefront(ctx, lot, 'center')
      for (let i = 0; i < w - 2; i += 6) rect(ctx, x + 1 + i, G - 40, 6, 6, i % 12 ? '#f0e6ff' : color)
      for (let i = 0; i < w - 2; i += 6) rect(ctx, x + 2 + i, G - 34, 4, 2, i % 12 ? '#f0e6ff' : color)
      ;[x + 4, x + w - 18].forEach((bx) => {
        rect(ctx, bx, G - 7, 12, 7, '#6b4226')
        for (let i = 0; i < 4; i++) rect(ctx, bx + 1 + i * 3, G - 9, 2, 2, ['#ff6b6b', '#ff9f43', '#2ecc71', '#ffe14a'][i])
      })
      const s = neonSign(sg, sign, cx + 5, G - 54, color)
      rect(sg, s.x - 15, G - 52, 7, 1, color)
      rect(sg, s.x - 12, G - 55, 1, 7, color)
      rect(sg, s.x - 15, G - 51, 2, 2, color)
      rect(sg, s.x - 10, G - 51, 2, 2, color)
      break
    }
    case 'banco': {
      // banco: fachada de pedra com frontão e colunas e letreiro dourado (sem torre azul atrás)
      rect(ctx, x, G - 44, w - 4, 44, '#4f4c66')
      rect(ctx, x - 2, G - 48, w, 4, '#8f8ba8')
      rect(ctx, x + 4, G - 52, w - 12, 4, '#b8b4cf')
      rect(ctx, x + 12, G - 56, w - 28, 4, '#b8b4cf')
      rect(ctx, x + 20, G - 60, w - 44, 4, '#b8b4cf')
      for (let i = 0; i < 4; i++) {
        const colX = x + 4 + i * ((w - 18) / 3)
        rect(ctx, colX, G - 44, 5, 38, '#d9d6ea')
        rect(ctx, colX - 1, G - 7, 7, 3, '#b8b4cf')
      }
      rect(ctx, x - 2, G - 4, w, 4, '#8f8ba8')
      // vitrines entre as colunas (a do meio guarda o cifrão de LED) e porta entre a 3ª e a 4ª coluna
      ;[x + 12, x + 35].forEach((wx) => {
        rect(ctx, wx - 1, G - 36, 12, 22, '#b8b4cf')
        rect(ctx, wx, G - 35, 10, 20, '#07040f')
        rect(ctx, wx + 4, G - 35, 2, 20, '#2a2840')
      })
      rect(ctx, x + 56, G - 26, 13, 26, '#b8b4cf')
      rect(ctx, x + 57, G - 25, 11, 25, '#07040f')
      rect(ctx, x + 66, G - 13, 1, 2, '#ffd84a')
      neonSign(sg, sign, cx - 2, G - 66, '#ffd84a')
      break
    }
    case 'torre': {
      // torre do relógio: corpo de pedra, mostrador com a hora real (ponteiros por frame) e agulha no topo
      const bodyX = x + 8
      rect(ctx, bodyX, G - 100, 30, 100, '#2c2238')
      rect(ctx, bodyX + 27, G - 100, 3, 100, '#211a2c')
      for (let y = G - 96; y < G; y += 6) rect(ctx, bodyX, y, 27, 1, '#241c30')
      rect(ctx, x + 4, G - 106, 38, 32, '#3a2e4a')
      rect(ctx, x + 4, G - 106, 38, 2, '#4e4064')
      rect(ctx, x + 4, G - 76, 38, 2, '#4e4064')
      ctx.fillStyle = '#1c1430'
      ctx.beginPath()
      ctx.moveTo(x + 2, G - 106)
      ctx.lineTo(cx, G - 124)
      ctx.lineTo(x + w - 2, G - 106)
      ctx.fill()
      rect(ctx, cx, G - 128, 1, 4, '#4e4064')
      circle(ctx, cx, G - 90, 13, '#d4af37')
      circle(ctx, cx, G - 90, 11, '#fff3d6')
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        rect(ctx, Math.round(cx + Math.sin(a) * 9), Math.round(G - 90 - Math.cos(a) * 9), 1, 1, '#2a1a40')
      }
      ;[G - 70, G - 56].forEach((wy) => rect(ctx, cx - 1, wy, 3, 7, '#ffcf6a'))
      rect(ctx, cx - 5, G - 22, 10, 22, '#140c08')
      circle(ctx, cx, G - 22, 5, '#140c08')
      rect(ctx, cx - 3, G - 21, 6, 21, '#3a2410')
      neonSign(sg, sign, cx, G - 40, color)
      break
    }
    case 'bar': {
      // bar à esquerda; à direita, parede de tijolos onde o vulto encosta (desenhado por frame)
      const barW = 62
      tower(ctx, rnd, { ...lot, w: barW })
      rect(ctx, x, G - 34, barW - 4, 34, mix(color, BG, 0.9))
      rect(ctx, x + 5, G - 26, 26, 14, '#2a0a10')
      rect(ctx, x + 5, G - 26, 26, 1, color)
      for (let i = 0; i < 4; i++) rect(ctx, x + 8 + i * 6, G - 16, 2, 4, ['#5a2a10', '#2c5a40', '#5a2a10', '#7a1a2a'][i])
      rect(ctx, x + barW - 22, G - 27, 12, 27, '#120408')
      circle(ctx, x + barW - 16, G - 17, 3, '#ffcf6a')
      const wx = x + barW
      rect(ctx, wx, G - h, w - barW, h, '#120a1c')
      for (let y = G - h; y < G; y += 4)
        for (let bx = wx + ((y / 4) % 2 ? 0 : 3); bx < x + w; bx += 6) rect(ctx, bx, y, 5, 3, '#1c0f26')
      rect(ctx, x + w - 10, G - 12, 8, 12, '#2a1a3a')
      rect(ctx, x + w - 11, G - 13, 10, 1, '#3a2a4a')
      neonSign(sg, sign, x + 22, G - 44, color)
      break
    }
    case 'tvs': {
      tower(ctx, rnd, lot)
      rect(ctx, x, G - 34, w - 4, 34, mix(color, BG, 0.9))
      rect(ctx, x + 4, G - 30, w - 12, 24, '#07040f')
      rect(ctx, x + 4, G - 30, w - 12, 1, color)
      for (let i = 0; i < 4; i++) {
        const tx = x + 7 + i * 16
        rect(ctx, tx, G - 25, 14, 12, '#3a2c55')
        rect(ctx, tx + 4, G - 13, 6, 2, '#3a2c55')
      }
      rect(ctx, x + w - 14, G - 6, 8, 6, '#07040f')
      neonSign(sg, sign, cx, G - 47, color)
      break
    }
    case 'terreno': {
      rect(ctx, x, G - 6, w, 6, '#1a1030')
      ;[x + 10, x + 30, x + 56].forEach((mx) => rect(ctx, mx, G - 7, 8, 2, '#2a1a3a'))
      rect(ctx, x + 42, G - 9, 3, 2, '#ff3b3b')
      for (let fx = x; fx <= x + w; fx += 14) rect(ctx, fx, G - 28, 2, 28, '#4a3a6e')
      rect(ctx, x, G - 28, w + 2, 1, '#4a3a6e')
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, G - 28, w + 2, 28)
      ctx.clip()
      ctx.strokeStyle = 'rgba(122,104,170,.45)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let d = -28; d < w; d += 4) {
        ctx.moveTo(x + d + 0.5, G)
        ctx.lineTo(x + d + 28.5, G - 28)
        ctx.moveTo(x + d + 28.5, G)
        ctx.lineTo(x + d + 0.5, G - 28)
      }
      ctx.stroke()
      ctx.restore()
      ctx.fillStyle = '#ffe14a'
      ctx.beginPath()
      ctx.moveTo(cx, G - 24)
      ctx.lineTo(cx + 8, G - 10)
      ctx.lineTo(cx - 8, G - 10)
      ctx.fill()
      rect(ctx, cx, G - 20, 1, 5, '#000')
      rect(ctx, cx, G - 13, 1, 1, '#000')
      neonSign(sg, sign, cx, G - 44, color)
      break
    }
    case 'boate': {
      tower(ctx, rnd, lot)
      rect(ctx, x, G - 34, w - 4, 34, '#16061e')
      rect(ctx, x + w / 2 - 13, G - 28, 22, 28, '#05020a')
      rect(ctx, x + w / 2 - 13, G - 29, 22, 1, '#ff2e93')
      ;[x + 10, x + w - 16].forEach((px) => {
        rect(ctx, px, G - 9, 1, 9, '#d4af37')
        rect(ctx, px - 1, G - 10, 3, 1, '#d4af37')
      })
      ctx.strokeStyle = '#b3123b'
      ctx.beginPath()
      ctx.moveTo(x + 10.5, G - 8.5)
      ctx.quadraticCurveTo(x + w / 2 - 17, G - 3, x + w / 2 - 14.5, G - 8.5)
      ctx.stroke()
      // painel escuro da placa de pernas neon (SVG em `CityStreet`)
      rect(ctx, x + 12, G - 98, w - 28, 44, '#07040f')
      neonSign(sg, sign, cx - 2, G - 46, color)
      break
    }
    case 'mural': {
      // quadro de avisos na escala das pessoas: papéis presos com tachinhas, alguns rasgados (o solto balança por frame)
      const bx = x + 5
      const by = G - 26
      const bw = w - 10
      rect(ctx, x + 8, G - 26, 1, 26, '#3a2414')
      rect(ctx, x + w - 9, G - 26, 1, 26, '#3a2414')
      rect(ctx, x + 3, G - 29, w - 6, 2, '#2a1a3a')
      rect(ctx, x + 4, G - 27, w - 8, 19, '#5a3a1e')
      rect(ctx, bx, by, bw, 17, '#8a5a2e')
      for (let i = 0; i < 24; i++) rect(ctx, bx + Math.floor(rnd() * bw), by + Math.floor(rnd() * 17), 1, 1, '#6e4524')
      MURAL_PAPERS.forEach((paper) => notice(ctx, bx + paper.x, by + paper.y, paper, rnd))
      // sobra de um papel arrancado
      rect(ctx, bx + 33, by + 10, 3, 2, '#f4efe0')
      rect(ctx, bx + 34, by + 10, 1, 1, '#ff3b3b')
      neonSign(sg, sign, cx, G - 39, color)
      break
    }
    case 'cassino':
      cassinoStatic(ctx, sg, lot)
      break
  }
}

/*
 * Cassino: prédio térreo com uma roleta no telhado, o letreiro de LED "CASSINO" na frente dela, uma faixa de LED
 * azul com estrelas e cifrões piscando e dois canhões de luz saindo de trás do telhado. Segue as regras do pixelcore
 * (art/pixelcore): tons inteiros da paleta única, luz calculada em passos (normal do aro · luz de cima à esquerda) e
 * nada de halo desenhado em volta dos LEDs.
 */
const CAS = {
  night: ['#05030c', '#080514', '#120c26', '#241a44', '#3d2f6f', '#63559b', '#9a8cc8'],
  gold: ['#2a1a04', '#8b6e20', '#ddb93b', '#f6d746', '#ffea82', '#fff6c0'],
  red: ['#2a0610', '#780f29', '#c22045', '#ef4263', '#ff8191', '#ffc0c8'],
  green: ['#032a22', '#056d58', '#00b894', '#75dbbd', '#b8ffe8'],
  blue: ['#040824', '#0c217a', '#234acb', '#5b89ff', '#c4d6ff'],
  orange: ['#3a1a06', '#965822', '#ff9f43', '#ffc082', '#ffe0b8'],
}
/** Medidas do cassino, relativas ao chão (G) e ao centro do lote. */
const CAS_ROOF = 42 // altura do telhado
const CAS_WHEEL = { dy: 70, r: 24 } // centro da roleta acima do chão e raio externo
const CAS_BOARD = { top: 77, h: 17 } // painel de LED do letreiro (topo acima do chão e altura)
const CAS_STRIP = { top: 40, h: 9 } // faixa de LED azul
const LED_FONT: Record<string, string[]> = {
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
}
const ICON_STAR = ['..#..', '.###.', '#####', '.###.', '.#.#.']
const ICON_DOLLAR = ['.###.', '#.#..', '.###.', '..#.#', '.###.']
const LIGHT_DIR = [-0.6, -0.8]

/** LEDs do letreiro (x, y relativos ao canto do painel, aceso ou não), calculados uma vez. */
const casLeds = (() => {
  const text = 'CASSINO'
  const out: Array<{ x: number; y: number; on: boolean; col: number }> = []
  ;[...text].forEach((ch, i) =>
    LED_FONT[ch].forEach((row, j) =>
      [...row].forEach((c, k) => out.push({ x: 3 + i * 12 + k * 2, y: 2 + j * 2, on: c === '#', col: i * 5 + k })),
    ),
  )
  return { leds: out, w: 3 * 2 + text.length * 12 - 3, cols: text.length * 5 }
})()

function cassinoStatic(ctx: Ctx, sg: Ctx, lot: Lot) {
  const { x, w } = lot
  const cx = Math.round(x + w / 2)
  const { night, gold, red, blue, orange } = CAS
  // fachada térrea: a faixa de LED acima ilumina as duas primeiras fileiras da parede (passos inteiros, sem degradê)
  rect(ctx, x + 2, G - CAS_ROOF, w - 4, CAS_ROOF, night[3])
  rect(ctx, x + 2, G - CAS_STRIP.top + CAS_STRIP.h, w - 4, 2, night[5])
  rect(ctx, x + 2, G - CAS_STRIP.top + CAS_STRIP.h + 2, w - 4, 3, night[4])
  rect(ctx, x + w - 6, G - CAS_ROOF, 4, CAS_ROOF, night[2]) // lado em sombra
  // platibanda do telhado
  rect(ctx, x, G - CAS_ROOF - 3, w, 3, night[4])
  rect(ctx, x, G - CAS_ROOF - 3, w, 1, night[6])
  // pilares dourados nas pontas
  for (const px of [x + 2, x + w - 6]) {
    rect(ctx, px, G - 30, 4, 30, gold[1])
    rect(ctx, px, G - 30, 1, 30, gold[3])
  }
  // entrada: portal dourado, portas de vidro com luz quente, tapete vermelho
  rect(ctx, cx - 12, G - 30, 24, 30, gold[2])
  rect(ctx, cx - 12, G - 30, 24, 1, gold[4])
  rect(ctx, cx - 10, G - 28, 9, 28, orange[1])
  rect(ctx, cx + 1, G - 28, 9, 28, orange[1])
  rect(ctx, cx - 10, G - 28, 9, 11, orange[2])
  rect(ctx, cx + 1, G - 28, 9, 11, orange[2])
  rect(ctx, cx - 3, G - 13, 1, 3, gold[5])
  rect(ctx, cx + 2, G - 13, 1, 3, gold[5])
  rect(ctx, cx - 14, G - 2, 28, 2, red[2])
  rect(ctx, cx - 14, G - 2, 28, 1, red[3])
  // vitrines com caça-níqueis em silhueta e telinhas acesas
  for (const vx of [x + 10, x + w - 34]) {
    rect(ctx, vx, G - 25, 24, 16, red[1])
    rect(ctx, vx, G - 25, 24, 1, gold[2])
    rect(ctx, vx, G - 10, 24, 1, gold[1])
    for (let m = 0; m < 3; m++) {
      const mx = vx + 2 + m * 8
      rect(ctx, mx, G - 20, 6, 10, night[1])
      rect(ctx, mx + 1, G - 19, 4, 3, m === 1 ? gold[4] : red[4])
    }
  }
  // faixa de LED: fundo azul com moldura (os ícones acendem no quadro dinâmico)
  const sy = G - CAS_STRIP.top
  rect(ctx, x + 1, sy, w - 2, CAS_STRIP.h, blue[1])
  rect(ctx, x + 1, sy, w - 2, 1, blue[3])
  rect(ctx, x + 1, sy + CAS_STRIP.h - 1, w - 2, 1, blue[2])
  // roleta: pedestal e aro dourado com luz calculada pelo normal do aro (o miolo gira no quadro dinâmico)
  const wy = G - CAS_WHEEL.dy
  rect(ctx, cx - 7, G - CAS_ROOF - 5, 14, 2, night[4])
  rect(ctx, cx - 7, G - CAS_ROOF - 5, 14, 1, night[6])
  for (let py = -CAS_WHEEL.r - 1; py <= CAS_WHEEL.r; py++)
    for (let px = -CAS_WHEEL.r - 1; px <= CAS_WHEEL.r; px++) {
      const d = Math.hypot(px + 0.5, py + 0.5)
      if (d > CAS_WHEEL.r + 1 || d <= 20) continue
      if (d > CAS_WHEEL.r) {
        rect(ctx, cx + px, wy + py, 1, 1, night[0])
        continue
      }
      const lit = ((px + 0.5) / d) * LIGHT_DIR[0] + ((py + 0.5) / d) * LIGHT_DIR[1]
      const tone = lit > 0.55 ? gold[4] : lit > 0.1 ? gold[3] : lit > -0.45 ? gold[2] : gold[1]
      rect(ctx, cx + px, wy + py, 1, 1, d > 21 ? tone : gold[0])
    }
  // painel do letreiro: fundo escuro, moldura dourada e a matriz de LEDs apagados; os acesos vão na camada `signs`
  const bx = cx - Math.floor(casLeds.w / 2)
  const by = G - CAS_BOARD.top
  rect(ctx, bx - 2, by, casLeds.w + 4, CAS_BOARD.h, night[0])
  rect(ctx, bx - 2, by, casLeds.w + 4, 1, gold[3])
  rect(ctx, bx - 2, by + CAS_BOARD.h - 1, casLeds.w + 4, 1, gold[1])
  rect(ctx, bx - 2, by, 1, CAS_BOARD.h, gold[2])
  rect(ctx, bx + casLeds.w + 1, by, 1, CAS_BOARD.h, gold[1])
  for (const led of casLeds.leds) rect(ctx, bx + led.x - 2, by + led.y, 1, 1, gold[0])
  // LED aceso = bloco de 2×2 colado no vizinho (legível em escala fracionada), com 1 px um passo abaixo como textura
  for (const led of casLeds.leds)
    if (led.on) {
      rect(sg, bx + led.x - 2, by + led.y, 2, 2, gold[4])
      rect(sg, bx + led.x - 1, by + led.y + 1, 1, 1, gold[3])
    }
  // canhões de luz no fundo do telhado
  for (const hx of [x + 8, x + w - 13]) {
    rect(ctx, hx, G - CAS_ROOF - 6, 5, 3, night[5])
    rect(ctx, hx + 1, G - CAS_ROOF - 7, 3, 1, CAS.blue[4])
  }
}

/** Roleta girando em passos de 1/32 de volta, bolinha no sentido contrário, ícones da faixa e o brilho do letreiro. */
function cassinoDynamic(ctx: Ctx, sx: number, w: number, t: number, animate: boolean) {
  const { night, gold, red, green, blue } = CAS
  const cx = Math.round(sx + w / 2)
  const wy = G - CAS_WHEEL.dy
  const boardTop = G - CAS_BOARD.top
  const boardBottom = boardTop + CAS_BOARD.h
  const step = animate ? Math.floor(t / 140) : 0
  const rot = (step / 32) * Math.PI * 2
  const POCKETS = 16
  for (let py = -20; py <= 20; py++) {
    const y = wy + py
    if (y >= boardTop && y < boardBottom) continue // o letreiro fica na frente da roleta
    for (let px = -20; px <= 20; px++) {
      const d = Math.hypot(px + 0.5, py + 0.5)
      if (d > 20) continue
      const ang = Math.atan2(py + 0.5, px + 0.5) + rot
      const slot = Math.floor((((ang / (Math.PI * 2)) % 1) + 1) % 1 * POCKETS)
      let c: string
      if (d > 14) c = slot === 0 ? green[2] : slot % 2 ? red[2] : night[1]
      else if (d > 13) c = gold[1]
      else if (d <= 2.5) c = gold[4]
      else c = slot % 4 === 0 ? gold[3] : CAS.orange[1] // raios dourados sobre o miolo de madeira
      rect(ctx, cx + px, y, 1, 1, c)
    }
  }
  // bolinha: 2×2 px, gira ao contrário na pista das casas
  const ba = -rot * 1.5 - Math.PI / 2
  const bxp = Math.round(cx + Math.cos(ba) * 17 - 1)
  const byp = Math.round(wy + Math.sin(ba) * 17 - 1)
  if (byp + 2 <= boardTop || byp >= boardBottom) rect(ctx, bxp, byp, 2, 2, gold[5])
  // faixa de LED: estrelas e cifrões se alternam a cada 0,5 s
  const sy = G - CAS_STRIP.top + 2
  const phase = animate ? Math.floor(t / 500) % 2 : 0
  const n = Math.floor((w - 6) / 9)
  const x0 = Math.round(sx + (w - (n * 9 - 4)) / 2)
  for (let i = 0; i < n; i++) {
    const star = i % 2 === 0
    const on = star ? phase === 0 : phase === 1
    bitmap(ctx, star ? ICON_STAR : ICON_DOLLAR, x0 + i * 9, sy, on ? (star ? gold[4] : green[3]) : blue[2])
  }
  // brilho que varre o letreiro, uma coluna de LEDs por vez, a cada 3,2 s
  if (animate) {
    const sweep = Math.floor((t % 3200) / 40) - 4
    if (sweep >= 0 && sweep < casLeds.cols) {
      const bx = cx - Math.floor(casLeds.w / 2)
      for (const led of casLeds.leds) if (led.on && led.col === sweep) rect(ctx, bx + led.x - 2, boardTop + led.y, 2, 2, gold[5])
    }
  }
}

/** Dois canhões de luz atrás do telhado, varrendo o céu em sentidos opostos (feixe em 3 faixas, clareando em passos). */
function cassinoBeams(buf: Px, sx: number, w: number, t: number, animate: boolean) {
  const base = G - CAS_ROOF - 7
  ;[
    { x: sx + 10.5, side: -1 },
    { x: sx + w - 10.5, side: 1 },
  ].forEach(({ x, side }, i) => {
    const q = animate ? Math.floor(t / 100) * 100 : 0
    const a = side * (0.32 + (animate ? Math.sin(q * 0.0007 + i * Math.PI) * 0.22 : 0))
    const len = 140
    const dx = Math.sin(a)
    const dy = -Math.cos(a)
    for (let y = Math.max(0, base - len); y < base; y++)
      for (let px = Math.floor(x - len); px < x + len; px++) {
        if (px < 0 || px >= buf.w) continue
        const rx = px - x
        const ry = y - base
        const along = rx * dx + ry * dy
        if (along <= 0 || along >= len) continue
        const f = along / len
        if (Math.abs(rx * -dy + ry * dx) > 1.5 + f * 10) continue
        buf.tint(px, y, PAL.blue[4], f < 0.45 ? 0.32 : f < 0.75 ? 0.2 : 0.1)
      }
  })
}

const N = PAL.night
const AXIS = G + 14 // linha do espelho do asfalto molhado (quina do meio-fio)
const LAMP_TOP = G - 46

/** Postes de luz entre alguns lotes (x do poste, em coordenadas do mundo). */
function lampXs(lots: Lot[]) {
  return lots.flatMap((lot, i) => (i % 3 === 1 && i < lots.length - 1 ? [lot.x + lot.w + 4] : []))
}

/** Luzes da rua: letreiros (cor do lote), janelas e portas quentes, cassino, relógio e postes. */
function streetLights(lots: Lot[], signs: SignLight[]): Array<Light & { lot?: number }> {
  const lights: Array<Light & { lot?: number }> = signs.map((s) => ({ x: s.x, y: s.y, r: Math.min(64, 30 + s.w / 2), k: 0.9, ramp: rampForColor(s.color), lot: s.lot }))
  lots.forEach((lot) => {
    const cx = lot.x + lot.w / 2
    if (lot.kind === 'biblioteca') for (const wx of [lot.x + 16, lot.x + lot.w - 16]) lights.push({ x: wx, y: G - 24, r: 22, k: 0.6, ramp: 'orange' })
    if (lot.kind === 'torre') lights.push({ x: cx, y: G - 90, r: 30, k: 0.6, ramp: 'gold' })
    if (lot.kind === 'bar') lights.push({ x: lot.x + 68, y: G - 34, r: 32, k: 0.7, ramp: 'red' })
    if (lot.kind === 'cassino') {
      lights.push({ x: cx, y: G - CAS_BOARD.top + 8, r: 50, k: 0.9, ramp: 'gold' })
      lights.push({ x: cx, y: G - CAS_STRIP.top + 4, r: 40, k: 0.7, ramp: 'blue' })
      lights.push({ x: cx, y: G - 14, r: 28, k: 0.7, ramp: 'orange' })
    }
  })
  for (const lx of lampXs(lots)) lights.push({ x: lx - 4, y: LAMP_TOP + 3, r: 56, k: 1, ramp: 'gold', down: true })
  return lights
}

type SignLight = { x: number; y: number; w: number; color: string; lot: number }
let signLog: SignLight[] | null = null
let boardCtx: Ctx | null = null
let currentLot = 0

export type CityLayers = {
  far: Skyline
  mid: Skyline
  world: Px
  /** Letreiros de cada lote (só o tubo e o texto; a placa escura fica no mundo), recortados pelo lote. */
  signs: Array<{ px: Px; x: number }>
  /** Recortes do mundo sem a luz de um letreiro que falha, para a poça apagar junto. */
  patches: Map<number, { px: Px; x: number }>
  lm: Lightmap
  puddle: Uint8Array
  lamps: number[]
  manholes: number[]
  worldW: number
  frame: Px | null
  dyn: { canvas: HTMLCanvasElement; ctx: Ctx } | null
}

/** Asfalto (linhas G+17..H): poças sorteadas, mais escuras e mais espelhadas. */
function puddleMask(worldW: number, rnd: () => number) {
  const rows = H - (G + 17)
  const mask = new Uint8Array(worldW * rows)
  for (let x = 30; x < worldW; x += 60 + Math.floor(rnd() * 70)) {
    const cy = G + 20 + Math.floor(rnd() * (rows - 6))
    const rx = 9 + Math.floor(rnd() * 14)
    const ry = 2 + Math.floor(rnd() * 2)
    for (let y = cy - ry; y <= cy + ry; y++)
      for (let px = x - rx; px <= x + rx; px++)
        if (px >= 0 && px < worldW && y >= G + 17 && y < H && ((px - x) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) mask[(y - G - 17) * worldW + px] = 1
  }
  return mask
}

export function buildLayers(lots: Lot[], worldW: number): CityLayers {
  const worldC = canvas(worldW, H)
  const signsC = canvas(worldW, H)
  const ctx = worldC.getContext('2d', { willReadFrequently: true })!
  const sg = signsC.getContext('2d', { willReadFrequently: true })!
  const rnd = rng(80)
  signLog = []
  boardCtx = ctx
  lots.forEach((lot, i) => {
    currentLot = i
    drawLot(ctx, sg, lot, rnd)
  })
  const signs = signLog
  signLog = null
  boardCtx = null

  // o mundo vira um buffer de pixels: fachadas desenhadas acima + meio-fio e asfalto do padrão pixelcore
  const base = new Px(worldW, H, 0)
  base.d.set(ctx.getImageData(0, 0, worldW, H).data)
  const puddle = puddleMask(worldW, rnd)
  for (let x = 0; x < worldW; x++) {
    base.set(x, G + 14, N[5])
    base.set(x, G + 15, N[4])
    base.set(x, G + 16, N[0])
    for (let y = G + 17; y < H; y++) {
      let c: string = hash(Math.floor(x / 2) * 3.1 + y * 7.7) < 0.12 ? N[2] : N[1]
      if (y === G + 32 && x % 22 >= 4 && x % 22 < 14) c = PAL.gold[1]
      if (puddle[(y - G - 17) * worldW + x]) c = N[0]
      base.set(x, y, c)
    }
  }
  const manholes: number[] = []
  for (let mx = 140; mx < worldW - 40; mx += 260) {
    manholes.push(mx)
    for (let x = mx - 5; x <= mx + 5; x++) {
      base.set(x, G + 36, N[2])
      base.set(x, G + 37, (x - mx) % 3 === 1 ? N[0] : N[3])
    }
  }

  // luz local: cada px opaco que não é emissor recebe as luzes em passos
  const lights = streetLights(lots, signs)
  const lm = buildLightmap(worldW, lights)
  const light = (src: Px, dst: Px, lmap: Lightmap, x0: number, x1: number, y0: number, y1: number, ox = 0) => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const c = src.get(x, y)
        if (!c || lum(c) > 0.6) continue
        const hexC = `#${((c[0] << 16) | (c[1] << 8) | c[2]).toString(16).padStart(6, '0')}`
        dst.set(x - ox, y, litColor(lmap, x, y, hexC))
      }
  }
  const world = new Px(worldW, H, 0)
  world.d.set(base.d)
  light(base, world, lm, 0, worldW, 0, H)

  // letreiros que falham: recorte do mundo iluminado sem aquela luz
  const patches = new Map<number, { px: Px; x: number }>()
  lights.forEach((L, li) => {
    if (L.lot === undefined || L.lot % 3 !== 1) return
    const x0 = Math.max(0, Math.floor(L.x - L.r * 1.2))
    const x1 = Math.min(worldW, Math.ceil(L.x + L.r * 1.2))
    const others = buildLightmap(worldW, lights.map((o, oi) => (oi === li ? { ...o, k: 0 } : o)))
    const px = new Px(x1 - x0, H, 0)
    for (let y = 0; y < H; y++)
      for (let x = x0; x < x1; x++) {
        const c = base.get(x, y)
        if (c) px.setRGB(x - x0, y, c)
      }
    light(base, px, others, x0, x1, Math.max(0, Math.floor(L.y - L.r)), H, x0)
    patches.set(L.lot, { px, x: x0 })
  })

  const signData = sg.getImageData(0, 0, worldW, H).data
  const signLayers = lots.map((lot) => {
    const x0 = Math.max(0, lot.x - 12)
    const x1 = Math.min(worldW, lot.x + lot.w + 12)
    const px = new Px(x1 - x0, H, 0)
    for (let y = 0; y < H; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * worldW + x) * 4
        if (signData[i + 3] > 96) px.setRGB(x - x0, y, [signData[i], signData[i + 1], signData[i + 2]])
      }
    return { px, x: x0 }
  })

  const span = worldW + 2600
  return {
    far: buildSkyline(span, 3, true),
    mid: buildSkyline(span, 7, false),
    world,
    signs: signLayers,
    patches,
    lm,
    puddle,
    lamps: lampXs(lots),
    manholes,
    worldW,
    frame: null,
    dyn: null,
  }
}

/** Letreiro aceso? Alguns lotes falham de vez em quando, como neon velho (três estalos de 45 ms). */
function signOn(i: number, t: number) {
  if (i % 3 !== 1) return true
  const phase = (t + i * 1700) % (4200 + i * 600)
  return phase >= 260 || Math.floor(phase / 45) % 2 === 0
}

/** Calçada em perspectiva: juntas verticais apontam para o ponto de fuga no meio da tela, presas ao mundo. */
function sidewalk(buf: Px, lm: Lightmap, ox: number) {
  const W = buf.w
  const vx = W / 2
  const vy = G - 80
  for (let y = G; y < G + 14; y++) {
    const s = (y - vy) / (G + 13 - vy)
    const joints = new Set<number>()
    const k0 = Math.floor((vx - (vx - 0) / s - ox) / 15) - 1
    const k1 = Math.ceil((vx + (W - vx) / s - ox) / 15) + 1
    for (let k = k0; k <= k1; k++) joints.add(Math.round(vx + (k * 15 + ox - vx) * s))
    const row = y === G || y === G + 2 || y === G + 5 || y === G + 9
    for (let x = 0; x < W; x++) buf.set(x, y, litColor(lm, x - ox, y, row || joints.has(x) ? N[2] : N[3]))
  }
}

/** Poste: coluna com lado aceso, braço, carcaça e lâmpada (emissora); a luz dele já está no mundo. */
function lamp(buf: Px, x: number) {
  for (let y = LAMP_TOP; y < G + 12; y++) {
    buf.set(x, y, N[3])
    buf.set(x + 1, y, N[5])
  }
  buf.rect(x - 1, G + 11, 4, 2, N[4])
  for (let i = x - 6; i <= x + 1; i++) buf.set(i, LAMP_TOP - 1, N[4])
  for (let i = x - 8; i <= x - 2; i++) buf.set(i, LAMP_TOP, N[3])
  for (let i = x - 7; i <= x - 3; i++) buf.set(i, LAMP_TOP + 1, i === x - 7 || i === x - 3 ? PAL.gold[4] : PAL.gold[5])
}

/** Asfalto molhado: espelha o que está acima do meio-fio (comprimido 2×; o mais claro de 5 linhas vira risco vertical). */
function reflect(buf: Px, layers: CityLayers, ox: number, t: number, ripple: boolean) {
  const W = buf.w
  const d = buf.d
  const rip = ripple ? Math.floor(t / 160) : 0
  for (let y = G + 17; y < H; y++) {
    const fade = 1 - (y - AXIS) / 46
    const s = AXIS - (y - AXIS) * 2
    for (let x = 0; x < W; x++) {
      const wx = x - ox
      const pud = wx >= 0 && wx < layers.worldW && layers.puddle[(y - G - 17) * layers.worldW + wx] === 1
      let sx = x
      if (pud && ripple && hash(y * 3 + rip) < 0.35) sx += hash(y + rip) < 0.5 ? -1 : 1
      if (sx < 0 || sx >= W) continue
      let best = -1
      let bi = -1
      for (let k = -2; k <= 2; k++) {
        const yy = s + k
        if (yy < 0 || yy >= G + 14) continue
        const i = (yy * W + sx) * 4
        const l = (0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]) / 255
        if (l > best) {
          best = l
          bi = i
        }
      }
      if (bi < 0) continue
      const streak = pud ? 1 : (hash(wx * 1.7) < 0.55 ? 1 : 0.45) * (y % 3 === 0 ? 0.55 : 1)
      const r = (pud ? 0.7 : 0.5 * Math.min(1, Math.max(0, (best - 0.28) / 0.45))) * fade * streak
      if (r < 0.08) continue
      const j = (y * W + x) * 4
      const c = rgbOf(mixRGB([d[j], d[j + 1], d[j + 2]], [d[bi], d[bi + 1], d[bi + 2]], r))
      d[j] = c[0]
      d[j + 1] = c[1]
      d[j + 2] = c[2]
    }
  }
}

const TRAFFIC: Array<{ model: CarName; dir: 1 | -1; k: number; yb: number; off: number }> = [
  { model: 'taxi', dir: -1, k: 2, yb: G + 30, off: 0 },
  { model: 'hatch', dir: -1, k: 3, yb: G + 30, off: 520 },
  { model: 'sedan', dir: 1, k: 2, yb: G + 45, off: 300 },
  { model: 'coupe', dir: 1, k: 1, yb: G + 45, off: 900 },
]

export function drawFrame(ctx: Ctx, layers: CityLayers, lots: Lot[], cam: number, viewW: number, t: number, animate: boolean) {
  if (!layers.frame || layers.frame.w !== viewW) {
    layers.frame = new Px(viewW, H, 0)
    const c = canvas(viewW, H)
    layers.dyn = { canvas: c, ctx: c.getContext('2d', { willReadFrequently: true })! }
  }
  const buf = layers.frame
  const ox = -Math.round(cam)
  drawSky(buf, t, cam, animate)
  const fo = SKYLINE_ORIGIN - Math.round(cam * 0.2)
  const mo = SKYLINE_ORIGIN - Math.round(cam * 0.5)
  buf.blit(layers.far.buf, fo)
  drawSkylineDyn(buf, layers.far, fo, t, animate)
  buf.blit(layers.mid.buf, mo)
  drawSkylineDyn(buf, layers.mid, mo, t, animate)
  lots.forEach((lot) => {
    const sx = lot.x + ox
    if (lot.kind === 'cassino' && sx < viewW + 140 && sx + lot.w > -140) cassinoBeams(buf, sx, lot.w, t, animate)
  })
  buf.blit(layers.world, ox)
  lots.forEach((lot, i) => {
    const sx = lot.x + ox
    if (sx > viewW + 70 || sx + lot.w < -70) return
    const on = !animate || signOn(i, t)
    const patch = layers.patches.get(i)
    if (!on && patch) buf.blit(patch.px, patch.x + ox)
    if (on) buf.blit(layers.signs[i].px, layers.signs[i].x + ox)
  })
  sidewalk(buf, layers.lm, ox)
  for (const lx of layers.lamps) if (lx + ox > -12 && lx + ox < viewW + 12) lamp(buf, lx + ox)

  // detalhes animados dos lotes (relógio, roleta, TVs, gato…) ainda desenhados em canvas e compostos por cima
  const dyn = layers.dyn!
  dyn.ctx.clearRect(0, 0, viewW, H)
  lots.forEach((lot) => {
    const sx = lot.x + ox
    if (sx > viewW || sx + lot.w < -12) return
    drawDynamic(dyn.ctx, lot, sx, t, animate)
  })
  buf.over(dyn.ctx.getImageData(0, 0, viewW, H).data, viewW, H, 0, 0)

  people(buf, layers, lots, ox, t, animate)
  reflect(buf, layers, ox, t, animate)
  if (animate) {
    const tick = Math.floor(t / TICK)
    const span = layers.worldW + 200
    TRAFFIC.map((c) => {
      const dist = Math.floor(tick / c.k)
      return { ...c, dist, x: ((((c.off + c.dir * dist) % span) + span) % span) - 100 + ox }
    })
      .sort((a, b) => a.yb - b.yb)
      .forEach((c) => c.x > -80 && c.x < viewW + 40 && drawCar(buf, c.model, c.x, c.yb, c.dir, c.dist))
    for (const mx of layers.manholes) if (mx + ox > -20 && mx + ox < viewW + 20) steam(buf, mx + ox, G + 35, t)
    drawRain(
      buf,
      t,
      (x, y) => {
        const l = lightAt(layers.lm, x - ox, y)
        return l && l.v > 0.35 ? PAL[l.light.ramp][3] : null
      },
      (x, y) => x - ox >= 0 && x - ox < layers.worldW && y >= G + 17 && y < H && layers.puddle[(y - G - 17) * layers.worldW + x - ox] === 1,
    )
  }
  ctx.putImageData(new ImageData(buf.d, viewW, H), 0, 0)
}

/** Vulto encostado na parede do bar, na escala das pessoas: olha para frente, traga e solta a fumaça (ciclo de 6,4 s). */
function smoker(ctx: Ctx, x: number, t: number, animate: boolean) {
  const cycle = animate ? t % 6400 : 0
  const state = cycle < 2600 ? 'olhar' : cycle < 3800 ? 'tragar' : 'soltar'
  const y = G + 1
  const k = '#030106'
  rect(ctx, x - 1, y - 18, 5, 1, k)
  rect(ctx, x, y - 20, 3, 2, k)
  rect(ctx, x, y - 17, 3, 3, k)
  rect(ctx, x - 1, y - 14, 5, 9, k)
  rect(ctx, x, y - 5, 1, 5, k)
  rect(ctx, x + 2, y - 5, 1, 2, k)
  rect(ctx, x + 3, y - 4, 1, 2, k)
  rect(ctx, x - 1, y - 14, 1, 8, '#2a0a12')
  const blink = state === 'olhar' && cycle > 1500 && cycle < 1650
  if (!blink)
    glow(ctx, '#ff2020', 3, () => {
      rect(ctx, x, y - 16, 1, 1, '#ff3030')
      rect(ctx, x + 2, y - 16, 1, 1, '#ff3030')
    })
  if (state === 'tragar') {
    rect(ctx, x + 4, y - 13, 1, 2, k)
    rect(ctx, x + 3, y - 15, 1, 2, k)
    glow(ctx, '#ffb347', 5, () => rect(ctx, x + 4, y - 15, 1, 1, '#ffe08a'))
  } else {
    rect(ctx, x + 4, y - 13, 1, 5, k)
    rect(ctx, x + 5, y - 9, 1, 1, '#d8d0c8')
    rect(ctx, x + 6, y - 9, 1, 1, cycle % 900 < 450 ? '#ff7a2a' : '#c65a1e')
    if (animate) {
      const p = (cycle % 1800) / 1800
      ctx.fillStyle = `rgba(200,190,220,${(0.35 * (1 - p)).toFixed(2)})`
      ctx.fillRect(Math.round(x + 6 + Math.sin(p * 6)), Math.round(y - 10 - p * 8), 1, 1)
    }
  }
  if (state === 'soltar') {
    const p = (cycle - 3800) / 2600
    for (let i = 0; i < 4; i++) {
      const q = p - i * 0.08
      if (q <= 0 || q >= 1) continue
      ctx.fillStyle = `rgba(210,200,230,${(0.4 * (1 - q)).toFixed(2)})`
      ctx.beginPath()
      ctx.arc(x + 3 + q * 7 + i * 0.5, y - 15 - q * 11, 0.6 + q * 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** Papel quase solto, preso só por uma tachinha no canto, balançando com o vento (rajadas de vez em quando). */
function loosePaper(ctx: Ctx, px: number, py: number, t: number, animate: boolean) {
  const gust = animate && t % 5200 < 1100 ? Math.sin((t % 5200) / 90) * 0.35 : 0
  const angle = 0.35 + (animate ? Math.sin(t / 260) * 0.12 : 0) + gust
  ctx.save()
  ctx.translate(px + 0.5, py + 0.5)
  ctx.rotate(angle)
  ctx.fillStyle = 'rgba(0,0,0,.3)'
  ctx.fillRect(1, 1, 6, 7)
  ctx.fillStyle = '#f4efe0'
  ctx.fillRect(0, 0, 6, 7)
  ctx.fillStyle = '#9a8f80'
  for (let ly = 2; ly < 6; ly += 2) ctx.fillRect(1, ly, ly === 4 ? 2 : 4, 1)
  ctx.restore()
  rect(ctx, px, py, 1, 1, '#ff3b3b')
}

/** Gato preto sobre o toldo da mercearia, abanando o rabo. */
function cat(ctx: Ctx, x: number, y: number, t: number, animate: boolean) {
  const k = '#05030a'
  rect(ctx, x, y - 5, 5, 5, k)
  rect(ctx, x + 3, y - 8, 4, 4, k)
  rect(ctx, x + 3, y - 9, 1, 1, k)
  rect(ctx, x + 6, y - 9, 1, 1, k)
  rect(ctx, x + 4, y - 7, 1, 1, '#7dff6a')
  rect(ctx, x + 6, y - 7, 1, 1, '#7dff6a')
  const up = animate && Math.floor(t / 500) % 2 === 1
  rect(ctx, x - 1, y - 2, 1, 2, k)
  rect(ctx, x - 2, up ? y - 5 : y - 3, 1, up ? 3 : 2, k)
}

const SHOCK_EVERY = 3200
const SHOCK_MS = 480

/** Choque na cerca elétrica: a tela pisca em ciano, arcos em zigue-zague correm pelos fios e soltam faíscas. */
function fenceShock(ctx: Ctx, sx: number, w: number, t: number) {
  const k = Math.floor(t / SHOCK_EVERY)
  const tc = t - k * SHOCK_EVERY
  if (tc > SHOCK_MS) {
    // estalos pequenos entre os choques, no topo de um poste
    if (t % 700 < 60) rect(ctx, Math.round(sx + Math.floor(hash(Math.floor(t / 700)) * (w / 14)) * 14), G - 29, 2, 1, '#bff6ff')
    return
  }
  const p = tc / SHOCK_MS
  ctx.fillStyle = `rgba(20,228,245,${(0.16 * (1 - p)).toFixed(2)})`
  ctx.fillRect(Math.round(sx), G - 28, w + 2, 28)
  const flick = Math.floor(tc / 60)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.shadowColor = '#14e4f5'
  ctx.shadowBlur = 6
  for (let a = 0; a < 2; a++) {
    const seed = k * 13 + a * 5 + flick * 0.37
    const x0 = sx + hash(seed) * (w - 30)
    const y0 = G - 26 + hash(seed + 1) * 18
    const pts: Array<[number, number]> = []
    for (let i = 0; i <= 6; i++) pts.push([x0 + i * 5, y0 + (hash(seed + i * 2.1) - 0.5) * 7])
    ;[['#14e4f5', 2], ['#eaffff', 1]].forEach(([color, width]) => {
      ctx.strokeStyle = color as string
      ctx.lineWidth = width as number
      ctx.beginPath()
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
      ctx.stroke()
    })
    for (let f = 0; f < 3; f++) {
      const [ex, ey] = pts[f % 2 ? pts.length - 1 : 0]
      const vx = (hash(seed + f * 9) - 0.5) * 16
      ctx.fillStyle = '#fff6c0'
      ctx.fillRect(Math.round(ex + vx * p), Math.round(ey - 6 * p + 14 * p * p), 1, 1)
    }
  }
  ctx.restore()
}

function drawDynamic(ctx: Ctx, lot: Lot, sx: number, t: number, animate: boolean) {
  switch (lot.kind) {
    case 'torre': {
      // ponteiros com a hora real
      const hx = sx + lot.w / 2
      const hy = G - 90
      const now = new Date()
      const hand = (angle: number, len: number, color: string) => {
        ctx.strokeStyle = color
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(hx + 0.5, hy + 0.5)
        ctx.lineTo(hx + 0.5 + Math.sin(angle) * len, hy + 0.5 - Math.cos(angle) * len)
        ctx.stroke()
      }
      hand(((now.getHours() % 12) + now.getMinutes() / 60) * (Math.PI / 6), 5, '#2a1a40')
      hand(now.getMinutes() * (Math.PI / 30), 8, '#2a1a40')
      if (animate) hand(now.getSeconds() * (Math.PI / 30), 8, '#ff2e93')
      rect(ctx, hx, hy, 1, 1, '#2a1a40')
      break
    }
    case 'terreno':
      if (animate) fenceShock(ctx, sx, lot.w, t)
      break
    case 'banco': {
      // cifrão no painel de LED, piscando
      if (!animate || Math.floor(t / 600) % 2 === 0) {
        ctx.font = FONT
        glow(ctx, '#ffd84a', 4, () => {
          ctx.fillStyle = '#ffd84a'
          textAt(ctx, '$', Math.round(sx + 40 - ctx.measureText('$').width / 2), G - 21)
        })
      }
      break
    }
    case 'bar':
      smoker(ctx, sx + 68, t, animate)
      break
    case 'mural':
      loosePaper(ctx, sx + 5 + 26, G - 26 + 3, t, animate)
      break
    case 'mercearia':
      cat(ctx, sx + lot.w - 14, G - 40, t, animate)
      break
    case 'cassino':
      cassinoDynamic(ctx, sx, lot.w, t, animate)
      break
    case 'tvs': {
      for (let i = 0; i < 4; i++) {
        const seed = animate ? Math.floor(t / 110) + i * 7 : i * 7
        const tx = sx + 8 + i * 16
        const hue = NEON[(seed >> 2) % 4]
        rect(ctx, tx, G - 24, 12, 9, mix(hue, BG, 0.45))
        for (let n = 0; n < 6; n++) rect(ctx, tx + ((seed * 7 + n * 5) % 12), G - 24 + ((seed * 3 + n * 2) % 9), 1, 1, 'rgba(255,255,255,.7)')
      }
      break
    }
  }
}

/** Luz de borda de uma pessoa: a fonte dominante na altura do peito acende o contorno do lado dela. */
function rimAt(lm: Lightmap, wx: number, y: number, dir: 1 | -1): Rim {
  const l = lightAt(lm, Math.round(wx), y - 14)
  return l && l.v > 0.4 ? { c: PAL[l.light.ramp][3], back: (l.light.x - wx) * dir < 0 } : null
}

/** Patinadores circulando pela calçada, nas duas direções. */
const SKATERS = [
  { speed: 0.03, y: G + 11, dir: 1 as const, off: 0, seed: 11 },
  { speed: 0.024, y: G + 9, dir: -1 as const, off: 520, seed: 23 },
  { speed: 0.036, y: G + 12, dir: 1 as const, off: 860, seed: 37 },
  { speed: 0.02, y: G + 10, dir: -1 as const, off: 260, seed: 41 },
]

/** Porta de cada loja onde clientes entram e saem (centro, em coordenadas do mundo). */
const DOORS: Partial<Record<Lot['kind'], (lot: Lot) => number>> = {
  biblioteca: (lot) => lot.x + lot.w / 2,
  mercearia: (lot) => lot.x + lot.w / 2 - 2,
  banco: (lot) => lot.x + 62,
  torre: (lot) => lot.x + lot.w / 2,
  bar: (lot) => lot.x + 46,
  cassino: (lot) => lot.x + lot.w / 2 - 2,
}

const VISITORS = 7
const VISIT_CYCLE = 13000
const WALK_SPEED = 0.014
const DOOR_MS = 650

type Walker = { wx: number; y: number; seed: number; pose: Pose; dir: 1 | -1; t: number; door?: { x: number; p: number } }

/** Clientes: saem de uma porta, andam pela calçada e entram em outra loja próxima; parte deles leva guarda-chuva. */
function visitors(lots: Lot[], t: number): Walker[] {
  const doors = lots.flatMap((lot) => (DOORS[lot.kind] ? [DOORS[lot.kind]!(lot)] : []))
  const out: Walker[] = []
  for (let i = 0; i < VISITORS; i++) {
    const local = t + (i * VISIT_CYCLE) / VISITORS + hash(i) * 2000
    const k = Math.floor(local / VISIT_CYCLE)
    const tc = local - k * VISIT_CYCLE
    const from = doors[Math.floor(hash(i * 31 + k * 7.7) * doors.length)]
    const near = doors.filter((d) => d !== from && Math.abs(d - from) < 150)
    const to = near.length ? near[Math.floor(hash(i * 17 + k * 3.1) * near.length)] : from
    const walk = Math.abs(to - from) / WALK_SPEED
    const dir = to >= from ? 1 : -1
    const seed = i * 101 + k
    const pose: Pose = hash(seed + 0.5) < 0.3 ? 'umbrella' : 'walk'
    if (tc < DOOR_MS) out.push({ wx: from, y: G + 1 + Math.round((tc / DOOR_MS) * 4), seed, pose, dir, t: tc, door: { x: from, p: tc / DOOR_MS } })
    else if (tc < DOOR_MS + walk) out.push({ wx: from + dir * (tc - DOOR_MS) * WALK_SPEED, y: G + 5, seed, pose, dir, t: tc })
    else if (tc < DOOR_MS * 2 + walk) {
      const p = (tc - DOOR_MS - walk) / DOOR_MS
      out.push({ wx: to, y: G + 5 - Math.round(p * 4), seed, pose, dir, t: tc, door: { x: to, p } })
    }
  }
  return out
}

/** Todas as pessoas, de trás para a frente: fila da boate com o segurança, clientes e patinadores. */
function people(buf: Px, layers: CityLayers, lots: Lot[], ox: number, t: number, animate: boolean) {
  const all: Walker[] = []
  const boate = lots.find((lot) => lot.kind === 'boate')
  if (boate) {
    const door = boate.x + boate.w / 2 - 2
    for (let j = 5; j >= 0; j--) {
      const turn = animate && hash(j * 5 + Math.floor(t / 2300)) > 0.82
      const shift = animate && hash(j * 9 + Math.floor(t / 1700)) > 0.75 ? 1 : 0
      all.push({ wx: door - 18 - j * 9 + shift, y: G + 4, seed: 500 + j, pose: j === 2 ? 'phone' : 'stand', dir: turn ? -1 : 1, t: animate ? t : 0 })
    }
    all.push({ wx: door + 14, y: G + 4, seed: -1, pose: 'stand', dir: -1, t: animate ? t : 0 })
  }
  if (animate) {
    all.push(...visitors(lots, t).map((v) => ({ ...v, t })))
    const span = layers.worldW + 40
    for (const sk of SKATERS)
      all.push({ wx: ((((sk.off + sk.dir * t * sk.speed) % span) + span) % span) - 20, y: sk.y, seed: sk.seed, pose: 'skate', dir: sk.dir, t })
  }
  all.sort((a, b) => a.y - b.y)
  for (const p of all) {
    const x = Math.round(p.wx + ox)
    if (x < -14 || x > buf.w + 14) continue
    // porta aberta: o vão acende em laranja enquanto a pessoa entra ou sai
    if (p.door) {
      const k = 0.5 * Math.sin(p.door.p * Math.PI)
      for (let y = G - 26; y < G; y++) for (let dx = -4; dx <= 4; dx++) buf.tint(Math.round(p.door.x + ox) + dx, y, PAL.orange[3], k)
    }
    const look = p.seed < 0 ? BOUNCER : lookFor(p.seed)
    person(buf, x, p.y, look, p.pose, p.t, p.dir, rimAt(layers.lm, p.wx, p.y, p.dir), Math.abs(p.seed))
  }
}

/** Segurança da boate: roupa preta, óculos escuros. */
const BOUNCER: Look = {
  ...lookFor(7),
  skin: 1,
  outfit: 'jacket',
  top: [PAL.night[0], PAL.night[1], PAL.night[2], PAL.night[3]],
  inner: [PAL.fur[3], PAL.fur[4], PAL.fur[5], PAL.fur[5]],
  pants: [PAL.night[0], PAL.night[1], PAL.night[2], PAL.night[3]],
  shorts: false,
  style: 'buzz',
  acc: 'shades',
}
