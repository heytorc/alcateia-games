// Lobo do lobby em pixel art 64×64, de lado e virado para a direita.
// Corpo orgânico, sem formas geométricas:
// - pernas articuladas por cinemática inversa (ombro→cotovelo→carpo→boleto, quadril→joelho→jarrete→boleto), com
//   largura diferente na frente e atrás de cada junta (cotovelo, músculo da coxa, panturrilha, ponta do jarrete);
// - silhueta com tufos de pelo (juba, bochechas, barriga, "calça" da coxa, rabo), em vez de bordas lisas;
// - volume calculado: cada massa ganha altura pela distância à borda, e a luz (cima-esquerda) lê a normal dela;
//   o resultado é quantizado em 5 tons, com ruído em fios na direção do pelo e limpeza de px soltos;
// - manchas (dorso escuro, focinho, garganta e barriga claros) com borda desfiada.
//
//   node art/pixelcore/wolves.mjs [variação…] → art/pixelcore/out/wolves/<variação>-{walking,sitting}.gif + tiras
import { writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, 'out/wolves')
const N = 64
const GROUND = 61
const FPS = 25
const HOLD = 4 // 4 quadros a 25 fps = poses de 160 ms
const FOOT_Y = 58.6 // boleto apoiado; a pata vai até a linha 61

// ---------- ruído determinístico ----------
const hashf = (n) => {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}
/** Fios de pelo: faixas finas que correm para trás e para baixo, picadas em segmentos de 4 px. Devolve −1..1. */
function strand(x, y) {
  const u = Math.round(y + 0.45 * x)
  const seg = Math.floor((x + 13 * hashf(u)) / 4)
  return hashf(u * 131 + seg * 17) * 2 - 1
}

// ---------- formas ----------
function smooth(pts, iter = 2) {
  let p = pts
  for (let k = 0; k < iter; k++) {
    const q = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i]
      const b = p[(i + 1) % p.length]
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    p = q
  }
  return p
}

function polyMask(pts, sm = 2) {
  const p = sm ? smooth(pts, sm) : pts
  const m = new Uint8Array(N * N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5
      const py = y + 0.5
      let inside = false
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [xi, yi] = p[i]
        const [xj, yj] = p[j]
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
      }
      if (inside) m[y * N + x] = 1
    }
  return m
}

const at = (m, x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : m[y * N + x])
const move = (pts, dx, dy) => pts.map(([x, y, ...r]) => [x + dx, y + dy, ...r])
const mid = (a, b, wf, wb) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, wf, wb]

/**
 * Membro a partir de juntas [x, y, larguraFrente, larguraTrás]: contorno com a frente (à direita de quem desce
 * pela corrente) e o verso com larguras próprias, e ponta arredondada no fim.
 */
function limbPoly(joints) {
  const n = joints.length
  const dirs = []
  for (let i = 0; i < n - 1; i++) {
    const dx = joints[i + 1][0] - joints[i][0]
    const dy = joints[i + 1][1] - joints[i][1]
    const l = Math.hypot(dx, dy) || 1
    dirs.push([dx / l, dy / l])
  }
  const front = []
  const back = []
  for (let i = 0; i < n; i++) {
    const a = dirs[Math.max(0, i - 1)]
    const b = dirs[Math.min(n - 2, i)]
    let tx = a[0] + b[0]
    let ty = a[1] + b[1]
    const l = Math.hypot(tx, ty) || 1
    tx /= l
    ty /= l
    const bend = Math.min(1.6, 1 / Math.max(0.6, a[0] * tx + a[1] * ty)) // junta dobrada não afina
    const [x, y, wf, wb] = joints[i]
    front.push([x + ty * wf * bend, y - tx * wf * bend])
    back.push([x - ty * wb * bend, y + tx * wb * bend])
  }
  const [ex, ey, ew] = joints[n - 1]
  const [dx, dy] = dirs[n - 2]
  return [...front, [ex + dx * ew * 0.8, ey + dy * ew * 0.8], ...back.reverse()]
}

/** Junta do meio de dois ossos (A→P→B), dobrada para trás (+1) ou para a frente (−1). */
function ik(A, B, l1, l2, bend) {
  const dx = B[0] - A[0]
  const dy = B[1] - A[1]
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01)
  const ux = dx / (Math.hypot(dx, dy) || 1)
  const uy = dy / (Math.hypot(dx, dy) || 1)
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
  return [A[0] + ux * a - uy * h * bend, A[1] + uy * a + ux * h * bend]
}

/**
 * Tufos de pelo na borda: px da máscara cujo vizinho na direção `out` está fora ganham um fio de comprimento
 * `pat[...]` na direção `dir`. `where(x, y)` limita a região.
 */
