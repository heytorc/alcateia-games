import { describe, expect, it } from "vitest";
import {
  addScores,
  addStats,
  candidatesFor,
  clampRounds,
  clampSeconds,
  defaultConfig,
  drawQuestionIndex,
  estimateMinutes,
  isValidVote,
  nightWorst,
  normalizeConfig,
  parseGuess,
  rankGuesses,
  sanitizeGuess,
  scoreRound,
  standings,
  worstIds,
} from "./chuta-rules";

describe("configuração", () => {
  it("limita rodadas de 3 a 20", () => {
    expect(clampRounds(1)).toBe(3);
    expect(clampRounds(99)).toBe(20);
    expect(clampRounds(8.4)).toBe(8);
    expect(clampRounds(Number.NaN)).toBe(defaultConfig.rounds);
  });

  it("limita o tempo de 10 a 60 s, de 5 em 5", () => {
    expect(clampSeconds(3)).toBe(10);
    expect(clampSeconds(200)).toBe(60);
    expect(clampSeconds(22)).toBe(20);
    expect(clampSeconds(23)).toBe(25);
  });

  it("completa e normaliza uma configuração parcial", () => {
    expect(normalizeConfig({})).toEqual(defaultConfig);
    expect(normalizeConfig({ rounds: 100, timed: false, seconds: 1 })).toEqual({ rounds: 20, timed: false, seconds: 10 });
  });

  it("estima a duração em minutos", () => {
    expect(estimateMinutes(defaultConfig)).toBe(7);
    expect(estimateMinutes({ rounds: 3, timed: true, seconds: 10 })).toBeGreaterThanOrEqual(1);
  });
});

describe("chutes", () => {
  it("aceita só dígitos, sem zeros à esquerda e até 12", () => {
    expect(sanitizeGuess("0012a3")).toBe("123");
    expect(sanitizeGuess("0")).toBe("0");
    expect(sanitizeGuess("000")).toBe("0");
    expect(sanitizeGuess("1234567890123456")).toBe("123456789012");
    expect(parseGuess("")).toBeNull();
    expect(parseGuess("0330")).toBe(330);
  });
});

describe("ranking por proximidade", () => {
  const answer = 330;
  const guesses = { ana: 324, beto: 350, caio: 300, edu: 10, duda: 1000 };

  it("ordena do mais perto ao mais longe", () => {
    expect(rankGuesses(guesses, answer).map((entry) => entry.id)).toEqual(["ana", "beto", "caio", "edu", "duda"]);
    expect(rankGuesses(guesses, answer)[0]).toMatchObject({ id: "ana", error: 6, rank: 1 });
  });

  it("empate na distância divide a posição", () => {
    const ranked = rankGuesses({ a: 90, b: 110, c: 500 }, 100);
    expect(ranked.map((entry) => entry.rank)).toEqual([1, 1, 3]);
  });

  it("o pior é o de maior erro; empatados no pior são todos piores", () => {
    expect(worstIds(guesses, answer)).toEqual(["duda"]);
    expect(worstIds({ a: 0, b: 200, c: 100 }, 100)).toEqual(["a", "b"]);
  });

  it("não há pior com um chute só ou com todos empatados", () => {
    expect(worstIds({ a: 5 }, 100)).toEqual([]);
    expect(worstIds({ a: 90, b: 110 }, 100)).toEqual([]);
    expect(worstIds({}, 100)).toEqual([]);
  });
});

describe("votação", () => {
  const guesses = { a: 100, b: 200, c: 900 };

  it("não vale votar em si nem em quem não chutou", () => {
    expect(isValidVote("a", "a", guesses)).toBe(false);
    expect(isValidVote("a", "z", guesses)).toBe(false);
    expect(isValidVote("a", "c", guesses)).toBe(true);
  });

  it("lista os candidatos sem o próprio votante", () => {
    expect(candidatesFor("a", guesses)).toEqual(["b", "c"]);
  });
});

