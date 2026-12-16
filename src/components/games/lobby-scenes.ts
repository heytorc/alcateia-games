import { PAL as P } from "@/components/games/city-palette";
import { Px, bayer, clamp, fbm, hash, hash2, held, mixHex, mixRGB, rgbOf, step, tone, vnoise } from "@/components/games/city-pixel";

/**
 * Ambientações do lobby (`WolfFieldLobby`) em pixel art procedural, paramétricas na largura (pilotos em
 * `art/pixelcore/lobby/`). `make(W, H)` monta as camadas paradas uma vez; `frame(buf, t)` copia a base e desenha o que
 * se move, em poses seguradas e px inteiros. Luz calculada por px em passos de rampa; luz local usa as rampas `lit*`.
 */

export type LobbyScene = { frame: (buf: Px, t: number) => void };
export type LobbySceneDef = { id: string; name: string; make: (W: number, H: number) => LobbyScene };

type Ramp = readonly string[];
type Mask = Uint8Array;

/** O chão de jogo começa aqui (fração da altura): os lobos andam nas faixas a 3, 9 e 15 % da base. */
const GROUND = 0.7;

// ---------------------------------------------------------------- peças comuns

const unmask = (mask: Mask, w: number, x: number, y: number) => {
  if (x >= 0 && x < w && y >= 0) mask[y * w + x] = 0;
};

/** Céu em faixas da rampa, de `f0` (topo) a `f1` (linha `yEnd`), com brilho opcional em volta de uma luz. */
function sky(b: Px, mask: Mask, ramp: Ramp, f0: number, f1: number, yEnd: number, glow?: { x: number; y: number; r: number; add: number }) {
  for (let y = 0; y < yEnd; y++)
    for (let x = 0; x < b.w; x++) {
      let f = f0 + (f1 - f0) * (y / yEnd) ** 1.3;
      if (glow) f += glow.add * clamp(1 - Math.hypot(x - glow.x, y - glow.y) / glow.r) ** 2;
      b.set(x, y, tone(ramp, f, x, y, 4));
      mask[y * b.w + x] = 1;
    }
}

type Star = { x: number; y: number; ph: number; big: boolean; i: number };
function makeStars(W: number, yMax: number, n: number, seed: number): Star[] {
  return Array.from({ length: n }, (_, i) => ({
    x: Math.floor(hash(i * 3.17 + seed) * W),
    y: Math.floor(hash(i * 7.71 + seed) ** 1.4 * yMax),
    ph: Math.floor(hash(i * 1.9 + seed) * 4000),
    big: hash(i * 5.3 + seed) > 0.93,
    i,
  }));
}
/** Estrelas só onde ainda é céu; cintilam em 3 níveis, cada uma no seu ritmo. */
function drawStars(b: Px, mask: Mask, stars: Star[], t: number, cols: Ramp) {
  for (const s of stars) {
    if (!mask[s.y * b.w + s.x]) continue;
    const lv = hash(s.i * 13.1 + held(t + s.ph, 520));
    b.set(s.x, s.y, lv < 0.3 ? cols[0] : lv < 0.82 ? cols[1] : cols[2]);
    if (s.big && lv >= 0.82)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (s.x + dx >= 0 && s.x + dx < b.w && mask[(s.y + dy) * b.w + s.x + dx]) b.set(s.x + dx, s.y + dy, cols[0]);
  }
}

/** Lua com volume (luz de cima-esquerda) e crateras; `cut` tira um disco para fazer a lua crescente. */
function moon(b: Px, mask: Mask, cx: number, cy: number, r: number, ramp: Ramp, cut?: { dx: number; dy: number; r: number }) {
  const L = [-0.5, -0.45, 0.74];
  const craters = [
    [0.3, -0.25, 0.28],
    [-0.35, 0.3, 0.22],
    [0.25, 0.45, 0.16],
    [-0.1, -0.5, 0.13],
  ];
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const nx = x / r, ny = y / r, q = nx * nx + ny * ny;
      if (q > 1) continue;
      if (cut && (x - cut.dx) ** 2 + (y - cut.dy) ** 2 < cut.r * cut.r) continue;
      const nz = Math.sqrt(1 - q);
      let f = 0.6 + (nx * L[0] + ny * L[1] + nz * L[2]) * (ramp.length - 0.6);
      for (const [cx2, cy2, cr] of craters) {
        const d = Math.hypot(nx - cx2, ny - cy2);
        if (d < cr) f -= d > cr * 0.55 && nx - cx2 + ny - cy2 > 0 ? -0.3 : 1;
      }
      b.set(cx + x, cy + y, tone(ramp, f, cx + x, cy + y, 3));
      unmask(mask, b.w, cx + x, cy + y);
    }
}