function fringe(m, { out, dir = out, where = () => true, pat = [0, 1, 2, 1, 0, 2, 3, 1, 0, 1] }) {
  const add = []
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!m[y * N + x] || at(m, x + out[0], y + out[1]) || !where(x, y)) continue
      const key = out[0] ? y : x
      const len = pat[((key % pat.length) + pat.length) % pat.length]
      for (let k = 1; k <= len; k++) add.push([Math.round(x + dir[0] * k), Math.round(y + dir[1] * k)])
    }
  for (const [x, y] of add) if (x >= 0 && y >= 0 && x < N && y < GROUND + 1) m[y * N + x] = 1
  return m
}

/** Mancha com borda desfiada: a máscara borrada (5×5) é cortada em 0,5 com o ruído de fios. */
function soft(m, amount = 0.1) {
  const out = new Uint8Array(N * N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let s = 0
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += at(m, x + i, y + j)
      if (s / 25 + amount * strand(x + 7, y + 3) > 0.5) out[y * N + x] = 1
    }
  return out
}

// ---------- luz ----------
const LIGHT = (() => {
  const v = [-0.5, -0.85, 0.9]
  const l = Math.hypot(...v)
  return v.map((c) => c / l)
})()

/** Distância de cada px à borda da máscara (chanfro 1 / 1,41). */
function distance(m) {
  const d = new Float32Array(N * N)
  for (let i = 0; i < N * N; i++) d[i] = m[i] ? 1e9 : 0
  const get = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : d[y * N + x])
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!m[y * N + x]) continue
      d[y * N + x] = Math.min(d[y * N + x], get(x - 1, y) + 1, get(x, y - 1) + 1, get(x - 1, y - 1) + 1.41, get(x + 1, y - 1) + 1.41)
    }
  for (let y = N - 1; y >= 0; y--)
    for (let x = N - 1; x >= 0; x--) {
      if (!m[y * N + x]) continue
      d[y * N + x] = Math.min(d[y * N + x], get(x + 1, y) + 1, get(x, y + 1) + 1, get(x + 1, y + 1) + 1.41, get(x - 1, y + 1) + 1.41)
    }
  return d
}

/**
 * Partes de trás para a frente: { mask, ramp, marks: [{ mask, ramp }], dim, group, R, fur: [fringe…] }.
 * As partes de um grupo formam uma massa só para a luz. R é o raio do volume (massa grande, R grande).
 */
