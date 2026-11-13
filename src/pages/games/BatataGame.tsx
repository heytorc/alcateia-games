import { useEffect, useRef, useState } from "react";
import { LogIn, Play, Plus, RotateCcw, SkipForward, Smartphone, Trophy } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { celebrate, GameActions, GameDialogFooter, GameHeader, NumberStepper, Shell } from "@/components";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { playExplosionSound, playSuccessHorn, playTickSound } from "@/lib/audio";
import {
  applyBoom,
  canPassTo,
  DEFAULT_PASS_MODE,
  DEFAULT_ROUNDS,
  drawFuseMs,
  finalRanking,
  MAX_ROUNDS,
  MIN_PLAYERS,
  PASS_COOLDOWN_MS,
  PASS_MODE_LABELS,
  pickNextHolder,
  type PassMode,
  type Scores,
} from "@/lib/batata-rules";
import { supabase } from "@/lib/realtime";
import { createRoomPin, tabClientId } from "@/lib/utils";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useRoomWake } from "@/hooks/useRoomWake";
import { useShake } from "@/hooks/useShake";
import { useWakeLock } from "@/hooks/useWakeLock";
import { GameIcon } from "@/components/games/GameIcon";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useGameStore } from "@/lib/store";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { roomDescriptionClass, roomHeadingClass, roomPageClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import { LedSign } from "@/components/games/LedSign";
import { PartialPodium, podiumOrder } from "@/components/games/PartialPodium";
import { BatataTable } from "@/components/games/BatataTable";
import { BottomSheet } from "@/components/BottomSheet";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { WolfFieldLobby } from "@/components/games/WolfFieldLobby";

type RoundStartPayload = { round: number; totalRounds: number; holder: string; scores: Scores; passMode?: PassMode };
type HolderPayload = { holder: string; previous: string };
type BoomPayload = { holder: string; scores: Scores };
type EndPayload = { scores: Scores };
type BatataPresence = { name: string; avatar: string };
type PlayerMap = Record<string, BatataPresence>;
type RoomConfig = { roundCount: number; passMode: PassMode };
type Meta = { replay: boolean };

const roundCountSchema = z.coerce
  .number()
  .int()
  .min(1, `Informe entre 1 e ${MAX_ROUNDS} rodadas.`)
  .max(MAX_ROUNDS, `Informe entre 1 e ${MAX_ROUNDS} rodadas.`);

const formatPoints = (value: number) => `${value} pt${Math.abs(value) === 1 ? "" : "s"}`;

export function BatataGame() {
  const navigate = useNavigate();
  const [room, setRoom] = useState("");
  const [roundCount, setRoundCount] = useState(DEFAULT_ROUNDS);
  const [roundCountInput, setRoundCountInput] = useState(String(DEFAULT_ROUNDS));
  const [roundCountError, setRoundCountError] = useState<string>();
  const [passMode, setPassMode] = useState<PassMode>(DEFAULT_PASS_MODE);
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [joined, setJoined] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const online = useOnline();
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<PlayerMap>({});
  const [round, setRound] = useState(0);
  const [holder, setHolder] = useState<string | null>(null);
  const [exploded, setExploded] = useState<string | null>(null);
  const [scores, setScores] = useState<Scores>({});
  const [finished, setFinished] = useState(false);
  const [previousOrder, setPreviousOrder] = useState<string[] | null>(null);
  const playerId = useRef(tabClientId());
  const roster: PlayerListItem[] = Object.entries(players).map(([id, player]) => ({
    id,
    ...player,
    tag: id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
  }));
  const channelRef = useRef<RealtimeChannel | null>(null);
  const syncRef = useRef<RoomSync | null>(null);
  const settingsSnapshot = useRef<RoomConfig | null>(null);
  const { profile, soundEnabled, setLastRoom } = useGameStore();

  // Espelhos síncronos do estado: handlers do canal e timers vêm de renders antigos e precisam do valor atual.
  const playersRef = useRef<PlayerMap>({});
  const holderRef = useRef<string | null>(null);
  const previousHolderRef = useRef<string | null>(null);
  const roundRef = useRef(0);
  const explodedRef = useRef<string | null>(null);
  const finishedRef = useRef(false);
  const scoresRef = useRef<Scores>({});
  const lastOrderRef = useRef<string[] | null>(null);
  /** Só o anfitrião usa. O tempo da bomba vive apenas aqui: não vai para estado, payload, log nem tela. */
  const fuseTimer = useRef<number | null>(null);
  const holderSince = useRef(0);
  const lastPassAt = useRef(0);

  useRestoreRoom("batata", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("batata", restoredPin));
  });

  const playerIds = Object.keys(players);
  const selfIsHolder = holder === playerId.current;
  const playing = round > 0 && exploded === null && !finished;
  const nameOf = (id: string | null) => (id ? (players[id]?.name ?? "Jogador") : "");

  const clearFuse = () => {
    if (fuseTimer.current !== null) window.clearTimeout(fuseTimer.current);
    fuseTimer.current = null;
  };
  useEffect(() => clearFuse, []);

  useEffect(() => {
    if (finished) celebrate();
  }, [finished]);

  const sharedRef = useRef({ isHost, soundEnabled, config: { roundCount, passMode } });
  sharedRef.current = { isHost, soundEnabled, config: { roundCount, passMode } };

  const vibrate = (pattern: number | number[]) => {
    if ("vibrate" in navigator) navigator.vibrate(pattern);
  };

  const applyScores = (next: Scores) => {
    scoresRef.current = next;
    setScores(next);
  };

  const onRoundStart = (payload: RoundStartPayload, meta: Meta) => {
    roundRef.current = payload.round;
    holderRef.current = payload.holder;
    previousHolderRef.current = null;
    explodedRef.current = null;
    finishedRef.current = false;
    if (payload.round === 1) {
      lastOrderRef.current = null;
      setPreviousOrder(null);
    }
    setRound(payload.round);
    setRoundCount(payload.totalRounds);
    setRoundCountInput(String(payload.totalRounds));
    setPassMode(payload.passMode ?? DEFAULT_PASS_MODE);
    setHolder(payload.holder);
    setExploded(null);
    setFinished(false);
    applyScores(payload.scores);
    if (payload.holder === playerId.current) {
      holderSince.current = Date.now();
      lastPassAt.current = 0;
      if (!meta.replay) {
        playTickSound(sharedRef.current.soundEnabled);
        vibrate(120);
      }
    }
  };

  const onHolder = (payload: HolderPayload, meta: Meta) => {
    holderRef.current = payload.holder;
    previousHolderRef.current = payload.previous;
    setHolder(payload.holder);
    if (payload.holder === playerId.current) {
      holderSince.current = Date.now();
      lastPassAt.current = 0;
      if (!meta.replay) {
        playTickSound(sharedRef.current.soundEnabled);
        vibrate(120);
      }
    }
  };

  const onBoom = (payload: BoomPayload, meta: Meta) => {
    explodedRef.current = payload.holder;
    holderRef.current = payload.holder;
    setHolder(payload.holder);
    setExploded(payload.holder);
    applyScores(payload.scores);
    const list = Object.entries(playersRef.current).map(([id, player]) => ({
      id,
      ...player,
      excessMs: payload.scores[id] ?? 0,
    }));
    setPreviousOrder(lastOrderRef.current);
    lastOrderRef.current = podiumOrder(list, true);
    if (!meta.replay) {
      playExplosionSound(sharedRef.current.soundEnabled);
      if (payload.holder === playerId.current) vibrate([150, 60, 150, 60, 300]);
    }
  };

  const onGameEnd = (payload: EndPayload, meta: Meta) => {
    finishedRef.current = true;
    applyScores(payload.scores);
    setFinished(true);
    if (!meta.replay) playSuccessHorn(sharedRef.current.soundEnabled);
  };

  const resetLocalRound = () => {
    clearFuse();
    roundRef.current = 0;
    holderRef.current = null;
    previousHolderRef.current = null;
    explodedRef.current = null;
    finishedRef.current = false;
    lastOrderRef.current = null;
    scoresRef.current = {};
    setRound(0);
    setHolder(null);
    setExploded(null);
    setFinished(false);
    setScores({});
    setPreviousOrder(null);
  };

  const onBackToLobby = () => {
    resetLocalRound();
    setLastRoom(room, "batata");
  };

  const applyConfig = (config: RoomConfig) => {
    setRoundCount(config.roundCount);
    setRoundCountInput(String(config.roundCount));
    setRoundCountError(undefined);
    setPassMode(config.passMode);
  };

  /** O anfitrião sorteia o tempo da bomba aqui; ninguém, nem ele, vê o valor. */
  const startFuse = (playerCount: number) => {
    clearFuse();
    fuseTimer.current = window.setTimeout(() => hostRef.current.explode(), drawFuseMs(playerCount));
  };

  const explode = () => {
    fuseTimer.current = null;
    const current = holderRef.current;
    if (!current || roundRef.current === 0 || explodedRef.current || finishedRef.current) return;
    const payload: BoomPayload = { holder: current, scores: applyBoom(scoresRef.current, current) };
    onBoom(payload, { replay: false });
    void syncRef.current?.send("boom", payload);
  };

  const passTo = (next: string, from: string) => {
    const payload: HolderPayload = { holder: next, previous: from };
    onHolder(payload, { replay: false });
    void syncRef.current?.send("holder", payload);
  };

  /**
   * Pedido de passe, só vale se vier de quem segura a batata. O anfitrião decide o destino: no modo aleatório
   * sorteia (sem o atual e, com mais de 3 jogadores, sem o anterior); na mira aceita o alvo pedido (`to`) se
   * ele estiver na sala.
   */
  const handlePass = (from: string, to?: string) => {
    if (from !== holderRef.current || roundRef.current === 0 || explodedRef.current || finishedRef.current) return;
    const ids = Object.keys(playersRef.current);
    const next =
      sharedRef.current.config.passMode === "aim"
        ? to && canPassTo(ids, from, to)
          ? to
          : null
        : pickNextHolder(ids, from, previousHolderRef.current);
    if (next) passTo(next, from);
  };

  /** Se o portador saiu da sala, a batata segue para outro jogador. */
  const reassignIfGone = () => {
    const current = holderRef.current;
    if (!current || roundRef.current === 0 || explodedRef.current || finishedRef.current) return;
    const ids = Object.keys(playersRef.current);
    if (ids.length === 0 || ids.includes(current)) return;
    const next = pickNextHolder(ids, current, previousHolderRef.current);
    if (next) passTo(next, current);
  };

  /** Anfitrião que recarregou no meio da rodada: o tempo antigo se perdeu, sorteia outro. */
  const resumeFuse = () => {
    if (roundRef.current > 0 && !explodedRef.current && !finishedRef.current && fuseTimer.current === null) {
      startFuse(Math.max(MIN_PLAYERS, Object.keys(playersRef.current).length));
    }
  };

  const hostRef = useRef({ explode, handlePass, reassignIfGone, resumeFuse });
  hostRef.current = { explode, handlePass, reassignIfGone, resumeFuse };

  /** Quem segura a batata pede o passe; na mira precisa dizer para quem (`target`). */
  const requestPass = (target?: string) => {
    if (holderRef.current !== playerId.current || explodedRef.current || finishedRef.current) return;
    if (sharedRef.current.config.passMode === "aim" && !target) return;
    const now = Date.now();
    if (now - holderSince.current < PASS_COOLDOWN_MS || now - lastPassAt.current < 800) return;
    lastPassAt.current = now;
    if (sharedRef.current.isHost) handlePass(playerId.current, target);
    else
      void channelRef.current?.send({
        type: "broadcast",
        event: "pass-request",
        payload: { from: playerId.current, to: target },
      });
  };

  // O agito sorteia o destino: na mira ele fica desligado, o passe é sempre escolhido.
  const shake = useShake(requestPass, joined && playing && selfIsHolder && passMode === "random");
  useWakeLock(joined && playing);

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`batata:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => sharedRef.current.isHost,
      storageKey: syncStorageKey("batata", room),
      resetEvents: ["round-start", "back-to-lobby"],
      handlers: {
        "update-config": (payload: RoomConfig) => applyConfig(payload),
        "round-start": onRoundStart,
        holder: onHolder,
        boom: onBoom,
        "game-end": onGameEnd,
        "back-to-lobby": onBackToLobby,
      },
    });
    syncRef.current = sync;
    const syncLobby = () => {
      const presence = channel.presenceState<BatataPresence>();
      const next: PlayerMap = Object.fromEntries(
        Object.entries(presence).map(([id, entries]) => [
          id,
          { name: entries[0]?.name ?? "Jogador", avatar: entries[0]?.avatar ?? "🐺" },
        ]),
      );
      playersRef.current = next;
      setPlayers(next);
      if (sharedRef.current.isHost) hostRef.current.reassignIfGone();
    };
    channel
      .on("presence", { event: "sync" }, syncLobby)
      .on("presence", { event: "join" }, syncLobby)
      .on("presence", { event: "leave" }, syncLobby);
    sync.attach();
    channel
      .on("broadcast", { event: "pass-request" }, ({ payload }: { payload: { from: string; to?: string } }) => {
        if (sharedRef.current.isHost) hostRef.current.handlePass(payload.from, payload.to);
      })
      .on("broadcast", { event: "room-closed" }, () => {
        sync.clear();
        resetLocalRound();
        setJoined(false);
        setRoomClosed(true);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        await channel.track({ name: profile.name.trim(), avatar: profile.avatar, pin: room });
        setLastRoom(room, "batata");
        syncLobby();
        // Reconectou ou recarregou: o anfitrião retoma a partida salva; os demais pedem a atual a ele.
        if (sharedRef.current.isHost) {
          sync.restore();
          hostRef.current.resumeFuse();
        } else void sync.request();
      });
    channelRef.current = channel;
    return () => {
      void client.removeChannel(channel);
    };
  }, [joined, profile.avatar, profile.name, room, reconnectKey]);

  const validateRoundCount = () => {
    const parsed = roundCountSchema.safeParse(roundCountInput);
    setRoundCountError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) setRoundCount(parsed.data);
    return parsed.success ? parsed.data : null;
  };

  const joinListedRoom = (listedRoom: string) => {
    if (!profile.name.trim()) return;
    setRoom(listedRoom);
    setIsHost(false);
    setJoined(true);
  };

  const createRoom = () => {
    if (!profile.name.trim()) return;
    if (validateRoundCount() === null) return;
    setCreateDialogOpen(false);
    const newPin = createRoomPin();
    setRoom(newPin);
    setRoomClosed(false);
    setIsHost(true);
    setHostRoom("batata", newPin, true);
    setJoined(true);
    setFinished(false);
    navigate(`?pin=${newPin}`);
  };

  const openSettings = () => {
    settingsSnapshot.current = sharedRef.current.config;
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    if (settingsSnapshot.current) applyConfig(settingsSnapshot.current);
    setSettingsOpen(false);
  };

  const saveSettings = async () => {
    const count = validateRoundCount();
    if (count === null) return;
    const next: RoomConfig = { roundCount: count, passMode };
    applyConfig(next);
    setSettingsOpen(false);
    await syncRef.current?.send("update-config", next);
  };

  const joinRoom = () => {
    if (!profile.name.trim() || !room.trim()) return;
    setRoomClosed(false);
    setIsHost(false);
    setJoined(true);
    setFinished(false);
    navigate(`?pin=${room}`);
  };

  const startRound = async (nextRound = 1) => {
    const ids = Object.keys(playersRef.current);
    if (!channelRef.current || ids.length < MIN_PLAYERS) return;
    const payload: RoundStartPayload = {
      round: nextRound,
      totalRounds: roundCount,
      passMode,
      holder: ids[Math.floor(Math.random() * ids.length)] ?? ids[0]!,
      scores: nextRound === 1 ? {} : scoresRef.current,
    };
    onRoundStart(payload, { replay: false });
    startFuse(ids.length);
    await syncRef.current?.send("round-start", payload);
  };

  const finishGame = async () => {
    const payload: EndPayload = { scores: scoresRef.current };
    setLastRoom(null, null);
    onGameEnd(payload, { replay: false });
    await syncRef.current?.send("game-end", payload);
  };

  const backToLobby = async () => {
    onBackToLobby();
    await syncRef.current?.send("back-to-lobby");
  };

  const resetRoomState = () => {
    resetLocalRound();
    setJoined(false);
    setLastRoom(null, null);
    navigate({ search: "" }, { replace: true });
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    syncRef.current?.clear();
    setHostRoom("batata", room, false);
    resetRoomState();
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    resetRoomState();
  };

  const leaveConfig = { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom };

  const configForm = (
    <div className="mb-4 flex flex-col gap-y-3">
      <div className="my-3 w-full">
        <Label className="justify-between text-base font-bold text-[#c2b9d1]">
          Rodadas{" "}
          <NumberStepper
            ariaLabel="Total de rodadas"
            min={1}
            max={MAX_ROUNDS}
            value={roundCountInput}
            onChange={setRoundCountInput}
            onBlur={validateRoundCount}
            ariaInvalid={Boolean(roundCountError)}
            ariaDescribedBy="round-count-error"
          />
        </Label>
        {roundCountError && (
          <small className="mt-1.5 block text-xs font-bold text-[#ff8fab]" id="round-count-error">
            {roundCountError}
          </small>
        )}
      </div>
      <div className="my-3 flex w-full flex-wrap items-center justify-between gap-2 text-base font-bold text-[#c2b9d1]">
        <span>Como passar a bomba</span>
        <div className="flex w-full overflow-hidden rounded-md">
          {(["random", "aim"] as const).map((mode) => (
            <GameButton
              key={mode}
              size="sm"
              className="min-w-0 flex-1 whitespace-normal rounded-none p-8"
              variant={passMode === mode ? "game" : "special"}
              type="button"
              onClick={() => setPassMode(mode)}>
              {PASS_MODE_LABELS[mode]}
            </GameButton>
          ))}
        </div>
        <small className="w-full text-xs font-normal text-[#9b97b2]">
          {passMode === "random"
            ? "Um toque na mesa ou um agito passa a bomba para alguém sorteado."
            : "Segure na mesa, mire a seta em um jogador e solte para lançar a bomba."}
        </small>
      </div>
    </div>
  );

  const sensorButton = passMode === "random" && shake.needsPermission && (
    <GameButton variant="info" onClick={() => void shake.requestPermission()}>
      <Smartphone /> Ativar agito
    </GameButton>
  );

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
        <main className="w-full px-5 md:px-10">
          <GameHeader
            title="Batata quente"
            actions={
              !isDesktop && (
                <RoomDirectory
                  variant="drawer"
                  game="batata"
                  isHosting={false}
                  hostName=""
                  hostAvatar=""
                  pin=""
                  disabled={!profile.name.trim()}
                  onJoin={joinListedRoom}
                />
              )
            }
          />
          <section className="grid w-full items-start gap-8 py-10 md:grid-cols-2 md:gap-12 md:py-16">
            <div className="flex flex-col items-center gap-5 text-center md:items-start md:text-left">
              <GameIcon id="batata" size={57} />
              <h2 className={roomHeadingClass}>Não fique com a bomba</h2>
              <p className={roomDescriptionClass}>
                A bomba explode em um momento que ninguém sabe. Quem estiver com ela agita o celular para passar a
                batata a outro jogador da sala. Quem explode perde um ponto.
              </p>
              {!profile.name && (
                <p className="text-sm text-[#ffd0d0]">
                  Defina seu nome pelo perfil na barra superior antes de entrar em uma sala.
                </p>
              )}
              <GameActions className="md:mx-0 md:justify-start">
                <GameButton variant="game" onClick={() => setCreateDialogOpen(true)}>
                  <Plus /> Criar sala
                </GameButton>
                <GameButton variant="info" onClick={() => setJoinDialogOpen(true)}>
                  <LogIn /> Entrar na sala
                </GameButton>
              </GameActions>
            </div>
            {isDesktop && (
              <RoomDirectory
                game="batata"
                isHosting={false}
                hostName=""
                hostAvatar=""
                pin=""
                disabled={!profile.name.trim()}
                onJoin={joinListedRoom}
              />
            )}
          </section>
          <BottomSheet
            open={createDialogOpen}
            onOpenChange={setCreateDialogOpen}
            title="Criar sala"
            description="Defina as regras da partida antes de chamar a alcateia."
            footer={
              <GameDialogFooter>
                <GameButton variant="special" onClick={() => setCreateDialogOpen(false)}>
                  Cancelar
                </GameButton>
                <GameButton variant="game" onClick={createRoom}>
                  Criar sala
                </GameButton>
              </GameDialogFooter>
            }>
            {configForm}
          </BottomSheet>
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

  if (finished) {
    const ranking = finalRanking(playerIds, scores);
    return (
      <Shell>
        <main className={roomPageClass}>
          <GameHeader title="Batata quente" room={{ pin: room, players: roster }} leave={leaveConfig} />
          <Card className="mx-auto my-[35px] flex w-full max-w-[670px] items-center rounded-[6px] p-9 text-center sm:p-9">
            <CardContent className="flex w-full flex-col items-center gap-5">
              <Trophy className="mb-3 text-[#fdcb6e]" size={48} />
              <Badge variant="outline">RESULTADO FINAL</Badge>
              <h2 className="mt-2.5 mb-[25px] font-heading text-[34px] font-bold">Pódio da alcateia</h2>
              <p className={roomDescriptionClass}>Vence quem explodiu menos vezes.</p>
              <div className="mb-[25px] grid w-full gap-2">
                {ranking.map(({ id, score, rank }) => {
                  const isWinner = rank === 1;
                  return (
                    <div
                      className={`grid grid-cols-[42px_1fr_auto] items-center gap-3 rounded-[6px] bg-[#1b1040] p-3.5 text-left ${isWinner ? "bg-[#fdcb6e] text-[#29223e]" : ""}`}
                      key={id}>
                      <span
                        className={`font-heading text-xl font-bold ${isWinner ? "text-[#4b3c16]" : "text-[#bbb5d3]"}`}>
                        {rank}º
                      </span>
                      <div className="flex items-center gap-2">
                        <strong className="whitespace-nowrap">
                          {players[id]?.avatar} {players[id]?.name}
                        </strong>
                        {isWinner && (
                          <Badge className="h-5 rounded-md bg-[#4b3c16] px-1.5 text-[10px] font-bold text-white uppercase">
                            Vencedor
                          </Badge>
                        )}
                      </div>
                      <small className={isWinner ? "text-[#4b3c16]" : "text-[#b8b2c8]"}>{formatPoints(score)}</small>
                    </div>
                  );
                })}
              </div>
              {isHost && (
                <GameActions>
                  <GameButton variant="game" onClick={backToLobby}>
                    <RotateCcw /> Jogar novamente
                  </GameButton>
                </GameActions>
              )}
            </CardContent>
          </Card>
        </main>
      </Shell>
    );
  }

  if (round === 0)
    return (
      <Shell>
        <main className={roomPageClass}>
          <GameHeader
            title="Batata quente"
            room={{ pin: room, players: roster }}
            onSettings={isHost ? openSettings : undefined}
            leave={leaveConfig}
          />
          <div className="my-10 flex w-full flex-col items-center gap-6 text-center">
            <h2 className={roomHeadingClass}>Alcateia reunida</h2>
            <WolfFieldLobby players={roster} />
            <dl aria-label="Configurações da sala" className="grid w-full max-w-[340px] grid-cols-2 gap-2">
              {[
                ["Rodadas", String(roundCount)],
                ["Passe", PASS_MODE_LABELS[passMode]],
              ].map(([label, value]) => (
                <div key={label} className="rounded-md border border-[#4a34a8] bg-[#150d33] p-2.5">
                  <dt className="text-[10px] tracking-[.12em] text-[#9b97b2] uppercase">{label}</dt>
                  <dd className="mt-1 font-game-pixel text-sm text-white">{value}</dd>
                </div>
              ))}
            </dl>
            {isHost ? (
              <GameActions>
                <GameButton variant="game" disabled={playerIds.length < MIN_PLAYERS} onClick={() => startRound(1)}>
                  <Play /> Iniciar
                </GameButton>
                {sensorButton}
              </GameActions>
            ) : (
              <>
                <p className={roomDescriptionClass}>Aguarde o anfitrião iniciar o jogo.</p>
                {sensorButton && <GameActions>{sensorButton}</GameActions>}
              </>
            )}
            {isHost && playerIds.length < MIN_PLAYERS && (
              <small className="text-xs text-[#bcb5cf]">Chame pelo menos mais um jogador para começar.</small>
            )}
            {passMode === "random" && (shake.denied || shake.insecure) && (
              <small className="text-xs text-[#bcb5cf]">
                {shake.insecure
                  ? "O agito só funciona em HTTPS neste aparelho: use o botão para passar a batata."
                  : "Sensor bloqueado: use o botão para passar a batata."}
              </small>
            )}
            <RoomDirectory
              game="batata"
              isHosting={isHost}
              showList={false}
              hostName={profile.name}
              hostAvatar={profile.avatar}
              pin={room}
              rounds={roundCount}
              onJoin={() => undefined}
            />
          </div>
          <BottomSheet
            open={settingsOpen}
            onOpenChange={(open) => !open && closeSettings()}
            title="Configurações da sala"
            description="As mudanças valem para todos os jogadores da sala."
            footer={
              <GameDialogFooter>
                <GameButton variant="special" onClick={closeSettings}>
                  Cancelar
                </GameButton>
                <GameButton variant="game" onClick={saveSettings}>
                  Salvar alterações
                </GameButton>
              </GameDialogFooter>
            }>
            {configForm}
          </BottomSheet>
        </main>
      </Shell>
    );

  // Jogo e explosão ficam no mesmo trecho para a mesa continuar montada: a bomba explode no avatar em que estava.
  return (
    <Shell>
      <main className={roomPageClass}>
        <GameHeader title="Batata quente" room={{ pin: room, players: roster }} leave={leaveConfig} />
        <section className="mx-auto my-[25px] mb-[60px] flex w-full max-w-[700px] select-none flex-col items-center gap-6">
          <div className="flex w-full max-w-[340px] flex-col items-center gap-3 text-center sm:max-w-[500px]">
            <span className="text-base text-[#c9c4dd]">Rodada</span>
            <LedSign className="w-full text-center">
              {round}/{roundCount}
            </LedSign>
          </div>
          <BatataTable
            players={roster}
            selfId={playerId.current}
            holderId={holder}
            explodedId={exploded}
            scores={scores}
            passMode={passMode}
            onPass={selfIsHolder && exploded === null ? requestPass : undefined}
          />
          {exploded !== null ? (
            <>
              <h2 aria-live="assertive" className="font-heading text-[28px] font-bold text-[#fca5a5]">
                {exploded === playerId.current ? "Você explodiu" : `${nameOf(exploded)} explodiu`}
              </h2>
              <div className="w-full max-w-[560px]">
                <PartialPodium
                  players={roster.map((player) => ({
                    id: player.id,
                    name: player.name,
                    avatar: player.avatar,
                    excessMs: scores[player.id] ?? 0,
                  }))}
                  previousOrder={previousOrder}
                  selfId={playerId.current}
                  higherIsBetter
                  format={formatPoints}
                />
              </div>
              {isHost ? (
                <GameActions>
                  {round < roundCount ? (
                    <GameButton
                      variant="game"
                      disabled={playerIds.length < MIN_PLAYERS}
                      onClick={() => startRound(round + 1)}>
                      <SkipForward /> Próxima rodada
                    </GameButton>
                  ) : (
                    <GameButton variant="warning" onClick={finishGame}>
                      <Trophy /> Ver pódio
                    </GameButton>
                  )}
                </GameActions>
              ) : (
                <p className={roomDescriptionClass}>Aguarde o anfitrião continuar.</p>
              )}
            </>
          ) : (
            <>
              <p aria-live="polite" className="min-h-8 font-game-pixel text-xl text-[#ffd1ea]">
                {selfIsHolder ? "A batata está com você" : `${nameOf(holder)} está com a batata`}
              </p>
              {selfIsHolder && (
                <>
                  <small className="text-center text-sm text-[#c9c4dd]">
                    {passMode === "aim"
                      ? "Segure na mesa, mire em um jogador e solte para lançar a bomba"
                      : shake.supported
                        ? "Toque na mesa ou agite o celular para passar"
                        : "Toque na mesa para passar"}
                  </small>
                  {sensorButton && <GameActions>{sensorButton}</GameActions>}
                </>
              )}
            </>
          )}
        </section>
      </main>
    </Shell>
  );
}
