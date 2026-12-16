import { DigitKeys } from "@/hooks/useShortcut";
import { RoomEntry } from "@/components/games/RoomEntry";
import { useEffect, useRef, useState } from "react";
import { GameIcon } from "@/components/games/GameIcon";

import { Check, Eye, Flag, RotateCcw, Play } from "lucide-react";

import { useNavigate } from "react-router-dom";

import { GameHeader, Shell } from "@/components";

import { BottomDock, DockNote } from "@/components/BottomDock";
import { DoneChips } from "@/components/games/DoneChips";

import { wordBank as bundledWords } from "@/constants/impostor-words";

import { RoomDirectory } from "@/components/games/RoomDirectory";

import { supabase } from "@/lib/realtime";

import { useGameStore } from "@/lib/store";

import { createRoomPin, tabClientId } from "@/lib/utils";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useRoomWake } from "@/hooks/useRoomWake";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { gameMainClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { useWords } from "@/hooks/useWords";
import { impostorCaught, pickHint } from "@/lib/impostor-rules";
import { RoomLobby } from "@/components/games/RoomLobby";

/** `votedId` nulo remove o voto de `voterId`. */
function applyVote(votes: Record<string, string>, voterId: string, votedId: string | null) {
  const { [voterId]: _, ...rest } = votes;
  return votedId === null ? rest : { ...rest, [voterId]: votedId };
}

export function ImpostorGame() {
  const configured = Boolean(supabase);
  const online = useOnline();
  const words = useWords("impostor", bundledWords);
  const navigate = useNavigate();
  const [room, setRoom] = useState("");
  const [joined, setJoined] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<Array<{ id: string; name: string; avatar: string }>>([]);
  const [isImpostor, setIsImpostor] = useState(false);
  const [secretWord, setSecretWord] = useState("");
  const [gamePhase, setGamePhase] = useState<"LOBBY" | "PLAYING" | "RESULTS">("LOBBY");
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [impostorId, setImpostorId] = useState("");
  const [firstId, setFirstId] = useState("");
  const [hint, setHint] = useState("");
  const [round, setRound] = useState(0);
  /** Só neste aparelho: quem já leu o papel e passou para a votação. */
  const [voting, setVoting] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const [isJoinDialogOpen, setIsJoinDialogOpen] = useState(false);
  // id estável na aba: quem recarrega a página continua sendo o mesmo jogador (e o mesmo papel)
  const playerId = useRef(tabClientId());
  const roster: PlayerListItem[] = players.map((player) => ({
    ...player,
    tag: player.id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
  }));
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const usedWords = useRef<string[]>([]);
  const syncRef = useRef<RoomSync | null>(null);
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const { profile, setLastRoom } = useGameStore();

  useRestoreRoom("impostor", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("impostor", restoredPin));
  });

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`impostor:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => isHostRef.current,
      storageKey: syncStorageKey("impostor", room),
      resetEvents: ["round-start"],
      handlers: {
        "round-start": (payload) => {
          setGamePhase("PLAYING");
          setIsImpostor(payload.impostorId === playerId.current);
          setSecretWord(payload.word);
          setImpostorId(payload.impostorId);
          setFirstId(payload.firstId ?? "");
          setHint(payload.hint ?? "");
          setRound(payload.round ?? 1);
          setVoting(false);
          setVotes({});
        },
        vote: (payload) => setVotes((prev) => applyVote(prev, payload.voterId, payload.votedId)),
        "end-round": () => setGamePhase("RESULTS"),
      },
    });
    syncRef.current = sync;
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<{ name: string; avatar: string }>();
      setPlayers(
        Object.entries(state).map(([id, entries]) => ({
          id,
          name: entries[0]?.name ?? "Desconhecido",
          avatar: entries[0]?.avatar ?? "🐺",
        })),
      );
    });
    sync.attach();
    channel
      .on("broadcast", { event: "room-closed" }, () => {
        sync.clear();
        setJoined(false);
        setGamePhase("LOBBY");
        setRoomClosed(true);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ name: profile.name.trim(), avatar: profile.avatar, pin: room });
          setLastRoom(room, "impostor");
          // Reconectou ou recarregou: o anfitrião retoma a rodada salva; os demais pedem a atual a ele.
          if (isHostRef.current) sync.restore();
          else void sync.request();
        }
      });
    channelRef.current = channel;
    return () => {
      void client.removeChannel(channel);
    };
  }, [joined, profile.avatar, profile.name, room, reconnectKey]);
  const join = () => {
    if (!profile.name.trim() || !room.trim()) return;
    setIsHost(false);
    setJoined(true);
    navigate(`?pin=${room}`);
  };
  const createRoom = () => {
    if (!profile.name.trim()) return;
    const newPin = createRoomPin();
    setRoom(newPin);
    setIsHost(true);
    setHostRoom("impostor", newPin, true);
    setJoined(true);
    navigate(`?pin=${newPin}`);
  };
  const start = async () => {
    const channel = channelRef.current;
    if (!channel) return;
    const state = channel.presenceState<{ name: string }>();
    const ids = Object.keys(state);
    const impostorId = ids[Math.floor(Math.random() * ids.length)] ?? playerId.current;

    let word;
    do {
      word = words[Math.floor(Math.random() * words.length)];
    } while (usedWords.current.includes(word) && usedWords.current.length < words.length);
    usedWords.current.push(word);

    // Sorteia quem começa; se for o impostor, ele recebe uma palavra de apoio para disfarçar.
    const firstId = ids[Math.floor(Math.random() * ids.length)] ?? playerId.current;
    const hint = firstId === impostorId ? (pickHint(word) ?? "") : "";

    setGamePhase("PLAYING");
    setIsImpostor(impostorId === playerId.current);
    setSecretWord(word);
    setImpostorId(impostorId);
    setFirstId(firstId);
    setHint(hint);
    setRound(round + 1);
    setVoting(false);
    setVotes({});
    await syncRef.current?.send("round-start", { impostorId, word, firstId, hint, round: round + 1 });
  };
  const castVote = async (votedId: string | null) => {
    const channel = channelRef.current;
    if (!channel) return;

    setVotes((prev) => applyVote(prev, playerId.current, votedId));

    await syncRef.current?.send("vote", { voterId: playerId.current, votedId });
  };
  const endRound = async () => {
    const channel = channelRef.current;
    if (!channel) return;
    await syncRef.current?.send("end-round");
    setGamePhase("RESULTS");
  };
  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    syncRef.current?.clear();
    setHostRoom("impostor", room, false);
    setJoined(false);
    setGamePhase("LOBBY");
    navigate({ search: "" }, { replace: true });
    setLastRoom(null, null);
    usedWords.current = [];
    setRound(0);
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    setJoined(false);
    setLastRoom(null, null);
    navigate({ search: "" }, { replace: true });
  };
  const joinListedRoom = (listedRoom: string) => {
    if (!profile.name.trim()) return;
    setRoom(listedRoom);
    setIsHost(false);
    setJoined(true);
  };

  if (!online && !joined) return <ErrorPage kind="offline" />;
  if (!configured) return <ErrorPage kind="multiplayer" />;
  if (roomClosed)
    return (
      <ErrorPage
        kind="sala"
        pin={room}
        actions={[
          { label: "Encontrar outra sala", variant: "game", onClick: () => setRoomClosed(false) },
          { label: "Sair", variant: "special", to: "/" },
        ]}>
        O anfitrião encerrou a sala e todos os participantes foram desconectados.
      </ErrorPage>
    );
  const votesFor = (id: string) => Object.values(votes).filter((votedId) => votedId === id).length;
  const first = players.find((player) => player.id === firstId);
  const phase = gamePhase === "RESULTS" ? "resultado" : voting ? "votação" : "conversa";
  const caught = impostorCaught(votes, impostorId, players.map((player) => player.id));
  const bodyClass = "mx-auto mb-4 flex w-full max-w-[520px] flex-col items-center gap-3.5 text-center";
  const newRound = isHost && (
    <GameButton variant="info" onClick={start}>
      <RotateCcw /> Nova rodada
    </GameButton>
  );
  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader
          title="Impostor"
          subtitle={joined && gamePhase !== "LOBBY" ? `Rodada ${round} · ${phase}` : undefined}
          room={joined ? { pin: room, players: roster } : undefined}
          leave={joined ? { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom } : undefined}
        />
        {!joined ? (
          <>
            <RoomEntry
              game="impostor"
              heading="Quem não sabe a palavra?"
              description="Todos recebem a mesma palavra, menos o impostor. Conversem, desconfiem e votem."
              tags={["Melhor com 3+", "Blefe"]}
              onCreate={createRoom}
              onJoin={() => setIsJoinDialogOpen(true)}
              onJoinListed={joinListedRoom}
            />
            <JoinRoomDialog open={isJoinDialogOpen} onOpenChange={setIsJoinDialogOpen} pin={room} onPinChange={setRoom} onConfirm={join} />
          </>
        ) : gamePhase === "LOBBY" ? (
          <RoomLobby
            game="impostor"
            pin={room}
            players={roster}
            isHost={isHost}
            action={
              <GameButton variant="game" onClick={start}>
                <Play /> Começar rodada
              </GameButton>
            }>
            <RoomDirectory
                game="impostor"
                isHosting={isHost}
                showList={false}
                hostName={profile.name}
                hostAvatar={profile.avatar}
                pin={room}
                onJoin={() => undefined}
              />
          </RoomLobby>
        ) : gamePhase === "PLAYING" && !voting ? (
          <>
            {/* papel: um cartão só, do tamanho da tela, para não sobrar pista em volta */}
            <section
              className={`mx-auto mb-4 flex w-full max-w-[520px] flex-1 flex-col items-center justify-center gap-4 rounded-2xl border-2 p-4 text-center ${
                isImpostor
                  ? "border-[#ff4552] bg-[#1a0b1c] bg-[repeating-linear-gradient(135deg,rgba(255,69,82,0.1)_0_14px,transparent_14px_28px)] shadow-[0_0_20px_rgba(255,69,82,0.5)]"
                  : "border-border bg-card"
              }`}>
              {isImpostor ? (
                <>
                  <span className="rounded-md border-2 border-[#ff4552] px-2.5 py-1.5 font-game-pixel text-[11px] text-[#ffb3b8]">PAPEL SECRETO</span>
                  <GameIcon id="impostor" size={72} />
                </>
              ) : (
                <GameIcon id="ovelha" size={96} />
              )}
              <h2 className={`font-game-pixel text-[22px] leading-snug ${isImpostor ? "text-[#ff4552]" : "text-white"}`}>
                {isImpostor ? "Você é o impostor!" : "Você não é o impostor"}
              </h2>
              <p className="text-sm text-[#c2b9d1]">{isImpostor ? "Finja que sabe a palavra e não deixe ninguém desconfiar." : "A palavra secreta é:"}</p>
              <strong
                className={`grid min-h-[76px] w-full place-items-center rounded-lg border-2 bg-[#05040a] px-3 py-3 font-game-pixel text-[26px] tracking-[.12em] break-words [text-shadow:0_0_10px_currentColor] ${
                  isImpostor ? "border-[#ff4552] text-[#ff4552]" : "border-secondary text-secondary"
                }`}>
                {isImpostor ? "???" : secretWord}
              </strong>
              {firstId && (
                <p className="text-[13px] text-accent" aria-live="polite">
                  {firstId === playerId.current ? "Você começa a rodada!" : `Quem começa: ${first?.avatar ?? "🐺"} ${first?.name ?? "jogador"}`}
                </p>
              )}
              {isImpostor && firstId === playerId.current && hint && (
                <p className="text-[13px] text-accent">
                  Palavra de apoio para disfarçar: <strong>{hint}</strong>
                </p>
              )}
            </section>
            <BottomDock>
              <GameButton variant="game" onClick={() => setVoting(true)}>
                <Check /> Ir para a votação
              </GameButton>
              {newRound}
            </BottomDock>
          </>
        ) : gamePhase === "PLAYING" ? (
          <>
            <section className={bodyClass}>
              <h2 className="font-game-pixel text-xl text-accent [text-shadow:0_0_10px_var(--accent)]">Quem é o impostor?</h2>
              <p className="text-[13px] text-[#c2b9d1]">Toque em um jogador. Toque de novo para retirar o voto.</p>
              <DigitKeys
                onPick={(index) => {
                  const target = players.filter((player) => player.id !== playerId.current)[index];
                  if (!target) return;
                  const current = votes[playerId.current];
                  if (current === undefined || current === target.id) void castVote(current === target.id ? null : target.id);
                }}
              />
              <div className="grid w-full grid-cols-2 gap-2.5">
                {players
                  .filter((player) => player.id !== playerId.current)
                  .map((player, index) => {
                    const mine = votes[playerId.current] === player.id;
                    return (
                      <GameButton
                        key={player.id}
                        variant={mine ? "game" : "special"}
                        aria-pressed={mine}
                        onClick={() => castVote(mine ? null : player.id)}
                        disabled={votes[playerId.current] !== undefined && !mine}
                        className="min-h-16 min-w-0 px-2">
                        <span aria-hidden="true">{player.avatar}</span>
                        <span className="truncate">{player.name}</span>
                        <kbd className="hidden text-[10px] opacity-70 lg:inline">{index + 1}</kbd>
                        {votesFor(player.id) > 0 && (
                          <b className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-[11px] leading-none text-accent-foreground">
                            {votesFor(player.id)}
                            <span className="sr-only"> {votesFor(player.id) === 1 ? "voto" : "votos"}</span>
                          </b>
                        )}
                      </GameButton>
                    );
                  })}
              </div>
              <p className="text-[13px] text-secondary">
                {Object.keys(votes).length} de {players.length} votaram
              </p>
              <DoneChips label="Quem já votou" people={roster} done={(id) => votes[id] !== undefined} />
              <GameButton size="sm" variant="special" onClick={() => setVoting(false)}>
                <Eye /> Ver meu papel
              </GameButton>
            </section>
            <BottomDock>
              {isHost ? (
                <>
                  <GameButton variant="game" onClick={endRound}>
                    <Flag /> Encerrar rodada
                  </GameButton>
                  {newRound}
                </>
              ) : (
                <DockNote>Aguardando o anfitrião…</DockNote>
              )}
            </BottomDock>
          </>
        ) : (
          <>
            <section className={bodyClass}>
              <GameIcon id="votos" size={72} />
              <h2 className={`font-game-pixel text-xl leading-snug ${caught ? "text-[#7dffb0]" : "text-[#ff4552]"}`}>
                {caught ? "Pegaram o impostor!" : "O impostor escapou!"}
              </h2>
              <p className="text-sm text-[#c2b9d1]">
                A palavra era <b className="text-white">{secretWord}</b>
              </p>
              <ol aria-label="Votos por jogador" className="grid w-full gap-2 text-left">
                {[...players]
                  .sort((a, b) => votesFor(b.id) - votesFor(a.id))
                  .map((player) => {
                    const impostor = player.id === impostorId;
                    return (
                      <li
                        key={player.id}
                        className={`flex min-h-[58px] items-center gap-3 rounded-[10px] border-2 px-3 py-2 ${impostor ? "border-[#ff4552] bg-[#2a0f1c]" : "border-border bg-card"}`}>
                        <span aria-hidden="true" className="text-2xl">
                          {player.avatar}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <strong className="truncate">{player.name}</strong>
                          <small className="text-xs text-[#b9a9e6]">{impostor ? "Era o impostor" : "Inocente"}</small>
                        </span>
                        <span className="font-game-pixel text-sm text-accent">
                          {votesFor(player.id)} {votesFor(player.id) === 1 ? "voto" : "votos"}
                        </span>
                      </li>
                    );
                  })}
              </ol>
            </section>
            <BottomDock>
              {isHost ? (
                <GameButton variant="game" onClick={start}>
                  <RotateCcw /> Nova rodada
                </GameButton>
              ) : (
                <DockNote>Aguarde o anfitrião seguir.</DockNote>
              )}
            </BottomDock>
          </>
        )}
      </main>
    </Shell>
  );
}
