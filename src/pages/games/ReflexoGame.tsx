import { RoomEntry } from "@/components/games/RoomEntry";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Play, RotateCcw, SkipForward, Trophy } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { celebrate, GameDialogFooter, GameHeader, NumberStepper, Shell } from "@/components";
import { Label } from "@/components/ui/label";
import { playStopwatchStopSound, playSuccessHorn, playTimerEndSound } from "@/lib/audio";
import { supabase } from "@/lib/realtime";
import { classifyTap, drawWaitMs, MAX_REACTION_MS, type TapResult } from "@/lib/reflexo-rules";
import { createRoomPin, formatStopwatch, tabClientId } from "@/lib/utils";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useShortcut } from "@/hooks/useShortcut";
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
import { BottomSheet } from "@/components/BottomSheet";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { BottomDock, DockNote } from "@/components/BottomDock";
import { DoneChips } from "@/components/games/DoneChips";
import { FinalPodium } from "@/components/games/FinalPodium";
import { ShareButton } from "@/components/games/ShareButton";
import { StatRow } from "@/components/games/StatRow";
import { RoomLobby } from "@/components/games/RoomLobby";

/** `excessMs` = tempo de reação acumulado (mesmo formato do Tempo Certo, para reaproveitar o `PartialPodium`). */
type Score = { id: string; name: string; avatar: string; excessMs: number };
type RoundStartPayload = { round: number; totalRounds: number; waitMs: number; scores: Score[] };
type PodiumPayload = { round: number; scores: Score[] };
type PodiumState = PodiumPayload & { previous: string[] | null };
type ReflexoPresence = { name: string; avatar: string };
type RoomConfig = { roundCount: number };
/** Cena do lobo: esperando o bife, bife no pote, comendo (acertou) ou triste (largou antes ou demorou). */
type Phase = "espera" | "bife" | "comendo" | "triste";

const SCENES: Phase[] = ["espera", "bife", "comendo", "triste"];
const sceneSrc = (phase: Phase) => `${import.meta.env.BASE_URL}reflexo/${phase}.gif`;
const roundCountSchema = z.coerce
  .number()
  .int()
  .min(1, "Informe entre 1 e 20 rodadas.")
  .max(20, "Informe entre 1 e 20 rodadas.");

const resultText = (result: TapResult) =>
  result.kind === "hit"
    ? `${Math.round(result.ms)} ms`
    : result.kind === "slow"
      ? "Muito lento!"
      : "Largou antes do bife!";

type StageProps = {
  phase: Phase;
  round: number;
  message: string;
  color: string;
  onSteakVisible: () => void;
  onTap: () => void;
};

/** Uma única cena por vez: os GIFs têm transparência, então empilhar cenas deixaria as anteriores visíveis. */
function ReflexoStage({ phase, round, message, color, onSteakVisible, onTap }: StageProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) onTap();
  };
  useShortcut((event) => {
    if (event.key !== " ") return;
    onTap();
    return true;
  });
  return (
    <button
      type="button"
      aria-label="Toque quando o bife aparecer no pote"
      onPointerDown={(event) => {
        event.preventDefault();
        onTap();
      }}
      onKeyDown={onKeyDown}
      className="flex w-full flex-1 touch-manipulation select-none flex-col items-center justify-center gap-4 rounded-3xl border-[3px] bg-[#150d33] p-4 outline-none focus-visible:ring-2 focus-visible:ring-[#00e5ff]"
      style={{ borderColor: color, boxShadow: `0 0 18px ${color}55` }}>
      <img
        key={`${phase}-${round}`}
        // O bife toca uma vez só: a query nova em cada rodada faz o GIF recomeçar do primeiro quadro.
        src={phase === "bife" ? `${sceneSrc(phase)}?r=${round}` : sceneSrc(phase)}
        alt=""
        draggable={false}
        // A reação conta de quando o bife está carregado na tela, não de quando o timer disparou.
        onLoad={phase === "bife" ? onSteakVisible : undefined}
        className="pointer-events-none aspect-square w-full max-w-[300px] object-contain [image-rendering:pixelated]"
      />
      <span aria-hidden="true" className="min-h-8 font-game-pixel text-2xl" style={{ color }}>
        {message}
      </span>
    </button>
  );
}

