// Ícones 16×16 dos jogos, pelas regras de ícone do pixelcore (formats.md §7): uma silhueta, contorno de 1 px,
// 3–4 tons + um acento, legível a 1×. Formas redondas recebem luz calculada (normal · luz de cima à esquerda) em
// tons inteiros da paleta; detalhes vêm de texto em pixels (como o makeIcon do motor).
// Desvio consciente: o contorno é neon (tom claro da cor do jogo) em vez de escuro, porque os ícones ficam sobre o
// fundo quase preto do app, onde um contorno escuro some.
//
//   node art/pixelcore/icons.mjs [id…]   → public/icons/games/<id>.svg + art/pixelcore/out/icons-preview.html
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAL } from './palette.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '../..')
const N = 16
const LIGHT = norm([-0.55, -0.7, 0.45])

function norm(v) {
  const l = Math.hypot(...v)
  return v.map((x) => x / l)
}

function grid(n = N) {
  return Array.from({ length: n }, () => Array(n).fill(null))
}

/** Disco com luz calculada: cada px recebe o tom da faixa `ramp` pelo seu normal de esfera. */
function sphere(g, cx, cy, rx, ramp, ry = rx) {
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5 - cx) / rx
      const dy = (y + 0.5 - cy) / ry
      const d2 = dx * dx + dy * dy
      if (d2 > 1) continue
      const n = [dx, dy, Math.sqrt(1 - d2)]
      const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])
      g[y][x] = ramp[Math.min(ramp.length - 1, Math.floor(lit * ramp.length))]
    }
}

/** Texto em pixels: linhas, um caractere por px, '.' vazio, os outros pelo mapa. */
function put(g, rows, map, ox = 0, oy = 0) {
  rows.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c !== '.' && g[oy + j]?.[ox + i] !== undefined) g[oy + j][ox + i] = map[c]
    }),
  )
}

/** Contorno de 1 px em volta de tudo que já foi pintado (só px vazios em contato pelos 4 lados). */
function outline(g, color, skip = new Set()) {
  const add = []
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (g[y][x]) continue
      const touch = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => {
        const c = g[y + b]?.[x + a]
        return c && !skip.has(c)
      })
      if (touch) add.push([x, y])
    }
  add.forEach(([x, y]) => (g[y][x] = color))
}

