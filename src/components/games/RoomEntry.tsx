import { LogIn, Plus } from "lucide-react";
import { BottomDock } from "@/components/BottomDock";
import { Side } from "@/components/SidePanel";
import { GameButton } from "@/components/games/GameButton";
import { GameIcon } from "@/components/games/GameIcon";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { roomDescriptionClass } from "@/components/games/room-styles";
import { games } from "@/constants/games";
import { useGameStore, type RoomGame } from "@/lib/store";

type RoomEntryProps = {
  game: RoomGame;
  heading: string;
  description: string;
  /** Regras em uma linha cada: mínimo de jogadores, como se vence. */
  tags: string[];
  onCreate: () => void;
  onJoin: () => void;
  onJoinListed: (pin: string) => void;
};

/** Tela de entrada padrão dos jogos com sala: capa do jogo, regras, salas abertas e rodapé com criar/entrar. */
export function RoomEntry({ game, heading, description, tags, onCreate, onJoin, onJoinListed }: RoomEntryProps) {
  const name = useGameStore((state) => state.profile.name);
  const color = games.find((item) => item.id === game)?.color;

  return (
    <div className="flex w-full flex-1 flex-col">
      <section className="mx-auto grid w-full max-w-[420px] items-start gap-5 pb-4 md:max-w-none md:grid-cols-2 md:gap-12 md:py-6 lg:max-w-[720px] lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-3.5">
          <div
            className="grid h-[150px] lg:h-[260px] place-items-center rounded-2xl border-2"
            style={{ borderColor: color, background: `radial-gradient(color-mix(in srgb, ${color} 25%, var(--background)), var(--background))` }}>
            <GameIcon id={game} size={96} />
          </div>
          <h2 className="font-game-pixel text-[22px] leading-snug font-bold text-white">{heading}</h2>
          <p className={`${roomDescriptionClass} !mb-0`}>{description}</p>
          <ul aria-label="Regras" className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <li key={tag} className="rounded-full border border-border px-3 py-1.5 text-xs">
                {tag}
              </li>
            ))}
          </ul>
          {!name.trim() && <p className="text-sm text-[#ffd0d0]">Defina seu nome pelo perfil na barra superior antes de entrar em uma sala.</p>}
        </div>
        <Side slot="info">
          <RoomDirectory game={game} isHosting={false} hostName="" hostAvatar="" pin="" disabled={!name.trim()} onJoin={onJoinListed} />
        </Side>
      </section>
      <BottomDock>
        <GameButton variant="game" onClick={onCreate}>
          <Plus /> Criar sala
        </GameButton>
        <GameButton variant="info" onClick={onJoin}>
          <LogIn /> Entrar na sala
        </GameButton>
      </BottomDock>
    </div>
  );
}
