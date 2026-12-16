import { RoomEntry } from "@/components/games/RoomEntry";
import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw, Send, SkipForward, Smartphone, Trophy } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { celebrate, GameDialogFooter, GameHeader, NumberStepper, Shell } from "@/components";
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
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { useGameStore } from "@/lib/store";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { gameMainClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import { PartialPodium, podiumOrder } from "@/components/games/PartialPodium";
import { BatataTable } from "@/components/games/BatataTable";
import { BottomSheet } from "@/components/BottomSheet";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { BottomDock, DockNote } from "@/components/BottomDock";
import { FinalPodium } from "@/components/games/FinalPodium";
import { ShareButton } from "@/components/games/ShareButton";
import { StatRow } from "@/components/games/StatRow";
import { RoomLobby } from "@/components/games/RoomLobby";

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
    status: Object.keys(scores).length ? String(scores[id] ?? 0) : undefined,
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
        <main className={gameMainClass}>
          <GameHeader
            title="Batata quente"
          />
          <RoomEntry
            game="batata"
            heading="Não fique com a bomba"
            description="A bomba tem tempo escondido. Passe antes que ela exploda na sua mão."
            tags={["2+ jogadores", "−1 por explosão"]}
            onCreate={() => setCreateDialogOpen(true)}
            onJoin={() => setJoinDialogOpen(true)}
            onJoinListed={joinListedRoom}
          />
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
    const champions = ranking.filter((entry) => entry.rank === 1).map((entry) => players[entry.id]?.name ?? "Jogador");
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader title="Batata quente" subtitle="Fim de jogo" room={{ pin: room, players: roster }} leave={leaveConfig} />
          <section className="mx-auto mb-6 flex w-full max-w-[520px] flex-col items-center gap-5 text-center">
            <FinalPodium
              subtitle={`Menos explosões em ${roundCount} ${roundCount === 1 ? "rodada" : "rodadas"}`}
              entries={ranking.map(({ id, score }) => ({
                id,
                name: players[id]?.name ?? "Jogador",
                avatar: players[id]?.avatar ?? "🐺",
                points: score,
              }))}
              format={formatPoints}
            />
          </section>
          <BottomDock>
            {isHost && (
              <GameButton variant="game" onClick={backToLobby}>
                <RotateCcw /> Jogar de novo
              </GameButton>
            )}
            <ShareButton
              title="Batata quente"
              text={`Batata quente: ${champions.length === 1 ? `${champions[0]} foi quem menos explodiu` : `empate entre ${champions.join(", ")}`}. Joga com a gente!`}
              url={`${window.location.origin}${import.meta.env.BASE_URL}batata?pin=${room}`}
            />
          </BottomDock>
        </main>
      </Shell>
    );
  }

  if (round === 0)
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader
            title="Batata quente"
            room={{ pin: room, players: roster }}
            onSettings={isHost ? openSettings : undefined}
            leave={leaveConfig}
          />
          <RoomLobby
            game="batata"
            pin={room}
            players={roster}
            isHost={isHost}
              action={
                <GameButton variant="game" disabled={playerIds.length < MIN_PLAYERS} onClick={() => startRound(1)}>
                  <Play /> Iniciar
                </GameButton>
              }
              tags={[`${roundCount} rodadas`, `Passe: ${PASS_MODE_LABELS[passMode]}`]}
              extra={sensorButton}
              hint={
                <>
                  {isHost && playerIds.length < MIN_PLAYERS && <span className="block">Chame pelo menos mais um jogador para começar.</span>}
                  {passMode === "random" && (shake.denied || shake.insecure) && (
                    <span className="block">
                      {shake.insecure ? "O agito só funciona em HTTPS neste aparelho: use o botão para passar a batata." : "Sensor bloqueado: use o botão para passar a batata."}
                    </span>
                  )}
                </>
              }>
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
          </RoomLobby>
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
  const boom = exploded !== null;
  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader title="Batata quente" subtitle={`Rodada ${round} de ${roundCount}`} room={{ pin: room, players: roster }} leave={leaveConfig} />
        <section className="mx-auto mb-4 flex w-full max-w-[520px] flex-1 select-none flex-col items-center gap-3.5 text-center">
          <StatRow
            stats={[
              { label: "Rodada", value: `${round}/${roundCount}` },
              { label: "Seus pontos", value: scores[playerId.current] ?? 0, color: "#ff8fab" },
            ]}
          />
          <BatataTable
            players={roster}
            selfId={playerId.current}
            holderId={holder}
            explodedId={exploded}
            passMode={passMode}
            onPass={selfIsHolder && !boom ? requestPass : undefined}
          />
          {boom ? (
            <>
              <h2 aria-live="assertive" className="font-game-pixel text-lg text-[#ff8fab]">
                {exploded === playerId.current ? "Você explodiu" : `${nameOf(exploded)} explodiu`}
              </h2>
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
            </>
          ) : (
            <p aria-live="polite" className={`min-h-8 font-game-pixel text-base ${selfIsHolder ? "text-[#ff8fab]" : "text-foreground"}`}>
              {selfIsHolder ? "A batata está com você!" : `${nameOf(holder)} está com a batata`}
            </p>
          )}
        </section>
        <BottomDock>
          {boom ? (
            !isHost ? (
              <DockNote>Aguarde o anfitrião continuar.</DockNote>
            ) : round < roundCount ? (
              <GameButton variant="game" disabled={playerIds.length < MIN_PLAYERS} onClick={() => startRound(round + 1)}>
                <SkipForward /> Próxima rodada
              </GameButton>
            ) : (
              <GameButton variant="warning" onClick={finishGame}>
                <Trophy /> Ver pódio
              </GameButton>
            )
          ) : !selfIsHolder ? (
            <DockNote>Aguarde a bomba chegar.</DockNote>
          ) : passMode === "aim" ? (
            <DockNote>Segure na mesa, mire em um jogador e solte.</DockNote>
          ) : (
            <>
              <GameButton variant="game" onClick={() => requestPass()}>
                <Send /> Passar a bomba
              </GameButton>
              {sensorButton}
              {shake.supported && <small className="text-xs text-muted-foreground">Ou toque na mesa, ou agite o celular.</small>}
            </>
          )}
        </BottomDock>
      </main>
    </Shell>
  );
}