function compose(parts, d) {
  for (const part of parts) for (const f of part.fur ?? []) fringe(part.mask, f)
  const groups = {}
  for (const part of parts) {
    const g = (groups[part.group] ??= { mask: new Uint8Array(N * N), top: N, bottom: 0 })
    for (let i = 0; i < N * N; i++)
      if (part.mask[i]) {
        g.mask[i] = 1
        const y = Math.floor(i / N)
        g.top = Math.min(g.top, y)
        g.bottom = Math.max(g.bottom, y)
      }
  }
  // lightWith: a luz da parte lê a silhueta unida a outros grupos (a coxa e o ombro somem no corpo sem vinco;
  // só a oclusão desenha o músculo)
  for (const part of parts) {
    if (!part.lightWith) continue
    const key = [part.group, ...part.lightWith].join('+')
    if (groups[key]) continue
    const u = { mask: new Uint8Array(N * N), top: N, bottom: 0 }
    for (const name of [part.group, ...part.lightWith]) {
      const g = groups[name]
      if (!g) continue
      for (let i = 0; i < N * N; i++) if (g.mask[i]) u.mask[i] = 1
      u.top = Math.min(u.top, g.top)
      u.bottom = Math.max(u.bottom, g.bottom)
    }
    groups[key] = u
  }
  for (const g of Object.values(groups)) g.dist = distance(g.mask)
  const blur = (f) => {
    const o = new Float32Array(N * N)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let s = 0
        let c = 0
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const xx = x + i
            const yy = y + j
            s += xx < 0 || yy < 0 || xx >= N || yy >= N ? 0 : f[yy * N + xx]
            c++
          }
        o[y * N + x] = s / c
      }
    return o
  }

  const owner = new Int16Array(N * N).fill(-1)
  const level = new Int8Array(N * N)
  parts.forEach((part, pi) => {
    const g = groups[part.lightWith ? [part.group, ...part.lightWith].join('+') : part.group]
    const R = part.R ?? 4
    // altura pelo perfil circular da distância à borda, borrada para não vincar no eixo da massa
    const key = `${R}`
    const hf = (g.height ??= {})[key] ??= (() => {
      let f = new Float32Array(N * N)
      for (let i = 0; i < N * N; i++) {
        const t = Math.min(g.dist[i], R) / R
        f[i] = g.mask[i] ? R * Math.sqrt(1 - (1 - t) ** 2) : 0
      }
      for (let k = 0; k < Math.ceil(R); k++) f = blur(f)
      return f
    })()
    const h = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : hf[y * N + x])
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!part.mask[y * N + x]) continue
        const gx = (h(x + 1, y) - h(x - 1, y)) / 2
        const gy = (h(x, y + 1) - h(x, y - 1)) / 2
        const l = Math.hypot(gx, gy, 1)
        let I = (-gx * LIGHT[0] - gy * LIGHT[1] + LIGHT[2]) / l
        I -= 0.22 * ((y - g.top) / Math.max(1, g.bottom - g.top)) // luz de cima: a base de cada massa escurece
        // três faixas largas (sombra, base, luz), como na folha do caracol; brilho de 1 px nas bordas de cima e
        // tom mais escuro na borda de baixo
        let k = I > 0.74 ? 3 : I > 0.5 ? 2 : 1
        if (!at(g.mask, x, y + 1) || !at(g.mask, x + 1, y + 1)) k = 0
        else if (!at(g.mask, x, y - 1) && I > 0.45) k = 4
        level[y * N + x] = k - (part.dim ?? 0)
        owner[y * N + x] = pi
      }
  })
  // px solto (diferente dos 4 vizinhos da mesma parte) assume o tom da maioria; duas passadas
  let fixed = level
  for (let pass = 0; pass < 2; pass++) {
  const src = fixed
  fixed = src.slice()
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = owner[y * N + x]
      if (o < 0) continue
      const nb = []
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + a
        const yy = y + b
        if (xx >= 0 && yy >= 0 && xx < N && yy < N && owner[yy * N + xx] === o) nb.push(src[yy * N + xx])
      }
      if (nb.length >= 3 && nb.filter((v) => v === src[y * N + x]).length <= (pass === 0 ? 1 : 0)) {
        const count = {}
        for (const v of nb) count[v] = (count[v] ?? 0) + 1
        fixed[y * N + x] = +Object.entries(count).sort((p, q) => q[1] - p[1])[0][0]
      }
    }
  }
  // oclusão: o px de trás que encosta numa parte da frente (dos lados ou embaixo dela) desce um passo
  const occl = new Uint8Array(N * N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = owner[y * N + x]
      if (o < 0) continue
      for (const [a, b] of [[1, 0], [-1, 0], [0, -1]]) {
        if (x + a < 0 || x + a >= N || y + b < 0) continue
        const j = owner[(y + b) * N + x + a]
        if (j > o && parts[j].group !== parts[o].group) occl[y * N + x] = 1
      }
    }
  // borda do músculo: o px de uma parte unida ao corpo (lightWith) cujo vizinho de cima ou da esquerda é de outra
  // parte, atrás dela, sobe um passo; a borda de baixo/direita já escurece o corpo pela oclusão
  const rim = new Uint8Array(N * N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = owner[y * N + x]
      if (o < 0 || !parts[o].lightWith) continue
      for (const [a, b] of [[-1, 0], [0, -1], [-1, -1]]) {
        const j = owner[(y + b) * N + x + a]
        if (x + a >= 0 && y + b >= 0 && j >= 0 && j < o && parts[j].group !== parts[o].group) rim[y * N + x] = 1
      }
    }
  const img = Array(N * N).fill(null)
  for (let i = 0; i < N * N; i++) {
    const o = owner[i]
    if (o < 0) continue
    const part = parts[o]
    const mark = part.marks?.find((mk) => mk.mask[i])
    const ramp = mark ? mark.ramp : part.ramp
    img[i] = ramp[Math.max(0, Math.min(ramp.length - 1, fixed[i] - occl[i] + rim[i] + (mark?.shift ?? 0)))]
  }
  const out = img.slice()
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (owner[y * N + x] < 0 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < N && y + b >= 0 && y + b < N && owner[(y + b) * N + x + a] >= 0))
        out[y * N + x] = d.outline
  return out
}

function dot(img, x, y, c) {
  if (x >= 0 && y >= 0 && x < N && y < N) img[y * N + x] = c
}

// ---------- cabeça ----------
// perfil de lobo: testa baixa, stop suave, focinho longo e reto, mandíbula funda, bochecha com tufos para trás
const HEAD = [[46, 23], [47, 20.6], [49.4, 18.9], [52.8, 18.3], [55.4, 19.1], [57.6, 20.3], [60.5, 20.9], [62.6, 21.5], [63.7, 22.6], [63.5, 24.2], [61.6, 25.4], [58.6, 26.4], [55.6, 27.6], [52.2, 28.8], [48.6, 28.8], [46.2, 26.6]]
const FACE_LIGHT = [[50, 24.6], [53, 23.8], [56.5, 23.4], [59.5, 23.5], [63.8, 23.6], [62, 25.8], [57.5, 27.4], [52.5, 29.2], [47.5, 29.4], [45.6, 26.8]]
const BROW_LIGHT = [[52, 19.4], [54.6, 19.2], [55.4, 20.2], [52.6, 20.4]]
const EAR_NEAR = [[49.6, 19.8], [50.4, 15.6], [51.5, 11.4], [52.1, 10.6], [53.4, 13.6], [55, 19]]
const EAR_IN = [[51, 18.4], [51.9, 13.4], [53.6, 18]]
const EAR_FAR = [[46.4, 20.8], [46.9, 16], [47.7, 12.2], [48.3, 11.6], [49.6, 14.4], [50.6, 19.8]]