type PineSpot = { dx: number; w: number; tier: number; p: number; trunk: boolean };
/** Pinheiro procedural (receita: cada `seed` sorteia andares, largura e recortes). `paint` devolve a cor de cada px. */
function pine(b: Px, mask: Mask, cx: number, baseY: number, h: number, halfW: number, seed: number, paint: (x: number, y: number, o: PineSpot) => string | null) {
  const tiers = 3 + Math.floor(hash(seed) * 3);
  const trunkH = Math.max(1, Math.round(h * 0.1));
  const crownH = h - trunkH;
  const lean = hash(seed * 3.3) < 0.5 ? 0 : 1;
  for (let yy = 0; yy < crownH; yy++) {
    const p = yy / crownH;
    const tier = (p * tiers) % 1;
    const w = Math.max(0, Math.round(halfW * (0.18 + 0.82 * p) * (0.45 + 0.55 * tier) + (hash2(seed, yy) - 0.5) * 1.6 + (tier > 0.7 && hash2(seed, yy * 3) > 0.45 ? 1.2 : 0)));
    const y = baseY - trunkH - crownH + yy;
    const off = yy < crownH * 0.12 ? 0 : lean * Math.round(vnoise(yy * 0.3, seed) - 0.5);
    for (let dx = -w; dx <= w; dx++) {
      const c = paint(cx + dx + off, y, { dx, w, tier, p, trunk: false });
      if (c) {
        b.set(cx + dx + off, y, c);
        unmask(mask, b.w, cx + dx + off, y);
      }
    }
  }
  const tw = h > 26 ? 1 : 0;
  for (let y = baseY - trunkH; y < baseY; y++)
    for (let dx = 0; dx <= tw; dx++) {
      const c = paint(cx + dx, y, { dx, w: tw, tier: 1, p: 1, trunk: true });
      if (c) b.set(cx + dx, y, c);
      unmask(mask, b.w, cx + dx, y);
    }
}

/** Serra: topo por ruído; `paint(x, y, depth, slope)` com slope > 0 quando a face olha para a direita. */
function ridge(b: Px, mask: Mask, yBase: number, amp: number, freq: number, seed: number, yBottom: number, paint: (x: number, y: number, d: number, s: number) => string) {
  const top = (x: number) => Math.round(yBase - amp * fbm(x * freq, seed));
  for (let x = 0; x < b.w; x++) {
    const t0 = top(x), slope = top(x + 2) - top(x - 2);
    for (let y = Math.max(0, t0); y < yBottom; y++) {
      b.set(x, y, paint(x, y, y - t0, slope));
      mask[y * b.w + x] = 0;
    }
  }
}

/** Lugares sorteados ao longo da largura, sem dois muito perto (nada carimbado em fila). */
function spread(n: number, minGap: number, seed: number, from: number, to: number) {
  const out: number[] = [];
  for (let k = 0; out.length < n && k < n * 30; k++) {
    const x = Math.round(from + hash(seed + k * 9.7) * (to - from));
    if (out.every((o) => Math.abs(o - x) >= minGap)) out.push(x);
  }
  return out.sort((a, b) => a - b);
}

/** Vento comum a tudo que balança: lado e força mudam em poses seguradas, com rajadas. */
const windAt = (t: number) => (t % 7200 < 1700 ? 2 : held(t, 900) % 2);

type Tuft = { x: number; y: number; h: number; blades: number };
/** Tufos de capim: cada um balança com o vento, com um atraso pela posição (a rajada atravessa o campo). */
function makeTufts(W: number, H: number, y0: number, n: number, seed: number): Tuft[] {
  return Array.from({ length: n }, (_, i) => ({
    x: Math.floor(hash(seed + i * 4.1) * W),
    y: Math.floor(y0 + hash(seed + i * 2.3) ** 0.8 * (H - y0 - 1)),
    h: 2 + Math.floor(hash(seed + i * 6.7) * 3),
    blades: 2 + Math.floor(hash(seed + i * 8.9) * 3),
  }));
}
function drawTufts(b: Px, tufts: Tuft[], t: number, cols: Ramp) {
  for (const f of tufts) {
    const near = f.y > b.h * 0.86;
    const w = windAt(t - f.x * 6);
    for (let k = 0; k < f.blades; k++) {
      const bx = f.x + k * 2 - f.blades;
      const bh = f.h + (near ? 1 : 0) - (k % 2);
      for (let j = 0; j < bh; j++) {
        const sway = j >= bh - 1 ? Math.min(w, 1) + (w > 1 && j > 1 ? 1 : 0) : j >= bh - 2 && w > 1 ? 1 : 0;
        b.set(bx + sway, f.y - j, j === bh - 1 ? cols[2] : j === 0 ? cols[0] : cols[1]);
      }
    }
  }
}

/** Luz pontual pequena: o px aceso e o entorno (losango de raio 2) puxado para a cor. */
function glowAt(b: Px, x: number, y: number, core: string, around: string, near: number, far: number) {
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d && d <= 2) b.tint(x + dx, y + dy, around, d === 1 ? near : far);
    }
  b.set(x, y, core);
}

const snapshot = (b: Px) => {
  const base = new Px(b.w, b.h);
  base.d.set(b.d);
  return base;
};

// ---------------------------------------------------------------- 1. Clareira da lua

