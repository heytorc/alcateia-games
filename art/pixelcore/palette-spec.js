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
  // LED azul (faixa do cassino)
  blue: { anchors: [0x040824, 0x0f2a9a, 0x3a6bff, 0xc4d6ff], steps: 5 },
  // céu da rua: topo quase preto → horizonte magenta (lido em faixas, nunca em degradê contínuo)
  sky: { anchors: [0x04020c, 0x140832, 0x3b1150, 0x6a1a5a, 0xa0306e], steps: 7 },
  // pele das pessoas da rua (clara → escura sai da mesma faixa, por índice)
  skin: { anchors: [0x2a140a, 0x6b4428, 0xc98f62, 0xf6d2b0], steps: 6 },
  // rampas misturadas: parede/chão escuro (night) sob cada luz local, para a poça de luz não virar cinza nem anéis
  litPink: { anchors: [0x120c26, 0x5a1a5e, 0xff2e93], steps: 6 },
  litCyan: { anchors: [0x120c26, 0x1a4a6a, 0x14e4f5], steps: 6 },
  litGold: { anchors: [0x120c26, 0x5a4048, 0xf6d746], steps: 6 },
  litOrange: { anchors: [0x120c26, 0x5a3040, 0xff9f43], steps: 6 },
  // pelagem dos lobos: cinza azulado, frio na sombra e quente na luz
  fur: { anchors: [0x14121f, 0x4a4a66, 0x9a9ab8, 0xf2efe6], steps: 6 },
}

export const NAMES = Object.keys(RAMPS)
export const SPEC = { ramps: Object.values(RAMPS), names: NAMES }