function headParts(d, dx, dy, earTwitch) {
  const near = move(EAR_NEAR, dx, dy)
  near[2][0] -= earTwitch
  near[3][0] -= earTwitch
  return [
    { mask: polyMask(move(EAR_FAR, dx, dy), 0), ramp: d.fur, dim: 1, group: 'earF', R: 2 },
    {
      mask: polyMask(move(HEAD, dx, dy), 1),
      ramp: d.fur,
      group: 'head',
      R: 3.5,
      marks: [{ mask: polyMask(move(FACE_LIGHT, dx, dy), 1), ramp: d.light }, { mask: polyMask(move(BROW_LIGHT, dx, dy), 0), ramp: d.light, shift: -1 }],
      // bochecha: tufos para trás e para baixo
      fur: [{ out: [-1, 0], dir: [-1, 0.6], where: (x, y) => y > 22 + dy && x < 50 + dx, pat: [1, 2, 1, 3, 2, 1] }, { out: [0, 1], dir: [-0.6, 1], where: (x) => x < 53 + dx, pat: [0, 1, 2, 1] }],
    },
    { mask: polyMask(near, 0), ramp: d.fur, group: 'earN', lightWith: ['head'], R: 3.5, marks: [{ mask: polyMask(move(EAR_IN, dx, dy), 0), ramp: d.inner }] },
  ]
}

function faceDetails(img, d, dx, dy, blink) {
  for (const [x, y] of [[62, 21], [63, 21], [61, 22], [62, 22], [63, 22], [63, 23]]) dot(img, x + dx, y + dy, d.nose)
  for (const [x, y] of [[61, 25], [60, 25], [59, 26], [58, 26], [57, 26], [56, 27]]) dot(img, x + dx, y + dy, d.mouth)
  if (blink) {
    for (const x of [53, 54, 55, 56]) dot(img, x + dx, 21 + dy, d.mouth)
    return
  }
  // olho amendoado, inclinado para o focinho: canto de trás, íris, pupila, canto da frente mais baixo
  for (const [x, y] of [[53, 20], [54, 20], [55, 20]]) dot(img, x + dx, y + dy, d.brow)
  dot(img, 53 + dx, 21 + dy, d.brow)
  dot(img, 54 + dx, 21 + dy, d.eye[0])
  dot(img, 55 + dx, 21 + dy, d.pupil)
  dot(img, 56 + dx, 21 + dy, d.eye[1])
  dot(img, 57 + dx, 22 + dy, d.brow)
}

// ---------- pernas ----------
/** Faixa das patas (as últimas linhas), em tom próprio. */
/** Pernas claras da metade para baixo (lobo cinza tem as pernas mais pálidas que o corpo). */
const LOW = (from) => {
  const m = new Uint8Array(N * N)
  for (let y = from; y < GROUND - 2; y++) for (let x = 0; x < N; x++) m[y * N + x] = 1
  return m
}
const PAWS = (() => {
  const m = new Uint8Array(N * N)
  for (let y = GROUND - 2; y < N; y++) for (let x = 0; x < N; x++) m[y * N + x] = 1
  return m
})()

/**
 * Anterior: ombro S, pata F (boleto) e vetores do carpo ao boleto (pastern) e do boleto à ponta (paw). O cotovelo vem
 * da cinemática inversa, dobrando para trás.
 */
function foreLeg(S, F, pastern, paw) {
  const C = [F[0] - pastern[0], F[1] - pastern[1]]
  const E = ik(S, C, 10.5, 10, 1)
  const T = [F[0] + paw[0], F[1] + paw[1]]
  return limbPoly([
    [S[0], S[1], 4.2, 4.4],
    mid(S, E, 3.4, 3.8),
    [E[0], E[1], 2.4, 3.4], // ponta do cotovelo
    mid(E, C, 2.2, 1.8),
    [C[0], C[1], 1.7, 2.0], // carpo
    mid(C, F, 1.4, 1.4),
    [F[0], F[1], 1.7, 1.6],
    [T[0], T[1], 1.4, 1.4],
  ])
}

