/** Regras puras da Batata Quente: tempo oculto da bomba, sorteio do próximo portador, placar e detecção de agito. */

/** A bomba dura, no mínimo, isto por jogador presente no início da rodada. */
export const MIN_FUSE_PER_PLAYER_MS = 3_000;
/** E, no máximo, isto por jogador. */
export const MAX_FUSE_PER_PLAYER_MS = 8_000;
export const DEFAULT_ROUNDS = 5;
export const MAX_ROUNDS = 20;
export const MIN_PLAYERS = 2;
/** Quem acabou de receber a batata ignora o agito por este tempo (o agito de quem passou ainda não parou). */
export const PASS_COOLDOWN_MS = 1_000;
/** Desvio da aceleração em relação à gravidade (m/s²) que conta como agito. */
export const SHAKE_THRESHOLD = 8;
export const SHAKE_DEBOUNCE_MS = 500;

const GRAVITY = 9.81;

/** Como a batata passa: `random` (toque ou agito, o anfitrião sorteia) ou `aim` (segurar, mirar e soltar em um jogador). */
export type PassMode = "random" | "aim";
export const DEFAULT_PASS_MODE: PassMode = "random";
export const PASS_MODE_LABELS: Record<PassMode, string> = { random: "Aleatório", aim: "Com mira" };

/** Pontos por jogador; quem não aparece no mapa tem 0. */
export type Scores = Record<string, number>;

/** Tempo da bomba sorteado pelo anfitrião, em ms inteiros dentro de [3 s × N, 8 s × N]. */
export function drawFuseMs(playerCount: number, random = Math.random) {
  const min = MIN_FUSE_PER_PLAYER_MS * playerCount;
  const max = MAX_FUSE_PER_PLAYER_MS * playerCount;
  return min + Math.floor(random() * (max - min + 1));
}

/**
 * Próximo portador: nunca o atual; com mais de 3 jogadores, nunca o anterior.
 * Devolve `null` quando não há ninguém para receber.
 */
export function pickNextHolder(ids: string[], current: string, previous: string | null, random = Math.random) {
  const excludePrevious = ids.length > 3;
  const candidates = ids.filter((id) => id !== current && !(excludePrevious && id === previous));
  if (candidates.length === 0) return null;
  return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))] ?? null;
}

/** Quem explode perde 1 ponto. Não altera o mapa original. */
export function applyBoom(scores: Scores, holder: string): Scores {
  return { ...scores, [holder]: (scores[holder] ?? 0) - 1 };
}

export type RankedPlayer = { id: string; score: number; rank: number };

/** Ordem final por pontos (mais é melhor); empatados dividem a mesma posição. */
export function finalRanking(ids: string[], scores: Scores): RankedPlayer[] {
  const rows = ids.map((id) => ({ id, score: scores[id] ?? 0 }));
  return rows
    .map((row) => ({ ...row, rank: rows.filter((other) => other.score > row.score).length + 1 }))
    .sort((a, b) => a.rank - b.rank);
}

/** Intensidade do movimento: quanto a aceleração total (com gravidade) se afasta do repouso. */
export function shakeMagnitude(x: number, y: number, z: number) {
  return Math.abs(Math.hypot(x, y, z) - GRAVITY);
}

/** Um agito vale se passar do limiar e já tiver passado o debounce desde o último (`now` e `lastShakeAt` em ms). */
export function isShake(
  magnitude: number,
  now: number,
  lastShakeAt: number,
  { threshold = SHAKE_THRESHOLD, debounceMs = SHAKE_DEBOUNCE_MS } = {},
) {
  return magnitude >= threshold && now - lastShakeAt >= debounceMs;
}

/** Na mira vale qualquer jogador da sala, menos o próprio portador. */
export function canPassTo(ids: string[], current: string, target: string) {
  return target !== current && ids.includes(target);
}

export type Point = { x: number; y: number };
export type AimCandidate = Point & { id: string };

/** Coordenadas da mira em % da mesa (quadrada, então x e y têm a mesma escala). */
export const AIM_HIT_RADIUS = 10;
export const AIM_MIN_DRAG = 6;
export const AIM_MAX_ANGLE_DEG = 30;

/**
 * Alvo da mira: o jogador sob o dedo ou, sem ninguém sob ele, o mais alinhado com a direção do arrasto
 * (a partir da bomba, `origin`) dentro de `AIM_MAX_ANGLE_DEG`. Arrasto curto demais não mira ninguém.
 */
export function pickAimTarget(origin: Point, pointer: Point, candidates: AimCandidate[]): string | null {
  let closest: { id: string; distance: number } | null = null;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - pointer.x, candidate.y - pointer.y);
    if (distance <= AIM_HIT_RADIUS && (!closest || distance < closest.distance)) closest = { id: candidate.id, distance };
  }
  if (closest) return closest.id;

  const dragX = pointer.x - origin.x;
  const dragY = pointer.y - origin.y;
  const dragLength = Math.hypot(dragX, dragY);
  if (dragLength < AIM_MIN_DRAG) return null;
  let best: { id: string; angle: number } | null = null;
  for (const candidate of candidates) {
    const toX = candidate.x - origin.x;
    const toY = candidate.y - origin.y;
    const toLength = Math.hypot(toX, toY);
    if (toLength === 0) continue;
    const cos = Math.max(-1, Math.min(1, (toX * dragX + toY * dragY) / (toLength * dragLength)));
    const angle = (Math.acos(cos) * 180) / Math.PI;
    if (angle <= AIM_MAX_ANGLE_DEG && (!best || angle < best.angle)) best = { id: candidate.id, angle };
  }
  return best?.id ?? null;
}
