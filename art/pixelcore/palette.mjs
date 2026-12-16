// Resolve a paleta (RAMPS → hex) com o rampFrom do motor pixelcore, para uso no Node.
import { RAMPS, SPEC } from './palette-spec.js'
import { rampFrom, paletteBudget } from '../../.claude/skills/pixelcore/assets/engine/gfx/palette.js'

const hex = (n) => '#' + n.toString(16).padStart(6, '0')
export const PAL = Object.fromEntries(Object.entries(RAMPS).map(([k, r]) => [k, rampFrom(r.anchors, r.steps).map(hex)]))

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--ts')) {
    // gera src/components/games/city-palette.ts (o app não importa o motor do pixelcore)
    const { writeFileSync } = await import('node:fs')
    const body = Object.entries(PAL).map(([k, r]) => `  ${k}: [${r.map((c) => `'${c}'`).join(', ')}],`).join('\n')
    const out = `// Gerado por art/pixelcore/palette.mjs --ts a partir de palette-spec.js. Não edite à mão.\nexport const PAL = {\n${body}\n} as const\n\nexport type RampName = keyof typeof PAL\n`
    writeFileSync(new URL('../../src/components/games/city-palette.ts', import.meta.url), out)
  }
  console.log(paletteBudget(SPEC).message)
  for (const [k, r] of Object.entries(PAL)) console.log(k.padEnd(7), r.join(' '))
}