export function ReflexoGame() {
  const navigate = useNavigate();
  const [room, setRoom] = useState("");
  const [roundCount, setRoundCount] = useState(5);
  const [roundCountInput, setRoundCountInput] = useState("5");
  const [roundCountError, setRoundCountError] = useState<string>();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [joined, setJoined] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const online = useOnline();
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<Record<string, { name: string; avatar: string }>>({});
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<Phase>("espera");
  const [steakShown, setSteakShown] = useState(false);
  const [result, setResult] = useState<TapResult | null>(null);
  const [scores, setScores] = useState<Score[]>([]);
  const [submitted, setSubmitted] = useState<string[]>([]);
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
  const activeRoundRef = useRef(0);
  const syncRef = useRef<RoomSync | null>(null);
  /** Instante (`performance.now()`) em que o bife apareceu neste aparelho; `null` enquanto o lobo espera. */
  const steakAt = useRef<number | null>(null);
  const resultRef = useRef<TapResult | null>(null);
  const timers = useRef<number[]>([]);
  const settingsSnapshot = useRef<RoomConfig | null>(null);
  const { profile, soundEnabled, setLastRoom } = useGameStore();

  useRestoreRoom("reflexo", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("reflexo", restoredPin));
  });

  const leaderboard = useMemo(() => [...scores].sort((left, right) => left.excessMs - right.excessMs), [scores]);
  const playerIds = Object.keys(players);
  const allSubmitted = playerIds.length > 0 && playerIds.every((id) => submitted.includes(id));

  const clearTimers = () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  };

  useEffect(() => {
    // Pré-carrega as cenas para o bife não atrasar por download na hora do sinal.
    SCENES.forEach((phase) => {
      new Image().src = sceneSrc(phase);
    });
    return clearTimers;
  }, []);

  useEffect(() => {
    if (finished) celebrate();
  }, [finished]);

  const addScore = (score: Score) => {
    setSubmitted((current) => (current.includes(score.id) ? current : [...current, score.id]));
    setScores((current) => {
      const previous = current.find((item) => item.id === score.id);
      return [
        ...current.filter((item) => item.id !== score.id),
        { ...score, excessMs: (previous?.excessMs ?? 0) + score.excessMs },
      ];
    });
  };

  const finishTap = (tap: TapResult) => {
    if (resultRef.current) return;
    clearTimers();
    resultRef.current = tap;
    setResult(tap);
    setPhase(tap.kind === "hit" ? "comendo" : "triste");
    if (tap.kind === "hit") playStopwatchStopSound(soundEnabled);
    else playTimerEndSound(soundEnabled);
    if ("vibrate" in navigator) navigator.vibrate(tap.kind === "hit" ? 80 : [60, 40, 60]);
    const score = { id: playerId.current, name: profile.name.trim(), avatar: profile.avatar, excessMs: tap.ms };
    addScore(score);
    void syncRef.current?.send("round-score", score);
  };

  const tap = () => {
    if (activeRoundRef.current === 0 || resultRef.current) return;
    finishTap(classifyTap(performance.now(), steakAt.current));
  };

  const applyRoundStart = (payload: RoundStartPayload) => {
    clearTimers();
    activeRoundRef.current = payload.round;
    if (payload.round === 1) lastPodiumOrder.current = null;
    steakAt.current = null;
    resultRef.current = null;
    setPodium(null);
    setRound(payload.round);
    setRoundCount(payload.totalRounds);
    setRoundCountInput(String(payload.totalRounds));
    setScores(payload.scores);
    setSubmitted([]);
    setResult(null);
    setPhase("espera");
    setFinished(false);
    setSteakShown(false);
    // Cada aparelho conta a espera a partir de quando recebeu a rodada e mede a reação no próprio relógio.
    timers.current = [window.setTimeout(() => setPhase("bife"), payload.waitMs)];
  };

  const steakVisible = () => {
    if (resultRef.current || steakAt.current !== null) return;
    steakAt.current = performance.now();
    setSteakShown(true);
    timers.current.push(
      window.setTimeout(() => finishTapRef.current(classifyTap(performance.now(), steakAt.current)), MAX_REACTION_MS + 50),
    );
  };

  const applyLobbyReset = () => {
    clearTimers();
    activeRoundRef.current = 0;
    lastPodiumOrder.current = null;
    steakAt.current = null;
    resultRef.current = null;
    setPodium(null);
    setFinished(false);
    setRound(0);
    setScores([]);
    setSubmitted([]);
    setResult(null);
    setPhase("espera");
    setSteakShown(false);
    setLastRoom(room, "reflexo");
  };

  const applyPodium = (payload: PodiumPayload) => {
    setPodium({ ...payload, previous: lastPodiumOrder.current });
    lastPodiumOrder.current = podiumOrder(payload.scores);
  };

  const applyConfig = (config: RoomConfig) => {
    setRoundCount(config.roundCount);
    setRoundCountInput(String(config.roundCount));
    setRoundCountError(undefined);
  };
  const sharedRef = useRef({ isHost, config: { roundCount } });
  sharedRef.current = { isHost, config: { roundCount } };
  // Os handlers do canal e os timers vêm de renders antigos; a ref aponta sempre para a versão atual (perfil, som).
  const finishTapRef = useRef(finishTap);
  finishTapRef.current = finishTap;

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`reflexo:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => sharedRef.current.isHost,
      storageKey: syncStorageKey("reflexo", room),
      resetEvents: ["round-start", "back-to-lobby"],
      handlers: {
        "update-config": (payload: RoomConfig) => applyConfig(payload),
        "round-start": (payload: RoundStartPayload) => applyRoundStart(payload),
        "back-to-lobby": applyLobbyReset,
        "podium-show": (payload: PodiumPayload) => applyPodium(payload),
        "round-score": (payload: Score) => addScore(payload),
        "game-finished": () => {
          clearTimers();
          setFinished(true);
        },
      },
    });
    syncRef.current = sync;
    const syncLobby = () => {
      const presence = channel.presenceState<ReflexoPresence>();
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
        clearTimers();
        activeRoundRef.current = 0;
        setJoined(false);
        setRoomClosed(true);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        await channel.track({ name: profile.name.trim(), avatar: profile.avatar, pin: room });
        setLastRoom(room, "reflexo");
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
    setHostRoom("reflexo", newPin, true);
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
    const next: RoomConfig = { roundCount: count };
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
    const payload: RoundStartPayload = {
      round: nextRound,
      totalRounds: roundCount,
      waitMs: drawWaitMs(),
      scores: nextRound === 1 ? [] : scores,
    };
    applyRoundStart(payload);
    await syncRef.current?.send("round-start", payload);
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
    playSuccessHorn(soundEnabled);
    await syncRef.current?.send("game-finished");
  };

  const resetRoomState = () => {
    clearTimers();
    activeRoundRef.current = 0;
    steakAt.current = null;
    resultRef.current = null;
    setJoined(false);
    setLastRoom(null, null);
    setFinished(false);
    setRound(0);
    setScores([]);
    setSubmitted([]);
    setResult(null);
    setPhase("espera");
    setSteakShown(false);
    navigate({ search: "" }, { replace: true });
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    syncRef.current?.clear();
    setHostRoom("reflexo", room, false);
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
            max={20}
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
            title="Reflexo"
          />
          <RoomEntry
            game="reflexo"
            heading="Mais rápido que o lobo"
            description="Quando o bife aparecer no pote, toque. Tocar antes conta como largada falsa."
            tags={["1+ jogador", "Menor tempo vence"]}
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
          <GameHeader title="Reflexo" subtitle="Fim de jogo" room={{ pin: room, players: roster }} leave={leaveConfig} />
          <section className="mx-auto mb-6 flex w-full max-w-[520px] flex-col items-center gap-5 text-center">
            <FinalPodium
              lowerIsBetter
              subtitle="Menor tempo somado de reação"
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
              title="Reflexo"
              text={`Reflexo: ${champion ? `${champion.name} ganhou com ${formatStopwatch(champion.excessMs)} de reação somada` : "partida encerrada"}. Joga com a gente!`}
              url={`${window.location.origin}${import.meta.env.BASE_URL}reflexo?pin=${room}`}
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
            title="Reflexo"
            room={{ pin: room, players: roster }}
            onSettings={isHost ? openSettings : undefined}
            leave={leaveConfig}
          />
          <RoomLobby
            game="reflexo"
            pin={room}
            players={roster}
            isHost={isHost}
            action={
              <GameButton variant="game" onClick={() => startRound(1)}>
                <Play /> Iniciar
              </GameButton>
            }
            tags={[`${roundCount} rodadas`]}>
            <RoomDirectory
              game="reflexo"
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
          <GameHeader title="Reflexo" subtitle={`Rodada ${podium.round} de ${roundCount}`} room={{ pin: room, players: roster }} leave={leaveConfig} />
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

  const message = result ? resultText(result) : steakShown ? "AGORA!" : "Espere o bife…";
  const color = result ? (result.kind === "hit" ? "#7dffb0" : "#ff8fab") : steakShown ? "#ffe14a" : "#a78bfa";
  const myTotal = scores.find((score) => score.id === playerId.current)?.excessMs ?? 0;

  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader title="Reflexo" subtitle={`Rodada ${round} de ${roundCount}`} room={{ pin: room, players: roster }} leave={leaveConfig} />
        <section className={`${bodyClass} flex-1`}>
          <StatRow
            stats={[
              { label: "Rodada", value: `${round}/${roundCount}` },
              { label: "Seu total", value: formatStopwatch(myTotal), color: "var(--neon-cyan)" },
            ]}
          />
          <ReflexoStage phase={phase} round={round} message={message} color={color} onSteakVisible={steakVisible} onTap={tap} />
          <p aria-live="polite" className="sr-only">
            {message}
          </p>
          <DoneChips label="Quem já tocou" people={roster} done={(id) => submitted.includes(id)} />
        </section>
        <BottomDock>
          {!isHost ? (
            <DockNote>{result ? "Aguarde o anfitrião seguir." : "Toque na cena quando o bife aparecer."}</DockNote>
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
              {submitted.length} de {playerIds.length} tocaram.
            </small>
          )}
        </BottomDock>
      </main>
    </Shell>
  );
}
