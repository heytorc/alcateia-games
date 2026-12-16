import { useState } from "react";
import { Users } from "lucide-react";

import { BottomSheet } from "@/components/BottomSheet";
import { Side, useHasSide } from "@/components/SidePanel";
import { GameButton } from "@/components/games/GameButton";
import { PlayerList, type PlayerListItem } from "@/components/games/PlayerList";
import { RoomPin } from "@/components/games/RoomPin";

export type RoomInfo = { pin: string; players: PlayerListItem[]; max?: number };

/** Ícone da sala com contador; ao tocar abre uma folha na base com o PIN e os participantes. No computador, a lista fica no painel. */
export function RoomPlayers({ pin, players, max = 8 }: RoomInfo) {
  const [open, setOpen] = useState(false);
  const side = useHasSide();

  if (side)
    return (
      <Side slot="info">
        <section data-players aria-label="Jogadores" className="flex flex-col gap-2.5">
          <h2 className="flex justify-between font-game-pixel text-xs">
            Jogadores <span className="text-muted-foreground">{players.length} de {max}</span>
          </h2>
          <PlayerList bare players={players} max={max} />
        </section>
      </Side>
    );

  return (
    <>
      <GameButton
        variant="special"
        size="icon"
        aria-label={`Participantes da sala: ${players.length} de ${max}`}
        className="relative overflow-visible"
        onClick={() => setOpen(true)}>
        <Users />
        <span className="absolute -top-2 -right-2 grid min-w-5 place-items-center rounded-md border-2 border-black bg-accent px-1 font-game-pixel text-[10px] leading-4 text-accent-foreground">
          {players.length}
        </span>
      </GameButton>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={`Jogadores ${players.length}/${max}`}
        footer={
          <GameButton variant="special" className="w-full" onClick={() => setOpen(false)}>
            Fechar
          </GameButton>
        }>
        <div className="mb-4">
          <RoomPin pin={pin} />
        </div>
        <PlayerList bare players={players} max={max} />
      </BottomSheet>
    </>
  );
}
