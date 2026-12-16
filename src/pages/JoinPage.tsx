import { useEffect, useState, type FormEvent } from "react";
import { LogIn } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { BrandPage } from "@/components/BrandPage";
import { GameButton } from "@/components/games/GameButton";
import { RoomRow, type RoomListing } from "@/components/games/RoomDirectory";
import { InputOTP } from "@/components/ui/input-otp";
import { games } from "@/constants/games";
import { supabase } from "@/lib/realtime";
import { useGameStore } from "@/lib/store";

const roomGames = games.filter((game) => !game.local);

/**
 * Salas abertas de todos os jogos. Cada jogo tem o próprio canal e o PIN não diz de qual é,
 * então é por esta lista que um PIN digitado vira a rota certa.
 */
function useOpenRooms() {
  const [rooms, setRooms] = useState<Record<string, RoomListing[]>>({});

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channels = roomGames.map((game) => {
      const channel = client.channel(`rooms:${game.id}`);
      channel
        .on("presence", { event: "sync" }, () => {
          const listed = Object.values(channel.presenceState<RoomListing>()).flat().filter((entry) => entry.pin);
          setRooms((current) => ({ ...current, [game.id]: listed }));
        })
        .subscribe();
      return channel;
    });
    return () => channels.forEach((channel) => void client.removeChannel(channel));
  }, []);

  return roomGames.flatMap((game) =>
    (rooms[game.id] ?? [])
      .filter((room, index, list) => list.findIndex((other) => other.pin === room.pin) === index)
      .map((room) => ({ game, room })),
  );
}

export function JoinPage() {
  const name = useGameStore((state) => state.profile.name.trim());
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [notFound, setNotFound] = useState(false);
  const rooms = useOpenRooms();

  const join = (event: FormEvent) => {
    event.preventDefault();
    const found = rooms.find((entry) => entry.room.pin === pin);
    if (found) navigate(`/${found.game.id}?pin=${pin}`);
    else setNotFound(true);
  };

  return (
    <BrandPage title="Entrar na sala">
      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="flex flex-col gap-3.5">
      <p className="text-sm text-muted-foreground">Digite o PIN de 4 números que o anfitrião mostrou.</p>
      <form onSubmit={join} className="flex flex-col items-center gap-3.5">
        <InputOTP
          maxLength={4}
          value={pin}
          onChange={(event) => {
            setPin(event.target.value.replace(/\D/g, "").slice(0, 4));
            setNotFound(false);
          }}
        />
        <GameButton type="submit" variant="game" className="w-full" disabled={!name || pin.length < 4}>
          <LogIn /> Entrar
        </GameButton>
      </form>
      {!name && (
        <p className="text-sm text-[#ffd0d0]">
          Defina seu nome na aba <Link to="/perfil" className="underline">Perfil</Link> antes de entrar.
        </p>
      )}
      <p role="status" className="text-sm text-[#ffd0d0] empty:hidden">
        {notFound ? "Nenhuma sala aberta com esse PIN. Se a partida já começou, peça o link ao anfitrião." : ""}
      </p>
      </div>
      <div className="flex flex-col gap-3.5">
      <h2 className="mt-2 lg:mt-0 font-game-pixel text-[13px] font-bold text-white">Salas abertas</h2>
      {rooms.length === 0 ? (
        <p className="rounded-md border border-dashed border-white/15 px-3 py-4 text-center text-xs text-[#aaa3c0]">
          {supabase ? "Nenhuma sala aberta agora." : "Multiplayer indisponível neste ambiente."}
        </p>
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2">
          {rooms.map(({ game, room }) => (
            <li key={`${game.id}-${room.pin}`}>
              <RoomRow room={room} label={game.short ?? game.title} disabled={!name} onJoin={() => navigate(`/${game.id}?pin=${room.pin}`)} />
            </li>
          ))}
        </ul>
      )}
      </div>
      </div>
    </BrandPage>
  );
}