function toSvg(g) {
  const rects = []
  g.forEach((row, y) => {
    for (let x = 0; x < g.length; ) {
      const c = row[x]
      let w = 1
      while (c && row[x + w] === c) w++
      if (c) rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`)
      x += w
    }
  })
  // pad: margem vazia em volta (px da grade), para ícones que ocupam os 16 px inteiros
  const p = g.pad ?? 0
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-p} ${-p} ${g.length + 2 * p} ${g.length + 2 * p}" width="128" height="128" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
}

const { night, pink, cyan, gold, violet, green, orange, red, blue, fur } = PAL

/** Máscara em texto ('#' = dentro) iluminada como um volume elíptico que cobre a forma (ou a elipse dada). */
function lit(g, rows, ramp, ox = 0, oy = 0, e) {
  const h = rows.length
  const w = Math.max(...rows.map((r) => r.length))
  const { cx = ox + w / 2, cy = oy + h / 2, rx = w / 2 + 0.4, ry = h / 2 + 0.4 } = e ?? {}
  rows.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c !== '#') return
      const x = ox + i
      const y = oy + j
      if (!g[y] || x < 0 || x >= N) return
      const dx = (x + 0.5 - cx) / rx
      const dy = (y + 0.5 - cy) / ry
      const d2 = Math.min(0.92, dx * dx + dy * dy)
      const n = [dx, dy, Math.sqrt(1 - d2)]
      const l = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])
      g[y][x] = ramp[Math.min(ramp.length - 1, Math.floor(l * ramp.length))]
    }),
  )
}

/** Forma plana em texto com chanfro: borda de cima/esquerda clara, de baixo/direita escura, miolo no meio. */
function bevel(g, rows, [lo, mid, hi], ox = 0, oy = 0) {
  const inside = (i, j) => rows[j]?.[i] === '#'
  rows.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c !== '#' || !g[oy + j] || ox + i < 0 || ox + i >= N) return
      let col = mid
      if (!inside(i, j + 1) || !inside(i + 1, j)) col = lo
      else if (!inside(i, j - 1) || !inside(i - 1, j)) col = hi
      g[oy + j][ox + i] = col
    }),
  )
}

/** Fonte 3×5 para números e letras curtas. */
const FONT = {
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
}
function text(g, str, color, ox, oy) {
  ;[...str].forEach((ch, k) => put(g, FONT[ch], { '#': color }, ox + k * 4, oy))
}

/** Brilho de 4 px em escada (o mesmo da batata). */
function shine(g, x, y, c = '#ffffff') {
  put(g, ['.hh', 'hh.'], { h: c }, x, y)
}

/** Faísca de 5 px em cruz. */
function sparkle(g, x, y, a, b) {
  put(g, ['.a.', 'aba', '.a.'], { a, b }, x, y)
}

/**
 * Cabeça de lobo de frente (proibidas, provável): orelhas altas e pontudas, testa mais escura, bochechas brancas
 * abertas para os lados e focinho comprido e estreito descendo até o nariz; é o focinho que separa lobo de gato.
 */
function wolfHead(g, ox = 1, oy = 1) {
  put(g, [
    '..l........l..',
    '.lll......lll.',
    '.lpll....llpl.',
    'llppllmmllppll',
    'llllmmmmmmllll',
    'lkkkmmmmmmkkkl',
    'hlekklmmlkkelh',
    'hhlllwmmwlllhh',
    'whhlwwmmwwlhhw',
    '.whwwwmmwwwhw.',
    '..wwwwnnwwww..',
    '...wwwnnwww...',
    '....wwkkww....',
    '.....wwww.....',
  ], { l: fur[3], m: fur[2], h: fur[4], w: fur[5], p: pink[1], k: night[1], e: gold[4], n: night[0] }, ox, oy)
  put(g, ['h', 'h'], { h: fur[4] }, ox + 1, oy + 3) // luz de cima-esquerda na orelha
}

const ICONS = {
  /** Batata quente: a batata-bomba do jogo (corpo vermelho com luz calculada, rosto, pavio e faísca). */
  batata() {
    const g = grid()
    sphere(g, 8, 10.5, 6.6, [red[2], red[3], red[3], red[4], red[5]], 4.4)
    put(g, ['.hh', 'hh.'], { h: '#ffffff' }, 3, 7) // brilho: aglomerado de 4 px
    put(g, ['w..w', 'p..p', '....', '.mm.'], { w: '#ffffff', p: night[1], m: red[0] }, 6, 9) // olhos e boca
    put(g, ['cc', 'CC'], { c: night[3], C: night[4] }, 7, 4) // tampa do pavio
    const spark = new Set([gold[5], gold[4], orange[2]])
    put(g, ['.f', 'f.'], { f: gold[1] }, 8, 2) // pavio
    outline(g, red[0], spark)
    put(g, ['.y.', 'yYy', 'O..'], { y: gold[4], Y: gold[5], O: orange[2] }, 9, 0) // faísca
    return g
  },

  /** Campo minado: mina naval de aço com espetos, luz vermelha acesa e brilho. */
  'campo-minado'() {
    const g = grid()
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      for (let r = 5; r <= 7.2; r += 0.5) {
        const x = Math.round(8 + Math.cos(a) * r - 0.5)
        const y = Math.round(8.5 + Math.sin(a) * r - 0.5)
        if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = r > 6.6 ? fur[4] : fur[2]
      }
    }
    sphere(g, 8, 8.5, 5.2, [fur[1], fur[1], fur[2], fur[3], fur[4]])
    shine(g, 5, 5)
    put(g, ['.r.', 'rRr', '.r.'], { r: red[3], R: red[5] }, 8, 8)
    outline(g, night[0])
    return g
  },

  /** Explosão: estrela de fogo em anéis (vermelho, laranja, ouro e miolo branco). */
  explosao() {
    const g = grid()
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = x + 0.5 - 8
        const dy = y + 0.5 - 8
        const a = Math.atan2(dy, dx)
        const R = 5.2 + 1.9 * Math.cos(8 * a + 0.4) * (0.6 + 0.4 * Math.cos(3 * a))
        const r = Math.hypot(dx, dy) / R
        if (r > 1) continue
        g[y][x] = r > 0.72 ? red[2] : r > 0.5 ? orange[2] : r > 0.28 ? gold[4] : '#ffffff'
      }
    outline(g, red[0])
    return g
  },
  /** Festa: globo espelhado com ladrilhos coloridos, cordão e faíscas. */
  festa() {
    const g = grid()
    put(g, ['c', 'c'], { c: fur[3] }, 8, 0)
    sphere(g, 8.5, 9, 5.8, [violet[1], violet[2], violet[3], violet[4], '#ffffff'])
    const tint = [cyan[2], pink[2], null, gold[4]]
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!g[y][x] || y < 3) continue
        // ladrilhos 2×2 em xadrez: um sim, um não desce um tom; alguns refletem as luzes da festa
        const ramp = [violet[1], violet[2], violet[3], violet[4], '#ffffff']
        const k = ramp.indexOf(g[y][x])
        const tx = Math.floor((x - 1) / 2)
        const ty = Math.floor((y - 1) / 2)
        if ((tx + ty) % 2) g[y][x] = ramp[k >= 2 ? k - 2 : k + 1] // na luz o ladrilho escurece, na sombra clareia
        else if ((tx * 5 + ty * 3) % 4 === 0 && k > 0 && k < 4) g[y][x] = tint[(tx + ty) % 4] ?? g[y][x]
      }
    shine(g, 5, 5)
    outline(g, night[0], new Set([fur[3]]))
    sparkle(g, 0, 1, gold[4], '#ffffff')
    sparkle(g, 13, 12, cyan[3], '#ffffff')
    return g
  },
  /** Impostor: lobo em pele de ovelha (capuz de lã, rosto cinza, olhos vermelhos, presas). */
  impostor() {
    const g = grid()
    lit(g, [
      '..##.##.##..',
      '.##########.',
      '############',
      '############',
      '###......###',
      '##........##',
      '##........##',
      '##........##',
      '.#........#.',
    ], [fur[3], fur[4], fur[5], fur[5], '#ffffff'], 2, 1)
    lit(g, [
      '########',
      '########',
      '########',
      '########',
      '.######.',
      '..####..',
      '...##...',
    ], [fur[1], fur[1], fur[2], fur[2], fur[3]], 4, 5)
    put(g, ['k.....k', '.rr..rr', '.......'], { r: red[4], k: night[0] }, 4, 6)
    put(g, ['..nn..', '.l..l.', '..ww..'], { n: night[0], l: fur[4], w: '#ffffff' }, 5, 9)
    outline(g, night[1])
    return g
  },
  /** Letras: peça de letra roxa em chanfro com o "A" branco. */
  letters() {
    const g = grid()
    const sq = Array(13).fill('#############')
    bevel(g, sq, [violet[0], violet[1], violet[2]], 1, 1)
    put(g, ['..###..', '.##.##.', '##...##', '##...##', '#######', '##...##', '##...##'], { '#': '#ffffff' }, 4, 4)
    put(g, ['.......', '.......', '.......', '.......', '.......', '.......', 'ss...ss'], { s: violet[3] }, 4, 5)
    outline(g, night[0])
    return g
  },
  /** Cofre: caixa de aço com visor LED verde, porta, segredo dourado e pés. */
  number() {
    const g = grid()
    bevel(g, Array(12).fill('############'), [fur[1], fur[2], fur[4]], 2, 1)
    put(g, ['dddddddd', 'dgg.gg.d', 'dddddddd'], { d: night[1], g: green[3] }, 4, 3)
    bevel(g, Array(5).fill('########'), [fur[2], fur[3], fur[4]], 4, 7)
    sphere(g, 10.5, 9.5, 2.1, [gold[1], gold[2], gold[3], gold[4], gold[5]])
    g[9][10] = night[1]
    put(g, ['ff......ff'], { f: night[2] }, 3, 13)
    outline(g, night[0])
    return g
  },
  /** Ok: placa verde em chanfro com o visto branco. */
  ok() {
    const g = grid()
    bevel(g, Array(12).fill('############'), [green[0], green[1], green[2]], 2, 2)
    put(g, ['.......w', '......ww', 'w....ww.', 'ww..ww..', '.wwww...', '..ww....'], { w: '#ffffff' }, 4, 5)
    outline(g, night[0])
    return g
  },
  /** Ordem silenciosa: três cartas em leque, 1, 2 e 3. */
  ordem() {
    const g = grid()
    const card = Array(9).fill('######')
    const tones = (r) => [r[1], '#ffffff', '#ffffff']
    bevel(g, card, tones(cyan), 1, 5)
    text(g, '1', cyan[1], 2, 7)
    bevel(g, card, tones(pink), 5, 3)
    text(g, '2', pink[1], 6, 5)
    bevel(g, card, tones(gold), 9, 1)
    text(g, '3', gold[1], 10, 3)
    outline(g, night[0])
    return g
  },
  /** Ovelha: lã branca fofa em volta da carinha creme, orelhas de lado e laço rosa. */
  ovelha() {
    const g = grid()
    lit(g, [
      '..##.##.##..',
      '.##########.',
      '############',
      '############',
      '############',
      '############',
      '############',
      '.##########.',
      '..##.##.##..',
    ], [fur[3], fur[4], fur[5], '#ffffff', '#ffffff'], 2, 1)
    put(g, ['eee..........eee', '.ee..........ee.'], { e: orange[3] }, 0, 6)
    lit(g, ['.####.', '######', '######', '######', '######', '.####.', '..##..'], [orange[2], orange[3], orange[4], orange[4], fur[5]], 5, 6)
    put(g, ['k..k', '....', '.pp.', '....'], { k: night[1], p: pink[2] }, 6, 8)
    put(g, ['b.b', '.B.', 'b.b'], { b: pink[2], B: pink[3] }, 11, 0)
    outline(g, night[1])
    return g
  },

  /** Mega senha: TV retrô rosa com antenas e senha verde na tela. */
  password() {
    const g = grid()
    put(g, ['a...a', '.a.a.'], { a: fur[3] }, 5, 0)
    bevel(g, Array(10).fill('##############'), [pink[0], pink[1], pink[3]], 1, 2)
    bevel(g, Array(6).fill('##########'), [night[2], night[1], night[1]], 2, 4)
    put(g, ['g.g.g.g', '.g.g.g.', 'g.g.g.g'], { g: green[3] }, 3, 5)
    g[5][11] = cyan[3]
    g[7][11] = cyan[3]
    put(g, ['f........f'], { f: pink[0] }, 3, 12)
    outline(g, night[0])
    return g
  },
  /** Palavras proibidas: lobo com um X de fita vermelha na boca. */
  proibidas() {
    const g = grid()
    wolfHead(g)
    put(g, ['r..r', '.rr.', '.Rr.', 'r..r'], { r: red[3], R: red[4] }, 6, 11)
    outline(g, night[0])
    return g
  },  /** Quem seria mais provável: lobo com um "?" dourado. */
  provavel() {
    const g = grid()
    wolfHead(g, 0, 2)
    outline(g, night[0])
    put(g, ['yy.', '..y', '.y.', '...', '.y.'], { y: gold[4] }, 13, 0)
    return g
  },  /** Reflexo: pote vermelho com um osso por cima e faísca. */
  reflexo() {
    const g = grid()
    put(g, ['bb......bb', 'bbbbbbbbbb', 'bb......bb'], { b: fur[5] }, 3, 5)
    put(g, ['b........b'], { b: fur[4] }, 3, 7)
    lit(g, [
      '##############',
      '##############',
      '.############.',
      '.############.',
      '..##########..',
      '..##########..',
    ], [red[1], red[2], red[3], red[4], red[5]], 1, 8)
    put(g, ['dddddddddddd'], { d: red[0] }, 2, 8)
    put(g, ['ww'], { w: '#ffffff' }, 3, 10)
    outline(g, night[0])
    sparkle(g, 12, 1, gold[4], '#ffffff')
    return g
  },
  /** Sair: porta de madeira com maçaneta dourada no batente roxo. */
  sair() {
    const g = grid()
    bevel(g, Array(14).fill('##########'), [violet[0], violet[1], violet[3]], 3, 1)
    bevel(g, Array(12).fill('########'), [orange[0], orange[1], orange[2]], 4, 2)
    put(g, ['.....', '.ddd.', '.d.d.', '.ddd.', '.....', '.....', '.ddd.', '.d.d.', '.ddd.'], { d: orange[1] }, 5, 2)
    put(g, ['g', 'G'], { g: gold[5], G: gold[2] }, 10, 8)
    outline(g, night[0])
    return g
  },
  /**
   * Stop: placa octogonal vermelha de borda branca, STOP numa linha só e a haste. Usa grade 25×25, maior que a dos
   * outros ícones: em 16 px as quatro letras encostavam na borda. Placa 23×23, letras 3×7 com 4 px de folga de cada lado.
   */
  stop() {
    const g = grid(25)
    const W = 23
    const inside = (x, y) => {
      const cut = Math.max(6 - y, 6 - (W - 1 - y), 0)
      return y >= 0 && y < W && x >= cut && x <= W - 1 - cut
    }
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
    const ramp = [red[1], red[2], red[2], red[3], red[4]]
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        if (!inside(x, y)) continue
        const dx = (x + 0.5 - W / 2) / (W / 2 + 0.4)
        const dy = (y + 0.5 - W / 2) / (W / 2 + 0.4)
        const d2 = Math.min(0.92, dx * dx + dy * dy)
        const l = Math.max(0, dx * LIGHT[0] + dy * LIGHT[1] + Math.sqrt(1 - d2) * LIGHT[2])
        const edge = around.some(([a, b]) => !inside(x + a, y + b))
        g[y][x + 1] = edge ? '#ffffff' : ramp[Math.min(ramp.length - 1, Math.floor(l * ramp.length))]
      }
    const tall = {
      S: ['.##', '#..', '#..', '.#.', '..#', '..#', '##.'],
      T: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '.#.'],
      O: ['.#.', '#.#', '#.#', '#.#', '#.#', '#.#', '.#.'],
      P: ['##.', '#.#', '#.#', '##.', '#..', '#..', '#..'],
    }
    ;[...'STOP'].forEach((ch, k) => put(g, tall[ch], { '#': '#ffffff' }, 5 + k * 4, 8))
    put(g, ['ppp', 'ppp'], { p: fur[3] }, 11, 23)
    g.pad = 2
    return g
  },


  /** Tempo certo: cronômetro dourado com mostrador branco e ponteiros. */
  time() {
    const g = grid()
    put(g, ['bb', 'cc'], { b: gold[3], c: gold[2] }, 7, 0)
    put(g, ['k'], { k: gold[2] }, 12, 2)
    sphere(g, 8, 9, 6.2, [gold[1], gold[2], gold[3], gold[4], gold[5]])
    sphere(g, 8, 9, 4.6, [fur[3], fur[4], fur[5], '#ffffff', '#ffffff'])
    put(g, ['h', 'h', 'h', 'hhh'], { h: night[1] }, 7, 6)
    g[9][9] = red[3]
    outline(g, gold[0])
    return g
  },
  /** Troféu: taça dourada com alças, haste e base. */
  trofeu() {
    const g = grid()
    put(g, ['hh..........hh', 'h............h', 'h............h', '.h..........h.', '..h........h..'], { h: gold[2] }, 1, 2)
    lit(g, ['##########', '##########', '##########', '.########.', '..######..', '...####...'], [gold[1], gold[2], gold[3], gold[4], gold[5]], 3, 1)
    put(g, ['##', '##'], { '#': gold[2] }, 7, 7)
    bevel(g, ['..####..', '########', '########'], [gold[1], gold[2], gold[4]], 4, 9)
    bevel(g, ['##########', '##########'], [night[2], night[3], night[4]], 3, 12)
    shine(g, 4, 2)
    outline(g, gold[0])
    return g
  },
  /** Vida: coração vermelho com luz e brilho. */
  vida() {
    const g = grid()
    lit(g, [
      '.###...###.',
      '#####.#####',
      '###########',
      '###########',
      '###########',
      '.#########.',
      '..#######..',
      '...#####...',
      '....###....',
      '.....#.....',
    ], [red[1], red[2], red[3], red[4], red[5]], 2, 3, { cx: 7.5, cy: 7, rx: 6.5, ry: 6 })
    shine(g, 3, 4)
    outline(g, red[0])
    return g
  },
  /** Votos: pódio 2-1-3 (prata, ouro, bronze). */
  votos() {
    const g = grid()
    bevel(g, Array(7).fill('#####'), [fur[3], fur[4], fur[5]], 1, 8)
    bevel(g, Array(10).fill('#####'), [gold[1], gold[3], gold[5]], 6, 5)
    bevel(g, Array(6).fill('####'), [orange[1], orange[3], orange[4]], 11, 9)
    text(g, '2', night[0], 2, 9)
    text(g, '1', night[0], 7, 6)
    text(g, '3', night[0], 12, 10)
    put(g, ['.y.', 'yYy', '.y.'], { y: gold[4], Y: '#ffffff' }, 7, 1)
    outline(g, night[0], new Set([gold[4], '#ffffff']))
    return g
  },
  /** Peso: peso de ferro de desenho, com alça e "1T". */
  weight() {
    const g = grid()
    put(g, ['.hhhh.', 'h....h', 'h....h'], { h: fur[2] }, 5, 1)
    lit(g, [
      '....######....',
      '...########...',
      '..##########..',
      '..##########..',
      '.############.',
      '.############.',
      '##############',
      '##############',
      '##############',
    ], [fur[1], fur[1], fur[2], fur[3], fur[4]], 1, 4)
    text(g, '1T', '#ffffff', 4, 7)
    outline(g, night[0])
    return g
  },
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ICONS)
const out = join(HERE, 'out')
mkdirSync(out, { recursive: true })
const cells = []
for (const id of ids) {
  const svg = toSvg(ICONS[id]())
  writeFileSync(join(ROOT, 'public/icons/games', `${id}.svg`), svg)
  writeFileSync(join(out, `${id}.svg`), svg)
  cells.push(id)
}
console.log('ícones:', cells.join(', '))