/** Posterior: quadril H, pata F e vetor do jarrete ao boleto (meta). O joelho dobra para a frente. */
function hindLeg(H, F, meta, paw) {
  const J = [F[0] - meta[0], F[1] - meta[1]]
  const K = ik(H, J, 10.5, 10, -1)
  const T = [F[0] + paw[0], F[1] + paw[1]]
  return limbPoly([
    [H[0], H[1], 5.4, 6.2],
    mid(H, K, 4.6, 5.6), // coxa
    [K[0], K[1], 2.8, 4.2],
    [K[0] * 0.6 + J[0] * 0.4, K[1] * 0.6 + J[1] * 0.4, 1.8, 3.0], // panturrilha
    [J[0], J[1], 1.4, 2.2], // ponta do jarrete
    mid(J, F, 1.3, 1.3),
    [F[0], F[1], 1.7, 1.6],
    [T[0], T[1], 1.4, 1.4],
  ])
}

/** Ciclo de trote em 6 poses: 4 no chão (a pata corre para trás) e 2 no ar (a pata volta dobrada). */
function gait(u, reach) {
  const a = u * Math.PI * 2
  const x = reach * Math.cos(a)
  const lift = Math.max(0, -Math.sin(a)) * 4.2
  const k = Math.round(u * 6) % 6
  return { x, lift, k }
}

const FORE_PASTERN = [[0.5, 4.4], [0.4, 4.5], [0.7, 4.4], [1.8, 4.1], [-3.4, 2.8], [-0.6, 4.4]]
const FORE_PAW = [[2.8, 1.4], [2.8, 1.4], [2.8, 1.4], [2.0, 2.2], [-0.4, 2.8], [1.8, 2.4]]
const HIND_META = [[0.6, 8.8], [0.4, 8.8], [1.2, 8.7], [2.6, 8.4], [-1.8, 7.6], [1.2, 8.2]]
const HIND_PAW = [[2.8, 1.4], [2.8, 1.4], [2.8, 1.4], [1.8, 2.3], [0.2, 2.8], [2.0, 2.3]]

// ---------- andando ----------
const TORSO = [[12.6, 33], [15, 29.6], [20, 27.8], [26, 28.6], [31, 28.6], [36, 27.8], [41, 25.8], [45, 27.2], [48.6, 31], [49.6, 36], [48.6, 41], [45.6, 44.6], [41, 45.4], [36, 44.6], [31, 43.2], [26.6, 41.6], [22, 41.6], [17, 40.8], [13.6, 38.4]]
const SADDLE = [[9, 31], [14, 26.6], [22, 25.6], [30, 26.4], [37, 25.4], [42, 23], [47, 22], [48, 26], [42, 32], [35, 34.4], [27, 35.4], [19, 37.4], [11, 39]]
const BELLY = [[20, 40], [26, 38.6], [32, 40], [38, 41.4], [44, 41.4], [48, 38], [51, 33], [52, 43], [46, 48], [40, 48], [33, 46.6], [27, 44.6], [20, 44.4]]
const NECK = [[37, 27.8], [40.6, 24.8], [44.4, 22.2], [48, 20.6], [51, 21], [53, 24.6], [54.2, 28.4], [53.6, 32], [51.2, 35.8], [47.6, 38.4], [44, 37.2], [40, 33.2]]
const THROAT = [[49.6, 26.6], [55, 27], [54, 32], [51, 36.6], [47, 38.8], [46, 33]]