const clareira: LobbySceneDef = {
  id: "clareira",
  name: "Clareira da lua",
  make(W, H) {
    const b = new Px(W, H);
    const mask = new Uint8Array(W * H);
    const Yg = Math.round(H * GROUND);
    const mx = Math.round(W - Math.min(W * 0.2, H * 0.7)), my = Math.round(H * 0.24), mr = Math.round(H * 0.085);
    sky(b, mask, P.night, 0.8, 4.3, Yg, { x: mx, y: my, r: H * 0.42, add: 1.6 });
    moon(b, mask, mx, my, mr, [P.violet[2], P.violet[3], P.violet[4], P.gold[5]]);
    // serra distante: um tom, face voltada à lua um passo acima
    ridge(b, mask, Yg - H * 0.2, H * 0.16, 0.012, 4, Yg, (x, y, d, s) => (d < 2 && s > 0 ? P.violet[1] : d < 5 && s > 1 ? tone([P.violet[0], P.violet[1]], 0.6, x, y) : P.violet[0]));
    // névoa baixa encostada na serra (parada; a que corre é desenhada por quadro)
    for (let y = Yg - Math.round(H * 0.1); y < Yg; y++)
      for (let x = 0; x < W; x++) if (!mask[y * W + x] && (y - (Yg - H * 0.1)) / (H * 0.1) > bayer(x, y) + 0.25) b.set(x, y, P.night[3]);
    const toMoon = (cx: number) => (mx > cx ? 1 : -1);
    // pinheiros longe: muitos, baixos, só silhueta e contorno de luar
    spread(Math.round(W / 9), 5, 11, 0, W).forEach((cx, i) => {
      const h = Math.round(H * (0.1 + hash(i * 3.1) * 0.12));
      pine(b, mask, cx, Yg, h, h * 0.32, 100 + i, (_x, _y, o) => (o.trunk ? P.night[2] : o.dx * toMoon(cx) === o.w && o.w > 0 ? P.night[4] : P.night[3]));
    });
    // pinheiros do meio: poucos, altos, com volume (andar de baixo na sombra, lado da lua aceso)
    spread(Math.max(3, Math.round(W / 55)), 26, 23, 0, W).forEach((cx, i) => {
      const h = Math.round(H * (0.32 + hash(i * 5.7) * 0.2));
      pine(b, mask, cx, Yg + 1, h, h * 0.3, 200 + i, (x, y, o) => {
        if (o.trunk) return P.night[1];
        const side = o.dx * toMoon(cx);
        if (side === o.w && o.w > 0) return P.night[5];
        if (o.tier > 0.8) return P.night[1];
        if (side > o.w * 0.35) return tone([P.night[2], P.night[3], P.night[4]], 1 + (side / o.w) * 0.9, x, y);
        return P.night[2];
      });
    });
    // chão: manchas alongadas (capim alto e baixo), longe mais enevoado, perto mais escuro
    const gr = [P.night[2], P.green[0], mixHex(P.green[0], P.green[1], 0.5), P.green[1]];
    for (let y = Yg; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = (y - Yg) / (H - Yg);
        let f = 1.6 + (vnoise(x * 0.022 + Math.floor(y / 4) * 5.3, 31) - 0.5) * 1.2 - k * 0.8;
        f += (1 - k) * 0.6 * clamp(1 - (Math.abs(x - mx) / W) * 2.2);
        b.set(x, y, tone(gr, f, x, y));
        if (k < 0.12 && bayer(x, y) > k * 8) b.tint(x, y, P.violet[1], 0.3);
      }
    // pinheiros perto, cortados pelas bordas (plano da frente, 2–3 tons)
    for (const [cx, s] of [[-Math.round(H * 0.05), 1], [W + Math.round(H * 0.04), -1]]) {
      const h = Math.round(H * 1.05);
      pine(b, mask, cx, H + 4, h, h * 0.24, s > 0 ? 300 : 301, (_x, _y, o) => (o.trunk ? P.night[0] : o.dx === o.w * s ? P.night[3] : o.tier > 0.78 ? P.night[0] : P.night[1]));
    }
    const stars = makeStars(W, Yg * 0.8, Math.round((W * H) / 260), 5);
    const tufts = makeTufts(W, H, Yg + 2, Math.round(W / 7), 77);
    const flies = Array.from({ length: Math.max(6, Math.round(W / 34)) }, (_, i) => ({
      x: hash(i * 2.9 + 40) * W,
      y: Yg - H * 0.18 + hash(i * 6.1 + 40) * H * 0.34,
      ph: hash(i * 8.3 + 40) * 6.28,
      sp: 0.6 + hash(i * 3.7 + 40) * 0.6,
    }));
    const base = snapshot(b);
    return {
      frame(buf, t) {
        buf.d.set(base.d);
        drawStars(buf, mask, stars, t, [P.night[5], P.night[6], P.violet[4]]);
        // faixa de névoa que corre devagar (1 px a cada 260 ms) sobre o pé das árvores
        const off = held(t, 260);
        for (let y = Yg - 7; y < Yg + 3; y++)
          for (let x = 0; x < W; x++) {
            const a = (1 - Math.abs(y - (Yg - 2)) / 5.5) * vnoise((x + off) * 0.045, 61);
            if (a > 0.32 + bayer(x, y) * 0.4) buf.tint(x, y, P.violet[2], 0.32);
          }
        drawTufts(buf, tufts, t, [P.green[0], P.green[1], P.green[2]]);
        // vaga-lumes: luz real (acendem o entorno), andam em px inteiros a cada 100 ms e piscam
        const s = held(t, 100);
        flies.forEach((f, i) => {
          if ((s + Math.floor(f.ph * 40)) % 46 > 30) return;
          const tt = s * 0.1 * f.sp;
          const x = Math.round(f.x + Math.sin(tt * 0.7 + f.ph) * 9), y = Math.round(f.y + Math.sin(tt * 1.3 + f.ph * 2) * 3);
          glowAt(buf, x, y, i % 3 ? P.gold[4] : P.gold[5], P.gold[3], 0.4, 0.18);
        });
      },
    };
  },
};

