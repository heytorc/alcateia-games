/** Regras puras do Quase Lá: configuração, chutes, ranking por proximidade, votação do pior chutador e pontos. */

export const ROUNDS_MIN = 3;
export const ROUNDS_MAX = 20;
export const SECONDS_MIN = 10;
export const SECONDS_MAX = 60;
export const SECONDS_STEP = 5;
/** Tempo da votação do pior chutador, quando a sala tem limite de tempo. */
export const VOTE_SECONDS = 15;
/** Dígitos máximos de um chute (cabe em `Number` sem perder precisão). */
export const MAX_DIGITS = 12;
export const CLOSE_POINTS = 2;
export const VOTE_POINTS = 1;

export type ChutaConfig = { rounds: number; timed: boolean; seconds: number };
export const defaultConfig: ChutaConfig = { rounds: 8, timed: true, seconds: 20 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const clampRounds = (value: number) => clamp(Math.round(Number.isFinite(value) ? value : defaultConfig.rounds), ROUNDS_MIN, ROUNDS_MAX);

/** Tempo dentro dos limites e múltiplo do passo (arredonda para o mais próximo). */
export const clampSeconds = (value: number) => {
  const safe = Number.isFinite(value) ? value : defaultConfig.seconds;
  return clamp(Math.round(safe / SECONDS_STEP) * SECONDS_STEP, SECONDS_MIN, SECONDS_MAX);
};

export const normalizeConfig = (config: Partial<ChutaConfig>): ChutaConfig => ({
  rounds: clampRounds(config.rounds ?? defaultConfig.rounds),
  timed: config.timed ?? defaultConfig.timed,
  seconds: clampSeconds(config.seconds ?? defaultConfig.seconds),
});

/** Duração aproximada da partida em minutos (chute + votação + revelação). Sem tempo, estima 20 s de chute. */
export const estimateMinutes = (config: ChutaConfig) => {
  const guess = config.timed ? config.seconds : 20;
  const vote = config.timed ? VOTE_SECONDS : 10;
  return Math.max(1, Math.round((config.rounds * (guess + vote + 15)) / 60));
};

/** Só dígitos, sem zeros à esquerda e no máximo `MAX_DIGITS`. */
export const sanitizeGuess = (text: string) => {
  const digits = text.replace(/\D/g, "").slice(0, MAX_DIGITS).replace(/^0+(?=\d)/, "");
  return digits;
};

/** Chute em número, ou `null` se vazio. */
export const parseGuess = (text: string) => {
  const clean = sanitizeGuess(text);
  return clean ? Number(clean) : null;
};

/** Chutes enviados: id do jogador → valor. */
export type Guesses = Record<string, number>;
/** Votos no pior chutador: id de quem votou → id do votado. */
export type Votes = Record<string, string>;

export type Ranked = { id: string; guess: number; error: number; rank: number };

/** Chutes do mais próximo ao mais distante. Empates na distância dividem a posição; o id desempata a exibição. */
export function rankGuesses(guesses: Guesses, answer: number): Ranked[] {
  const entries = Object.entries(guesses).map(([id, guess]) => ({ id, guess, error: Math.abs(guess - answer) }));
  return entries
    .map((entry) => ({ ...entry, rank: entries.filter((other) => other.error < entry.error).length + 1 }))
    .sort((left, right) => left.rank - right.rank || left.id.localeCompare(right.id));
}

/** Ids do pior chutador (maior erro). Vazio quando há menos de 2 chutes ou todos erraram igual. */
export function worstIds(guesses: Guesses, answer: number): string[] {
  const ranked = rankGuesses(guesses, answer);
  if (ranked.length < 2) return [];
  const max = Math.max(...ranked.map((entry) => entry.error));
  const min = Math.min(...ranked.map((entry) => entry.error));
  return max === min ? [] : ranked.filter((entry) => entry.error === max).map((entry) => entry.id);
}

/** Erro relativo: compara chutes de perguntas com escalas diferentes. */
export const relativeError = (guess: number, answer: number) => Math.abs(guess - answer) / Math.max(1, Math.abs(answer));

/** Um voto vale se o alvo chutou e não é o próprio votante. */
export const isValidVote = (voterId: string, targetId: string, guesses: Guesses) => voterId !== targetId && targetId in guesses;

/** Quem ainda pode votar em alguém: precisa existir pelo menos um chutador que não seja ele. */
export const candidatesFor = (voterId: string, guesses: Guesses) => Object.keys(guesses).filter((id) => id !== voterId);

export type RoundGain = { close: number; vote: number };

/**
 * Pontos da rodada: 2 para quem chutou mais perto (empatados levam todos) e 1 para cada voto no pior
 * chutador real. Votos inválidos não contam; quem não chutou não pontua por proximidade.
 */
export function scoreRound(guesses: Guesses, votes: Votes, answer: number): Record<string, RoundGain> {
  const gains: Record<string, RoundGain> = {};
  const ranked = rankGuesses(guesses, answer);
  for (const entry of ranked) gains[entry.id] = { close: entry.rank === 1 ? CLOSE_POINTS : 0, vote: 0 };
  const worst = new Set(worstIds(guesses, answer));
  for (const [voterId, targetId] of Object.entries(votes)) {
    if (!isValidVote(voterId, targetId, guesses) || !worst.has(targetId)) continue;
    gains[voterId] = { close: gains[voterId]?.close ?? 0, vote: (gains[voterId]?.vote ?? 0) + VOTE_POINTS };
  }
  return gains;
}

export const gainTotal = (gain: RoundGain | undefined) => (gain ? gain.close + gain.vote : 0);

/** Soma os ganhos de uma rodada ao placar acumulado. */
export function addScores(totals: Record<string, number>, gains: Record<string, RoundGain>): Record<string, number> {
  const next = { ...totals };
  for (const [id, gain] of Object.entries(gains)) next[id] = (next[id] ?? 0) + gainTotal(gain);
  return next;
}

/** Acúmulo de erros por jogador, para o "Pior Chutador da noite". */
export type Stats = Record<string, { worst: number; relError: number }>;

/** Atualiza as estatísticas com uma rodada: quem foi o pior e o erro relativo de cada chute. */
export function addStats(stats: Stats, guesses: Guesses, answer: number): Stats {
  const next: Stats = { ...stats };
  const worst = new Set(worstIds(guesses, answer));
  for (const [id, guess] of Object.entries(guesses)) {
    const previous = next[id] ?? { worst: 0, relError: 0 };
    next[id] = { worst: previous.worst + (worst.has(id) ? 1 : 0), relError: previous.relError + relativeError(guess, answer) };
  }
  return next;
}

/** Pior Chutador da noite: mais rodadas como o pior; empate decidido pelo maior erro relativo somado. */
export function nightWorst(stats: Stats): string | null {
  const entries = Object.entries(stats).filter(([, value]) => value.worst > 0);
  if (entries.length === 0) return null;
  entries.sort((left, right) => right[1].worst - left[1].worst || right[1].relError - left[1].relError || left[0].localeCompare(right[0]));
  return entries[0][0];
}

export type Standing = { id: string; points: number; rank: number };

/** Classificação final: mais pontos primeiro, empates dividem a posição. */
export function standings(totals: Record<string, number>): Standing[] {
  const entries = Object.entries(totals).map(([id, points]) => ({ id, points }));
  return entries
    .map((entry) => ({ ...entry, rank: entries.filter((other) => other.points > entry.points).length + 1 }))
    .sort((left, right) => left.rank - right.rank || left.id.localeCompare(right.id));
}

/** Escolhe o próximo índice de pergunta sem repetir; volta a sortear entre todas só se o banco acabar. */
export function drawQuestionIndex(total: number, used: number[], random: () => number = Math.random): number {
  const free = Array.from({ length: total }, (_, index) => index).filter((index) => !used.includes(index));
  const pool = free.length > 0 ? free : Array.from({ length: total }, (_, index) => index);
  return pool[Math.floor(random() * pool.length)];
}