function walkFrame(d, step) {
  const bob = step % 3 === 1 ? -1 : 0
  const S = [43.5, 34.5 + bob]
  const H = [19.5, 35 + bob]
  const R = d.stride + 0.8
  const fore = (phase, near) => {
    const g = gait((step / 6 + phase) % 1, R)
    const sx = near ? 0 : -2.5
    const F = [S[0] + sx + 1.2 + g.x, FOOT_Y - g.lift]
    return { mask: polyMask(foreLeg([S[0] + sx, S[1]], F, FORE_PASTERN[g.k], FORE_PAW[g.k]), 1), ramp: d.fur, dim: near ? 0 : 1, group: near ? 'legFN' : 'legFF', lightWith: near ? ['body'] : undefined, R: 2.4, marks: [{ mask: PAWS, ramp: d.paw }, { mask: soft(LOW(46), 0.4), ramp: d.light, shift: -1 }],
      fur: [{ out: [-1, 0], dir: [-1, 0.5], where: (x, y) => y > S[1] + 7 && y < S[1] + 14, pat: [0, 1, 1, 0, 1] }] }
  }
  const hind = (phase, near) => {
    const g = gait((step / 6 + phase) % 1, R)
    const sx = near ? 0 : -2.5
    const F = [H[0] + sx + 2 + g.x, FOOT_Y - g.lift]
    return { mask: polyMask(hindLeg([H[0] + sx, H[1]], F, HIND_META[g.k], HIND_PAW[g.k]), 1), ramp: d.fur, dim: near ? 0 : 1, group: near ? 'legHN' : 'legHF', lightWith: near ? ['body'] : undefined, R: near ? 4 : 2.4, marks: [{ mask: PAWS, ramp: d.paw }, { mask: soft(LOW(50), 0.4), ramp: d.light, shift: -1 }],
      // "calça": pelo comprido atrás da coxa
      fur: [{ out: [-1, 0], dir: [-1, 0.7], where: (x, y) => y > H[1] + 2 && y < H[1] + 13, pat: [1, 2, 1, 3, 2, 1, 2] }] }
  }
  const sw = [0, 1, 0, -1, 0, 1][step]
  const tailJ = move([[14, 30.6, 2.2, 2.2], [10.6, 35, 3.4, 3.2], [8.4 + sw * 0.3, 41, 4.0, 3.8], [7.6 + sw * 0.8, 47, 3.4, 3.4], [7.8 + sw * 1.4, 51.6, 1.6, 1.6]], 0, bob)
  const tail = { mask: polyMask(limbPoly(tailJ), 1), ramp: d.fur, group: 'tail', R: 3,
    marks: [{ mask: soft(polyMask(move([[0, 46], [16, 45], [16, 58], [0, 58]], sw, bob), 0)), ramp: d.tip }],
    fur: [{ out: [-1, 0], dir: [-1, 0.8], pat: [1, 2, 1, 0, 2, 1] }, { out: [1, 0], dir: [1, 0.8], where: (x, y) => y > 38 + bob, pat: [0, 1, 2, 1] }, { out: [0, 1], dir: [0, 1], pat: [1, 2, 1] }] }
  const parts = [
    fore(0.5, false),
    hind(0, false),
    tail,
    { mask: polyMask(move(TORSO, 0, bob)), ramp: d.fur, group: 'body', R: 6,
      marks: [{ mask: soft(polyMask(move(SADDLE, 0, bob))), ramp: d.dark }, { mask: soft(polyMask(move(BELLY, 0, bob))), ramp: d.light }],
      fur: [{ out: [0, 1], dir: [-0.5, 1], where: (x) => x > 21 && x < 48, pat: [0, 1, 2, 1, 0, 1, 2, 3, 1] }, { out: [0, -1], dir: [-1, -0.4], where: (x) => x > 34 && x < 44, pat: [0, 1, 0, 0, 1] }] },
    { mask: polyMask(move(NECK, 0, bob), 1), ramp: d.fur, group: 'body', R: 6,
      marks: [{ mask: soft(polyMask(move(THROAT, 0, bob))), ramp: d.light }, { mask: soft(polyMask(move(SADDLE, 0, bob))), ramp: d.dark }],
      // juba: pelo comprido no peito e na frente do pescoço
      fur: [{ out: [1, 0], dir: [0.6, 1], where: (x, y) => y > 29 + bob, pat: [1, 2, 1, 3, 2] }, { out: [0, 1], dir: [-0.3, 1], where: (x) => x > 44, pat: [1, 2, 3, 1, 2] }] },
    fore(0, true),
    hind(0.5, true),
    ...headParts(d, -1, bob + 2, 0),
  ]
  const img = compose(parts, d)
  faceDetails(img, d, -1, bob + 2, false)
  return img
}

// ---------- sentado ----------
const SIT_TORSO = [[14, 60], [11.6, 55], [12, 48.6], [14.6, 43], [19, 37.6], [24, 33], [29, 29.4], [34, 26.4], [38.6, 25.2], [43.4, 28.4], [46, 34], [46.2, 40.6], [44.4, 46], [41, 50], [37, 54], [32, 58], [24, 60.6]]
const SIT_SADDLE = [[9, 52], [11, 44], [16, 37], [23, 31], [30, 26.6], [37, 24], [41, 26], [34, 30], [27, 35.4], [21, 42], [17, 50], [14, 56]]
const SIT_CHEST = [[39, 26], [44, 28], [47, 34], [47, 41], [45, 47], [41.4, 51], [38.4, 46], [39.6, 38], [40, 31]]
const SIT_NECK = [[31, 28], [34, 22.6], [37.6, 19.6], [41, 16.4], [45, 15.8], [48.4, 19.4], [49.4, 24.6], [48.4, 30], [46, 35], [40, 34.6]]
const SIT_THROAT = [[43.6, 21], [49.4, 21.4], [48.6, 28], [46, 33], [42.6, 33.6], [41.6, 27]]

