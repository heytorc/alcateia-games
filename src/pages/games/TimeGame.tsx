import { RoomEntry } from "@/components/games/RoomEntry";
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw, SkipForward, Trophy } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { celebrate, GameDialogFooter, GameHeader, NumberStepper, Shell, Switch } from "@/components";
import { Label } from "@/components/ui/label";
import { playStopwatchStartSound, playStopwatchStopSound, playSuccessHorn } from "@/lib/audio";
import { supabase } from "@/lib/realtime";
import { drawUniqueInteger, formatStopwatch, createRoomPin, tabClientId } from "@/lib/utils";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useRoomWake } from "@/hooks/useRoomWake";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { useGameStore } from "@/lib/store";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { gameMainClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import { PartialPodium, podiumOrder } from "@/components/games/PartialPodium";
import { DigitalTimer } from "@/components/games/DigitalTimer";
import { BottomSheet } from "@/components/BottomSheet";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { BottomDock, DockNote } from "@/components/BottomDock";
import { DoneChips } from "@/components/games/DoneChips";
import { FinalPodium } from "@/components/games/FinalPodium";
import { ShareButton } from "@/components/games/ShareButton";
import { StatRow } from "@/components/games/StatRow";
import { RoomLobby } from "@/components/games/RoomLobby";

type Score = { id: string; name: string; avatar: string; excessMs: number };
type RoundStartPayload = {
  round: number;
  totalRounds: number;
  targetMilliseconds: number;
  targetPrecision: TargetPrecision;
  maxTargetSeconds: number;
  hideTargetOnStart: boolean;
  scores: Score[];
};
type PodiumPayload = { round: number; scores: Score[] };
type PodiumState = PodiumPayload & { previous: string[] | null };
type TimeGamePresence = { name: string; avatar: string };
type RoomConfig = {
  roundCount: number;
  maxTargetSeconds: number;
  targetPrecision: TargetPrecision;
  hideTargetOnStart: boolean;
};
type RoomConfigField = "roundCount" | "maxTargetSeconds";
type TargetPrecision = "seconds" | "milliseconds";

const roomConfigSchema = z.object({
  roundCount: z.coerce.number().int().min(1, "Informe entre 1 e 20 rodadas.").max(20, "Informe entre 1 e 20 rodadas."),
  maxTargetSeconds: z.coerce
    .number()
    .int()
    .min(5, "Informe entre 5 e 120 segundos.")
    .max(120, "Informe entre 5 e 120 segundos."),
});

function targetOptionCount(maxTargetSeconds: number, precision: TargetPrecision) {
  return precision === "seconds" ? maxTargetSeconds - 4 : (maxTargetSeconds - 5) * 100 + 1;
}

export function TimeGame() {
  const navigate = useNavigate();
  const [room, setRoom] = useState("");
  const [roundCount, setRoundCount] = useState(5);
  const [maxTargetSeconds, setMaxTargetSeconds] = useState(10);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [roundCountInput, setRoundCountInput] = useState("5");
  const [maxTargetSecondsInput, setMaxTargetSecondsInput] = useState("10");
  const [configErrors, setConfigErrors] = useState<Partial<Record<RoomConfigField, string>>>({});
  const [hideTargetOnStart, setHideTargetOnStart] = useState(false);
  const [targetPrecision, setTargetPrecision] = useState<TargetPrecision>("seconds");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [joined, setJoined] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const online = useOnline();
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<Record<string, { name: string; avatar: string }>>({});
  const [round, setRound] = useState(0);
  const [targetMilliseconds, setTargetMilliseconds] = useState<number | null>(null);
  const [scores, setScores] = useState<Score[]>([]);
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [roundResult, setRoundResult] = useState<number | null>(null);
  const [exactHit, setExactHit] = useState(false);
  const [finished, setFinished] = useState(false);
  const [podium, setPodium] = useState<PodiumState | null>(null);
  const lastPodiumOrder = useRef<string[] | null>(null);
  const playerId = useRef(tabClientId());
  const roster: PlayerListItem[] = Object.entries(players).map(([id, player]) => ({
    id,
    ...player,
    tag: id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
    status: scores.some((score) => score.id === id) ? formatStopwatch(scores.find((score) => score.id === id)!.excessMs) : undefined,
  }));
  const channelRef = useRef<RealtimeChannel | null>(null);
  const startedAt = useRef(0);
  const activeRoundRef = useRef(0);
  const syncRef = useRef<RoomSync | null>(null);
  const usedTargetValues = useRef<number[]>([]);
  const settingsSnapshot = useRef<RoomConfig | null>(null);
  const { profile, soundEnabled, setLastRoom } = useGameStore();

  useRestoreRoom("time", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("time", restoredPin));
  });

  const leaderboard = useMemo(() => [...scores].sort((left, right) => left.excessMs - right.excessMs), [scores]);
  const playerIds = Object.keys(players);
  const allSubmitted = playerIds.length > 0 && playerIds.every((id) => submitted.includes(id));

  const validateConfigField = (field: RoomConfigField) => {
    const result = roomConfigSchema.shape[field].safeParse(
      field === "roundCount" ? roundCountInput : maxTargetSecondsInput,
    );
    setConfigErrors((current) => ({
      ...current,
      [field]: result.success ? undefined : result.error.issues[0]?.message,
    }));
    if (!result.success) return;
    if (field === "roundCount") setRoundCount(result.data);
    else setMaxTargetSeconds(result.data);
  };

  const validateRoomConfig = () => {
    const result = roomConfigSchema.safeParse({ roundCount: roundCountInput, maxTargetSeconds: maxTargetSecondsInput });
    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      setConfigErrors({
        roundCount: errors.roundCount?.[0],
        maxTargetSeconds: errors.maxTargetSeconds?.[0],
      });
      return null;
    }
    setConfigErrors({});
    if (targetOptionCount(result.data.maxTargetSeconds, targetPrecision) < result.data.roundCount) {
      setConfigErrors({ roundCount: "Aumente o tempo máximo ou reduza o total de rodadas para não repetir alvos." });
      return null;
    }
    return result.data;
  };

  const applyRoundStart = (payload: RoundStartPayload) => {
    activeRoundRef.current = payload.round;
    if (payload.round === 1) lastPodiumOrder.current = null;
    setPodium(null);
    setRound(payload.round);
    setRoundCount(payload.totalRounds);
    setMaxTargetSeconds(payload.maxTargetSeconds);
    setRoundCountInput(String(payload.totalRounds));
    setMaxTargetSecondsInput(String(payload.maxTargetSeconds));
    setHideTargetOnStart(payload.hideTargetOnStart);
    setTargetMilliseconds(payload.targetMilliseconds);
    setTargetPrecision(payload.targetPrecision);
    setScores(payload.scores);
    setSubmitted([]);
    setElapsedMs(0);
    setRoundResult(null);
    setExactHit(false);
    setRunning(false);
    setFinished(false);
  };

  const applyLobbyReset = () => {
    activeRoundRef.current = 0;
    usedTargetValues.current = [];
    lastPodiumOrder.current = null;
    setPodium(null);
    setFinished(false);
    setRunning(false);
    setRound(0);
    setTargetMilliseconds(null);
    setScores([]);
    setSubmitted([]);
    setRoundResult(null);
    setExactHit(false);
    setElapsedMs(0);
    setLastRoom(room, "time");
  };

  const applyPodium = (payload: PodiumPayload) => {
    setPodium({ ...payload, previous: lastPodiumOrder.current });
    lastPodiumOrder.current = podiumOrder(payload.scores);
  };

  const applyConfig = (config: RoomConfig) => {
    setRoundCount(config.roundCount);
    setMaxTargetSeconds(config.maxTargetSeconds);
    setRoundCountInput(String(config.roundCount));
    setMaxTargetSecondsInput(String(config.maxTargetSeconds));
    setTargetPrecision(config.targetPrecision);
    setHideTargetOnStart(config.hideTargetOnStart);
    setConfigErrors({});
  };
  const sharedRef = useRef({ isHost, config: { roundCount, maxTargetSeconds, targetPrecision, hideTargetOnStart } });
  sharedRef.current = { isHost, config: { roundCount, maxTargetSeconds, targetPrecision, hideTargetOnStart } };

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const updateElapsed = () => {
      setElapsedMs(performance.now() - startedAt.current);
      frame = requestAnimationFrame(updateElapsed);
    };
    frame = requestAnimationFrame(updateElapsed);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  useEffect(() => {
    if (finished) celebrate();
  }, [finished]);

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`time-game:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => sharedRef.current.isHost,
      storageKey: syncStorageKey("time", room),
      resetEvents: ["round-start", "back-to-lobby"],
      handlers: {
        "update-config": (payload: RoomConfig) => applyConfig(payload),
        "round-start": (payload: RoundStartPayload) => applyRoundStart(payload),
        "back-to-lobby": applyLobbyReset,
        "podium-show": (payload: PodiumPayload) => applyPodium(payload),
        "round-score": (payload: Score) => {
          setSubmitted((current) => (current.includes(payload.id) ? current : [...current, payload.id]));
          setScores((current) => {
            const previous = current.find((score) => score.id === payload.id);
            return [
              ...current.filter((score) => score.id !== payload.id),
              { ...payload, excessMs: (previous?.excessMs ?? 0) + payload.excessMs },
            ];
          });
        },
        "game-finished": () => {
          setRunning(false);
          setFinished(true);
        },
      },
    });
    syncRef.current = sync;
    const syncLobby = () => {
      const presence = channel.presenceState<TimeGamePresence>();
      setPlayers(
        Object.fromEntries(
          Object.entries(presence).map(([id, entries]) => [
            id,
            { name: entries[0]?.name ?? "Jogador", avatar: entries[0]?.avatar ?? "🐺" },
          ]),
        ),
      );
    };
    channel
      .on("presence", { event: "sync" }, syncLobby)
      .on("presence", { event: "join" }, syncLobby)
      .on("presence", { event: "leave" }, syncLobby);
    sync.attach();
    channel
      .on("broadcast", { event: "room-closed" }, () => {
        sync.clear();
        setRunning(false);
        activeRoundRef.current = 0;
        setJoined(false);
        setRoomClosed(true);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        await channel.track({ name: profile.name.trim(), avatar: profile.avatar, pin: room });
        setLastRoom(room, "time");
        syncLobby();
        // Reconectou ou recarregou: o anfitrião retoma a partida salva; os demais pedem a atual a ele.
        if (sharedRef.current.isHost) sync.restore();
        else void sync.request();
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
    const config = validateRoomConfig();
    if (!config) return;
    setCreateDialogOpen(false);
    setRoundCount(config.roundCount);
    setMaxTargetSeconds(config.maxTargetSeconds);
    const newPin = createRoomPin();
    setRoom(newPin);
    setRoomClosed(false);
    setIsHost(true);
    setHostRoom("time", newPin, true);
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
    const config = validateRoomConfig();
    if (!config) return;
    const next: RoomConfig = { ...config, targetPrecision, hideTargetOnStart };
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
    const channel = channelRef.current;
    if (!channel) return;
    if (nextRound === 1) usedTargetValues.current = [];
    const interval = targetPrecision === "seconds" ? 1_000 : 10;
    const firstTarget = 5_000;
    const targetIndex = drawUniqueInteger(
      0,
      targetOptionCount(maxTargetSeconds, targetPrecision) - 1,
      usedTargetValues.current.map((target) => (target - firstTarget) / interval),
    );
    if (targetIndex === null) return;
    const targetMilliseconds = firstTarget + targetIndex * interval;
    usedTargetValues.current = [...usedTargetValues.current, targetMilliseconds];
    const payload: RoundStartPayload = {
      round: nextRound,
      totalRounds: roundCount,
      targetMilliseconds,
      targetPrecision,
      maxTargetSeconds,
      hideTargetOnStart,
      scores: nextRound === 1 ? [] : scores,
    };
    applyRoundStart(payload);
    await syncRef.current?.send("round-start", payload);
  };

  const toggleTimer = async () => {
    if (targetMilliseconds === null || roundResult !== null) return;
    if (!running) {
      startedAt.current = performance.now() - elapsedMs;
      setRunning(true);
      playStopwatchStartSound(soundEnabled);
      if ("vibrate" in navigator) navigator.vibrate(150);
      return;
    }
    setRunning(false);
    playStopwatchStopSound(soundEnabled);
    if ("vibrate" in navigator) navigator.vibrate(150);
    const finalElapsed = performance.now() - startedAt.current;
    const excessMs = Math.abs(finalElapsed - targetMilliseconds);
    const isExact = Math.round(excessMs / 10) === 0;
    const score = { id: playerId.current, name: profile.name.trim(), avatar: profile.avatar, excessMs };
    setElapsedMs(finalElapsed);
    setRoundResult(excessMs);
    setExactHit(isExact);
    setSubmitted((current) => (current.includes(score.id) ? current : [...current, score.id]));
    setScores((current) => {
      const previous = current.find((item) => item.id === score.id);
      return [
        ...current.filter((item) => item.id !== score.id),
        { ...score, excessMs: (previous?.excessMs ?? 0) + excessMs },
      ];
    });
    if (isExact) {
      celebrate();
      playSuccessHorn(soundEnabled);
    }
    await syncRef.current?.send("round-score", score);
  };

  const backToLobby = async () => {
    applyLobbyReset();
    await syncRef.current?.send("back-to-lobby");
  };

  const showPartialPodium = async () => {
    const payload: PodiumPayload = { round, scores };
    applyPodium(payload);
    await syncRef.current?.send("podium-show", payload);
  };

  const finishGame = async () => {
    setFinished(true);
    setLastRoom(null, null);
    await syncRef.current?.send("game-finished");
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    activeRoundRef.current = 0;
    usedTargetValues.current = [];
    syncRef.current?.clear();
    setHostRoom("time", room, false);
    setJoined(false);
    navigate({ search: "" }, { replace: true });
    setLastRoom(null, null);
    setFinished(false);
    setRunning(false);
    setRound(0);
    setTargetMilliseconds(null);
    setScores([]);
    setSubmitted([]);
    setRoundResult(null);
    setExactHit(false);
    setElapsedMs(0);
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    activeRoundRef.current = 0;
    usedTargetValues.current = [];
    setJoined(false);
    setLastRoom(null, null);
    setFinished(false);
    setRunning(false);
    setRound(0);
    setTargetMilliseconds(null);
    setScores([]);
    setSubmitted([]);
    setRoundResult(null);
    setExactHit(false);
    setElapsedMs(0);
    navigate({ search: "" }, { replace: true });
  };

  const leaveConfig = { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom };


  const configForm = (
    <div className="flex flex-col gap-y-3 mb-4">
      <div className="my-3 w-full">
        <Label className="justify-between text-base font-bold text-[#c2b9d1]">
          Rodadas{" "}
          <NumberStepper
            ariaLabel="Total de rodadas"
            min={1}
            max={20}
            value={roundCountInput}
            onChange={setRoundCountInput}
            onBlur={() => validateConfigField("roundCount")}
            ariaInvalid={Boolean(configErrors.roundCount)}
            ariaDescribedBy="round-count-error"
          />
        </Label>
        {configErrors.roundCount && (
          <small className="mt-1.5 block text-xs font-bold text-[#ff8fab]" id="round-count-error">
            {configErrors.roundCount}
          </small>
        )}
      </div>
      <div className="my-3 w-full">
        <Label className="justify-between text-base font-bold text-[#c2b9d1]">
          Tempo máximo{" "}
          <NumberStepper
            ariaLabel="Tempo máximo em segundos"
            min={5}
            max={120}
            value={maxTargetSecondsInput}
            onChange={setMaxTargetSecondsInput}
            onBlur={() => validateConfigField("maxTargetSeconds")}
            ariaInvalid={Boolean(configErrors.maxTargetSeconds)}
            ariaDescribedBy="max-target-seconds-error"
          />
        </Label>
        {configErrors.maxTargetSeconds && (
          <small className="mt-1.5 block text-xs font-bold text-[#ff8fab]" id="max-target-seconds-error">
            {configErrors.maxTargetSeconds}
          </small>
        )}
      </div>
      <div className="my-3 flex w-full flex-wrap items-center justify-between gap-2 text-base font-bold text-[#c2b9d1]">
        <span>Precisão do tempo alvo</span>
        <div className="flex w-full overflow-hidden rounded-md">
          <GameButton
            size="sm"
            className="min-w-0 flex-1 whitespace-normal rounded-none p-8"
            variant={targetPrecision === "seconds" ? "game" : "special"}
            type="button"
            onClick={() => setTargetPrecision("seconds")}>
            Segundos
          </GameButton>
          <GameButton
            size="sm"
            className="min-w-0 flex-1 whitespace-normal rounded-none p-8"
            variant={targetPrecision === "milliseconds" ? "game" : "special"}
            type="button"
            onClick={() => setTargetPrecision("milliseconds")}>
            Segundos e centésimos
          </GameButton>
        </div>
      </div>
      <div className="my-[5px] mb-3.5 flex w-full items-center justify-between text-base font-bold text-[#c2b9d1]">
        <span>Ver tempo</span>
        <Switch checked={!hideTargetOnStart} onChange={(visible) => setHideTargetOnStart(!visible)} />
      </div>
    </div>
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
            title="Tempo certo"
          />
          <RoomEntry
            game="time"
            heading="Chegue no tempo certo"
            description="Pare o cronômetro o mais perto possível do alvo. Sem olhar para o relógio, se a sala quiser."
            tags={["1+ jogador", "Menor erro vence"]}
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
    const [champion] = leaderboard;
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader title="Tempo certo" subtitle="Fim de jogo" room={{ pin: room, players: roster }} leave={leaveConfig} />
          <section className="mx-auto mb-6 flex w-full max-w-[520px] flex-col items-center gap-5 text-center">
            <FinalPodium
              lowerIsBetter
              subtitle={`Menor erro em ${roundCount} ${roundCount === 1 ? "rodada" : "rodadas"}`}
              // em centésimos, que é a resolução do empate
              entries={leaderboard.map(({ id, name, avatar, excessMs }) => ({ id, name, avatar, points: Math.floor(excessMs / 10) }))}
              format={(value) => formatStopwatch(value * 10)}
            />
          </section>
          <BottomDock>
            {isHost && (
              <GameButton variant="game" onClick={backToLobby}>
                <RotateCcw /> Jogar de novo
              </GameButton>
            )}
            <ShareButton
              title="Tempo certo"
              text={`Tempo certo: ${champion ? `${champion.name} ganhou com ${formatStopwatch(champion.excessMs)} de erro` : "partida encerrada"}. Joga com a gente!`}
              url={`${window.location.origin}${import.meta.env.BASE_URL}time?pin=${room}`}
            />
          </BottomDock>
        </main>
      </Shell>
    );
  }

  if (targetMilliseconds === null)
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader
            title="Tempo certo"
            room={{ pin: room, players: roster }}
            onSettings={isHost ? openSettings : undefined}
            leave={leaveConfig}
          />
          <RoomLobby
            game="time"
            pin={room}
            players={roster}
            isHost={isHost}
            action={
              <GameButton variant="game" onClick={() => startRound(1)}>
                <Play /> Iniciar
              </GameButton>
            }
            tags={[
              `${roundCount} rodadas`,
              `Máximo ${maxTargetSeconds}s`,
              targetPrecision === "seconds" ? "Segundos" : "Centésimos",
              hideTargetOnStart ? "Tempo escondido" : "Tempo visível",
            ]}>
            <RoomDirectory
              game="time"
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

  const bodyClass = "mx-auto mb-4 flex w-full max-w-[520px] flex-col items-center gap-3.5 text-center";

  if (podium)
    return (
      <Shell>
        <main className={gameMainClass}>
          <GameHeader title="Tempo certo" subtitle={`Rodada ${podium.round} de ${roundCount}`} room={{ pin: room, players: roster }} leave={leaveConfig} />
          <section className={bodyClass}>
            <h2 className="font-game-pixel text-xl">Pódio parcial</h2>
            <PartialPodium players={podium.scores} previousOrder={podium.previous} selfId={playerId.current} />
          </section>
          <BottomDock>
            {isHost ? (
              <GameButton variant="game" onClick={() => startRound(round + 1)}>
                <SkipForward /> Próxima rodada
              </GameButton>
            ) : (
              <DockNote>Aguarde o anfitrião seguir.</DockNote>
            )}
          </BottomDock>
        </main>
      </Shell>
    );

  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader title="Tempo certo" subtitle={`Rodada ${round} de ${roundCount}`} room={{ pin: room, players: roster }} leave={leaveConfig} />
        <section className={`${bodyClass} flex-1`}>
          <StatRow
            stats={[
              { label: "Rodada", value: `${round}/${roundCount}` },
              { label: "Tempo alvo", value: formatStopwatch(targetMilliseconds), color: "#ffe14a" },
            ]}
          />
          <DigitalTimer
            className="flex min-h-48 flex-1 flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col [&>div]:justify-center"
            elapsedMs={elapsedMs}
            running={running}
            finished={roundResult !== null}
            exact={exactHit}
            hideReadout={hideTargetOnStart && running}
            onPress={toggleTimer}
          />
          <p className="sr-only" aria-live="polite">
            {roundResult !== null && `Seu cronômetro marcou ${formatStopwatch(elapsedMs)}.`}
          </p>
          <DoneChips label="Quem já parou" people={roster} done={(id) => submitted.includes(id)} />
        </section>
        <BottomDock>
          {!isHost ? (
            <DockNote>{roundResult === null ? "Pare o seu cronômetro." : "Aguarde o anfitrião seguir."}</DockNote>
          ) : round < roundCount ? (
            <GameButton disabled={!allSubmitted} onClick={showPartialPodium}>
              <SkipForward /> Próxima rodada
            </GameButton>
          ) : (
            <GameButton variant="warning" disabled={!allSubmitted} onClick={finishGame}>
              <Trophy /> Ver pódio
            </GameButton>
          )}
          {isHost && !allSubmitted && (
            <small className="text-xs text-muted-foreground">
              {submitted.length} de {playerIds.length} finalizaram.
            </small>
          )}
        </BottomDock>
      </main>
    </Shell>
  );
}
