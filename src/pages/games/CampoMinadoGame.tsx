import { RoomEntry } from "@/components/games/RoomEntry";
import { BottomDock, DockNote } from "@/components/BottomDock";
import { useEffect, useRef, useState } from "react";
import { GameIcon } from "@/components/games/GameIcon";
import { Check, Eye, EyeOff, RotateCcw, Play } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { GameDialogFooter, GameHeader, Shell, Switch } from "@/components";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { DoneChips } from "@/components/games/DoneChips";
import { FinalPodium } from "@/components/games/FinalPodium";
import { ShareButton } from "@/components/games/ShareButton";
import { StatRow } from "@/components/games/StatRow";
import { supabase } from "@/lib/realtime";
import { useGameStore } from "@/lib/store";
import { playDigSound, playExplosionSound, playTickSound, playTimerEndSound } from "@/lib/audio";
import { tabClientId, createRoomPin } from "@/lib/utils";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useRoomWake } from "@/hooks/useRoomWake";
import { BottomSheet } from "@/components/BottomSheet";
import { IconCounter } from "@/components/IconCounter";
import { NeonSlider } from "@/components/NeonSlider";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { gameMainClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import { OrientationGuide } from "@/components/games/OrientationGuide";
import { PlayerLivesBar } from "@/components/games/PlayerLivesBar";
import { CampoMinadoGrid } from "@/components/games/CampoMinadoGrid";
import { applyClick, applyTimeout, createMatch, currentPlayerId, forfeit, turnRef, type Match } from "@/lib/campo-minado-rules";
import type { PlayerListItem } from "@/components/games/PlayerList";

interface PlayerState {
  id: string;
  name: string;
  avatar: string;
  ready: boolean;
  /** Bombas posicionadas no lobby; valem quando `ready`. */
  bombs: number[];
}

/** Turno em que a jogada foi feita; eventos antigos, sem turno, valem em qualquer um. */
const turnOf = (payload: { round?: number; turn?: number }) =>
  payload.round === undefined || payload.turn === undefined ? undefined : { round: payload.round, turn: payload.turn };

const TURN_GRACE_MS = 2500;
const formatLives = (lives: number) => `${lives} ${lives === 1 ? "vida" : "vidas"}`;

export function CampoMinadoGame() {
  const configured = Boolean(supabase);
  const online = useOnline();
  const navigate = useNavigate();
  const [room, setRoom] = useState("");
  const [joined, setJoined] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [roomClosed, setRoomClosed] = useState(false);
  const [isJoinDialogOpen, setIsJoinDialogOpen] = useState(false);
  const [isSettingsDialogOpen, setIsSettingsDialogOpen] = useState(false);
  const [orientationDismissed, setOrientationDismissed] = useState(false);

  // Game Config
  const [gridSize, setGridSize] = useState({ rows: 5, cols: 5 });
  const [maxLives, setMaxLives] = useState(3);
  const [bombsPerPlayer, setBombsPerPlayer] = useState(3);
  const [showMyBombs, setShowMyBombs] = useState(true);
  /** Só neste aparelho: esconde as próprias bombas durante a partida (ex.: tela à vista dos outros). */
  const [bombsHidden, setBombsHidden] = useState(false);
  // Tempo para escolher uma casa; desligado por padrão. Esgotado, o jogador perde uma vida e a vez passa.
  const [turnTimerEnabled, setTurnTimerEnabled] = useState(false);
  const [turnSeconds, setTurnSeconds] = useState(15);

  const playerId = useRef(tabClientId());

  // Gameplay State
  const [myBombs, setMyBombs] = useState<number[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [settledRound, setSettledRound] = useState(0);

  const gamePhase = !match ? "LOBBY" : match.result ? "RESULTS" : "PLAYING";
  const shuffling = Boolean(match && !match.result && match.round !== settledRound);
  const activeId = match && !shuffling ? currentPlayerId(match) : null;
  const isMyTurn = activeId === playerId.current;
  const matchRef = useRef<Match | null>(null);
  matchRef.current = match;
  // Lido pelos handlers do canal, que não são recriados a cada mudança de configuração.
  const sharedRef = useRef({ isHost, config: { gridSize, maxLives, bombsPerPlayer, showMyBombs, turnTimerEnabled, turnSeconds } });
  sharedRef.current = { isHost, config: { gridSize, maxLives, bombsPerPlayer, showMyBombs, turnTimerEnabled, turnSeconds } };

  const roster: PlayerListItem[] = players.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    tag: p.id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
    status: gamePhase === "LOBBY" ? (p.ready ? <>PRONTO <GameIcon id="ok" size={14} className="inline-block align-middle" /></> : "AGUARDA…") : match && p.id in match.lives ? `${p.id === activeId ? "VEZ · " : ""}${formatLives(match.lives[p.id])}` : p.id === activeId ? "VEZ" : undefined,
    active: p.id === activeId,
  }));
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const syncRef = useRef<RoomSync | null>(null);
  const { profile, soundEnabled, setLastRoom } = useGameStore();

  const applyConfig = (config: typeof sharedRef.current.config) => {
    setGridSize(config.gridSize);
    setMaxLives(config.maxLives);
    setBombsPerPlayer(config.bombsPerPlayer);
    setShowMyBombs(config.showMyBombs);
    setTurnTimerEnabled(config.turnTimerEnabled ?? false);
    setTurnSeconds(config.turnSeconds ?? 15);
  };

  const clearMatch = () => {
    setMatch(null);
    setSettledRound(0);
    setMyBombs([]);
  };

  useRestoreRoom("campo-minado", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("campo-minado", restoredPin));
  });

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;

    const channel = client.channel(`campo-minado:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => sharedRef.current.isHost,
      storageKey: syncStorageKey("campo-minado", room),
      resetEvents: ["start_game", "reset_game"],
      handlers: {
        update_config: (payload) => applyConfig(payload),
        start_game: (payload) => {
          applyConfig(payload.config);
          setSettledRound(0);
          setMatch(createMatch(payload.seed, payload.totalCells, payload.maxLives, payload.bombMap, payload.playerIds));
        },
        cell_click: (payload, { replay }) => {
          const { cellIndex, playerId: clickedPlayerId } = payload;
          const current = matchRef.current;
          if (!replay) {
            const next = current && applyClick(current, cellIndex, clickedPlayerId, turnOf(payload));
            if (!current || next === current) return;
            const sound = useGameStore.getState().soundEnabled;
            if (current.bombMap[cellIndex]) playExplosionSound(sound);
            else playDigSound(sound);
          }
          setMatch((prev) => prev && applyClick(prev, cellIndex, clickedPlayerId, turnOf(payload)));
        },
        turn_timeout: (payload, { replay }) => {
          setMatch((prev) => prev && applyTimeout(prev, payload.playerId, payload));
          if (!replay) playTimerEndSound(useGameStore.getState().soundEnabled);
        },
        forfeit: (payload) => setMatch((prev) => prev && forfeit(prev, payload.playerId)),
        reset_game: () => {
          clearMatch();
          channelRef.current
            ?.track({ name: profile.name.trim(), avatar: profile.avatar, ready: false })
            .catch(() => {});
        },
      },
    });
    syncRef.current = sync;

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<PlayerState>();
      setPlayers(
        Object.entries(state).map(([id, entries]) => ({
          id,
          name: entries[0]?.name ?? "Desconhecido",
          avatar: entries[0]?.avatar ?? "🐺",
          ready: entries[0]?.ready ?? false,
          bombs: entries[0]?.bombs ?? [],
        })),
      );
    });
    sync.attach();
    channel
      .on("broadcast", { event: "room-closed" }, () => {
        sync.clear();
        setJoined(false);
        clearMatch();
        setRoomClosed(true);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            name: profile.name.trim(),
            avatar: profile.avatar,
            ready: false,
          });
          setLastRoom(room, "campo-minado");
          // Reconectou ou recarregou: o anfitrião retoma a partida salva; os demais pedem a atual a ele.
          if (sharedRef.current.isHost) sync.restore();
          else void sync.request();
        }
      });

    channelRef.current = channel;
    return () => {
      void client.removeChannel(channel);
    };
  }, [joined, profile.avatar, profile.name, room, reconnectKey]);

  // Quem sai da sala na vez dele travaria a partida: o anfitrião o elimina após uma folga.
  const turnPlayerId = match ? currentPlayerId(match) : null;
  const turnPlayerPresent = players.some((p) => p.id === turnPlayerId);
  useEffect(() => {
    if (!isHost || !turnPlayerId || turnPlayerPresent) return;
    const timer = setTimeout(() => {
      setMatch((prev) => prev && forfeit(prev, turnPlayerId));
      void syncRef.current?.send("forfeit", { playerId: turnPlayerId });
    }, 15000);
    return () => clearTimeout(timer);
  }, [isHost, turnPlayerId, turnPlayerPresent]);

  // Relógio do turno. Quem joga dispara o próprio timeout; o anfitrião cobre quem sumiu, com uma folga maior.
  // O evento leva o turno, então disparos repetidos (ou atrasados) são ignorados em todos os aparelhos.
  const turnKey = match && activeId ? `${match.round}:${match.turn}` : null;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const firedTurn = useRef<string | null>(null);
  useEffect(() => {
    if (!turnTimerEnabled || !turnKey) {
      setSecondsLeft(null);
      return;
    }
    const startedAt = performance.now();
    const limit = turnSeconds * 1000;
    const tick = () => {
      const elapsed = performance.now() - startedAt;
      setSecondsLeft(Math.max(0, Math.ceil((limit - elapsed) / 1000)));
      const current = matchRef.current;
      const who = current && currentPlayerId(current);
      if (!current || !who || firedTurn.current === turnKey) return;
      const mine = who === playerId.current;
      if (elapsed < limit + (mine ? 0 : TURN_GRACE_MS) || !(mine || sharedRef.current.isHost)) return;
      firedTurn.current = turnKey;
      const at = turnRef(current);
      const next = applyTimeout(current, who, at);
      if (next === current) return;
      setMatch(next);
      playTimerEndSound(useGameStore.getState().soundEnabled);
      void syncRef.current?.send("turn_timeout", { playerId: who, ...at });
    };
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [turnKey, turnTimerEnabled, turnSeconds]);
  const turnExpired = turnTimerEnabled && secondsLeft === 0;

  // Aviso tátil e sonoro quando a vez chega.
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (isMyTurn && !wasMyTurn.current) {
      playTickSound(soundEnabled);
      if ("vibrate" in navigator) navigator.vibrate([120, 60, 120]);
    }
    wasMyTurn.current = isMyTurn;
  }, [isMyTurn, soundEnabled]);

  const joinListedRoom = (listedRoom: string) => {
    setRoom(listedRoom);
    setJoined(true);
    navigate(`?pin=${listedRoom}`);
  };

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
    setJoined(true);
    setHostRoom("campo-minado", newPin, true);
    clearMatch();

    navigate(`?pin=${newPin}`);
  };

  const toggleReady = async () => {
    const channel = channelRef.current;
    if (!channel) return;

    const currentReady = players.find(p => p.id === playerId.current)?.ready ?? false;
    await channel.track({
        name: profile.name.trim(),
        avatar: profile.avatar,
        ready: !currentReady,
        bombs: myBombs,
    });
  };

  const updateSettings = async () => {
    await syncRef.current?.send("update_config", sharedRef.current.config);
  };

  const handleBombPlacement = (index: number) => {
    if (players.find(p => p.id === playerId.current)?.ready) return;
    if (!myBombs.includes(index) && myBombs.length < bombsPerPlayer) playTickSound(soundEnabled);
    setMyBombs((prev) => {
      if (prev.includes(index)) return prev.filter(i => i !== index);
      if (prev.length >= bombsPerPlayer) return prev;
      return [...prev, index];
    });
  };

  const start = async () => {
    const channel = channelRef.current;
    if (!channel) return;

    const totalCells = gridSize.rows * gridSize.cols;
    const bombMap: Record<number, string[]> = {};
    players.forEach(p => {
        p.bombs.filter(idx => idx >= 0 && idx < totalCells).forEach(idx => {
            bombMap[idx] = [...(bombMap[idx] ?? []), p.id];
        });
    });

    const payload = {
      bombMap,
      config: sharedRef.current.config,
      totalCells,
      maxLives,
      seed: Math.floor(Math.random() * 2 ** 31),
      playerIds: players.map(p => p.id),
    };
    setSettledRound(0);
    setMatch(createMatch(payload.seed, totalCells, maxLives, bombMap, payload.playerIds));
    await syncRef.current?.send("start_game", payload);
  };

  const onCellClick = async (index: number) => {
    const channel = channelRef.current;
    if (!match || !channel || !isMyTurn) return;

    const at = turnRef(match);
    const next = applyClick(match, index, playerId.current, at);
    if (next === match) return;

    setMatch(next);
    if (match.bombMap[index]) playExplosionSound(soundEnabled);
    else playDigSound(soundEnabled);
    await syncRef.current?.send("cell_click", { cellIndex: index, playerId: playerId.current, ...at });
  };

  const resetGame = async () => {
    const channel = channelRef.current;
    if (!channel) return;

    clearMatch();
    await syncRef.current?.send("reset_game");

    await channel.track({
        name: profile.name.trim(),
        avatar: profile.avatar,
        ready: false,
    });
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    syncRef.current?.clear();
    setHostRoom("campo-minado", room, false);

    setJoined(false);
    setLastRoom(null, null);
    clearMatch();
    navigate({ search: "" }, { replace: true });
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    setHostRoom("campo-minado", room, false);

    setJoined(false);
    navigate({ search: "" }, { replace: true });
    setLastRoom(null, null);
    clearMatch();
  };

  const gamePlayers = players
    .filter((p) => match && p.id in match.lives)
    .map((p) => ({ ...p, lives: match!.lives[p.id], maxLives: match!.maxLives }));
  const winners = match?.result ? gamePlayers.filter((p) => match.result!.winnerIds.includes(p.id)) : [];
  const turnLabel = shuffling
    ? "Sorteando a ordem…"
    : isMyTurn
      ? "SUA VEZ!"
      : `Vez de ${players.find((p) => p.id === activeId)?.name ?? "…"}`;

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
  const me = players.find((p) => p.id === playerId.current);
  const iAmReady = me?.ready ?? false;
  const myLives = match?.lives[playerId.current];
  const bodyClass = "mx-auto mb-4 flex w-full max-w-[520px] flex-col items-center gap-3.5 text-center";
  const subtitle = !joined ? undefined : gamePhase === "LOBBY" ? `PIN ${room} · armando` : gamePhase === "PLAYING" ? `Rodada ${match!.round}` : "Fim de jogo";
  const survivorTitle =
    winners.length === 1 ? `${winners[0].name} sobreviveu!` : winners.length > 1 ? "Empate entre os sobreviventes!" : "Ninguém sobreviveu.";

  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader
          title="Campo Minado"
          subtitle={subtitle}
          onSettings={joined && isHost && !match ? () => setIsSettingsDialogOpen(true) : undefined}
          room={joined ? { pin: room, players: roster } : undefined}
          leave={joined ? { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom } : undefined}
        />
        {!joined ? (
          <>
            <RoomEntry
              game="campo-minado"
              heading="Onde você pisa?"
              description="Cada um esconde bombas no campo. Na sua vez, abra uma casa e sobreviva."
              tags={["Bombas escondidas", "Vidas"]}
              onCreate={createRoom}
              onJoin={() => setIsJoinDialogOpen(true)}
              onJoinListed={joinListedRoom}
            />
            <JoinRoomDialog open={isJoinDialogOpen} onOpenChange={setIsJoinDialogOpen} pin={room} onPinChange={setRoom} onConfirm={join} />
          </>
        ) : gamePhase === "LOBBY" ? (
          <>
            <section className={bodyClass}>
              <StatRow
                stats={[
                  { label: "PIN", value: room },
                  { label: "Prontos", value: `${players.filter((p) => p.ready).length}/${players.length}`, color: "#7dffb0" },
                  { label: "Campo", value: `${gridSize.rows}×${gridSize.cols}`, color: "#00e5ff" },
                ]}
              />
              <p className="text-sm text-[#c2b9d1]">
                Toque no campo para esconder suas {bombsPerPlayer} {bombsPerPlayer === 1 ? "bomba" : "bombas"}.
              </p>
              <div role="img" aria-label={`${bombsPerPlayer - myBombs.length} de ${bombsPerPlayer} bombas por colocar`} className="flex flex-wrap justify-center gap-2">
                {Array.from({ length: bombsPerPlayer }).map((_, i) => (
                  <GameIcon key={i} id="campo-minado" size={28} className={i < bombsPerPlayer - myBombs.length ? "" : "opacity-35 grayscale"} />
                ))}
              </div>
              <div className="w-full overflow-x-auto p-1">
                <CampoMinadoGrid
                  key={`${gridSize.rows}x${gridSize.cols}`}
                  rows={gridSize.rows}
                  cols={gridSize.cols}
                  phase="LOBBY"
                  cellStatuses={{}}
                  myBombs={myBombs}
                  onCellClick={handleBombPlacement}
                />
              </div>
              <DoneChips label="Quem está pronto" people={players} done={(id) => players.some((p) => p.id === id && p.ready)} />
              <RoomDirectory
                game="campo-minado"
                isHosting={isHost}
                showList={false}
                hostName={profile.name}
                hostAvatar={profile.avatar}
                pin={room}
                onJoin={() => undefined}
              />
            </section>
            <BottomDock>
              <GameButton variant={iAmReady ? "success" : "info"} onClick={toggleReady} disabled={!iAmReady && myBombs.length < bombsPerPlayer}>
                <Check /> {iAmReady ? "Pronto!" : "Marcar como pronto"}
              </GameButton>
              {isHost ? (
                <GameButton variant="game" onClick={start} disabled={!players.every((p) => p.ready)}>
                  <Play /> Começar jogo
                </GameButton>
              ) : (
                <DockNote>O anfitrião começa quando todos estiverem prontos.</DockNote>
              )}
            </BottomDock>
          </>
        ) : gamePhase === "PLAYING" && match ? (
          <>
            <section className={bodyClass}>
              <StatRow
                stats={[
                  { label: "Rodada", value: match.round },
                  ...(turnTimerEnabled
                    ? [{ label: "Tempo", value: secondsLeft === null ? "–" : `${secondsLeft}s`, color: secondsLeft !== null && secondsLeft <= 5 ? "#ff4552" : "#00e5ff" }]
                    : []),
                  { label: "Suas vidas", value: myLives ?? "–", color: "#ff2e93" },
                ]}
              />
              <div
                role="status"
                aria-live="polite"
                className={`grid min-h-12 w-full place-items-center rounded-[10px] px-3 font-game-pixel text-sm ${
                  isMyTurn ? "bg-accent text-accent-foreground" : "border-2 border-border text-muted-foreground"
                }`}>
                {turnLabel}
              </div>
              <OrientationGuide
                isVisible={!orientationDismissed && gridSize.cols > 8 && window.innerWidth < 768}
                onDismiss={() => setOrientationDismissed(true)}
              />
              <PlayerLivesBar
                players={gamePlayers}
                order={match.order}
                activeId={activeId}
                shuffling={shuffling}
                onShuffleDone={() => setSettledRound(match.round)}
              />
              <div className={`w-full overflow-x-auto p-1 transition-[opacity,filter] duration-300 ${isMyTurn || shuffling ? "" : "opacity-50 saturate-50"}`}>
                <CampoMinadoGrid
                  key={`${gridSize.rows}x${gridSize.cols}`}
                  rows={gridSize.rows}
                  cols={gridSize.cols}
                  turn={shuffling ? undefined : isMyTurn ? "mine" : "other"}
                  phase="PLAYING"
                  cellStatuses={match.statuses}
                  onCellClick={onCellClick}
                  showMyBombs={showMyBombs && !bombsHidden}
                  myBombs={myBombs}
                  disabled={!isMyTurn || turnExpired}
                />
              </div>
            </section>
            {showMyBombs && (
              <BottomDock>
                <GameButton variant="special" aria-pressed={bombsHidden} onClick={() => setBombsHidden((hidden) => !hidden)}>
                  {bombsHidden ? <Eye /> : <EyeOff />} {bombsHidden ? "Mostrar minhas bombas" : "Esconder minhas bombas"}
                </GameButton>
              </BottomDock>
            )}
          </>
        ) : (
          <>
            <section className={`${bodyClass} gap-5`}>
              <FinalPodium
                title={survivorTitle}
                entries={gamePlayers.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, points: p.lives }))}
                format={formatLives}
              />
            </section>
            <BottomDock>
              {isHost && (
                <GameButton variant="game" onClick={resetGame}>
                  <RotateCcw /> Jogar de novo
                </GameButton>
              )}
              <ShareButton
                title="Campo Minado"
                text={`Campo Minado: ${survivorTitle} Joga com a gente!`}
                url={`${window.location.origin}${import.meta.env.BASE_URL}campo-minado?pin=${room}`}
              />
            </BottomDock>
          </>
        )}
      </main>
      <BottomSheet
        open={isSettingsDialogOpen}
        onOpenChange={setIsSettingsDialogOpen}
        title="Configurações da sala"
        description="Ajuste as regras do campo minado para todos os jogadores."
        footer={
          <GameDialogFooter>
            <GameButton variant="special" onClick={() => setIsSettingsDialogOpen(false)}>Cancelar</GameButton>
            <GameButton variant="game" onClick={() => { updateSettings(); setIsSettingsDialogOpen(false); }}>Salvar alterações</GameButton>
          </GameDialogFooter>
        }>
        <div className="flex flex-col gap-6 py-2">
          <NeonSlider label="Linhas" value={gridSize.rows} min={1} max={20} onChange={(rows) => setGridSize((p) => ({ ...p, rows }))} />
          <NeonSlider label="Colunas" value={gridSize.cols} min={1} max={20} onChange={(cols) => setGridSize((p) => ({ ...p, cols }))} />
          <IconCounter label="Vidas" value={maxLives} min={1} max={10} onChange={setMaxLives} icon={<GameIcon id="vida" size={32} />} />
          <IconCounter label="Bombas" value={bombsPerPlayer} min={1} max={10} onChange={setBombsPerPlayer} icon={<GameIcon id="campo-minado" size={32} />} />
          <div className="flex items-center justify-between gap-4 border-t border-white/9 pt-4">
            <span id="show-my-bombs" className="text-base text-[#c2b9d1]">Exibir minhas bombas no campo</span>
            <Switch checked={showMyBombs} onChange={setShowMyBombs} />
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-white/9 pt-4">
            <span className="text-base text-[#c2b9d1]">Tempo para escolher a casa</span>
            <Switch checked={turnTimerEnabled} onChange={setTurnTimerEnabled} />
          </div>
          {turnTimerEnabled && (
            <NeonSlider label="Segundos por vez" value={turnSeconds} min={5} max={60} step={5} unit="s" onChange={setTurnSeconds} />
          )}
        </div>
      </BottomSheet>
    </Shell>

  );
}
