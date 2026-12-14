// Gerado por art/pixelcore/palette.mjs --ts a partir de palette-spec.js. Não edite à mão.
export const PAL = {
  night: ['#05030c', '#080514', '#120c26', '#241a44', '#3d2f6f', '#63559b', '#9a8cc8'],
  pink: ['#3a0820', '#961b56', '#ff2e93', '#ff84b9', '#ffc2e0'],
  cyan: ['#062a38', '#108191', '#14e4f5', '#8af0fa', '#c8fbff'],
  gold: ['#2a1a04', '#8b6e20', '#ddb93b', '#f6d746', '#ffea82', '#fff6c0'],
  violet: ['#1d1640', '#5749ba', '#867cf3', '#b2adff', '#e6e2ff'],
  green: ['#032a22', '#056d58', '#00b894', '#75dbbd', '#b8ffe8'],
  orange: ['#3a1a06', '#965822', '#ff9f43', '#ffc082', '#ffe0b8'],
  red: ['#2a0610', '#780f29', '#c22045', '#ef4263', '#ff8191', '#ffc0c8'],
  blue: ['#040824', '#0c217a', '#234acb', '#5b89ff', '#c4d6ff'],
  sky: ['#04020c', '#0e0625', '#210b3c', '#3b1150', '#5a1857', '#7c2161', '#a0306e'],
  skin: ['#2a140a', '#50301b', '#7d5233', '#b57f56', '#dba981', '#f6d2b0'],
  litPink: ['#120c26', '#2e133b', '#4b1852', '#782169', '#b92a7e', '#ff2e93'],
  litCyan: ['#120c26', '#192440', '#1b3d5c', '#1d6684', '#1fa3bb', '#14e4f5'],
  litGold: ['#120c26', '#2d2034', '#4a3541', '#775c4e', '#b49852', '#f6d746'],
  litOrange: ['#120c26', '#2d1b31', '#4a293b', '#784546', '#b9714a', '#ff9f43'],
  fur: ['#14121f', '#333248', '#595976', '#8989a7', '#bcbbcb', '#f2efe6'],
} as const

export type RampName = keyof typeof PAL
