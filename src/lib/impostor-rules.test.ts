import { describe, expect, it } from "vitest";
import { impostorCaught, pickHint } from "./impostor-rules";

describe("pickHint", () => {
  it("devolve uma palavra vizinha da mesma lista", () => {
    const near = ["ABACAXI", "MELANCIA", "MANGA", "LARANJA", "LIMÃO", "COCO"];
    for (let i = 0; i < 30; i++) expect(near).toContain(pickHint("UVA"));
  });

  it("devolve null para palavra fora do catálogo", () => {
    expect(pickHint("PALAVRA-INEXISTENTE")).toBeNull();
  });
});

describe("impostorCaught", () => {
  const ids = ["x", "a", "b", "c", "d"];

  it("pega com mais da metade dos outros", () => {
    expect(impostorCaught({ a: "x", b: "x", c: "x" }, "x", ids)).toBe(true);
    expect(impostorCaught({ a: "x", b: "x" }, "x", ["x", "a", "b"])).toBe(true);
  });

  it("deixa escapar com metade ou menos, mesmo sendo o mais votado", () => {
    expect(impostorCaught({ a: "x", b: "x", c: "a" }, "x", ids)).toBe(false);
    expect(impostorCaught({}, "x", ids)).toBe(false);
  });

  it("ignora o voto de quem saiu e o do próprio impostor", () => {
    expect(impostorCaught({ a: "x", z: "x", x: "x" }, "x", ["x", "a", "b"])).toBe(false);
  });
});
