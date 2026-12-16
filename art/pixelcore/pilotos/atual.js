// src/constants/games.ts
var games = [
  { id: "letters", title: "Sortear letras", description: "A letra certa para o desafio da vez.", color: "#6c5ce7" },
  { id: "weight", title: "Sortear peso", description: "Escolha um peso entre gramas e quilos.", color: "#00b894" },
  { id: "number", title: "Cofre", description: "Descubra o c\xF3digo antes dos outros e abra o cofre.", color: "#0984e3" },
  { id: "time", title: "Tempo certo", description: "Pare o cron\xF4metro no segundo exato.", color: "#fdcb6e" },
  { id: "impostor", title: "Impostor", description: "Descubra quem est\xE1 jogando um jogo duplo.", color: "#d63031" },
  { id: "password", title: "Mega senha", description: "D\xEA uma dica. Uma palavra. Acerte a senha!", color: "#e84393" },
  { id: "campo-minado", title: "Campo Minado", description: "Distribua bombas e tente sobreviver no campo.", color: "#2ecc71" },
  { id: "ordem", title: "Ordem silenciosa", description: "Joguem as cartas em ordem crescente sem falar.", color: "#a29bfe" },
  { id: "reflexo", title: "Reflexo", description: "Toque assim que o bife cair no pote do lobo.", color: "#ff6b6b" },
  { id: "proibidas", title: "Palavras proibidas", description: "Descreva a palavra sem dizer as proibidas, em sala.", color: "#ff9f43" },
  { id: "provavel", title: "Quem seria mais prov\xE1vel?", description: "Vote em quem da turma combina com a pergunta.", color: "#00cec9" },
  { id: "batata", title: "Batata quente", description: "Agite o celular e passe a bomba antes que ela exploda.", color: "#ff4d6d" },
  { id: "stop", title: "Stop", description: "Uma letra, v\xE1rias categorias: escreva antes do STOP!", color: "#e0243c" }
];

// src/lib/city-scene.ts
var SCENE_H = 180;
var GROUND_Y = 132;
var STREET_PAD = 36;
var LOT_GAP = 8;
var lotSpec = {
  letters: { kind: "biblioteca", w: 84, h: 78, sign: "BIBLIOTECA" },
  weight: { kind: "mercearia", w: 76, h: 92, sign: "PESO" },
  number: { kind: "banco", w: 86, h: 70, sign: "BANCO" },
  time: { kind: "torre", w: 46, h: 124, sign: "TEMPO" },
  impostor: { kind: "bar", w: 84, h: 88, sign: "BAR" },
  password: { kind: "tvs", w: 80, h: 88, sign: "TV" },
  "campo-minado": { kind: "terreno", w: 84, h: 52, sign: "PERIGO" },
  reflexo: null,
  batata: null,
  stop: null,
  proibidas: { kind: "boate", w: 86, h: 104, sign: "BOATE" },
  provavel: { kind: "mural", w: 50, h: 44, sign: "AVISOS" },
  ordem: { kind: "cassino", w: 108, h: 96, sign: "CASSINO" }
};
function layoutLots() {
  let x = STREET_PAD;
  const lots = games.flatMap((game) => {
    const spec = lotSpec[game.id];
    if (!spec) return [];
    const lot = { ...game, ...spec, x };
    x += spec.w + LOT_GAP;
    return [lot];
  });
  return { lots, worldW: x - LOT_GAP + STREET_PAD };
}

