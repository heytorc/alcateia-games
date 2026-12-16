import { RoomEntry } from "@/components/games/RoomEntry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Play, RotateCcw, SkipForward } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { celebrate, GameHeader, Shell } from "@/components";
import { playExplosionSound, playSuccessHorn, playTickSound } from "@/lib/audio";
import { supabase } from "@/lib/realtime";
import {
  mistakeReplay,
  nextLevel,
  play,
  removePlayer,
  startGame,
  STARTING_LIVES,
  type OrdemState,
  type ReplayEntry,
} from "@/lib/ordem-silenciosa-rules";
import { createRoomPin, tabClientId } from "@/lib/utils";
import { GameIcon } from "@/components/games/GameIcon";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { useGameStore } from "@/lib/store";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { gameMainClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { useShortcut } from "@/hooks/useShortcut";
import { useRoomWake } from "@/hooks/useRoomWake";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { BottomDock, DockNote } from "@/components/BottomDock";
import { ShareButton } from "@/components/games/ShareButton";
import { StatRow } from "@/components/games/StatRow";
import { RoomLobby } from "@/components/games/RoomLobby";
import { CardTable, MistakeReplay, PlayingCard, type Seat } from "@/components/games/OrdemTable";

type Person = { name: string; avatar: string };
/**
 * A presença só diz quem está na sala (e quem é o anfitrião). O estado da partida vai por broadcast: regravar a
 * presença a cada jogada fazia outros aparelhos perderem o anfitrião da lista por alguns instantes.
 */
type OrdemPresence = Person & { host?: boolean };

/** Cópia local da partida no aparelho do anfitrião: se a página dele recarregar, a partida continua. */
const savedGameKey = (pin: string) => `alcateia-ordem-${pin}`;
function readSavedGame(pin: string): OrdemState | null {
  try {
    return JSON.parse(localStorage.getItem(savedGameKey(pin)) ?? "null") as OrdemState | null;
  } catch {
    return null;
  }
}
function writeSavedGame(pin: string, game: OrdemState | null) {
  try {
    if (game) localStorage.setItem(savedGameKey(pin), JSON.stringify(game));
    else localStorage.removeItem(savedGameKey(pin));
  } catch {
    // armazenamento cheio ou bloqueado: a partida segue só na memória
  }
}

export function OrdemGame() {
  const navigate = useNavigate();
  const [room, setRoom] = useState("");
  const [joined, setJoined] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const online = useOnline();
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<Record<string, Person>>({});
  /** Todos que já passaram pela sala, para nomear quem errou mesmo depois de sair. */
  const [known, setKnown] = useState<Record<string, Person>>({});
  const [game, setGame] = useState<OrdemState | null>(null);
  /** Só o anfitrião processa jogadas: sem ele na lista da sala, a mesa avisa (o toque continua sendo enviado). */
  const [hostOnline, setHostOnline] = useState(true);
  /** A presença pode oscilar por um instante numa reconexão: o aviso só aparece se o anfitrião sumir por mais tempo. */
  const [hostAway, setHostAway] = useState(false);
  useEffect(() => {
    if (hostOnline) {
      setHostAway(false);
      return;
    }
    const timer = window.setTimeout(() => setHostAway(true), 3000);
    return () => window.clearTimeout(timer);
  }, [hostOnline]);
  /** Replay do último erro por cima da mesa (`id` reinicia a animação a cada erro). */
  const [replay, setReplay] = useState<{ id: number; entries: ReplayEntry[] } | null>(null);
  const closeReplay = useCallback(() => setReplay(null), []);
  // id estável na aba: quem recarrega a página continua com a mesma mão
  const playerId = useRef(tabClientId());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const gameRef = useRef<OrdemState | null>(null);
  gameRef.current = game;
  const { profile, soundEnabled, setLastRoom } = useGameStore();

  useRestoreRoom("ordem", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("ordem", restoredPin));
  });

  const roster: PlayerListItem[] = Object.entries(players).map(([id, player]) => ({
    id,
    ...player,
    tag: id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
  }));
  const people = useMemo(() => ({ ...known, ...players }), [known, players]);
  const nameOf = (id: string) => people[id]?.name ?? "Jogador que saiu";
  const personOf = useCallback((id: string) => people[id] ?? { name: "Jogador que saiu", avatar: "🐺" }, [people]);
  const myHand = game?.hands[playerId.current] ?? [];
  const lastPlayed = game?.pile.at(-1);

  // Feedback de cada mudança de estado (erro, nível concluído, fim de jogo) em todos os aparelhos.
  const previous = useRef<OrdemState | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = game;
    if (!game || !before) return;
    if (game.lives < before.lives) {
      setReplay({ id: Date.now(), entries: mistakeReplay(game) });
      playExplosionSound(soundEnabled);
      if ("vibrate" in navigator) navigator.vibrate([80, 60, 80]);
    } else if (game.pile.length > before.pile.length) playTickSound(soundEnabled);
    // sem confete quando o nível fecha justamente por um erro (o replay do erro já ocupa a mesa)
    const cleanFinish = game.lives === before.lives && (game.status === "level-done" || game.status === "won");
    if (game.status !== before.status && cleanFinish) {
      celebrate();
      playSuccessHorn(soundEnabled);
    }
  }, [game, soundEnabled]);

  /** Só o anfitrião muda o estado: aplica, guarda numa cópia local e transmite a todos. */
  const publish = async (next: OrdemState | null) => {
    setGame(next);
    gameRef.current = next;
    writeSavedGame(room, next);
    await channelRef.current?.send({ type: "broadcast", event: "state", payload: { game: next } });
  };
  const sharedRef = useRef({ isHost, publish });
  sharedRef.current = { isHost, publish };

  // Ao voltar do segundo plano: recria o canal caído ou pede a partida atual ao anfitrião.
  const reconnectKey = useRoomWake(channelRef, joined, () => {
    if (!sharedRef.current.isHost) void channelRef.current?.send({ type: "broadcast", event: "sync-request", payload: {} });
  });

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`ordem:${room}`, { config: { presence: { key: playerId.current } } });
    const syncLobby = () => {
      const presence = channel.presenceState<OrdemPresence>();
      const current = Object.fromEntries(
        Object.entries(presence).map(([id, entries]) => [
          id,
          { name: entries[0]?.name ?? "Jogador", avatar: entries[0]?.avatar ?? "🐺" },
        ]),
      );
      setPlayers(current);
      setKnown((previous) => ({ ...previous, ...current }));
      setHostOnline(
        Object.values(presence)
          .flat()
          .some((entry) => entry.host),
      );
    };
    channel
      .on("presence", { event: "sync" }, syncLobby)
      .on("presence", { event: "join" }, () => {
        syncLobby();
        // Quem chega (ou volta) recebe a partida em andamento.
        const current = gameRef.current;
        if (sharedRef.current.isHost && current)
          void channel.send({ type: "broadcast", event: "state", payload: { game: current } });
      })
      .on("presence", { event: "leave" }, ({ key }: { key: string }) => {
        syncLobby();
        const current = gameRef.current;
        // Atualizar a presença (track) também gera um "leave" da mesma chave: só sai quem sumiu do estado.
        const gone = !(key in channel.presenceState());
        if (gone && sharedRef.current.isHost && current && key in current.hands)
          void sharedRef.current.publish(removePlayer(current, key));
      })
      .on("broadcast", { event: "state" }, ({ payload }: { payload: { game: OrdemState | null } }) => {
        if (!sharedRef.current.isHost) setGame(payload.game);
      })
      .on("broadcast", { event: "sync-request" }, () => {
        const current = gameRef.current;
        if (sharedRef.current.isHost && current)
          void channel.send({ type: "broadcast", event: "state", payload: { game: current } });
      })
      .on("broadcast", { event: "play-request" }, ({ payload }: { payload: { playerId: string } }) => {
        const current = gameRef.current;
        if (sharedRef.current.isHost && current) void sharedRef.current.publish(play(current, payload.playerId));
      })
      .on("broadcast", { event: "room-closed" }, () => {
        setJoined(false);
        setRoomClosed(true);
        setGame(null);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        setLastRoom(room, "ordem");
        const host = sharedRef.current.isHost;
        // A presença é gravada uma vez por conexão; a partida não vai nela.
        await channel.track({ name: profile.name.trim(), avatar: profile.avatar, pin: room, ...(host ? { host: true } : {}) });
        syncLobby();
        // O anfitrião que voltou (recarregou a página, reconectou) retoma a partida e ressincroniza todos;
        // os demais pedem o estado atual a ele.
        const resumed = host ? (gameRef.current ?? readSavedGame(room)) : null;
        if (resumed) await sharedRef.current.publish(resumed);
        if (!host) await channel.send({ type: "broadcast", event: "sync-request", payload: {} });
      });
    channelRef.current = channel;
    return () => {
      void client.removeChannel(channel);
    };
  }, [joined, profile.avatar, profile.name, room, reconnectKey]);

  const joinListedRoom = (listedRoom: string) => {
    if (!profile.name.trim()) return;
    setRoom(listedRoom);
    setIsHost(false);
    setJoined(true);
  };

  const createRoom = () => {
    if (!profile.name.trim()) return;
    const newPin = createRoomPin();
    setRoom(newPin);
    setRoomClosed(false);
    setIsHost(true);
    setHostRoom("ordem", newPin, true);
    setJoined(true);
    navigate(`?pin=${newPin}`);
  };

  const joinRoom = () => {
    if (!profile.name.trim() || !room.trim()) return;
    setRoomClosed(false);
    setIsHost(false);
    setJoined(true);
    navigate(`?pin=${room}`);
  };

  const playCard = async () => {
    if (!game || game.status !== "playing" || myHand.length === 0) return;
    if (isHost) await publish(play(game, playerId.current));
    else await channelRef.current?.send({ type: "broadcast", event: "play-request", payload: { playerId: playerId.current } });
  };

  useShortcut((event) => {
    if (event.key !== " ") return;
    void playCard();
    return true;
  });

  const resetRoomState = () => {
    setJoined(false);
    setLastRoom(null, null);
    setGame(null);
    navigate({ search: "" }, { replace: true });
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    setHostRoom("ordem", room, false);
    writeSavedGame(room, null);
    resetRoomState();
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    resetRoomState();
  };

  const leaveConfig = { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom };
  const playerIds = Object.keys(players);

  if (!online && !joined) return <ErrorPage kind="offline" />;
  if (!supabase) return <ErrorPage kind="multiplayer" />;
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
  if (!joined)
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader
            title="Ordem"
          />
          <RoomEntry
            game="ordem"
            heading="Em ordem, sem falar"
            description="Joguem as cartas do menor para o maior número, só no olhar."
            tags={["2+ jogadores", "3 vidas"]}
            onCreate={createRoom}
            onJoin={() => setJoinDialogOpen(true)}
            onJoinListed={joinListedRoom}
          />
          <JoinRoomDialog
            open={joinDialogOpen}
            onOpenChange={setJoinDialogOpen}
            pin={room}
            onPinChange={setRoom}
            onConfirm={joinRoom}
          />
        </main>
      </Shell>
    );

  if (!game)
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader title="Ordem" room={{ pin: room, players: roster }} leave={leaveConfig} />
          <RoomLobby
            game="ordem"
            pin={room}
            players={roster}
            isHost={isHost}
            action={
              <GameButton variant="game" disabled={playerIds.length < 2} onClick={() => publish(startGame(playerIds))}>
                <Play /> Iniciar
              </GameButton>
            }
            tags={[`${STARTING_LIVES} vidas`, "Nível 1: uma carta", `Último nível: ${playerIds.length <= 2 ? 12 : playerIds.length === 3 ? 10 : 8}`]}
            hint={isHost && playerIds.length < 2 && "É preciso pelo menos 2 jogadores na sala."}>
            <RoomDirectory
              game="ordem"
              isHosting={isHost}
              showList={false}
              hostName={profile.name}
              hostAvatar={profile.avatar}
              pin={room}
              onJoin={() => undefined}
            />
          </RoomLobby>
        </main>
      </Shell>
    );

  const over = game.status === "won" || game.status === "lost";
  const waitingHost = !isHost && hostAway;
  const mistake = game.lastMistake;
  const seats: Seat[] = Object.entries(game.hands).map(([id, hand]) => ({
    id,
    name: nameOf(id),
    avatar: people[id]?.avatar ?? "🐺",
    cards: hand.length,
    self: id === playerId.current,
  }));
  // o replay do erro roda em cima da mesa; o quadro de nível ou de fim só entra depois dele
  const panel = !replay && (over || game.status === "level-done") ? game.status : null;
  const outcome = game.status === "won" ? "A alcateia venceu!" : `Chegaram ao nível ${game.level}`;
  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader
          title="Ordem"
          subtitle={over ? "Fim de jogo" : `Nível ${game.level} de ${game.maxLevel}`}
          room={{ pin: room, players: roster }}
          leave={leaveConfig}
        />
        <section className="mx-auto mb-4 flex w-full max-w-[520px] flex-1 flex-col items-center gap-3.5 text-center">
          <StatRow
            stats={[
              { label: "Nível", value: `${game.level}/${game.maxLevel}` },
              {
                label: "Vidas",
                value: (
                  <span role="img" className="flex items-center gap-1" aria-label={`${game.lives} de ${STARTING_LIVES} vidas`}>
                    {Array.from({ length: STARTING_LIVES }, (_, index) => (
                      <GameIcon key={index} id="vida" size={24} className={index < game.lives ? "" : "opacity-20 grayscale"} />
                    ))}
                  </span>
                ),
              },
            ]}
          />

          {panel ? (
            <div className="flex w-full flex-1 flex-col items-center justify-center gap-4">
              {panel !== "lost" && <GameIcon id="trofeu" size={88} />}
              <h2 className={`font-game-pixel text-xl leading-snug ${panel === "level-done" ? "text-[#7dffb0]" : ""}`}>
                {panel === "level-done" ? `Nível ${game.level} concluído!` : outcome}
              </h2>
              <p className="text-sm text-muted-foreground">
                {panel === "level-done"
                  ? `Vem aí o nível ${game.level + 1}.`
                  : panel === "won"
                    ? `Todos os ${game.maxLevel} níveis em ordem e em silêncio.`
                    : "As vidas acabaram. Tentem de novo, no ritmo da alcateia."}
              </p>
            </div>
          ) : (
            <div className="flex w-full flex-1 items-center py-4">
              <CardTable seats={seats} pile={game.pile}>
                <AnimatePresence>
                  {replay && <MistakeReplay key={replay.id} entries={replay.entries} people={personOf} onClose={closeReplay} />}
                </AnimatePresence>
              </CardTable>
            </div>
          )}
          <p className="sr-only" aria-live="polite">
            {lastPlayed && `${nameOf(lastPlayed.by)} jogou ${lastPlayed.card}.`}
            {mistake &&
              lastPlayed?.card === mistake.card &&
              ` Fora de ordem: ${Object.entries(mistake.discarded)
                .map(([id, cards]) => `${nameOf(id)} tinha ${cards.join(", ")}`)
                .join(" e ")}. O grupo perdeu uma vida.`}
          </p>

          {waitingHost && (
            <p role="status" className="w-full rounded-md border border-[#fdcb6e] bg-[#2a220f] p-3 text-sm text-[#ffe9a8]">
              O anfitrião saiu da sala. As jogadas voltam quando ele reconectar.
            </p>
          )}
        </section>

        <BottomDock>
          {game.status === "playing" ? (
            myHand.length > 0 ? (
              <>
                <span className="text-xs text-muted-foreground">Sua mão · toque na carta mais baixa para jogar<span className="hidden lg:inline"> (Espaço)</span></span>
                <div className="flex flex-wrap justify-center gap-2">
                  {myHand.map((card, index) =>
                    index === 0 ? (
                      <motion.button
                        key={card}
                        type="button"
                        onClick={playCard}
                        aria-label={`Jogar a carta ${card}`}
                        whileHover={{ y: -6 }}
                        whileTap={{ scale: 0.92 }}
                        className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#00e5ff]">
                        <PlayingCard value={card} size="lg" className="shadow-[0_0_0_2px_#00e5ff,0_0_18px_#00e5ff99]" />
                      </motion.button>
                    ) : (
                      <PlayingCard key={card} value={card} size="lg" className="opacity-60" />
                    ),
                  )}
                </div>
              </>
            ) : (
              <DockNote>
                {game.hands[playerId.current] ? "Suas cartas acabaram. Aguarde os outros." : "Você entrou no meio: acompanhe até o próximo nível."}
              </DockNote>
            )
          ) : over ? (
            <>
              {isHost && (
                <GameButton variant="game" onClick={() => publish(null)}>
                  <RotateCcw /> Jogar de novo
                </GameButton>
              )}
              <ShareButton
                title="Ordem silenciosa"
                text={`Ordem silenciosa: ${game.status === "won" ? outcome : `${outcome}.`} Joga com a gente!`}
                url={`${window.location.origin}${import.meta.env.BASE_URL}ordem?pin=${room}`}
              />
            </>
          ) : isHost ? (
            <GameButton variant="game" onClick={() => publish(nextLevel(game, playerIds))}>
              <SkipForward /> Nível {game.level + 1}
            </GameButton>
          ) : (
            <DockNote>Aguarde o anfitrião iniciar o próximo nível.</DockNote>
          )}
        </BottomDock>
      </main>
    </Shell>
  );
}
