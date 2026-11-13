import { Bomb, Flame } from "lucide-react";
import type { Scores } from "@/lib/batata-rules";
import type { PlayerListItem } from "@/components/games/PlayerList";

type BatataTableProps = {
  players: PlayerListItem[];
  selfId: string;
  /** Quem está com a batata (sempre visível). */
  holderId: string | null;
  /** Quem acabou de explodir; troca a bomba pelo fogo. */
  explodedId: string | null;
  scores: Scores;
};

const RADIUS_PERCENT = 38;

/** Mesa da Batata Quente: os jogadores em roda (mesma ordem em todos os aparelhos) e a bomba no centro. */
export function BatataTable({ players, selfId, holderId, explodedId, scores }: BatataTableProps) {
  const ring = [...players].sort((a, b) => a.id.localeCompare(b.id));
  const Center = explodedId ? Flame : Bomb;
  return (
    <div
      className="neon-box relative aspect-square w-full max-w-[290px] rounded-full sm:max-w-[380px] border border-dashed border-[#4a34a8] bg-[#150d33]"
      role="group"
      aria-label="Mesa da Batata Quente">
      <Center
        aria-hidden="true"
        className={`absolute top-1/2 left-1/2 size-14 -translate-x-1/2 -translate-y-1/2 ${explodedId ? "text-[#ef4444]" : "text-[#ff3ea5] motion-safe:animate-pulse"}`}
      />
      {ring.map((player, index) => {
        const angle = (-90 + (360 * index) / ring.length) * (Math.PI / 180);
        const x = 50 + RADIUS_PERCENT * Math.cos(angle);
        const y = 50 + RADIUS_PERCENT * Math.sin(angle);
        const holding = player.id === holderId;
        const exploded = player.id === explodedId;
        const score = scores[player.id] ?? 0;
        return (
          <div
            key={player.id}
            className="absolute flex w-[76px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 text-center"
            style={{ left: `${x}%`, top: `${y}%` }}>
            <span
              className={`flex size-12 items-center justify-center rounded-full border-2 text-2xl ${
                exploded
                  ? "border-[#ef4444] bg-[#3a1216]"
                  : holding
                    ? "border-[#ff3ea5] bg-[#3a1030] motion-safe:animate-pulse"
                    : "border-[#6d5fa0] bg-[#1f1830]"
              }`}>
              {player.avatar}
            </span>
            <span className="w-full truncate text-[11px] leading-tight text-[#e9e4f5]">
              {player.name}
              {player.id === selfId && <span className="text-[#22d3ee]"> (você)</span>}
            </span>
            <span className={`text-[11px] leading-none ${score < 0 ? "text-[#fca5a5]" : "text-[#a99fc4]"}`}>
              {score} pt{Math.abs(score) === 1 ? "" : "s"}
            </span>
            <span className="sr-only">
              {exploded ? "Explodiu" : holding ? "Está com a batata" : "Aguardando"}
            </span>
          </div>
        );
      })}
    </div>
  );
}
