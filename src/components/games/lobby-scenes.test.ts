import { describe, expect, it } from "vitest";

import { PAL } from "@/components/games/city-palette";
import { Px } from "@/components/games/city-pixel";
import { LOBBY_SCENES, lobbySceneFor } from "@/components/games/lobby-scenes";

const palette = new Set(Object.values(PAL).flat().map((c) => parseInt(c.slice(1), 16)));

describe("lobbySceneFor", () => {
  it("dá a mesma cena para o mesmo PIN", () => {
    expect(lobbySceneFor("4821")).toBe(lobbySceneFor("4821"));
  });

  it("sorteia todas as cenas entre PINs diferentes", () => {
    const ids = new Set(Array.from({ length: 200 }, (_, i) => lobbySceneFor(String(1000 + i)).id));
    expect(ids.size).toBe(LOBBY_SCENES.length);
  });
});

describe("cenas do lobby", () => {
  for (const def of LOBBY_SCENES)
    for (const [W, H] of [
      [160, 120],
      [210, 120],
      [720, 150],
    ])
      it(`${def.id} preenche ${W}×${H} só com cores da paleta`, () => {
        const scene = def.make(W, H);
        const buf = new Px(W, H);
        for (const t of [0, 1234, 9876]) {
          scene.frame(buf, t);
          for (let i = 0; i < buf.d.length; i += 4) {
            if (buf.d[i + 3] !== 255) throw new Error(`px ${i / 4} vazio (t = ${t})`);
            const c = (buf.d[i] << 16) | (buf.d[i + 1] << 8) | buf.d[i + 2];
            if (!palette.has(c)) throw new Error(`cor fora da paleta #${c.toString(16)} no px ${i / 4}`);
          }
        }
      });
});