// ---------------------------------------------------------------- 2. Fogueira

const fogueira: LobbySceneDef = {
  id: "fogueira",
  name: "Fogueira",
  make(W, H) {
    const b = new Px(W, H);
    const mask = new Uint8Array(W * H);
    const Yg = Math.round(H * GROUND);
    const fx = Math.round(W / 2), fy = Yg + Math.round((H - Yg) * 0.22);
    const R = Math.min(W * 0.5, H * 1.6);
    // luz da fogueira por px: tom de base na rampa, ganho (0 = não recebe) e qual rampa (0 = nenhuma)
    const litBase = new Float32Array(W * H);
    const gain = new Float32Array(W * H);
    const rampOf = new Uint8Array(W * H);
    const recv = (x: number, y: number, baseTone: number, g: number, ramp = 1, flat = 1) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = y * W + x;
      litBase[i] = baseTone;
      gain[i] = g * clamp(1 - Math.hypot(x - fx, (y - fy) * flat) / R) ** 1.6;
      rampOf[i] = ramp;
      mask[i] = 0;
    };
    sky(b, mask, P.night, 0.4, 3.2, Yg);
    const mr = Math.round(H * 0.05);
    moon(b, mask, Math.round(W * 0.14), Math.round(H * 0.17), mr, [P.violet[2], P.violet[3], P.gold[5]], { dx: -3, dy: -2, r: mr });
    ridge(b, mask, Yg - H * 0.12, H * 0.1, 0.009, 8, Yg, (_x, _y, d) => (d < 1 ? P.violet[1] : P.violet[0]));
    // linha de pinheiros densa; o lado voltado ao fogo recebe a luz
    spread(Math.round(W / 6), 4, 51, 0, W).forEach((cx, i) => {
      const h = Math.round(H * (0.18 + hash(i * 3.9) * 0.26));
      pine(b, mask, cx, Yg + 1, h, h * 0.3, 400 + i, (x, y, o) => {
        const face = o.dx * Math.sign(fx - cx);
        recv(x, y, o.tier > 0.8 ? 0 : 0.3, o.trunk ? 2.2 : face > 0 ? 1.6 + (face / Math.max(1, o.w)) * 2 : 0.5);
        return P.night[2];
      });
    });
    // chão de terra e capim baixo; plano, então a luz se espalha achatada
    for (let y = Yg; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = (y - Yg) / (H - Yg);
        recv(x, y, 0.5 + vnoise(x * 0.05 + Math.floor(y / 2) * 3.1, 9) * 0.8 - k * 0.6, 4.6, 1, 2.4);
      }
    // pedras em volta do fogo (cada uma do seu tamanho)
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const sx = Math.round(fx + Math.cos(a) * 10), sy = Math.round(fy + Math.sin(a) * 3);
      const sw = 2 + Math.round(hash(k * 3.3) * 1.4);
      for (let dy = -1; dy <= 0; dy++)
        for (let dx = 0; dx < sw; dx++) {
          const top = dy === -1;
          if (top && (dx === 0 || dx === sw - 1) && sw > 2) continue;
          recv(sx + dx - 1, sy + dy, top ? 1.2 : 0.4, sy < fy ? 3 : 4.2, 3, 2);
        }
    }
    // barraca (lona) à esquerda: o lado voltado ao fogo acende
    const tx = Math.round(Math.max(W * 0.22, H * 0.36)), th = Math.round(H * 0.2), tw = Math.round(th * 0.95), tb = Yg + 3;
    for (let y = tb - th; y < tb; y++) {
      const half = Math.round(((y - (tb - th)) / th) * tw);
      for (let dx = -half; dx <= half; dx++) {
        const door = y > tb - th * 0.62 && Math.abs(dx) <= Math.round(((y - (tb - th * 0.62)) / (th * 0.62)) * tw * 0.4);
        if (door) recv(tx + dx, y, 0, 1.2);
        else recv(tx + dx, y, dx > 0 ? 1.4 : 0.4, dx > 0 ? 5.5 : 1.4, 2);
      }
    }
    // toras para sentar e as do fogo
    const log = (x0: number, y0: number, len: number, top: number) => {
      for (let dx = 0; dx < len; dx++)
        for (let dy = 0; dy < 3; dy++)
          recv(x0 + dx, y0 + dy, dy === 0 ? 1.4 : dy === 1 ? 0.8 : 0.1, (top + (dx === len - 1 ? 1 : 0)) * (dy === 2 ? 0.4 : 1.3), 4, 1.6);
    };
    log(Math.round(W * 0.68), Yg + 4, Math.round(Math.max(10, W * 0.06)), 3);
    log(Math.round(W * 0.26), Yg + 9, Math.round(Math.max(8, W * 0.045)), 2.6);
    for (let dx = -7; dx <= 7; dx++) {
      recv(fx + dx, fy - 1 + (dx > 0 ? 0 : 1) * (Math.abs(dx) > 3 ? 1 : 0), 1, 3, 4);
      recv(fx + dx, fy, 0.4, 3, 4);
    }
    const RAMP: Record<number, Ramp> = {
      1: P.litOrange,
      2: [P.violet[0], P.violet[1], mixHex(P.violet[1], P.orange[1], 0.5), mixHex(P.violet[2], P.orange[2], 0.5), P.orange[3]],
      3: [P.night[2], P.night[3], P.litOrange[3], P.litOrange[4], P.orange[3]],
      4: [P.orange[0], P.litOrange[2], P.orange[1], P.litOrange[4], P.orange[2]],
    };
    const stars = makeStars(W, Yg * 0.75, Math.round((W * H) / 220), 9);
    const tufts = makeTufts(W, H, Yg + 2, Math.round(W / 10), 91).filter((f) => Math.abs(f.x - fx) > 14);
    const base = snapshot(b);
    const lit: number[] = [];
    for (let i = 0; i < W * H; i++) if (rampOf[i]) lit.push(i);
    const fh = Math.round(H * 0.15);
    return {
      frame(buf, t) {
        buf.d.set(base.d);
        drawStars(buf, mask, stars, t, [P.night[4], P.night[5], P.violet[4]]);
        // a luz tremula em passos de 120 ms
        const I = 0.88 + (hash(held(t, 120) * 1.7) - 0.5) * 0.22;
        for (const i of lit) {
          const x = i % W, y = (i / W) | 0;
          buf.set(x, y, tone(RAMP[rampOf[i]], litBase[i] + gain[i] * I, x, y, 2.5));
        }
        drawTufts(buf, tufts, t, [P.litOrange[1], P.litOrange[2], P.litOrange[3]]);
        // chamas: línguas por coluna, novas a cada 100 ms; núcleo claro embaixo, pontas vermelhas
        const fr = held(t, 100);
        const lean = windAt(t) > 1 ? 1 : 0;
        for (let c = -6; c <= 6; c++) {
          const hm = Math.round(fh * (1 - (c / 7.2) ** 2) * (0.6 + 0.4 * hash(c * 7.1 + fr * 13.3)));
          for (let k = 0; k < hm; k++) {
            const q = k / hm;
            const col = Math.abs(c) <= 2 && q < 0.45 ? P.gold[5] : q < 0.35 ? P.gold[4] : q < 0.6 ? P.gold[3] : q < 0.82 ? P.orange[2] : P.red[3];
            buf.set(fx + c + (q > 0.6 ? lean : 0), fy - 2 - k, col);
          }
        }
        // faíscas: sobem, desviam com o vento e esfriam
        for (let k = 0; k < 7; k++) {
          const per = 1300 + k * 170;
          const age = (t + k * 397) % per;
          const y = fy - fh - Math.floor(age / 55);
          if (y < Yg - H * 0.45) continue;
          const x = fx + Math.round(Math.sin(age / 260 + k) * 2 + (age / per) * (windAt(t) + 1) * 3) - 2;
          buf.set(x, y, age < per * 0.5 ? P.gold[4] : age < per * 0.8 ? P.orange[2] : P.red[2]);
        }
      },
    };
  },
};