describe("pontos da rodada", () => {
  const answer = 330;
  const guesses = { ana: 324, beto: 350, caio: 300, edu: 10, duda: 1000 };

  it("2 para o mais perto e 1 por voto certo no pior", () => {
    const gains = scoreRound(guesses, { ana: "duda", beto: "edu", caio: "duda", edu: "duda", duda: "edu" }, answer);
    expect(gains.ana).toEqual({ close: 2, vote: 1 });
    expect(gains.beto).toEqual({ close: 0, vote: 0 });
    expect(gains.caio).toEqual({ close: 0, vote: 1 });
    expect(gains.edu).toEqual({ close: 0, vote: 1 });
    expect(gains.duda).toEqual({ close: 0, vote: 0 });
  });

  it("empatados no mais perto levam 2 cada", () => {
    const gains = scoreRound({ a: 90, b: 110, c: 500 }, {}, 100);
    expect(gains.a.close).toBe(2);
    expect(gains.b.close).toBe(2);
    expect(gains.c.close).toBe(0);
  });

  it("ignora voto em si, em quem não chutou e rodada sem votos", () => {
    const gains = scoreRound(guesses, { duda: "duda", ana: "ninguem" }, answer);
    expect(gains.duda.vote).toBe(0);
    expect(gains.ana.vote).toBe(0);
    expect(Object.values(scoreRound(guesses, {}, answer)).every((gain) => gain.vote === 0)).toBe(true);
  });

  it("quem votou certo sem ter chutado também pontua", () => {
    const gains = scoreRound({ a: 100, b: 900 }, { observador: "b" }, 100);
    expect(gains.observador).toEqual({ close: 0, vote: 1 });
  });

  it("sem pior (empate geral) o voto não pontua", () => {
    const gains = scoreRound({ a: 90, b: 110 }, { a: "b", b: "a" }, 100);
    expect(gains.a.vote + gains.b.vote).toBe(0);
  });

  it("soma ao placar acumulado", () => {
    const totals = addScores({ ana: 3, beto: 1 }, { ana: { close: 2, vote: 1 }, caio: { close: 0, vote: 1 } });
    expect(totals).toEqual({ ana: 6, beto: 1, caio: 1 });
  });
});

describe("pior da noite e classificação", () => {
  it("conta rodadas como pior e desempata pelo erro relativo", () => {
    let stats = addStats({}, { a: 100, b: 900 }, 100);
    stats = addStats(stats, { a: 100, b: 900 }, 100);
    stats = addStats(stats, { a: 1, b: 100 }, 100);
    expect(stats.b.worst).toBe(2);
    expect(stats.a.worst).toBe(1);
    expect(nightWorst(stats)).toBe("b");
  });

  it("empate de contagem decide pelo erro relativo acumulado", () => {
    let stats = addStats({}, { a: 100, b: 150 }, 100);
    stats = addStats(stats, { a: 100, b: 150 }, 100);
    stats = addStats(stats, { c: 100, d: 120 }, 100);
    const withB = { ...stats, b: { worst: 1, relError: 5 }, d: { worst: 1, relError: 9 } };
    expect(nightWorst({ b: withB.b, d: withB.d })).toBe("d");
  });

  it("sem nenhuma rodada com pior, ninguém ganha o prêmio", () => {
    expect(nightWorst({})).toBeNull();
    expect(nightWorst(addStats({}, { a: 90, b: 110 }, 100))).toBeNull();
  });

  it("classifica por pontos, empates dividem a posição", () => {
    expect(standings({ a: 5, b: 9, c: 5 })).toEqual([
      { id: "b", points: 9, rank: 1 },
      { id: "a", points: 5, rank: 2 },
      { id: "c", points: 5, rank: 2 },
    ]);
  });
});

describe("drawQuestionIndex", () => {
  it("não repete enquanto houver perguntas livres", () => {
    expect(drawQuestionIndex(3, [0, 2])).toBe(1);
  });

  it("volta a sortear entre todas quando o banco acaba", () => {
    expect([0, 1]).toContain(drawQuestionIndex(2, [0, 1]));
  });
});