function sitFrame(d, q) {
  const br = q.breath ? -1 : 0
  const front = (sx, near) => {
    const S = [40 + sx, 36 + br]
    const F = [41.6 + sx, FOOT_Y]
    return { mask: polyMask(foreLeg(S, F, [0.2, 4.5], [2.8, 1.4]), 1), ramp: d.fur, dim: near ? 0 : 1, group: near ? 'legFN' : 'legFF', lightWith: near ? ['body'] : undefined, R: 2.4, marks: [{ mask: PAWS, ramp: d.paw }, { mask: soft(LOW(44), 0.4), ramp: d.light, shift: -1 }] }
  }
  // posterior dobrado: coxa para a frente, jarrete no chão atrás, metatarso deitado e pata sob o joelho
  const H = [20, 47 + br * 0.5]
  const K = [29.6, 50.6]
  const J = [19.2, 58.6]
  const F = [27.6, FOOT_Y + 0.4]
  const thigh = limbPoly([[H[0], H[1], 6.6, 7], mid(H, K, 6.2, 6.4), [K[0], K[1], 3.6, 3.4], [K[0] * 0.5 + J[0] * 0.5, K[1] * 0.5 + J[1] * 0.5, 2.6, 2.2], [J[0], J[1], 1.8, 1.8], mid(J, F, 1.6, 1.4), [F[0], F[1], 1.7, 1.5], [F[0] + 3, F[1] + 0.8, 1.4, 1.4]])
  const wag = q.tail
  const tailJ = [[14, 55, 2.4, 2.4], [8.6, 57, 3.2, 3.2], [4.4, 57.6 - wag, 3.2, 3.2], [1.8, 55.6 - wag * 2, 1.6, 1.6]]
  const parts = [
    front(-3, false),
    { mask: polyMask(limbPoly(tailJ), 1), ramp: d.fur, group: 'tail', R: 2.6,
      marks: [{ mask: soft(polyMask([[0, 40], [6, 40], [6, 64], [0, 64]], 0)), ramp: d.tip }],
      fur: [{ out: [0, -1], dir: [-0.6, -1], pat: [1, 2, 1, 0, 2] }, { out: [-1, 0], dir: [-1, -0.3], pat: [1, 2, 1] }] },
    { mask: polyMask(SIT_TORSO.map(([x, y]) => [x, y < 46 ? y + br : y])), ramp: d.fur, group: 'body', R: 6,
      marks: [{ mask: soft(polyMask(SIT_SADDLE)), ramp: d.dark }, { mask: soft(polyMask(move(SIT_CHEST, 0, br))), ramp: d.light }],
      fur: [{ out: [1, 0], dir: [0.5, 1], where: (x, y) => y > 36 && y < 50, pat: [1, 2, 1, 3, 2] }] },
    { mask: polyMask(move(SIT_NECK, 0, br), 1), ramp: d.fur, group: 'body', R: 6,
      marks: [{ mask: soft(polyMask(move(SIT_THROAT, 0, br))), ramp: d.light }],
      fur: [{ out: [1, 0], dir: [0.6, 1], where: (x, y) => y > 26 + br, pat: [1, 2, 1, 3, 2] }, { out: [-1, 0], dir: [-1, 0.5], where: (x, y) => y > 22 && y < 30, pat: [0, 1, 2, 1] }] },
    { mask: polyMask(thigh, 1), ramp: d.fur, group: 'haunch', R: 5, marks: [{ mask: PAWS, ramp: d.paw }],
      fur: [{ out: [-1, 0], dir: [-1, 0.6], where: (x, y) => y < 55, pat: [1, 2, 1, 2, 3, 1] }] },
    front(0, true),
    ...headParts(d, -6, -4 + br, q.ear ? 1 : 0),
  ]
  const img = compose(parts, d)
  faceDetails(img, d, -6, -4 + br, q.blink)
  return img
}