// src/components/games/city-draw.ts
var BG = "#0a0618";
var FAR_TILE = 320;
var MID_TILE = 420;
var STAR_TILE = 640;
var FONT = "8px Silkscreen, monospace";
var NEON = ["#ff2e93", "#14e4f5", "#ffe14a", "#a29bfe", "#00b894", "#ff9f43"];
var BILLBOARDS = ["VHS", "DISCO", "PIZZA", "ARCADE", "HOTEL", "RADIO"];
function rng(seed) {
  return () => {
    seed = seed + 1831565813 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift) => Math.round((pa >> shift & 255) * (1 - t) + (pb >> shift & 255) * t);
  return `#${[16, 8, 0].map((shift) => ch(shift).toString(16).padStart(2, "0")).join("")}`;
}
function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
function bitmap(ctx, rows, x, y, color) {
  ctx.fillStyle = color;
  rows.forEach((row, j) => [...row].forEach((c, i) => c === "#" && ctx.fillRect(x + i, y + j, 1, 1)));
}
function glow(ctx, color, blur, draw) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  const out = draw();
  ctx.restore();
  return out;
}
function skyline(width, seed, base, minH, maxH, lit, billboards) {
  const c = canvas(width, SCENE_H);
  const ctx = c.getContext("2d");
  const rnd = rng(seed);
  let x = -4;
  let board = 0;
  while (x < width) {
    const w = 18 + Math.floor(rnd() * 26);
    const h = minH + Math.floor(rnd() * (maxH - minH));
    const top = GROUND_Y - h;
    rect(ctx, x, top, w, h, base);
    rect(ctx, x, top, w, 1, mix(base, "#6b3cff", 0.25));
    if (rnd() < 0.35) {
      rect(ctx, x + w / 2, top - 8, 1, 8, base);
      if (billboards) rect(ctx, x + w / 2, top - 9, 1, 1, "#ff3b3b");
    }
    if (rnd() < 0.25) rect(ctx, x + 3, top - 5, 7, 5, base);
    for (let wy = top + 5; wy < GROUND_Y - 6; wy += 6)
      for (let wx = x + 3; wx < x + w - 3; wx += 4)
        if (rnd() < lit) rect(ctx, wx, wy, 2, 2, rnd() < 0.7 ? "rgba(255,207,106,.75)" : "rgba(20,228,245,.6)");
    if (billboards && w > 28 && rnd() < 0.45) {
      const text = BILLBOARDS[board++ % BILLBOARDS.length];
      const color = NEON[Math.floor(rnd() * NEON.length)];
      rect(ctx, x + 4, top - 2, 1, 2, "#0b0716");
      rect(ctx, x + w - 6, top - 2, 1, 2, "#0b0716");
      neonSign(ctx, text, x + w / 2, top - 13, color);
    }
    x += w + Math.floor(rnd() * 4);
  }
  return c;
}
function tower(ctx, rnd, lot, h = lot.h) {
  const { x, w, color } = lot;
  const top = GROUND_Y - h;
  rect(ctx, x, top, w, h, mix(color, BG, 0.84));
  rect(ctx, x + w - 4, top, 4, h, mix(color, BG, 0.92));
  rect(ctx, x - 2, top - 3, w + 4, 3, mix(color, BG, 0.65));
  rect(ctx, x - 2, top - 3, w + 4, 1, mix(color, "#ffffff", 0.1));
  if (rnd() < 0.55) {
    const tx = x + 6 + Math.floor(rnd() * (w - 24));
    rect(ctx, tx + 1, top - 6, 1, 3, "#1a1030");
    rect(ctx, tx + 8, top - 6, 1, 3, "#1a1030");
    rect(ctx, tx, top - 14, 10, 8, "#2a1a3a");
    rect(ctx, tx + 1, top - 16, 8, 2, "#2a1a3a");
    for (let i = 0; i < 3; i++) rect(ctx, tx, top - 12 + i * 3, 10, 1, "#1d1230");
  } else {
    const ax = x + w - 12;
    rect(ctx, ax, top - 14, 1, 11, "#2a1a3a");
    rect(ctx, ax - 3, top - 11, 7, 1, "#2a1a3a");
    rect(ctx, ax - 2, top - 8, 5, 1, "#2a1a3a");
    rect(ctx, ax, top - 15, 1, 1, "#ff3b3b");
  }
  const floors = [];
  for (let wy = top + 7; wy < GROUND_Y - 44; wy += 11) {
    floors.push(wy);
    for (let wx = x + 6; wx < x + w - 10; wx += 10) {
      const on = rnd() < 0.45;
      rect(ctx, wx, wy, 6, 7, on ? rnd() < 0.75 ? "#ffd27a" : mix(color, "#ffffff", 0.4) : "#0d0820");
      rect(ctx, wx, wy + 3, 6, 1, on ? "rgba(0,0,0,.25)" : "#1b1236");
      if (on && rnd() < 0.12) {
        rect(ctx, wx + 2, wy + 2, 2, 2, "#1a0f2a");
        rect(ctx, wx + 1, wy + 4, 4, 3, "#1a0f2a");
      }
      if (rnd() < 0.12) {
        rect(ctx, wx, wy + 8, 6, 3, "#3a2f55");
        rect(ctx, wx + 1, wy + 9, 4, 1, "#251c3c");
      }
    }
  }
  if (w >= 76 && rnd() < 0.5) {
    for (const wy of floors) {
      rect(ctx, x + 2, wy + 8, 18, 1, "#4a3a6e");
      rect(ctx, x + 2, wy + 5, 1, 3, "#4a3a6e");
      rect(ctx, x + 19, wy + 5, 1, 3, "#4a3a6e");
      for (let i = 0; i < 10; i++) rect(ctx, x + 6 + i, wy + 9 + i, 1, 1, "#3a2c55");
    }
  }
  if (rnd() < 0.5) {
    const gc = NEON[Math.floor(rnd() * NEON.length)];
    const gx = x + 3 + Math.floor(rnd() * 8);
    for (let i = 0; i < 9; i++) rect(ctx, gx + i, GROUND_Y - 40 + Math.round(Math.sin(i * 1.7) * 2), 1, 2, gc);
  }
}
function storefront(ctx, lot, doorAt = "right") {
  const { x, w, color } = lot;
  rect(ctx, x, GROUND_Y - 34, w - 4, 34, mix(color, BG, 0.9));
  const doorX = doorAt === "left" ? x + 5 : doorAt === "center" ? x + w / 2 - 7 : x + w - 18;
  rect(ctx, doorX, GROUND_Y - 22, 11, 22, "#07040f");
  rect(ctx, doorX + 8, GROUND_Y - 12, 1, 2, color);
  const winX = doorAt === "left" ? doorX + 15 : x + 5;
  const winW = doorAt === "center" ? doorX - x - 9 : w - 32;
  const win = (wx) => {
    rect(ctx, wx, GROUND_Y - 26, winW, 18, mix(color, BG, 0.7));
    rect(ctx, wx, GROUND_Y - 26, winW, 1, color);
  };
  win(winX);
  if (doorAt === "center") win(doorX + 15);
  return { winX, winW, doorX };
}
function textAt(ctx, text, x, cy) {
  ctx.font = FONT;
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(text);
  ctx.fillText(text, x, Math.round(cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2));
}
function neonSign(ctx, text, cx, y, color, box = true) {
  ctx.font = FONT;
  const tw = Math.ceil(ctx.measureText(text).width);
  const x = Math.round(cx - tw / 2);
  if (box) rect(ctx, x - 4, y - 3, tw + 8, 13, "#07040f");
  glow(ctx, color, 6, () => {
    if (box) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 3.5, y - 2.5, tw + 7, 12);
    }
    ctx.fillStyle = mix(color, "#ffffff", 0.55);
    textAt(ctx, text, x, y + 3.5);
  });
  return { x, w: tw };
}
var MURAL_PAPERS = [
  { x: 1, y: 1, w: 7, h: 8, color: "#f4efe0" },
  { x: 9, y: 1, w: 6, h: 5, color: "#ffe9a0" },
  { x: 16, y: 2, w: 7, h: 7, color: "#ffc2dd", torn: true },
  { x: 31, y: 1, w: 7, h: 6, color: "#bfefff" },
  { x: 1, y: 10, w: 6, h: 6, color: "#d8f5c0", torn: true },
  { x: 9, y: 7, w: 8, h: 9, color: "#f4efe0", tabs: true },
  { x: 19, y: 10, w: 6, h: 6, color: "#ffe9a0" }
];
function notice(ctx, px, py, paper, rnd) {
  const { w, h, color } = paper;
  rect(ctx, px + 1, py + 1, w, h, "rgba(0,0,0,.3)");
  rect(ctx, px, py, w, h, color);
  const body = paper.tabs ? h - 3 : h;
  for (let ly = py + 2; ly < py + body - 1; ly += 2) rect(ctx, px + 1, ly, Math.max(2, w - 2 - Math.floor(rnd() * 3)), 1, "#9a8f80");
  if (paper.tabs) {
    rect(ctx, px, py + h - 3, w, 1, "#c8bfae");
    for (let tx = px + 1; tx < px + w; tx += 2) rect(ctx, tx, py + h - 2, 1, 2, "#8a5a2e");
    rect(ctx, px + 4, py + h - 2, 2, 2, "#8a5a2e");
  }
  if (paper.torn) for (let i = 0; i < 3; i++) rect(ctx, px + w - 3 + i, py + h - 1 - i, 3 - i, 1 + i, "#8a5a2e");
  rect(ctx, px + Math.floor(w / 2), py + 1, 1, 1, ["#ff3b3b", "#14e4f5", "#ffe14a"][Math.floor(rnd() * 3)]);
}
function drawLot(ctx, sg, lot, rnd) {
  const { x, w, h, color, sign } = lot;
  const cx = x + w / 2;
  switch (lot.kind) {
    case "biblioteca": {
      const stone = "#2e2746";
      const light = "#4a4068";
      rect(ctx, x + 2, GROUND_Y - 62, w - 4, 62, stone);
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.moveTo(x - 1, GROUND_Y - 62);
      ctx.lineTo(cx, GROUND_Y - 77);
      ctx.lineTo(x + w + 1, GROUND_Y - 62);
      ctx.fill();
      ctx.fillStyle = stone;
      ctx.beginPath();
      ctx.moveTo(x + 7, GROUND_Y - 64);
      ctx.lineTo(cx, GROUND_Y - 73);
      ctx.lineTo(x + w - 7, GROUND_Y - 64);
      ctx.fill();
      rect(ctx, x - 1, GROUND_Y - 62, w + 2, 3, light);
      rect(ctx, x + 1, GROUND_Y - 46, w - 2, 2, light);
      [x + 6, x + 22, x + w - 26, x + w - 10].forEach((colX) => {
        rect(ctx, colX - 1, GROUND_Y - 44, 6, 2, light);
        rect(ctx, colX, GROUND_Y - 42, 4, 36, "#5a5080");
        rect(ctx, colX + 3, GROUND_Y - 42, 1, 36, "#3e3560");
        rect(ctx, colX - 1, GROUND_Y - 7, 6, 1, light);
      });
      [x + 11, x + w - 21].forEach((wx) => {
        rect(ctx, wx, GROUND_Y - 38, 10, 26, "#ffcf6a");
        for (let row = 0; row < 4; row++) {
          rect(ctx, wx, GROUND_Y - 31 + row * 6, 10, 1, "#5a3418");
          for (let bx = 0; bx < 10; bx += 2) rect(ctx, wx + bx, GROUND_Y - 36 + row * 6, 1, 5, NEON[Math.floor(rnd() * NEON.length)]);
        }
        rect(ctx, wx + 4, GROUND_Y - 38, 1, 26, "#5a3418");
      });
      rect(ctx, cx - 7, GROUND_Y - 26, 14, 20, "#140c08");
      circle(ctx, cx, GROUND_Y - 26, 7, "#140c08");
      rect(ctx, cx - 5, GROUND_Y - 24, 10, 18, "#3a2410");
      rect(ctx, cx, GROUND_Y - 24, 1, 18, "#1a0f08");
      rect(ctx, x, GROUND_Y - 6, w, 2, light);
      rect(ctx, x + 2, GROUND_Y - 4, w - 4, 2, "#3e3560");
      rect(ctx, x + 4, GROUND_Y - 2, w - 8, 2, light);
      neonSign(sg, sign, cx, GROUND_Y - 56, color);
      break;
    }
    case "mercearia": {
      tower(ctx, rnd, lot);
      storefront(ctx, lot, "center");
      for (let i = 0; i < w - 2; i += 6) rect(ctx, x + 1 + i, GROUND_Y - 40, 6, 6, i % 12 ? "#f0e6ff" : color);
      for (let i = 0; i < w - 2; i += 6) rect(ctx, x + 2 + i, GROUND_Y - 34, 4, 2, i % 12 ? "#f0e6ff" : color);
      [x + 4, x + w - 18].forEach((bx) => {
        rect(ctx, bx, GROUND_Y - 7, 12, 7, "#6b4226");
        for (let i = 0; i < 4; i++) rect(ctx, bx + 1 + i * 3, GROUND_Y - 9, 2, 2, ["#ff6b6b", "#ff9f43", "#2ecc71", "#ffe14a"][i]);
      });
      const s = neonSign(sg, sign, cx + 5, GROUND_Y - 54, color);
      glow(sg, color, 5, () => {
        rect(sg, s.x - 15, GROUND_Y - 52, 7, 1, color);
        rect(sg, s.x - 12, GROUND_Y - 55, 1, 7, color);
        rect(sg, s.x - 15, GROUND_Y - 51, 2, 2, color);
        rect(sg, s.x - 10, GROUND_Y - 51, 2, 2, color);
      });
      break;
    }
    case "banco": {
      rect(ctx, x, GROUND_Y - 44, w - 4, 44, "#4f4c66");
      rect(ctx, x - 2, GROUND_Y - 48, w, 4, "#8f8ba8");
      rect(ctx, x + 4, GROUND_Y - 52, w - 12, 4, "#b8b4cf");
      rect(ctx, x + 12, GROUND_Y - 56, w - 28, 4, "#b8b4cf");
      rect(ctx, x + 20, GROUND_Y - 60, w - 44, 4, "#b8b4cf");
      for (let i = 0; i < 4; i++) {
        const colX = x + 4 + i * ((w - 18) / 3);
        rect(ctx, colX, GROUND_Y - 44, 5, 38, "#d9d6ea");
        rect(ctx, colX - 1, GROUND_Y - 7, 7, 3, "#b8b4cf");
      }
      rect(ctx, x - 2, GROUND_Y - 4, w, 4, "#8f8ba8");
      [x + 12, x + 35].forEach((wx) => {
        rect(ctx, wx - 1, GROUND_Y - 36, 12, 22, "#b8b4cf");
        rect(ctx, wx, GROUND_Y - 35, 10, 20, "#07040f");
        rect(ctx, wx + 4, GROUND_Y - 35, 2, 20, "#2a2840");
      });
      rect(ctx, x + 56, GROUND_Y - 26, 13, 26, "#b8b4cf");
      rect(ctx, x + 57, GROUND_Y - 25, 11, 25, "#07040f");
      rect(ctx, x + 66, GROUND_Y - 13, 1, 2, "#ffd84a");
      neonSign(sg, sign, cx - 2, GROUND_Y - 66, "#ffd84a");
      break;
    }
    case "torre": {
      const bodyX = x + 8;
      rect(ctx, bodyX, GROUND_Y - 100, 30, 100, "#2c2238");
      rect(ctx, bodyX + 27, GROUND_Y - 100, 3, 100, "#211a2c");
      for (let y = GROUND_Y - 96; y < GROUND_Y; y += 6) rect(ctx, bodyX, y, 27, 1, "#241c30");
      rect(ctx, x + 4, GROUND_Y - 106, 38, 32, "#3a2e4a");
      rect(ctx, x + 4, GROUND_Y - 106, 38, 2, "#4e4064");
      rect(ctx, x + 4, GROUND_Y - 76, 38, 2, "#4e4064");
      ctx.fillStyle = "#1c1430";
      ctx.beginPath();
      ctx.moveTo(x + 2, GROUND_Y - 106);
      ctx.lineTo(cx, GROUND_Y - 124);
      ctx.lineTo(x + w - 2, GROUND_Y - 106);
      ctx.fill();
      rect(ctx, cx, GROUND_Y - 128, 1, 4, "#4e4064");
      glow(ctx, "#fff0c8", 8, () => circle(ctx, cx, GROUND_Y - 90, 13, "#d4af37"));
      circle(ctx, cx, GROUND_Y - 90, 11, "#fff3d6");
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        rect(ctx, Math.round(cx + Math.sin(a) * 9), Math.round(GROUND_Y - 90 - Math.cos(a) * 9), 1, 1, "#2a1a40");
      }
      ;
      [GROUND_Y - 66, GROUND_Y - 48].forEach((wy) => rect(ctx, cx - 1, wy, 3, 7, "#ffcf6a"));
      rect(ctx, cx - 5, GROUND_Y - 16, 10, 16, "#140c08");
      circle(ctx, cx, GROUND_Y - 16, 5, "#140c08");
      rect(ctx, cx - 3, GROUND_Y - 14, 6, 14, "#3a2410");
      neonSign(sg, sign, cx, GROUND_Y - 34, color);
      break;
    }
    case "bar": {
      const barW = 62;
      tower(ctx, rnd, { ...lot, w: barW });
      rect(ctx, x, GROUND_Y - 34, barW - 4, 34, mix(color, BG, 0.9));
      rect(ctx, x + 5, GROUND_Y - 26, 26, 14, "#2a0a10");
      rect(ctx, x + 5, GROUND_Y - 26, 26, 1, color);
      for (let i = 0; i < 4; i++) rect(ctx, x + 8 + i * 6, GROUND_Y - 16, 2, 4, ["#5a2a10", "#2c5a40", "#5a2a10", "#7a1a2a"][i]);
      rect(ctx, x + barW - 22, GROUND_Y - 22, 12, 22, "#120408");
      circle(ctx, x + barW - 16, GROUND_Y - 17, 3, "#ffcf6a");
      const wx = x + barW;
      rect(ctx, wx, GROUND_Y - h, w - barW, h, "#120a1c");
      for (let y = GROUND_Y - h; y < GROUND_Y; y += 4)
        for (let bx = wx + (y / 4 % 2 ? 0 : 3); bx < x + w; bx += 6) rect(ctx, bx, y, 5, 3, "#1c0f26");
      const spill = ctx.createRadialGradient(wx + 6, GROUND_Y - 34, 0, wx + 6, GROUND_Y - 34, 32);
      spill.addColorStop(0, "rgba(214,48,49,.28)");
      spill.addColorStop(1, "rgba(214,48,49,0)");
      ctx.fillStyle = spill;
      ctx.fillRect(wx, GROUND_Y - 70, w - barW, 70);
      rect(ctx, x + w - 10, GROUND_Y - 12, 8, 12, "#2a1a3a");
      rect(ctx, x + w - 11, GROUND_Y - 13, 10, 1, "#3a2a4a");
      neonSign(sg, sign, x + 22, GROUND_Y - 44, color);
      break;
    }
    case "tvs": {
      tower(ctx, rnd, lot);
      rect(ctx, x, GROUND_Y - 34, w - 4, 34, mix(color, BG, 0.9));
      rect(ctx, x + 4, GROUND_Y - 30, w - 12, 24, "#07040f");
      rect(ctx, x + 4, GROUND_Y - 30, w - 12, 1, color);
      for (let i = 0; i < 4; i++) {
        const tx = x + 7 + i * 16;
        rect(ctx, tx, GROUND_Y - 25, 14, 12, "#3a2c55");
        rect(ctx, tx + 4, GROUND_Y - 13, 6, 2, "#3a2c55");
      }
      rect(ctx, x + w - 14, GROUND_Y - 6, 8, 6, "#07040f");
      neonSign(sg, sign, cx, GROUND_Y - 47, color);
      break;
    }
    case "terreno": {
      rect(ctx, x, GROUND_Y - 6, w, 6, "#1a1030");
      [x + 10, x + 30, x + 56].forEach((mx) => rect(ctx, mx, GROUND_Y - 7, 8, 2, "#2a1a3a"));
      rect(ctx, x + 42, GROUND_Y - 9, 3, 2, "#ff3b3b");
      for (let fx = x; fx <= x + w; fx += 14) rect(ctx, fx, GROUND_Y - 28, 2, 28, "#4a3a6e");
      rect(ctx, x, GROUND_Y - 28, w + 2, 1, "#4a3a6e");
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, GROUND_Y - 28, w + 2, 28);
      ctx.clip();
      ctx.strokeStyle = "rgba(122,104,170,.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let d = -28; d < w; d += 4) {
        ctx.moveTo(x + d + 0.5, GROUND_Y);
        ctx.lineTo(x + d + 28.5, GROUND_Y - 28);
        ctx.moveTo(x + d + 28.5, GROUND_Y);
        ctx.lineTo(x + d + 0.5, GROUND_Y - 28);
      }
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#ffe14a";
      ctx.beginPath();
      ctx.moveTo(cx, GROUND_Y - 24);
      ctx.lineTo(cx + 8, GROUND_Y - 10);
      ctx.lineTo(cx - 8, GROUND_Y - 10);
      ctx.fill();
      rect(ctx, cx, GROUND_Y - 20, 1, 5, "#000");
      rect(ctx, cx, GROUND_Y - 13, 1, 1, "#000");
      neonSign(sg, sign, cx, GROUND_Y - 44, color);
      break;
    }
    case "boate": {
      tower(ctx, rnd, lot);
      rect(ctx, x, GROUND_Y - 34, w - 4, 34, "#16061e");
      rect(ctx, x + w / 2 - 13, GROUND_Y - 24, 22, 24, "#05020a");
      rect(ctx, x + w / 2 - 13, GROUND_Y - 25, 22, 1, "#ff2e93");
      [x + 10, x + w - 16].forEach((px) => {
        rect(ctx, px, GROUND_Y - 9, 1, 9, "#d4af37");
        rect(ctx, px - 1, GROUND_Y - 10, 3, 1, "#d4af37");
      });
      ctx.strokeStyle = "#b3123b";
      ctx.beginPath();
      ctx.moveTo(x + 10.5, GROUND_Y - 8.5);
      ctx.quadraticCurveTo(x + w / 2 - 17, GROUND_Y - 3, x + w / 2 - 14.5, GROUND_Y - 8.5);
      ctx.stroke();
      rect(ctx, x + 12, GROUND_Y - 98, w - 28, 44, "#07040f");
      neonSign(sg, sign, cx - 2, GROUND_Y - 46, color);
      break;
    }
    case "mural": {
      const bx = x + 5;
      const by = GROUND_Y - 26;
      const bw = w - 10;
      rect(ctx, x + 8, GROUND_Y - 26, 1, 26, "#3a2414");
      rect(ctx, x + w - 9, GROUND_Y - 26, 1, 26, "#3a2414");
      rect(ctx, x + 3, GROUND_Y - 29, w - 6, 2, "#2a1a3a");
      rect(ctx, x + 4, GROUND_Y - 27, w - 8, 19, "#5a3a1e");
      rect(ctx, bx, by, bw, 17, "#8a5a2e");
      for (let i = 0; i < 24; i++) rect(ctx, bx + Math.floor(rnd() * bw), by + Math.floor(rnd() * 17), 1, 1, "#6e4524");
      MURAL_PAPERS.forEach((paper) => notice(ctx, bx + paper.x, by + paper.y, paper, rnd));
      rect(ctx, bx + 33, by + 10, 3, 2, "#f4efe0");
      rect(ctx, bx + 34, by + 10, 1, 1, "#ff3b3b");
      neonSign(sg, sign, cx, GROUND_Y - 39, color);
      break;
    }
    case "cassino":
      cassinoStatic(ctx, sg, lot);
      break;
  }
}
var CAS = {
  night: ["#05030c", "#080514", "#120c26", "#241a44", "#3d2f6f", "#63559b", "#9a8cc8"],
  gold: ["#2a1a04", "#8b6e20", "#ddb93b", "#f6d746", "#ffea82", "#fff6c0"],
  red: ["#2a0610", "#780f29", "#c22045", "#ef4263", "#ff8191", "#ffc0c8"],
  green: ["#032a22", "#056d58", "#00b894", "#75dbbd", "#b8ffe8"],
  blue: ["#040824", "#0c217a", "#234acb", "#5b89ff", "#c4d6ff"],
  orange: ["#3a1a06", "#965822", "#ff9f43", "#ffc082", "#ffe0b8"]
};
var CAS_ROOF = 42;
var CAS_WHEEL = { dy: 70, r: 24 };
var CAS_BOARD = { top: 77, h: 17 };
var CAS_STRIP = { top: 40, h: 9 };
var LED_FONT = {
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."]
};
var ICON_STAR = ["..#..", ".###.", "#####", ".###.", ".#.#."];
var ICON_DOLLAR = [".###.", "#.#..", ".###.", "..#.#", ".###."];
var LIGHT_DIR = [-0.6, -0.8];
var casLeds = (() => {
  const text = "CASSINO";
  const out = [];
  [...text].forEach(
    (ch, i) => LED_FONT[ch].forEach(
      (row, j) => [...row].forEach((c, k) => out.push({ x: 3 + i * 12 + k * 2, y: 2 + j * 2, on: c === "#", col: i * 5 + k }))
    )
  );
  return { leds: out, w: 3 * 2 + text.length * 12 - 3, cols: text.length * 5 };
})();
function cassinoStatic(ctx, sg, lot) {
  const { x, w } = lot;
  const cx = Math.round(x + w / 2);
  const { night, gold, red, blue, orange } = CAS;
  rect(ctx, x + 2, GROUND_Y - CAS_ROOF, w - 4, CAS_ROOF, night[3]);
  rect(ctx, x + 2, GROUND_Y - CAS_STRIP.top + CAS_STRIP.h, w - 4, 2, night[5]);
  rect(ctx, x + 2, GROUND_Y - CAS_STRIP.top + CAS_STRIP.h + 2, w - 4, 3, night[4]);
  rect(ctx, x + w - 6, GROUND_Y - CAS_ROOF, 4, CAS_ROOF, night[2]);
  rect(ctx, x, GROUND_Y - CAS_ROOF - 3, w, 3, night[4]);
  rect(ctx, x, GROUND_Y - CAS_ROOF - 3, w, 1, night[6]);
  for (const px of [x + 2, x + w - 6]) {
    rect(ctx, px, GROUND_Y - 30, 4, 30, gold[1]);
    rect(ctx, px, GROUND_Y - 30, 1, 30, gold[3]);
  }
  rect(ctx, cx - 12, GROUND_Y - 26, 24, 26, gold[2]);
  rect(ctx, cx - 12, GROUND_Y - 26, 24, 1, gold[4]);
  rect(ctx, cx - 10, GROUND_Y - 24, 9, 24, orange[1]);
  rect(ctx, cx + 1, GROUND_Y - 24, 9, 24, orange[1]);
  rect(ctx, cx - 10, GROUND_Y - 24, 9, 10, orange[2]);
  rect(ctx, cx + 1, GROUND_Y - 24, 9, 10, orange[2]);
  rect(ctx, cx - 3, GROUND_Y - 13, 1, 3, gold[5]);
  rect(ctx, cx + 2, GROUND_Y - 13, 1, 3, gold[5]);
  rect(ctx, cx - 14, GROUND_Y - 2, 28, 2, red[2]);
  rect(ctx, cx - 14, GROUND_Y - 2, 28, 1, red[3]);
  for (const vx of [x + 10, x + w - 34]) {
    rect(ctx, vx, GROUND_Y - 25, 24, 16, red[1]);
    rect(ctx, vx, GROUND_Y - 25, 24, 1, gold[2]);
    rect(ctx, vx, GROUND_Y - 10, 24, 1, gold[1]);
    for (let m = 0; m < 3; m++) {
      const mx = vx + 2 + m * 8;
      rect(ctx, mx, GROUND_Y - 20, 6, 10, night[1]);
      rect(ctx, mx + 1, GROUND_Y - 19, 4, 3, m === 1 ? gold[4] : red[4]);
    }
  }
  const sy = GROUND_Y - CAS_STRIP.top;
  rect(ctx, x + 1, sy, w - 2, CAS_STRIP.h, blue[1]);
  rect(ctx, x + 1, sy, w - 2, 1, blue[3]);
  rect(ctx, x + 1, sy + CAS_STRIP.h - 1, w - 2, 1, blue[2]);
  const wy = GROUND_Y - CAS_WHEEL.dy;
  rect(ctx, cx - 7, GROUND_Y - CAS_ROOF - 5, 14, 2, night[4]);
  rect(ctx, cx - 7, GROUND_Y - CAS_ROOF - 5, 14, 1, night[6]);
  for (let py = -CAS_WHEEL.r - 1; py <= CAS_WHEEL.r; py++)
    for (let px = -CAS_WHEEL.r - 1; px <= CAS_WHEEL.r; px++) {
      const d = Math.hypot(px + 0.5, py + 0.5);
      if (d > CAS_WHEEL.r + 1 || d <= 20) continue;
      if (d > CAS_WHEEL.r) {
        rect(ctx, cx + px, wy + py, 1, 1, night[0]);
        continue;
      }
      const lit = (px + 0.5) / d * LIGHT_DIR[0] + (py + 0.5) / d * LIGHT_DIR[1];
      const tone = lit > 0.55 ? gold[4] : lit > 0.1 ? gold[3] : lit > -0.45 ? gold[2] : gold[1];
      rect(ctx, cx + px, wy + py, 1, 1, d > 21 ? tone : gold[0]);
    }
  const bx = cx - Math.floor(casLeds.w / 2);
  const by = GROUND_Y - CAS_BOARD.top;
  rect(ctx, bx - 2, by, casLeds.w + 4, CAS_BOARD.h, night[0]);
  rect(ctx, bx - 2, by, casLeds.w + 4, 1, gold[3]);
  rect(ctx, bx - 2, by + CAS_BOARD.h - 1, casLeds.w + 4, 1, gold[1]);
  rect(ctx, bx - 2, by, 1, CAS_BOARD.h, gold[2]);
  rect(ctx, bx + casLeds.w + 1, by, 1, CAS_BOARD.h, gold[1]);
  for (const led of casLeds.leds) rect(ctx, bx + led.x - 2, by + led.y, 1, 1, gold[0]);
  for (const led of casLeds.leds)
    if (led.on) {
      rect(sg, bx + led.x - 2, by + led.y, 2, 2, gold[4]);
      rect(sg, bx + led.x - 1, by + led.y + 1, 1, 1, gold[3]);
    }
  for (const hx of [x + 8, x + w - 13]) {
    rect(ctx, hx, GROUND_Y - CAS_ROOF - 6, 5, 3, night[5]);
    rect(ctx, hx + 1, GROUND_Y - CAS_ROOF - 7, 3, 1, CAS.blue[4]);
  }
}
function cassinoDynamic(ctx, sx, w, t, animate) {
  const { night, gold, red, green, blue } = CAS;
  const cx = Math.round(sx + w / 2);
  const wy = GROUND_Y - CAS_WHEEL.dy;
  const boardTop = GROUND_Y - CAS_BOARD.top;
  const boardBottom = boardTop + CAS_BOARD.h;
  const step = animate ? Math.floor(t / 140) : 0;
  const rot = step / 32 * Math.PI * 2;
  const POCKETS = 16;
  for (let py = -20; py <= 20; py++) {
    const y = wy + py;
    if (y >= boardTop && y < boardBottom) continue;
    for (let px = -20; px <= 20; px++) {
      const d = Math.hypot(px + 0.5, py + 0.5);
      if (d > 20) continue;
      const ang = Math.atan2(py + 0.5, px + 0.5) + rot;
      const slot = Math.floor((ang / (Math.PI * 2) % 1 + 1) % 1 * POCKETS);
      let c;
      if (d > 14) c = slot === 0 ? green[2] : slot % 2 ? red[2] : night[1];
      else if (d > 13) c = gold[1];
      else if (d <= 2.5) c = gold[4];
      else c = slot % 4 === 0 ? gold[3] : CAS.orange[1];
      rect(ctx, cx + px, y, 1, 1, c);
    }
  }
  const ba = -rot * 1.5 - Math.PI / 2;
  const bxp = Math.round(cx + Math.cos(ba) * 17 - 1);
  const byp = Math.round(wy + Math.sin(ba) * 17 - 1);
  if (byp + 2 <= boardTop || byp >= boardBottom) rect(ctx, bxp, byp, 2, 2, gold[5]);
  const sy = GROUND_Y - CAS_STRIP.top + 2;
  const phase = animate ? Math.floor(t / 500) % 2 : 0;
  const n = Math.floor((w - 6) / 9);
  const x0 = Math.round(sx + (w - (n * 9 - 4)) / 2);
  for (let i = 0; i < n; i++) {
    const star = i % 2 === 0;
    const on = star ? phase === 0 : phase === 1;
    bitmap(ctx, star ? ICON_STAR : ICON_DOLLAR, x0 + i * 9, sy, on ? star ? gold[4] : green[3] : blue[2]);
  }
  if (animate) {
    const sweep = Math.floor(t % 3200 / 40) - 4;
    if (sweep >= 0 && sweep < casLeds.cols) {
      const bx = cx - Math.floor(casLeds.w / 2);
      for (const led of casLeds.leds) if (led.on && led.col === sweep) rect(ctx, bx + led.x - 2, boardTop + led.y, 2, 2, gold[5]);
    }
  }
}
function cassinoBeams(ctx, sx, w, t, animate) {
  const base = GROUND_Y - CAS_ROOF - 7;
  [
    { x: sx + 10.5, side: -1 },
    { x: sx + w - 10.5, side: 1 }
  ].forEach(({ x, side }, i) => {
    const a = side * (0.32 + (animate ? Math.sin(t * 7e-4 + i * Math.PI) * 0.22 : 0));
    const len = 140;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    [
      [0, 0.45, 0.2],
      [0.45, 0.75, 0.12],
      [0.75, 1, 0.06]
    ].forEach(([f0, f1, alpha]) => {
      const w0 = 1.5 + f0 * 10;
      const w1 = 1.5 + f1 * 10;
      ctx.fillStyle = `rgba(196,214,255,${alpha})`;
      ctx.beginPath();
      ctx.moveTo(x + dx * len * f0 - dy * w0, base + dy * len * f0 + dx * w0);
      ctx.lineTo(x + dx * len * f1 - dy * w1, base + dy * len * f1 + dx * w1);
      ctx.lineTo(x + dx * len * f1 + dy * w1, base + dy * len * f1 - dx * w1);
      ctx.lineTo(x + dx * len * f0 + dy * w0, base + dy * len * f0 - dx * w0);
      ctx.fill();
    });
  });
}
function buildLayers(lots, worldW) {
  const world = canvas(worldW, SCENE_H);
  const signs = canvas(worldW, SCENE_H);
  const ctx = world.getContext("2d");
  const sg = signs.getContext("2d");
  rect(ctx, 0, GROUND_Y, worldW, 14, "#241a44");
  rect(ctx, 0, GROUND_Y, worldW, 1, "#3a2c6a");
  for (let x = 0; x < worldW; x += 12) rect(ctx, x, GROUND_Y + 1, 1, 13, "#1a1233");
  rect(ctx, 0, GROUND_Y + 14, worldW, 2, "#4a3a85");
  rect(ctx, 0, GROUND_Y + 16, worldW, SCENE_H - GROUND_Y - 16, "#0e0820");
  for (let x = 4; x < worldW; x += 22) rect(ctx, x, GROUND_Y + 31, 10, 1, "rgba(255,225,74,.55)");
  const rnd = rng(80);
  for (let x = 30; x < worldW; x += 90 + Math.floor(rnd() * 80)) {
    ctx.fillStyle = "rgba(80,60,140,.25)";
    ctx.beginPath();
    ctx.ellipse(x, GROUND_Y + 24 + Math.floor(rnd() * 16), 14 + rnd() * 10, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const manholes = [];
  for (let x = 140; x < worldW - 40; x += 260) {
    manholes.push(x);
    rect(ctx, x - 5, GROUND_Y + 37, 11, 2, "#1d1433");
    rect(ctx, x - 4, GROUND_Y + 37, 1, 2, "#3a2c55");
    rect(ctx, x + 1, GROUND_Y + 37, 1, 2, "#3a2c55");
  }
  lots.forEach((lot) => drawLot(ctx, sg, lot, rnd));
  const stars = Array.from({ length: 70 }, () => ({ x: rnd() * STAR_TILE, y: rnd() * 100, big: rnd() < 0.12, phase: rnd() * 6 }));
  return {
    far: skyline(FAR_TILE, 3, "#120a26", 30, 78, 0.06, false),
    mid: skyline(MID_TILE, 7, "#1c1038", 40, 96, 0.16, true),
    world,
    signs,
    worldW,
    stars,
    manholes
  };
}
function tiled(ctx, tile, offset, viewW) {
  const start = -((offset % tile.width + tile.width) % tile.width);
  for (let x = Math.round(start); x < viewW; x += tile.width) ctx.drawImage(tile, x, 0);
}
function signAlpha(i, t) {
  if (i % 3 !== 1) return 1;
  const phase = (t + i * 1700) % (4200 + i * 600);
  return phase < 260 ? Math.floor(phase / 45) % 2 ? 0.2 : 1 : 1;
}
function drawFrame(ctx, layers, lots, cam, viewW, t, animate) {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, "#04020c");
  sky.addColorStop(0.5, "#140832");
  sky.addColorStop(0.85, "#3b1150");
  sky.addColorStop(1, "#6a1a5a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewW, GROUND_Y);
  const starOff = (cam * 0.04 % STAR_TILE + STAR_TILE) % STAR_TILE;
  for (const s of layers.stars) {
    const x = Math.round(s.x - starOff + (s.x - starOff < -2 ? STAR_TILE : 0));
    if (x > viewW) continue;
    const a = animate ? 0.45 + 0.55 * Math.abs(Math.sin(t / 900 + s.phase)) : 0.8;
    rect(ctx, x, s.y, s.big ? 2 : 1, s.big ? 2 : 1, `rgba(255,240,220,${a.toFixed(2)})`);
  }
  const mx = Math.round(viewW * 0.78 - cam * 0.03);
  glow(ctx, "#ffd9f0", 14, () => circle(ctx, mx, 28, 10, "#ffe9d0"));
  rect(ctx, mx - 4, 24, 3, 3, "#f0d0b8");
  rect(ctx, mx + 2, 31, 2, 2, "#f0d0b8");
  drawSearchlights(ctx, cam, viewW, animate ? t : 0);
  tiled(ctx, layers.far, cam * 0.2, viewW);
  fog(ctx, viewW, GROUND_Y - 44, 44, 0.14);
  tiled(ctx, layers.mid, cam * 0.5, viewW);
  fog(ctx, viewW, GROUND_Y - 18, 18, 0.1);
  const ox = -Math.round(cam);
  lots.forEach((lot) => {
    const sx = lot.x + ox;
    if (lot.kind === "cassino" && sx < viewW + 120 && sx + lot.w > -120) cassinoBeams(ctx, sx, lot.w, t, animate);
  });
  ctx.drawImage(layers.world, ox, 0);
  lots.forEach((lot, i) => {
    const sx = lot.x + ox;
    if (sx > viewW || sx + lot.w < -12) return;
    ctx.globalAlpha = animate ? signAlpha(i, t) : 1;
    ctx.drawImage(layers.signs, lot.x - 12, 0, lot.w + 24, GROUND_Y, sx - 12, 0, lot.w + 24, GROUND_Y);
    const refl = ctx.createLinearGradient(0, GROUND_Y + 16, 0, SCENE_H);
    refl.addColorStop(0, lot.color + "48");
    refl.addColorStop(1, lot.color + "00");
    ctx.fillStyle = refl;
    ctx.fillRect(Math.round(sx + lot.w * 0.25), GROUND_Y + 16, Math.round(lot.w * 0.5), SCENE_H - GROUND_Y - 16);
    ctx.globalAlpha = 1;
    drawDynamic(ctx, lot, sx, t, animate);
  });
  people(ctx, lots, cam, viewW, layers.worldW, t, animate);
  if (animate) {
    layers.manholes.forEach((wx) => steam(ctx, wx + ox, GROUND_Y + 37, t, wx));
    drawCars(ctx, cam, layers.worldW, t);
  }
  if (animate) rain(ctx, viewW, t);
}
function fog(ctx, viewW, y, h, alpha) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(255,46,147,0)");
  g.addColorStop(1, `rgba(255,46,147,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, y, viewW, h);
}
function drawSearchlights(ctx, cam, viewW, t) {
  ;
  [
    { at: 0.25, speed: 45e-5, phase: 0 },
    { at: 0.7, speed: 35e-5, phase: 2 }
  ].forEach((s) => {
    const bx = viewW * s.at - cam * 0.15;
    const span = viewW * 1.3;
    const x = (bx % span + span) % span - viewW * 0.15;
    const a = Math.sin(t * s.speed + s.phase) * 0.45;
    const len = 150;
    const tipX = x + Math.sin(a) * len;
    const tipY = GROUND_Y - 40 - Math.cos(a) * len;
    const beam = ctx.createLinearGradient(x, GROUND_Y - 40, tipX, tipY);
    beam.addColorStop(0, "rgba(180,220,255,.16)");
    beam.addColorStop(1, "rgba(180,220,255,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - 1, GROUND_Y - 40);
    ctx.lineTo(tipX - 9 * Math.cos(a), tipY - 9 * Math.sin(a));
    ctx.lineTo(tipX + 9 * Math.cos(a), tipY + 9 * Math.sin(a));
    ctx.lineTo(x + 1, GROUND_Y - 40);
    ctx.fill();
  });
}
function smoker(ctx, x, t, animate) {
  const cycle = animate ? t % 6400 : 0;
  const state = cycle < 2600 ? "olhar" : cycle < 3800 ? "tragar" : "soltar";
  const y = GROUND_Y + 1;
  const k = "#030106";
  rect(ctx, x - 1, y - 18, 5, 1, k);
  rect(ctx, x, y - 20, 3, 2, k);
  rect(ctx, x, y - 17, 3, 3, k);
  rect(ctx, x - 1, y - 14, 5, 9, k);
  rect(ctx, x, y - 5, 1, 5, k);
  rect(ctx, x + 2, y - 5, 1, 2, k);
  rect(ctx, x + 3, y - 4, 1, 2, k);
  rect(ctx, x - 1, y - 14, 1, 8, "#2a0a12");
  const blink = state === "olhar" && cycle > 1500 && cycle < 1650;
  if (!blink)
    glow(ctx, "#ff2020", 3, () => {
      rect(ctx, x, y - 16, 1, 1, "#ff3030");
      rect(ctx, x + 2, y - 16, 1, 1, "#ff3030");
    });
  if (state === "tragar") {
    rect(ctx, x + 4, y - 13, 1, 2, k);
    rect(ctx, x + 3, y - 15, 1, 2, k);
    glow(ctx, "#ffb347", 5, () => rect(ctx, x + 4, y - 15, 1, 1, "#ffe08a"));
  } else {
    rect(ctx, x + 4, y - 13, 1, 5, k);
    rect(ctx, x + 5, y - 9, 1, 1, "#d8d0c8");
    rect(ctx, x + 6, y - 9, 1, 1, cycle % 900 < 450 ? "#ff7a2a" : "#c65a1e");
    if (animate) {
      const p = cycle % 1800 / 1800;
      ctx.fillStyle = `rgba(200,190,220,${(0.35 * (1 - p)).toFixed(2)})`;
      ctx.fillRect(Math.round(x + 6 + Math.sin(p * 6)), Math.round(y - 10 - p * 8), 1, 1);
    }
  }
  if (state === "soltar") {
    const p = (cycle - 3800) / 2600;
    for (let i = 0; i < 4; i++) {
      const q = p - i * 0.08;
      if (q <= 0 || q >= 1) continue;
      ctx.fillStyle = `rgba(210,200,230,${(0.4 * (1 - q)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x + 3 + q * 7 + i * 0.5, y - 15 - q * 11, 0.6 + q * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
function loosePaper(ctx, px, py, t, animate) {
  const gust = animate && t % 5200 < 1100 ? Math.sin(t % 5200 / 90) * 0.35 : 0;
  const angle = 0.35 + (animate ? Math.sin(t / 260) * 0.12 : 0) + gust;
  ctx.save();
  ctx.translate(px + 0.5, py + 0.5);
  ctx.rotate(angle);
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.fillRect(1, 1, 6, 7);
  ctx.fillStyle = "#f4efe0";
  ctx.fillRect(0, 0, 6, 7);
  ctx.fillStyle = "#9a8f80";
  for (let ly = 2; ly < 6; ly += 2) ctx.fillRect(1, ly, ly === 4 ? 2 : 4, 1);
  ctx.restore();
  rect(ctx, px, py, 1, 1, "#ff3b3b");
}
function cat(ctx, x, y, t, animate) {
  const k = "#05030a";
  rect(ctx, x, y - 5, 5, 5, k);
  rect(ctx, x + 3, y - 8, 4, 4, k);
  rect(ctx, x + 3, y - 9, 1, 1, k);
  rect(ctx, x + 6, y - 9, 1, 1, k);
  rect(ctx, x + 4, y - 7, 1, 1, "#7dff6a");
  rect(ctx, x + 6, y - 7, 1, 1, "#7dff6a");
  const up = animate && Math.floor(t / 500) % 2 === 1;
  rect(ctx, x - 1, y - 2, 1, 2, k);
  rect(ctx, x - 2, up ? y - 5 : y - 3, 1, up ? 3 : 2, k);
}
var SHOCK_EVERY = 3200;
var SHOCK_MS = 480;
function fenceShock(ctx, sx, w, t) {
  const k = Math.floor(t / SHOCK_EVERY);
  const tc = t - k * SHOCK_EVERY;
  if (tc > SHOCK_MS) {
    if (t % 700 < 60) rect(ctx, Math.round(sx + Math.floor(hash(Math.floor(t / 700)) * (w / 14)) * 14), GROUND_Y - 29, 2, 1, "#bff6ff");
    return;
  }
  const p = tc / SHOCK_MS;
  ctx.fillStyle = `rgba(20,228,245,${(0.16 * (1 - p)).toFixed(2)})`;
  ctx.fillRect(Math.round(sx), GROUND_Y - 28, w + 2, 28);
  const flick = Math.floor(tc / 60);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.shadowColor = "#14e4f5";
  ctx.shadowBlur = 6;
  for (let a = 0; a < 2; a++) {
    const seed = k * 13 + a * 5 + flick * 0.37;
    const x0 = sx + hash(seed) * (w - 30);
    const y0 = GROUND_Y - 26 + hash(seed + 1) * 18;
    const pts = [];
    for (let i = 0; i <= 6; i++) pts.push([x0 + i * 5, y0 + (hash(seed + i * 2.1) - 0.5) * 7]);
    [["#14e4f5", 2], ["#eaffff", 1]].forEach(([color, width]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
      ctx.stroke();
    });
    for (let f = 0; f < 3; f++) {
      const [ex, ey] = pts[f % 2 ? pts.length - 1 : 0];
      const vx = (hash(seed + f * 9) - 0.5) * 16;
      ctx.fillStyle = "#fff6c0";
      ctx.fillRect(Math.round(ex + vx * p), Math.round(ey - 6 * p + 14 * p * p), 1, 1);
    }
  }
  ctx.restore();
}
function drawDynamic(ctx, lot, sx, t, animate) {
  switch (lot.kind) {
    case "torre": {
      const hx = sx + lot.w / 2;
      const hy = GROUND_Y - 90;
      const now = /* @__PURE__ */ new Date();
      const hand = (angle, len, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx + 0.5, hy + 0.5);
        ctx.lineTo(hx + 0.5 + Math.sin(angle) * len, hy + 0.5 - Math.cos(angle) * len);
        ctx.stroke();
      };
      hand((now.getHours() % 12 + now.getMinutes() / 60) * (Math.PI / 6), 5, "#2a1a40");
      hand(now.getMinutes() * (Math.PI / 30), 8, "#2a1a40");
      if (animate) hand(now.getSeconds() * (Math.PI / 30), 8, "#ff2e93");
      rect(ctx, hx, hy, 1, 1, "#2a1a40");
      break;
    }
    case "terreno":
      if (animate) fenceShock(ctx, sx, lot.w, t);
      break;
    case "banco": {
      if (!animate || Math.floor(t / 600) % 2 === 0) {
        ctx.font = FONT;
        glow(ctx, "#ffd84a", 4, () => {
          ctx.fillStyle = "#ffd84a";
          textAt(ctx, "$", Math.round(sx + 40 - ctx.measureText("$").width / 2), GROUND_Y - 21);
        });
      }
      break;
    }
    case "bar":
      smoker(ctx, sx + 68, t, animate);
      break;
    case "mural":
      loosePaper(ctx, sx + 5 + 26, GROUND_Y - 26 + 3, t, animate);
      break;
    case "mercearia":
      cat(ctx, sx + lot.w - 14, GROUND_Y - 40, t, animate);
      break;
    case "cassino":
      cassinoDynamic(ctx, sx, lot.w, t, animate);
      break;
    case "tvs": {
      for (let i = 0; i < 4; i++) {
        const seed = animate ? Math.floor(t / 110) + i * 7 : i * 7;
        const tx = sx + 8 + i * 16;
        const hue = NEON[(seed >> 2) % 4];
        rect(ctx, tx, GROUND_Y - 24, 12, 9, mix(hue, BG, 0.45));
        for (let n = 0; n < 6; n++) rect(ctx, tx + (seed * 7 + n * 5) % 12, GROUND_Y - 24 + (seed * 3 + n * 2) % 9, 1, 1, "rgba(255,255,255,.7)");
      }
      break;
    }
  }
}
function steam(ctx, x, y, t, seed) {
  for (let i = 0; i < 4; i++) {
    const p = (t / 2600 + i / 4 + seed * 0.13) % 1;
    ctx.fillStyle = `rgba(200,190,230,${(0.18 * (1 - p)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x + Math.sin(p * 5 + i) * 3, y - p * 26, 2 + p * 6, 0, Math.PI * 2);
    ctx.fill();
  }
}
var CARS = [
  { lane: GROUND_Y + 19, dir: -1, speed: 0.045, offset: 0, body: "#ffe14a", roof: "#d4b020", taxi: true },
  { lane: GROUND_Y + 27, dir: 1, speed: 0.06, offset: 300, body: "#2b1650", roof: "#2b1650", taxi: false },
  { lane: GROUND_Y + 27, dir: 1, speed: 0.05, offset: 900, body: "#b3123b", roof: "#7a0c28", taxi: false }
];
function drawCars(ctx, cam, worldW, t) {
  const span = worldW + 200;
  CARS.forEach((car) => {
    const wx = ((car.offset + car.dir * t * car.speed) % span + span) % span - 100;
    const x = Math.round(wx - cam);
    ctx.save();
    ctx.translate(x, car.lane);
    if (car.dir < 0) ctx.scale(-1, 1);
    rect(ctx, 0, 3, 34, 6, car.body);
    rect(ctx, 7, -2, 18, 5, car.roof);
    rect(ctx, 9, -1, 6, 3, "rgba(20,228,245,.5)");
    rect(ctx, 17, -1, 6, 3, "rgba(20,228,245,.5)");
    if (car.taxi) rect(ctx, 13, -4, 6, 2, "#fff6c0");
    rect(ctx, 4, 8, 6, 3, "#000");
    rect(ctx, 24, 8, 6, 3, "#000");
    rect(ctx, 0, 4, 2, 2, "#ff2e4d");
    rect(ctx, 33, 4, 1, 2, "#fff6c0");
    const beam = ctx.createLinearGradient(34, 0, 70, 0);
    beam.addColorStop(0, "rgba(255,246,192,.35)");
    beam.addColorStop(1, "rgba(255,246,192,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(34, 4);
    ctx.lineTo(70, 0);
    ctx.lineTo(70, 11);
    ctx.fill();
    ctx.restore();
  });
}
function hash(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}
var RAIN_LAYERS = [
  { n: 46, speed: 0.11, len: 3, alpha: 0.14, wind: 0.16, floor: [GROUND_Y + 1, GROUND_Y + 15] },
  { n: 30, speed: 0.19, len: 6, alpha: 0.22, wind: 0.2, floor: [GROUND_Y + 14, GROUND_Y + 34] },
  { n: 12, speed: 0.3, len: 10, alpha: 0.34, wind: 0.24, floor: [GROUND_Y + 28, SCENE_H - 2] }
];
var SPLASH_MS = 240;
function rain(ctx, viewW, t) {
  RAIN_LAYERS.forEach((layer, li) => {
    const splashes = [];
    ctx.strokeStyle = `rgba(190,205,255,${layer.alpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < layer.n; i++) {
      const seed = li * 1e3 + i;
      const ground = layer.floor[0] + hash(seed) * (layer.floor[1] - layer.floor[0]);
      const fall = (ground + layer.len) / layer.speed;
      const cycle = fall + SPLASH_MS;
      const local = t + hash(seed + 0.37) * cycle;
      const k = Math.floor(local / cycle);
      const tc = local - k * cycle;
      const x0 = hash(seed * 7.1 + k * 13.7) * (viewW + 40) - 20 - layer.wind * ground;
      if (tc < fall) {
        const y = tc * layer.speed - layer.len;
        const x = x0 + layer.wind * y;
        ctx.moveTo(Math.round(x) + 0.5, Math.round(y));
        ctx.lineTo(Math.round(x + layer.wind * layer.len) + 0.5, Math.round(y + layer.len));
      } else splashes.push([Math.round(x0 + layer.wind * ground), Math.round(ground), (tc - fall) / SPLASH_MS]);
    }
    ctx.stroke();
    for (const [x, y, p] of splashes) {
      const a = (layer.alpha * 1.6 * (1 - p)).toFixed(2);
      const r = 1 + p * (2 + li * 1.5);
      ctx.strokeStyle = `rgba(200,215,255,${a})`;
      ctx.beginPath();
      ctx.ellipse(x + 0.5, y + 0.5, r, r * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (p < 0.6) {
        const hop = Math.round(Math.sin(p * Math.PI) * (2 + li));
        ctx.fillStyle = `rgba(210,225,255,${a})`;
        ctx.fillRect(x - 1 - Math.round(p * 3), y - hop, 1, 1);
        ctx.fillRect(x + 1 + Math.round(p * 3), y - hop, 1, 1);
      }
    }
  });
}
var SKINS = ["#f1c9a5", "#d9a679", "#a8724a", "#6b4428", "#4a2e1c"];
var HAIRS = ["#1a0f0a", "#5a3018", "#e8c070", "#c0392b", "#2a1a3a"];
var TOPS = [...NEON, "#f4efe0", "#6c5ce7", "#2b2b38"];
var BOTTOMS = ["#2d3a8c", "#1a1a24", "#5a2a6a", "#3a5a8a", "#4a3a2a"];
function lookFor(seed) {
  const pick = (list, salt) => list[Math.floor(hash(seed * 3.3 + salt) * list.length)];
  const night = (c) => mix(c, BG, 0.18);
  return {
    skin: night(pick(SKINS, 1)),
    hair: night(pick(HAIRS, 2)),
    hairStyle: Math.floor(hash(seed + 9.1) * 4),
    top: night(pick(TOPS, 3)),
    bottom: night(pick(BOTTOMS, 4)),
    shoes: pick(["#f4efe0", "#1a1a24", "#ff2e93"], 5)
  };
}
function person(ctx, x, y, look, phase, pose, dir) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(dir, 1);
  const s = Math.sin(phase * Math.PI * 2);
  const lean = pose === "skate" ? 1 : 0;
  const shade = mix(look.bottom, "#000000", 0.3);
  const foot = (fx) => {
    if (pose === "skate") {
      rect(ctx, fx - 1, -1, 3, 1, "#ff2e93");
      rect(ctx, fx - 1, 0, 1, 1, "#ffe14a");
      rect(ctx, fx + 1, 0, 1, 1, "#ffe14a");
    } else rect(ctx, fx, -1, 2, 1, look.shoes);
  };
  if (pose === "skate") {
    const back = -1 - Math.round(Math.abs(s) * 3);
    rect(ctx, 1, -6, 1, 5, look.bottom);
    for (let i = 0; i < 5; i++) rect(ctx, Math.round(back + (1 - back) * (4 - i) / 4) - 1, -6 + i, 1, 1, shade);
    foot(back);
    foot(1);
  } else {
    const a = pose === "walk" ? Math.round(s * 1.5) : 0;
    rect(ctx, a, -6, 1, 5, look.bottom);
    rect(ctx, 1 - a, -6, 1, 5, shade);
    foot(a);
    foot(1 - a);
  }
  rect(ctx, -1 + lean, -12, 3, 6, look.top);
  const sleeve = mix(look.top, "#000000", 0.25);
  if (pose === "skate") {
    rect(ctx, lean - 2, -11, 2, 1, sleeve);
    rect(ctx, lean + 2, -10 + Math.round(s), 2, 1, sleeve);
  } else {
    const hx2 = pose === "walk" ? Math.round(-s * 1.5) : 0;
    rect(ctx, hx2, -11, 1, 4, sleeve);
    rect(ctx, hx2, -7, 1, 1, look.skin);
  }
  rect(ctx, -1 + lean, -15, 3, 3, look.skin);
  rect(ctx, 1 + lean, -14, 1, 1, "#1a0f0a");
  const hx = -1 + lean;
  if (look.hairStyle === 0) {
    rect(ctx, hx, -16, 3, 1, look.hair);
    rect(ctx, hx, -15, 1, 2, look.hair);
  } else if (look.hairStyle === 1) {
    rect(ctx, hx, -16, 3, 1, look.hair);
    rect(ctx, hx - 1, -15, 2, 5, look.hair);
  } else if (look.hairStyle === 2) {
    rect(ctx, hx - 1, -18, 5, 3, look.hair);
    rect(ctx, hx - 1, -15, 1, 2, look.hair);
  } else {
    rect(ctx, hx, -16, 3, 1, look.top);
    rect(ctx, hx + 3, -16, 1, 1, look.top);
    rect(ctx, hx, -15, 1, 1, look.hair);
  }
  ctx.restore();
}
var SKATERS = [
  { speed: 0.03, y: GROUND_Y + 11, dir: 1, off: 0, seed: 11 },
  { speed: 0.024, y: GROUND_Y + 9, dir: -1, off: 520, seed: 23 },
  { speed: 0.036, y: GROUND_Y + 12, dir: 1, off: 860, seed: 37 },
  { speed: 0.02, y: GROUND_Y + 10, dir: -1, off: 260, seed: 41 }
];
var DOORS = {
  biblioteca: (lot) => lot.x + lot.w / 2,
  mercearia: (lot) => lot.x + lot.w / 2 - 2,
  banco: (lot) => lot.x + 62,
  torre: (lot) => lot.x + lot.w / 2,
  bar: (lot) => lot.x + 46,
  cassino: (lot) => lot.x + lot.w / 2 - 2
};
var VISITORS = 7;
var VISIT_CYCLE = 13e3;
var WALK_SPEED = 0.014;
var DOOR_MS = 650;
function visitors(ctx, lots, ox, viewW, t) {
  const doors = lots.flatMap((lot) => DOORS[lot.kind] ? [DOORS[lot.kind](lot)] : []);
  for (let i = 0; i < VISITORS; i++) {
    const local = t + i * VISIT_CYCLE / VISITORS + hash(i) * 2e3;
    const k = Math.floor(local / VISIT_CYCLE);
    const tc = local - k * VISIT_CYCLE;
    const from = doors[Math.floor(hash(i * 31 + k * 7.7) * doors.length)];
    const near = doors.filter((d) => d !== from && Math.abs(d - from) < 150);
    const to = near.length ? near[Math.floor(hash(i * 17 + k * 3.1) * near.length)] : from;
    const walk = Math.abs(to - from) / WALK_SPEED;
    const dir = to >= from ? 1 : -1;
    const look = lookFor(i * 101 + k);
    const doorLight = (dx, p) => {
      const a = (0.4 * Math.sin(p * Math.PI)).toFixed(2);
      rect(ctx, dx + ox - 4, GROUND_Y - 20, 9, 20, `rgba(255,207,106,${a})`);
    };
    let x;
    let y = GROUND_Y + 5;
    if (tc < DOOR_MS) {
      const p = tc / DOOR_MS;
      doorLight(from, p);
      x = from;
      y = GROUND_Y + 1 + Math.round(p * 4);
    } else if (tc < DOOR_MS + walk) {
      x = from + dir * (tc - DOOR_MS) * WALK_SPEED;
    } else if (tc < DOOR_MS * 2 + walk) {
      const p = (tc - DOOR_MS - walk) / DOOR_MS;
      doorLight(to, p);
      x = to;
      y = GROUND_Y + 5 - Math.round(p * 4);
    } else continue;
    if (x + ox < -10 || x + ox > viewW + 10) continue;
    person(ctx, x + ox, y, look, tc / 520, "walk", dir);
  }
}
function boateQueue(ctx, lot, sx, t, animate) {
  const door = sx + lot.w / 2 - 2;
  for (let j = 5; j >= 0; j--) {
    const turn = animate && hash(j * 5 + Math.floor(t / 2300)) > 0.82;
    const shift = animate && hash(j * 9 + Math.floor(t / 1700)) > 0.75 ? 1 : 0;
    person(ctx, door - 16 - j * 7 + shift, GROUND_Y + 4, lookFor(500 + j), 0, "stand", turn ? -1 : 1);
  }
  const bouncer = { skin: "#6b4428", hair: "#1a0f0a", hairStyle: 0, top: "#0b0b12", bottom: "#0b0b12", shoes: "#000000" };
  person(ctx, door + 12, GROUND_Y + 4, bouncer, 0, "stand", -1);
  rect(ctx, door + 11, GROUND_Y - 8, 4, 1, "#3a2a40");
}
function people(ctx, lots, cam, viewW, worldW, t, animate) {
  const ox = -Math.round(cam);
  const boate = lots.find((lot) => lot.kind === "boate");
  if (boate) boateQueue(ctx, boate, boate.x + ox, t, animate);
  if (!animate) return;
  visitors(ctx, lots, ox, viewW, t);
  const span = worldW + 40;
  SKATERS.forEach((sk) => {
    const wx = ((sk.off + sk.dir * t * sk.speed) % span + span) % span - 20;
    const x = wx + ox;
    if (x < -12 || x > viewW + 12) return;
    person(ctx, x, sk.y, lookFor(sk.seed), t / 900 + sk.seed, "skate", sk.dir);
  });
}
export {
  GROUND_Y,
  SCENE_H,
  buildLayers,
  drawFrame,
  layoutLots
};
