import { GameIcon } from "@/components/games/GameIcon";

export type FinalEntry = { id: string; name: string; avatar: string; points: number };

const heights = ["h-28", "h-20", "h-14"];
const formatPoints = (points: number) => `${points} ${points === 1 ? "pt" : "pts"}`;

/** Fim de jogo: troféu, campeão, os três primeiros no pódio (2º, 1º, 3º) e os demais em lista. */
export function FinalPodium({
  entries,
  subtitle,
  title,
  format = formatPoints,
  lowerIsBetter = false,
}: {
  entries: FinalEntry[];
  subtitle?: string;
  /** Troca a frase do campeão (quando o vencedor não é só quem tem mais pontos). */
  title?: string;
  format?: (points: number) => string;
  /** A pontuação é um erro: vence quem tem menos. */
  lowerIsBetter?: boolean;
}) {
  const direction = lowerIsBetter ? -1 : 1;
  const ranked = [...entries]
    .sort((a, b) => (b.points - a.points) * direction)
    .map((entry, _, all) => ({ ...entry, rank: all.filter((other) => (other.points - entry.points) * direction > 0).length + 1 }));
  const champions = ranked.filter((entry) => entry.rank === 1);
  const podium = ranked.slice(0, 3);
  // Pódio clássico, menos com empate: aí a ordem é a da classificação.
  const distinct = podium.length === 3 && new Set(podium.map((entry) => entry.rank)).size === 3;
  const order = distinct ? [podium[1], podium[0], podium[2]] : podium;

  return (
    <>
      <GameIcon id="trofeu" size={72} />
      <h2 className="font-game-pixel text-xl leading-snug">
        {title ??
          (champions.length === 1
            ? `${champions[0].name} é o campeão!`
            : champions.length > 1
              ? `Empate no topo: ${champions.map((entry) => entry.name).join(", ")}`
              : "Partida encerrada")}
      </h2>
      {subtitle && <p className="-mt-2 text-sm text-muted-foreground">{subtitle}</p>}
      <ol aria-label="Pódio" className="flex w-full items-end justify-center gap-2">
        {order.map((entry) => (
          <li key={entry.id} className="flex w-[30%] flex-col items-center gap-1.5">
            <span className="text-3xl" aria-hidden="true">
              {entry.avatar}
            </span>
            <span className="max-w-full truncate text-sm">{entry.name}</span>
            <span className="font-game-pixel text-xs text-[#fdcb6e]">{format(entry.points)}</span>
            <div
              className={`grid w-full place-items-center rounded-t-md border-2 border-[#fdcb6e] bg-[#150d33] font-game-pixel text-2xl text-[#fdcb6e] ${heights[entry.rank - 1] ?? "h-12"}`}>
              {entry.rank}º
            </div>
          </li>
        ))}
      </ol>
      {ranked.length > 3 && (
        <ol aria-label="Demais colocações" start={4} className="grid w-full gap-1.5 text-left text-sm">
          {ranked.slice(3).map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2">
              <span className="font-game-pixel text-xs text-muted-foreground">{entry.rank}º</span>
              <span aria-hidden="true">{entry.avatar}</span>
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              <span className="font-game-pixel text-xs text-[#fdcb6e]">{format(entry.points)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
