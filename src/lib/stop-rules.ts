/** Regras puras do Stop: sorteio da letra, validação das respostas, votos de anulação e pontuação. */
import { drawUnique } from "@/lib/utils";

/** Letras sorteáveis: sem K, Q, W, X, Y e Z, raras em português. Limita a partida a 20 rodadas. */
export const STOP_LETTERS = "ABCDEFGHIJLMNOPRSTUV".split("");

/** Respostas de cada jogador (id), uma posição por categoria. */
export type Answers = Record<string, string[]>;
/** Votos de anulação: chave da resposta (`answerKey`) → ids de quem votou para anular. */
export type InvalidVotes = Record<string, string[]>;
export type AnswerStatus =
  | { kind: "empty" }
  | { kind: "wrong-letter" }
  | { kind: "valid" | "invalid"; votes: number; threshold: number };

/** Letra ainda não usada na partida (se todas já saíram, volta a sortear entre todas). */
export const drawLetter = (used: string[]) => drawUnique(STOP_LETTERS, used, false);

/** Sem espaços nas pontas, sem acentos e em maiúsculas: "  água " → "AGUA". */
export const normalize = (text: string) =>
  text
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase();

export const startsWithLetter = (answer: string, letter: string) => normalize(answer).startsWith(normalize(letter));

/** Resposta anulada sem votação: vazia ou começando com outra letra. */
export const autoInvalid = (answer: string, letter: string) => !normalize(answer) || !startsWithLetter(answer, letter);

export const answerKey = (playerId: string, categoryIndex: number) => `${playerId}:${categoryIndex}`;

/** Votos que anulam uma resposta: mais da metade dos outros jogadores (o autor não vota na própria). */
export const invalidThreshold = (othersCount: number) => Math.floor(othersCount / 2) + 1;

/**
 * Situação de uma resposta. Só contam votos de quem ainda está na sala e não é o autor; a base da maioria
 * são os outros jogadores presentes.
 */
export function answerStatus(
  answer: string,
  letter: string,
  voters: string[] | undefined,
  presentIds: string[],
  authorId: string,
): AnswerStatus {
  if (!normalize(answer)) return { kind: "empty" };
  if (!startsWithLetter(answer, letter)) return { kind: "wrong-letter" };
  const others = presentIds.filter((id) => id !== authorId);
  const votes = new Set((voters ?? []).filter((id) => others.includes(id))).size;
  const threshold = invalidThreshold(others.length);
  return { kind: votes >= threshold ? "invalid" : "valid", votes, threshold };
}

/** Liga ou desliga o voto de `voterId` para anular a resposta `key`. */
export function toggleVote(votes: InvalidVotes, key: string, voterId: string, invalid: boolean): InvalidVotes {
  const without = (votes[key] ?? []).filter((id) => id !== voterId);
  return { ...votes, [key]: invalid ? [...without, voterId] : without };
}

/** Pontos da rodada (id → pontos): `points` por resposta válida. Quem não respondeu não aparece. */
export function roundScores(
  answers: Answers,
  votes: InvalidVotes,
  letter: string,
  presentIds: string[],
  points: number,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(answers).map(([playerId, list]) => [
      playerId,
      list.filter(
        (answer, index) =>
          answerStatus(answer, letter, votes[answerKey(playerId, index)], presentIds, playerId).kind === "valid",
      ).length * points,
    ]),
  );
}

/** Soma os pontos da rodada ao placar acumulado (id → total). */
export function addScores(totals: Record<string, number>, round: Record<string, number>): Record<string, number> {
  const next = { ...totals };
  for (const [id, score] of Object.entries(round)) next[id] = (next[id] ?? 0) + score;
  return next;
}
