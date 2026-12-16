// @ts-check
// Paleta única do Alcateia Games (rua neon à noite). Sem DOM: lida pelas páginas do pixelcore,
// pelo script dos ícones e pelo paletteBudget no Node. Faixas escuro → claro, ΔL ≈ 0,10–0,15 em Oklab.

/** Faixas nomeadas: âncoras 0xRRGGBB e número de tons. */
export const RAMPS = {
  // noite: fundo do app (#0a0618), calçada e asfalto da rua, contorno dos ícones
  night: { anchors: [0x05030c, 0x0a0618, 0x241a44, 0x4a3a85, 0x9a8cc8], steps: 7 },
  pink: { anchors: [0x3a0820, 0xff2e93, 0xffc2e0], steps: 5 },
  cyan: { anchors: [0x062a38, 0x14e4f5, 0xc8fbff], steps: 5 },
  gold: { anchors: [0x2a1a04, 0xd4af37, 0xffe14a, 0xfff6c0], steps: 6 },
  violet: { anchors: [0x1d1640, 0x6c5ce7, 0xa29bfe, 0xe6e2ff], steps: 5 },
  green: { anchors: [0x032a22, 0x00b894, 0xb8ffe8], steps: 5 },
  orange: { anchors: [0x3a1a06, 0xff9f43, 0xffe0b8], steps: 5 },
  red: { anchors: [0x2a0610, 0xb3123b, 0xff4d6d, 0xffc0c8], steps: 6 },
  // pelagem dos lobos: cinza azulado, frio na sombra e quente na luz
  fur: { anchors: [0x14121f, 0x4a4a66, 0x9a9ab8, 0xf2efe6], steps: 6 },
}

export const NAMES = Object.keys(RAMPS)
export const SPEC = { ramps: Object.values(RAMPS), names: NAMES }