// ---------- variações (paletas; a forma é a mesma) ----------
const VARIANTS = {
  cinza: {
    name: 'Cinza',
    fur: ['#2b2838', '#464259', '#6a6582', '#9590ab', '#c2bed3'],
    dark: ['#141220', '#1c1a27', '#2b2838', '#3d3a50', '#55516a'],
    light: ['#7a7690', '#a8a4bb', '#cfcbdd', '#e9e6f1', '#ffffff'],
    tip: ['#14121c', '#1c1a27', '#2b2838', '#3d3a50', '#5a5672'],
    paw: ['#1c1a27', '#2b2838', '#3d3a50', '#55516a', '#6a6582'],
    inner: ['#4a2a3a', '#6a3a4c', '#8a5060', '#a46a78', '#c08a96'],
    outline: '#100e17',
    nose: '#0c0a12',
    mouth: '#1c1a27',
    brow: '#2b2838',
    pupil: '#0c0a12',
    eye: ['#ffd76a', '#e0952a'],
    stride: 3.2,
  },
  negro: {
    name: 'Negro neon',
    fur: ['#0e0c16', '#1a1726', '#2a2640', '#3e3860', '#5a5288'],
    dark: ['#08070d', '#0e0c16', '#1a1726', '#2a2640', '#3e3860'],
    light: ['#2a2640', '#3e3860', '#5a5288', '#7c74ac', '#a29bd0'],
    tip: ['#2a1f5a', '#4a3aa0', '#6c5ce7', '#a29bfe', '#d4d0ff'],
    paw: ['#08070d', '#0e0c16', '#1a1726', '#2a2640', '#3e3860'],
    inner: ['#3a1030', '#5a1a48', '#7a2a64', '#a03a84', '#c85aa4'],
    outline: '#000000',
    nose: '#000000',
    mouth: '#08070d',
    brow: '#08070d',
    pupil: '#04363e',
    eye: ['#c8fbff', '#14e4f5'],
    stride: 3.2,
  },
  artico: {
    name: 'Ártico',
    fur: ['#6a6890', '#9a98b8', '#c8c6dc', '#e6e4f0', '#ffffff'],
    dark: ['#5a5880', '#7a78a0', '#a6a4c4', '#cfcde2', '#eceaf6'],
    light: ['#b8b6d0', '#dcdaea', '#f2f0f8', '#ffffff', '#ffffff'],
    tip: ['#6a6890', '#9a98b8', '#c8c6dc', '#e6e4f0', '#ffffff'],
    paw: ['#4a4870', '#6a6890', '#8a88b0', '#a6a4c4', '#c8c6dc'],
    inner: ['#a05070', '#c07090', '#e09ab0', '#f2c0d0', '#ffe0ea'],
    outline: '#2a2840',
    nose: '#1c1a2a',
    mouth: '#5a5880',
    brow: '#8a88b0',
    pupil: '#0c1a50',
    eye: ['#9ec0ff', '#3a6bff'],
    stride: 3.2,
  },
  pardo: {
    name: 'Pardo',
    fur: ['#2a1c14', '#4a3424', '#6e5238', '#9a7a58', '#c0a07c'],
    dark: ['#1a110c', '#2a1c14', '#3e2a1c', '#5a4030', '#7a5c44'],
    light: ['#a08664', '#c8b08c', '#e2d0ae', '#f4e8d0', '#fff8ec'],
    tip: ['#120a06', '#1a110c', '#2a1c14', '#3e2a1c', '#5a4030'],
    paw: ['#1a110c', '#2a1c14', '#3e2a1c', '#5a4030', '#6e5238'],
    inner: ['#3a2418', '#5a3624', '#7a4c34', '#9a664a', '#b88464'],
    outline: '#120a06',
    nose: '#0c0604',
    mouth: '#2a1c14',
    brow: '#2a1c14',
    pupil: '#120a06',
    eye: ['#ffd76a', '#e0952a'],
    stride: 3.2,
  },
}

// ---------- quadros e saída ----------
function frames(d, pose) {
  const out = []
  if (pose === 'walk') {
    for (let s = 0; s < 6; s++) {
      const f = walkFrame(d, s)
      for (let h = 0; h < HOLD; h++) out.push(f)
    }
  } else {
    // 12 poses de 160 ms = 1,92 s: respira duas vezes, abana o rabo, pisca, mexe a orelha
    for (let s = 0; s < 12; s++) {
      const f = sitFrame(d, { breath: Math.floor(s / 3) % 2, tail: [0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0][s], ear: s === 8 ? 1 : 0, blink: s === 5 })
      for (let h = 0; h < HOLD; h++) out.push(f)
    }
  }
  return out
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

function png(pixels, w = N, h = N, scale = 1) {
  const W = w * scale
  const H = h * scale
  const raw = Buffer.alloc((W * 4 + 1) * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = pixels[Math.floor(y / scale) * w + Math.floor(x / scale)]
      if (!c) continue
      const o = y * (W * 4 + 1) + 1 + x * 4
      const [r, g, b] = hex(c)
      raw[o] = r
      raw[o + 1] = g
      raw[o + 2] = b
      raw[o + 3] = 255
    }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(td) >>> 0)
    return Buffer.concat([len, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(W, 0)
  ihdr.writeUInt32BE(H, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

function gif(list, file) {
  const dir = join(tmpdir(), `wolf-${process.pid}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir)
  list.forEach((f, i) => writeFileSync(join(dir, `f${String(i).padStart(3, '0')}.png`), png(f)))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(dir, 'f%03d.png'),
    '-filter_complex', 'split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=dither=none:alpha_threshold=128',
    '-loop', '0', file])
  rmSync(dir, { recursive: true, force: true })
}

function strip(list, file, scale = 4) {
  const poses = list.filter((_, i) => i % HOLD === 0)
  const w = N * poses.length
  const pix = Array(w * N).fill('#3a3848')
  poses.forEach((f, k) => f.forEach((c, i) => c && (pix[Math.floor(i / N) * w + k * N + (i % N)] = c)))
  writeFileSync(file, png(pix, w, N, scale))
}

mkdirSync(OUT, { recursive: true })
const only = process.argv.slice(2)
for (const [id, d] of Object.entries(VARIANTS)) {
  if (only.length && !only.includes(id)) continue
  for (const [pose, name] of [['walk', 'walking'], ['sit', 'sitting']]) {
    const list = frames(d, pose)
    gif(list, join(OUT, `${id}-${name}.gif`))
    strip(list, join(OUT, `${id}-${name}-strip.png`))
  }
  console.log('lobo:', id)
}