// ---------------------------------------------------------------- 3. Mirante neon

const mirante: LobbySceneDef = {
  id: "mirante",
  name: "Mirante neon",
  make(W, H) {
    const b = new Px(W, H);
    const mask = new Uint8Array(W * H);
    const Yg = Math.round(H * GROUND);
    const Yh = Math.round(H * 0.6);
    sky(b, mask, P.sky, 0.2, 6.2, Yh + 3);
    moon(b, mask, Math.round(W * 0.1 + 6), Math.round(H * 0.15), Math.round(H * 0.045), [P.violet[2], P.violet[3], P.violet[4]]);
    // cidade: duas fileiras de prédios (a de trás enevoada), janelas acesas raras e coloridas
    const wins: { x: number; y: number; c: string; i: number }[] = [];
    const winCols = [P.pink[3], P.cyan[3], P.gold[4], P.orange[3], P.pink[2]];
    const city = (yBase: number, hMin: number, hMax: number, col: string, seed: number, winP: number) => {
      for (let x = -2, k = 0; x < W; k++) {
        const bw = 5 + Math.floor(hash(seed + k * 3.3) * 12);
        const tall = hash(seed + k * 5.1) > 0.86;
        const bh = Math.round(H * (hMin + hash(seed + k * 7.7) * (hMax - hMin)) * (tall ? 1.5 : 1));
        for (let y = yBase - bh; y < yBase; y++)
          for (let dx = 0; dx < bw; dx++) {
            b.set(x + dx, y, col);
            unmask(mask, W, x + dx, y);
          }
        if (tall) for (let y = yBase - bh - 4; y < yBase - bh; y++) b.set(x + (bw >> 1), y, col);
        for (let y = yBase - bh + 2; y < yBase - 1; y += 2)
          for (let dx = 1; dx < bw - 1; dx += 2) {
            const r = hash2(x + dx, y, seed);
            if (r < winP) wins.push({ x: x + dx, y, c: winCols[Math.floor(hash(r * 99) * 5)], i: wins.length });
            else if (r < winP * 2.2) b.set(x + dx, y, mixHex(col, P.sky[4], 0.5));
          }
        x += bw + (hash(seed + k * 1.3) > 0.7 ? 1 : 0);
      }
    };
    city(Yh, 0.08, 0.2, P.sky[2], 3, 0.05);
    city(Yh + 3, 0.05, 0.14, P.night[2], 17, 0.11);
    // cidade baixa entre o horizonte e o penhasco: ruas acesas sob a névoa rosa
    for (let y = Yh + 3; y < Yg; y++)
      for (let x = 0; x < W; x++) {
        const k = (y - Yh) / (Yg - Yh);
        b.set(x, y, tone([P.night[1], P.night[2], P.litPink[1], P.litPink[2]], 2.6 - k * 2.2, x, y));
        if ((y % 3 === 0 && hash2(x >> 1, y, 5) < 0.18) || (x % 7 === 0 && hash2(x, y >> 2, 6) < 0.3)) b.set(x, y, k < 0.5 ? P.pink[2] : P.litPink[3]);
        mask[y * W + x] = 0;
      }
    // lajes do platô: células irregulares (Worley), mais largas que altas (chão visto de cima, em perspectiva)
    const slab = (x: number, y: number) => {
      const v = y - Yg;
      const cw = 22, ch = 4 + v * 0.18;
      const gy = Math.floor(v / 7), gx = Math.floor((x + gy * 9) / cw);
      let d1 = 1e9, d2 = 1e9, id = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const cx = gx + i, cy = gy + j;
          const px = (cx + 0.15 + hash2(cx, cy, 2) * 0.7) * cw - cy * 9, py = (cy + 0.2 + hash2(cx, cy, 3) * 0.6) * 7;
          const d = Math.hypot((x - px) / cw, (v - py) / (ch * 0.9));
          if (d < d1) (d2 = d1), (d1 = d), (id = cx * 131 + cy);
          else if (d < d2) d2 = d;
        }
      return { edge: d2 - d1 < 0.09, tone: hash(id * 1.7), k: hash(id * 2.9) };
    };
    // penhasco: topo irregular, maior nas bordas; contraluz rosa na aresta, lua no lado esquerdo das faces
    const top = (x: number) => {
      const e = Math.max(0, 1 - Math.min(x, W - x) / (H * 0.55));
      return Math.round(Yg - 2 - fbm(x * 0.05, 21) * 5 - e * e * H * 0.32 - (fbm(x * 0.2, 22) > 0.62 ? 2 : 0));
    };
    for (let x = 0; x < W; x++) {
      const t0 = top(x), sl = top(x + 1) - top(x - 1);
      for (let y = t0; y < H; y++) {
        const d = y - t0;
        const crack = (x * 3 + y * 2 + Math.floor(vnoise(y * 0.2, x >> 3) * 9)) % 23 === 0 && d > 3 && y < Yg + 2;
        const cell = slab(x, y);
        let c: string;
        if (d === 0) c = sl > 0 ? P.litPink[5] : P.litPink[4];
        else if (d === 1) c = P.litPink[2];
        else if (crack || (y > Yg && cell.edge)) c = P.night[1];
        else if (y > Yg && slab(x, y - 1).edge) c = cell.k < 0.3 ? P.litPink[2] : P.night[4];
        else {
          const k = (y - Yg) / (H - Yg);
          const moonSide = sl < 0 && d < 6 ? 0.9 : 0;
          c = tone([P.night[1], P.night[2], P.night[3], P.night[4]], 2 + moonSide + (cell.tone - 0.5) * 0.9 - clamp(k) * 1.1 + (vnoise(x * 0.08 + y * 0.31, 3) - 0.5) * 0.5, x, y);
        }
        b.set(x, y, c);
        mask[y * W + x] = 0;
      }
    }
    // torre de rádio treliçada na rocha da direita
    const rx = W - Math.round(H * 0.18), rBase = top(rx), rTop = rBase - Math.round(H * 0.42);
    for (let y = rTop; y < rBase; y++) {
      const half = Math.round(((y - rTop) / (rBase - rTop)) * 3);
      b.set(rx - half, y, P.night[1]);
      b.set(rx + half, y, P.litPink[2]);
      if ((y - rTop) % 4 === 0) for (let dx = -half; dx <= half; dx++) b.set(rx + dx, y, P.night[1]);
      else if (half > 1) b.set(rx + (((y - rTop) % 4) - 2), y, P.night[1]);
      for (let dx = -half; dx <= half; dx++) unmask(mask, W, rx + dx, y);
    }
    const stars = makeStars(W, Yh * 0.55, Math.round((W * H) / 520), 13);
    const tufts = makeTufts(W, H, Yg + 3, Math.round(W / 18), 33);
    const beams = [
      { x: Math.round(W * 0.32), sp: 1, ph: 0 },
      { x: Math.round(W * 0.71), sp: -0.8, ph: 2.1 },
    ];
    const base = snapshot(b);
    return {
      frame(buf, t) {
        buf.d.set(base.d);
        drawStars(buf, mask, stars, t, [P.sky[4], P.violet[3], P.violet[4]]);
        // holofotes: cunha que sobe um passo no céu; o ângulo anda em degraus de 80 ms
        for (const bm of beams) {
          const a = -Math.PI / 2 + Math.sin(held(t, 80) * 0.012 * bm.sp + bm.ph) * 0.55;
          const ca = Math.cos(a), sa = Math.sin(a);
          for (let y = 0; y < Yh; y++)
            for (let x = 0; x < W; x++) {
              if (!mask[y * W + x]) continue;
              const vx = x - bm.x, vy = y - Yh;
              const along = vx * ca + vy * sa;
              if (along < 0) continue;
              const across = Math.abs(-vx * sa + vy * ca);
              const wdt = 1 + along * 0.05;
              if (across < wdt) buf.tint(x, y, P.violet[3], across < wdt * 0.45 ? 0.38 : 0.2);
            }
        }
        // janelas: algumas apagam e voltam a cada 2 s
        const s2 = held(t, 2000);
        for (const w of wins) if (hash(w.i * 3.1 + s2) > 0.08) buf.set(w.x, w.y, w.c);
        drawTufts(buf, tufts, t, [P.night[2], P.litPink[2], P.litPink[3]]);
        // luz da torre: acende 600 ms a cada 1,4 s, com o entorno
        if (t % 1400 < 600) glowAt(buf, rx, rTop - 1, P.red[5], P.red[3], 0.45, 0.2);
        else buf.set(rx, rTop - 1, P.red[1]);
      },
    };
  },
};

