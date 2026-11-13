import { describe, expect, it } from "vitest";
import {
  applyBoom,
  drawFuseMs,
  finalRanking,
  isShake,
  MAX_FUSE_PER_PLAYER_MS,
  MIN_FUSE_PER_PLAYER_MS,
  pickNextHolder,
  SHAKE_THRESHOLD,
  shakeMagnitude,
} from "./batata-rules";

describe("drawFuseMs", () => {
  it("nunca fica abaixo de 3 s por jogador", () => {
    expect(drawFuseMs(5, () => 0)).toBe(5 * MIN_FUSE_PER_PLAYER_MS);
  });

  it("nunca passa de 8 s por jogador", () => {
    expect(drawFuseMs(5, () => 0.999999999)).toBe(5 * MAX_FUSE_PER_PLAYER_MS);
  });

  it("escala com a quantidade de jogadores", () => {
    expect(drawFuseMs(2, () => 0)).toBe(6_000);
    expect(drawFuseMs(8, () => 0)).toBe(24_000);
  });
});

describe("pickNextHolder", () => {
  it("com mais de 3 jogadores exclui o atual e o anterior", () => {
    const ids = ["a", "b", "c", "d"];
    const seen = new Set([0, 0.3, 0.6, 0.99].map((value) => pickNextHolder(ids, "a", "b", () => value)));
    expect([...seen].sort()).toEqual(["c", "d"]);
  });

  it("com 3 jogadores só exclui o atual, então o anterior pode voltar", () => {
    const ids = ["a", "b", "c"];
    const seen = new Set([0, 0.99].map((value) => pickNextHolder(ids, "a", "b", () => value)));
    expect([...seen].sort()).toEqual(["b", "c"]);
  });

  it("com 2 jogadores passa para o outro", () => {
    expect(pickNextHolder(["a", "b"], "a", "b", () => 0.5)).toBe("b");
  });

  it("sem ninguém para receber devolve null", () => {
    expect(pickNextHolder(["a"], "a", null)).toBeNull();
  });

  it("aceita anterior nulo no começo da rodada", () => {
    expect(pickNextHolder(["a", "b", "c", "d"], "a", null, () => 0)).toBe("b");
  });
});

describe("applyBoom", () => {
  it("tira 1 ponto de quem explodiu sem mexer no mapa original", () => {
    const scores = { a: 0, b: -1 };
    expect(applyBoom(scores, "b")).toEqual({ a: 0, b: -2 });
    expect(applyBoom(scores, "c")).toEqual({ a: 0, b: -1, c: -1 });
    expect(scores).toEqual({ a: 0, b: -1 });
  });
});

describe("finalRanking", () => {
  it("ordena por pontos, mais é melhor, e empata na mesma posição", () => {
    const ranking = finalRanking(["a", "b", "c", "d"], { a: -2, b: 0, c: -1 });
    expect(ranking.map((row) => [row.id, row.rank])).toEqual([
      ["b", 1],
      ["d", 1],
      ["c", 3],
      ["a", 4],
    ]);
  });
});

describe("isShake", () => {
  it("exige a intensidade mínima", () => {
    expect(isShake(5, 1_000, 0)).toBe(false);
    expect(isShake(20, 1_000, 0)).toBe(true);
  });

  it("não repete dentro do debounce", () => {
    expect(isShake(20, 1_200, 1_000)).toBe(false);
    expect(isShake(20, 1_500, 1_000)).toBe(true);
  });

  it("o aparelho parado não passa de 0 de intensidade", () => {
    expect(shakeMagnitude(0, 0, 9.81)).toBeCloseTo(0);
    expect(shakeMagnitude(0, 0, 30)).toBeGreaterThan(SHAKE_THRESHOLD);
  });
});
