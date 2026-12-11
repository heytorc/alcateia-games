import { describe, expect, it } from "vitest";
import {
  addScores,
  answerKey,
  answerStatus,
  autoInvalid,
  drawLetter,
  invalidThreshold,
  normalize,
  roundScores,
  STOP_LETTERS,
  toggleVote,
} from "./stop-rules";

describe("normalize e autoInvalid", () => {
  it("ignora acentos, maiúsculas e espaços nas pontas", () => {
    expect(normalize("  Água-viva ")).toBe("AGUA-VIVA");
    expect(autoInvalid("Ágata", "A")).toBe(false);
    expect(autoInvalid("élefante", "e")).toBe(false);
  });

  it("anula vazia e letra errada", () => {
    expect(autoInvalid("", "M")).toBe(true);
    expect(autoInvalid("   ", "M")).toBe(true);
    expect(autoInvalid("Banana", "M")).toBe(true);
  });
});

describe("drawLetter", () => {
  it("não repete letra enquanto houver outras", () => {
    const used = STOP_LETTERS.filter((letter) => letter !== "M");
    expect(drawLetter(used)).toBe("M");
  });

  it("nunca sorteia letras raras", () => {
    for (let i = 0; i < 200; i += 1) expect("KQWXYZ").not.toContain(drawLetter([]));
  });
});

describe("invalidThreshold", () => {
  it("é mais da metade dos outros jogadores", () => {
    expect([1, 2, 3, 4].map(invalidThreshold)).toEqual([1, 2, 2, 3]);
  });
});

describe("answerStatus", () => {
  const present = ["a", "b", "c", "d"];

  it("o autor não conta e a maioria dos outros anula", () => {
    expect(answerStatus("Mato", "M", ["a", "b"], present, "a")).toMatchObject({ kind: "valid", votes: 1, threshold: 2 });
    expect(answerStatus("Mato", "M", ["b", "c"], present, "a")).toMatchObject({ kind: "invalid", votes: 2 });
  });

  it("voto de quem saiu da sala não conta", () => {
    expect(answerStatus("Mato", "M", ["b", "x"], present, "a")).toMatchObject({ kind: "valid", votes: 1 });
  });

  it("com 2 jogadores, um voto anula", () => {
    expect(answerStatus("Mato", "M", ["b"], ["a", "b"], "a").kind).toBe("invalid");
  });

  it("vazia e letra errada não vão para votação", () => {
    expect(answerStatus("", "M", [], present, "a").kind).toBe("empty");
    expect(answerStatus("Pato", "M", [], present, "a").kind).toBe("wrong-letter");
  });
});

describe("toggleVote", () => {
  it("liga e desliga sem duplicar", () => {
    const once = toggleVote({}, "a:0", "b", true);
    expect(toggleVote(once, "a:0", "b", true)["a:0"]).toEqual(["b"]);
    expect(toggleVote(once, "a:0", "b", false)["a:0"]).toEqual([]);
  });
});

describe("roundScores e addScores", () => {
  it("dá `points` por resposta válida", () => {
    const answers = { a: ["Mario", "Macaco", "Banana"], b: ["Marta", "", "Manga"] };
    const votes = { [answerKey("a", 0)]: ["b"] };
    expect(roundScores(answers, votes, "M", ["a", "b"], 10)).toEqual({ a: 10, b: 20 });
  });

  it("soma ao placar acumulado", () => {
    expect(addScores({ a: 3 }, { a: 2, b: 1 })).toEqual({ a: 5, b: 1 });
  });
});