// ---------------------------------------------------------------- 4. Aurora na tundra

const aurora: LobbySceneDef = {
  id: "aurora",
  name: "Aurora na tundra",
  make(W, H) {
    const b = new Px(W, H);
    const mask = new Uint8Array(W * H);
    const Yg = Math.round(H * GROUND);
    const Yh = Math.round(H * 0.55);
    sky(b, mask, P.night, 0.3, 3.4, Yh);
    // serras: picos (cada um com sua altura e inclinação), face esquerda acesa pela aurora, neve no alto e em calhas
    const range = (n: number, hMin: number, hMax: number, seed: number, far: boolean, kMin = 0.55, kSpan = 0.5) => {
      const pk = spread(n, 30, seed, -40, W + 40).map((x, i) => ({ x, h: H * (hMin + hash(seed + i * 3.7) * (hMax - hMin)), k: kMin + hash(seed + i * 5.9) * kSpan }));
      for (let x = 0; x < W; x++) {
        let best = Infinity, own = pk[0];
        for (const q of pk) {
          const y = Yh - q.h + Math.abs(x - q.x) * q.k;
          if (y < best) (best = y), (own = q);
        }
        const t0 = Math.round(best + (vnoise(x * 0.35, seed) - 0.5) * 1.6);
        const lit = x < own.x;
        const snowLine = Yh - own.h * (far ? 0.45 : 0.25) + vnoise(x * 0.15, seed + 1) * 5;
        for (let y = Math.max(0, t0); y < Yh; y++) {
          const d = y - t0;
          const gully = hash2(Math.floor((x + (lit ? 1 : -1) * d * 0.9) / 3), 0, seed) > 0.62 && y < snowLine + 10;
          let c: string;
          if (y < snowLine || gully) c = d === 0 ? P.violet[4] : lit ? (d < 3 ? P.violet[3] : tone([P.violet[2], P.violet[3]], 0.75 - d * 0.02, x, y)) : P.violet[1];
          else c = lit ? tone([P.violet[0], P.violet[1]], 0.9 - (y - snowLine) * 0.04, x, y) : far ? P.violet[0] : P.night[3];
          if (!far && !lit && d > 1 && c === P.violet[1]) c = tone([P.night[3], P.violet[1]], 0.5, x, y);
          b.set(x, y, c);
          mask[y * W + x] = 0;
        }
      }
    };
    range(Math.max(4, Math.round(W / 70)), 0.2, 0.36, 41, true);
    range(Math.max(4, Math.round(W / 60)), 0.05, 0.11, 43, false, 0.16, 0.18);
    // o lago congelado é o que sobra entre a serra e a margem; o reflexo é desenhado por quadro
    const lakeMask = new Uint8Array(W * H);
    lakeMask.fill(1, Yh * W, Yg * W);
    // margem e chão de neve: cristas de vento (sastrugi) com lado aceso e lado na sombra
    const sn = [P.night[3], P.violet[1], P.violet[2], P.violet[3], P.violet[4]];
    for (let x = 0; x < W; x++) {
      const bank = Yg - Math.round(vnoise(x * 0.04, 8) * 3);
      for (let y = bank; y < H; y++) {
        lakeMask[y * W + x] = 0;
        mask[y * W + x] = 0;
        const k = (y - Yg) / (H - Yg);
        let f = 2.5 - k * 1.4;
        for (let j = 0; j < 4; j++) {
          if (vnoise(x * 0.025 + j * 3, 70 + j) < 0.5) continue;
          const ry = Yg + 5 + j * 9 + Math.round((vnoise(x * 0.03, 50 + j) - 0.5) * 10);
          if (y >= ry && y < ry + 2) f -= 1.1;
          else if (y === ry - 1) f += 0.8;
        }
        if (y === bank) f = 4;
        b.set(x, y, tone(sn, f, x, y));
        if (k < 0.35 && f > 2.4 && bayer(x, y) < 0.3) b.tint(x, y, P.green[3], 0.18);
      }
    }
    // pinheiros com neve, em dois grupos nas laterais
    [...spread(4, 6, 61, 0, W * 0.28), ...spread(3, 6, 67, W * 0.74, W)].forEach((cx, i) => {
      const h = Math.round(H * (0.2 + hash(i * 4.3 + 7) * 0.22));
      pine(b, mask, cx, Yg + 2 + (i % 2), h, h * 0.3, 500 + i, (x, y, o) => {
        if (x >= 0 && x < W) lakeMask[y * W + x] = 0;
        if (o.trunk) return P.night[1];
        if (o.tier < 0.22 && o.dx <= 0 && o.p > 0.1) return o.dx === -o.w ? P.violet[4] : P.violet[3];
        if (o.dx === -o.w && o.w > 0) return P.night[4];
        return o.tier > 0.8 ? P.night[1] : P.night[2];
      });
    });
    const stars = makeStars(W, Yh * 0.8, Math.round((W * H) / 240), 21);
    const flakes = Array.from({ length: Math.round(W / 6) }, (_, i) => ({ x: hash(i * 3.9 + 70) * W, y: hash(i * 5.1 + 70) * H, sp: 0.7 + hash(i * 2.2) * 0.8, ph: hash(i * 8.8) * 6, i }));
    const glints = Array.from({ length: Math.round(W / 14) }, (_, i) => ({ x: Math.floor(hash(i * 4.4 + 90) * W), y: Math.floor(Yg + 2 + hash(i * 6.6 + 90) * (H - Yg - 3)), i }));
    const AU = [
      [P.violet[1], P.pink[1], P.pink[2]],
      [P.cyan[1], P.cyan[2], P.cyan[3]],
      [P.green[1], P.green[2], P.green[3]],
    ];
    const LEVEL = [0, 0.35, 0.55, 0.8];
    const dim = rgbOf(P.night[1]);
    const base = snapshot(b);
    const yT = new Float32Array(W), yB = new Float32Array(W), A = new Float32Array(W);
    return {
      frame(buf, t) {
        buf.d.set(base.d);
        // aurora: cortina por coluna; a forma evolui em passos de 120 ms
        const tt = held(t, 120) * 0.12;
        for (let x = 0; x < W; x++) {
          yB[x] = H * 0.27 + (fbm(x * 0.008 + tt * 0.02, 3) - 0.5) * H * 0.22;
          yT[x] = yB[x] - H * (0.12 + 0.14 * vnoise(x * 0.015 - tt * 0.015, 5));
          A[x] = clamp((fbm(x * 0.012 + tt * 0.03, 9) - 0.2) * 2.4) * (0.55 + 0.45 * vnoise(x * 0.22 + tt * 0.25, 11));
        }
        for (let x = 0; x < W; x++) {
          if (A[x] <= 0) continue;
          for (let y = Math.max(0, Math.floor(yT[x])); y <= Math.ceil(yB[x]) + 1 && y < Yh; y++) {
            if (!mask[y * W + x]) continue;
            const p = clamp((y - yT[x]) / (yB[x] - yT[x]));
            const s = A[x] * p ** 1.4 * (y >= yB[x] - 1 ? 1.3 : 1);
            const lv = clamp(step(s * 3, x, y, 2), 0, 3);
            if (!lv) continue;
            buf.tint(x, y, AU[p > 0.72 ? 2 : p > 0.42 ? 1 : 0][lv - 1], LEVEL[lv]);
          }
        }
        drawStars(buf, mask, stars, t, [P.night[4], P.night[5], P.violet[4]]);
        // lago congelado: espelho do que está acima, mais escuro, com faixas de onda deslocadas 1 px
        const rip = held(t, 300);
        for (let y = Yh; y < Yg; y++) {
          const src = 2 * Yh - y - 1;
          const sh = (y + rip) % 5 === 0 ? 1 : 0;
          for (let x = 0; x < W; x++) {
            if (!lakeMask[y * W + x]) continue;
            const c = buf.get(Math.min(W - 1, x + sh), src);
            if (c) buf.set(x, y, y === Yh ? P.violet[1] : mixRGB(c, dim, 0.3));
          }
        }
        // brilhos na neve
        const g = held(t, 200);
        for (const s of glints) if (hash(s.i * 2.7 + g) > 0.86) buf.set(s.x, s.y, P.cyan[4]);
        // neve caindo, 1 px a cada passo, balançando com o vento
        const st = held(t, 90);
        for (const f of flakes) {
          const y = Math.floor((f.y + st * f.sp) % H);
          const x = Math.floor((f.x + st * 0.25 * (windAt(t) + 0.5) + Math.sin(st * 0.08 + f.ph) * 2) % W);
          buf.set(x, y, f.i % 4 ? P.violet[3] : P.violet[4]);
        }
      },
    };
  },
};

export const LOBBY_SCENES: readonly LobbySceneDef[] = [clareira, fogueira, mirante, aurora];

/** Cena da sala: sai do PIN, então todos na mesma sala veem a mesma e cada sala nova sorteia de novo. */
export function lobbySceneFor(room: string) {
  let h = 2166136261;
  for (const ch of room) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return LOBBY_SCENES[h % LOBBY_SCENES.length];
}
